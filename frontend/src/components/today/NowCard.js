'use client';
/** The big green card: the one task to do now, and its Start button. */
import AppLink from '@/components/app/AppLink';
import { useT } from '@/i18n';
import Icon from '@/components/Icon';
import { code, openSteps, taskMinutes, tileFor } from '@/lib/tasks';
import { minutesText, smallStepsText } from '@/components/ui/bits';

export default function NowCard({ task, steps, wide }) {
  const t = useT();
  const tile = tileFor(task);
  const left = openSteps(steps);
  const minutes = taskMinutes(task, steps);
  const meta = [minutes ? minutesText(t, minutes) : null, left.length ? smallStepsText(t, left.length) : null]
    .filter(Boolean).join(' · ');
  const started = code(task.status) === 'IN_PROGRESS';

  return (
    <section className="now-card" aria-labelledby="now-title">
      <div className="now-label">{t('today.first')}</div>
      <div className="now-head">
        <div className={`tile ${wide ? 'tile--76' : 'tile--64'}`} style={{ background: tile.bg }}>
          <Icon name={tile.icon} size={wide ? 40 : 34} color={tile.ink} />
        </div>
        <div className="min0">
          <h2 id="now-title" className="now-title">{task.title}</h2>
          {meta && <div className="muted-16 now-meta">{meta}</div>}
        </div>
      </div>
      {wide && left.length > 0 && (
        <ol className="now-steps">
          {left.map((s, i) => (
            <li key={s.id}><span className="step-num" aria-hidden="true">{i + 1}</span>{s.description}</li>
          ))}
        </ol>
      )}
      {left.length > 0 ? (
        <AppLink href={`/focus/${task.id}`} className={`cta cta-primary ${wide ? 'cta--66' : 'cta--60'}`}>
          <Icon name="play" size={22} color="#12330A" strokeWidth={2.6} />
          {started ? t('today.continue') : t('today.start')}
        </AppLink>
      ) : (
        <p className="now-note">{t('steps.intro.none')}</p>
      )}
    </section>
  );
}
