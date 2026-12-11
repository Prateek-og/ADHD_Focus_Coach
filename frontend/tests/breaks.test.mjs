import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { breakSeconds, clockText } from '../src/lib/focusTimer.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('breaks are short: half the step, 1 to 5 minutes (same as the backend)', () => {
  assert.equal(breakSeconds(1, 1), 60);
  assert.equal(breakSeconds(4, 1), 120);
  assert.equal(breakSeconds(60, 1), 300);
  const backend = read('../../backend/app/services/focus_service.py');
  assert.match(backend, /MIN_BREAK_SECONDS = 60\b/);
  assert.match(backend, /MAX_BREAK_SECONDS = 300\b/);
});

test('the clock never shows negative time', () => {
  assert.equal(clockText(95), '1:35');
  assert.equal(clockText(-3), '0:00');
});

// The backend refuses a break above the caregiver's limit (409), so neither screen may ask for one.
test('the dashboard explains "no breaks left" before changing to the break screen', () => {
  const page = read('../src/legacy/LegacyDashboard.js');
  const fn = page.match(/function takeBreak\(\)\{[\s\S]*?apiTakeBreak/)[0];
  assert.ok(fn.indexOf('session.breaksLeft<=0') < fn.indexOf("session.fsm='BREAK'"));
  assert.match(fn, /dash\.breakUsed\.title/);
  // Breaks taken before a reload still count.
  assert.match(page, /breaksLeft = state\?\.breaks_left/);
});

test('the focus page checks both ways to ask for a break', () => {
  const page = read('../src/app/focus/[taskId]/page.js');
  assert.match(page, /breakUsed = focusState\?\.breaks_left === 0/);
  assert.match(page, /if \(breakUsed\) return sayBreakUsed\(\)/);
  assert.match(page, /stuckReason === 'NEED_BREAK' && breakUsed\) return sayBreakUsed\(\)/);
});
