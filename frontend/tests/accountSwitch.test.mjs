// Item 2: real account switching (single-use ticket, UI role follows the account).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasPendingTicket, savePendingTicket, takePendingTicket, uiRoleFor } from '../src/lib/accountSwitch.js';
import { readFileSync } from 'node:fs';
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

test('a waiting ticket can be seen without using it up; expired or broken ones do not count', () => {
  const st = memoryStorage();
  assert.equal(hasPendingTicket(st, 0), false);
  savePendingTicket(st, 'tkt_1', 'caregiver', 1000);
  assert.equal(hasPendingTicket(st, 2000), true);
  assert.equal(hasPendingTicket(st, 2000), true); // still there
  assert.equal(hasPendingTicket(st, 61_001), false); // older than a minute
  assert.deepEqual(takePendingTicket(st, 2000), { ticket: 'tkt_1', target: 'caregiver' });
  assert.equal(hasPendingTicket(st, 2000), false);
  st.setItem('focus-buddy-switch-ticket', '{not json');
  assert.equal(hasPendingTicket(st, 0), false);
  assert.equal(hasPendingTicket({ getItem() { throw new Error('blocked'); } }, 0), false);
});

test('switching back never shows the sign-in page or Clerk\'s form', () => {
  const login = readFileSync(new URL('../src/app/login/page.js', import.meta.url), 'utf8');
  // While a ticket waits or is being used: only the short "Switching account…" screen, before any form.
  assert.match(login, /hasPendingTicket\(window\.sessionStorage\)/);
  const early = login.indexOf('if (pendingSwitch && !error)');
  assert.ok(early > 0 && early < login.indexOf('<SignIn'), 'the switching screen comes before the form');
  assert.match(login, /setSwitching\(false\); \/\/ the normal sign-in page, with the reason/);
  // Sign-out goes straight to the next page (Clerk would open "/" first).
  const provider = readFileSync(new URL('../src/components/app/AppProvider.js', import.meta.url), 'utf8');
  assert.match(provider, /await signOut\(\{ redirectUrl: url \}\)/);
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
