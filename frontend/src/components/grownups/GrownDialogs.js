'use client';
/**
 * The Grown-up area's dialogs, in the v2 style: set or change the PIN,
 * hand the device to a child, add a child, reset a child's password, and
 * the one-time sign-in card. All text comes from the locale files.
 */
import { useState } from 'react';
import { useT, LANGUAGES, LANGUAGE_NAMES, getLanguage } from '@/i18n';
import Dialog from '@/components/ui/Dialog';
import { useApp } from '@/components/app/AppProvider';
import { useGrown } from './GrownData';
import { useGrownSound } from '@/components/sound/SoundProvider';
import { setCaregiverPin, getChildSignInTicket, createChild, resetChildPassword } from '@/lib/api';
import { savePendingTicket } from '@/lib/accountSwitch';
import { generateChildPassword, makeChildUsername } from '@/lib/childLogin';
import { isDev, backendErrorMessage } from '@/lib/devErrors';
import { handOverStep, pinMode, validPin } from '@/lib/grownups';
import { PIN_LENGTH } from '@/lib/pinPad';
import { httpStatus } from '@/lib/devErrors';

export function Field({ id, label, note, children }) {
  return (
    <div className="g-field">
      <label htmlFor={id}>{label}</label>
      {children}
      {note && <p className="g-note" id={`${id}-note`}>{note}</p>}
    </div>
  );
}

export function ErrorLine({ text }) {
  return text ? <p className="g-error" role="alert">{text}</p> : null;
}

/**
 * The 4-digit PIN typed twice and saved. `mode` (src/lib/grownups.js
 * PIN_MODES): "set" in Settings, "create" before switching to a child and
 * "reset" after "Forgot PIN?".
 */
function PinForm({ mode = 'set', onSaved, onCancel, cancelKey = 'common.cancel' }) {
  const t = useT();
  const app = useApp();
  const sound = useGrownSound();
  const m = pinMode(mode);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const digits = (v) => v.replace(/[^0-9]/g, '').slice(0, PIN_LENGTH);
  const save = async (e) => {
    e.preventDefault();
    if (!validPin(a)) { setError(t('dash.pin.digits')); return; }
    if (a !== b) { setError(t('dash.pin.mismatch')); return; }
    setBusy(true);
    try {
      await setCaregiverPin(app.getToken, a);
      setA(''); setB(''); setError('');
      sound('settingSaved');
      await onSaved?.();
    } catch (err) {
      console.error('PIN save failed:', err.message);
      setError(t('dash.pin.saveFailed'));
    } finally { setBusy(false); }
  };
  const cancel = () => { setA(''); setB(''); setError(''); onCancel(); };
  return (
    <form className="g-form" onSubmit={save}>
      <p className="g-note">{t(m.bodyKey)}</p>
      <Field id="pin-new" label={t('dash.pin.new')}>
        <input id="pin-new" className="g-input" type="password" inputMode="numeric" autoComplete="new-password"
          maxLength={PIN_LENGTH} value={a} onChange={(e) => setA(digits(e.target.value))} autoFocus />
      </Field>
      <Field id="pin-again" label={t('dash.pin.again')}>
        <input id="pin-again" className="g-input" type="password" inputMode="numeric" autoComplete="new-password"
          maxLength={PIN_LENGTH} value={b} onChange={(e) => setB(digits(e.target.value))} />
      </Field>
      <ErrorLine text={error} />
      <div className="g-actions">
        <button type="button" className="g-btn" onClick={cancel}>{t(cancelKey)}</button>
        <button type="submit" className="g-btn g-btn--dark" disabled={busy}>{busy ? t('common.saving') : t('dash.pin.save')}</button>
      </div>
    </form>
  );
}

/** Set or change the caregiver PIN in a dialog of its own (Settings, Overview, after "Forgot PIN?"). */
export function PinDialog({ open, onClose, onSaved, mode = 'set' }) {
  const t = useT();
  return (
    <Dialog open={open} onClose={onClose} title={t(pinMode(mode).titleKey)} tone="grown">
      {open && <PinForm mode={mode} onCancel={onClose} onSaved={async () => { await onSaved?.(); onClose(); }} />}
    </Dialog>
  );
}

/**
 * "Lock and exit": sign out and sign the chosen child in on this device.
 * Without a PIN the caregiver could not come back, so one is created first
 * ("create" step) and the switch only goes on once it is saved. The backend
 * refuses the switch without a PIN too (409), which leads to the same step.
 */
export function HandOverDialog({ open, onClose }) {
  const t = useT();
  const app = useApp();
  const grown = useGrown();
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [needPin, setNeedPin] = useState(null); // the child to switch to once a PIN is saved
  const kids = app.children || [];
  const close = () => { setError(''); setNeedPin(null); setBusyId(null); onClose(); };
  // pinSaved: a PIN was saved just now (grown.pin in this render is still the old value).
  const hand = async (child, pinSaved = false) => {
    setError('');
    if (!pinSaved && handOverStep(grown?.pin) === 'pin') { setNeedPin(child); return; }
    setBusyId(child.id);
    try {
      const { ticket } = await getChildSignInTicket(app.getToken, child.id);
      savePendingTicket(sessionStorage, ticket, 'child');
      await app.signOutTo('/login');
    } catch (err) {
      setBusyId(null);
      if (httpStatus(err) === 409) { setNeedPin(child); grown?.loadPin(); return; }
      console.error('Could not switch to the child account:', err.message);
      setError(t('dash.switch.failedBody'));
    }
  };
  const pinSaved = async () => {
    const child = needPin;
    await grown?.loadPin();
    setNeedPin(null);
    // The switch was only waiting for the PIN: go on without another tap.
    if (child) await hand(child, true);
  };
  if (needPin) {
    return (
      <Dialog open={open} onClose={close} title={t('pin.create.title')} tone="grown">
        {grown?.pin === 'old' && <p className="g-note">{t('pin.create.old')}</p>}
        <PinForm mode="create" onCancel={() => setNeedPin(null)} cancelKey="pin.create.back" onSaved={pinSaved} />
      </Dialog>
    );
  }
  return (
    <Dialog open={open} onClose={close} title={t('grown.handover.title')} tone="grown">
      <p className="g-note">{t('dash.switch.toChildBody')}</p>
      {handOverStep(grown?.pin) === 'pin' && <p className="g-note">{t(grown?.pin === 'old' ? 'pin.create.old' : 'pin.create.first')}</p>}
      {!kids.length && <p className="g-note">{t('grown.handover.noChild')}</p>}
      <div className="g-stack">
        {kids.map((c) => (
          <button key={c.id} type="button" className="g-btn g-btn--dark g-btn--block" onClick={() => hand(c)} disabled={busyId != null}>
            {busyId === c.id ? t('dash.switch.switching') : t('dash.switch.to', { name: c.name })}
          </button>
        ))}
        <ErrorLine text={error} />
        <button type="button" className="g-btn g-btn--block" onClick={close}>{t('grown.handover.stay')}</button>
      </div>
    </Dialog>
  );
}

/** Shown once, after adding a child or resetting the password. Can't be closed by accident. */
export function CredentialsDialog({ cred, onClose }) {
  const t = useT();
  return (
    <Dialog open={Boolean(cred)} onClose={onClose} title={cred ? t('dash.child.signIn', { name: cred.name }) : ''} tone="grown" locked>
      {cred && (
        <>
          <p className="g-note">{t('grown.cred.body')}</p>
          <dl className="g-cred">
            <div><dt>{t('dash.child.username')}</dt><dd id="cred-username">{cred.username}</dd></div>
            <div><dt>{t('dash.child.password')}</dt><dd id="cred-password">{cred.password}</dd></div>
          </dl>
          <button type="button" className="g-btn g-btn--dark g-btn--block" onClick={onClose} autoFocus>{t('dash.cred.saved')}</button>
        </>
      )}
    </Dialog>
  );
}

function LanguageSelect({ id, value, onChange }) {
  return (
    <select id={id} className="g-input" value={value} onChange={(e) => onChange(e.target.value)}>
      {LANGUAGES.map((l) => <option key={l} value={l} lang={l}>{LANGUAGE_NAMES[l]}</option>)}
    </select>
  );
}

/** Add a child: creates the profile and the child's own sign-in. */
export function AddChildDialog({ open, onClose, onAdded, first = false }) {
  const t = useT();
  const app = useApp();
  const empty = () => ({ name: '', age: '8', klass: '', language: getLanguage(), desc: '' });
  const [f, setF] = useState(empty);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target ? e.target.value : e }));
  const close = () => { setF(empty()); setError(''); onClose(); };
  const save = async (e) => {
    e.preventDefault();
    const name = f.name.trim(), klass = f.klass.trim();
    if (!name || !klass) { setError(t('grown.child.needName')); return; }
    setBusy(true);
    setError('');
    try {
      const username = makeChildUsername(name);
      const password = generateChildPassword();
      const created = await createChild(app.getToken, {
        name, age: Number(f.age) || 8, class_name: klass, description: f.desc.trim() || null,
        language: f.language, username, password,
      });
      setF(empty());
      onAdded({ id: created?.id, name, username, password });
    } catch (err) {
      console.error('Could not create the child profile:', err.message);
      setError(isDev() ? `${t('dash.ob.failed')} (${backendErrorMessage(err)})` : t('dash.ob.failed'));
    } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={close} title={t(first ? 'dash.ob.setupTitle' : 'dash.ob.addTitle')} tone="grown" wide>
      <form className="g-form" onSubmit={save}>
        <p className="g-note">{t('dash.ob.addBody')}</p>
        <div className="g-grid2">
          <Field id="ac-name" label={t('dash.ob.childName')}>
            <input id="ac-name" className="g-input" value={f.name} onChange={set('name')} placeholder={t('dash.ob.childNamePlaceholder')} required autoFocus />
          </Field>
          <Field id="ac-age" label={t('dash.child.age')}>
            <input id="ac-age" className="g-input" type="number" min={3} max={18} value={f.age} onChange={set('age')} required />
          </Field>
          <Field id="ac-class" label={t('dash.ob.class')}>
            <input id="ac-class" className="g-input" value={f.klass} onChange={set('klass')} placeholder={t('dash.ob.classPlaceholder')} required />
          </Field>
          <Field id="ac-lang" label={t('dash.ob.language')}>
            <LanguageSelect id="ac-lang" value={f.language} onChange={(v) => setF((x) => ({ ...x, language: v }))} />
          </Field>
        </div>
        <Field id="ac-desc" label={t('grown.ob.know')}>
          <textarea id="ac-desc" className="g-input g-textarea" rows={2} value={f.desc} onChange={set('desc')} placeholder={t('dash.ob.knowPlaceholder')} />
        </Field>
        <ErrorLine text={error} />
        <div className="g-actions">
          <button type="button" className="g-btn" onClick={close}>{t('common.cancel')}</button>
          <button type="submit" className="g-btn g-btn--dark" disabled={busy}>{busy ? t('dash.ob.saving') : t('grown.ob.submit')}</button>
        </div>
      </form>
    </Dialog>
  );
}

/** Reset the selected child's password; the new one is shown once. */
export function ResetPasswordDialog({ open, child, onClose, onDone }) {
  const t = useT();
  const app = useApp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await resetChildPassword(app.getToken, child.id);
      onDone({ name: child.name, username: res.username, password: res.password });
    } catch (err) {
      console.error('Password reset failed:', err.message);
      setError(t('dash.reset.failed'));
    } finally { setBusy(false); }
  };
  if (!child) return null;
  return (
    <Dialog open={open} onClose={() => { setError(''); onClose(); }} title={t('dash.reset.title', { name: child.name })} tone="grown">
      <p className="g-note">{t('dash.reset.body', { name: child.name })}</p>
      <ErrorLine text={error} />
      <div className="g-actions">
        <button type="button" className="g-btn" onClick={onClose} autoFocus>{t('common.cancel')}</button>
        <button type="button" className="g-btn g-btn--dark" onClick={go} disabled={busy}>{busy ? t('dash.reset.resetting') : t('dash.child.resetPassword')}</button>
      </div>
    </Dialog>
  );
}

/** A yes/no question (delete a task, remove the PIN). */
export function ConfirmDialog({ open, title, body, yes, busyText, danger = false, onYes, onClose, error }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const run = async () => { setBusy(true); try { await onYes(); } finally { setBusy(false); } };
  return (
    <Dialog open={open} onClose={onClose} title={title} tone="grown">
      {body && <p className="g-note">{body}</p>}
      <ErrorLine text={error} />
      <div className="g-actions">
        <button type="button" className="g-btn" onClick={onClose} autoFocus>{t('common.cancel')}</button>
        <button type="button" className={`g-btn ${danger ? 'g-btn--danger' : 'g-btn--dark'}`} onClick={run} disabled={busy}>{busy && busyText ? busyText : yes}</button>
      </div>
    </Dialog>
  );
}
