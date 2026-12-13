/**
 * Plain helpers for the caregiver's Grown-up area (docs/design/v2
 * Laptop-Grownups / Mobile-Grownups). No React, no fetching.
 */
import { code, isDone } from './tasks.js';
import { timeToApi, localTime } from './dates.js';
import { partOfDay } from './tasks.js';

/** "done" | "started" | "notStarted" for the caregiver's task list. */
export function taskProgress(task) {
  if (isDone(task)) return 'done';
  return code(task?.status) === 'IN_PROGRESS' ? 'started' : 'notStarted';
}

/**
 * The child's latest difficulty answer per task. The API lists feedback
 * newest first; older rows keep it in `difficulty`.
 */
export function latestFeeling(feedback) {
  const out = new Map();
  for (const f of feedback || []) {
    const answer = f?.task_difficulty || f?.difficulty || null;
    if (answer && !out.has(f.task_id)) out.set(f.task_id, answer);
  }
  return out;
}

const FEELING_TONE = {
  SUPER_EASY: 'easy',
  A_LITTLE_EASY: 'easy',
  JUST_OKAY: 'okay',
  A_LITTLE_DIFFICULT: 'hard',
  VERY_DIFFICULT: 'hard',
};

/** The chip for a task: locale key and colour (design: green easy, peach hard, grey none). */
export function feelingChip(answer) {
  const tone = FEELING_TONE[answer];
  if (!tone) return { key: 'grown.felt.none', tone: 'none' };
  return { key: `grown.felt.${answer}`, tone };
}

/** "Wednesday evening": the weekday in the reader's language and the part of the day. */
export function dayHeading(t, locale, date = new Date()) {
  const day = new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(date);
  return t(`grown.day.${partOfDay(date)}`, { day });
}

export const PRIORITIES = ['LOW', 'NORMAL', 'HIGH'];
export const REPEATS = ['NONE', 'DAILY', 'WEEKDAYS', 'WEEKLY', 'THRICE_WEEKLY'];

/** API priority number -> form value (1 low, 2 normal, 3 high). */
export const priorityName = (n) => (Number(n) >= 3 ? 'HIGH' : Number(n) === 1 ? 'LOW' : 'NORMAL');
const priorityNumber = (p) => ({ LOW: 1, NORMAL: 2, HIGH: 3 }[p] || 2);

/** Old tasks stored repeats as English words. */
const OLD_REPEATS = { Daily: 'DAILY', Weekdays: 'WEEKDAYS', Weekly: 'WEEKLY', '3x a week': 'THRICE_WEEKLY' }; // i18n-ignore
export function repeatCode(value) {
  if (value == null || value === '') return 'NONE';
  const c = OLD_REPEATS[value] || String(value).split('.').pop().toUpperCase();
  return REPEATS.includes(c) ? c : 'NONE';
}

/** The task form's values for a new task, or for editing `task`. */
export function taskForm(task = null) {
  if (!task) return { title: '', description: '', time: '', minutes: '10', priority: 'NORMAL', repeat: 'DAILY', reward: '' };
  return {
    title: task.title || '',
    description: task.description || '',
    time: localTime(task.scheduled_at),
    minutes: task.estimated_minutes ? String(task.estimated_minutes) : '',
    priority: priorityName(task.priority),
    repeat: repeatCode(task.recurrence),
    reward: task.reward_points ? String(task.reward_points) : '',
  };
}

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Form values -> the body of POST /tasks or PATCH /tasks/{id}. Null when the title is empty. */
export function taskBody(form, current = null) {
  const title = String(form.title || '').trim();
  if (!title) return null;
  const minutes = Number.parseInt(form.minutes, 10);
  const reward = Number.parseInt(form.reward, 10);
  return {
    title,
    description: String(form.description || '').trim() || null,
    scheduled_at: form.time ? timeToApi(form.time, current?.scheduled_at) : null,
    priority: priorityNumber(form.priority),
    estimated_minutes: Number.isFinite(minutes) ? clamp(minutes, 1, 90) : null,
    recurrence: REPEATS.includes(form.repeat) ? form.repeat : 'NONE',
    reward_points: Number.isFinite(reward) && reward > 0 ? clamp(reward, 0, 100) : null,
  };
}

/** The backend's PIN rule (app/core/pin.py): 4 to 6 digits. */
export const validPin = (pin) => /^[0-9]{4,6}$/.test(String(pin || ''));

/**
 * The PIN dialog's modes: "set" (Settings: 4 to 6 digits), "create" (before
 * the first switch to a child) and "reset" (after "Forgot PIN?"), which ask
 * for exactly 4 digits.
 */
export const PIN_MODES = {
  set: { titleKey: 'dash.pin.setTitle', bodyKey: 'dash.pin.body', digits: [4, 6], errorKey: 'dash.pin.digits' },
  create: { titleKey: 'pin.create.title', bodyKey: 'pin.create.body', digits: [4, 4], errorKey: 'pin.fourDigits' },
  reset: { titleKey: 'pin.reset.title', bodyKey: 'pin.reset.body', digits: [4, 4], errorKey: 'pin.fourDigits' },
};

export const pinMode = (mode) => PIN_MODES[mode] || PIN_MODES.set;

/** Whether a typed PIN fits the mode (and so the backend's rule). */
export function pinFits(pin, mode) {
  const [min, max] = pinMode(mode).digits;
  const s = String(pin || '');
  return validPin(s) && s.length >= min && s.length <= max;
}

/**
 * Switching to a child: what to do first. "pin" when the caregiver has no PIN
 * (or the backend said so with 409), "switch" otherwise. An unknown status
 * (null) tries the switch: the backend refuses without a PIN.
 */
export const handOverStep = (pinStatus) => (pinStatus === false ? 'pin' : 'switch');

/**
 * Phase 3 kept these in the browser; the backend has them now (read marks on
 * each notification, the caregiver's language in GET /auth/me). AppProvider
 * moves the language once and removes both keys.
 */
export const LEGACY_READ_KEY = 'focus-buddy-read-notes';
export const LEGACY_LANG_KEY = 'focus-buddy-caregiver-language';

// ─── Notes from the child (alerts) and what Buddy remembers ───

/** Urgent alerts the caregiver has not read yet: shown as a banner on the Overview. */
export const openUrgent = (alerts) => (alerts || []).filter((a) => a.level === 'urgent' && a.status === 'new');

/** Where an alert came from, as a locale key (null: the word check, no extra line). */
export const alertSourceKey = (alert) => (alert?.source === 'word_check' ? null : 'grown.look.auto');

/** "From a typed note" / "From answers". */
export const memorySourceKey = (memory) => (memory?.source === 'answers' ? 'grown.mem.answers' : 'grown.mem.typed');

/** The Overview's line about the step size of new tasks (null when normal). */
export const stepSizeKey = (size) => (size === 'smaller' ? 'grown.mem.smaller' : size === 'bigger' ? 'grown.mem.bigger' : null);
