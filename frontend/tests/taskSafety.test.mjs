import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { safetyLabel, safetyOpen } from '../src/lib/steps.js';
import { isNotFound } from '../src/lib/devErrors.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('the caregiver is told about open and refused safety checks only', () => {
  const t = (key) => key;
  assert.deepEqual(safetyLabel(t, 'pending'), { text: 'safety.pending', tone: 'warn' });
  assert.equal(safetyLabel(t, 'held').text, 'safety.held');
  assert.equal(safetyLabel(t, 'blocked').tone, 'bad');
  for (const quiet of ['passed', 'unchecked', null]) assert.equal(safetyLabel(t, quiet), null);
  assert.ok(safetyOpen('pending') && safetyOpen('held') && !safetyOpen('blocked'));
});

test('child screens never show the safety label', () => {
  const page = read('../src/legacy/LegacyDashboard.js');
  const child = page.slice(page.indexOf('/* ---------- CHILD: Today'), page.indexOf('/* ---------- CAREGIVER: Home'));
  assert.doesNotMatch(child, /safety/i);
  assert.match(read('../src/app/tasks/page.js'), /isChild \? null : safetyLabel/);
  for (const f of ['TodayScreen', 'NowCard', 'TodayPath', 'PickTaskDialog']) {
    assert.doesNotMatch(read(`../src/components/today/${f}.js`), /safety/i, f);
  }
});

test('a task that disappears while open is recognised', () => {
  assert.ok(isNotFound(new Error('HTTP 404: Task not found')));
  assert.ok(!isNotFound(new Error('HTTP 503: 404')));
});
