import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FEELINGS, replyFor, feedbackBody, taskPoints } from '../src/lib/doneScreen.js';
import en from '../src/i18n/locales/en.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('the four answers are the design\'s, sent as backend task_difficulty codes', () => {
  assert.deepEqual(FEELINGS.map((f) => en[`done.feel.${f.code}`]), ['Easy', 'Just right', 'Hard', 'Very hard']);
  const schema = read('../../backend/app/schemas/feedback.py');
  for (const f of FEELINGS) assert.match(schema, new RegExp(`\\b${f.code}\\b`));
});

test('Done asks only how it felt (the other feedback questions are left out for now)', () => {
  assert.deepEqual(feedbackBody('JUST_OKAY'), { task_difficulty: 'JUST_OKAY' });
  const screen = read('../src/components/done/DoneScreen.js');
  assert.doesNotMatch(screen, /hardest_part|helped_by|instruction_clarity|focus_level|when_stuck|next_time/);
});

test('Buddy replies to every answer, and to a skip, without promising smaller steps', () => {
  assert.deepEqual(replyFor(null), { key: 'done.reply.none', mood: 'wave' });
  assert.equal(replyFor('SUPER_EASY').mood, 'cheer');
  assert.equal(replyFor('VERY_DIFFICULT').mood, 'encourage');
  for (const f of FEELINGS) {
    const line = en[replyFor(f.code).key];
    assert.ok(line, f.code);
    assert.doesNotMatch(line, /next time|smaller/i, f.code);
  }
});

test('points for the task are counted like the backend', () => {
  const steps = [{ status: 'COMPLETED' }, { status: 'TaskStepStatus.COMPLETED' }, { status: 'SKIPPED' }];
  assert.equal(taskPoints({ status: 'COMPLETED', reward_points: 5 }, steps), 2 * 10 + 40 + 5);
  assert.equal(taskPoints({ status: 'COMPLETED' }, []), 40);
  assert.equal(taskPoints({ status: 'PENDING', reward_points: 5 }, steps), 0);
  const backend = read('../../backend/app/services/progress_service.py');
  assert.match(backend, /POINTS_PER_STEP = 10/);
  assert.match(backend, /POINTS_PER_TASK = 40/);
});

test('a failed save is said and can be tried again, never shown as sent', () => {
  const screen = read('../src/components/done/DoneScreen.js');
  const send = screen.slice(screen.indexOf('const send = async'), screen.indexOf('return (', screen.indexOf('const send = async')));
  assert.ok(send.indexOf('await submitFeedback') < send.indexOf('onSent(answer)'));
  assert.match(send, /setFailed\(true\)/);
});
