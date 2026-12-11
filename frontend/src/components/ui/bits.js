'use client';
/** Small pieces shared by the child screens (docs/design/v2/system/Foundations). */
import { useT } from '@/i18n';
import Icon from '@/components/Icon';

/** Gold pill with the child's points. Screen readers hear "124 points". */
export function PointsPill({ points }) {
  const t = useT();
  return (
    <div className="points-pill">
      <Icon name="star" size={22} color="#B8650A" strokeWidth={2} />
      <span className="points-pill-n" aria-hidden="true">{points}</span>
      <span className="sr-only">{t('points.count', { n: points })}</span>
    </div>
  );
}

/**
 * Buddy's speech bubble. tail: "top" (bubble under the buddy) or "left"
 * (bubble beside it). Changes are announced politely when `live` is set.
 */
export function SpeechBubble({ children, tail = 'left', size = 'md', live = false }) {
  return (
    <div className={`bubble bubble--${size}`} {...(live ? { role: 'status', 'aria-live': 'polite' } : {})}>
      <span className={`bubble-tail bubble-tail--${tail}`} aria-hidden="true" />
      {children}
    </div>
  );
}

/** The flame card: days in a row with a finished task. */
export function StreakCard({ streak, compact = false }) {
  const t = useT();
  const title = streak === 0 ? t('today.streak.none')
    : streak === 1 ? t('today.streak.oneDay') : t('today.streak.days', { n: streak });
  const body = streak === 0 ? t('today.streak.noneBody') : t('today.streak.body');
  return (
    <section className={`streak-card${compact ? ' streak-card--compact' : ''}`}>
      <div className="tile tile--56" style={{ background: '#FFE7C2' }}>
        <Icon name="flame" size={30} color="#B8650A" strokeWidth={2} />
      </div>
      <div>
        <div className="streak-title">{title}</div>
        <div className="muted-16">{body}</div>
      </div>
    </section>
  );
}

/** "10 minutes" or "1 minute". */
export function minutesText(t, n) {
  return n === 1 ? t('time.minuteOne') : t('time.minutes', { n });
}

/** "3 small steps" or "1 small step". */
export function smallStepsText(t, n) {
  return n === 1 ? t('steps.smallOne') : t('steps.small', { n });
}
