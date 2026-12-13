// The caregiver's own language vs. the child's app language.
//
// - Only the Settings card "Your language" changes it: the page changes at once and users.language is
//   saved; the child's language stays as it was.
// - The Overview card "Language of [child]'s app" changes only the child's language; this page stays.
// - There is no language switch in the sidebar or the phone top bar; the sidebar fits the window.
// Both languages are put back afterwards.
import { test, expect } from '@playwright/test';
import { SCREENSHOTS, api, backendUp, clerkSecret, hindiProblems, say, signInAs } from './helpers.mjs';

test.describe.configure({ mode: 'serial' });

const before = { me: null, child: null, childLang: null, childName: null };
let page;

const sidebar = () => page.locator('.gnav');
// The Settings card "Your language" (its buttons are a group named after the card).
const myCard = (lang) => page.locator('.gmain').getByRole('group', { name: say(lang, 'dash.myLang.title') });
const myButton = (cardLang, lang) => myCard(cardLang).locator(`.g-lang[lang="${lang}"]`);
const noSwitchIn = async (bar) => expect(page.locator(bar).locator('.g-langs, select'), `no language switch in ${bar}`).toHaveCount(0);
const me = async () => (await api(page, 'GET', '/auth/me')).json;
const childLanguage = async () => (await api(page, 'GET', `/children/${before.child}`)).json.language;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(90_000);
  test.skip(!clerkSecret(), 'needs the Clerk development keys in frontend/.env.local');
  test.skip(!(await backendUp()), 'needs the backend on :8001');
  page = await (await browser.newContext()).newPage();
  await signInAs(page, null, 'test_caregiver');
  before.me = (await me()).language || 'en';
  const kids = (await api(page, 'GET', '/children')).json;
  const kid = kids.find((c) => c.username === 'test_child_en') || kids[0];
  before.child = kid.id;
  before.childLang = kid.language;
  before.childName = kid.name;
  // Start from English for the caregiver, the child's language as it is.
  expect((await api(page, 'PATCH', '/auth/me', { language: 'en' })).status).toBe(200);
  await page.evaluate((id) => localStorage.setItem('focus-buddy-child', String(id)), before.child);
});

test.afterAll(async () => {
  if (!page) return;
  await api(page, 'PATCH', '/auth/me', { language: before.me });
  if (before.child) await api(page, 'PATCH', `/children/${before.child}`, { language: before.childLang });
  expect((await me()).language).toBe(before.me);
  expect(await childLanguage()).toBe(before.childLang);
  await page.context().close();
});

test('the Settings card changes the page at once and saves my language, not the child\'s', async () => {
  test.setTimeout(90_000);
  await page.goto('/');
  const overview = sidebar().getByRole('link', { name: say('en', 'grown.nav.overview') });
  await expect(overview).toBeVisible();
  await expect(page.getByText(say('en', 'grown.childLang', { name: before.childName }))).toBeVisible();
  await expect(page.getByText(say('en', 'grown.childLangNote', { name: before.childName }))).toBeVisible();

  await sidebar().getByRole('link', { name: say('en', 'grown.nav.settings') }).click();
  await expect(myButton('en', 'en')).toHaveAttribute('aria-pressed', 'true');
  await myButton('en', 'hi').click();
  // The page changes at once, sidebar and card alike.
  await expect(sidebar().getByRole('link', { name: say('hi', 'grown.nav.settings') })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  await expect(myButton('hi', 'hi')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(say('hi', 'grown.myLang.saved', { lang: 'हिन्दी' }))).toBeAttached();
  await expect.poll(async () => (await me()).language).toBe('hi');
  expect(await childLanguage(), 'the child\'s language is untouched').toBe(before.childLang);

  // Saved: the Overview is in Hindi after a reload.
  await page.goto('/');
  await expect(sidebar().getByRole('link', { name: say('hi', 'grown.nav.overview') })).toBeVisible();
  await expect(page.getByText(say('hi', 'grown.childLang', { name: before.childName }))).toBeVisible();
  await expect(page.getByText(say('hi', 'grown.childLangNote', { name: before.childName }))).toBeVisible();
  await expect(page.locator('.g-week li').first()).toBeVisible();
  // The caregiver's own words: task titles, also those quoted in reminders (other children, deleted tasks).
  const titles = (await api(page, 'GET', '/tasks')).json.map((x) => x.title);
  const quoted = (await api(page, 'GET', '/notifications')).json.flatMap((n) => Object.values(n.message_params || {}).filter((v) => typeof v === 'string'));
  const typed = [...titles, ...quoted];
  expect(await hindiProblems(page, 'caregiver', [before.childName, ...typed])).toEqual([]);
  await page.screenshot({ path: `${SCREENSHOTS}my-language-hi.png` });

  // And back to English from the card.
  await sidebar().getByRole('link', { name: say('hi', 'grown.nav.settings') }).click();
  await myButton('hi', 'en').click();
  await expect(sidebar().getByRole('link', { name: say('en', 'grown.nav.settings') })).toBeVisible();
  await expect.poll(async () => (await me()).language).toBe('en');
});

test('the Overview card changes only the child\'s app language; this page stays', async () => {
  test.setTimeout(90_000);
  await page.goto('/');
  const label = say('en', 'grown.childLang', { name: before.childName });
  const card = page.getByRole('group', { name: label });
  await expect(card).toBeVisible();
  const other = before.childLang === 'hi' ? 'en' : 'hi';
  await card.locator(`.g-lang[lang="${other}"]`).click();
  await expect(card.locator(`.g-lang[lang="${other}"]`)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(childLanguage).toBe(other);
  // This page is still in English; my language is still English.
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(sidebar().getByRole('link', { name: say('en', 'grown.nav.overview') })).toBeVisible();
  expect((await me()).language).toBe('en');
  await card.locator(`.g-lang[lang="${before.childLang}"]`).click();
  await expect.poll(childLanguage).toBe(before.childLang);
});

test('no language switch in the sidebar or the phone top bar; the sidebar fits; the card works on a phone', async () => {
  test.setTimeout(90_000);
  for (const size of [{ width: 1024, height: 640 }, { width: 1366, height: 768 }]) {
    await page.setViewportSize(size);
    await page.goto('/');
    await expect(sidebar().getByRole('link', { name: say('en', 'grown.nav.overview') })).toBeVisible();
    await noSwitchIn('.gnav');
    const fits = await sidebar().evaluate((n) => n.scrollHeight <= n.clientHeight + 1);
    expect(fits, `sidebar fits at ${size.width}x${size.height}`).toBe(true);
    const lock = await page.locator('.gnav-lock').boundingBox();
    expect(lock.y + lock.height, 'Lock and exit inside the window').toBeLessThanOrEqual(size.height);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/settings');
  await expect(page.locator('.ghead')).toBeVisible();
  await noSwitchIn('.ghead');
  await noSwitchIn('.gtabs');
  await myButton('en', 'hi').click();
  await expect(page.locator('.gtab', { hasText: say('hi', 'grown.nav.overview') })).toBeVisible();
  await expect.poll(async () => (await me()).language).toBe('hi');
  const wide = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(wide, 'no sideways scrolling on a phone').toBe(true);
  await page.screenshot({ path: `${SCREENSHOTS}my-language-phone-hi.png` });
  await myButton('hi', 'en').click();
  await expect.poll(async () => (await me()).language).toBe('en');
  await page.setViewportSize({ width: 1366, height: 768 });
});
