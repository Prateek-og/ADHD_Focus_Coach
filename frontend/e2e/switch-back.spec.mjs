// From the child back to the caregiver on a shared device: Lock → the caregiver's PIN (1234) → straight into
// the grown-up area, with at most a short loading screen. Fails if Clerk's sign-in form or the sign-in page
// shows at any moment on the way (a watcher in every page of the tab writes what it saw to sessionStorage).
// Twice: right after the child signed in, and after a page reload in child mode.
import { test, expect } from '@playwright/test';
import { SCREENSHOTS, backendUp, clerkSecret, signInAs } from './helpers.mjs';

const SAW = 'e2e-saw-sign-in';

/** In every page of the tab: note the first time the sign-in form or the sign-in page shows. */
function watchForSignIn(key) {
  const FORM = '.cl-signIn-root, .cl-signUp-root, .cl-rootBox, .auth-shell, .auth-toggle-bar';
  const look = () => {
    if (sessionStorage.getItem(`${key}-off`)) return;
    const el = document.querySelector(FORM);
    if (el && !sessionStorage.getItem(key)) {
      sessionStorage.setItem(key, `${location.pathname}: ${el.className}`);
    }
  };
  new MutationObserver(look).observe(document, { childList: true, subtree: true });
  document.addEventListener('DOMContentLoaded', look);
}

async function switchBack(page, name) {
  // Watch from here on (the test's own sign-in went through the sign-in page).
  await page.evaluate((k) => { sessionStorage.removeItem(k); sessionStorage.removeItem(`${k}-off`); }, SAW);
  const pages = [];
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) pages.push(new URL(f.url()).pathname); });
  await page.getByRole('link', { name: /grown-ups/i }).first().click();
  await expect(page.locator('.pin-pad')).toBeVisible();
  for (const d of '1234') await page.locator('.pin-key', { hasText: new RegExp(`^${d}$`) }).click();
  await expect(page.locator('.gshell')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.gmain .g-page')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500); // anything late would show now
  const saw = await page.evaluate((k) => sessionStorage.getItem(k), SAW);
  await page.screenshot({ path: `${SCREENSHOTS}switch-back-${name}.png` });
  expect(saw, `the sign-in form or page showed (pages: ${pages.join(' → ')})`).toBeNull();
  expect(new URL(page.url()).pathname).toBe('/');
  // Straight from the Lock screen to the sign-in step and on into the app (no detour through "/").
  const route = pages.filter((p, i) => p !== pages[i - 1]);
  expect(route, 'the way back').toEqual(['/lock', '/login', '/']);
}

test.describe('child → PIN → grown-up area, never the sign-in form', () => {
  test.beforeEach(async ({ context }) => {
    test.skip(!clerkSecret(), 'needs the Clerk development keys in frontend/.env.local');
    test.skip(!(await backendUp()), 'needs the backend on :8001');
    await context.addInitScript(watchForSignIn, SAW);
  });

  test('right after the child signed in', async ({ page }) => {
    test.setTimeout(120_000);
    await signInAs(page, null, 'test_child_en');
    await expect(page.locator('.today')).toBeVisible({ timeout: 30_000 });
    await switchBack(page, 'fresh');
  });

  test('after a page reload in child mode', async ({ page }) => {
    test.setTimeout(120_000);
    await signInAs(page, null, 'test_child_en');
    await expect(page.locator('.today')).toBeVisible({ timeout: 30_000 });
    await page.reload();
    await expect(page.locator('.today')).toBeVisible({ timeout: 30_000 });
    await switchBack(page, 'after-reload');
  });
});
