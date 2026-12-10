/**
 * How long a focus step's timer runs: the step's real minutes.
 *
 * For trying out the focus screen quickly, NEXT_PUBLIC_DEMO_TIMER=1 in
 * frontend/.env.local makes a minute last about 4 seconds. It is off by
 * default and ignored in a production build.
 */
const DEMO_SPEED = 0.06;
const MIN_SECONDS = 20;

export function timerSpeed(flag = process.env.NEXT_PUBLIC_DEMO_TIMER, nodeEnv = process.env.NODE_ENV) {
  return flag === '1' && nodeEnv === 'development' ? DEMO_SPEED : 1;
}

/** Seconds on the clock for a step of `minutes`. */
export function stepSeconds(minutes, speed = timerSpeed()) {
  return Math.max(MIN_SECONDS, Math.round(minutes * 60 * speed));
}

/** Seconds without a tap before Buddy asks "are you still there?": half the step. */
export function idleSeconds(minutes, speed = timerSpeed()) {
  return stepSeconds(minutes / 2, speed);
}
