/**
 * In development, backend failures must be visible instead of being papered
 * over with local fallbacks that look like the real thing.
 */

export function isDev(env = process.env.NODE_ENV) {
  return env !== 'production';
}

/** "HTTP 503: Safety validation is unavailable. [...]" -> the readable part. */
export function backendErrorMessage(err) {
  const text = String(err?.message ?? err ?? 'Unknown error'); // i18n-ignore: shown in development only
  return text.replace(/^HTTP [0-9]+: /, '');
}

/** The task was deleted, or hidden by the safety check, while it was on screen. */
export function isNotFound(err) {
  return /^HTTP 404\b/.test(String(err?.message ?? ''));
}

/** The HTTP status of a failed API call (409 = refused by the focus rules), or null. */
export function httpStatus(err) {
  const m = /^HTTP ([0-9]{3})\b/.exec(String(err?.message ?? ''));
  return m ? Number(m[1]) : null;
}
