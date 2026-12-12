import test from 'node:test';
import assert from 'node:assert/strict';
import { closetItems, moreInMarket, toggleWear, collectibleOf, REWARDS } from '../src/lib/closet.js';
import { getAccessoryCost, unlockLevels } from '../src/lib/collectibles.js';

const buddy = (accessory = 'none', character = 'buddy') => ({ character, accessory });

// What GET /market returns (backend app/core/collectibles.py).
const MARKET = { accessories: [
  { id: 'cap', unlock_points: 0, unlocked: true }, { id: 'glasses', unlock_points: 200, unlocked: false },
  { id: 'scarf', unlock_points: 300, unlocked: false }, { id: 'bow', unlock_points: 0, unlocked: true },
] };
const L = unlockLevels(MARKET);

test('unlock levels come from the API: cap and bow free, glasses 200, scarf 300', () => {
  assert.deepEqual(['cap', 'bow', 'glasses', 'scarf'].map((id) => getAccessoryCost(id, L)), [0, 0, 200, 300]);
  assert.equal(getAccessoryCost('none', null), 0);
});

test('without the Market\'s levels nothing but "none" counts as unlocked', () => {
  assert.equal(getAccessoryCost('cap', null), Infinity);
  assert.deepEqual(closetItems(buddy(), 999, null), []);
});

test('the closet holds what is unlocked, in the design\'s order', () => {
  assert.deepEqual(closetItems(buddy(), 0, L).map((i) => i.id), ['cap', 'bow']);
  assert.deepEqual(closetItems(buddy(), 250, L).map((i) => i.id), ['cap', 'glasses', 'bow']);
  assert.deepEqual(closetItems(buddy(), 300, L).map((i) => i.id), ['cap', 'scarf', 'glasses', 'bow']);
  assert.equal(moreInMarket(buddy(), 0, L), true);
  assert.equal(moreInMarket(buddy(), 300, L), false);
});

test('only what the character may wear is offered', () => {
  assert.deepEqual(closetItems(buddy('none', 'robo'), 999, L).map((i) => i.id), ['cap', 'scarf', 'bow']);
  assert.deepEqual(closetItems(buddy('none', 'snek'), 999, L), []);
  assert.equal(moreInMarket(buddy('none', 'snek'), 0, L), false);
  assert.equal(collectibleOf(buddy()), 'none');
});

test('pressing an item puts it on; pressing it again takes it off', () => {
  assert.equal(toggleWear(buddy(), 'cap'), 'cap');
  assert.equal(toggleWear(buddy('cap'), 'cap'), 'none');
  assert.equal(toggleWear(buddy('cap'), 'bow'), 'bow');
  assert.equal(closetItems(buddy('bow'), 0, L).find((i) => i.id === 'bow').on, true);
});

test('the old rewards list is kept with the same milestones', () => {
  assert.deepEqual(REWARDS.map((r) => r.points), [50, 150, 300, 500]);
});

test('a Market card says what its button can do, with the real unlock levels', async () => {
  const { marketItem } = await import('../src/lib/closet.js');
  assert.deepEqual(marketItem(buddy(), 0, 'cap', L), { id: 'cap', cost: 0, state: 'wear' });
  assert.deepEqual(marketItem(buddy('cap'), 0, 'cap', L), { id: 'cap', cost: 0, state: 'wearing' });
  assert.deepEqual(marketItem(buddy(), 174, 'glasses', L), { id: 'glasses', cost: 200, state: 'locked', missing: 26 });
  assert.deepEqual(marketItem(buddy(), 300, 'scarf', L), { id: 'scarf', cost: 300, state: 'wear' });
  assert.equal(marketItem(buddy('none', 'robo'), 999, 'glasses', L).state, 'notFor');
  assert.equal(marketItem(buddy('none', 'sobo'), 999, 'cap', L).state, 'notFor');
  assert.deepEqual(marketItem(buddy(), 999, 'glasses', null), { id: 'glasses', cost: null, state: 'unknown' });
});
