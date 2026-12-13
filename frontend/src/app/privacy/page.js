'use client';
/**
 * The privacy notice, public (no sign-in), in English and Hindi (आप).
 *
 * DRAFT, TO BE REVIEWED before launch (Phase 7 checklist): the text lives in the locale
 * files under privacy.*; its version is NOTICE_VERSION in src/lib/privacy.js and
 * backend app/core/privacy.py. Change the version when the meaning changes.
 */
import Link from 'next/link';
import { useT } from '@/i18n';
import LanguageSwitch from '@/i18n/LanguageSwitch';
import Buddy from '@/components/buddy/Buddy';
import { NOTICE_VERSION, PRIVACY_SECTIONS } from '@/lib/privacy';

export default function PrivacyPage() {
  const t = useT();
  return (
    <main className="privacy" id="main">
      <header className="privacy-head">
        <Buddy size={56} still />
        <div className="grow min0">
          <h1 className="privacy-h1">{t('privacy.title')}</h1>
          <div className="privacy-version">{t('privacy.version', { version: NOTICE_VERSION })}</div>
        </div>
        <LanguageSwitch />
      </header>
      <p className="privacy-intro">{t('privacy.intro')}</p>
      {PRIVACY_SECTIONS.map((s) => (
        <section key={s.id} className="privacy-section" aria-labelledby={`privacy-${s.id}`}>
          <h2 id={`privacy-${s.id}`}>{t(`privacy.${s.id}.title`)}</h2>
          <ul>
            {Array.from({ length: s.items }, (_, i) => <li key={i}>{t(`privacy.${s.id}.${i + 1}`)}</li>)}
          </ul>
        </section>
      ))}
      <Link href="/" className="g-link privacy-back">{t('privacy.back')}</Link>
    </main>
  );
}
