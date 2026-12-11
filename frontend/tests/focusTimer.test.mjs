import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { idleSeconds, stepSeconds, timerSpeed } from '../src/lib/focusTimer.js';

test('a 5-minute step runs for 5 minutes', () => {
  assert.equal(stepSeconds(5), 300);
  assert.equal(stepSeconds(1), 60);
  assert.equal(idleSeconds(5), 150);
});

test('demo speed needs the setting, and never works in production', () => {
  assert.equal(timerSpeed(undefined, 'development'), 1);
  assert.equal(timerSpeed('0', 'development'), 1);
  assert.equal(timerSpeed('1', 'production'), 1);
  assert.ok(timerSpeed('1', 'development') < 1);
});

test('no screen has a demo speed of its own (it used to be saved in the browser)', () => {
  for (const f of ['../src/components/focus/useFocusSession.js', '../src/components/focus/FocusScreen.js']) {
    assert.doesNotMatch(readFileSync(new URL(f, import.meta.url), 'utf8'), /S\.fast|fast:true|localStorage/, f);
  }
});
