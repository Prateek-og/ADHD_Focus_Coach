/**
 * The app's sounds (Phase 5b): eight short, soft CC0 sounds by Kenney
 * (public/sounds/CREDITS.md). Played by the app, never inside the Rive files.
 *
 * Rules, all here so they can be tested without a browser:
 * - Off when the child has muted them (saved per child on the API, on by default).
 * - Caregivers, in the grown-up area: the soft tap on buttons and tabs, a ding when a task is
 *   saved, a pop when a setting is saved, a ping when a new note or alert arrives while the
 *   page is open. Off with the "Sounds" switch in Settings (users.sound_on, saved per
 *   caregiver, on by default).
 * - Nothing before the first tap or key press (browser autoplay rules), so never on page load.
 * - While the focus timer runs, nothing plays on its own: only direct feedback to
 *   the child's own taps, and the "Still there?" ping. A sparkle for new points
 *   waits until the timer stops.
 * - A sound that fails to load or play is skipped silently; the app carries on.
 */

export const SOUNDS = {
  tap: '/sounds/tap.mp3',
  step: '/sounds/step.mp3',
  taskDone: '/sounds/task-done.mp3',
  sparkle: '/sounds/sparkle.mp3',
  pop: '/sounds/pop.mp3',
  chime: '/sounds/chime.mp3',
  ping: '/sounds/ping.mp3',
  ding: '/sounds/ding.mp3',
};

/** Which sound each moment plays. */
export const SOUND_FOR = {
  buttonTap: 'tap',
  stepDone: 'step',
  taskDone: 'taskDone',
  points: 'sparkle',
  wear: 'pop',
  breakStart: 'chime',
  breakEnd: 'chime',
  stillThere: 'ping',
  // The grown-up area
  taskSaved: 'ding',
  settingSaved: 'pop',
  newNote: 'ping',
};

/** The files are already quiet (about -27 dB); this keeps them soft. */
export const VOLUME = 0.7;
/** New points sparkle a little after the task-done jingle. */
export const SPARKLE_DELAY_MS = 1200;

/**
 * May `name` play now? `fromTap`: direct feedback to the child's own tap.
 * Returns 'play', 'later' (waits for the focus timer to stop) or 'no'.
 */
export function decide(name, { on, unlocked, focusRunning, fromTap = false, later = false }) {
  if (!SOUNDS[name] || !on || !unlocked) return 'no';
  if (focusRunning && !fromTap && name !== SOUND_FOR.stillThere) return later ? 'later' : 'no';
  return 'play';
}

/**
 * The sound a tap on `target` plays: the closest `data-sound` ("none" for
 * silence), else the soft tap for a button or link, else nothing. In the
 * grown-up area (`grownUp`) any sound is the soft tap.
 */
export function soundForTap(target, { grownUp = false } = {}) {
  const name = childSoundForTap(target);
  return grownUp && name ? SOUND_FOR.buttonTap : name;
}

function childSoundForTap(target) {
  const marked = target?.closest?.('[data-sound]');
  const control = target?.closest?.('button, a[href], [role="button"], [role="switch"]');
  if (control && (control.disabled || control.getAttribute?.('aria-disabled') === 'true')) return null;
  if (marked) {
    const name = marked.getAttribute('data-sound');
    return SOUNDS[name] ? name : null;
  }
  return control ? SOUND_FOR.buttonTap : null;
}

/**
 * Plays sound files. `makeAudio(src)` makes an HTMLAudioElement-like object
 * (`new Audio(src)` in the browser). A file that errors is never tried again.
 */
export function createPlayer(makeAudio) {
  const cache = new Map();
  const broken = new Set();
  const get = (name) => {
    if (broken.has(name)) return null;
    if (cache.has(name)) return cache.get(name);
    let audio;
    try {
      audio = makeAudio(SOUNDS[name]);
      audio.preload = 'auto';
      audio.volume = VOLUME;
      audio.addEventListener?.('error', () => broken.add(name));
    } catch {
      broken.add(name);
      return null;
    }
    cache.set(name, audio);
    return audio;
  };
  return {
    play(name) {
      const audio = get(name);
      if (!audio) return false;
      try {
        audio.currentTime = 0;
        const p = audio.play();
        if (p && typeof p.catch === 'function') p.catch(() => broken.add(name));
        return true;
      } catch {
        broken.add(name);
        return false;
      }
    },
    broken: () => [...broken],
  };
}

/** The rules above around a player. */
export function createSoundEngine(player) {
  const s = { on: true, unlocked: false, focusRunning: false, pending: [] };
  const engine = {
    state: s,
    /** The child's first tap or key press. */
    unlock() { s.unlocked = true; },
    setOn(on) {
      s.on = Boolean(on);
      if (!s.on) s.pending = [];
    },
    setFocusRunning(running) {
      s.focusRunning = Boolean(running);
      if (s.focusRunning) return;
      const waiting = s.pending;
      s.pending = [];
      waiting.forEach((name) => engine.play(name));
    },
    /** Returns 'played', 'later' or 'silent'. */
    play(name, opts = {}) {
      const verdict = decide(name, { ...s, ...opts });
      if (verdict === 'later') {
        if (!s.pending.includes(name)) s.pending.push(name);
        return 'later';
      }
      if (verdict !== 'play') return 'silent';
      return player.play(name) ? 'played' : 'silent';
    },
  };
  return engine;
}

/**
 * The sounds Focus plays by itself, from one moment to the next:
 * the task finished, "Still there?" opened, a break ran out.
 */
export function focusSounds(prev, next) {
  if (!prev) return [];
  const rose = (k) => !prev[k] && Boolean(next[k]);
  const out = [];
  if (rose('allDone')) out.push(SOUND_FOR.taskDone);
  if (rose('idleOpen')) out.push(SOUND_FOR.stillThere);
  if (rose('breakOver')) out.push(SOUND_FOR.breakEnd);
  return out;
}

/**
 * Did something new arrive? `prevIds` is null on the first load (nothing is new then: no sound on
 * page load); after that, any id not seen before is new.
 */
export function arrived(prevIds, nextIds) {
  if (prevIds == null || !nextIds) return false;
  const seen = new Set([...prevIds].map(String));
  return [...nextIds].some((id) => !seen.has(String(id)));
}

/** A sparkle when the points went up (not on the first load). */
export function pointsSound(prev, next) {
  return prev != null && next != null && next > prev ? SOUND_FOR.points : null;
}
