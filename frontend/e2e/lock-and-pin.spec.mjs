// The child's Lock screen: "Caregiver PIN", 4 dots, checked by itself after the 4th digit,
// and no scrolling at laptop and phone sizes. Signs the test children in with one-time Clerk
// tickets; the unlock call is intercepted, so the real PIN's wrong-try count never changes.
import { test, expect } from '@playwright/test';
import { API, SCREENSHOTS, backendUp, clerkSecret, either, signInAs } from './helpers.mjs';

const SIZES = [
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
  { width: 390, height: 844 },
  { width: 1366, height: 657 }, // a browser window on a 1366x768 laptop screen (toolbars take the rest)
];

for (const [username, lang] of [['test_child_en', 'en'], ['test_child_hi', 'hi']]) {
  test(`lock screen (${lang}): fits every size without scrolling; checks the PIN after the 4th digit`, async ({ page }) => {
    const secret = clerkSecret();
    test.skip(!secret, 'needs CLERK_SECRET_KEY (sk_test_...) in frontend/.env.local');
    test.skip(!(await backendUp()), 'needs the backend on :8001');

    const sent = [];
    await page.route(`${API}/auth/caregiver-unlock`, (route) => {
      sent.push(route.request().postData());
      return route.fulfill({ status: 403, json: { detail: 'Wrong PIN.' } });
    });
    await signInAs(page, secret, username);

    for (const size of SIZES) {
      await page.setViewportSize(size);
      await page.goto('/lock');
      const title = page.getByRole('heading', { level: 1, name: either('lock.title') });
      await expect(title).toBeVisible();
      await page.waitForTimeout(300); // Buddy and fonts settle

      // No scrolling, and every part inside the window.
      const fit = await page.evaluate(() => ({
        scrollH: document.documentElement.scrollHeight, scrollW: document.documentElement.scrollWidth,
        h: window.innerHeight, w: window.innerWidth,
      }));
      expect(fit.scrollH, `page height at ${size.width}x${size.height}`).toBeLessThanOrEqual(fit.h);
      expect(fit.scrollW, `page width at ${size.width}x${size.height}`).toBeLessThanOrEqual(fit.w);
      const parts = ['.lock-back', '.buddy-figure', '.lock-title', '.pin-dots', '.pin-pad', '.lock-forgot'];
      for (const sel of parts) {
        const box = await page.locator(sel).first().boundingBox();
        expect(box, sel).not.toBeNull();
        expect(box.y, `${sel} top at ${size.width}x${size.height}`).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height, `${sel} bottom at ${size.width}x${size.height}`).toBeLessThanOrEqual(size.height);
        expect(box.x + box.width, `${sel} right at ${size.width}x${size.height}`).toBeLessThanOrEqual(size.width);
      }
      // Keys stay big enough to tap (at least 48 px).
      for (const key of await page.locator('.pin-key').all()) {
        const b = await key.boundingBox();
        expect(b.height).toBeGreaterThanOrEqual(48);
        expect(b.width).toBeGreaterThanOrEqual(48);
      }
      await expect(page.locator('.pin-dot')).toHaveCount(4);
      await page.screenshot({ path: `${SCREENSHOTS}lock-${lang}-${size.width}x${size.height}.png` });
    }

    // 4 digits, no OK: the PIN is checked by itself.
    await page.setViewportSize(SIZES[0]);
    await page.goto('/lock');
    await expect(page.locator('.pin-key--ok')).toHaveCount(0);
    for (const d of '123') await page.locator('.pin-key', { hasText: new RegExp(`^${d}$`) }).click();
    await expect(page.locator('.pin-dot--on')).toHaveCount(3);
    expect(sent).toEqual([]);
    await page.locator('.pin-key', { hasText: /^4$/ }).click();
    await expect.poll(() => sent.length).toBe(1);
    expect(JSON.parse(sent[0])).toEqual({ pin: '1234' });
    await expect(page.getByText(either('lock.wrong'))).toBeVisible();
    await expect(page.locator('.pin-dot--on')).toHaveCount(0); // cleared for the next try

    // A keyboard works too; a 5th digit can't be typed.
    await page.keyboard.type('98765');
    await expect.poll(() => sent.length).toBe(2);
    expect(JSON.parse(sent[1])).toEqual({ pin: '9876' });

    // "Forgot PIN?" is still there and asks first.
    await page.locator('.lock-forgot').click();
    await expect(page.getByRole('heading', { name: either('lock.forgotTitle') })).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOTS}lock-${lang}-forgot.png` });
  });
}
