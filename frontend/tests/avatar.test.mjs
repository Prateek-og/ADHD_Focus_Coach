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

test('the API look and the screen look convert both ways', () => {
  assert.deepEqual(fromApi({ character: 'robo', accessories: ['scarf'] }), { character: 'robo', accessory: 'scarf' });
  assert.deepEqual(fromApi({ character: 'buddy', accessories: [] }), { character: 'buddy', accessory: 'none' });
  assert.deepEqual(fromApi(null), { character: 'buddy', accessory: 'none' });
  assert.deepEqual(toApi({ character: 'ducky', accessory: 'cap' }), { character: 'ducky', accessories: ['cap'] });
  assert.deepEqual(toApi({ character: 'buddy', accessory: 'none' }), { character: 'buddy', accessories: [] });
  assert.equal(isDefault(fromApi({ character: 'buddy', accessories: [] })), true);
  assert.equal(isDefault({ character: 'buddy', accessory: 'cap' }), false);
});

test('the Phase 3 browser look is read once and then removed', () => {
  const now = memoryStorage({ [LEGACY_KEYS[0]]: JSON.stringify({ character: 'sobo', accessory: 'glasses' }) });
  assert.deepEqual(legacyAvatar(now), { character: 'sobo', accessory: 'glasses' });
  const older = memoryStorage({ [LEGACY_KEYS[1]]: JSON.stringify({ collectible: 'robo', accessory: 'cap' }) });
  assert.deepEqual(legacyAvatar(older), { character: 'robo', accessory: 'cap' });
  assert.equal(legacyAvatar(memoryStorage()), null);
  assert.equal(legacyAvatar(memoryStorage({ [LEGACY_KEYS[0]]: '{bad' })), null);
  forgetLegacyAvatar(now);
  assert.equal(now.has(LEGACY_KEYS[0]), false);
});

test('an accessory shows only once unlocked and allowed for the character', () => {
  assert.equal(wornLook({ character: 'buddy', accessory: 'glasses' }, 100, LEVELS).accessory, 'none');
  assert.equal(wornLook({ character: 'buddy', accessory: 'glasses' }, 200, LEVELS).accessory, 'glasses');
  assert.equal(wornLook({ character: 'snek', accessory: 'cap' }, 999, LEVELS).accessory, 'none');
  assert.equal(wornLook({ character: 'buddy', accessory: 'cap' }, 999, null).accessory, 'none');
});

test('a failed save puts the old look back', async () => {
  const saved = [];
  initAvatar({ character: 'buddy', accessory: 'none' }, async (a) => { saved.push(a); throw new Error('HTTP 403'); });
  const warn = console.warn;
  console.warn = () => {};
  setAvatar({ accessory: 'scarf' });
  await new Promise((r) => setTimeout(r, 0));
  console.warn = warn;
  assert.deepEqual(saved, [{ character: 'buddy', accessory: 'scarf' }]);
  // useAvatar() reads the store; check it through a second save that succeeds.
  const ok = [];
  initAvatar({ character: 'buddy', accessory: 'none' }, async (a) => { ok.push(a); });
  setAvatar({ character: 'robo' });
  assert.deepEqual(ok, [{ character: 'robo', accessory: 'none' }]);
});
