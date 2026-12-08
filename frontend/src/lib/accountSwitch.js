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

/** Returns {ticket, target} once, or null if missing/expired/corrupt. Always clears it. */
export function takePendingTicket(storage, now = Date.now()) {
  let raw = null;
  try { raw = storage.getItem(KEY); } catch { return null; }
  try { storage.removeItem(KEY); } catch { /* ignore */ }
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

/** The UI mode always follows the signed-in account's backend role. */
export function uiRoleFor(backendRole) {
  const r = String(backendRole || '').split('.').pop().toUpperCase();
  if (r === 'CHILD') return 'child';
  if (r === 'CAREGIVER') return 'caregiver';
  return null;
}
