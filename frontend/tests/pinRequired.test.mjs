// The caregiver PIN is required before child mode, and "Forgot PIN?" leads to a new one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PIN_RESET_MAX_AGE_MS, hasPinReset, markPinReset, takePinReset } from '../src/lib/accountSwitch.js';
import { handOverStep, pinFits, pinMode } from '../src/lib/grownups.js';
import en from '../src/i18n/locales/en.mjs';
import hi from '../src/i18n/locales/hi.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

test('no PIN: the PIN step comes first; unknown status lets the backend decide', () => {
  assert.equal(handOverStep(false), 'pin');
  assert.equal(handOverStep(true), 'switch');
  assert.equal(handOverStep(null), 'switch');
});

test('a new PIN before child mode or after "Forgot PIN?" has exactly 4 digits; Settings keeps 4 to 6', () => {
  for (const mode of ['create', 'reset']) {
    assert.ok(pinFits('1234', mode), mode);
    for (const bad of ['123', '12345', '12a4', '', null]) assert.ok(!pinFits(bad, mode), `${mode} ${bad}`);
  }
  assert.ok(pinFits('1234', 'set') && pinFits('123456', 'set') && !pinFits('1234567', 'set'));
  assert.equal(pinMode('nope'), pinMode('set'));
  for (const mode of ['set', 'create', 'reset']) {
    const m = pinMode(mode);
    for (const k of [m.titleKey, m.bodyKey, m.errorKey]) assert.ok(en[k] && hi[k], k);
  }
  assert.equal(en['pin.create.title'], 'Create a 4-digit PIN so you can come back');
});

test('the caregiver\'s PIN texts use आप in Hindi, never तुम', () => {
  for (const k of ['pin.create.title', 'pin.create.body', 'pin.create.first', 'pin.reset.title', 'pin.reset.body',
    'lock.forgotBody', 'lock.noPin', 'login.pinResetHint', 'grown.pin.removeConfirm', 'dash.pin.body']) {
    assert.ok(hi[k], k);
    assert.doesNotMatch(hi[k], /तुम/, k);
  }
  assert.match(hi['pin.create.title'], /आप/);
});

test('the "Forgot PIN?" mark is taken once and lasts 15 minutes, in this tab only', () => {
  const s = memoryStorage();
  assert.equal(takePinReset(s, 0), false);
  markPinReset(s, 1000);
  assert.equal(hasPinReset(s, 2000), true);
  assert.equal(hasPinReset(s, 3000), true); // looking leaves it
  assert.equal(takePinReset(s, 3000), true);
  assert.equal(takePinReset(s, 3000), false);
  markPinReset(s, 0);
  assert.equal(takePinReset(s, PIN_RESET_MAX_AGE_MS + 1), false);
  markPinReset(s, 5000);
  assert.equal(hasPinReset(s, 4000), false); // a clock that went back
  s.setItem('focus-buddy-pin-reset', 'junk');
  assert.equal(takePinReset(s), false);
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() {} };
  markPinReset(broken);
  assert.equal(takePinReset(broken), false);
  assert.doesNotMatch(read('../src/lib/accountSwitch.js'), /localStorage/);
});

test('switching to a child: no ticket is asked for until a PIN is saved; a 409 leads to the PIN step', () => {
  const dialogs = read('../src/components/grownups/GrownDialogs.js');
  const hand = dialogs.slice(dialogs.indexOf('const hand = async'), dialogs.indexOf('const pinSaved'));
  assert.ok(hand.indexOf("handOverStep(grown?.pin) === 'pin') { setNeedPin(child); return; }") > -1);
  assert.ok(hand.indexOf('setNeedPin(child); return;') < hand.indexOf('await getChildSignInTicket('));
  assert.match(hand, /httpStatus\(err\) === 409\) \{ setNeedPin\(child\)/);
  const saved = dialogs.slice(dialogs.indexOf('const pinSaved'), dialogs.indexOf('if (needPin)'));
  assert.match(saved, /hand\(child, true\)/);
  assert.match(dialogs, /<PinForm mode="create"/);
  // The old "switch anyway without a PIN" path is gone.
  assert.doesNotMatch(dialogs, /onSetPin|grown\.handover\.noPin/);
});

test('after "Forgot PIN?" and the password sign-in, the Grown-up area asks for a new PIN once', () => {
  const shell = read('../src/components/grownups/GrownShell.js');
  assert.match(shell, /if \(takePinReset\(sessionStorage\)\) setDialog\('reset'\)/);
  assert.match(shell, /<PinDialog open=\{dialog === 'reset'\} mode="reset"/);
  const login = read('../src/app/login/page.js');
  assert.match(login, /hasPinReset\(window\.sessionStorage\)/);
  assert.match(login, /login\.pinResetHint/);
});

test('the backend refuses child mode without a caregiver PIN', () => {
  const routes = read('../../backend/app/api/child_routes.py');
  const fn = routes.slice(routes.indexOf('def child_sign_in_ticket'), routes.indexOf('def export_child_data'));
  assert.ok(fn.indexOf('caregiver_pin_hash is None') < fn.indexOf('create_sign_in_ticket('));
  assert.match(fn, /HTTP_409_CONFLICT/);
});
