'use client';
// TEMPORARY (Phase 3): the old "task complete" card and feedback questions,
// moved here from the old focus page so they keep working until the Done
// screen is rebuilt (next commit). Inline styles only, as before.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { submitFeedback } from '@/lib/api';
import { useT } from '@/i18n';
import Buddy from '@/components/buddy/Buddy';

const FEEDBACK_QUESTIONS = [
  { key: 'task_difficulty', options: ['SUPER_EASY', 'A_LITTLE_EASY', 'JUST_OKAY', 'A_LITTLE_DIFFICULT', 'VERY_DIFFICULT'] },
  { key: 'hardest_part', options: ['GETTING_STARTED', 'UNDERSTANDING', 'STAYING_FOCUSED', 'REMEMBERING_NEXT_STEP', 'NOTHING_DIFFICULT'] },
  { key: 'helped_by', options: ['SMALL_STEPS', 'TIMER', 'ENCOURAGEMENT', 'SHORT_BREAKS', 'QUIET_SPACE'] },
  { key: 'instruction_clarity', options: ['VERY_CLEAR', 'MOSTLY_CLEAR', 'NEEDED_EXPLANATION', 'NEEDED_REPETITION', 'UNCLEAR'] },
  { key: 'focus_level', options: ['ALMOST_WHOLE_TIME', 'MOST_OF_THE_TIME', 'SOMETIMES', 'LITTLE_OF_THE_TIME', 'HARD_TO_FOCUS'] },
  { key: 'when_stuck', options: ['TRIED_AGAIN', 'CHECKED_INSTRUCTIONS', 'ASKED_FOR_HELP', 'TOOK_A_BREAK', 'DID_NOT_KNOW_WHAT_TO_DO'] },
  { key: 'next_time', options: ['SMALLER_STEPS', 'TIMER', 'MORE_BREAKS', 'MORE_ENCOURAGEMENT', 'NO_CHANGE'] },
];

const btn = (bg, disabled = false) => ({
  flex: 1, minHeight: 48, padding: '12px 20px', borderRadius: 14, border: 'none',
  background: disabled ? '#e2e8f0' : bg, color: disabled ? '#94a3b8' : 'white',
  fontWeight: 800, fontSize: '1rem', cursor: disabled ? 'default' : 'pointer',
});

export default function LegacyDone({ taskId, getToken }) {
  const t = useT();
  const router = useRouter();
  const [answers, setAnswers] = useState({});
  const [asking, setAsking] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [failed, setFailed] = useState(false);
  const answeredCount = Object.values(answers).filter(Boolean).length;

  const submit = async () => {
    if (answeredCount === 0) return;
    setSubmitting(true);
    setFailed(false);
    try {
      await submitFeedback(getToken, taskId, answers);
      setAsking(false);
    } catch (e) {
      // Don't close as if it worked: say so and let the child try again.
      console.error('Feedback save failed:', e.message);
      setFailed(true);
    }
    setSubmitting(false);
  };

  return (
    <main style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, boxSizing: 'border-box' }}>
      <div style={{ background: 'white', borderRadius: 24, padding: 28, maxWidth: 440, width: '100%', textAlign: 'center' }}>
        <Buddy mood="cheer" size={120} />
        <h1 style={{ fontWeight: 800, fontSize: '1.5rem', margin: '8px 0' }}>{t('focus.completed.title')}</h1>
        <p style={{ color: '#5E5A6B', marginBottom: 16 }}>{t('focus.completed.body')}</p>
        {asking ? (
          <>
            <p style={{ color: '#5E5A6B', marginBottom: 16, fontSize: '0.9rem' }}>{t('focus.feedback.intro')}</p>
            {failed && <p role="alert" style={{ color: '#9f1239', fontWeight: 700, marginBottom: 12 }}>{t('focus.feedback.failed')}</p>}
            <div style={{ maxHeight: '45vh', overflowY: 'auto', textAlign: 'left', marginBottom: 16, paddingRight: 4 }}>
              {FEEDBACK_QUESTIONS.map((q) => (
                <div key={q.key} role="group" aria-label={t(`feedbackQ.${q.key}`)} style={{ marginBottom: 14 }}>
                  <div style={{ fontWeight: 800, fontSize: '0.9rem', marginBottom: 6 }}>{t(`feedbackQ.${q.key}`)}</div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {q.options.map((c) => {
                      const selected = answers[q.key] === c;
                      return (
                        <button key={c} type="button" aria-pressed={selected}
                          onClick={() => setAnswers((a) => ({ ...a, [q.key]: selected ? null : c }))}
                          style={{ minHeight: 44, padding: '6px 12px', borderRadius: 99, border: `2px solid ${selected ? '#58CC02' : '#E2D6BE'}`, background: selected ? '#E3F6D8' : 'white', fontWeight: 700, fontSize: '0.85rem', cursor: 'pointer' }}>
                          {t(`feedback.${q.key}.${c}`)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" onClick={() => router.push('/')} style={{ ...btn('white'), color: '#2B2A33', border: '2px solid #E2D6BE' }}>{t('focus.feedback.skip')}</button>
              <button type="button" onClick={submit} disabled={answeredCount === 0 || submitting} style={{ ...btn('#58CC02', answeredCount === 0 || submitting), color: answeredCount ? '#12330A' : '#94a3b8' }}>
                {submitting ? t('focus.feedback.saving') : answeredCount ? t('focus.feedback.submitCount', { n: answeredCount }) : t('focus.feedback.submit')}
              </button>
            </div>
          </>
        ) : (
          <button type="button" onClick={() => router.push('/')} style={{ ...btn('#58CC02'), color: '#12330A', width: '100%' }}>{t('session.backToday')}</button>
        )}
      </div>
    </main>
  );
}
