'use client';
/** Small pieces shared by the Grown-up screens. */
import { useEffect, useState } from 'react';
import { useT, LANGUAGES, LANGUAGE_NAMES } from '@/i18n';
import { useApp } from '@/components/app/AppProvider';
import { safetyLabel } from '@/lib/steps';
import { AddChildDialog, CredentialsDialog } from './GrownDialogs';

export function Card({ title, sub, aside, children, className = '' }) {
  return (
    <section className={`gcard ${className}`}>
      <div className="gcard-head">
        <div className="grow">
          <h2 className="gcard-title">{title}</h2>
          {sub && <div className="gcard-sub">{sub}</div>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function SafetyNote({ status }) {
  const t = useT();
  const label = safetyLabel(t, status);
  return label ? <div className={`g-safety g-safety--${label.tone}`} data-safety={status}>{label.text}</div> : null;
}

export function LanguageButtons({ value, onPick, label, busy = false, size = 'md' }) {
  return (
    <div className={`g-langs${size === 'sm' ? ' g-langs--sm' : ''}`} role="group" aria-label={label}>
      {LANGUAGES.map((l) => (
        <button key={l} type="button" lang={l} className={`g-lang${value === l ? ' g-lang--on' : ''}`}
          aria-pressed={value === l} onClick={() => onPick(l)} disabled={busy}>
          {LANGUAGE_NAMES[l]}
        </button>
      ))}
    </div>
  );
}

export function AddChildFlow({ open, onClose, first = false }) {
  const app = useApp();
  const [cred, setCred] = useState(null);
  return (
    <>
      <AddChildDialog open={open} first={first} onClose={onClose} onAdded={(c) => { onClose(); setCred(c); }} />
      <CredentialsDialog cred={cred} onClose={() => {
        const id = cred?.id;
        setCred(null);
        if (id) app.selectChild(id); else app.load();
      }} />
    </>
  );
}

/** say(text): a short note at the bottom of the screen, also read out by screen readers. */
export function useSay() {
  const [msg, setMsg] = useState(null);
  useEffect(() => {
    if (!msg) return undefined;
    const id = setTimeout(() => setMsg(null), 6000);
    return () => clearTimeout(id);
  }, [msg]);
  return [msg, (text) => setMsg({ text, id: Date.now() })];
}

export function Announcer({ msg }) {
  return (
    <div className="g-toast-wrap" role="status" aria-live="polite">
      {msg && <p key={msg.id} className="g-toast">{msg.text}</p>}
    </div>
  );
}
