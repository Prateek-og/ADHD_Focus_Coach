import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pressKey, isComplete, unlockErrorKey, PIN_LENGTH } from '../src/lib/pinPad.js';
import en from '../src/i18n/locales/en.mjs';
import hi from '../src/i18n/locales/hi.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('the pad takes exactly 4 digits, like the backend', () => {
  assert.equal(PIN_LENGTH, 4);
  assert.match(read('../../backend/app/core/pin.py'), /PIN_PATTERN = re\.compile\(r"\[0-9\]\{4\}"\)/);
  let pin = '';
  for (const k of '123456') pin = pressKey(pin, k);
  assert.equal(pin, '1234'); // a 5th digit is ignored
  assert.equal(pressKey('12', 'del'), '1');
  assert.equal(pressKey('', 'del'), '');
  assert.equal(pressKey('12', 'x'), '12');
  assert.equal(pressKey('12', ''), '12'); // the empty cell
});

test('the PIN is checked by itself after the 4th digit; there is no OK key', () => {
  assert.equal(isComplete('123'), false);
  assert.equal(isComplete('1234'), true);
  assert.equal(isComplete('12a4'), false);
  const screen = read('../src/components/lock/LockScreen.js');
  const press = screen.slice(screen.indexOf('const press = useCallback'), screen.indexOf('// A real keyboard'));
  assert.match(press, /isComplete\(next\)\) send\(next\)/);
  assert.doesNotMatch(screen, /'ok'|pin-key--ok|lock\.ok/);
  assert.match(screen, /length: PIN_LENGTH/); // always 4 dots
});

test('the lock screen is titled "Caregiver PIN" and speaks to the grown-up as आप in Hindi', () => {
  assert.equal(en['lock.title'], 'Caregiver PIN');
  assert.equal(hi['lock.title'], 'अभिभावक पिन');
  for (const k of ['lock.title', 'lock.body', 'lock.bodyShort', 'lock.enter', 'lock.wrong', 'lock.locked', 'lock.noPin', 'lock.forgot', 'lock.forgotBody']) {
    assert.doesNotMatch(hi[k], /तुम|कहो|करो|लिखो/, k);
  }
  assert.match(hi['lock.enter'], /अपना 4 अंकों का पिन लिखें/);
  for (const k of ['lock.ok', 'lock.okLabel', 'lock.short', 'lock.waits']) assert.equal(en[k], undefined, k);
});

test('each backend answer has its own message', () => {
  assert.equal(unlockErrorKey(new Error('HTTP 403: Invalid PIN')), 'lock.wrong');
  assert.equal(unlockErrorKey(new Error('HTTP 429: Too many attempts')), 'lock.locked');
  assert.equal(unlockErrorKey(new Error('HTTP 409: No PIN set')), 'lock.noPin');
  assert.equal(unlockErrorKey(new Error('Failed to fetch')), 'lock.failed');
});

test('a right PIN switches with the one-time ticket; "Forgot PIN" asks, marks a reset, signs out', () => {
  const screen = read('../src/components/lock/LockScreen.js');
  const send = screen.slice(screen.indexOf('const send = useCallback'), screen.indexOf('const press = useCallback'));
  assert.ok(send.indexOf('await caregiverUnlock(') < send.indexOf("savePendingTicket(sessionStorage, ticket, 'caregiver')"));
  assert.ok(send.indexOf('savePendingTicket(') < send.indexOf("await app.signOutTo('/login')"));
  const forgot = screen.slice(screen.indexOf('const forgot = () =>'), screen.indexOf('const forgotDialog'));
  assert.ok(forgot.indexOf('markPinReset(sessionStorage)') < forgot.indexOf("app.signOutTo('/login')"));
  // The button only opens the question: a child's stray tap signs nobody out.
  assert.match(screen, /className="lock-forgot" onClick=\{\(\) => setForgotOpen\(true\)\}/);
  // The PIN is never kept: cleared after a failed try, never stored.
  assert.match(send, /setPin\(''\)/);
  assert.doesNotMatch(screen, /localStorage/);
});
