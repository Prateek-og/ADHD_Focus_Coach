// Clerk's sign-in and sign-up forms must be fully Hindi in Hindi mode: no Latin
// letters, and nothing missing (Clerk shows English for missing text).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enUS } from '@clerk/localizations/en-US';
import clerkHindi, { CLERK_HI_OVERRIDES } from '../src/i18n/locales/clerk-hi.mjs';

const flat = (o, path = '', out = {}) => {
  for (const [k, v] of Object.entries(o || {})) {
    if (v && typeof v === 'object') flat(v, `${path}${k}.`, out); else out[path + k] = v;
  }
  return out;
};
const withoutPlaceholders = (s) => s.replace(/\{\{[^}]*\}\}/g, '');

// What <SignIn>, <SignUp> and their errors use. Organizations, API keys and
// profile pictures are never shown by this app.
const shown = (key) => (/^(signIn|signUp|unstable__errors|actionBlocked|dates)\./.test(key)
  || /^(formField|formButton|footer|identityPreview|social|divider|back|lastAuth|maintenance|signInEnter)/.test(key))
  && !/rganization|apiKey|api_key|slug|avatar|seats|sso_bypass_domain|emailAddresses$/i.test(key);

const english = flat(enUS);
const hindi = flat(clerkHindi);

test('no text in the sign-in and sign-up forms falls back to English', () => {
  const missing = Object.keys(english).filter((k) => shown(k) && english[k] && !hindi[k]);
  assert.deepEqual(missing, []);
});

test('no Latin letters in the sign-in and sign-up forms', () => {
  const latin = Object.entries(hindi).filter(([k, v]) => shown(k) && v && /[A-Za-z]/.test(withoutPlaceholders(v)));
  assert.deepEqual(latin, []);
});

test('the app is called by its Hindi name', () => {
  assert.equal(clerkHindi.signIn.start.title, 'फ़ोकस बडी में साइन इन करें');
  assert.ok(!Object.values(hindi).some((v) => String(v).includes('applicationName}}')));
});

test('our own text has no Latin letters', () => {
  for (const [k, v] of Object.entries(flat(CLERK_HI_OVERRIDES))) {
    assert.doesNotMatch(withoutPlaceholders(v), /[A-Za-z]/, k);
  }
});
