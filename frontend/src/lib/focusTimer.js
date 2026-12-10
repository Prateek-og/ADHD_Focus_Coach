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

/**
 * Seconds in a break during a step of `minutes`: half the step, 1 to 5 minutes.
 * Same values as _calculate_break_duration in backend focus_service.py.
 */
export function breakSeconds(minutes, speed = timerSpeed()) {
  return Math.round(Math.min(300, Math.max(60, minutes * 30)) * speed);
}

/** 95 -> "1:35" */
export function clockText(seconds) {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Seconds without a tap before Buddy asks "are you still there?": half the step. */
export function idleSeconds(minutes, speed = timerSpeed()) {
  return stepSeconds(minutes / 2, speed);
}
