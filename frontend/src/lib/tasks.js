/**
 * Plain helpers for tasks and steps as the API sends them. No React, no
 * fetching: the screens and the tests share these.
 */

/** "TaskStatus.COMPLETED" or "COMPLETED" -> "COMPLETED". */
export const code = (value) => String(value || '').split('.').pop().toUpperCase();

export const isDone = (task) => code(task?.status) === 'COMPLETED';
export const stepDone = (step) => ['COMPLETED', 'SKIPPED'].includes(code(step?.status));

/** Steps in order, as the backend numbers them. */
export const sortSteps = (steps) => [...(steps || [])].sort((a, b) => a.position - b.position);

/** Steps the child still has to do. */
export const openSteps = (steps) => sortSteps(steps).filter((s) => !stepDone(s));

/** Minutes for the whole task: its own estimate, or the sum of its steps. */
export function taskMinutes(task, steps) {
  if (task?.estimated_minutes) return task.estimated_minutes;
  const sum = (steps || []).reduce((n, s) => n + (s.estimated_minutes || 0), 0);
  return sum || null;
}

/**
 * Today's path: tasks with a time first, in time order; then the rest in the
 * API's order (priority, then age). Never mutates the input.
 */
export function orderTasks(tasks) {
  const at = (t) => (t.scheduled_at ? Date.parse(t.scheduled_at.endsWith('Z') ? t.scheduled_at : `${t.scheduled_at}Z`) : NaN);
  return (tasks || [])
    .map((t, i) => ({ t, i, time: at(t) }))
    .sort((a, b) => {
      const ax = Number.isNaN(a.time), bx = Number.isNaN(b.time);
      if (ax !== bx) return ax ? 1 : -1;
      if (!ax && a.time !== b.time) return a.time - b.time;
      return a.i - b.i;
    })
    .map((x) => x.t);
}

/**
 * The task to do now: the one the child picked (if still open), else one
 * already in progress, else the first open one on the path. Null when all done.
 */
export function nextTask(tasks, pickedId = null) {
  const open = orderTasks(tasks).filter((t) => !isDone(t));
  return open.find((t) => String(t.id) === String(pickedId))
    || open.find((t) => code(t.status) === 'IN_PROGRESS')
    || open[0]
    || null;
}

/** "done" | "now" | "later" for a task on the path. */
export function pathState(task, now) {
  if (isDone(task)) return 'done';
  return now && String(task.id) === String(now.id) ? 'now' : 'later';
}

/** Tile colours and icons from the design. The API has no task category, so tiles take turns. */
export const TILES = [
  { icon: 'desk', bg: '#FFE7D6', ink: '#9A3412' },
  { icon: 'book', bg: '#E3F1FF', ink: '#0B5C8C' },
  { icon: 'sheet', bg: '#F1E9FF', ink: '#5B3FA8' },
  { icon: 'bag', bg: '#FFF1D6', ink: '#7A4E00' },
];
export const tileFor = (task) => TILES[Math.abs(Number(task?.id) || 0) % TILES.length];

/** Morning before 12, afternoon before 17, then evening (device clock). */
export function partOfDay(date = new Date()) {
  const h = date.getHours();
  if (h < 12) return 'morning';
  if (h < 17) return 'afternoon';
  return 'evening';
}

/** The locale key for Buddy's line on Today, with its values. */
export function todayBuddyLine(tasks, now) {
  const total = (tasks || []).length;
  const done = (tasks || []).filter(isDone).length;
  if (!total) return { key: 'today.buddy.noTasks' };
  if (!now) return { key: 'today.buddy.allDone' };
  if (!done) return { key: 'today.buddy.start', vars: { title: now.title } };
  return { key: done === 1 ? 'today.buddy.oneDone' : 'today.buddy.someDone', vars: { n: done, title: now.title } };
}
