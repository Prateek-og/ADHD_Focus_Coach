/**
 * Buddy's moods and what the Rive file is told. Every character file
 * (public/avatars/*.riv) has view model BuddyVM with:
 *   mood 0 to 7 (RIVE_MOODS), isTalking, the triggers celebrate and wave,
 *   and hasCap / hasGlasses / hasScarf / hasBow (CLAUDE.md, Phase 5 notes).
 * The API sends these mood numbers with Buddy's lines; screens use MOOD.<name>.
 * Pure functions, no React.
 */
export const RIVE_MOODS = ['idle', 'encouraging', 'happy', 'celebrate', 'thinking', 'supportive', 'calm', 'wave'];
export const MOOD = Object.freeze(Object.fromEntries(RIVE_MOODS.map((name, n) => [name, n])));

/** A mood number the file knows; anything else is idle. */
export const moodNumber = (n) => (Number.isInteger(n) && n >= 0 && n < RIVE_MOODS.length ? n : MOOD.idle);

/** How long Buddy's mouth moves when a speech bubble appears. */
export const TALK_MS = 1500;

/** One-off animations (BuddyVM triggers). */
export const CUES = ['celebrate', 'wave'];

/** With reduced motion the file is played this long after a change, then paused (a still picture). */
export const SETTLE_MS = 700;

/**
 * The view model values for what a screen asks for. With reduced motion Buddy
 * stays idle and never talks; the accessories still show.
 */
export function riveValues({ mood, talking = false, accessories = [], reduced = false }) {
  const on = new Set(accessories);
  return {
    mood: reduced ? MOOD.idle : moodNumber(mood),
    isTalking: !reduced && Boolean(talking),
    hasCap: on.has('cap'),
    hasGlasses: on.has('glasses'),
    hasScarf: on.has('scarf'),
    hasBow: on.has('bow'),
  };
}

/** Whether a one-off animation may play (never with reduced motion). */
export const cueAllowed = (cue, reduced) => !reduced && CUES.includes(cue);

/**
 * Whether the character is on the canvas yet. The kit's .riv files open with
 * Rive's black watermark splash; the artboard's own background is transparent.
 * `pixel` is the RGBA of a point inside the artboard, near its top-left corner.
 */
export const characterShowing = (pixel) => Boolean(pixel) && pixel[3] === 0;

/**
 * Where to read that pixel on a canvas `w` x `h` (device pixels): the 240 x 280
 * artboard drawn with Fit Contain, centred.
 */
export function cornerPoint(w, h) {
  const scale = Math.min(w / 240, h / 280);
  const left = (w - 240 * scale) / 2;
  const top = (h - 280 * scale) / 2;
  return { x: Math.floor(left + 3 * scale), y: Math.floor(top + 3 * scale) };
}
