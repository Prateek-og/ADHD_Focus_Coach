'use client';
/**
 * Settings: children (switch, add), the child's profile with language and
 * breaks, the child's sign-in and password reset, the caregiver PIN, the
 * caregiver's own language, and sign-out. In the v2 Grown-ups style.
 */
import { useEffect, useState } from 'react';
import { useT, LANGUAGES, LANGUAGE_NAMES } from '@/i18n';
import { useApp } from '@/components/app/AppProvider';
import { updateChild, getChildLogin, removeCaregiverPin } from '@/lib/api';
import { useGrown } from './GrownData';
import { Field, ErrorLine, PinDialog, ResetPasswordDialog, CredentialsDialog, ConfirmDialog } from './GrownDialogs';
import { Card, LanguageButtons, Announcer, useSay, AddChildFlow } from './GrownParts';
import { savedText, useMyLanguage } from './MyLanguage';
import SoundsCard from './SoundsCard';
import { useGrownSound } from '@/components/sound/SoundProvider';
import DataCard from './DataCard';
import AlertsCard from './AlertsCard';

const profileOf = (c) => ({
  name: c?.name || '', age: String(c?.age ?? ''), klass: c?.class_name || '',
  language: c?.language || 'en', maxBreaks: String(c?.max_breaks || 3), desc: c?.description || '',
});

function ChildrenCard({ onAdd }) {
  const t = useT();
  const app = useApp();
  return (
    <Card title={t('grown.child.children')}>
      <ul className="g-list">
        {app.children.map((c) => {
          const on = String(c.id) === String(app.child?.id);
          return (
            <li key={c.id} className="g-row">
              <div className="grow g-row-title">{c.name}</div>
              {on
                ? <span className="g-chip g-chip--easy">{t('grown.child.current', { name: c.name })}</span>
                : <button type="button" className="g-btn" onClick={() => app.selectChild(c.id)}>{t('grown.child.show', { name: c.name })}</button>}
            </li>
          );
        })}
      </ul>
      <button type="button" className="g-add" onClick={onAdd}>{t('grown.addChild')}</button>
    </Card>
  );
}

function ProfileCard({ say }) {
  const sound = useGrownSound();
  const t = useT();
  const app = useApp();
  const child = app.child;
  const [f, setF] = useState(() => profileOf(child));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setF(profileOf(child)); }, [child]);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = async (e) => {
    e.preventDefault();
    if (!f.name.trim() || !f.klass.trim()) { setError(t('grown.child.needName')); return; }
    setBusy(true);
    setError('');
    try {
      await updateChild(app.getToken, child.id, {
        name: f.name.trim(), age: Number(f.age) || child.age, class_name: f.klass.trim(),
        description: f.desc.trim() || null, language: f.language, max_breaks: Number(f.maxBreaks) || 3,
      });
      await app.load({ quiet: true });
      say(t('grown.child.saved'));
      sound('settingSaved');
    } catch (err) {
      console.error('Child profile save failed:', err.message);
      setError(t('dash.child.saveFailed'));
    } finally { setBusy(false); }
  };
  return (
    <Card title={t('grown.child.profile', { name: child.name })}>
      <form className="g-form" onSubmit={save}>
        <div className="g-grid2">
          <Field id="cp-name" label={t('dash.child.name')}>
            <input id="cp-name" className="g-input" value={f.name} onChange={set('name')} required />
          </Field>
          <Field id="cp-age" label={t('dash.child.age')}>
            <input id="cp-age" className="g-input" type="number" min={3} max={18} value={f.age} onChange={set('age')} />
          </Field>
          <Field id="cp-class" label={t('dash.child.class')}>
            <input id="cp-class" className="g-input" value={f.klass} onChange={set('klass')} required />
          </Field>
          <Field id="cp-lang" label={t('dash.child.language')}>
            <select id="cp-lang" className="g-input" value={f.language} onChange={set('language')}>
              {LANGUAGES.map((l) => <option key={l} value={l} lang={l}>{LANGUAGE_NAMES[l]}</option>)}
            </select>
          </Field>
        </div>
        <Field id="cp-breaks" label={t('dash.child.maxBreaks')} note={t('dash.child.maxBreaksNote')}>
          <select id="cp-breaks" className="g-input g-input--short" value={f.maxBreaks} onChange={set('maxBreaks')} aria-describedby="cp-breaks-note">
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <option key={n} value={String(n)}>{n}</option>)}
          </select>
        </Field>
        <Field id="cp-desc" label={t('dash.child.coachKnow')}>
          <textarea id="cp-desc" className="g-input g-textarea" rows={3} value={f.desc} onChange={set('desc')} />
        </Field>
        <ErrorLine text={error} />
        <div className="g-actions">
          <button type="submit" className="g-btn g-btn--dark" disabled={busy}>{busy ? t('common.saving') : t('dash.child.save')}</button>
        </div>
      </form>
    </Card>
  );
}

function SignInCard() {
  const t = useT();
  const app = useApp();
  const child = app.child;
  const [username, setUsername] = useState(null); // null loading, '' none, false failed
  const [reset, setReset] = useState(false);
  const [cred, setCred] = useState(null);
  useEffect(() => {
    let live = true;
    setUsername(null);
    getChildLogin(app.getToken, child.id)
      .then((r) => { if (live) setUsername(r?.username || ''); })
      .catch((err) => { console.warn('Could not load the child login:', err.message); if (live) setUsername(false); });
    return () => { live = false; };
  }, [app.getToken, child.id]);
  const shown = username === null ? t('common.loading') : username === false ? t('common.unavailable') : username || t('dash.child.none');
  return (
    <Card title={t('grown.child.signIn', { name: child.name })}>
      <div className="g-kv"><span>{t('grown.child.username')}</span><strong id="child-username">{shown}</strong></div>
      <p className="g-note">{t('dash.child.passwordNote')}</p>
      <div><button type="button" className="g-btn" onClick={() => setReset(true)}>{t('dash.child.resetPassword')}</button></div>
      <ResetPasswordDialog open={reset} child={child} onClose={() => setReset(false)} onDone={(c) => { setReset(false); setCred(c); }} />
      <CredentialsDialog cred={cred} onClose={() => setCred(null)} />
    </Card>
  );
}

function PinCard({ say }) {
  const sound = useGrownSound();
  const t = useT();
  const app = useApp();
  const grown = useGrown();
  const [dialog, setDialog] = useState(null); // 'set' | 'remove'
  const [error, setError] = useState('');
  const remove = async () => {
    try {
      await removeCaregiverPin(app.getToken);
      setDialog(null);
      grown.loadPin();
      say(t('dash.pin.removed'));
      sound('settingSaved');
    } catch (err) {
      console.error('Could not remove the PIN:', err.message);
      setError(t('dash.pin.removeFailed'));
    }
  };
  return (
    <Card title={t('grown.pin.title')}>
      <p className="g-note">{t('dash.pin.body')}</p>
      <div className="g-kv"><span>{t('dash.pin.status')}</span>
        <strong id="pin-status">{grown.pin === null ? t('common.unavailable') : t(grown.pin === 'old' ? 'grown.pinOld' : grown.pin ? 'grown.pinOn' : 'grown.pinOff')}</strong></div>
      <div className="g-actions g-actions--start">
        <button type="button" className="g-btn g-btn--dark" onClick={() => setDialog('set')}>{t(grown.pin === true ? 'grown.changePin' : 'grown.setPin')}</button>
        {grown.pin && <button type="button" className="g-btn" onClick={() => { setError(''); setDialog('remove'); }}>{t('grown.removePin')}</button>}
      </div>
      <PinDialog open={dialog === 'set'} onClose={() => setDialog(null)} onSaved={() => { grown.loadPin(); say(t('dash.pin.saved')); }} />
      <ConfirmDialog open={dialog === 'remove'} title={t('grown.removePin')} body={t('grown.pin.removeConfirm')} yes={t('grown.removePin')}
        danger onYes={remove} error={error} onClose={() => setDialog(null)} />
    </Card>
  );
}

function MyLanguageCard({ say }) {
  const t = useT();
  const sound = useGrownSound();
  const { lang, pick: save } = useMyLanguage();
  // The caregiver's own language (users.language): changed only here.
  const pick = async (l) => {
    const ok = await save(l);
    say(savedText(t, ok, l));
    if (ok && l !== lang) sound('settingSaved');
  };
  return (
    <Card title={t('dash.myLang.title')}>
      <p className="g-note">{t('dash.myLang.body')}</p>
      <LanguageButtons value={lang} onPick={pick} label={t('dash.myLang.title')} />
    </Card>
  );
}

function AccountCard() {
  const t = useT();
  const app = useApp();
  const [busy, setBusy] = useState(false);
  return (
    <Card title={t('grown.account')}>
      <div><button type="button" className="g-btn" disabled={busy} onClick={() => { setBusy(true); app.signOutTo('/login'); }}>{t('grown.signOut')}</button></div>
    </Card>
  );
}

export default function SettingsScreen() {
  const t = useT();
  const app = useApp();
  const [adding, setAdding] = useState(false);
  const [msg, say] = useSay();
  return (
    <div className="g-page">
      <header className="g-header"><h1 className="g-h1">{t('grown.nav.settings')}</h1></header>
      <div className="g-cols">
        <div className="g-col">
          <ChildrenCard onAdd={() => setAdding(true)} />
          {app.child && <ProfileCard say={say} />}
        </div>
        <div className="g-col">
          {app.child && <SignInCard />}
          <PinCard say={say} />
          <MyLanguageCard say={say} />
          <SoundsCard />
          <AlertsCard />
          <DataCard />
          <AccountCard />
        </div>
      </div>
      <AddChildFlow open={adding} onClose={() => setAdding(false)} />
      <Announcer msg={msg} />
    </div>
  );
}
