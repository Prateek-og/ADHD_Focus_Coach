import test from 'node:test';
import assert from 'node:assert/strict';
import { closetItems, moreInMarket, toggleWear, marketItem, REWARDS } from '../src/lib/closet.js';
import {
  ACCESSORIES, CHARACTERS, NECK_ITEMS, characterOf, cleanAccessories, getAccessoryCost, getCharacter, toggleAccessory, unlockLevels,
} from '../src/lib/collectibles.js';

const look = (accessories = [], character = 'buddy') => ({ character, accessories });

// What GET /market returns (backend app/core/collectibles.py).
const MARKET = { accessories: [
  { id: 'cap', unlock_points: 0, unlocked: true }, { id: 'glasses', unlock_points: 200, unlocked: false },
  { id: 'scarf', unlock_points: 300, unlocked: false }, { id: 'bow', unlock_points: 0, unlocked: true },
] };
const L = unlockLevels(MARKET);

test('four buddies, all with a Rive file and a still picture; the old companions are gone', () => {
  assert.deepEqual(CHARACTERS.map((c) => c.id), ['buddy', 'momo', 'tara', 'golu']);
  for (const c of CHARACTERS) {
    assert.equal(c.file, `/avatars/${c.id}.riv`);
    assert.equal(c.still, `/avatars/${c.id}.png`);
    assert.equal(c.nameKey, `character.${c.id}`);
  }
  for (const old of ['ducky', 'robo', 'snek', 'sobo', 'none', undefined, null]) {
    assert.equal(characterOf(old), 'buddy', String(old));
    assert.equal(getCharacter(old).id, 'buddy');
  }
  assert.equal(getCharacter('golu').id, 'golu');
});

test('unlock levels come from the API: cap and bow free, glasses 200, scarf 300', () => {
  assert.deepEqual(['cap', 'bow', 'glasses', 'scarf'].map((id) => getAccessoryCost(id, L)), [0, 0, 200, 300]);
});

test('without the Market\'s levels nothing counts as unlocked', () => {
  assert.equal(getAccessoryCost('cap', null), Infinity);
  assert.deepEqual(closetItems(look(), 999, null), []);
});

test('the closet holds what is unlocked, in the design\'s order, for every buddy', () => {
  for (const c of CHARACTERS) {
    assert.deepEqual(closetItems(look([], c.id), 0, L).map((i) => i.id), ['cap', 'bow']);
    assert.deepEqual(closetItems(look([], c.id), 250, L).map((i) => i.id), ['cap', 'glasses', 'bow']);
    assert.deepEqual(closetItems(look([], c.id), 300, L).map((i) => i.id), ['cap', 'scarf', 'glasses', 'bow']);
  }
  assert.equal(moreInMarket(0, L), true);
  assert.equal(moreInMarket(300, L), false);
});

test('cap and glasses can be worn together, but only one neck item', () => {
  assert.deepEqual(ACCESSORIES, ['cap', 'glasses', 'scarf', 'bow']);
  assert.deepEqual(NECK_ITEMS, ['scarf', 'bow']);
  assert.deepEqual(toggleAccessory([], 'cap'), ['cap']);
  assert.deepEqual(toggleAccessory(['cap'], 'glasses'), ['cap', 'glasses']);
  assert.deepEqual(toggleAccessory(['cap', 'glasses'], 'scarf'), ['cap', 'glasses', 'scarf']);
  // Wearing the scarf takes off the bow tie, and the other way round.
  assert.deepEqual(toggleAccessory(['cap', 'bow'], 'scarf'), ['cap', 'scarf']);
  assert.deepEqual(toggleAccessory(['glasses', 'scarf'], 'bow'), ['glasses', 'bow']);
  // Pressing again takes it off.
  assert.deepEqual(toggleAccessory(['cap', 'glasses'], 'cap'), ['glasses']);
  // A list from anywhere is made one the API accepts.
  assert.deepEqual(cleanAccessories(['bow', 'scarf', 'cap', 'cap', 'hat']), ['cap', 'bow']);
  assert.deepEqual(cleanAccessories(null), []);
});

test('closet buttons and Market cards wear things the same way', () => {
  assert.deepEqual(toggleWear(look(['cap', 'bow']), 'scarf'), ['cap', 'scarf']);
  const items = closetItems(look(['cap', 'glasses', 'bow']), 300, L);
  assert.deepEqual(items.filter((i) => i.on).map((i) => i.id), ['cap', 'glasses', 'bow']);
});

test('the old rewards list is kept with the same milestones', () => {
  assert.deepEqual(REWARDS.map((r) => r.points), [50, 150, 300, 500]);
});

test('a Market card says what its button can do, with the real unlock levels', () => {
  assert.deepEqual(marketItem(look(), 0, 'cap', L), { id: 'cap', cost: 0, state: 'wear' });
  assert.deepEqual(marketItem(look(['cap', 'glasses']), 200, 'cap', L), { id: 'cap', cost: 0, state: 'wearing' });
  assert.deepEqual(marketItem(look(), 174, 'glasses', L), { id: 'glasses', cost: 200, state: 'locked', missing: 26 });
  assert.deepEqual(marketItem(look(), 0, 'scarf', L), { id: 'scarf', cost: 300, state: 'locked', missing: 300 });
  assert.deepEqual(marketItem(look([], 'tara'), 300, 'scarf', L), { id: 'scarf', cost: 300, state: 'wear' });
  assert.deepEqual(marketItem(look(), 999, 'glasses', null), { id: 'glasses', cost: null, state: 'unknown' });
});

test('the closet is named after the chosen buddy, in both languages', async () => {
  const { readFileSync } = await import('node:fs');
  const en = (await import('../src/i18n/locales/en.mjs')).default;
  const hi = (await import('../src/i18n/locales/hi.mjs')).default;
  assert.equal(en['me.closet'], '{name}’s closet');
  assert.equal(hi['me.closet'], '{name} की अलमारी');
  const closet = readFileSync(new URL('../src/components/me/Closet.js', import.meta.url), 'utf8');
  assert.match(closet, /t\('me\.closet', \{ name: t\(getCharacter\(avatar\.character\)\.nameKey\) \}\)/);
});
