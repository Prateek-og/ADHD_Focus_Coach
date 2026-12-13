// Phase 6, item 1: the privacy notice, the caregiver's consent, exporting the data and deleting the account.
//
// - /privacy is public, in English and Hindi (आप for the caregiver), and fits a phone.
// - Sign-up shows Clerk's form only after the box is ticked.
// - A throwaway caregiver (its own Clerk account, made here): the consent dialog can't be closed, only
//   agreed to; then a child is added, the data downloaded, and the account deleted from Settings after the
//   confirm step. Afterwards neither Clerk account exists and no row of the family is left.
//   Nothing here touches the real test accounts' data.
import { test, expect } from '@playwright/test';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import {
  SCREENSHOTS, STATE_DIR, api, backendUp, clerkSecret, clerkUserExists, createClerkUser, deleteClerkUser, e2eState,
  hindiProblems, say, signInAs,
} from './helpers.mjs';

const NOTICE_VERSION = readFileSync(new URL('../src/lib/privacy.js', import.meta.url), 'utf8').match(/NOTICE_VERSION = '([^']+)'/)[1];
const L = (key, vars) => say('en', key, vars);
const H = (key, vars) => say('hi', key, vars);
const noSideways = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test('the notice is public, in English and Hindi (आप), and fits a phone', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { level: 1, name: L('privacy.title') })).toBeVisible();
  for (const s of ['store', 'ai', 'alerts', 'rights', 'contact']) {
    await expect(page.getByRole('heading', { level: 2, name: L(`privacy.${s}.title`) })).toBeVisible();
  }
  await expect(page.getByText(L('privacy.ai.3'))).toBeVisible();
  await expect(page.getByText(L('privacy.version', { version: NOTICE_VERSION }))).toBeVisible();
  await page.locator('.lang-switch select').selectOption('hi');
  await expect(page.getByRole('heading', { level: 1, name: H('privacy.title') })).toBeVisible();
  expect(await hindiProblems(page, 'caregiver')).toEqual([]); // the version line too
  await page.screenshot({ path: `${SCREENSHOTS}privacy-hi.png`, fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await noSideways(page), 'no sideways scrolling on a phone').toBe(true);
  await page.locator('.lang-switch select').selectOption('en');
});

test('sign-up: Clerk\'s form appears only after the privacy box is ticked', async ({ page }) => {
  test.setTimeout(60_000);
  test.skip(!clerkSecret(), 'needs the Clerk development keys');
  await page.goto('/login?mode=signup');
  const box = page.getByRole('checkbox', { name: L('consent.check') });
  await expect(box).toBeVisible();
  await expect(page.locator('#signup-needs-consent')).toHaveText(L('consent.signupHint'));
  await expect(page.locator('.cl-signUp-root')).toHaveCount(0);
  await box.check();
  await expect(page.locator('.cl-signUp-root')).toBeVisible({ timeout: 20_000 });
  expect(await page.evaluate(() => sessionStorage.getItem('focus-buddy-consent-pending'))).toBe(NOTICE_VERSION);
  await box.uncheck();
  await expect(page.locator('.cl-signUp-root')).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem('focus-buddy-consent-pending'))).toBe(null);
});

test.describe('a throwaway caregiver', () => {
  test.describe.configure({ mode: 'serial' });
  const STATE = `${STATE_DIR}privacy.json`;
  const T = { caregiver: null, child: null, childUsername: null, clerkIds: [], childId: null };
  const save = () => writeFileSync(STATE, JSON.stringify(T));

  /** Removes whatever is left of a throwaway family through the app itself (or Clerk, if only that is left). */
  async function removeLeftovers(browser, state) {
    if (state.caregiver && await clerkUserExists(state.caregiver)) {
      const page = await (await browser.newContext()).newPage();
      await signInAs(page, null, state.caregiver);
      await api(page, 'DELETE', '/auth/me', { confirm: true });
      await page.context().close();
    }
    for (const u of [state.caregiver, state.childUsername]) if (u) await deleteClerkUser(u);
  }

  test.beforeAll(async ({ browser }) => {
    test.setTimeout(120_000);
    test.skip(!clerkSecret(), 'needs the Clerk development keys');
    test.skip(!(await backendUp()), 'needs the backend on :8001');
    if (existsSync(STATE)) { await removeLeftovers(browser, JSON.parse(readFileSync(STATE, 'utf8'))); rmSync(STATE, { force: true }); }
    const stamp = Date.now().toString(36);
    T.caregiver = `e2e_throwaway_cg_${stamp}`;
    T.childUsername = `e2e_throwaway_${stamp}`;
    save();
    T.clerkIds.push(await createClerkUser(T.caregiver, randomBytes(18).toString('base64url')));
    save();
  });

  test.afterAll(async ({ browser }) => {
    test.setTimeout(120_000);
    if (!T.caregiver) return;
    await removeLeftovers(browser, T);
    rmSync(STATE, { force: true });
  });

  test('agrees once in a dialog that cannot be closed, downloads the data, deletes everything', async ({ browser }) => {
    test.setTimeout(180_000);
    const page = await (await browser.newContext({ acceptDownloads: true })).newPage();
    await signInAs(page, null, T.caregiver);

    // The consent dialog: the only ways on are agreeing or signing out.
    const dialog = page.getByRole('dialog', { name: L('consent.title') });
    await expect(dialog).toBeVisible({ timeout: 30_000 });
    expect((await api(page, 'GET', '/auth/me')).json.consent.needed).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeVisible();
    const agree = dialog.getByRole('button', { name: L('consent.agree') });
    await expect(agree).toBeDisabled();
    await expect(dialog.getByRole('link', { name: L('consent.read') })).toHaveAttribute('href', '/privacy');
    // Adding a child is refused by the API until then.
    const child = { name: `E2E throwaway ${T.childUsername.slice(-6)}`, age: 8, class_name: 'Test', language: 'en',
      username: T.childUsername, password: randomBytes(18).toString('base64url') };
    expect((await api(page, 'POST', '/children', child)).status).toBe(403);
    await page.screenshot({ path: `${SCREENSHOTS}consent-dialog.png` });
    await dialog.getByRole('checkbox', { name: L('consent.check') }).check();
    await agree.click();
    await expect(dialog).toHaveCount(0);
    const consent = (await api(page, 'GET', '/auth/me')).json.consent;
    expect([consent.needed, consent.version, Boolean(consent.at)]).toEqual([false, NOTICE_VERSION, true]);
    await page.reload();
    await expect(page.locator('.gnav')).toBeVisible();
    await expect(dialog).toHaveCount(0); // once only

    // A child with a task, so there is something to export and delete.
    const made = await api(page, 'POST', '/children', child);
    expect(made.status).toBe(201);
    T.childId = made.json.id;
    save();
    const task = await api(page, 'POST', '/tasks', { child_id: T.childId, title: 'Throwaway task', estimated_minutes: 2,
      scheduled_at: new Date().toISOString(), steps: [{ description: 'One step', estimated_minutes: 2 }] });
    expect(task.status).toBe(201);

    // The sidebar links the notice.
    await expect(page.locator('.gnav').getByRole('link', { name: L('privacy.link') })).toHaveAttribute('href', '/privacy');

    // Settings → Your data: the download has the family's data and no secrets.
    await page.goto('/settings');
    const card = page.locator('.gcard', { has: page.getByRole('heading', { name: L('data.title') }) });
    const [download] = await Promise.all([page.waitForEvent('download'), card.getByRole('button', { name: L('data.download') }).click()]);
    expect(download.suggestedFilename()).toBe('focus-buddy-data.json');
    const data = JSON.parse(readFileSync(await download.path(), 'utf8'));
    expect(data.children.map((c) => c.name)).toEqual([child.name]);
    expect(data.tasks.map((x) => x.title)).toEqual(['Throwaway task']);
    expect(JSON.stringify(data)).not.toMatch(/clerk_|user_[A-Za-z0-9]{20}|scrypt/);

    // Delete: a confirm step, then everything is gone.
    T.clerkIds.push(...(await (async () => {
      const { createClerkClient } = await import('@clerk/backend');
      const backend = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
      return (await backend.users.getUserList({ username: [T.childUsername] })).data.map((u) => u.id);
    })()));
    save();
    await card.getByRole('button', { name: L('data.delete') }).click();
    const ask = page.getByRole('dialog', { name: L('data.deleteTitle') });
    const yes = ask.getByRole('button', { name: L('data.deleteYes') });
    await expect(yes).toBeDisabled();
    await ask.getByRole('button', { name: L('common.cancel') }).click();
    await expect(ask).toHaveCount(0);
    expect((await api(page, 'GET', '/auth/me')).status, 'cancel keeps the account').toBe(200);
    await card.getByRole('button', { name: L('data.delete') }).click();
    await ask.getByRole('checkbox', { name: L('data.deleteCheck') }).check();
    await page.screenshot({ path: `${SCREENSHOTS}delete-account.png` });
    await yes.click();
    await page.waitForURL(/\/login\?deleted=1/, { timeout: 30_000 });
    await expect(page.getByText(L('login.deleted'))).toBeVisible();
    expect(await clerkUserExists(T.caregiver), 'the caregiver\'s sign-in is gone').toBe(false);
    expect(await clerkUserExists(T.childUsername), 'the child\'s sign-in is gone').toBe(false);
    const rows = JSON.parse(e2eState(['account-rows', '--clerk-ids', T.clerkIds.join(','), '--child', String(T.childId)]));
    expect(rows).toEqual({ users: 0, children: 0, tasks: 0, feedback: 0, notifications: 0 });
    await page.context().close();
  });
});
