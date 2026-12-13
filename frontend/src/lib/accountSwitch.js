/**
 * Account switching on a shared device.
 *
 * The backend issues a single-use, 60-second Clerk sign-in ticket for the
 * account to switch to. We keep it in sessionStorage (never in the URL),
 * sign the current account out, and the /login page signs in with it.
 */

const KEY = 'focus-buddy-switch-ticket';
const MAX_AGE_MS = 60 * 1000;

export function savePendingTicket(storage, ticket, target, now = Date.now()) {
  storage.setItem(KEY, JSON.stringify({ ticket, target, at: now }));
}

function readTicket(raw, now) {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    if (!v?.ticket || typeof v.ticket !== 'string') return null;
    if (!(now - v.at >= 0 && now - v.at < MAX_AGE_MS)) return null;
    return { ticket: v.ticket, target: v.target || null };
  } catch {
    return null;
  }
}

/**
 * True while a fresh ticket waits (leaves it in place). The sign-in page then shows only a short
 * "Switching account…" screen, never its form: Clerk's form would share the sign-in attempt with the
 * ticket and could leave the caregiver on the password form.
 */
export function hasPendingTicket(storage, now = Date.now()) {
  try { return readTicket(storage.getItem(KEY), now) != null; } catch { return false; }
}

/** Returns {ticket, target} once, or null if missing/expired/corrupt. Always clears it. */
export function takePendingTicket(storage, now = Date.now()) {
  let raw = null;
  try { raw = storage.getItem(KEY); } catch { return null; }
  try { storage.removeItem(KEY); } catch { /* ignore */ }
  return readTicket(raw, now);
}

/** The UI mode always follows the signed-in account's backend role. */
export function uiRoleFor(backendRole) {
  const r = String(backendRole || '').split('.').pop().toUpperCase();
  if (r === 'CHILD') return 'child';
  if (r === 'CAREGIVER') return 'caregiver';
  return null;
}

/*
 * "Forgot PIN?" on the child's Lock screen: the child is signed out, a
 * grown-up signs in with their password, and the Grown-up area then asks for
 * a new PIN. The mark lives in this tab only and lasts 15 minutes.
 */
const RESET_KEY = 'focus-buddy-pin-reset';
export const PIN_RESET_MAX_AGE_MS = 15 * 60 * 1000;

export function markPinReset(storage, now = Date.now()) {
  try { storage.setItem(RESET_KEY, String(now)); } catch { /* the grown-up can still set a PIN in Settings */ }
}

/** True while a fresh mark is there; leaves it in place (the sign-in page shows a hint). */
export function hasPinReset(storage, now = Date.now()) {
  let raw = null;
  try { raw = storage.getItem(RESET_KEY); } catch { return false; }
  if (!raw || !/^[0-9]+$/.test(raw)) return false; // missing (null would read as time 0) or junk
  const at = Number(raw);
  return now - at >= 0 && now - at < PIN_RESET_MAX_AGE_MS;
}

/** True once for a fresh mark, and always clears it. */
export function takePinReset(storage, now = Date.now()) {
  const fresh = hasPinReset(storage, now);
  try { storage.removeItem(RESET_KEY); } catch { /* ignore */ }
  return fresh;
}
