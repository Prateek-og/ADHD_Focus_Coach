import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NOTICE_VERSION, PRIVACY_SECTIONS, consentNeeded, rememberSignupConsent, takeSignupConsent } from '../src/lib/privacy.js';
import en from '../src/i18n/locales/en.mjs';
import hi from '../src/i18n/locales/hi.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const noticeKeys = PRIVACY_SECTIONS.flatMap((s) => [`privacy.${s.id}.title`, ...Array.from({ length: s.items }, (_, i) => `privacy.${s.id}.${i + 1}`)]);

test('the notice version is the backend\'s', () => {
  const backend = read('../../backend/app/core/privacy.py');
  assert.match(backend, new RegExp(`NOTICE_VERSION = "${NOTICE_VERSION}"`));
});

test('the notice says what the owner decided, in both languages', () => {
  for (const k of ['privacy.title', 'privacy.intro', ...noticeKeys]) {
    assert.ok(en[k], `en ${k}`);
    assert.ok(hi[k], `hi ${k}`);
  }
  const all = noticeKeys.map((k) => en[k]).join(' ');
  for (const must of [/Gemini/, /free tier/, /names, contact details and exact ages/, /improve its products/, /people at Google may read/,
    /Download my data/, /Delete my account/, /never contains your child’s words or name/]) assert.match(all, must);
  const hiAll = noticeKeys.map((k) => hi[k]).join(' ');
  for (const must of [/जेमिनी/, /मुफ़्त स्तर/, /नाम, संपर्क की जानकारी और सटीक उम्र/, /गूगल के लोग उन्हें पढ़ सकते हैं/]) assert.match(hiAll, must);
});

test('the Hindi notice and consent speak to the caregiver with आप, never तुम, and have no Latin letters', () => {
  const keys = Object.keys(hi).filter((k) => /^(privacy|consent|data)\./.test(k) || k === 'login.deleted');
  for (const k of keys) {
    assert.doesNotMatch(hi[k].replace(/\{\w+\}/g, ''), /[A-Za-z]/, k);
    assert.doesNotMatch(hi[k], /(^|\s)(तुम|तुम्हारा|तुम्हारे|तुम्हें)(\s|$)/, k);
  }
  assert.match(hi['consent.body'], /आपको/);
});

test('the page is marked as a draft to review, in the code', () => {
  assert.match(read('../src/app/privacy/page.js'), /DRAFT, TO BE REVIEWED/);
});

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

test('the sign-up box is remembered until the new account exists, then used once', () => {
  const s = memoryStorage();
  assert.equal(takeSignupConsent(s), null);
  rememberSignupConsent(s, true);
  assert.equal(takeSignupConsent(s), NOTICE_VERSION);
  assert.equal(takeSignupConsent(s), null);
  rememberSignupConsent(s, true);
  rememberSignupConsent(s, false); // unticked again
  assert.equal(takeSignupConsent(s), null);
  s.setItem('focus-buddy-consent-pending', 'an-old-version');
  assert.equal(takeSignupConsent(s), null);
});

test('consent is needed only when the API says so', () => {
  assert.equal(consentNeeded(null), false);
  assert.equal(consentNeeded({ needed: false }), false);
  assert.equal(consentNeeded({ needed: true }), true);
});

test('sign-up shows Clerk\'s form only after the box is ticked; the agreement is saved after onboarding', () => {
  const login = read('../src/app/login/page.js');
  assert.match(login, /\{agreed \? \(\s*<SignUp/);
  assert.match(login, /rememberSignupConsent\(sessionStorage, e\.target\.checked\)/);
  assert.match(login, /takeSignupConsent\(sessionStorage\)/);
  assert.match(login, /await giveConsent\(getToken, agreedVersion\)/);
  assert.match(login, /t\("login\.deleted"\)/);
});

test('the grown-up area asks once (a dialog that cannot be closed) and links the notice', () => {
  const shell = read('../src/components/grownups/GrownShell.js');
  assert.match(shell, /<ConsentDialog \/>/);
  assert.match(shell, /href="\/privacy"/);
  const dialog = read('../src/components/grownups/ConsentDialog.js');
  assert.match(dialog, /locked/);
  assert.match(dialog, /disabled=\{!ticked \|\| busy\}/);
  assert.match(dialog, /giveConsent\(app\.getToken, app\.consent\.current\)/);
});

test('Settings: download the data and delete the account after a confirm step', () => {
  assert.match(read('../src/components/grownups/SettingsScreen.js'), /<DataCard \/>/);
  const card = read('../src/components/grownups/DataCard.js');
  assert.match(card, /exportMyData\(app\.getToken\)/);
  assert.match(card, /disabled=\{!sure \|\| busy === 'delete'\}/);
  assert.match(card, /await deleteMyAccount\(app\.getToken\);\s*await app\.signOutTo\('\/login\?deleted=1'\)/);
  const api = read('../src/lib/api.js');
  assert.match(api, /"\/auth\/me", \{ getToken, method: "DELETE", body: \{ confirm: true \} \}/);
});

test('the version shown on the Hindi page has no Latin letters', () => {
  assert.doesNotMatch(NOTICE_VERSION, /[A-Za-z]/);
});
