'use client';
/**
 * Add or edit a task. A new task is saved first, then the backend's AI breaks
 * it into steps (never invented here). If the AI can't, the task stays with no
 * steps and the caregiver can try again from the Tasks screen.
 */
import { useEffect, useState } from 'react';
import { useT } from '@/i18n';
import Dialog from '@/components/ui/Dialog';
import { useApp } from '@/components/app/AppProvider';
import { createTask, updateTask, breakdownTask, getTask } from '@/lib/api';
import { isDev, backendErrorMessage } from '@/lib/devErrors';
import { PRIORITIES, REPEATS, taskBody, taskForm } from '@/lib/grownups';
import { Field, ErrorLine } from './GrownDialogs';
import { useGrownSound } from '@/components/sound/SoundProvider';

/** Ask the AI for steps. Returns {ok, safety, reason}. */
export async function makeSteps(getToken, taskId) {
  try {
    await breakdownTask(getToken, taskId, `create-${taskId}`);
    const fresh = await getTask(getToken, taskId).catch(() => null);
    return { ok: true, safety: fresh?.safety_status || null, reason: null };
  } catch (err) {
    console.error('AI breakdown failed:', err.message);
    const fresh = await getTask(getToken, taskId).catch(() => null);
    return { ok: false, safety: fresh?.safety_status || null, reason: backendErrorMessage(err) };
  }
}

/** Why there are no steps: refused by the safety check, or the AI is unavailable. */
export function StepsProblemDialog({ problem, onClose }) {
  const t = useT();
  const blocked = problem?.safety === 'blocked';
  return (
    <Dialog open={Boolean(problem)} onClose={onClose} title={t(blocked ? 'safety.blockedTitle' : 'dash.tasks.noStepsTitle')} tone="grown">
      <p className="g-note">{t(blocked ? 'safety.blocked' : 'dash.tasks.noStepsBody')}</p>
      {!blocked && isDev() && problem?.reason && <p className="g-note">{problem.reason}</p>}
      <button type="button" className="g-btn g-btn--dark g-btn--block" onClick={onClose} autoFocus>{t('common.ok')}</button>
    </Dialog>
  );
}

export default function TaskFormDialog({ open, task = null, onClose, onSaved }) {
  const t = useT();
  const app = useApp();
  const sound = useGrownSound();
  const [f, setF] = useState(() => taskForm(task));
  const [phase, setPhase] = useState('idle'); // idle | saving | steps
  const [error, setError] = useState('');

  useEffect(() => { if (open) { setF(taskForm(task)); setError(''); setPhase('idle'); } }, [open, task]);

  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const save = async (e) => {
    e.preventDefault();
    const body = taskBody(f, task);
    if (!body) { setError(t('grown.form.needTitle')); return; }
    if (!task && !app.child?.id) { setError(t('dash.task.needChild')); return; }
    setError('');
    setPhase('saving');
    try {
      if (task) {
        await updateTask(app.getToken, task.id, body);
        sound('taskSaved');
        await app.refresh();
        onSaved({ kind: 'edited' });
        return;
      }
      const created = await createTask(app.getToken, { child_id: app.child.id, ...body });
      sound('taskSaved'); // the task is saved; its steps come next
      setPhase('steps');
      const made = await makeSteps(app.getToken, created.id);
      await app.refresh();
      onSaved({ kind: 'added', made });
    } catch (err) {
      console.error('Task save failed:', err.message);
      setError(t('dash.task.saveFailed'));
      setPhase('idle');
    }
  };
  const busy = phase !== 'idle';
  return (
    <Dialog open={open} onClose={() => { if (!busy) onClose(); }} locked={busy} title={t(task ? 'grown.form.editTitle' : 'grown.form.newTitle')} tone="grown" wide>
      <form className="g-form" onSubmit={save}>
        <Field id="tf-title" label={t('dash.form.title')}>
          <input id="tf-title" className="g-input" value={f.title} onChange={set('title')} placeholder={t('dash.form.titlePlaceholder')} maxLength={200} autoFocus />
        </Field>
        <Field id="tf-desc" label={t('dash.form.description')}>
          <input id="tf-desc" className="g-input" value={f.description} onChange={set('description')} placeholder={t('dash.form.descriptionPlaceholder')} />
        </Field>
        <div className="g-grid2">
          <Field id="tf-time" label={t('grown.form.time')}>
            <input id="tf-time" className="g-input" type="time" value={f.time} onChange={set('time')} />
          </Field>
          <Field id="tf-min" label={t('grown.form.minutes')}>
            <input id="tf-min" className="g-input" type="number" min={1} max={90} value={f.minutes} onChange={set('minutes')} />
          </Field>
          <Field id="tf-prio" label={t('dash.form.priority')}>
            <select id="tf-prio" className="g-input" value={f.priority} onChange={set('priority')}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{t(`priority.${p}`)}</option>)}
            </select>
          </Field>
          <Field id="tf-rep" label={t('dash.form.repeats')}>
            <select id="tf-rep" className="g-input" value={f.repeat} onChange={set('repeat')}>
              {REPEATS.map((r) => <option key={r} value={r}>{t(`recurrence.${r}`)}</option>)}
            </select>
          </Field>
        </div>
        <Field id="tf-rw" label={t('grown.form.reward')}>
          <input id="tf-rw" className="g-input" type="number" min={0} max={100} value={f.reward} onChange={set('reward')} />
        </Field>
        <ErrorLine text={error} />
        {phase === 'steps' && <p className="g-note" role="status">{t('grown.tasks.makingSteps')}</p>}
        <div className="g-actions">
          <button type="button" className="g-btn" onClick={onClose} disabled={busy}>{t('common.cancel')}</button>
          <button type="submit" className="g-btn g-btn--dark" disabled={busy}>
            {phase === 'saving' ? t('common.saving') : phase === 'steps' ? t('grown.form.making') : t('dash.form.save')}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
