/**
 * What the /login page should do, given the Clerk state and the URL.
 *
 * - "form":   not signed in -> show Clerk's <SignIn>/<SignUp>.
 * - "notice": already signed in but asked to create an account -> say who is
 *             signed in and offer to sign out (instead of silently bouncing home).
 * - "sync":   signed in (just now, or returning) -> register with the backend
 *             (/auth/me, /auth/onboard) and go to the app.
 */
export function loginAction({ isSignedIn, mode, justSignedUp }) {
  if (!isSignedIn) return 'form';
  if (mode === 'signup' && !justSignedUp) return 'notice';
  return 'sync';
}

/** Where Clerk sends the browser after a finished sign-up / sign-in. */
export const AFTER_SIGN_UP_URL = '/login?mode=signup&done=1';
export const AFTER_SIGN_IN_URL = '/login';
export const SIGN_UP_URL = '/login?mode=signup';
export const SIGN_IN_URL = '/login';
