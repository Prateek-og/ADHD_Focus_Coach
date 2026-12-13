/**
 * Buddy's lines for a task (GET /tasks/{id}/buddy-lines): 3 lines for each
 * moment, each with a Rive mood number (src/lib/buddyMoods.js). Until the pack arrives, or if it
 * fails, the fixed locale line for the moment is shown, so the child never
 * waits. Pure functions, no React.
 */
import { MOOD, moodNumber } from './buddyMoods.js';

export const MOMENTS = ['task_start', 'step_done', 'break', 'still_there', 'task_done', 'hard_day'];

/** The fixed line (locale key) and mood for each moment: the backend's defaults (app/ai/buddy_lines.py). */
export const FIXED = {
  task_start: { key: 'session.line.start', mood: MOOD.encouraging },
  step_done: { key: 'session.line.stepDone', mood: MOOD.happy },
  break: { key: 'session.line.break', mood: MOOD.calm },
  still_there: { key: 'session.line.stillThere', mood: MOOD.wave },
  task_done: { key: 'done.line.taskDone', mood: MOOD.celebrate },
  hard_day: { key: 'done.line.hardDay', mood: MOOD.supportive },
};

/**
 * The line for `moment`: the pack's line number n (rotating, so Buddy doesn't
 * repeat itself), else the fixed one. Returns {text, mood} or {key, mood}.
 */
export function pickLine(pack, moment, n = 0) {
  const lines = pack?.lines?.[moment];
  if (Array.isArray(lines) && lines.length) {
    const line = lines[Math.abs(n) % lines.length];
    if (line?.text) return { text: line.text, mood: moodNumber(line.mood), source: line.source };
  }
  return { ...(FIXED[moment] || { key: 'session.line.work', mood: MOOD.idle }) };
}

/** Done shows hard_day after a hard task (the backend decides), else task_done. */
export const doneMoment = (pack) => (pack?.task_was_hard ? 'hard_day' : 'task_done');

/** Text of a picked line in the reader's language. */
export const lineText = (t, line) => (line.text ?? t(line.key, line.vars));
