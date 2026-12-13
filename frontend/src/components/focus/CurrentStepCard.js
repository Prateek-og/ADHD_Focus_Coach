'use client';
/** Mobile: the step to do now, the step dots and a big check button (design). */
import { useT } from '@/i18n';
import Icon from '@/components/Icon';
import { SOUND_FOR } from '@/lib/sounds';
import { stepDone } from '@/lib/tasks';

export default function CurrentStepCard({ steps, current, busy, onDone, stepLine }) {
  const t = useT();
  return (
    <section className="fnow">
      <div className="min0 grow">
        <div className="fnow-line">
          {stepLine}
          <span className="fdots" aria-hidden="true">
            {steps.map((s) => <span key={s.id} className={`fdot${stepDone(s) ? ' fdot--done' : ''}`} />)}
          </span>
        </div>
        <div className="fnow-text">{current ? current.description : t('session.line.allDone')}</div>
      </div>
      {current && (
        <button type="button" className="fnow-check" onClick={onDone} disabled={busy} aria-label={t('session.markDone')}
          data-sound={SOUND_FOR.stepDone}>
          <Icon name="check" size={28} color="#2F6B00" strokeWidth={3} />
        </button>
      )}
    </section>
  );
}
