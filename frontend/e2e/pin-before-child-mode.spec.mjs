// The caregiver PIN is required before child mode, and "Forgot PIN?" ends with a new PIN.
//
// Signs test_caregiver in with a one-time Clerk sign-in ticket (Clerk development instance only;
// no password is needed). The PIN and child-switch calls are intercepted, so the real PIN is
// never changed and no child is signed in. Other API calls go to the local backend (reads only).
import { test, expect } from '@playwright/test';
import { API, SCREENSHOTS, backendUp, clerkSecret, either, signInAs } from './helpers.mjs';

test('no PIN: switching to a child asks for a 4-digit PIN first, and switches only after it is saved', async ({ page }) => {
  const secret = clerkSecret();
  test.skip(!secret, 'needs CLERK_SECRET_KEY (sk_test_...) in frontend/.env.local');
  test.skip(!(await backendUp()), 'needs the backend on :8001');

  // ── The calls this test owns ──
  let pinSet = false;
  const calls = []; // in order: 'pin:<body>' and 'ticket'
  await page.route(`${API}/auth/caregiver-pin`, async (route) => {
    const req = route.request();
    if (req.method() === 'PUT') {
      calls.push(`pin:${req.postData()}`);
      pinSet = true;
      return route.fulfill({ json: { is_set: true, needs_new: false } });
    }
    return route.fulfill({ json: { is_set: pinSet, needs_new: false } });
  });
  await page.route(`${API}/children/*/sign-in-ticket`, (route) => {
    calls.push('ticket');
    // Answer "unavailable" so the test browser stays signed in as the caregiver.
    return route.fulfill({ status: 503, json: { detail: 'test: no switch' } });
  });

  await signInAs(page, secret, 'test_caregiver');

  // ── Lock and exit → pick a child → the PIN step, no switch yet ──
  await page.locator('.gnav-lock').click();
  const kid = page.locator('.g-stack .g-btn--dark').first();
  await expect(kid).toBeVisible();
  await kid.click();
  await expect(page.getByRole('heading', { name: either('pin.create.title') })).toBeVisible();
  expect(calls).toEqual([]);
  await page.screenshot({ path: `${SCREENSHOTS}create-pin-1366x768.png` });

  // Too short: refused here, nothing sent.
  await page.locator('#pin-new').fill('123');
  await page.locator('#pin-again').fill('123');
  await page.locator('form.g-form button[type="submit"]').click();
  await expect(page.getByText(either('dash.pin.digits'))).toBeVisible();
  expect(calls).toEqual([]);

  // At most 4 digits can be typed.
  await page.locator('#pin-new').fill('123456');
  await expect(page.locator('#pin-new')).toHaveValue('1234');

  // Saved → then the switch is asked for, without another tap.
  await page.locator('#pin-again').fill('1234');
  await page.locator('form.g-form button[type="submit"]').click();
  await expect.poll(() => calls.length).toBe(2);
  expect(calls).toEqual(['pin:{"pin":"1234"}', 'ticket']);
  await expect(page.getByText(either('dash.switch.failedBody'))).toBeVisible(); // the test's 503
  expect(new URL(page.url()).pathname).toBe('/');

  // ── After "Forgot PIN?" and the password sign-in: the Grown-up area asks for a new PIN once ──
  await page.keyboard.press('Escape');
  await page.evaluate(() => sessionStorage.setItem('focus-buddy-pin-reset', String(Date.now())));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: either('pin.reset.title') })).toBeVisible();
  await page.goto('/');
  await expect(page.locator('.gnav-lock')).toBeVisible();
  await expect(page.getByRole('heading', { name: either('pin.reset.title') })).toHaveCount(0);
});

test('an old PIN (from before the 4-digit rule): switching asks for a new 4-digit PIN first', async ({ page }) => {
  const secret = clerkSecret();
  test.skip(!secret, 'needs CLERK_SECRET_KEY (sk_test_...) in frontend/.env.local');
  test.skip(!(await backendUp()), 'needs the backend on :8001');
  const calls = [];
  await page.route(`${API}/auth/caregiver-pin`, (route) => {
    if (route.request().method() === 'PUT') { calls.push('pin'); return route.fulfill({ json: { is_set: true, needs_new: false } }); }
    return route.fulfill({ json: { is_set: true, needs_new: true } });
  });
  await page.route(`${API}/children/*/sign-in-ticket`, (route) => {
    calls.push('ticket');
    return route.fulfill({ status: 503, json: { detail: 'test: no switch' } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await signInAs(page, secret, 'test_caregiver');
  await page.locator('.ghead-lock').click();
  await page.locator('.g-stack .g-btn--dark').first().click();
  await expect(page.getByRole('heading', { name: either('pin.create.title') })).toBeVisible();
  await expect(page.getByText(either('pin.create.old'))).toBeVisible();
  expect(calls).toEqual([]);
  await page.screenshot({ path: `${SCREENSHOTS}create-pin-old-390x844.png` });
  await page.locator('#pin-new').fill('2580');
  await page.locator('#pin-again').fill('2580');
  await page.locator('form.g-form button[type="submit"]').click();
  await expect.poll(() => calls).toEqual(['pin', 'ticket']);
});
