/**
 * The Done screen's rules: the one feedback question (task_difficulty) with
 * the design's four answers, Buddy's reply, and the points this task earned.
 */
import { POINTS } from './points.js';
import { code, isDone } from './tasks.js';

/** Easy, Just right, Hard, Very hard, as backend task_difficulty codes. */
export const FEELINGS = [
  { code: 'SUPER_EASY', icon: 'faceEasy' },
  { code: 'JUST_OKAY', icon: 'faceOkay' },
  { code: 'A_LITTLE_DIFFICULT', icon: 'faceHard' },
  { code: 'VERY_DIFFICULT', icon: 'faceVeryHard' },
];

/**
 * Buddy's reply. Fixed lines: the backend has no reply endpoint, and the
 * difficulty answer doesn't change future steps (only the caregiver sees it),
 * so Buddy doesn't promise that.
 */
export function replyFor(answer) {
  if (!FEELINGS.some((f) => f.code === answer)) return { key: 'done.reply.none', mood: 'wave' };
  const hard = answer === 'A_LITTLE_DIFFICULT' || answer === 'VERY_DIFFICULT';
  return { key: `done.reply.${answer}`, mood: hard ? 'encourage' : 'cheer' };
}

/** The feedback body: only the difficulty question (Phase 3 decision). */
export const feedbackBody = (answer) => ({ task_difficulty: answer });

/** Points this task gave, counted like the backend: steps, the task, its reward. */
export function taskPoints(task, steps) {
  if (!isDone(task)) return 0;
  // Like the backend: only COMPLETED steps count (not SKIPPED ones).
  const done = (steps || []).filter((s) => code(s.status) === 'COMPLETED').length;
  return done * POINTS.step + POINTS.task + (Number(task?.reward_points) || 0);
}
