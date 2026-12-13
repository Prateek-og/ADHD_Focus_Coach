'use client';
/**
 * Overview (docs/design/v2 Laptop-Grownups / Mobile-Grownups): the child's
 * day with each task's feedback, Add a task, and Settings (PIN, the child's
 * app language). Also progress and updates, which the old dashboard had,
 * notes from the child that need a look (an urgent one as a banner on top)
 * and what Buddy remembers.
 */
import { useEffect, useState } from 'react';
import { useT, useLanguage, dateLocale, LANGUAGE_NAMES } from '@/i18n';
import { useUser } from '@clerk/nextjs';
import { useApp } from '@/components/app/AppProvider';
import { updateChild } from '@/lib/api';
import { orderTasks } from '@/lib/tasks';
import { showDateTime } from '@/lib/dates';
import { dayHeading, feelingChip, latestFeeling, taskProgress } from '@/lib/grownups';
import { useGrown } from './GrownData';
import { PinDialog } from './GrownDialogs';
import { useGrownSound } from '@/components/sound/SoundProvider';
import { Card, SafetyNote, LanguageButtons, AddChildFlow, useSay, Announcer } from './GrownParts';
import TaskFormDialog, { StepsProblemDialog } from './TaskForm';
import ChildPicker from './ChildPicker';
import { AlertBanner, WorthALookCard, MemoriesCard } from './ChildNotes';
import WeeklyNotes from './WeeklyNotes';

function TodayCard({ onAdd }) {
  const t = useT();
  const app = useApp();
  const grown = useGrown();
  const tasks = orderTasks(app.todayTasks);
  const felt = latestFeeling(grown.feedback.list);
  const done = tasks.filter((x) => taskProgress(x) === 'done').length;
  return (
    <Card title={t('grown.today')} sub={tasks.length ? t('grown.doneOf', { done, total: tasks.length }) : null}>
      {tasks.length ? (
        <ul className="g-list">
          {tasks.map((task) => {
            const chip = feelingChip(felt.get(task.id));
            return (
              <li key={task.id} className="g-row">
                <div className="grow">
                  <div className="g-row-title">{task.title}</div>
                  <div className="g-row-sub">{t(`grown.state.${taskProgress(task)}`)}</div>
                  <SafetyNote status={task.safety_status} />
                </div>
                <span className={`g-chip g-chip--${chip.tone}`}>{t(chip.key)}</span>
              </li>
            );
          })}
        </ul>
      ) : <p className="g-note">{t('grown.noTasks')}</p>}
      {grown.feedback.status === 'error' && <p className="g-note">{t('grown.loadPart')}</p>}
      <button type="button" className="g-add" onClick={onAdd}>{t('grown.addTask')}</button>
    </Card>
  );
}

/** The child's app language, saved on the backend (the child's screens follow it). */
export function ChildLanguage({ say }) {
  const t = useT();
  const app = useApp();
  const sound = useGrownSound();
  const [busy, setBusy] = useState(false);
  const child = app.child;
  const pick = async (lang) => {
    if (lang === child.language) return;
    setBusy(true);
    try {
      await updateChild(app.getToken, child.id, { language: lang });
      await app.load({ quiet: true });
      say(t('grown.langSaved', { name: child.name, lang: LANGUAGE_NAMES[lang] }));
      sound('settingSaved');
    } catch (err) {
      console.error('Could not save the language:', err.message);
      say(t('grown.langFailed'));
    } finally { setBusy(false); }
  };
  // Only the child's screens change; this page stays in the caregiver's own language (set in Settings).
  const label = t('grown.childLang', { name: child.name });
  return (
    <>
      <div className="g-label" id="child-lang-label">{label}</div>
      <p className="g-note g-note--tight" id="child-lang-note">{t('grown.childLangNote', { name: child.name })}</p>
      <LanguageButtons value={child.language || 'en'} onPick={pick} label={label} busy={busy} />
    </>
  );
}

function SettingsCard({ say }) {
  const t = useT();
  const grown = useGrown();
  const [pinOpen, setPinOpen] = useState(false);
  return (
    <Card title={t('grown.settings')}>
      <div className="g-kv">
        <span>{t('grown.pin')}</span>
        <span className="g-kv-end">
          <span className="g-muted">{grown.pin === true ? t('grown.pinOn') : grown.pin === 'old' ? t('grown.pinOld') : grown.pin === false ? t('grown.pinOff') : ''}</span>
          <button type="button" className="g-link" onClick={() => setPinOpen(true)}>{t(grown.pin === true ? 'grown.changePin' : 'grown.setPin')}</button>
        </span>
      </div>
      <ChildLanguage say={say} />
      <PinDialog open={pinOpen} onClose={() => setPinOpen(false)} onSaved={() => { grown.loadPin(); say(t('dash.pin.saved')); }} />
    </Card>
  );
}

function ProgressCard() {
  const t = useT();
  const app = useApp();
  const s = app.summary;
  if (!s) return null;
  const stats = [
    ['grown.stat.streak', s.current_streak],
    ['grown.stat.longest', s.longest_streak],
    ['grown.stat.finished', s.tasks_completed],
    ['grown.stat.steps', s.steps_completed],
    ['grown.stat.rate', `${Math.round((s.completion_rate || 0) * 100)}%`],
    ['grown.stat.points', s.points ?? 0],
  ];
  return (
    <Card title={t('grown.progress')}>
      <dl className="g-stats">
        {stats.map(([k, v]) => <div key={k} className="g-stat"><dd>{v}</dd><dt>{t(k)}</dt></div>)}
      </dl>
    </Card>
  );
}

function UpdatesCard() {
  const t = useT();
  const lang = useLanguage();
  const grown = useGrown();
  const list = grown.notes.list.slice(0, 5);
  const unread = grown.notes.list.filter((n) => !grown.read.has(String(n.id))).length;
  const text = (n) => (n.message_key ? t(n.message_key, n.message_params || {}) : n.message);
  return (
    <Card title={t('grown.updates')} sub={unread ? t('grown.unread', { n: unread }) : null}
      aside={unread ? <button type="button" className="g-link" onClick={grown.markAllRead}>{t('grown.markRead')}</button> : null}>
      {grown.notes.status === 'error' && <p className="g-note">{t('grown.updatesFailed')}</p>}
      {grown.readError && <p className="g-note" role="alert">{t('grown.markReadFailed')}</p>}
      {grown.notes.status === 'ready' && !list.length && <p className="g-note">{t('dash.notes.emptyBody')}</p>}
      {list.length > 0 && (
        <ul className="g-list">
          {list.map((n) => (
            <li key={n.id} className={`g-row g-note-row${grown.read.has(String(n.id)) ? '' : ' g-note-row--new'}`}>
              <span className="g-dot" aria-hidden="true" />
              <div className="grow">
                <div className="g-row-title">{text(n)}</div>
                <div className="g-row-sub">{t(`notify.${n.type}`)} · {showDateTime(n.scheduled_at, dateLocale(lang))}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** A brand-new caregiver (flag written by /login after sign-up) gets the Add child form at once. */
function useFreshSignup() {
  const { user } = useUser();
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (!user?.id) return;
    const key = `focus-buddy-needs-onboarding:${user.id}`;
    try {
      const flag = JSON.parse(localStorage.getItem(key));
      localStorage.removeItem(key);
      if (flag?.at && Date.now() - flag.at < 10 * 60 * 1000) setFresh(true);
    } catch { /* nothing to do */ }
  }, [user?.id]);
  return fresh;
}

export default function OverviewScreen() {
  const t = useT();
  const lang = useLanguage();
  const app = useApp();
  const fresh = useFreshSignup();
  const [dialog, setDialog] = useState(null); // 'task' | 'child'
  const [problem, setProblem] = useState(null);
  const [msg, say] = useSay();
  const child = app.child;

  useEffect(() => { if (fresh && !child) setDialog('child'); }, [fresh, child]);

  if (!child) {
    return (
      <div className="g-page">
        <section className="gcard g-empty">
          <h1 className="g-h1">{t('grown.noChild.title')}</h1>
          <p className="g-note">{t('grown.noChild.body')}</p>
          <button type="button" className="g-btn g-btn--dark" onClick={() => setDialog('child')}>{t('grown.addChild')}</button>
        </section>
        <AddChildFlow open={dialog === 'child'} first={fresh} onClose={() => setDialog(null)} />
      </div>
    );
  }

  const saved = ({ kind, made }) => {
    setDialog(null);
    if (kind === 'added' && made && !made.ok) setProblem(made);
    say(t(kind === 'edited' ? 'dash.task.saved' : made?.ok ? 'grown.tasks.added' : 'grown.tasks.addedNoSteps'));
  };

  return (
    <div className="g-page">
      <header className="g-header">
        <div className="grow">
          <div className="g-day">{dayHeading(t, dateLocale(lang))}</div>
          <h1 className="g-h1">{t('grown.childDay', { name: child.name })}</h1>
        </div>
        <ChildPicker />
      </header>
      <AlertBanner />
      <div className="g-cols">
        <div className="g-col">
          <TodayCard onAdd={() => setDialog('task')} />
          <ProgressCard />
          <WeeklyNotes />
          <MemoriesCard />
        </div>
        <div className="g-col">
          <SettingsCard say={say} />
          <WorthALookCard />
          <UpdatesCard />
        </div>
      </div>
      <TaskFormDialog open={dialog === 'task'} onClose={() => setDialog(null)} onSaved={saved} />
      <StepsProblemDialog problem={problem} onClose={() => setProblem(null)} />
      <Announcer msg={msg} />
    </div>
  );
}
