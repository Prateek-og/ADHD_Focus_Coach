import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { POINTS } from '../src/lib/points.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('the browser and the backend give the same points', () => {
  const py = read('../../backend/app/services/progress_service.py');
  assert.equal(Number(py.match(/POINTS_PER_STEP = (\d+)/)[1]), POINTS.step);
  assert.equal(Number(py.match(/POINTS_PER_TASK = (\d+)/)[1]), POINTS.task);
});

test('finishing a task also adds its reward points, like the backend', () => {
  assert.match(read('../src/lib/doneScreen.js'), /POINTS\.task \+ \(Number\(task\?\.reward_points\) \|\| 0\)/);
  assert.match(read('../../backend/app/services/progress_service.py'), /func\.sum\(Task\.reward_points\)/);
});

test('points come from the backend, not from whoever used this browser before', () => {
  const provider = read('../src/components/app/AppProvider.js');
  assert.match(provider, /points: state\.summary\?\.points \?\? 0/);
  assert.doesNotMatch(provider, /localStorage\.[a-z]+Item\([^)]*point/i);
});
