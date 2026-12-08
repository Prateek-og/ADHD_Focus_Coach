// Item 3: caregiver PIN API calls (PIN is only ever sent to the backend, never stored client-side).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getCaregiverPinStatus, setCaregiverPin, removeCaregiverPin, caregiverUnlock } from '../src/lib/api.js';

function mockFetch(status, body) {
  const calls = [];
  globalThis.fetch = async (url, init) => { calls.push({ url, init }); return { ok: status < 400, status, text: async () => JSON.stringify(body) }; };
  return calls;
}
const getToken = async () => 'tok';

test('PIN management hits /auth/caregiver-pin with GET, PUT, DELETE', async () => {
  let c = mockFetch(200, { is_set: false }); await getCaregiverPinStatus(getToken);
  assert.match(c[0].url, /\/auth\/caregiver-pin$/); assert.equal(c[0].init.method, 'GET');
  c = mockFetch(200, { is_set: true }); await setCaregiverPin(getToken, '2468');
  assert.equal(c[0].init.method, 'PUT'); assert.deepEqual(JSON.parse(c[0].init.body), { pin: '2468' });
  c = mockFetch(200, { is_set: false }); await removeCaregiverPin(getToken);
  assert.equal(c[0].init.method, 'DELETE');
});

test('caregiverUnlock returns the ticket, and surfaces lockout errors', async () => {
  let c = mockFetch(200, { ticket: 'tk' });
  assert.equal((await caregiverUnlock(getToken, '2468')).ticket, 'tk');
  assert.match(c[0].url, /\/auth\/caregiver-unlock$/);
  mockFetch(429, { detail: 'Too many wrong PINs. Try again in 15 minutes or sign in with the password.' });
  await assert.rejects(caregiverUnlock(getToken, '0000'), /HTTP 429: Too many wrong PINs/);
});
