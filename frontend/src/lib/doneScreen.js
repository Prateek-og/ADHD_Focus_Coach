/**
 * The Done screen's rules: how it felt (task_difficulty, the design's four
 * answers), the optional "What helped?" (helped_by) and the optional note to
 * Buddy (comment), Buddy's reply, and the points this task earned.
 */
import { POINTS } from './points.js';
import { MOOD, moodNumber } from './buddyMoods.js';
import { code, isDone } from './tasks.js';

/** Easy, Just right, Hard, Very hard, as backend task_difficulty codes. */
export const FEELINGS = [
  { code: 'SUPER_EASY', icon: 'faceEasy' },
  { code: 'JUST_OKAY', icon: 'faceOkay' },
  { code: 'A_LITTLE_DIFFICULT', icon: 'faceHard' },
  { code: 'VERY_DIFFICULT', icon: 'faceVeryHard' },
];

/** "What helped?": one tap, optional (backend HelpedBy codes). */
export const HELPED = ['SMALL_STEPS', 'TIMER', 'ENCOURAGEMENT', 'SHORT_BREAKS', 'QUIET_SPACE'];

/** The note box's limit (backend FeedbackCreate.comment). */
export const NOTE_MAX = 200;

/**
 * Buddy's reply. Fixed lines, never AI. A worrying note gets the backend's
 * fixed reply (`reply` in the feedback answer, in the child's language). A
 * hard answer makes new tasks' steps smaller (backend step size), so Buddy
 * says it will remember, without promising more.
 */
export function replyFor(answer, { noted = false, worry = null } = {}) {
  if (worry?.text) return { text: worry.text, mood: moodNumber(worry.mood) };
  if (!FEELINGS.some((f) => f.code === answer)) {
    return noted ? { key: 'done.reply.noted', mood: MOOD.happy } : { key: 'done.reply.none', mood: MOOD.wave };
  }
  const hard = answer === 'A_LITTLE_DIFFICULT' || answer === 'VERY_DIFFICULT';
  return { key: `done.reply.${answer}`, mood: hard ? MOOD.supportive : MOOD.happy };
}

/**
 * The feedback body: only what the child chose or typed; nothing is guessed.
 * Null when there is nothing to send (the same as Skip).
 */
export function feedbackBody({ answer = null, helped = null, note = '' } = {}) {
  const body = {};
  if (FEELINGS.some((f) => f.code === answer)) body.task_difficulty = answer;
  if (HELPED.includes(helped)) body.helped_by = helped;
  const comment = String(note || '').trim().slice(0, NOTE_MAX);
  if (comment) body.comment = comment;
  return Object.keys(body).length ? body : null;
}

/** Points this task gave, counted like the backend: steps, the task, its reward. */
export function taskPoints(task, steps) {
  if (!isDone(task)) return 0;
  // Like the backend: only COMPLETED steps count (not SKIPPED ones).
  const done = (steps || []).filter((s) => code(s.status) === 'COMPLETED').length;
  return done * POINTS.step + POINTS.task + (Number(task?.reward_points) || 0);
}
