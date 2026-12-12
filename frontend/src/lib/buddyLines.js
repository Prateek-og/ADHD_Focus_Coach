/**
 * Buddy's lines for a task (GET /tasks/{id}/buddy-lines): 3 lines for each
 * moment, each with a Rive mood number. Until the pack arrives, or if it
 * fails, the fixed locale line for the moment is shown, so the child never
 * waits. Pure functions, no React.
 */
import { svgMoodFor } from './buddyMoods.js';

export const MOMENTS = ['task_start', 'step_done', 'break', 'still_there', 'task_done', 'hard_day'];

/** The fixed line (locale key) and SVG mood for each moment. */
export const FIXED = {
  task_start: { key: 'session.line.start', mood: 'encourage' },
  step_done: { key: 'session.line.stepDone', mood: 'cheer' },
  break: { key: 'session.line.break', mood: 'rest' },
  still_there: { key: 'session.line.stillThere', mood: 'wave' },
  task_done: { key: 'done.line.taskDone', mood: 'cheer' },
  hard_day: { key: 'done.line.hardDay', mood: 'encourage' },
};

/**
 * The line for `moment`: the pack's line number n (rotating, so Buddy doesn't
 * repeat itself), else the fixed one. Returns {text, mood} or {key, mood}.
 */
export function pickLine(pack, moment, n = 0) {
  const lines = pack?.lines?.[moment];
  if (Array.isArray(lines) && lines.length) {
    const line = lines[Math.abs(n) % lines.length];
    if (line?.text) return { text: line.text, mood: svgMoodFor(line.mood), source: line.source };
  }
  return { ...(FIXED[moment] || { key: 'session.line.work', mood: 'focus' }) };
}

/** Done shows hard_day after a hard task (the backend decides), else task_done. */
export const doneMoment = (pack) => (pack?.task_was_hard ? 'hard_day' : 'task_done');

/** Text of a picked line in the reader's language. */
export const lineText = (t, line) => (line.text ?? t(line.key, line.vars));
