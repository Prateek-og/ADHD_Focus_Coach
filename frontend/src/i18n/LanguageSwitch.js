'use client';
import { LANGUAGES, LANGUAGE_NAMES, setLanguage, useLanguage, useT } from '@/i18n';

/**
 * Language picker for caregivers and for the sign-in screen. A child account
 * doesn't get this: its language is set by the caregiver and saved on the backend.
 */
export default function LanguageSwitch({ className = '', style }) {
  const t = useT();
  const lang = useLanguage();
  return (
    <label className={`lang-switch ${className}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.85rem', ...style }}>
      <span>{t('common.language')}</span>
      <select value={lang} onChange={(e) => setLanguage(e.target.value)} aria-label={t('common.language')}
        style={{ padding: '4px 8px', borderRadius: 10, fontWeight: 700 }}>
        {LANGUAGES.map((l) => <option key={l} value={l} lang={l}>{LANGUAGE_NAMES[l]}</option>)}
      </select>
    </label>
  );
}
