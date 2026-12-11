import test from 'node:test';
import assert from 'node:assert/strict';
import { closetItems, moreInMarket, toggleWear, collectibleOf, REWARDS } from '../src/lib/closet.js';
import { getAccessoryCost } from '../src/lib/collectibles.js';

const buddy = (accessory = 'none', character = 'buddy') => ({ character, accessory });

test('unlock levels come from collectibles.js: cap and bow free, glasses 200, scarf 300', () => {
  assert.deepEqual(['cap', 'bow', 'glasses', 'scarf'].map(getAccessoryCost), [0, 0, 200, 300]);
});

test('the closet holds what is unlocked, in the design\'s order', () => {
  assert.deepEqual(closetItems(buddy(), 0).map((i) => i.id), ['cap', 'bow']);
  assert.deepEqual(closetItems(buddy(), 250).map((i) => i.id), ['cap', 'glasses', 'bow']);
  assert.deepEqual(closetItems(buddy(), 300).map((i) => i.id), ['cap', 'scarf', 'glasses', 'bow']);
  assert.equal(moreInMarket(buddy(), 0), true);
  assert.equal(moreInMarket(buddy(), 300), false);
});

test('only what the character may wear is offered', () => {
  assert.deepEqual(closetItems(buddy('none', 'robo'), 999).map((i) => i.id), ['cap', 'scarf', 'bow']);
  assert.deepEqual(closetItems(buddy('none', 'snek'), 999), []);
  assert.equal(moreInMarket(buddy('none', 'snek'), 0), false);
  assert.equal(collectibleOf(buddy()), 'none');
});

test('pressing an item puts it on; pressing it again takes it off', () => {
  assert.equal(toggleWear(buddy(), 'cap'), 'cap');
  assert.equal(toggleWear(buddy('cap'), 'cap'), 'none');
  assert.equal(toggleWear(buddy('cap'), 'bow'), 'bow');
  assert.equal(closetItems(buddy('bow'), 0).find((i) => i.id === 'bow').on, true);
});

test('the old rewards list is kept with the same milestones', () => {
  assert.deepEqual(REWARDS.map((r) => r.points), [50, 150, 300, 500]);
});

test('a Market card says what its button can do, with the real unlock levels', async () => {
  const { marketItem } = await import('../src/lib/closet.js');
  assert.deepEqual(marketItem(buddy(), 0, 'cap'), { id: 'cap', cost: 0, state: 'wear' });
  assert.deepEqual(marketItem(buddy('cap'), 0, 'cap'), { id: 'cap', cost: 0, state: 'wearing' });
  assert.deepEqual(marketItem(buddy(), 174, 'glasses'), { id: 'glasses', cost: 200, state: 'locked', missing: 26 });
  assert.deepEqual(marketItem(buddy(), 300, 'scarf'), { id: 'scarf', cost: 300, state: 'wear' });
  assert.equal(marketItem(buddy('none', 'robo'), 999, 'glasses').state, 'notFor');
  assert.equal(marketItem(buddy('none', 'sobo'), 999, 'cap').state, 'notFor');
});
