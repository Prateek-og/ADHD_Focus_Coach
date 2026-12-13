import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FIXED, MOMENTS, doneMoment, lineText, pickLine } from '../src/lib/buddyLines.js';
import { buddyState } from '../src/lib/focusSession.js';
import en from '../src/i18n/locales/en.mjs';
import hi from '../src/i18n/locales/hi.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const line = (text, mood) => ({ text, mood, source: 'ai' });
const PACK = {
  task_was_hard: false,
  lines: {
    task_start: [line('Start A', 1), line('Start B', 7), line('Start C', 2)],
    step_done: [line('Step A', 2), line('Step B', 1), line('Step C', 2)],
    break: [line('Rest A', 6)],
    still_there: [line('Here A', 7), line('Here B', 5), line('Here C', 7)],
    task_done: [line('Done A', 3), line('Done B', 2), line('Done C', 3)],
    hard_day: [line('Hard A', 5), line('Hard B', 6), line('Hard C', 5)],
  },
};

test('lines rotate through the pack, each with its Rive mood number as the API sent it', () => {
  assert.deepEqual(pickLine(PACK, 'task_start', 0), { text: 'Start A', mood: 1, source: 'ai' });
  assert.equal(pickLine(PACK, 'task_start', 1).text, 'Start B');
  assert.equal(pickLine(PACK, 'task_start', 1).mood, 7);
  assert.equal(pickLine({ lines: { break: [line('Rest X', 42)] } }, 'break').mood, 0); // unknown: idle
  assert.equal(pickLine(PACK, 'task_start', 4).text, 'Start B');
  assert.equal(pickLine(PACK, 'break', 5).text, 'Rest A');
});

test('no pack yet, a failed pack or an empty moment: the fixed line', () => {
  assert.deepEqual(pickLine(null, 'step_done', 3), { key: 'session.line.stepDone', mood: 2 });
  assert.deepEqual(pickLine({ lines: { break: [] } }, 'break'), { key: 'session.line.break', mood: 6 });
  for (const m of MOMENTS) assert.ok(FIXED[m], m);
  // The fixed moods are the backend's defaults (app/ai/buddy_lines.py MOMENTS).
  assert.deepEqual(MOMENTS.map((m) => FIXED[m].mood), [1, 2, 6, 7, 3, 5]);
});

test('every fixed line exists in English and Hindi', () => {
  for (const { key } of Object.values(FIXED)) {
    assert.ok(en[key], key);
    assert.ok(hi[key], key);
  }
});

test('Done shows hard_day after a hard task, else task_done', () => {
  assert.equal(doneMoment(PACK), 'task_done');
  assert.equal(doneMoment({ ...PACK, task_was_hard: true }), 'hard_day');
  assert.equal(doneMoment(null), 'task_done');
});

test('a picked line is shown as its text, or the locale line', () => {
  const t = (k) => `[${k}]`;
  assert.equal(lineText(t, { text: 'Hello' }), 'Hello');
  assert.equal(lineText(t, { key: 'done.line.taskDone' }), '[done.line.taskDone]');
});

test('Focus: only the start, a step done and a break use the pack', () => {
  assert.equal(buddyState({ mode: 'work', say: 'session.line.start' }).moment, 'task_start');
  assert.equal(buddyState({ mode: 'work', say: 'session.line.stepDone' }).moment, 'step_done');
  assert.equal(buddyState({ mode: 'break' }).moment, 'break');
  assert.equal(buddyState({ mode: 'break', breakOver: true }).moment, undefined);
  for (const s of [
    { mode: 'work', say: 'session.line.failed' }, { mode: 'stuck' }, { mode: 'thinking' },
    { mode: 'work', timeUp: true }, { mode: 'work', allDone: true }, { mode: 'work' },
  ]) assert.equal(buddyState(s).moment, undefined, JSON.stringify(s));
});

test('the screens load the lines in the background and never wait for them', () => {
  const session = read('../src/components/focus/useFocusSession.js');
  assert.match(session, /getBuddyLines\(getToken, taskId\)/);
  assert.match(session, /\.catch\(\(err\) => console\.warn/);
  assert.match(read('../src/components/done/DoneScreen.js'), /getBuddyLines\(app\.getToken, taskId\)/);
  assert.match(read('../src/components/today/TodayScreen.js'), /getBuddyToday\(app\.getToken\)/);
});
