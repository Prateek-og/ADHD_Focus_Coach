// Shared by the browser tests. Sign-in uses Clerk's official testing support (@clerk/testing):
// clerkSetup() in global-setup.mjs fetches a Testing Token, so Clerk's bot check is skipped on the
// development instance, and clerk.signIn() signs in with a one-time sign-in ticket made with
// Clerk's backend SDK (the children's accounts have no email). No password is needed or stored.
import { readFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { clerk } from '@clerk/testing/playwright';
import { createClerkClient } from '@clerk/backend';
import en from '../src/i18n/locales/en.mjs';
import hi from '../src/i18n/locales/hi.mjs';

export const API = 'http://127.0.0.1:8001';
export const SCREENSHOTS = fileURLToPath(new URL('./screenshots/', import.meta.url));
export const STATE_DIR = fileURLToPath(new URL('./.state/', import.meta.url));
mkdirSync(SCREENSHOTS, { recursive: true });
mkdirSync(STATE_DIR, { recursive: true });
export const BACKEND = fileURLToPath(new URL('../../backend/', import.meta.url));
const PYTHON = `${BACKEND}.venv/Scripts/python.exe`;

export const text = { en, hi };
/** A locale line with {vars} filled in. */
export const say = (lang, key, vars = {}) => text[lang][key].replace(/\{(\w+)\}/g, (_, k) => String(vars[k]));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The English or Hindi text of a locale key, exactly. */
export const either = (key) => new RegExp(`^(${[en[key], hi[key]].map(esc).join('|')})$`);

/** Reads the Clerk development keys from .env.local into process.env (never prints them). */
export function loadClerkEnv() {
  try {
    const env = readFileSync(new URL('../.env.local', import.meta.url), 'utf8');
    const get = (k) => new RegExp(`^${k}=(.+)$`, 'm').exec(env)?.[1]?.trim();
    const secret = get('CLERK_SECRET_KEY');
    const publishable = get('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY');
    if (!secret?.startsWith('sk_test_') || !publishable?.startsWith('pk_test_')) return false; // development only
    process.env.CLERK_SECRET_KEY = secret;
    process.env.CLERK_PUBLISHABLE_KEY = publishable;
    return true;
  } catch { return false; }
}
export const clerkSecret = () => (loadClerkEnv() ? process.env.CLERK_SECRET_KEY : null);
export const backendUp = () => fetch(`${API}/`).then((r) => r.ok).catch(() => false);

async function ticketFor(username) {
  const backend = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
  const { data } = await backend.users.getUserList({ username: [username] });
  if (!data?.[0]?.id) throw new Error(`${username} not found on the Clerk development instance`);
  const { token } = await backend.signInTokens.createSignInToken({ userId: data[0].id, expiresInSeconds: 120 });
  return token;
}

/** Signs `username` in with Clerk's testing helpers; ends on the app's home page. */
export async function signInAs(page, _secret, username) {
  loadClerkEnv();
  await page.goto('/login');
  await clerk.signIn({ page, signInParams: { strategy: 'ticket', ticket: await ticketFor(username) } });
  // The sign-in page opens the app by itself once signed in; go there if it hasn't yet.
  await page.waitForURL((u) => u.pathname === '/', { timeout: 15_000 }).catch(() => page.goto('/'));
  await page.waitForLoadState('load');
  await page.waitForFunction(() => window.Clerk?.user, null, { timeout: 30_000 });
  if (username === 'test_caregiver') await agreeToNoticeIfNeeded(page);
}

/**
 * The test caregiver agrees to the current privacy notice once (as the person would in the
 * consent dialog), so the other tests are not stopped by it. The dialog itself is tested with
 * a throwaway caregiver in e2e/privacy.spec.mjs.
 */
async function agreeToNoticeIfNeeded(page) {
  const me = (await api(page, 'GET', '/auth/me')).json;
  if (!me?.consent?.needed) return;
  const r = await api(page, 'POST', '/auth/consent', { version: me.consent.current });
  if (r.status !== 200) throw new Error(`consent failed: ${r.status}`);
  await page.reload();
  await page.waitForFunction(() => window.Clerk?.user, null, { timeout: 30_000 });
}

/** Calls the API as the signed-in account (its Clerk session token). */
export async function api(page, method, path, body) {
  // Right after a navigation or reload Clerk may still be loading.
  await page.waitForFunction(() => window.Clerk?.session, null, { timeout: 30_000 });
  return page.evaluate(async ({ base, method, path, body }) => {
    const token = await window.Clerk.session.getToken();
    const r = await fetch(base + path, {
      method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const raw = await r.text();
    let json = null;
    try { json = raw ? JSON.parse(raw) : null; } catch { json = raw; }
    return { status: r.status, json };
  }, { base: API, method, path, body });
}

/** Runs backend/scripts/e2e_state.py (local database only). */
export function e2eState(args, input) {
  const r = spawnSync(PYTHON, ['scripts/e2e_state.py', ...args], {
    cwd: BACKEND, input, encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
  });
  if (r.status !== 0) throw new Error(`e2e_state.py ${args[0]} failed: ${r.stderr || r.stdout}`);
  return r.stdout;
}

/**
 * The page's visible text, without parts marked as another language (lang="en" on the
 * "English" button, for example), as lines.
 */
export async function visibleHindiText(page) {
  return page.evaluate(() => {
    const out = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      const s = n.textContent.trim();
      if (!s || !el || el.closest('script, style, noscript, nextjs-portal, [aria-hidden="true"]')) continue;
      const lang = el.closest('[lang]')?.getAttribute('lang');
      if (lang && !lang.startsWith('hi')) continue;
      if (!el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      out.push(s);
    }
    return out.join('\n');
  });
}

/**
 * Runs the visible text of a Hindi screen through the app's language rule (no Latin letters;
 * तुम for the child, आप for the caregiver). `userText`: things people typed (names, task
 * titles, a child's note), which are not the app's words. Returns the problems.
 */
export async function hindiProblems(page, audience, userText = []) {
  let shown = await visibleHindiText(page);
  for (const u of [...userText].filter(Boolean).sort((a, b) => b.length - a.length)) shown = shown.split(u).join('');
  const [{ problems }] = JSON.parse(e2eState(['check-text'], JSON.stringify([{ text: shown, audience }])));
  return problems;
}

/**
 * Deletes a Clerk user by username (development instance only: loadClerkEnv() accepts sk_test_ keys
 * only). For the throwaway test child; returns how many were deleted.
 */
export async function deleteClerkUser(username) {
  if (!loadClerkEnv()) throw new Error('Clerk development keys missing');
  const backend = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
  const { data } = await backend.users.getUserList({ username: [username] });
  for (const user of data || []) await backend.users.deleteUser(user.id);
  return data?.length || 0;
}

/** Whether a Clerk user with this username exists (development instance). */
export async function clerkUserExists(username) {
  loadClerkEnv();
  const backend = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
  const { data } = await backend.users.getUserList({ username: [username] });
  return Boolean(data?.length);
}

/** Makes a Clerk user on the development instance (for a throwaway caregiver); returns its id. */
export async function createClerkUser(username, password) {
  if (!loadClerkEnv()) throw new Error('Clerk development keys missing');
  const backend = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
  const user = await backend.users.createUser({ username, password });
  return user.id;
}
