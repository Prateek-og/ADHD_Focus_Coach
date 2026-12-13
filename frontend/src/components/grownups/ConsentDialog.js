'use client';
/**
 * Once for every caregiver who has not agreed to the current privacy notice
 * (new accounts that skipped the sign-up box, existing accounts, a new notice
 * version): it can't be closed; the only ways on are agreeing or signing out.
 */
import { useState } from 'react';
import { useT } from '@/i18n';
import Dialog from '@/components/ui/Dialog';
import { useApp } from '@/components/app/AppProvider';
import { giveConsent } from '@/lib/api';
import { consentNeeded } from '@/lib/privacy';
import { ErrorLine } from './GrownDialogs';

export default function ConsentDialog() {
  const t = useT();
  const app = useApp();
  const [ticked, setTicked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const open = app.role === 'caregiver' && consentNeeded(app.consent);
  const agree = async () => {
    setBusy(true);
    setError('');
    try {
      await giveConsent(app.getToken, app.consent.current);
      await app.load({ quiet: true });
    } catch (err) {
      console.warn('Could not save the consent:', err.message);
      setError(t('consent.failed'));
      if (/HTTP 409/.test(err.message)) await app.load({ quiet: true }); // a newer notice: show its version
    } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={() => {}} locked title={t('consent.title')} tone="grown">
      <p className="g-note">{t('consent.body')}</p>
      <p><a className="g-link" href="/privacy" target="_blank" rel="noopener">{t('consent.read')}</a></p>
      <label className="consent-check">
        <input type="checkbox" checked={ticked} onChange={(e) => setTicked(e.target.checked)} />
        <span>{t('consent.check')}</span>
      </label>
      <ErrorLine text={error} />
      <div className="g-actions">
        <button type="button" className="g-btn" onClick={() => app.signOutTo('/login')}>{t('grown.signOut')}</button>
        <button type="button" className="g-btn g-btn--dark" onClick={agree} disabled={!ticked || busy}>
          {busy ? t('consent.saving') : t('consent.agree')}
        </button>
      </div>
    </Dialog>
  );
}
