/**
 * The caregiver PIN pad on the Lock screen. The PIN is exactly 4 digits
 * (backend app/core/pin.py), so there are always 4 dots and the PIN is
 * checked by itself after the 4th digit: no OK key.
 */
import { httpStatus } from './devErrors.js';

export const PIN_LENGTH = 4;

/** key: "0"…"9" or "del". */
export function pressKey(pin, key) {
  if (key === 'del') return pin.slice(0, -1);
  if (/^[0-9]$/.test(key) && pin.length < PIN_LENGTH) return pin + key;
  return pin;
}

/** The 4th digit was just typed: check the PIN now. */
export const isComplete = (pin) => /^[0-9]{4}$/.test(pin);

/** What the caregiver-unlock answer means (403 wrong, 429 locked, 409 no PIN set). */
export function unlockErrorKey(err) {
  switch (httpStatus(err)) {
    case 403: return 'lock.wrong';
    case 429: return 'lock.locked';
    case 409: return 'lock.noPin';
    default: return 'lock.failed';
  }
}
