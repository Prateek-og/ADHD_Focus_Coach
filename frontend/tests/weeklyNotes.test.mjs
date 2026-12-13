import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { showDay } from '../src/lib/dates.js';
import en from '../src/i18n/locales/en.mjs';
import hi from '../src/i18n/locales/hi.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('a plain API day is shown as that same day in any time zone', () => {
  assert.equal(showDay('2026-12-07', 'en-IN'), '7 December');
  assert.equal(showDay('', 'en-IN'), '');
  assert.equal(showDay('2026-12-07T10:00:00', 'en-IN'), '');
});

test('the weekly card says where the notes came from, in both languages', () => {
  const card = read('../src/components/grownups/WeeklyNotes.js');
  assert.match(card, /data\.source === 'ai' \? 'grown\.week\.byAi' : 'grown\.week\.byTemplate'/);
  for (const k of ['grown.week.title', 'grown.week.byAi', 'grown.week.byTemplate', 'grown.week.empty']) {
    assert.ok(en[k] && hi[k], k);
  }
});

test('notes from a template are asked for once more; a failure keeps what was shown', () => {
  const card = read('../src/components/grownups/WeeklyNotes.js');
  assert.match(card, /again && data\?\.source === 'template'/);
  assert.match(card, /load\(false\)/);
  assert.match(card, /status: s\.data \? 'ready' : 'error'/);
  assert.match(card, /\[app\.getToken, childId, lang\]/);
  assert.match(read('../src/components/grownups/OverviewScreen.js'), /<WeeklyNotes \/>/);
});

test('notes in another language than the page are never shown; they are asked for again', () => {
  const card = read('../src/components/grownups/WeeklyNotes.js');
  assert.match(card, /export const notesFor = \(data, lang\) => \(data && data\.language && data\.language !== lang \? null : data\);/);
  assert.match(card, /const data = notesFor\(state\.data, lang\);/);
  assert.match(card, /setTimeout\(\(\) => load\(again, tries \+ 1\), LANGUAGE_RETRY_MS\)/);
  assert.match(card, /\[app\.getToken, childId, lang\]/); // a language change loads them again
});
