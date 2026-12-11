// The dashboard's listeners must end when it leaves the screen. They used to
// keep running and crash on the next page (the red "1 Issue" badge).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../src/legacy/LegacyDashboard.js', import.meta.url), 'utf8');

test('every dashboard listener ends with the dashboard', () => {
  const added = page.match(/\b(window|document|scrim)\.addEventListener\(/g) || [];
  const withSignal = page.match(/, \{ signal \}\);/g) || [];
  assert.ok(added.length > 0);
  assert.equal(withSignal.length, added.length);
  assert.match(page, /signal\.addEventListener\('abort', onLanguageChange\(/);
});

test('no redraw after the dashboard is gone', () => {
  assert.match(page, /function render\(\)\{\s*if\(signal\.aborted\) return;/);
});
