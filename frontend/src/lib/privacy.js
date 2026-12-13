/**
 * The privacy notice (src/app/privacy/page.js) and the caregiver's agreement to it.
 * NOTICE_VERSION must match backend app/core/privacy.py (a unit test checks it):
 * a new version asks every caregiver to agree again.
 */
export const NOTICE_VERSION = '2026-12-13';

/** The notice's sections and how many points each has (privacy.<id>.<n> in the locales). */
export const PRIVACY_SECTIONS = [
  { id: 'store', items: 4 },
  { id: 'ai', items: 4 },
  { id: 'alerts', items: 3 },
  { id: 'rights', items: 2 },
  { id: 'contact', items: 1 },
];

const PENDING_KEY = 'focus-buddy-consent-pending';

/** Ticked on the sign-up form: remembered in this tab until the new account exists. */
export function rememberSignupConsent(storage, ticked) {
  try {
    if (ticked) storage.setItem(PENDING_KEY, NOTICE_VERSION);
    else storage.removeItem(PENDING_KEY);
  } catch { /* private mode: the consent dialog asks again */ }
}

/** The version agreed to on the sign-up form, once (then forgotten). */
export function takeSignupConsent(storage) {
  try {
    const v = storage.getItem(PENDING_KEY);
    storage.removeItem(PENDING_KEY);
    return v === NOTICE_VERSION ? v : null;
  } catch { return null; }
}

/** Whether this caregiver must agree before going on (GET /auth/me -> consent). */
export const consentNeeded = (consent) => Boolean(consent?.needed);
