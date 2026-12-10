import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

// The backend refuses a second break in one task (409), so neither screen may ask for one.
test('the dashboard explains a second break before changing to the break screen', () => {
  const fn = read('../src/app/page.js').match(/function takeBreak\(\)\{[\s\S]*?apiTakeBreak/)[0];
  assert.ok(fn.indexOf('session.breakUsed)') < fn.indexOf("session.fsm='BREAK'"));
  assert.match(fn, /dash\.breakUsed\.title/);
});

test('a break taken before a reload still counts', () => {
  assert.match(read('../src/app/page.js'), /breakUsed = Boolean\(state\?\.break_started_at\)/);
});

test('the focus page checks both ways to ask for a break', () => {
  const page = read('../src/app/focus/[taskId]/page.js');
  assert.match(page, /if \(breakUsed\) return sayBreakUsed\(\)/);
  assert.match(page, /stuckReason === 'NEED_BREAK' && breakUsed\) return sayBreakUsed\(\)/);
});
