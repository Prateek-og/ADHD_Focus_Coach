'use client';
/**
 * The caregiver's OWN language (users.language): what the grown-up area is
 * shown in. Not the child's app language (that is on the Overview card and in
 * Settings, per child). The page changes at once; the choice is saved on the
 * backend (weekly notes and alerts use it too) and undone if the save fails.
 */
import { useState } from 'react';
import { useT, useLanguage, setLanguage, LANGUAGE_NAMES } from '@/i18n';
import { useApp } from '@/components/app/AppProvider';
import { updateMe } from '@/lib/api';
import { LanguageButtons } from './GrownParts';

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

/** The small English | हिन्दी switch in the sidebar (and the top bar on phones). */
export function MyLanguageSwitch({ where }) {
  const t = useT();
  const { lang, pick } = useMyLanguage();
  const [failed, setFailed] = useState(false);
  const label = t('dash.myLang.title');
  return (
    <div className={`my-lang my-lang--${where}`}>
      {where === 'nav' && <div className="my-lang-label" aria-hidden="true">{label}</div>}
      <LanguageButtons value={lang} label={label} size="sm" onPick={async (l) => setFailed(!(await pick(l)))} />
      {failed && <p className="my-lang-error" role="alert">{t('grown.myLang.failed')}</p>}
    </div>
  );
}

/** Text for the Settings card's message after a change. */
export const savedText = (t, ok, l) => (ok ? t('grown.myLang.saved', { lang: LANGUAGE_NAMES[l] }) : t('grown.myLang.failed'));
