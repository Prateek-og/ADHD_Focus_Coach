import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  entryAction, currentStep, discDash, leftText, buddyState, STUCK_REASONS, DISC,
} from '../src/lib/focusSession.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const steps = [
  { id: 11, position: 2, status: 'PENDING' },
  { id: 10, position: 1, status: 'COMPLETED' },
  { id: 12, position: 3, status: 'PENDING' },
];

test('opening Focus starts a new session and wakes an idle one, nothing else', () => {
  assert.equal(entryAction('INITIATED'), 'start');
  assert.equal(entryAction(null), 'start');
  assert.equal(entryAction('FocusState.INACTIVE'), 'letsGo');
  assert.equal(entryAction('ACTIVE'), null);
  assert.equal(entryAction('BREAK'), null); // a running break is shown, not ended
  assert.equal(entryAction('COMPLETED'), null);
});

test('the current step follows the backend, else the first open step', () => {
  assert.equal(currentStep(steps, { current_step_position: 3 }).id, 12);
  assert.equal(currentStep(steps, null).id, 11);
  assert.equal(currentStep(steps, { current_step_position: 1 }).id, 11); // position 1 is done
  assert.equal(currentStep(steps.map((s) => ({ ...s, status: 'COMPLETED' })), null), null);
});

test('the timer disc is full at the start, empty at the end, never outside', () => {
  assert.equal(discDash(600, 600), `${DISC.toFixed(1)} ${DISC}`);
  assert.equal(discDash(300, 600), `${(DISC / 2).toFixed(1)} ${DISC}`);
  assert.equal(discDash(0, 600), `0.0 ${DISC}`);
  assert.equal(discDash(-5, 600), `0.0 ${DISC}`);
  assert.equal(discDash(10, 0), `0.0 ${DISC}`);
});

test('time left is said in whole minutes, rounded up', () => {
  assert.deepEqual(leftText(420), { key: 'session.minutesLeft', vars: { n: 7 } });
  assert.deepEqual(leftText(61), { key: 'session.minutesLeft', vars: { n: 2 } });
  assert.deepEqual(leftText(60), { key: 'session.minuteLeft' });
  assert.deepEqual(leftText(0), { key: 'session.timeUp' });
  assert.deepEqual(leftText(100, true), { key: 'session.onBreak' });
});

test('Buddy has a mood from the design for every moment', () => {
  assert.deepEqual(buddyState({ mode: 'work' }), { mood: 'focus', line: 'session.line.work' });
  assert.equal(buddyState({ mode: 'thinking' }).mood, 'think');
  assert.equal(buddyState({ mode: 'stuck' }).line, 'session.line.smaller');
  assert.deepEqual(buddyState({ mode: 'break' }), { mood: 'rest', line: 'session.line.break', moment: 'break' });
  assert.equal(buddyState({ mode: 'break', breakOver: true }).line, 'session.line.breakOver');
  assert.equal(buddyState({ mode: 'work', timeUp: true }).line, 'session.line.timeUp');
  assert.equal(buddyState({ mode: 'work', allDone: true }).mood, 'cheer');
  assert.equal(buddyState({ mode: 'work', say: 'session.line.stepDone' }).mood, 'cheer');
  assert.equal(buddyState({ mode: 'work', say: 'session.line.failed' }).mood, 'encourage');
});

test('"I am stuck" reasons are ones the backend knows; a break has its own button', () => {
  const backend = read('../../backend/app/schemas/task.py');
  for (const r of STUCK_REASONS) assert.match(backend, new RegExp(`\\b${r}\\b`));
  assert.ok(!STUCK_REASONS.includes('NEED_BREAK'));
});

test('Focus explains "no breaks left" instead of asking the backend for one', () => {
  const hook = read('../src/components/focus/useFocusSession.js');
  const fn = hook.slice(hook.indexOf('const toggleBreak'), hook.indexOf('const wake'));
  assert.ok(fn.indexOf("breaksLeft === 0) { setSay('session.line.breakUsed')") < fn.indexOf('await takeBreak('));
  // A break the backend refuses (409, limit reached) is explained the same way.
  assert.match(fn, /httpStatus\(err\) === 409\) \{ setSay\('session\.line\.breakUsed'\)/);
  // Breaks taken before a reload still count: the number comes from the backend.
  assert.match(hook, /const breaksLeft = fs\?\.breaks_left \?\? null/);
});

test('a failed action is said, never faked', () => {
  const hook = read('../src/components/focus/useFocusSession.js');
  assert.doesNotMatch(hook, /localStorage/);
  assert.match(hook, /if \(isNotFound\(err\)\) setPhase\('gone'\)/);
});
