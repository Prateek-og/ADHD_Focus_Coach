import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pressKey, canSend, dotCount, unlockErrorKey, PIN_MIN, PIN_MAX } from '../src/lib/pinPad.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('the pad takes 4 to 6 digits, like the backend', () => {
  assert.equal(PIN_MIN, 4);
  assert.equal(PIN_MAX, 6);
  assert.match(read('../../backend/app/core/pin.py'), /PIN_PATTERN = re\.compile\(r"\\d\{4,6\}"\)/);
  let pin = '';
  for (const k of '1234567') pin = pressKey(pin, k);
  assert.equal(pin, '123456'); // a 7th digit is ignored
  assert.equal(pressKey('12', 'del'), '1');
  assert.equal(pressKey('', 'del'), '');
  assert.equal(pressKey('12', 'x'), '12');
});

test('OK sends only 4 to 6 digits', () => {
  assert.equal(canSend('123'), false);
  assert.equal(canSend('1234'), true);
  assert.equal(canSend('123456'), true);
});

test('four dots, then one more per digit', () => {
  assert.equal(dotCount(''), 4);
  assert.equal(dotCount('12345'), 5);
  assert.equal(dotCount('123456'), 6);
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
