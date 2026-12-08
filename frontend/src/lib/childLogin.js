/**
 * Child login helpers. Passwords are never stored by the app: they are shown
 * to the caregiver once (after creating the child or resetting the password).
 */

// Short, readable words so a caregiver can read the password out to a child.
const WORDS = [
  'apple', 'banana', 'cloud', 'dolphin', 'eagle', 'forest', 'garden', 'honey',
  'island', 'jungle', 'kitten', 'lemon', 'mango', 'number', 'orange', 'panda',
  'pencil', 'planet', 'rabbit', 'river', 'rocket', 'silver', 'sunny', 'tiger',
  'turtle', 'violet', 'water', 'yellow', 'zebra', 'puzzle', 'candle', 'button',
];

/** Uniform random integer in [0, n) from a crypto source. */
function randomBelow(n, rand) {
  const buf = new Uint32Array(1);
  rand(buf);
  return buf[0] % n;
}

const defaultRand = (buf) => globalThis.crypto.getRandomValues(buf);
const cap = (w) => w[0].toUpperCase() + w.slice(1);

/** e.g. "Tiger-Mango-4821" — at least 15 characters (backend ChildCreate minimum). */
export function generateChildPassword(rand = defaultRand) {
  const a = cap(WORDS[randomBelow(WORDS.length, rand)]);
  const b = cap(WORDS[randomBelow(WORDS.length, rand)]);
  const n = 1000 + randomBelow(9000, rand);
  return `${a}-${b}-${n}`;
}

/** Clerk-safe username from the child's name: letters/digits only + 4 digits. */
export function makeChildUsername(name, rand = defaultRand) {
  const clean = String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 20);
  return `${clean.length >= 2 ? clean : 'child'}_${1000 + randomBelow(9000, rand)}`;
}
