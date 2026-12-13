// The caregiver's sounds in the grown-up area, as test_caregiver (on by default: users.sound_on).
//
// - No sound on page load; then a tap on a sidebar tab or a bottom tab (phone size) plays the soft tap.
// - A task saved: the ding (the save is answered by a stand-in, so no task is made). A setting saved (the
//   caregiver's own language): the pop. A new note while the page is open: the ping, on the next look.
// - Settings → "Sounds" switch: off is silent and saved, and stays off after a reload (taps and new notes
//   silent); on again pops and stays on after a reload. Its labels in Hindi have no Latin letters.
// What plays is recorded by replacing HTMLMediaElement.play (nothing is heard); the page's clock is
// fast-forwarded for the 30 s look for new notes. Afterwards the caregiver's language is put back and
// sounds are on again (the default).
import { test, expect } from '@playwright/test';
import { SCREENSHOTS, api, backendUp, clerkSecret, say, signInAs } from './helpers.mjs';

const L = (key, vars) => say('en', key, vars);
const S = (name) => `/sounds/${name}.mp3`;
const FAKE_TASK = 987654321;
const FAKE_NOTE = 987654322;

function recordPlays() {
  window.__played = [];
  HTMLMediaElement.prototype.play = function play() {
    window.__played.push(new URL(this.src, location.href).pathname);
    return Promise.resolve();
  };
}

test('the caregiver\'s sounds: tap, ding, pop and ping; the Sounds switch survives a reload', async ({ browser }) => {
  test.setTimeout(180_000);
  test.skip(!clerkSecret(), 'needs the Clerk development keys in frontend/.env.local');
  test.skip(!(await backendUp()), 'needs the backend on :8001');
  const context = await browser.newContext();
  await context.addInitScript(recordPlays);
  const page = await context.newPage();
  await page.clock.install(); // the look for new notes every 30 s is fast-forwarded
  const played = () => page.evaluate(() => window.__played);
  const clear = () => page.evaluate(() => { window.__played = []; });
  const me = async () => (await api(page, 'GET', '/auth/me')).json;
  await signInAs(page, null, 'test_caregiver');
  const before = await me();
  const nav = page.locator('.gnav');
  const soundSwitch = page.getByRole('switch', { name: L('grownSound.switch') });

  // Stand-ins: a saved task (no task is made) and, once asked for, one new note.
  let newNote = false;
  await page.route(/\/tasks$/, async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    const body = route.request().postDataJSON();
    return route.fulfill({ status: 201, contentType: 'application/json', json: { id: FAKE_TASK, ...body, status: 'PENDING', steps: [] } });
  });
  await page.route(new RegExp(`/tasks/${FAKE_TASK}(/|$)`), (route) => route.fulfill({ status: 503, contentType: 'application/json', json: { detail: 'stand-in' } }));
  await page.route(/\/notifications$/, async (route) => {
    if (route.request().method() !== 'GET' || !newNote) return route.fallback();
    const real = await (await route.fetch()).json();
    const list = Array.isArray(real) ? real : real.items || [];
    const note = { ...(list[0] || {}), id: FAKE_NOTE, read: false, created_at: new Date().toISOString() };
    return route.fulfill({ status: 200, contentType: 'application/json', json: [note, ...list] });
  });

  try {
    expect((await api(page, 'PATCH', '/auth/me', { sound_on: true, language: 'en' })).json).toEqual({ language: 'en', sound_on: true });

    // No sound on page load; a tap on a tab: the soft tap.
    await page.goto('/settings');
    await expect(soundSwitch).toHaveAttribute('aria-checked', 'true');
    await page.waitForTimeout(1000);
    expect(await played(), 'no sound on page load').toEqual([]);
    await nav.getByRole('link', { name: L('grown.nav.tasks') }).click();
    await expect(page).toHaveURL(/\/tasks$/);
    await expect.poll(played).toEqual([S('tap')]);

    // A task saved: the ding (after the tap on "Save").
    await clear();
    await page.locator('.gmain').getByRole('button', { name: L('grown.addTask') }).click();
    const form = page.locator('dialog[open] form');
    await form.locator('#tf-title').fill('Sound check task');
    await form.locator('button[type="submit"]').click();
    await expect.poll(played).toEqual(expect.arrayContaining([S('ding')]));
    expect((await played()).filter((p) => p !== S('tap'))).toEqual([S('ding')]);
    await page.keyboard.press('Escape'); // a "no steps" note may be open (the stand-in made none)

    // A setting saved (my language): the pop, both ways.
    await page.goto('/settings');
    await expect(soundSwitch).toBeVisible();
    await page.locator('.gmain').click({ position: { x: 5, y: 5 } }); // a first tap (autoplay rule), not on a button
    await clear();
    const myLang = (lang) => page.getByRole('group', { name: say(lang, 'dash.myLang.title') });
    await myLang('en').locator('.g-lang[lang="hi"]').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
    await expect.poll(played).toEqual([S('tap'), S('pop')]);
    await myLang('hi').locator('.g-lang[lang="en"]').click();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect.poll(played).toEqual([S('tap'), S('pop'), S('tap'), S('pop')]);

    // A new note while the page is open: the ping, on the next look (every 30 s).
    await nav.getByRole('link', { name: L('grown.nav.overview') }).click();
    await expect(page.locator('.gmain .g-header')).toBeVisible();
    await clear();
    newNote = true;
    await page.clock.fastForward('00:31');
    await expect.poll(played).toEqual([S('ping')]);
    await page.clock.fastForward('00:31'); // the same note again: no second ping
    await page.waitForTimeout(500);
    expect(await played()).toEqual([S('ping')]);
    newNote = false;

    // Phone size: a bottom tab plays the soft tap too.
    await page.setViewportSize({ width: 390, height: 844 });
    await clear();
    await page.locator('.gtabs').getByRole('link', { name: L('grown.nav.settings') }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect.poll(played).toEqual([S('tap')]);
    await page.setViewportSize({ width: 1366, height: 768 });

    // The switch: off is silent and saved, and survives a reload.
    await clear();
    await soundSwitch.click();
    await expect(soundSwitch).toHaveAttribute('aria-checked', 'false');
    await expect.poll(async () => (await me()).sound_on).toBe(false);
    await page.reload();
    await expect(soundSwitch).toHaveAttribute('aria-checked', 'false');
    await nav.getByRole('link', { name: L('grown.nav.tasks') }).click();
    await expect(page).toHaveURL(/\/tasks$/);
    newNote = true; // a new note while off: silent
    await page.clock.fastForward('00:31');
    await page.waitForTimeout(500);
    newNote = false;
    expect(await played(), 'off: silent, the switch itself included').toEqual([]);

    // On again: the pop says so; it survives a reload.
    await nav.getByRole('link', { name: L('grown.nav.settings') }).click();
    await expect(soundSwitch).toHaveAttribute('aria-checked', 'false');
    await soundSwitch.click();
    await expect(soundSwitch).toHaveAttribute('aria-checked', 'true');
    await expect.poll(played).toEqual([S('pop')]);
    await expect.poll(async () => (await me()).sound_on).toBe(true);
    await page.reload();
    await expect(soundSwitch).toHaveAttribute('aria-checked', 'true');
    await page.waitForTimeout(1000);
    expect(await played(), 'no sound on page load').toEqual([]);
    await soundSwitch.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SCREENSHOTS}grown-sounds-on.png` });

    // The card in Hindi (आप): no Latin letters.
    expect((await api(page, 'PATCH', '/auth/me', { language: 'hi' })).status).toBe(200);
    await page.reload();
    const switchHi = page.getByRole('switch', { name: say('hi', 'grownSound.switch') });
    await expect(switchHi).toHaveAttribute('aria-checked', 'true');
    const card = page.locator('.gcard', { has: switchHi });
    expect(await card.innerText()).not.toMatch(/[A-Za-z]/);
    await card.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SCREENSHOTS}grown-sounds-hi.png` });
  } finally {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
    await api(page, 'PATCH', '/auth/me', { sound_on: true, language: before.language || 'en' });
    await context.close();
  }
});
