import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fromApi, toApi, isDefault, legacyAvatar, forgetLegacyAvatar, wornLook, initAvatar, setAvatar, LEGACY_KEYS,
} from '../src/lib/avatar.js';

const LEVELS = { cap: 0, bow: 0, glasses: 200, scarf: 300 };

function memoryStorage(values = {}) {
  const data = new Map(Object.entries(values));
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    has: (k) => data.has(k),
  };
}

test('the API look is used as it is, with several accessories', () => {
  assert.deepEqual(fromApi({ character: 'momo', accessories: ['cap', 'glasses', 'scarf'] }),
    { character: 'momo', accessories: ['cap', 'glasses', 'scarf'] });
  assert.deepEqual(fromApi(null), { character: 'buddy', accessories: [] });
  assert.deepEqual(toApi({ character: 'golu', accessories: ['bow', 'cap'] }), { character: 'golu', accessories: ['cap', 'bow'] });
  assert.equal(isDefault(fromApi({ character: 'buddy', accessories: [] })), true);
  assert.equal(isDefault({ character: 'buddy', accessories: ['cap'] }), false);
  assert.equal(isDefault({ character: 'tara', accessories: [] }), false);
});

test('an old companion from the API or this browser becomes Buddy', () => {
  for (const old of ['ducky', 'robo', 'snek', 'sobo']) {
    assert.deepEqual(fromApi({ character: old, accessories: ['cap'] }), { character: 'buddy', accessories: ['cap'] });
  }
  // Never two neck items, even if a list had them.
  assert.deepEqual(fromApi({ character: 'buddy', accessories: ['scarf', 'bow'] }).accessories, ['scarf']);
});

test('the Phase 3 browser look is read once and then removed', () => {
  const now = memoryStorage({ [LEGACY_KEYS[0]]: JSON.stringify({ character: 'sobo', accessory: 'glasses' }) });
  assert.deepEqual(legacyAvatar(now), { character: 'buddy', accessories: ['glasses'] });
  const older = memoryStorage({ [LEGACY_KEYS[1]]: JSON.stringify({ collectible: 'robo', accessory: 'cap' }) });
  assert.deepEqual(legacyAvatar(older), { character: 'buddy', accessories: ['cap'] });
  const none = memoryStorage({ [LEGACY_KEYS[0]]: JSON.stringify({ character: 'buddy', accessory: 'none' }) });
  assert.deepEqual(legacyAvatar(none), { character: 'buddy', accessories: [] });
  assert.equal(legacyAvatar(memoryStorage()), null);
  assert.equal(legacyAvatar(memoryStorage({ [LEGACY_KEYS[0]]: '{bad' })), null);
  forgetLegacyAvatar(now);
  assert.equal(now.has(LEGACY_KEYS[0]), false);
});

test('an accessory shows only once unlocked', () => {
  const look = { character: 'tara', accessories: ['cap', 'glasses', 'scarf'] };
  assert.deepEqual(wornLook(look, 100, LEVELS), { character: 'tara', accessories: ['cap'] });
  assert.deepEqual(wornLook(look, 200, LEVELS).accessories, ['cap', 'glasses']);
  assert.deepEqual(wornLook(look, 300, LEVELS).accessories, ['cap', 'glasses', 'scarf']);
  assert.deepEqual(wornLook(look, 999, null).accessories, []);
});

test('a failed save puts the old look back', async () => {
  const saved = [];
  initAvatar({ character: 'buddy', accessories: [] }, async (a) => { saved.push(a); throw new Error('HTTP 403'); });
  const warn = console.warn;
  console.warn = () => {};
  setAvatar({ accessories: ['scarf'] });
  await new Promise((r) => setTimeout(r, 0));
  console.warn = warn;
  assert.deepEqual(saved, [{ character: 'buddy', accessories: ['scarf'] }]);
  const ok = [];
  initAvatar({ character: 'buddy', accessories: ['cap'] }, async (a) => { ok.push(a); });
  setAvatar({ character: 'momo' });
  setAvatar({ accessories: ['cap', 'glasses'] });
  assert.deepEqual(ok, [{ character: 'momo', accessories: ['cap'] }, { character: 'momo', accessories: ['cap', 'glasses'] }]);
});
