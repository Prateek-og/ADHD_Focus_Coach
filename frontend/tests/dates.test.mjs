import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apiDate } from '../src/lib/dates.js';

test('API times without a zone are read as UTC', () => {
  assert.equal(apiDate('2026-12-08T11:30:00').toISOString(), '2026-12-08T11:30:00.000Z');
  assert.equal(apiDate('2026-12-08T11:30:00Z').toISOString(), '2026-12-08T11:30:00.000Z');
  assert.equal(apiDate('2026-12-08T17:00:00+05:30').toISOString(), '2026-12-08T11:30:00.000Z');
  assert.equal(apiDate(null), null);
  assert.equal(apiDate('nonsense'), null);
});
