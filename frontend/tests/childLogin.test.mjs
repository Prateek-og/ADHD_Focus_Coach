// Item 1: child login helpers + caregiver credential API calls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateChildPassword, makeChildUsername } from '../src/lib/childLogin.js';
import { getChildLogin, resetChildPassword } from '../src/lib/api.js';

test('generated child password is readable and meets the 15-char backend minimum', () => {
  for (let i = 0; i < 200; i++) {
    const pw = generateChildPassword();
    assert.match(pw, /^[A-Z][a-z]+-[A-Z][a-z]+-\d{4}$/);
    assert.ok(pw.length >= 15, pw);
  }
});

test('child username is Clerk-safe', () => {
  assert.match(makeChildUsername('Aarav Kumar!'), /^aaravkumar_\d{4}$/);
  assert.match(makeChildUsername('आरव'), /^child_\d{4}$/); // non-Latin names fall back
  assert.match(makeChildUsername(''), /^[A-Za-z0-9_-]{4,64}$/);
});

function mockFetch(responseBody) {
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init });
    return { ok: true, status: 200, text: async () => JSON.stringify(responseBody) };
  };
  return calls;
}
const getToken = async () => 'tok';

test('getChildLogin calls GET /children/:id/login with the bearer token', async () => {
  const calls = mockFetch({ username: 'aarav_1234' });
  const res = await getChildLogin(getToken, 7);
  assert.equal(res.username, 'aarav_1234');
  assert.match(calls[0].url, /\/children\/7\/login$/);
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer tok');
});

test('resetChildPassword POSTs, with optional caregiver-chosen password', async () => {
  let calls = mockFetch({ username: 'u', password: 'p' });
  await resetChildPassword(getToken, 7);
  assert.match(calls[0].url, /\/children\/7\/reset-password$/);
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.body, undefined);
  calls = mockFetch({ username: 'u', password: 'chosen-pass-1' });
  await resetChildPassword(getToken, 7, 'chosen-pass-1');
  assert.deepEqual(JSON.parse(calls[0].init.body), { password: 'chosen-pass-1' });
});
