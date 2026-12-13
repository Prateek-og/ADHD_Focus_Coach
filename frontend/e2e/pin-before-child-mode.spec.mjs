// The caregiver PIN is required before child mode, and "Forgot PIN?" ends with a new PIN.
//
// Signs test_caregiver in with a one-time Clerk sign-in ticket (Clerk development instance only;
// no password is needed). The PIN and child-switch calls are intercepted, so the real PIN is
// never changed and no child is signed in. Other API calls go to the local backend (reads only).
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import en from '../src/i18n/locales/en.mjs';
import hi from '../src/i18n/locales/hi.mjs';

const API = 'http://127.0.0.1:8001';
const either = (key) => new RegExp(`^(${[en[key], hi[key]].map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})$`);

function clerkSecret() {
  try {
    const env = readFileSync(new URL('../.env.local', import.meta.url), 'utf8');
    const v = /^CLERK_SECRET_KEY=(.+)$/m.exec(env)?.[1]?.trim();
    return v && v.startsWith('sk_test_') ? v : null; // a development instance only, never production
  } catch { return null; }
}

async function caregiverTicket(secret) {
  const headers = { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' };
  const users = await (await fetch('https://api.clerk.com/v1/users?username=test_caregiver', { headers })).json();
  if (!Array.isArray(users) || !users[0]?.id) throw new Error('test_caregiver not found on the Clerk development instance');
  const res = await fetch('https://api.clerk.com/v1/sign_in_tokens', {
    method: 'POST', headers, body: JSON.stringify({ user_id: users[0].id, expires_in_seconds: 120 }),
  });
  const { token } = await res.json();
  if (!token) throw new Error('Clerk did not make a sign-in token');
  return token;
}

test('no PIN: switching to a child asks for a 4-digit PIN first, and switches only after it is saved', async ({ page }) => {
  const secret = clerkSecret();
  test.skip(!secret, 'needs CLERK_SECRET_KEY (sk_test_...) in frontend/.env.local');
  const up = await fetch(`${API}/`).then((r) => r.ok).catch(() => false);
  test.skip(!up, 'needs the backend on :8001');

  // ── The calls this test owns ──
  let pinSet = false;
  const calls = []; // in order: 'pin:<body>' and 'ticket'
  await page.route(`${API}/auth/caregiver-pin`, async (route) => {
    const req = route.request();
    if (req.method() === 'PUT') {
      calls.push(`pin:${req.postData()}`);
      pinSet = true;
      return route.fulfill({ json: { is_set: true } });
    }
    return route.fulfill({ json: { is_set: pinSet } });
  });
  await page.route(`${API}/children/*/sign-in-ticket`, (route) => {
    calls.push('ticket');
    // Answer "unavailable" so the test browser stays signed in as the caregiver.
    return route.fulfill({ status: 503, json: { detail: 'test: no switch' } });
  });

  // ── Sign in as test_caregiver with a one-time ticket (the app's own switch path) ──
  const ticket = await caregiverTicket(secret);
  await page.goto('/login');
  await page.evaluate((tk) => sessionStorage.setItem('focus-buddy-switch-ticket',
    JSON.stringify({ ticket: tk, target: 'caregiver', at: Date.now() })), ticket);
  await page.goto('/login');
  await page.waitForURL((u) => u.pathname === '/', { timeout: 45_000 });

  // ── Lock and exit → pick a child → the PIN step, no switch yet ──
  await page.locator('.gnav-lock').click();
  const kid = page.locator('.g-stack .g-btn--dark').first();
  await expect(kid).toBeVisible();
  await kid.click();
  await expect(page.getByRole('heading', { name: either('pin.create.title') })).toBeVisible();
  expect(calls).toEqual([]);

  // Too short: refused here, nothing sent.
  await page.locator('#pin-new').fill('123');
  await page.locator('#pin-again').fill('123');
  await page.locator('form.g-form button[type="submit"]').click();
  await expect(page.getByText(either('pin.fourDigits'))).toBeVisible();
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
