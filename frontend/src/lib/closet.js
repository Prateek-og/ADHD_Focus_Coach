/**
 * Buddy's closet (Me) and the rewards list. Accessories unlock by points
 * (levels in collectibles.js: there are none on the backend) and only those
 * the chosen character may wear are offered.
 */
import { isAccessoryAllowed, isAccessoryUnlocked } from './collectibles.js';

/** Closet order: the design's cap, scarf, glasses, then our bow tie. */
export const CLOSET_ORDER = ['cap', 'scarf', 'glasses', 'bow'];

/** The collectibles.js id of the avatar's character ("buddy" is the default). */
export const collectibleOf = (avatar) => (avatar?.character && avatar.character !== 'buddy' ? avatar.character : 'none');

/** What the character can wear right now: allowed for it and unlocked. */
export function closetItems(avatar, points) {
  const c = collectibleOf(avatar);
  return CLOSET_ORDER
    .filter((id) => isAccessoryAllowed(c, id) && isAccessoryUnlocked(id, points))
    .map((id) => ({ id, on: avatar?.accessory === id }));
}

/** True when the Market still has something this character could wear. */
export function moreInMarket(avatar, points) {
  const c = collectibleOf(avatar);
  return CLOSET_ORDER.some((id) => isAccessoryAllowed(c, id) && !isAccessoryUnlocked(id, points));
}

/** Pressing a closet item: put it on, or take it off if it is on. */
export const toggleWear = (avatar, id) => (avatar?.accessory === id ? 'none' : id);

/** The old Me screen's rewards: points milestones (kept from Phase 2). */
export const REWARDS = [
  { key: 'me.badge.firstStep', points: 50, icon: 'check' },
  { key: 'me.badge.streak3', points: 150, icon: 'flame' },
  { key: 'me.badge.tenTasks', points: 300, icon: 'star' },
  { key: 'me.badge.helper', points: 500, icon: 'shield' },
];
