'use client';
/**
 * Done (docs/design/v2 Laptop-Done / Mobile-Done): "You finished it!", the
 * points this task earned, how it felt, an optional "What helped?", an
 * optional note to Buddy (the grown-up can read it too) and Buddy's reply.
 * The reply is always a fixed line; a worrying note gets the backend's fixed
 * reply. Nothing here waits for AI.
 */
import { useEffect, useState } from 'react';
import { useT } from '@/i18n';
import { useApp } from '@/components/app/AppProvider';
import { StatusPage } from '@/components/app/AppGate';
import Link from 'next/link';
import Icon from '@/components/Icon';
import Buddy, { MOOD } from '@/components/buddy/Buddy';
import { SpeechBubble } from '@/components/ui/bits';
import { getBuddyLines, getTask, getTaskSteps, submitFeedback } from '@/lib/api';
import { doneMoment, lineText, pickLine } from '@/lib/buddyLines';
import { isNotFound } from '@/lib/devErrors';
import { isDone } from '@/lib/tasks';
import { useWide } from '@/lib/useMedia';
import { useAvatar, wornLook } from '@/lib/avatar';
import SoundToggle from '@/components/sound/SoundToggle';
import { FEELINGS, HELPED, NOTE_MAX, feedbackBody, replyFor, taskPoints } from '@/lib/doneScreen';

function DoneQuestions({ wide, onSent, taskId }) {
  const t = useT();
  const app = useApp();
  const [pick, setPick] = useState(null);
  const [helped, setHelped] = useState(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const send = async (body) => {
    if (!body) { onSent({ answer: null }); return; }
    setSaving(true);
    setFailed(false);
    try {
      const res = await submitFeedback(app.getToken, taskId, body);
      onSent({ answer: body.task_difficulty ?? null, noted: Boolean(body.comment), worry: res?.reply ?? null });
    } catch (err) {
      // Not sent: say so and keep the answers, so one tap tries again.
      console.error('Feedback save failed:', err.message);
      setFailed(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="done-ask">
      <h2 className="done-q" id="feel-q">{t('done.question')}</h2>
      <div role="group" aria-labelledby="feel-q" className={`feel-grid${wide ? ' feel-grid--4' : ''}`}>
        {FEELINGS.map((f) => (
          <button
            key={f.code} type="button" className="feel-btn" aria-pressed={pick === f.code}
            onClick={() => setPick(f.code)} disabled={saving}
          >
            <Icon name={f.icon} size={40} strokeWidth={2} />
            {t(`done.feel.${f.code}`)}
          </button>
        ))}
      </div>
      <h3 className="done-q2" id="helped-q">{t('done.helped.question')}</h3>
      <div role="group" aria-labelledby="helped-q" className="helped-row">
        {HELPED.map((h) => (
          <button
            key={h} type="button" className="helped-btn" aria-pressed={helped === h} disabled={saving}
            onClick={() => setHelped((x) => (x === h ? null : h))}
          >
            {t(`done.helped.${h}`)}
          </button>
        ))}
      </div>
      <div className="done-note">
        <label className="done-q2" htmlFor="done-note">{t('done.note.label')}</label>
        <textarea
          id="done-note" className="done-note-box" rows={wide ? 3 : 2} maxLength={NOTE_MAX}
          value={note} onChange={(e) => setNote(e.target.value)} disabled={saving}
          aria-describedby="done-note-hint done-note-count"
        />
        <div className="done-note-foot">
          <span id="done-note-hint">{t('done.note.hint')}</span>
          <span id="done-note-count" aria-live="polite">{t('done.note.count', { n: note.length, max: NOTE_MAX })}</span>
        </div>
      </div>
      {failed && <p className="form-error" role="alert">{t('done.failed')}</p>}
      <div className="done-row">
        <button type="button" className="cta cta-secondary done-skip" onClick={() => send(null)} disabled={saving}>{t('done.skip')}</button>
        <button type="button" className="cta cta-primary grow" onClick={() => send(feedbackBody({ answer: pick, helped, note }))} disabled={saving}>
          {saving ? t('done.saving') : t('done.send')}
        </button>
      </div>
    </div>
  );
}

export default function DoneScreen({ taskId }) {
  const t = useT();
  const app = useApp();
  const wide = useWide();
  const look = wornLook(useAvatar(), app.points, app.unlockLevels);
  const [data, setData] = useState({ status: 'loading' });
  const [sent, setSent] = useState(undefined); // undefined: still asking; else {answer, noted, worry}
  const [pack, setPack] = useState(null); // Buddy's lines: task_done, or hard_day after a hard task

  useEffect(() => {
    let off = false;
    Promise.all([getTask(app.getToken, taskId), getTaskSteps(app.getToken, taskId)])
      .then(([task, steps]) => { if (!off) setData({ status: 'ready', task, steps }); })
      .catch((err) => {
        console.error('Could not load the finished task:', err.message);
        if (!off) setData({ status: isNotFound(err) ? 'gone' : 'error' });
      });
    // Buddy's lines in the background: the fixed line shows until they arrive.
    getBuddyLines(app.getToken, taskId)
      .then((p) => { if (!off) setPack(p); })
      .catch((err) => console.warn('Buddy\'s lines did not load; using the fixed line:', err.message));
    return () => { off = true; };
  }, [app.getToken, taskId]);

  if (data.status === 'loading') {
    return <StatusPage mood={MOOD.happy}><p className="status-text" role="status">{t('common.loading')}</p></StatusPage>;
  }
  if (data.status !== 'ready' || !isDone(data.task)) {
    const key = data.status === 'gone' ? 'task.gone' : data.status === 'error' ? 'app.loadFailed' : 'done.notYet';
    const toFocus = data.status === 'ready';
    return (
      <StatusPage mood={MOOD.encouraging}>
        <p className="status-text" role="alert">{t(key)}</p>
        <Link href={toFocus ? `/focus/${taskId}` : '/'} className="cta cta-primary cta--60">
          {toFocus ? t('done.toFocus') : t('session.backToday')}
        </Link>
      </StatusPage>
    );
  }

  const points = taskPoints(data.task, data.steps);
  const cheer = pickLine(pack, doneMoment(pack), data.task.id);
  const r = sent === undefined ? null : replyFor(sent.answer, sent);
  const onSent = (result) => { setSent(result); app.refresh(); };

  return (
    <main className={`done ${wide ? 'done--wide' : 'done--narrow'}`}>
      <SoundToggle className="done-sound" />
      <div className="done-hero">
        <Buddy mood={cheer.mood} size={wide ? 240 : 150} character={look.character} accessories={look.accessories}
          saying={r ? null : lineText(t, cheer)} cue="celebrate" />
        <h1 className="done-title">{t('done.title')}</h1>
        {/* Only when the question is still open: the reply below replaces it. */}
        {!r && <SpeechBubble tail="top" size={wide ? 'md' : 'sm'} live>{lineText(t, cheer)}</SpeechBubble>}
        <div className="done-meta">
          <span className="done-task">{data.task.title}</span>
          <span className="points-pill">
            <Icon name="star" size={22} color="#B8650A" />
            <span className="points-pill-n" aria-hidden="true">+{points}</span>
            <span className="sr-only">{t('done.pointsEarned', { n: points })}</span>
          </span>
        </div>
      </div>
      <section className="done-card">
        {r ? (
          <div className="done-reply">
            <div className="buddy-row">
              <Buddy mood={r.mood} size={wide ? 110 : 84} character={look.character} accessories={look.accessories} saying={lineText(t, r)} />
              <SpeechBubble size={wide ? 'md' : 'sm'} live>{lineText(t, r)}</SpeechBubble>
            </div>
            <Link href="/" className={`cta cta-primary ${wide ? 'cta--62' : 'cta--60'}`}>
              <Icon name="today" size={22} color="#12330A" />{t('session.backToday')}
            </Link>
          </div>
        ) : (
          <DoneQuestions wide={wide} taskId={taskId} onSent={onSent} />
        )}
      </section>
    </main>
  );
}
