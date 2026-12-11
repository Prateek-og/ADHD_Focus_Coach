// Saves never fall back silently to "saved locally": a failed save is shown
// to the user and logged, and nothing is kept as a fake local copy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const srcDir = new URL('../src/', import.meta.url);
const sources = fs.readdirSync(srcDir, { recursive: true })
  .filter((f) => f.endsWith('.js'))
  .map((f) => [f, fs.readFileSync(new URL(f.split(path.sep).join('/'), srcDir), 'utf8')]);
const LEGACY = path.normalize('legacy/LegacyDashboard.js');

test('no "saved locally" fallbacks or local-only tasks', () => {
  for (const [file, src] of sources) {
    assert.doesNotMatch(src, /saved locally|deleted locally|backend sync unavailable/i, file);
    assert.doesNotMatch(src, /localOnly|nextLocalId/, file);
  }
});

test('the dashboard no longer fakes AI help when the backend fails', () => {
  const page = sources.find(([f]) => path.normalize(f) === LEGACY)[1];
  assert.doesNotMatch(page, /simulateAI|second half|first half/);
});

test('feedback never invents a "hardest part" from a yes/no answer', () => {
  const page = sources.find(([f]) => path.normalize(f) === LEGACY)[1];
  assert.doesNotMatch(page, /'YES'\)\s*payload\.hardest_part/);
  assert.match(page, /qKey:'feedbackQ\.hardest_part'/);
});
