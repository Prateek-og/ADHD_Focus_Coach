/**
 * Focus screen rules that don't need React: what to tell the backend on the
 * way in, which step is current, the timer disc and Buddy's mood and line.
 * The backend's focus state machine is the truth; this only reads it.
 */
import { code, sortSteps, stepDone } from './tasks.js';

/** "I am stuck" reasons offered to the child (a break has its own button). */
export const STUCK_REASONS = ['TOO_LONG', 'CONFUSED', 'TOO_HARD'];

/** The call that gets a task ready for work, from its focus state. */
export function entryAction(focusState) {
  switch (code(focusState)) {
    case '':
    case 'INITIATED': return 'start';
    case 'INACTIVE': return 'letsGo';
    default: return null; // ACTIVE, BREAK (shown as it is) or COMPLETED
  }
}

/** The step to work on: the backend's current position, else the first open step. */
export function currentStep(steps, state) {
  const open = sortSteps(steps).filter((s) => !stepDone(s));
  const pos = state?.current_step_position;
  return open.find((s) => s.position === pos) || open[0] || null;
}

/** Circumference of the disc's pie (r = 70 in a 320 viewBox), as in the design. */
export const DISC = 439.8;

/** stroke-dasharray for the blue part of the timer disc. */
export function discDash(left, total) {
  const f = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0;
  return `${(f * DISC).toFixed(1)} ${DISC}`;
}

/** "N minutes left" text: {key, vars}. */
export function leftText(left, onBreak = false) {
  if (onBreak) return { key: 'session.onBreak' };
  if (left <= 0) return { key: 'session.timeUp' };
  const n = Math.ceil(left / 60);
  return n === 1 ? { key: 'session.minuteLeft' } : { key: 'session.minutesLeft', vars: { n } };
}

/** One-off lines that belong to a moment of Buddy's line pack (src/lib/buddyLines.js). */
const SAY_MOMENT = { 'session.line.start': 'task_start', 'session.line.stepDone': 'step_done' };

/**
 * Buddy's mood and line for what is happening now. `say` is a one-off line
 * (the start, a step done, help received, a failure) that wins over the usual
 * one. `moment` is set where the task's line pack has a line instead
 * (start, step done, break); the other lines stay fixed.
 */
export function buddyState({ mode, say = null, timeUp = false, breakOver = false, allDone = false }) {
  if (mode === 'thinking') return { mood: 'think', line: 'session.line.thinking' };
  if (mode === 'break') {
    return breakOver ? { mood: 'rest', line: 'session.line.breakOver' } : { mood: 'rest', line: 'session.line.break', moment: 'break' };
  }
  if (mode === 'stuck') return { mood: 'think', line: say || 'session.line.smaller' };
  if (say && SAY_MOMENT[say]) {
    return { mood: say === 'session.line.stepDone' ? 'cheer' : 'encourage', line: say, moment: SAY_MOMENT[say] };
  }
  if (say) return { mood: 'encourage', line: say };
  if (allDone) return { mood: 'cheer', line: 'session.line.allDone' };
  if (timeUp) return { mood: 'encourage', line: 'session.line.timeUp' };
  return { mood: 'focus', line: 'session.line.work' };
}
