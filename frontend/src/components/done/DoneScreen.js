'use client';
/**
 * Done (docs/design/v2 Laptop-Done / Mobile-Done): "You finished it!", the
 * points this task earned, one question (how did it feel?) and Buddy's reply.
 */
import { useEffect, useState } from 'react';
import { useT } from '@/i18n';
import { useApp } from '@/components/app/AppProvider';
import { StatusPage } from '@/components/app/AppGate';
import Link from 'next/link';
import Icon from '@/components/Icon';
import Buddy from '@/components/buddy/Buddy';
import { SpeechBubble } from '@/components/ui/bits';
import { getBuddyLines, getTask, getTaskSteps, submitFeedback } from '@/lib/api';
import { doneMoment, lineText, pickLine } from '@/lib/buddyLines';
import { isNotFound } from '@/lib/devErrors';
import { isDone } from '@/lib/tasks';
import { useWide } from '@/lib/useMedia';
import { useAvatar, wornLook } from '@/lib/avatar';
import { FEELINGS, feedbackBody, replyFor, taskPoints } from '@/lib/doneScreen';

function FeelQuestion({ wide, onSent, taskId }) {
  const t = useT();
  const app = useApp();
  const [pick, setPick] = useState(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const send = async (answer) => {
    if (!answer) { onSent(null); return; }
    setSaving(true);
    setFailed(false);
    try {
      await submitFeedback(app.getToken, taskId, feedbackBody(answer));
      onSent(answer);
    } catch (err) {
      // Not sent: say so and keep the answer, so one tap tries again.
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
      {failed && <p className="form-error" role="alert">{t('done.failed')}</p>}
      <div className="done-row">
        <button type="button" className="cta cta-secondary done-skip" onClick={() => send(null)} disabled={saving}>{t('done.skip')}</button>
        <button type="button" className="cta cta-primary grow" onClick={() => send(pick)} disabled={saving}>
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
  const [reply, setReply] = useState(undefined); // undefined: still asking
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
    return <StatusPage mood="cheer"><p className="status-text" role="status">{t('common.loading')}</p></StatusPage>;
  }
  if (data.status !== 'ready' || !isDone(data.task)) {
    const key = data.status === 'gone' ? 'task.gone' : data.status === 'error' ? 'app.loadFailed' : 'done.notYet';
    const toFocus = data.status === 'ready';
    return (
      <StatusPage mood="encourage">
        <p className="status-text" role="alert">{t(key)}</p>
        <Link href={toFocus ? `/focus/${taskId}` : '/'} className="cta cta-primary cta--60">
          {toFocus ? t('done.toFocus') : t('session.backToday')}
        </Link>
      </StatusPage>
    );
  }

  const points = taskPoints(data.task, data.steps);
  const cheer = pickLine(pack, doneMoment(pack), data.task.id);
  const r = reply === undefined ? null : replyFor(reply);
  const onSent = (answer) => { setReply(answer); app.refresh(); };

  return (
    <main className={`done ${wide ? 'done--wide' : 'done--narrow'}`}>
      <div className="done-hero">
        <Buddy mood={cheer.mood} size={wide ? 240 : 150} character={look.character} accessory={look.accessory} />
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
              <Buddy mood={r.mood} size={wide ? 110 : 84} character={look.character} accessory={look.accessory} />
              <SpeechBubble size={wide ? 'md' : 'sm'} live>{t(r.key)}</SpeechBubble>
            </div>
            <Link href="/" className={`cta cta-primary ${wide ? 'cta--62' : 'cta--60'}`}>
              <Icon name="today" size={22} color="#12330A" />{t('session.backToday')}
            </Link>
          </div>
        ) : (
          <FeelQuestion wide={wide} taskId={taskId} onSent={onSent} />
        )}
      </section>
    </main>
  );
}
