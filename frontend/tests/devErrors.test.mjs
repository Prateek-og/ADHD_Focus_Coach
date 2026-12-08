// Item 4: dev builds surface backend AI/safety errors instead of hiding them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isDev, backendErrorMessage } from '../src/lib/devErrors.js';

test('dev detection', () => {
  assert.equal(isDev('development'), true);
  assert.equal(isDev('test'), true);
  assert.equal(isDev('production'), false);
});

test('backend error text keeps the real cause', () => {
  const err = new Error('HTTP 503: Safety validation is unavailable. [ollama: APIConnectionError: Connection error.]');
  assert.equal(backendErrorMessage(err), 'Safety validation is unavailable. [ollama: APIConnectionError: Connection error.]');
  assert.equal(backendErrorMessage('plain'), 'plain');
});
