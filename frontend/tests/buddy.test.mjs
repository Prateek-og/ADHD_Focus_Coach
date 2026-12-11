// The one Buddy component: seven moods, ready for the Phase 5 Rive file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MOODS, MOOD_NUMBER, safeMood } from '../src/lib/buddyMoods.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('seven moods, numbered 0 to 6 for the Rive "mood" input', () => {
  assert.deepEqual(MOODS, ['idle', 'wave', 'focus', 'cheer', 'encourage', 'think', 'rest']);
  assert.equal(MOOD_NUMBER.idle, 0);
  assert.equal(MOOD_NUMBER.rest, 6);
  assert.equal(safeMood('dance'), 'idle');
});

test('the SVG draws every mood and holds no words (English and Hindi share it)', () => {
  const svg = read('../src/components/buddy/BuddySvg.js');
  for (const mood of MOODS) assert.match(svg, new RegExp(`\\b${mood}: \\{`), mood);
  assert.doesNotMatch(svg, /<text\b/);
});

test('screens use the Buddy component, not their own drawing', () => {
  const buddy = read('../src/components/buddy/Buddy.js');
  assert.match(buddy, /export default function Buddy\(\{ mood/);
  assert.match(buddy, /aria-hidden/);
});

test('buddy animations stop when the device asks for reduced motion', () => {
  const css = read('../src/app/globals.css');
  assert.match(css, /prefers-reduced-motion: reduce/);
});
