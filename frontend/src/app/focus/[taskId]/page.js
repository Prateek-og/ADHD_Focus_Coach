'use client';
import '@/legacy/legacy.css'; // TEMPORARY (Phase 3): removed with this page

import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@clerk/nextjs';
import { useParams, useRouter } from 'next/navigation';
import {
  getTask,
  getTaskSteps,
  startFocus,
  getFocusState,
  completeStep,
  handleStuck,
  takeBreak,
  resumeFocus,
  letsGo,
  submitFeedback,
} from '@/lib/api';
import { useT } from '@/i18n';
import { apiDate } from '@/lib/dates';
import { isNotFound } from '@/lib/devErrors';
import { clockText } from '@/lib/focusTimer';

// ─── Buddy Avatar ────────────────────────────────────────────────────────────
function Eye({ type, cx, cy }) {
  if (type === 'circle') return <circle cx={cx} cy={cy} r="5" fill="#451A03" />;
  if (type === 'arc')    return <path d={`M${cx-5} ${cy} Q${cx} ${cy-6} ${cx+5} ${cy}`} stroke="#451A03" strokeWidth="2.5" fill="none" strokeLinecap="round"/>;
  if (type === 'squint') return <line x1={cx-5} y1={cy} x2={cx+5} y2={cy} stroke="#451A03" strokeWidth="2.5" strokeLinecap="round"/>;
  if (type === 'star')   return <text x={cx-6} y={cy+5} fontSize="12" fill="#f59e0b">★</text>;
  if (type === 'half')   return <path d={`M${cx-5} ${cy-1} Q${cx} ${cy+5} ${cx+5} ${cy-1}`} stroke="#451A03" strokeWidth="2.5" fill="none"/>;
  return <circle cx={cx} cy={cy} r="5" fill="#451A03" />;
}

function BuddyAvatar({ mood = 'idle' }) {
  const t = useT();
  // moods: idle | happy | thinking | excited | sleepy | break
  const moodColors = {
    idle:     { body: '#FFE4B5', ear: '#f59e0b' },
    happy:    { body: '#FFF9C4', ear: '#f59e0b' },
    thinking: { body: '#E8EAF6', ear: '#7986CB' },
    excited:  { body: '#FFF3E0', ear: '#FF9800' },
    sleepy:   { body: '#F3E5F5', ear: '#AB47BC' },
    break:    { body: '#E8F5E9', ear: '#66BB6A' },
  };
  const c = moodColors[mood] || moodColors.idle;

  // Eye expressions
  const eyes = {
    idle:     { left: 'circle', right: 'circle' },
    happy:    { left: 'arc',    right: 'arc'    },
    thinking: { left: 'circle', right: 'squint' },
    excited:  { left: 'star',   right: 'star'   },
    sleepy:   { left: 'half',   right: 'half'   },
    break:    { left: 'arc',    right: 'arc'    },
  }[mood] || { left: 'circle', right: 'circle' };

  return (
    <div style={{ position: 'relative', width: 120, height: 120, margin: '0 auto 8px' }}>
      <svg viewBox="0 0 120 120" width="120" height="120" aria-label={t('focus.buddyAlt')}>
        <ellipse cx="60" cy="112" rx="35" ry="6" fill="currentColor" opacity="0.1" />
        {/* Ears */}
        <path d="M30 45C15 25 5 50 15 75Q25 65 35 60Z" fill={c.ear} />
        <path d="M90 45C105 25 115 50 105 75Q95 65 85 60Z" fill={c.ear} />
        {/* Head */}
        <path d="M30 45C30 15 90 15 90 45 100 75 85 95 60 95 35 95 20 75 30 45Z" fill={c.body} />
        {/* Left ear patch */}
        <path d="M25 45C25 35 50 35 50 50 50 65 30 65 25 45Z" fill={c.ear} />
        {/* Eyes */}
        <Eye type={eyes.left}  cx={38} cy={50} />
        <Eye type={eyes.right} cx={82} cy={50} />
        {/* Eye shine */}
        {mood !== 'sleepy' && <><circle cx="36.5" cy="47" r="1.5" fill="#fff" /><circle cx="80.5" cy="47" r="1.5" fill="#fff" /></>}
        {/* Muzzle */}
        <ellipse cx="60" cy="72" rx="22" ry="16" fill="#FFF8DC" />
        {/* Nose */}
        <path d="M52 65Q60 62 68 65C68 76 52 76 52 65" fill="#451A03" />
        {/* Smile */}
        {(mood === 'happy' || mood === 'excited' || mood === 'break') && (
          <path d="M50 78C55 86 65 86 70 78" stroke="#451A03" strokeWidth="2.5" strokeLinecap="round" fill="none" />
        )}
        {/* Thinking dots */}
        {mood === 'thinking' && (
          <>
            <circle cx="90" cy="30" r="4" fill="#7986CB" opacity="0.7" />
            <circle cx="100" cy="22" r="3" fill="#7986CB" opacity="0.5" />
            <circle cx="108" cy="16" r="2" fill="#7986CB" opacity="0.3" />
          </>
        )}
        {/* Excited sparkles */}
        {mood === 'excited' && (
          <>
            <text x="8" y="30" fontSize="14">✨</text>
            <text x="95" y="30" fontSize="14">✨</text>
          </>
        )}
        {/* Zzz for sleepy */}
        {mood === 'sleepy' && <text x="85" y="25" fontSize="14" fill="#AB47BC">💤</text>}
      </svg>
    </div>
  );
}

// ─── Speech Bubble ────────────────────────────────────────────────────────────
function SpeechBubble({ message, color = '#6366f1' }) {
  if (!message) return null;
  return (
    <div style={{
      background: `${color}15`,
      border: `2px solid ${color}40`,
      borderRadius: 16,
      padding: '12px 18px',
      maxWidth: 320,
      margin: '0 auto 16px',
      position: 'relative',
      textAlign: 'center',
      fontWeight: 700,
      color: '#1e293b',
      fontSize: '1rem',
      lineHeight: 1.5,
    }}>
      {message}
      <div style={{
        position: 'absolute', top: -12, left: '50%', transform: 'translateX(-50%)',
        width: 0, height: 0,
        borderLeft: '10px solid transparent',
        borderRight: '10px solid transparent',
        borderBottom: `12px solid ${color}40`,
      }} />
    </div>
  );
}

// ─── Step Card ────────────────────────────────────────────────────────────────
function StepCard({ step, isCurrent, isCompleted }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 12,
      padding: '14px 18px',
      borderRadius: 14,
      background: isCompleted ? '#f0fdf4' : isCurrent ? '#eef2ff' : '#f8fafc',
      border: `2px solid ${isCompleted ? '#86efac' : isCurrent ? '#a5b4fc' : '#e2e8f0'}`,
      marginBottom: 10,
      transition: 'all 0.3s ease',
    }}>
      <div style={{
        width: 32, height: 32, borderRadius: '50%', flexShrink: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: isCompleted ? '#22c55e' : isCurrent ? '#6366f1' : '#e2e8f0',
        color: isCompleted || isCurrent ? 'white' : '#94a3b8',
        fontWeight: 800, fontSize: 14,
      }}>
        {isCompleted ? '✓' : step.position}
      </div>
      <div style={{ flex: 1 }}>
        <div style={{
          fontWeight: 700, color: isCompleted ? '#15803d' : isCurrent ? '#3730a3' : '#64748b',
          textDecoration: isCompleted ? 'line-through' : 'none',
          fontSize: '0.95rem',
        }}>
          {step.instruction || step.title || step.description}
        </div>
        {step.hint && isCurrent && (
          <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: 4 }}>💡 {step.hint}</div>
        )}
      </div>
      {isCurrent && <div style={{ fontSize: 20 }}>👆</div>}
    </div>
  );
}

// ─── Feedback Modal ───────────────────────────────────────────────────────────
// Answer codes match the backend schema (app/schemas/feedback.py); the text
// comes from feedbackQ.<key> and feedback.<key>.<CODE> in the locale files.
const FEEDBACK_QUESTIONS = [
  { key: 'task_difficulty', options: ['SUPER_EASY', 'A_LITTLE_EASY', 'JUST_OKAY', 'A_LITTLE_DIFFICULT', 'VERY_DIFFICULT'] },
  { key: 'hardest_part', options: ['GETTING_STARTED', 'UNDERSTANDING', 'STAYING_FOCUSED', 'REMEMBERING_NEXT_STEP', 'NOTHING_DIFFICULT'] },
  { key: 'helped_by', options: ['SMALL_STEPS', 'TIMER', 'ENCOURAGEMENT', 'SHORT_BREAKS', 'QUIET_SPACE'] },
  { key: 'instruction_clarity', options: ['VERY_CLEAR', 'MOSTLY_CLEAR', 'NEEDED_EXPLANATION', 'NEEDED_REPETITION', 'UNCLEAR'] },
  { key: 'focus_level', options: ['ALMOST_WHOLE_TIME', 'MOST_OF_THE_TIME', 'SOMETIMES', 'LITTLE_OF_THE_TIME', 'HARD_TO_FOCUS'] },
  { key: 'when_stuck', options: ['TRIED_AGAIN', 'CHECKED_INSTRUCTIONS', 'ASKED_FOR_HELP', 'TOOK_A_BREAK', 'DID_NOT_KNOW_WHAT_TO_DO'] },
  { key: 'next_time', options: ['SMALLER_STEPS', 'TIMER', 'MORE_BREAKS', 'MORE_ENCOURAGEMENT', 'NO_CHANGE'] },
];

const STUCK_REASONS = ['CONFUSED', 'TOO_HARD', 'NEED_BREAK', 'TOO_LONG'];

function FeedbackModal({ taskId, onClose, getToken }) {
  const [answers, setAnswers] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [failed, setFailed] = useState(false);
  const t = useT();
  const answeredCount = Object.values(answers).filter(Boolean).length;

  const submit = async () => {
    if (answeredCount === 0) return;
    setSubmitting(true);
    setFailed(false);
    try {
      await submitFeedback(getToken, taskId, answers);
    } catch (e) {
      // Don't close as if it worked: say so and let the child try again.
      console.error('Feedback save failed:', e.message);
      setFailed(true);
      setSubmitting(false);
      return;
    }
    onClose();
  };

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999,
    }}>
      <div style={{
        background: 'white', borderRadius: 24, padding: 28,
        maxWidth: 400, width: '92%', textAlign: 'center',
      }}>
        <BuddyAvatar mood="excited" />
        <h2 style={{ fontWeight: 800, fontSize: '1.4rem', marginBottom: 6 }}>{t('focus.feedback.heading')}</h2>
        <p style={{ color: '#64748b', marginBottom: 16, fontSize: '0.9rem' }}>
          {t('focus.feedback.intro')}
        </p>
        {failed && <p style={{ color: '#9f1239', fontWeight: 700, marginBottom: 12 }}>{t('focus.feedback.failed')}</p>}
        <div style={{ maxHeight: '52vh', overflowY: 'auto', textAlign: 'left', marginBottom: 16, paddingRight: 4 }}>
          {FEEDBACK_QUESTIONS.map(q => (
            <div key={q.key} style={{ marginBottom: 14 }}>
              <div style={{ fontWeight: 800, fontSize: '0.88rem', marginBottom: 6, color: '#334155' }}>
                {t(`feedbackQ.${q.key}`)}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {q.options.map(code => {
                  const selected = answers[q.key] === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setAnswers(a => ({ ...a, [q.key]: selected ? null : code }))}
                      style={{
                        padding: '6px 10px', borderRadius: 99, border: `2px solid ${selected ? '#6366f1' : '#e2e8f0'}`,
                        background: selected ? '#eef2ff' : 'white', fontWeight: 700, fontSize: '0.78rem',
                        cursor: 'pointer', transition: 'all 0.15s',
                      }}
                    >
                      {t(`feedback.${q.key}.${code}`)}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={onClose} style={{
            flex: 1, padding: '12px', borderRadius: 12, border: '2px solid #e2e8f0',
            background: 'white', fontWeight: 700, cursor: 'pointer',
          }}>{t('focus.feedback.skip')}</button>
          <button onClick={submit} disabled={answeredCount === 0 || submitting} style={{
            flex: 2, padding: '12px', borderRadius: 12, border: 'none',
            background: answeredCount ? '#6366f1' : '#e2e8f0', color: answeredCount ? 'white' : '#94a3b8',
            fontWeight: 800, cursor: answeredCount ? 'pointer' : 'default', fontSize: '1rem',
          }}>
            {submitting ? t('focus.feedback.saving') : answeredCount ? t('focus.feedback.submitCount', { n: answeredCount }) : t('focus.feedback.submit')}
          </button>
        </div>
      </div>
    </div>
  );
}

// Counts down a short break. At zero it invites the child back; nothing is forced.
function BreakClock({ startedAt, seconds }) {
  const t = useT();
  const ends = (apiDate(startedAt)?.getTime() || 0) + seconds * 1000;
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const tick = () => setLeft(Math.min(seconds, Math.ceil((ends - Date.now()) / 1000)));
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [ends, seconds]);
  return (
    <p className="tnum" style={{ fontWeight: 800, fontSize: left > 0 ? '2.2rem' : '1.1rem', marginBottom: 8 }}>
      {left > 0 ? clockText(left) : t('break.over')}
    </p>
  );
}

// ─── Main Focus Page ──────────────────────────────────────────────────────────
export default function FocusPage() {
  const { taskId } = useParams();
  const router = useRouter();
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const t = useT();

  const [task, setTask]           = useState(null);
  const [steps, setSteps]         = useState([]);
  const [focusState, setFocusState] = useState(null); // { focus_state, task_status, current_step, current_step_position }
  const [phase, setPhase]         = useState('loading'); // loading | not_started | active | break | stuck | completed | error
  const [buddyMood, setBuddyMood] = useState('idle');
  const [buddyMsg, setBuddyMsg]   = useState('');
  const [stuckReason, setStuckReason] = useState('');
  const [showFeedback, setShowFeedback] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError]         = useState('');
  const pollRef = useRef(null);

  // A failed action. A task that was deleted, or hidden by the safety check,
  // while on screen gets its own kind message instead of "try again".
  const fail = useCallback((e, message) => {
    console.error('Focus action failed:', e.message);
    if (isNotFound(e)) { setError(t('task.gone')); setPhase('error'); setShowFeedback(false); }
    else setError(message);
  }, [t]);

  // ── Poll focus state ─────────────────────────────────────────
  const pollState = useCallback(async () => {
    try {
      const fs = await getFocusState(getToken, taskId);
      setFocusState(fs);
      const st = fs.focus_state?.split('.').pop().toUpperCase();
      if (st === 'INACTIVE') {
        setBuddyMood('sleepy');
        setBuddyMsg(t('focus.msg.inactive'));
      } else if (st === 'BREAK') {
        setBuddyMood('break');
        setBuddyMsg(t('focus.msg.break'));
      } else if (st === 'COMPLETED') {
        setBuddyMood('excited');
        setBuddyMsg(t('focus.msg.completed'));
      } else if (st === 'ACTIVE') {
        setBuddyMood('happy');
      }
    } catch (e) {
      if (isNotFound(e)) fail(e);
      else console.warn('Could not refresh focus state:', e.message);
    }
  }, [getToken, taskId, t, fail]);

  // ── Load task + steps ────────────────────────────────────────
  const loadTask = useCallback(async () => {
    if (!isLoaded || !isSignedIn) return;
    try {
      const [loaded, s] = await Promise.all([
        getTask(getToken, taskId),
        getTaskSteps(getToken, taskId),
      ]);
      setTask(loaded);
      setSteps(s);

      const taskStatus = loaded.status?.split('.').pop().toUpperCase();
      const fsState = loaded.focus_state?.split('.').pop().toUpperCase();

      if (taskStatus === 'COMPLETED' || fsState === 'COMPLETED') {
        setPhase('completed');
        setBuddyMood('excited');
        setBuddyMsg(t('focus.msg.completed'));
      } else if (fsState === 'BREAK') {
        setPhase('break');
        setBuddyMood('break');
        setBuddyMsg(t('focus.msg.break'));
        await pollState(); // the break clock and the number of breaks left
      } else if (fsState === 'ACTIVE' || fsState === 'INACTIVE') {
        setPhase('active');
        setBuddyMood(fsState === 'INACTIVE' ? 'sleepy' : 'happy');
        setBuddyMsg(fsState === 'INACTIVE' ? t('focus.msg.inactive') : t('focus.msg.active'));
        await pollState();
      } else {
        if (s.length === 0) {
          setPhase('no_steps');
          setBuddyMood('thinking');
          setBuddyMsg(t('focus.msg.noSteps'));
        } else {
          setPhase('not_started');
          setBuddyMood('idle');
          setBuddyMsg(t('focus.msg.ready', { n: s.length }));
        }
      }
    } catch (e) {
      fail(e, t('focus.loadFailed')); setPhase('error');
    }
  }, [isLoaded, isSignedIn, getToken, taskId, pollState, t, fail]);

  useEffect(() => { loadTask(); }, [loadTask]);

  useEffect(() => {
    if (phase === 'active') {
      pollRef.current = setInterval(pollState, 5000);
    } else {
      clearInterval(pollRef.current);
    }
    return () => clearInterval(pollRef.current);
  }, [phase, pollState]);

  // ── Actions ──────────────────────────────────────────────────
  const doStart = async () => {
    setActionLoading(true); setError('');
    try {
      await startFocus(getToken, taskId);
      setPhase('active'); setBuddyMood('happy');
      setBuddyMsg(t('focus.msg.started'));
      await pollState();
    } catch (e) { fail(e, t('focus.actionFailed')); }
    finally { setActionLoading(false); }
  };

  const currentStep =
    focusState?.current_step ||
    steps.find(s => s.position === focusState?.current_step_position) ||
    steps.find(s => s.status !== 'COMPLETED');
  const completedCount = steps.filter(s => s.status === 'COMPLETED').length;

  const doDone = async () => {
    if (!currentStep) return;
    setActionLoading(true); setError('');
    try {
      const res = await completeStep(getToken, taskId, currentStep.id, currentStep.position);
      const outcome = res.result?.split('.').pop().toUpperCase();
      if (outcome === 'TASK_COMPLETED') {
        setPhase('completed'); setBuddyMood('excited');
        setBuddyMsg(t('focus.msg.allDone'));
        setShowFeedback(true);
      } else {
        setBuddyMood('happy');
        setBuddyMsg(t('focus.msg.nextStep'));
      }
      await loadTask();
    } catch (e) { fail(e, t('focus.actionFailed')); }
    finally { setActionLoading(false); }
  };

  // The caregiver sets how many breaks a task has: say so instead of "try again".
  const breakUsed = focusState?.breaks_left === 0;
  const sayBreakUsed = () => {
    setError(''); setPhase('active'); setStuckReason('');
    setBuddyMood('happy'); setBuddyMsg(t('focus.msg.breakUsed'));
  };

  const doStuck = async () => {
    if (!currentStep) return;
    if (stuckReason === 'NEED_BREAK' && breakUsed) return sayBreakUsed();
    setActionLoading(true); setError('');
    try {
      const res = await handleStuck(getToken, taskId, currentStep.id, stuckReason || 'CONFUSED', currentStep.position);
      setBuddyMood('thinking');
      // res.message is an English status line from the API; Buddy speaks the child's language.
      setBuddyMsg(res?.outcome === 'BREAK' ? t('focus.msg.breakStarted') : t('focus.msg.stuckHelped'));
      setPhase('active');
      setStuckReason('');
      await loadTask();
    } catch (e) { fail(e, t('focus.actionFailed')); }
    finally { setActionLoading(false); }
  };

  const doBreak = async () => {
    if (breakUsed) return sayBreakUsed();
    setActionLoading(true); setError('');
    try {
      await takeBreak(getToken, taskId);
      setPhase('break'); setBuddyMood('break');
      setBuddyMsg(t('focus.msg.breakStarted'));
      await pollState();
    } catch (e) { fail(e, t('focus.actionFailed')); }
    finally { setActionLoading(false); }
  };

  const doResume = async () => {
    setActionLoading(true);
    try {
      await resumeFocus(getToken, taskId);
      setPhase('active'); setBuddyMood('happy');
      setBuddyMsg(t('focus.msg.resumed'));
      await pollState();
    } catch (e) { fail(e, t('focus.actionFailed')); }
    finally { setActionLoading(false); }
  };

  const doLetsGo = async () => {
    setActionLoading(true);
    try {
      await letsGo(getToken, taskId);
      setPhase('active'); setBuddyMood('happy');
      setBuddyMsg(t('focus.msg.letsGo'));
      await pollState();
    } catch (e) { fail(e, t('focus.actionFailed')); }
    finally { setActionLoading(false); }
  };

  // ── Render ───────────────────────────────────────────────────
  if (!isLoaded || phase === 'loading') {
    return <main className="report-main" style={{ textAlign: 'center' }}>{t('common.loading')}</main>;
  }

  if (phase === 'error') {
    return (
      <main className="report-main" style={{ textAlign: 'center', alignItems: 'center', gap: 16 }}>
        <p style={{ color: '#dc2626' }}>{error}</p>
        <button onClick={() => router.push('/tasks')} style={{ ...btnStyle('#6366f1'), flex: 'none' }}>{t('focus.backToTasks')}</button>
      </main>
    );
  }

  const progress = steps.length > 0 ? Math.round((completedCount / steps.length) * 100) : 0;

  return (
    <main className="report-main">
    <div style={{ width: '100%', maxWidth: 480, margin: '0 auto', paddingBottom: 60 }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
        <button onClick={() => router.push('/tasks')} style={{
          background: 'none', border: 'none', fontSize: 20, cursor: 'pointer', color: '#6366f1',
        }}>←</button>
        <div style={{ flex: 1 }}>
          <h1 style={{ fontWeight: 800, fontSize: '1.3rem', margin: 0 }}>{task?.title || t('focus.sessionTitle')}</h1>
          <p style={{ color: '#64748b', fontSize: '0.85rem', margin: 0 }}>{t('focus.meta', { minutes: task?.estimated_minutes || '?', n: steps.length })}</p>
        </div>
      </div>

      {/* Progress Bar */}
      {steps.length > 0 && (
        <div style={{ marginBottom: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', fontWeight: 700, color: '#64748b', marginBottom: 6 }}>
            <span>{t('focus.progress', { done: completedCount, total: steps.length })}</span>
            <span>{progress}%</span>
          </div>
          <div style={{ height: 10, background: '#e2e8f0', borderRadius: 99 }}>
            <div style={{
              height: '100%', background: 'linear-gradient(90deg, #6366f1, #f59e0b)',
              borderRadius: 99, width: `${progress}%`, transition: 'width 0.5s ease',
            }} />
          </div>
        </div>
      )}

      {/* Buddy + Message */}
      <div style={{ textAlign: 'center', marginBottom: 20 }}>
        <BuddyAvatar mood={buddyMood} />
        <SpeechBubble message={buddyMsg} />
      </div>

      {/* Error */}
      {error && (
        <div style={{ background: '#fff1f2', color: '#9f1239', padding: '10px 14px', borderRadius: 10, marginBottom: 14, fontWeight: 600, fontSize: '0.9rem' }}>
          {error}
        </div>
      )}

      {/* ── NOT STARTED ── */}
      {phase === 'not_started' && (
        <>
          <div style={{ marginBottom: 16 }}>
            {steps.map(s => <StepCard key={s.id} step={s} isCurrent={false} isCompleted={false} />)}
          </div>
          <button onClick={doStart} disabled={actionLoading} style={btnStyle('#6366f1', actionLoading)}>
            {actionLoading ? t('focus.starting') : t('focus.start')}
          </button>
        </>
      )}

      {/* ── NO STEPS (need breakdown first) ── */}
      {phase === 'no_steps' && (
        <div style={{ textAlign: 'center', padding: 24 }}>
          <p style={{ color: '#64748b', marginBottom: 16 }}>{t('focus.noSteps')}</p>
          <button onClick={() => router.push('/tasks')} style={btnStyle('#6366f1')}>{t('focus.goMakeSteps')}</button>
        </div>
      )}

      {/* ── ACTIVE ── */}
      {phase === 'active' && (
        <>
          <div style={{ marginBottom: 16 }}>
            {steps.map(s => (
              <StepCard
                key={s.id}
                step={s}
                isCurrent={s.id === currentStep?.id}
                isCompleted={s.status === 'COMPLETED'}
              />
            ))}
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button onClick={doDone} disabled={actionLoading || !currentStep} style={btnStyle('#22c55e', actionLoading || !currentStep)}>
              {t('focus.done')}
            </button>
            <button onClick={() => setPhase('stuck')} disabled={actionLoading} style={btnStyle('#f59e0b', actionLoading)}>
              {t('focus.stuck')}
            </button>
            <button onClick={doBreak} disabled={actionLoading} style={{ ...btnStyle('#e2e8f0', actionLoading), color: '#475569' }}>
              {t('focus.break')}
            </button>
          </div>
        </>
      )}

      {/* ── STUCK ── */}
      {phase === 'stuck' && (
        <div style={{ textAlign: 'center' }}>
          <p style={{ fontWeight: 700, marginBottom: 12, color: '#475569' }}>{t('focus.stuck.question')}</p>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
            {STUCK_REASONS.map(reason => (
              <button key={reason} onClick={() => setStuckReason(reason)} style={{
                padding: '12px 8px', borderRadius: 12, fontWeight: 700, fontSize: '0.9rem',
                border: `2px solid ${stuckReason === reason ? '#6366f1' : '#e2e8f0'}`,
                background: stuckReason === reason ? '#eef2ff' : 'white',
                cursor: 'pointer',
              }}>{t(`focus.stuck.${reason}`)}</button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button onClick={() => { setPhase('active'); setStuckReason(''); }} style={{ ...btnStyle('#e2e8f0'), color: '#475569' }}>
              {t('common.cancel')}
            </button>
            <button onClick={doStuck} disabled={!stuckReason || actionLoading} style={btnStyle('#6366f1', !stuckReason || actionLoading)}>
              {actionLoading ? t('focus.stuck.thinking') : t('focus.stuck.ask')}
            </button>
          </div>
        </div>
      )}

      {/* ── BREAK ── */}
      {phase === 'break' && (
        <div style={{ textAlign: 'center' }}>
          {focusState?.break_duration_seconds && (
            <BreakClock startedAt={focusState.break_started_at} seconds={focusState.break_duration_seconds} />
          )}
          <p style={{ fontWeight: 700, color: '#64748b', marginBottom: 8 }}>{t('break.tip')}</p>
          {focusState && (
            <p style={{ color: '#64748b', fontSize: '0.9rem', marginBottom: 20 }}>{t('break.left', { n: focusState.breaks_left })}</p>
          )}
          <button onClick={doResume} disabled={actionLoading} style={btnStyle('#22c55e', actionLoading)}>
            {actionLoading ? t('focus.resuming') : t('focus.resume')}
          </button>
        </div>
      )}

      {/* ── INACTIVE prompt ── */}
      {phase === 'active' && focusState?.focus_state === 'INACTIVE' && (
        <div style={{ textAlign: 'center', marginTop: 16 }}>
          <button onClick={doLetsGo} style={btnStyle('#f59e0b')}>{t('focus.letsGo')}</button>
        </div>
      )}

      {/* ── COMPLETED ── */}
      {phase === 'completed' && (
        <div style={{ textAlign: 'center', padding: 24 }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}>🏆</div>
          <h2 style={{ fontWeight: 800, fontSize: '1.5rem', marginBottom: 8 }}>{t('focus.completed.title')}</h2>
          <p style={{ color: '#64748b', marginBottom: 20 }}>{t('focus.completed.body')}</p>
          <button onClick={() => router.push('/tasks')} style={btnStyle('#6366f1')}>{t('focus.completed.more')}</button>
        </div>
      )}

      {/* Feedback Modal */}
      {showFeedback && (
        <FeedbackModal
          taskId={taskId}
          getToken={getToken}
          onClose={() => { setShowFeedback(false); router.push('/tasks'); }}
        />
      )}
    </div>
    </main>
  );
}

function btnStyle(bg, disabled = false) {
  return {
    flex: 1, padding: '14px 20px', borderRadius: 14, border: 'none',
    background: disabled ? '#e2e8f0' : bg,
    color: disabled ? '#94a3b8' : (bg === '#e2e8f0' ? '#475569' : 'white'),
    fontWeight: 800, fontSize: '1rem', cursor: disabled ? 'default' : 'pointer',
    transition: 'all 0.2s', minWidth: 100,
  };
}
