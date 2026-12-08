// Item 2: real account switching (single-use ticket, UI role follows the account).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { savePendingTicket, takePendingTicket, uiRoleFor } from '../src/lib/accountSwitch.js';
import { getChildSignInTicket } from '../src/lib/api.js';

function memoryStorage() {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
}

test('pending ticket can be taken exactly once', () => {
  const st = memoryStorage();
  savePendingTicket(st, 'tkt_1', 'child', 1000);
  assert.deepEqual(takePendingTicket(st, 2000), { ticket: 'tkt_1', target: 'child' });
  assert.equal(takePendingTicket(st, 2000), null);
});

test('expired or corrupt tickets are discarded', () => {
  const st = memoryStorage();
  savePendingTicket(st, 'tkt_old', 'child', 0);
  assert.equal(takePendingTicket(st, 61_000), null);
  st.setItem('focus-buddy-switch-ticket', '{not json');
  assert.equal(takePendingTicket(st, 0), null);
  st.setItem('focus-buddy-switch-ticket', JSON.stringify({ at: 0 }));
  assert.equal(takePendingTicket(st, 0), null);
});

test('UI mode comes from the backend role, never from a local toggle', () => {
  assert.equal(uiRoleFor('CHILD'), 'child');
  assert.equal(uiRoleFor('UserRole.CHILD'), 'child');
  assert.equal(uiRoleFor('CAREGIVER'), 'caregiver');
  assert.equal(uiRoleFor(''), null);
});

test('getChildSignInTicket POSTs to /children/:id/sign-in-ticket', async () => {
  const calls = [];
  globalThis.fetch = async (url, init) => { calls.push({ url, init }); return { ok: true, status: 200, text: async () => '{"ticket":"t"}' }; };
  const res = await getChildSignInTicket(async () => 'tok', 3);
  assert.equal(res.ticket, 't');
  assert.match(calls[0].url, /\/children\/3\/sign-in-ticket$/);
  assert.equal(calls[0].init.method, 'POST');
});
