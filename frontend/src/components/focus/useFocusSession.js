'use client';
/**
 * One focus session on the backend's focus state machine: start or wake it
 * on the way in, the step timer, the idle check, breaks (with the caregiver's
 * limit), "I am stuck" and step completion. The screen only draws what this
 * returns. Nothing is faked when a call fails: Buddy says it didn't work.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getTask, getTaskSteps, getFocusState, startFocus, letsGo,
  completeStep, handleStuck, takeBreak, resumeFocus, getBuddyLines,
} from '@/lib/api';
import { apiDate } from '@/lib/dates';
import { httpStatus, isNotFound } from '@/lib/devErrors';
import { stepSeconds, idleSeconds } from '@/lib/focusTimer';
import { code, isDone, sortSteps, stepDone } from '@/lib/tasks';
import { currentStep, entryAction } from '@/lib/focusSession';

export default function useFocusSession(taskId, getToken) {
  // loading | ready | noSteps | gone | error | finished (done before it opened) | completed (done here)
  const [phase, setPhase] = useState('loading');
  const [task, setTask] = useState(null);
  const [steps, setSteps] = useState([]);
  const [fs, setFs] = useState(null); // GET /focus-state
  const [mode, setMode] = useState('work'); // work | stuck | thinking | break
  const [say, setSayKey] = useState(null); // a one-off Buddy line (locale key)
  const [sayCount, setSayCount] = useState(0); // picks the next line of the pack each time
  const setSay = useCallback((key) => { setSayKey(key); if (key) setSayCount((n) => n + 1); }, []);
  const [pack, setPack] = useState(null); // Buddy's lines for this task, if they arrived
  const [busy, setBusy] = useState(false);
  const [idle, setIdle] = useState(false);
  const [activity, setActivity] = useState(0);
  const [clock, setClock] = useState({ stepId: null, spent: 0 });
  const [now, setNow] = useState(() => Date.now());

  const cur = currentStep(steps, fs);
  const allDone = phase === 'completed' || (steps.length > 0 && steps.every(stepDone));

  const poke = useCallback(() => { setIdle(false); setActivity((n) => n + 1); }, []);

  const reload = useCallback(async () => {
    const [s, state] = await Promise.all([getTaskSteps(getToken, taskId), getFocusState(getToken, taskId)]);
    setSteps(sortSteps(s));
    setFs(state);
    return state;
  }, [getToken, taskId]);

  // A failed call: a removed task gets its own kind page, anything else a Buddy line.
  const report = useCallback((err, line = 'session.line.failed') => {
    console.error('Focus action failed:', err?.message || err);
    if (isNotFound(err)) setPhase('gone');
    else setSay(line);
  }, [setSay]);

  // On the way in: the task, its steps, then start or wake the session.
  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const [t, s] = await Promise.all([getTask(getToken, taskId), getTaskSteps(getToken, taskId)]);
        if (off) return;
        setTask(t);
        setSteps(sortSteps(s));
        if (isDone(t)) { setPhase('finished'); return; }
        if (!s.length) { setPhase('noSteps'); return; }
        let state = await getFocusState(getToken, taskId);
        const action = entryAction(state.focus_state);
        if (action === 'start') await startFocus(getToken, taskId);
        if (action === 'letsGo') await letsGo(getToken, taskId);
        if (action) state = await getFocusState(getToken, taskId);
        if (off) return;
        setFs(state);
        if (code(state.focus_state) === 'COMPLETED') { setPhase('finished'); return; }
        const onBreak = code(state.focus_state) === 'BREAK';
        setMode(onBreak ? 'break' : 'work');
        if (!onBreak) setSay('session.line.start');
        setPhase('ready');
      } catch (err) {
        if (off) return;
        console.error('Could not open the focus session:', err.message);
        setPhase(isNotFound(err) ? 'gone' : 'error');
      }
    })();
    return () => { off = true; };
  }, [getToken, taskId, setSay]);

  // Buddy's lines for this task, in the background: the fixed lines show until they arrive.
  useEffect(() => {
    if (phase !== 'ready') return undefined;
    let off = false;
    getBuddyLines(getToken, taskId)
      .then((p) => { if (!off) setPack(p); })
      .catch((err) => console.warn('Buddy\'s lines did not load; using the fixed lines:', err.message));
    return () => { off = true; };
  }, [phase, getToken, taskId]);

  // One clock for everything: the step timer runs only while working.
  const running = phase === 'ready' && !allDone && !idle && (mode === 'work' || mode === 'stuck');
  const live = useRef({ running, stepId: cur?.id ?? null });
  useEffect(() => { live.current = { running, stepId: cur?.id ?? null }; }, [running, cur?.id]);
  useEffect(() => {
    const id = setInterval(() => {
      setNow(Date.now());
      const { running: on, stepId } = live.current;
      if (!on || stepId == null) return;
      setClock((c) => (c.stepId === stepId ? { stepId, spent: c.spent + 1 } : { stepId, spent: 1 }));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const minutes = cur?.estimated_minutes || 5;
  const total = stepSeconds(minutes);
  const spent = clock.stepId === cur?.id ? clock.spent : 0;
  const left = Math.max(0, total - spent);

  // Idle check: half the step without a tap, then "Still there?".
  useEffect(() => {
    if (!running) return undefined;
    const id = setTimeout(() => setIdle(true), idleSeconds(minutes) * 1000);
    return () => clearTimeout(id);
  }, [running, minutes, activity, cur?.id]);

  // The break clock comes from the backend, so a reload keeps it.
  const breakEnds = (apiDate(fs?.break_started_at)?.getTime() || 0) + (fs?.break_duration_seconds || 0) * 1000;
  const breakLeft = mode === 'break' && fs?.break_started_at ? Math.max(0, Math.ceil((breakEnds - now) / 1000)) : 0;
  const breaksLeft = fs?.breaks_left ?? null;

  const run = useCallback(async (fn) => {
    if (busy) return;
    setBusy(true);
    poke();
    try { await fn(); } finally { setBusy(false); }
  }, [busy, poke]);

  /** Tick the current step. The backend finishes the task with its last step. */
  const completeCurrent = () => run(async () => {
    if (!cur) return;
    setSay(null);
    try {
      const res = await completeStep(getToken, taskId, cur.id, cur.position);
      if (code(res?.result) === 'TASK_COMPLETED') setPhase('completed');
      else setSay('session.line.stepDone');
      if (mode === 'stuck') setMode('work');
      await reload();
    } catch (err) { report(err); }
  });

  /** "I am done" with steps still open: tick them in order. True when the task is done. */
  const finishAll = async () => {
    let ok = false;
    await run(async () => {
      setSay(null);
      try {
        let state = fs;
        let open = sortSteps(steps).filter((s) => !stepDone(s));
        while (open.length) {
          const step = currentStep(open, state);
          const res = await completeStep(getToken, taskId, step.id, step.position);
          if (code(res?.result) === 'TASK_COMPLETED') break;
          open = open.filter((s) => s.id !== step.id);
          state = { ...state, current_step_position: open[0]?.position };
        }
        setPhase('completed');
        ok = true;
      } catch (err) {
        report(err);
        await reload().catch(() => {});
      }
    });
    return ok;
  };

  const askStuck = (reason) => run(async () => {
    if (!cur) return;
    setSay(null);
    setMode('thinking');
    try {
      const res = await handleStuck(getToken, taskId, cur.id, reason, cur.position);
      const state = await reload();
      // res.message is an English status line from the API: Buddy speaks the child's language.
      if (code(res?.outcome) === 'BREAK' || code(state?.focus_state) === 'BREAK') setMode('break');
      else setMode('stuck');
    } catch (err) {
      setMode('work');
      report(err, 'session.line.stuckFailed');
    }
  });

  const stuckHelped = () => { poke(); setSay(null); setMode('work'); };

  const toggleBreak = () => run(async () => {
    setSay(null);
    if (mode === 'break') {
      try {
        await resumeFocus(getToken, taskId);
        setMode('work');
        await reload();
      } catch (err) { report(err); }
      return;
    }
    // The caregiver sets how many breaks a task has: say so instead of asking.
    if (breaksLeft === 0) { setSay('session.line.breakUsed'); return; }
    try {
      await takeBreak(getToken, taskId);
      setMode('break');
      await reload();
    } catch (err) {
      if (httpStatus(err) === 409) { setSay('session.line.breakUsed'); await reload().catch(() => {}); }
      else report(err);
    }
  });

  /** "Still there?" answered: wake the backend if it has marked the task inactive. */
  const wake = () => {
    poke();
    getFocusState(getToken, taskId)
      .then((state) => (code(state?.focus_state) === 'INACTIVE' ? letsGo(getToken, taskId) : null))
      .catch((err) => console.warn('Could not wake the focus session:', err.message));
  };

  const breakFromIdle = () => { setIdle(false); toggleBreak(); };

  return {
    phase, task, steps, fs, cur, mode, say, sayCount, pack, busy, idle, allDone, running,
    left, total, breakLeft, breaksLeft,
    completeCurrent, finishAll, askStuck, stuckHelped, toggleBreak, wake, breakFromIdle,
    openCount: steps.filter((s) => !stepDone(s)).length,
  };
}
