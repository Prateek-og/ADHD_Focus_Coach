/**
 * App text in two languages only: English and formal Hindi (Devanagari).
 *
 * All user-facing text lives in ./locales/en.mjs and ./locales/hi.mjs.
 * Components never contain text of their own; `npm run check:i18n` enforces it.
 *
 * Language choice:
 * - a child account uses its own language, saved on the backend
 *   (GET /auth/me -> child.language, set by the caregiver);
 * - a caregiver picks the language of their own screens (saved in this browser).
 */
import { useCallback, useSyncExternalStore } from 'react';
import en from './locales/en.mjs';
import hi from './locales/hi.mjs';
import { LANGUAGE_NAMES } from './languageNames.mjs';

export { LANGUAGE_NAMES };

export const LANGUAGES = ['en', 'hi'];
const LOCALES = { en, hi };
const STORAGE_KEY = 'focus-buddy-language';
const EVENT = 'focus-buddy-language-change';

export function normalizeLanguage(lang) {
  return lang === 'hi' ? 'hi' : 'en';
}

export function getLanguage() {
  if (typeof window === 'undefined') return 'en';
  try { return normalizeLanguage(localStorage.getItem(STORAGE_KEY)); } catch { return 'en'; }
}

export function setLanguage(lang) {
  const next = normalizeLanguage(lang);
  try { localStorage.setItem(STORAGE_KEY, next); } catch { /* private mode */ }
  if (typeof document !== 'undefined') document.documentElement.lang = next;
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT));
}

/** Text for `key` in `lang`, with {placeholders} filled from `vars`. */
export function translate(lang, key, vars) {
  let text = LOCALES[normalizeLanguage(lang)][key];
  if (text === undefined) text = LOCALES.en[key];
  if (text === undefined) {
    console.warn(`Missing text key: ${key}`);
    return key;
  }
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, name) => (name in vars ? String(vars[name]) : m));
}

/** Text in the current language (for non-React code). */
export function t(key, vars) {
  return translate(getLanguage(), key, vars);
}

/** Calls `onChange` whenever the language changes; returns an unsubscribe function. */
export function onLanguageChange(onChange) {
  if (typeof window === 'undefined') return () => {};
  const storage = (e) => { if (e.key === STORAGE_KEY) onChange(); };
  window.addEventListener(EVENT, onChange);
  window.addEventListener('storage', storage);
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener('storage', storage);
  };
}

export function useLanguage() {
  return useSyncExternalStore(onLanguageChange, getLanguage, () => 'en');
}

/** React hook: `const t = useT(); t('key', {name})`. */
export function useT() {
  const lang = useLanguage();
  return useCallback((key, vars) => translate(lang, key, vars), [lang]);
}

/** Locale tag for dates and numbers. */
export function dateLocale(lang = getLanguage()) {
  return normalizeLanguage(lang) === 'hi' ? 'hi-IN' : 'en-IN';
}
