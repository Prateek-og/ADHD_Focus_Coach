'use client';
/**
 * Laptop: every step as a check button (design). Steps are done in order on
 * the backend, so only the current one can be pressed; done ones stay ticked.
 */
import { useT } from '@/i18n';
import Icon from '@/components/Icon';
import { SOUND_FOR } from '@/lib/sounds';
import { stepDone } from '@/lib/tasks';

export default function FocusSteps({ steps, current, busy, onDone }) {
  const t = useT();
  return (
    <div role="group" aria-label={t('session.steps')} className="fsteps">
      {steps.map((s) => {
        const done = stepDone(s);
        const now = s.id === current?.id;
        return (
          <button
            key={s.id} type="button" className={`fstep${done ? ' fstep--done' : ''}${now ? ' fstep--now' : ''}`}
            aria-pressed={done} disabled={!now || busy} onClick={onDone} data-sound={SOUND_FOR.stepDone}
          >
            <span className="fstep-box"><Icon name="check" size={22} color="#fff" strokeWidth={3} /></span>
            <span className="grow">{s.description}</span>
          </button>
        );
      })}
    </div>
  );
}
