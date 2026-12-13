// Phase 6, item 5: a phone-size pass (390 x 844, a common iPhone size) of the main child and caregiver
// screens, in English and Hindi: no sideways scrolling anywhere. Only looks: changes nothing, except the
// caregiver's own language for the Hindi pass, which is put back afterwards.
import { test, expect } from '@playwright/test';
import { SCREENSHOTS, api, backendUp, clerkSecret, signInAs } from './helpers.mjs';

const PHONE = { width: 390, height: 844 };

/** Elements that stick out to the right of the window (for a readable failure). */
const sideways = (page) => page.evaluate(() => {
  const w = window.innerWidth;
  const out = [];
  if (document.documentElement.scrollWidth > w) out.push(`page is ${document.documentElement.scrollWidth}px wide`);
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.right <= w + 1) continue;
    // Inside something that scrolls or clips on its own: fine.
    let clipped = false;
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const o = getComputedStyle(p).overflowX;
      if (o === 'hidden' || o === 'auto' || o === 'scroll' || o === 'clip') { clipped = true; break; }
    }
    if (!clipped) out.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ends at ${Math.round(r.right)}px`);
    if (out.length > 5) break;
  }
  return out;
});

async function check(page, path, name, ready) {
  await page.goto(path);
  await expect(ready(page)).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(600); // fonts and the buddy picture settle
  expect(await sideways(page), `${name}: nothing sticks out sideways`).toEqual([]);
  await page.screenshot({ path: `${SCREENSHOTS}phone-${name}.png` });
}

test.describe('phone size, 390 x 844', () => {
  test.use({ viewport: PHONE, isMobile: true, hasTouch: true });

  test.beforeEach(async () => {
    test.skip(!clerkSecret(), 'needs the Clerk development keys');
    test.skip(!(await backendUp()), 'needs the backend on :8001');
  });

  for (const [lang, user] of [['en', 'test_child_en'], ['hi', 'test_child_hi']]) {
    test(`child screens (${lang}): Today, Focus, Done, Me, Market`, async ({ page }) => {
      test.setTimeout(150_000);
      await signInAs(page, null, user);
      const main = (p) => p.locator('main').first();
      await check(page, '/', `child-today-${lang}`, main);
      await check(page, '/focus', `child-focus-${lang}`, main);
      const tasks = (await api(page, 'GET', '/tasks')).json || [];
      const task = tasks.find((t) => t.status === 'COMPLETED') || tasks[0];
      if (task) await check(page, `/done/${task.id}`, `child-done-${lang}`, main);
      await check(page, '/me', `child-me-${lang}`, main);
      await check(page, '/market', `child-market-${lang}`, main);
    });
  }

  test('caregiver screens (English and Hindi): Overview, Tasks, Settings, privacy notice', async ({ page }) => {
    test.setTimeout(180_000);
    await signInAs(page, null, 'test_caregiver');
    const before = (await api(page, 'GET', '/auth/me')).json.language || 'en';
    const main = (p) => p.locator('.gmain');
    try {
      for (const lang of ['en', 'hi']) {
        expect((await api(page, 'PATCH', '/auth/me', { language: lang })).status).toBe(200);
        await check(page, '/', `grown-overview-${lang}`, main);
        await check(page, '/tasks', `grown-tasks-${lang}`, main);
        await check(page, '/settings', `grown-settings-${lang}`, main);
        await page.evaluate((l) => localStorage.setItem('focus-buddy-language', l), lang);
        await check(page, '/privacy', `privacy-${lang}`, (p) => p.locator('main.privacy'));
      }
    } finally {
      await api(page, 'PATCH', '/auth/me', { language: before });
      await page.evaluate((l) => localStorage.setItem('focus-buddy-language', l), before);
    }
  });
});
