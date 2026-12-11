// Sign-up flow: no silent bounce when already signed in; Clerk returns to /login
// so the backend registration runs; Clerk's multi-step hashes are not wiped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loginAction, AFTER_SIGN_UP_URL } from '../src/lib/authFlow.js';

test('signed-out visitors see the Clerk form', () => {
  assert.equal(loginAction({ isSignedIn: false, mode: 'signup' }), 'form');
  assert.equal(loginAction({ isSignedIn: false, mode: 'login' }), 'form');
});

test('already signed in + "Create account" explains instead of bouncing home', () => {
  assert.equal(loginAction({ isSignedIn: true, mode: 'signup', justSignedUp: false }), 'notice');
});

test('a just-finished sign-up and a normal sign-in register with the backend', () => {
  assert.equal(loginAction({ isSignedIn: true, mode: 'signup', justSignedUp: true }), 'sync');
  assert.equal(loginAction({ isSignedIn: true, mode: 'login' }), 'sync');
  assert.match(AFTER_SIGN_UP_URL, /^\/login\?mode=signup&done=1$/);
});

const login = fs.readFileSync(new URL('../src/app/login/page.js', import.meta.url), 'utf8');
// The signed-in screens load the account through AppProvider (the old dashboard until it is gone).
const home = ['../src/components/app/AppProvider.js', '../src/legacy/LegacyDashboard.js']
  .map((f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n');

test('login page does not wipe Clerk hash steps (#/continue, #/verify-...)', () => {
  assert.doesNotMatch(login, /hash\.includes\("continue"\)/);
});

test('Clerk is told where to return and where sign-in/sign-up live', () => {
  assert.match(login, /forceRedirectUrl=\{AFTER_SIGN_UP_URL\}/);
  assert.match(login, /signInUrl=\{SIGN_IN_URL\}/);
  assert.match(login, /signUpUrl=\{SIGN_UP_URL\}/);
});

test('home page never onboards blindly or invents a local session', () => {
  assert.doesNotMatch(home, /onboardUser\(/);
  assert.doesNotMatch(home, /local@prototype/);
  // Without the backend registration done by /login, the app goes to /login.
  assert.match(home, /if \(!readSessionRole\(\)\) \{ router\.replace\('\/login'\)/);
});
