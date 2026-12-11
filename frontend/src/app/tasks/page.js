"use client";
import '@/legacy/legacy.css'; // TEMPORARY (Phase 3): removed with this page

import { useState, useEffect, useCallback } from "react";
import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getMe, listChildren, listTasks, deleteTask, breakdownTask, getTask, getTaskSteps } from "@/lib/api";
import { safetyLabel, stepsChip } from "@/lib/steps";
import { useT, dateLocale, useLanguage } from "@/i18n";
import { localToApi, showDateTime } from "@/lib/dates";
import { uiRoleFor } from "@/lib/accountSwitch";

const PRIORITY_KEYS = { 1: "priority.LOW", 2: "priority.NORMAL", 3: "priority.HIGH" };

// Kept outside the component so React's purity check does not flag Date.now().
function makeBreakdownKey(taskId) {
  return `breakdown-${taskId}-${Date.now()}`;
}

// ─── Create Task Modal ────────────────────────────────────────
function CreateTaskModal({ childProfiles, childId, onClose, onCreated, getToken }) {
  const t = useT();
  const [form, setForm] = useState({
    child_id: childId || childProfiles[0]?.id || '',
    title: '',
    estimated_minutes: 20,
    scheduled_time: '',
    priority: 'NORMAL',
    recurrence: 'NONE',
    reward_points: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true); setError('');
    try {
      const { createTask: ct } = await import('@/lib/api');
      await ct(getToken, {
        child_id: Number(form.child_id),
        title: form.title.trim(),
        estimated_minutes: Number(form.estimated_minutes),
        scheduled_at: localToApi(form.scheduled_time),
        priority: form.priority,
        recurrence: form.recurrence,
        reward_points: form.reward_points ? Number(form.reward_points) : null,
      });
      onCreated();
    } catch (e) {
      // Never pretend it was saved: say so plainly, log the real cause.
      console.error('Task save failed:', e.message);
      setError(t('tasks.create.failed'));
    }
    finally { setSaving(false); }
  };

  const inp = { width: '100%', padding: '10px 14px', borderRadius: 12, border: '2px solid #e2e8f0', fontWeight: 600, fontSize: '0.95rem', boxSizing: 'border-box' };

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999, padding: 16 }}>
      <div style={{ background: 'var(--surface-solid)', borderRadius: 24, padding: 28, maxWidth: 420, width: '100%', maxHeight: '90vh', overflowY: 'auto' }}>
        <h2 style={{ fontWeight: 800, fontSize: '1.3rem', marginBottom: 20 }}>{t('tasks.create.heading')}</h2>
        {error && <div style={{ background: '#fff1f2', color: '#9f1239', padding: '8px 12px', borderRadius: 10, marginBottom: 12, fontWeight: 600, fontSize: '0.9rem' }}>{error}</div>}
        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label style={{ fontWeight: 700, fontSize: '0.85rem', color: '#64748b' }}>{t('tasks.create.child')}</label>
            <select value={form.child_id} onChange={e => setForm({...form, child_id: e.target.value})} style={inp}>
              {childProfiles.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label style={{ fontWeight: 700, fontSize: '0.85rem', color: '#64748b' }}>{t('tasks.create.name')}</label>
            <input required value={form.title} onChange={e => setForm({...form, title: e.target.value})} placeholder={t('tasks.create.namePlaceholder')} style={inp} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={{ fontWeight: 700, fontSize: '0.85rem', color: '#64748b' }}>{t('tasks.create.minutes')}</label>
              <input type="number" min="1" max="180" value={form.estimated_minutes} onChange={e => setForm({...form, estimated_minutes: e.target.value})} style={inp} />
            </div>
            <div>
              <label style={{ fontWeight: 700, fontSize: '0.85rem', color: '#64748b' }}>{t('tasks.create.priority')}</label>
              <select value={form.priority} onChange={e => setForm({...form, priority: e.target.value})} style={inp}>
                {['LOW', 'NORMAL', 'HIGH'].map(p => <option key={p} value={p}>{t(`priority.${p}`)}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label style={{ fontWeight: 700, fontSize: '0.85rem', color: '#64748b' }}>{t('tasks.create.scheduled')}</label>
            <input type="datetime-local" value={form.scheduled_time} onChange={e => setForm({...form, scheduled_time: e.target.value})} style={inp} />
          </div>
          <div>
            <label style={{ fontWeight: 700, fontSize: '0.85rem', color: '#64748b' }}>{t('tasks.create.reward')}</label>
            <input type="number" min="1" max="100" value={form.reward_points} onChange={e => setForm({...form, reward_points: e.target.value})} placeholder={t('tasks.create.rewardPlaceholder')} style={inp} />
          </div>
          <div>
            <label style={{ fontWeight: 700, fontSize: '0.85rem', color: '#64748b' }}>{t('tasks.create.recurrence')}</label>
            <select value={form.recurrence} onChange={e => setForm({...form, recurrence: e.target.value})} style={inp}>
              {['NONE', 'DAILY', 'WEEKDAYS', 'WEEKLY'].map(r => <option key={r} value={r}>{t(`recurrence.${r}`)}</option>)}
            </select>
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
            <button type="button" onClick={onClose} style={{ flex: 1, padding: '12px', borderRadius: 12, border: '2px solid #e2e8f0', background: 'var(--surface-solid)', fontWeight: 700, cursor: 'pointer' }}>{t('common.cancel')}</button>
            <button type="submit" disabled={saving} style={{ flex: 2, padding: '12px', borderRadius: 12, border: 'none', background: saving ? '#e2e8f0' : '#6366f1', color: saving ? '#94a3b8' : 'white', fontWeight: 800, cursor: saving ? 'default' : 'pointer' }}>
              {saving ? t('tasks.create.submitting') : t('tasks.create.submit')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Breakdown Modal ──────────────────────────────────────────
function BreakdownModal({ task, steps, loading, onClose }) {
  const t = useT();
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999, padding: 16 }}>
      <div style={{ background: 'var(--surface-solid)', borderRadius: 24, padding: 28, maxWidth: 400, width: '100%', maxHeight: '80vh', overflowY: 'auto' }}>
        <h2 style={{ fontWeight: 800, fontSize: '1.2rem', marginBottom: 4 }}>
          {steps.length ? stepsChip(t, task?.steps_source, steps.length) : t('tasks.breakdown.heading')}
        </h2>
        <p style={{ color: '#64748b', fontSize: '0.9rem', marginBottom: 20 }}>{task?.title}</p>
        {loading ? (
          <div style={{ textAlign: 'center', padding: 32, color: '#6366f1', fontWeight: 700 }}>
            <div style={{ fontSize: 32, marginBottom: 12 }}>🧠</div>
            {t('tasks.breakdown.loading')}
          </div>
        ) : steps.length === 0 ? (
          <p style={{ color: '#94a3b8', textAlign: 'center' }}>{t('tasks.breakdown.none')}</p>
        ) : (
          <div>
            {steps.map((s, i) => (
              <div key={s.id} style={{ display: 'flex', gap: 12, marginBottom: 12, alignItems: 'flex-start' }}>
                <div style={{ width: 28, height: 28, borderRadius: '50%', background: '#6366f1', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 13, flexShrink: 0 }}>{i+1}</div>
                <div style={{ fontWeight: 600, paddingTop: 4 }}>{s.instruction || s.title || s.description}</div>
              </div>
            ))}
          </div>
        )}
        <button onClick={onClose} style={{ width: '100%', marginTop: 16, padding: '12px', borderRadius: 12, border: 'none', background: '#6366f1', color: 'white', fontWeight: 800, cursor: 'pointer' }}>
          {t('tasks.breakdown.close')}
        </button>
      </div>
    </div>
  );
}

// ─── Main Tasks Page ──────────────────────────────────────────
export default function TasksPage() {
  const { getToken, isLoaded, isSignedIn } = useAuth();
  const router = useRouter();
  const t = useT();
  const lang = useLanguage();

  const [tasks, setTasks]           = useState([]);
  const [children, setChildren]     = useState([]);
  const [isChild, setIsChild]       = useState(false);
  const [selectedChildId, setSelectedChildId] = useState(null);
  const [loading, setLoading]       = useState(true);
  const [error, setError]           = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [breakdown, setBreakdown]   = useState({ show: false, task: null, steps: [], loading: false });
  const [deleting, setDeleting]     = useState(null);

  const fetchData = useCallback(async () => {
    if (!isLoaded || !isSignedIn) return;
    setLoading(true); setError("");
    try {
      // A child account sees only its own tasks; listing children is caregiver-only.
      const me = await getMe(getToken);
      if (uiRoleFor(me?.role) === 'child') {
        setIsChild(true);
        const own = await listTasks(getToken);
        setTasks(Array.isArray(own) ? own : own?.tasks || []);
        return;
      }
      const childrenData = await listChildren(getToken);
      const childList = Array.isArray(childrenData) ? childrenData : childrenData?.children || [];
      setChildren(childList);
      const childId = selectedChildId || (childList[0]?.id || null);
      if (childId) {
        setSelectedChildId(childId);
        try {
          const taskData = await listTasks(getToken, childId);
          setTasks(Array.isArray(taskData) ? taskData : taskData?.tasks || []);
        } catch (e) {
          if (/404|405/.test(e.message)) setTasks([]);
          else throw e;
        }
      }
    } catch (e) {
      console.error('Could not load tasks:', e.message);
      setError(t('tasks.loadFailed'));
    }
    finally { setLoading(false); }
  }, [isLoaded, isSignedIn, getToken, selectedChildId, t]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleDelete = async (taskId) => {
    if (!confirm(t('tasks.deleteConfirm'))) return;
    setDeleting(taskId);
    try {
      await deleteTask(getToken, taskId);
      setTasks(list => list.filter(x => x.id !== taskId));
    } catch (e) {
      console.error('Task delete failed:', e.message);
      setError(t('tasks.deleteFailed'));
    }
    finally { setDeleting(null); }
  };

  const handleBreakdown = async (task) => {
    setBreakdown({ show: true, task, steps: [], loading: true });
    try {
      // First try fetching existing steps
      let steps = await getTaskSteps(getToken, task.id);
      if (!steps || steps.length === 0) {
        // No steps yet — call AI breakdown
        steps = await breakdownTask(getToken, task.id, makeBreakdownKey(task.id));
      }
      // Says whether the AI or the fixed fallback made the steps.
      const fresh = await getTask(getToken, task.id);
      setBreakdown(b => ({ ...b, task: fresh || task, steps, loading: false }));
      if (fresh) setTasks(list => list.map(x => x.id === fresh.id ? fresh : x));
    } catch (e) {
      console.error('AI breakdown failed:', e.message);
      // The safety check may have refused the task: its label then says so.
      const fresh = await getTask(getToken, task.id).catch(() => null);
      if (fresh) setTasks(list => list.map(x => x.id === fresh.id ? fresh : x));
      setBreakdown({ show: false, task: null, steps: [], loading: false });
      setError(t(fresh?.safety_status === 'blocked' ? 'safety.blockedTitle' : 'tasks.breakdown.failed'));
    }
  };

  const statusBadge = (status) => {
    const s = (status || '').split('.').pop().toUpperCase();
    const map = {
      PENDING:     { bg: '#f1f5f9', color: '#475569' },
      IN_PROGRESS: { bg: '#eef2ff', color: '#4338ca' },
      COMPLETED:   { bg: '#f0fdf4', color: '#15803d' },
      BREAK:       { bg: '#fef9c3', color: '#a16207' },
    };
    const key = map[s] ? s : 'PENDING';
    const st = map[key];
    return <span style={{ padding: '4px 10px', borderRadius: 99, background: st.bg, color: st.color, fontWeight: 700, fontSize: '0.75rem' }}>{t(`taskStatus.${key}`)}</span>;
  };

  if (!isLoaded || loading) return <main className="report-main"><div className="report-page">{t('tasks.loading')}</div></main>;

  return (
    <main className="report-main">
      <div className="report-page">
      <header className="report-header">
        <h1>{t('tasks.title')}</h1>
        <div className="row">
          {children.length > 0 && <button className="btn sm" onClick={() => setShowCreate(true)}>{t('tasks.new')}</button>}
          {/* TEMPORARY (Phase 3): a full load, so the old styles stay on the old pages */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a className="btn quiet sm report-back" href="/" aria-label={t('progress.back')}>←</a>
        </div>
      </header>

      {/* Child selector */}
      {children.length > 1 && (
        <div className="report-children">
          {children.map(c => (
            <button key={c.id} type="button" onClick={() => setSelectedChildId(c.id)}
              className={`report-chip${c.id === selectedChildId ? ' active' : ''}`}>
              {c.name}
            </button>
          ))}
        </div>
      )}

      {error && <p className="error-note" role="alert">{error}</p>}

      {/* Task List */}
      {tasks.length === 0 && !error ? (
        <div className="empty">
          <p>{!isChild && children.length === 0 ? t('tasks.empty.noChild') : t('tasks.empty.noTasks')}</p>
          {!isChild && children.length === 0 && <Link className="btn" href="/?screen=child&add=1">{t('progress.empty.action')}</Link>}
        </div>
      ) : (
        <div className="tasklist">
          {tasks.map(task => {
            const safety = isChild ? null : safetyLabel(t, task.safety_status);
            return (
            <div key={task.id} className="task">
              <div className="meta">
                <div className="row wrap">
                  <h2 className="t">{task.title}</h2>
                  {statusBadge(task.status)}
                </div>
                <div className="s">
                  {t('common.minutesShort', { n: task.estimated_minutes || '?' })}
                  {task.scheduled_at ? ` · ${showDateTime(task.scheduled_at, dateLocale(lang))}` : ''}
                  {task.recurrence && task.recurrence !== 'NONE' ? ` · ${t(`recurrence.${String(task.recurrence).toUpperCase()}`)}` : ''}
                  {PRIORITY_KEYS[task.priority] && task.priority !== 2 ? ` · ${t(PRIORITY_KEYS[task.priority])}` : ''}
                  {task.reward_points ? ` · ${t('tasks.reward', { n: task.reward_points })}` : ''}
                </div>
                {safety && <div className="small" style={{ marginTop: 6, fontWeight: 700, color: `var(--${safety.tone}-ink)` }}>{safety.text}</div>}
              </div>
              <div className="row wrap">
                {/* Only the child's own account can run a focus session. */}
                {isChild ? (
                  // TEMPORARY (Phase 3): a full load, so the old styles stay on the old pages
                  <a className="btn sm" href={`/focus/${task.id}`}>{t('tasks.focus')}</a>
                ) : (
                  <>
                    <button className="btn sm quiet" onClick={() => handleBreakdown(task)}>{t('tasks.aiSteps')}</button>
                    <button className="btn sm danger" onClick={() => handleDelete(task.id)} disabled={deleting === task.id}>
                      {deleting === task.id ? '…' : t('common.delete')}
                    </button>
                  </>
                )}
              </div>
            </div>
            );
          })}
        </div>
      )}

      {/* Modals */}
      {showCreate && children.length > 0 && (
        <CreateTaskModal
          childProfiles={children}
          childId={selectedChildId}
          getToken={getToken}
          onClose={() => setShowCreate(false)}
          onCreated={() => { setShowCreate(false); fetchData(); }}
        />
      )}
      {breakdown.show && (
        <BreakdownModal
          task={breakdown.task}
          steps={breakdown.steps}
          loading={breakdown.loading}
          onClose={() => setBreakdown({ show: false, task: null, steps: [], loading: false })}
        />
      )}
      </div>
    </main>
  );
}
