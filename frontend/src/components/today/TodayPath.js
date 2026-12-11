'use client';
/** "Today's path": every task, done ones ticked, the current one marked "Now". */
import { useT } from '@/i18n';
import Icon from '@/components/Icon';
import { pathState, taskMinutes, tileFor } from '@/lib/tasks';
import { minutesText } from '@/components/ui/bits';

function StateChip({ state, wide }) {
  const t = useT();
  return (
    <span className={`pill pill--${state}${wide ? '' : ' pill--sm'}`}>
      {state === 'done' && <Icon name="check" size={wide ? 18 : 16} color="#12330A" strokeWidth={3} />}
      {t(`today.state.${state}`)}
    </span>
  );
}

export default function TodayPath({ tasks, now, steps, wide }) {
  const t = useT();
  const items = tasks.map((task) => {
    const state = pathState(task, now);
    const minutes = taskMinutes(task, steps[task.id]);
    return { task, state, tile: tileFor(task), minutes: minutes ? minutesText(t, minutes) : '' };
  });

  return (
    <section className="path" aria-labelledby="path-title">
      <h2 id="path-title" className="h-section">{t('today.path')}</h2>
      {wide ? (
        <ol className="path-row">
          {items.map(({ task, state, tile, minutes }, i) => (
            <li key={task.id} className="path-item">
              {i > 0 && <span className={`path-link${state === 'later' ? '' : ' path-link--on'}`} aria-hidden="true" />}
              <div className={`path-card path-card--${state}`} aria-current={state === 'now' ? 'step' : undefined}>
                <div className="path-card-top">
                  <div className="tile tile--54" style={{ background: tile.bg }}>
                    <Icon name={tile.icon} size={30} color={tile.ink} />
                  </div>
                  <StateChip state={state} wide />
                </div>
                <div>
                  <div className="path-title">{task.title}</div>
                  {minutes && <div className="muted-16">{minutes}</div>}
                </div>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <ol className="path-list">
          {items.map(({ task, state, tile, minutes }) => (
            <li key={task.id} className={`path-row-m path-card--${state}`} aria-current={state === 'now' ? 'step' : undefined}>
              <div className="tile tile--44" style={{ background: tile.bg }}>
                <Icon name={tile.icon} size={24} color={tile.ink} />
              </div>
              <div className="min0 grow">
                <div className="path-title path-title--m">{task.title}</div>
                {minutes && <div className="muted-15">{minutes}</div>}
              </div>
              <StateChip state={state} />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
