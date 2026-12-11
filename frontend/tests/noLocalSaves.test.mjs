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

test('no "saved locally" fallbacks or local-only tasks', () => {
  for (const [file, src] of sources) {
    assert.doesNotMatch(src, /saved locally|deleted locally|backend sync unavailable/i, file);
    assert.doesNotMatch(src, /localOnly|nextLocalId/, file);
  }
});

test('no screen fakes AI help when the backend fails', () => {
  for (const [file, src] of sources) assert.doesNotMatch(src, /simulateAI|second half|first half/, file);
});

test('feedback sends only the difficulty answer the child gave; nothing is guessed', () => {
  for (const [file, src] of sources) assert.doesNotMatch(src, /hardest_part\s*[:=]/, file);
});
