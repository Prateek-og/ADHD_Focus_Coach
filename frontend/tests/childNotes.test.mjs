import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { alertSourceKey, memorySourceKey, openUrgent, stepSizeKey } from '../src/lib/grownups.js';
import en from '../src/i18n/locales/en.mjs';
import hi from '../src/i18n/locales/hi.mjs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const notes = read('../src/components/grownups/ChildNotes.js');

test('the banner shows only urgent notes not read yet', () => {
  const alerts = [
    { id: 1, level: 'urgent', status: 'new' },
    { id: 2, level: 'urgent', status: 'seen' },
    { id: 3, level: 'watch', status: 'new' },
    { id: 4, level: 'urgent', status: 'not_a_worry' },
  ];
  assert.deepEqual(openUrgent(alerts).map((a) => a.id), [1]);
  assert.deepEqual(openUrgent(null), []);
});

test('the banner keeps the helplines, and every action is one the backend has', () => {
  assert.match(notes, /grown\.alerts\.helplines/);
  const api = read('../src/lib/api.js');
  for (const path of ['/seen`', '/not-a-worry`']) assert.ok(api.includes(path), path);
  assert.match(api, /alerts\/\$\{alertId\}`, \{ getToken, method: "DELETE" \}/);
  assert.match(api, /memories`, \{ getToken, method: "DELETE" \}/);
  const backend = read('../../backend/app/api/alert_routes.py');
  for (const p of ['/seen', '/not-a-worry']) assert.ok(backend.includes(p), p);
});

test('levels, statuses and sources have text in both languages', () => {
  const keys = [
    'grown.look.urgent', 'grown.look.watch', 'grown.look.auto',
    ...['new', 'seen', 'not_a_worry'].map((s) => `grown.look.status.${s}`),
    memorySourceKey({ source: 'typed' }), memorySourceKey({ source: 'answers' }),
    stepSizeKey('smaller'), stepSizeKey('bigger'),
  ];
  for (const k of keys) assert.ok(en[k] && hi[k], k);
  const model = read('../../backend/app/models/child_text_alert.py');
  for (const s of ['new', 'seen', 'not_a_worry']) assert.match(model, new RegExp(`"${s}"`));
});

test('sources: "from a typed note" / "from answers"; the word check needs no extra line', () => {
  assert.equal(en[memorySourceKey({ source: 'typed' })], 'From a typed note');
  assert.equal(en[memorySourceKey({ source: 'answers' })], 'From answers');
  assert.equal(alertSourceKey({ source: 'word_check' }), null);
  assert.equal(alertSourceKey({ source: 'ai_check' }), 'grown.look.auto');
  assert.equal(stepSizeKey('normal'), null);
  assert.match(en['grown.mem.smaller'], /smaller steps/);
});

test('the caregiver is told that items from answers come back after "Forget everything"', () => {
  assert.match(en['grown.mem.forgetBody'], /come back/);
  assert.match(notes, /grown\.mem\.answersNote/);
});

test('the caregiver\'s Hindi uses आप, never तुम', () => {
  for (const [k, v] of Object.entries(hi)) {
    if (!k.startsWith('grown.alert.') && !k.startsWith('grown.look.') && !k.startsWith('grown.mem.')) continue;
    assert.doesNotMatch(v, /तुम/, k);
  }
});

test('alerts and memories load again when the caregiver\'s language changes', () => {
  const data = read('../src/components/grownups/GrownData.js');
  assert.match(data, /\[loadAlerts, loadMemories, lang\]/);
  assert.match(data, /notify\.msg\.CHILD_WORRY/);
});
