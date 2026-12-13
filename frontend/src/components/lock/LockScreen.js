'use client';
/**
 * Lock (docs/design/v2 Laptop-Lock / Mobile-Lock): the way from the child's
 * account to the caregiver's. The caregiver types their PIN; the backend
 * answers with a one-time sign-in ticket, this device signs the child out,
 * and /login signs the caregiver in with it. "Forgot PIN?" asks first, then
 * signs out to the normal password sign-in; after it the Grown-up area asks
 * for a new PIN (src/lib/accountSwitch.js markPinReset).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useT } from '@/i18n';
import { useApp } from '@/components/app/AppProvider';
import Icon from '@/components/Icon';
import Buddy from '@/components/buddy/Buddy';
import { caregiverUnlock } from '@/lib/api';
import { markPinReset, savePendingTicket } from '@/lib/accountSwitch';
import Dialog from '@/components/ui/Dialog';
import { useWide } from '@/lib/useMedia';
import { useAvatar, wornLook } from '@/lib/avatar';
import { PIN_MAX, canSend, dotCount, pressKey, unlockErrorKey } from '@/lib/pinPad';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'ok', '0', 'del'];

export default function LockScreen() {
  const t = useT();
  const app = useApp();
  const router = useRouter();
  const wide = useWide();
  const look = wornLook(useAvatar(), app.points, app.unlockLevels);
  const [pin, setPin] = useState('');
  const [msg, setMsg] = useState({ key: 'lock.enter', error: false });
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const busyRef = useRef(false);

  const send = useCallback(async (value) => {
    if (busyRef.current) return;
    if (!canSend(value)) { setMsg({ key: 'lock.short', error: true }); return; }
    busyRef.current = true;
    setBusy(true);
    setMsg({ key: 'lock.checking', error: false });
    try {
      const { ticket } = await caregiverUnlock(app.getToken, value);
      savePendingTicket(sessionStorage, ticket, 'caregiver');
      setOpen(true);
      setMsg({ key: 'lock.unlocked', error: false });
      // The ticket lasts a minute: switch now instead of waiting for a tap.
      await app.signOutTo('/login');
    } catch (err) {
      console.warn('Caregiver unlock failed:', err.message);
      setMsg({ key: unlockErrorKey(err), error: true });
      setPin('');
      busyRef.current = false;
      setBusy(false);
    }
  }, [app]);

  const press = useCallback((key) => {
    if (busyRef.current) return;
    if (key === 'ok') { send(pin); return; }
    const next = pressKey(pin, key);
    setPin(next);
    if (key !== 'del' && next.length === PIN_MAX && next !== pin) send(next);
  }, [pin, send]);

  // A real keyboard works too: digits, Backspace and Enter.
  useEffect(() => {
    const onKey = (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') press('del');
      else if (e.key === 'Enter' && document.activeElement?.tagName !== 'BUTTON') press('ok');
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [press]);

  const back = () => { if (window.history.length > 1) router.back(); else router.push('/'); };
  const forgot = () => {
    setForgotOpen(false);
    setBusy(true);
    markPinReset(sessionStorage);
    app.signOutTo('/login');
  };
  const forgotDialog = (
    <Dialog open={forgotOpen} onClose={() => setForgotOpen(false)} title={t('lock.forgotTitle')}>
      <p className="dlg-text">{t('lock.forgotBody')}</p>
      <button type="button" className="cta cta-primary cta--60 w100" onClick={forgot}>{t('lock.forgotGo')}</button>
      <button type="button" className="cta cta-secondary cta--56 w100" onClick={() => setForgotOpen(false)} autoFocus>{t('common.cancel')}</button>
    </Dialog>
  );

  const dots = (
    <div className="pin-dots" role="img" aria-label={t('lock.typed', { n: pin.length })}>
      {Array.from({ length: dotCount(pin) }, (_, i) => <span key={i} className={`pin-dot${i < pin.length ? ' pin-dot--on' : ''}`} />)}
    </div>
  );
  const pad = open ? (
    <button type="button" className="lock-open" disabled>{t('lock.opening')}</button>
  ) : (
    <div className="pin-pad">
      {KEYS.map((k) => {
        if (k === 'del') {
          return (
            <button key={k} type="button" className="pin-key pin-key--del" onClick={() => press('del')} disabled={busy || !pin} aria-label={t('lock.delete')}>
              <Icon name="backspace" size={32} />
            </button>
          );
        }
        if (k === 'ok') {
          return (
            <button key={k} type="button" className="pin-key pin-key--ok" onClick={() => press('ok')} disabled={busy || !canSend(pin)} aria-label={t('lock.okLabel')}>
              {t('lock.ok')}
            </button>
          );
        }
        return <button key={k} type="button" className="pin-key" onClick={() => press(k)} disabled={busy}>{k}</button>;
      })}
    </div>
  );
  const status = <div className={`lock-msg${msg.error ? ' lock-msg--error' : ''}`} role="status">{t(msg.key)}</div>;
  const forgotBtn = (
    <button type="button" className="lock-forgot" onClick={() => setForgotOpen(true)} disabled={busy}>
      {wide ? t('lock.forgot') : t('lock.forgotShort')}
    </button>
  );
  const backBtn = (
    <button type="button" className="lock-back" onClick={back}>
      <Icon name="back" size={wide ? 26 : 24} />{t('lock.back')}
    </button>
  );

  if (wide) {
    return (
      <main className="lock lock--wide">
        {backBtn}
        <section className="lock-card">
          <div className="lock-hero">
            <Buddy mood="wave" size={170} character={look.character} accessory={look.accessory} />
            <h1 className="lock-title">{t('lock.title')}</h1>
            <p className="lock-body">{t('lock.body')}</p>
            <p className="muted-16 lock-waits">{t('lock.waits')}</p>
          </div>
          <div className="lock-side">
            <div className="lock-icon"><Icon name="lock" size={38} /></div>
            {status}
            {dots}
            {pad}
            {forgotBtn}
          </div>
        </section>
        {forgotDialog}
      </main>
    );
  }
  return (
    <main className="lock lock--narrow">
      {backBtn}
      <div className="lock-head">
        <Buddy mood="wave" size={72} character={look.character} accessory={look.accessory} />
        <div>
          <h1 className="lock-title">{t('lock.title')}</h1>
          <div className="lock-sub">{t('lock.bodyShort')}</div>
        </div>
      </div>
      {status}
      {dots}
      <div className="grow" />
      {pad}
      {forgotBtn}
      {forgotDialog}
    </main>
  );
}
