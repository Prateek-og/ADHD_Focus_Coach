import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FEELINGS, HELPED, NOTE_MAX, replyFor, feedbackBody, taskPoints } from '../src/lib/doneScreen.js';
import en from '../src/i18n/locales/en.mjs';
import hi from '../src/i18n/locales/hi.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('the four answers are the design\'s, sent as backend task_difficulty codes', () => {
  assert.deepEqual(FEELINGS.map((f) => en[`done.feel.${f.code}`]), ['Easy', 'Just right', 'Hard', 'Very hard']);
  const schema = read('../../backend/app/schemas/feedback.py');
  for (const f of FEELINGS) assert.match(schema, new RegExp(`\\b${f.code}\\b`));
});

test('Done sends only what the child chose or typed; nothing is guessed', () => {
  assert.deepEqual(feedbackBody({ answer: 'JUST_OKAY' }), { task_difficulty: 'JUST_OKAY' });
  assert.deepEqual(feedbackBody({ answer: 'VERY_DIFFICULT', helped: 'TIMER', note: '  I liked it  ' }),
    { task_difficulty: 'VERY_DIFFICULT', helped_by: 'TIMER', comment: 'I liked it' });
  assert.deepEqual(feedbackBody({ note: 'just a note' }), { comment: 'just a note' });
  assert.equal(feedbackBody({ note: '   ' }), null); // the same as Skip
  assert.equal(feedbackBody({ answer: 'MAYBE', helped: 'MAGIC' }), null);
  assert.equal(feedbackBody({ note: 'x'.repeat(300) }).comment.length, NOTE_MAX);
  const screen = read('../src/components/done/DoneScreen.js');
  assert.doesNotMatch(screen, /hardest_part|instruction_clarity|focus_level|when_stuck|next_time/);
  assert.match(screen, /maxLength=\{NOTE_MAX\}/);
});

test('"What helped?" offers the backend\'s answers and can be skipped', () => {
  const schema = read('../../backend/app/schemas/feedback.py');
  for (const h of HELPED) {
    assert.match(schema, new RegExp(`\\b${h}\\b`));
    assert.ok(en[`done.helped.${h}`] && hi[`done.helped.${h}`], h);
  }
  assert.match(en['done.helped.question'], /skip/i);
});

test('the note box says the grown-up can read it, in both languages', () => {
  assert.match(en['done.note.hint'], /grown-up can read/);
  assert.ok(hi['done.note.hint']);
});

test('a worrying note gets the backend\'s fixed reply, with the supportive mood', () => {
  const worry = { code: 'worry_urgent', text: 'Thank you for telling me. Please tell a grown-up you trust.', mood: 5 };
  assert.deepEqual(replyFor('SUPER_EASY', { noted: true, worry }), { text: worry.text, mood: 'encourage' });
  assert.deepEqual(replyFor(null, { noted: true }), { key: 'done.reply.noted', mood: 'cheer' });
  const screen = read('../src/components/done/DoneScreen.js');
  assert.match(screen, /worry: res\?\.reply \?\? null/);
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
  assert.ok(send.indexOf('await submitFeedback') < send.indexOf('onSent({ answer: body.task_difficulty'));
  assert.match(send, /setFailed\(true\)/);
});
