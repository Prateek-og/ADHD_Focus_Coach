// The one Buddy component: seven moods, ready for the Phase 5 Rive file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MOODS, RIVE_MOODS, safeMood, svgMoodFor } from '../src/lib/buddyMoods.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('seven SVG moods; the Rive mood numbers 0 to 7 from the API map onto them', () => {
  assert.deepEqual(MOODS, ['idle', 'wave', 'focus', 'cheer', 'encourage', 'think', 'rest']);
  assert.equal(safeMood('dance'), 'idle');
  assert.deepEqual(RIVE_MOODS, ['idle', 'encouraging', 'happy', 'celebrate', 'thinking', 'supportive', 'calm', 'wave']);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(svgMoodFor),
    ['idle', 'encourage', 'cheer', 'cheer', 'think', 'encourage', 'rest', 'wave']);
  for (const bad of [8, -1, 2.5, '3', null]) assert.equal(svgMoodFor(bad), 'idle');
  for (const n of [0, 1, 2, 3, 4, 5, 6, 7]) assert.ok(MOODS.includes(svgMoodFor(n)));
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
