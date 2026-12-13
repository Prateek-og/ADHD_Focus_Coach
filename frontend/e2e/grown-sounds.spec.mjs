// The caregiver's tap sound in the grown-up area, as test_caregiver.
//
// - Off by default: taps on buttons and links play nothing.
// - Settings → "Button sounds" → "Turn sound on" plays one soft tap and saves users.tap_sound.
// - Saved: after a reload it is still on, and the page load itself plays nothing; then every tap on a
//   button or link plays the soft tap (and only that sound).
// - "Turn sound off" is silent and saved; taps are silent again. The card in Hindi has no Latin letters.
// What plays is recorded by replacing HTMLMediaElement.play (nothing is heard). Afterwards the caregiver's
// language is put back and the tap sound is off again (its default).
import { test, expect } from '@playwright/test';
import { SCREENSHOTS, api, backendUp, clerkSecret, say, signInAs } from './helpers.mjs';

const L = (key, vars) => say('en', key, vars);
const TAP = '/sounds/tap.mp3';

function recordPlays() {
  window.__played = [];
  HTMLMediaElement.prototype.play = function play() {
    window.__played.push(new URL(this.src, location.href).pathname);
    return Promise.resolve();
  };
}

test('the caregiver\'s tap sound: off by default, saved per caregiver, never on page load', async ({ browser }) => {
  test.setTimeout(150_000);
  test.skip(!clerkSecret(), 'needs the Clerk development keys in frontend/.env.local');
  test.skip(!(await backendUp()), 'needs the backend on :8001');
  const context = await browser.newContext();
  await context.addInitScript(recordPlays);
  const page = await context.newPage();
  const played = () => page.evaluate(() => window.__played);
  const me = async () => (await api(page, 'GET', '/auth/me')).json;
  await signInAs(page, null, 'test_caregiver');
  const before = await me();
  const nav = page.locator('.gnav');
  const card = page.locator('.gcard', { has: page.getByRole('heading', { name: L('tapSound.title') }) });
  try {
    expect((await api(page, 'PATCH', '/auth/me', { tap_sound: false, language: 'en' })).json).toEqual({ language: 'en', tap_sound: false });

    // Off: taps play nothing.
    await page.goto('/');
    await expect(page.locator('.gmain .g-page')).toBeVisible();
    await nav.getByRole('link', { name: L('grown.nav.tasks') }).click();
    await expect(page).toHaveURL(/\/tasks$/);
    await nav.getByRole('link', { name: L('grown.nav.settings') }).click();
    await expect(card.locator('[data-tap-sound="off"]')).toHaveText(L('tapSound.isOff'));
    expect(await played(), 'off by default: silent').toEqual([]);

    // Turning it on plays one soft tap and saves it.
    await card.getByRole('button', { name: L('tapSound.turnOn') }).click();
    await expect(card.locator('[data-tap-sound="on"]')).toHaveText(L('tapSound.isOn'));
    await expect.poll(played).toEqual([TAP]);
    await expect.poll(async () => (await me()).tap_sound).toBe(true);
    await page.screenshot({ path: `${SCREENSHOTS}tap-sound-on.png` });

    // Saved: still on after a reload, and the load itself plays nothing.
    await page.reload();
    await expect(card.locator('[data-tap-sound="on"]')).toBeVisible();
    await page.waitForTimeout(1500);
    expect(await played(), 'no sound on page load').toEqual([]);

    // Every tap on a button or link: the soft tap.
    await nav.getByRole('link', { name: L('grown.nav.overview') }).click();
    await expect.poll(played).toEqual([TAP]);
    // The tap sounds at once; wait for the Overview before tapping on it.
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator('.gmain .g-header')).toBeVisible();
    await test.step('Lock and exit, then Stay here', async () => {
      await nav.getByRole('button', { name: L('grown.lockExit') }).click({ timeout: 15_000 });
      await expect.poll(played, { timeout: 10_000 }).toEqual([TAP, TAP]);
      await page.locator('dialog[open]').getByRole('button', { name: L('grown.handover.stay') }).click({ timeout: 15_000 });
      await expect.poll(played, { timeout: 10_000 }).toEqual([TAP, TAP, TAP]);
    });

    // The card in Hindi (आप): no Latin letters.
    expect((await api(page, 'PATCH', '/auth/me', { language: 'hi' })).status).toBe(200);
    await page.goto('/settings');
    const cardHi = page.locator('.gcard', { has: page.getByRole('heading', { name: say('hi', 'tapSound.title') }) });
    await expect(cardHi.locator('[data-tap-sound="on"]')).toHaveText(say('hi', 'tapSound.isOn'));
    expect(await cardHi.innerText()).not.toMatch(/[A-Za-z]/);
    await cardHi.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${SCREENSHOTS}tap-sound-hi.png` });
    expect((await api(page, 'PATCH', '/auth/me', { language: 'en' })).status).toBe(200);

    // Turning it off is silent and saved; taps are silent again.
    await page.goto('/settings');
    await expect(card.locator('[data-tap-sound="on"]')).toBeVisible();
    await card.getByRole('button', { name: L('tapSound.turnOff') }).click();
    await expect(card.locator('[data-tap-sound="off"]')).toBeVisible();
    await expect.poll(async () => (await me()).tap_sound).toBe(false);
    await nav.getByRole('link', { name: L('grown.nav.tasks') }).click();
    await expect(page).toHaveURL(/\/tasks$/);
    await page.waitForTimeout(500);
    expect(await played(), 'off: silent, also the "Turn sound off" tap').toEqual([]);
  } finally {
    await api(page, 'PATCH', '/auth/me', { tap_sound: false, language: before.language || 'en' });
    await context.close();
  }
});
