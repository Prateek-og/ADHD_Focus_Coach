'use client';
/**
 * Tasks: every task of the selected child, with its AI steps, the safety-check
 * note, and Add, Edit, Delete and "Make steps with AI". Built in the v2
 * Grown-ups style (the design has no separate Tasks screen).
 */
import { useState } from 'react';
import { useT } from '@/i18n';
import Icon from '@/components/Icon';
import { useApp } from '@/components/app/AppProvider';
import { deleteTask } from '@/lib/api';
import { orderTasks, sortSteps, stepDone } from '@/lib/tasks';
import { stepsChip } from '@/lib/steps';
import { localTime } from '@/lib/dates';
import { priorityName, repeatCode, taskProgress } from '@/lib/grownups';
import { ConfirmDialog } from './GrownDialogs';
import TaskFormDialog, { StepsProblemDialog, makeSteps } from './TaskForm';
import { Announcer, SafetyNote, useSay, AddChildFlow } from './GrownParts';
import ChildPicker from './ChildPicker';

function TaskCard({ task, steps, onEdit, onDelete, say, onProblem }) {
  const t = useT();
  const app = useApp();
  const [open, setOpen] = useState(false);
  const [making, setMaking] = useState(false);
  const list = sortSteps(steps || []);
  const time = localTime(task.scheduled_at);
  const meta = [
    time && t('grown.tasks.at', { time }),
    task.estimated_minutes && t('common.minutesShort', { n: task.estimated_minutes }),
    t(`recurrence.${repeatCode(task.recurrence)}`),
    t('dash.tasks.priority', { p: t(`priority.${priorityName(task.priority)}`) }),
    task.reward_points ? t('grown.tasks.reward', { n: task.reward_points }) : null,
  ].filter(Boolean).join(' · ');
  const stepsId = `steps-${task.id}`;

  const make = async () => {
    setMaking(true);
    const made = await makeSteps(app.getToken, task.id);
    await app.refresh();
    setMaking(false);
    if (made.ok) say(t('grown.tasks.stepsReady')); else onProblem(made);
  };

  return (
    <li className="gcard g-task">
      <div className="g-task-top">
        <div className="grow">
          <h2 className="g-task-title">{task.title}</h2>
          <div className="g-row-sub">{meta}</div>
          {task.description && <p className="g-task-desc">{task.description}</p>}
        </div>
        <div className="g-task-tools">
          <button type="button" className="g-icon" onClick={() => onEdit(task)} aria-label={t('grown.tasks.edit', { title: task.title })}>
            <Icon name="edit" size={20} />
          </button>
          <button type="button" className="g-icon g-icon--danger" onClick={() => onDelete(task)} aria-label={t('grown.tasks.delete', { title: task.title })}>
            <Icon name="trash" size={20} />
          </button>
        </div>
      </div>
      <SafetyNote status={task.safety_status} />
      <div className="g-task-foot">
        <span className={`g-chip g-chip--${taskProgress(task) === 'done' ? 'easy' : 'none'}`}>{t(`grown.state.${taskProgress(task)}`)}</span>
        <span className="g-chip g-chip--okay">{stepsChip(t, task.steps_source, list.length)}</span>
        <span className="grow" />
        {list.length > 0 && (
          <button type="button" className="g-link" aria-expanded={open} aria-controls={stepsId} onClick={() => setOpen((o) => !o)}>
            {t(open ? 'grown.tasks.hideSteps' : 'grown.tasks.showSteps')}
          </button>
        )}
        {!list.length && (
          <button type="button" className="g-btn" onClick={make} disabled={making}>
            {making ? t('grown.form.making') : t('grown.tasks.makeSteps')}
          </button>
        )}
      </div>
      {making && <p className="g-note" role="status">{t('grown.tasks.makingSteps')}</p>}
      {open && (
        <ol className="g-steps" id={stepsId}>
          {list.map((s) => (
            <li key={s.id} className={stepDone(s) ? 'g-step g-step--done' : 'g-step'}>
              <span className="grow">{s.description}</span>
              {s.estimated_minutes ? <span className="g-muted">{t('grown.tasks.stepMin', { n: s.estimated_minutes })}</span> : null}
              {stepDone(s) && <><Icon name="check" size={18} /><span className="sr-only">{t('grown.state.done')}</span></>}
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}

export default function TasksScreen() {
  const t = useT();
  const app = useApp();
  const [form, setForm] = useState(null); // {task} | null
  const [del, setDel] = useState(null);
  const [delError, setDelError] = useState('');
  const [problem, setProblem] = useState(null);
  const [addChild, setAddChild] = useState(false);
  const [msg, say] = useSay();
  const child = app.child;

  if (!child) {
    return (
      <div className="g-page">
        <section className="gcard g-empty">
          <h1 className="g-h1">{t('grown.noChild.title')}</h1>
          <p className="g-note">{t('dash.task.needChild')}</p>
          <button type="button" className="g-btn g-btn--dark" onClick={() => setAddChild(true)}>{t('grown.addChild')}</button>
        </section>
        <AddChildFlow open={addChild} onClose={() => setAddChild(false)} />
      </div>
    );
  }

  const tasks = orderTasks(app.tasks);
  const saved = ({ kind, made }) => {
    setForm(null);
    if (kind === 'added' && made && !made.ok) setProblem(made);
    say(t(kind === 'edited' ? 'dash.task.saved' : made?.ok ? 'grown.tasks.added' : 'grown.tasks.addedNoSteps'));
  };
  const remove = async () => {
    try {
      await deleteTask(app.getToken, del.id);
      await app.refresh();
      setDel(null);
      setDelError('');
      say(t('dash.task.deleted'));
    } catch (err) {
      console.error('Task delete failed:', err.message);
      setDelError(t('dash.task.deleteFailed'));
    }
  };

  return (
    <div className="g-page">
      <header className="g-header">
        <div className="grow">
          <h1 className="g-h1">{t('grown.tasks.title')}</h1>
          <div className="g-day">{t('grown.tasks.sub', { name: child.name })}</div>
        </div>
        <ChildPicker />
        <button type="button" className="g-btn g-btn--dark" onClick={() => setForm({ task: null })}>
          <Icon name="plus" size={20} />{t('grown.addTask')}
        </button>
      </header>
      {tasks.length ? (
        <ul className="g-tasks">
          {tasks.map((task) => (
            <TaskCard key={task.id} task={task} steps={app.steps[task.id]} say={say} onProblem={setProblem}
              onEdit={(x) => setForm({ task: x })} onDelete={(x) => { setDelError(''); setDel(x); }} />
          ))}
        </ul>
      ) : (
        <section className="gcard g-empty">
          <h2 className="gcard-title">{t('dash.tasks.empty')}</h2>
          <p className="g-note">{t('grown.noTasks')}</p>
        </section>
      )}
      <TaskFormDialog open={Boolean(form)} task={form?.task || null} onClose={() => setForm(null)} onSaved={saved} />
      <ConfirmDialog open={Boolean(del)} title={t('dash.task.deleteTitle')} body={del ? t('dash.task.deleteBody', { title: del.title }) : ''}
        yes={t('common.delete')} busyText={t('dash.task.deleting')} danger onYes={remove} error={delError}
        onClose={() => { setDel(null); setDelError(''); }} />
      <StepsProblemDialog problem={problem} onClose={() => setProblem(null)} />
      <Announcer msg={msg} />
    </div>
  );
}
