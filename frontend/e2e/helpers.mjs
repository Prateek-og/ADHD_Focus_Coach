// Shared by the browser tests: sign in a test account with a one-time Clerk ticket
// (Clerk development instance only, no password needed) and match locale text.
import { readFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import en from '../src/i18n/locales/en.mjs';
import hi from '../src/i18n/locales/hi.mjs';

export const API = 'http://127.0.0.1:8001';
export const SCREENSHOTS = fileURLToPath(new URL('./screenshots/', import.meta.url));
mkdirSync(SCREENSHOTS, { recursive: true });

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The English or Hindi text of a locale key, exactly. */
export const either = (key) => new RegExp(`^(${[en[key], hi[key]].map(esc).join('|')})$`);
export const text = { en, hi };

export function clerkSecret() {
  try {
    const env = readFileSync(new URL('../.env.local', import.meta.url), 'utf8');
    const v = /^CLERK_SECRET_KEY=(.+)$/m.exec(env)?.[1]?.trim();
    return v && v.startsWith('sk_test_') ? v : null; // a development instance only, never production
  } catch { return null; }
}

export const backendUp = () => fetch(`${API}/`).then((r) => r.ok).catch(() => false);

async function ticketFor(secret, username) {
  const headers = { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' };
  const users = await (await fetch(`https://api.clerk.com/v1/users?username=${encodeURIComponent(username)}`, { headers })).json();
  if (!Array.isArray(users) || !users[0]?.id) throw new Error(`${username} not found on the Clerk development instance`);
  const res = await fetch('https://api.clerk.com/v1/sign_in_tokens', {
    method: 'POST', headers, body: JSON.stringify({ user_id: users[0].id, expires_in_seconds: 120 }),
  });
  const { token } = await res.json();
  if (!token) throw new Error('Clerk did not make a sign-in token');
  return token;
}

/** Signs `username` in through the app's own account-switch path; ends on the app's home page. */
export async function signInAs(page, secret, username) {
  const ticket = await ticketFor(secret, username);
  await page.goto('/login');
  await page.evaluate((tk) => sessionStorage.setItem('focus-buddy-switch-ticket',
    JSON.stringify({ ticket: tk, target: 'switch', at: Date.now() })), ticket);
  await page.goto('/login');
  await page.waitForURL((u) => u.pathname === '/', { timeout: 45_000 });
}
