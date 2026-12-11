/**
 * The caregiver PIN pad on the Lock screen. The backend takes 4 to 6 digits,
 * so the pad has an OK key (the design's 4-digit pad had none), and sends
 * by itself at the 6th digit.
 */
import { httpStatus } from './devErrors.js';

export const PIN_MIN = 4;
export const PIN_MAX = 6;

/** key: "0"…"9" or "del". */
export function pressKey(pin, key) {
  if (key === 'del') return pin.slice(0, -1);
  if (/^[0-9]$/.test(key) && pin.length < PIN_MAX) return pin + key;
  return pin;
}

export const canSend = (pin) => pin.length >= PIN_MIN && pin.length <= PIN_MAX;

/** Dots shown: four, then one more per digit up to six. */
export const dotCount = (pin) => Math.max(PIN_MIN, pin.length);

/** What the caregiver-unlock answer means (403 wrong, 429 locked, 409 no PIN set). */
export function unlockErrorKey(err) {
  switch (httpStatus(err)) {
    case 403: return 'lock.wrong';
    case 429: return 'lock.locked';
    case 409: return 'lock.noPin';
    default: return 'lock.failed';
  }
}
