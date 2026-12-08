// Item 5: the UI only credits Buddy/AI for steps that really came from the AI.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { stepsIntro, stepsChip } from '../src/lib/steps.js';

test('only AI-made steps are credited to Buddy', () => {
  assert.equal(stepsIntro('ai', 4), 'Buddy split this into 4 small steps.');
  for (const src of ['fallback', 'manual', null, undefined]) {
    assert.doesNotMatch(stepsIntro(src, 3), /Buddy|AI/);
  }
  assert.match(stepsIntro('ai', 0), /doesn't have steps yet/);
});

test('caregiver list says when steps are generic or missing', () => {
  assert.equal(stepsChip('ai', 3), '3 AI steps');
  assert.match(stepsChip('fallback', 3), /generic/);
  assert.equal(stepsChip('manual', 2), '2 steps');
  assert.equal(stepsChip(null, 0), 'No steps yet');
});

test('page.js no longer hard-codes fake steps or an unconditional "Buddy split" claim', () => {
  const src = fs.readFileSync(new URL('../src/app/page.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /Get everything you need/);
  assert.doesNotMatch(src, /manualSteps/);
  assert.doesNotMatch(src, /'Get started'/);
  assert.doesNotMatch(src, /Buddy split this into/);
});
