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
  for (const f of ['today/TodayScreen', 'today/NowCard', 'today/TodayPath', 'today/PickTaskDialog', 'focus/FocusScreen',
    'done/DoneScreen', 'me/MeScreen', 'market/MarketScreen']) {
    assert.doesNotMatch(read(`../src/components/${f}.js`), /safety/i, f);
  }
});

test('the caregiver sees the safety-check note on every task', () => {
  const note = /<SafetyNote status=\{task\.safety_status\} \/>/;
  assert.match(read('../src/components/grownups/OverviewScreen.js'), note);
  assert.match(read('../src/components/grownups/TasksScreen.js'), note);
  assert.match(read('../src/components/grownups/GrownParts.js'), /const label = safetyLabel\(t, status\)/);
});

test('a task that disappears while open is recognised', () => {
  assert.ok(isNotFound(new Error('HTTP 404: Task not found')));
  assert.ok(!isNotFound(new Error('HTTP 503: 404')));
});
