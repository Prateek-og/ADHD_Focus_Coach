'use client';
/**
 * The caregiver's OWN language (users.language): what the grown-up area is
 * shown in. Not the child's app language (that is on the Overview card and in
 * Settings, per child). The page changes at once; the choice is saved on the
 * backend (weekly notes and alerts use it too) and undone if the save fails.
 * Changed only in Settings ("Your language" card), not in the sidebar or top bar.
 */
import { useLanguage, setLanguage, translate, LANGUAGE_NAMES } from '@/i18n';
import { useApp } from '@/components/app/AppProvider';
import { updateMe } from '@/lib/api';

/** pick(lang) -> true when saved. */
export function useMyLanguage() {
  const app = useApp();
  const lang = useLanguage();
  const pick = async (l) => {
    if (l === lang) return true;
    const before = lang;
    setLanguage(l);
    try {
      await updateMe(app.getToken, { language: l });
      return true;
    } catch (err) {
      console.warn('Could not save the language:', err.message);
      setLanguage(before);
      return false;
    }
  };
  return { lang, pick };
}

/**
 * Text for the Settings card's message after a change: once saved, in the new language (the page has
 * changed already); after a failed save, in the language the page went back to (t).
 */
export const savedText = (t, ok, l) => (ok ? translate(l, 'grown.myLang.saved', { lang: LANGUAGE_NAMES[l] }) : t('grown.myLang.failed'));
