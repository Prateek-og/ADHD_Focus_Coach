// Phase 6, item 2: the installable app (PWA).
// - Chrome's own install check (DevTools Page.getInstallabilityErrors) finds nothing missing: what
//   Android Chrome uses for "Install app". It refuses incognito, so this uses a real (temporary) profile.
// - iPhone: the Home Screen tags and icon are there.
// - Offline: a page that can't load shows "You're offline" in the saved language (English or Hindi).
// - The service worker caches only the offline page and its icon: never API responses or pages.
import { test, expect, chromium } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SCREENSHOTS, backendUp, clerkSecret, say, signInAs } from './helpers.mjs';

const BASE = 'http://localhost:3000';
/** Runs fn in the page once it has settled (in development Clerk's first visit redirects once). */
async function settled(page, fn, arg) {
  for (let i = 0; ; i += 1) {
    try {
      await page.waitForLoadState('load');
      return await page.evaluate(fn, arg);
    } catch (err) {
      if (i >= 5 || !/context was destroyed|navigat/i.test(err.message)) throw err;
      await page.waitForTimeout(500);
    }
  }
}
const swReady = (page) => settled(page, async () => {
  const reg = await navigator.serviceWorker.ready;
  return reg.active?.scriptURL || null;
});

test('Chrome finds the app installable: manifest, icons, service worker', async () => {
  test.setTimeout(90_000);
  const dir = mkdtempSync(join(tmpdir(), 'fb-pwa-'));
  const context = await chromium.launchPersistentContext(dir, { headless: true });
  try {
    const page = await context.newPage();
    await page.goto(`${BASE}/privacy`);
    expect(await swReady(page)).toBe(`${BASE}/sw.js`);
    const cdp = await context.newCDPSession(page);
    const manifest = await cdp.send('Page.getAppManifest');
    expect(manifest.errors).toEqual([]);
    expect(manifest.url).toBe(`${BASE}/manifest.webmanifest`);
    const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
    expect(installabilityErrors).toEqual([]);
  } finally {
    await context.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('iPhone: Home Screen tags and icon', async ({ page, request }) => {
  await page.goto('/privacy');
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', '/icons/apple-touch-icon.png');
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content', 'Focus Buddy');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#FFF8EC');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');
  const icon = await request.get('/icons/apple-touch-icon.png');
  expect([icon.status(), icon.headers()['content-type']]).toEqual([200, 'image/png']);
});

for (const lang of ['en', 'hi']) {
  test(`offline: "You're offline" in ${lang === 'en' ? 'English' : 'Hindi'}; back online it reloads by itself`, async ({ page, context }) => {
    test.setTimeout(60_000);
    await page.goto('/privacy');
    await swReady(page);
    await settled(page, (l) => localStorage.setItem('focus-buddy-language', l), lang);
    await page.reload(); // now controlled by the service worker
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await context.setOffline(true);
    await page.goto('/login');
    const shown = page.locator(`section[data-lang="${lang}"]`);
    await expect(shown.getByRole('heading', { level: 1 })).toHaveText(say(lang, 'offline.title'));
    await expect(shown.getByText(say(lang, 'offline.body'))).toBeVisible();
    expect(await page.locator('main img').evaluate((img) => img.complete && img.naturalWidth), 'Buddy shows offline').toBe(192);
    await expect(page.locator(`section[data-lang="${lang === 'en' ? 'hi' : 'en'}"]`)).toBeHidden();
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `${SCREENSHOTS}offline-${lang}.png` });
    await expect(shown.getByRole('button', { name: say(lang, 'offline.retry') })).toBeVisible();
    // Back online, the page reloads by itself.
    await context.setOffline(false);
    await expect(page.locator('section[data-lang]')).toHaveCount(0, { timeout: 20_000 });
    await expect(page).toHaveURL(/\/login/);
    await settled(page, () => localStorage.removeItem('focus-buddy-language'));
  });
}

test('the service worker caches only the offline page: no API responses, no pages', async ({ page }) => {
  test.setTimeout(90_000);
  test.skip(!clerkSecret(), 'needs the Clerk development keys');
  test.skip(!(await backendUp()), 'needs the backend on :8001');
  await signInAs(page, null, 'test_caregiver');
  await swReady(page);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.goto('/settings');
  await page.goto('/');
  await expect(page.locator('.gnav')).toBeVisible({ timeout: 30_000 });
  const cached = await page.evaluate(async () => {
    const out = {};
    for (const name of await caches.keys()) {
      out[name] = (await (await caches.open(name)).keys()).map((r) => new URL(r.url).pathname).sort();
    }
    return out;
  });
  expect(cached).toEqual({ 'focus-buddy-offline-v2': ['/icons/icon-192.png', '/offline.html'] });
});
