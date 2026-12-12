/**
 * Buddy's closet (Me) and the rewards list. Accessories unlock by points
 * (`levels` from GET /market, see collectibles.unlockLevels) and only those
 * the chosen character may wear are offered.
 */
import { getAccessoryCost, isAccessoryAllowed, isAccessoryUnlocked } from './collectibles.js';

/** Closet order: the design's cap, scarf, glasses, then our bow tie. */
export const CLOSET_ORDER = ['cap', 'scarf', 'glasses', 'bow'];

/** The collectibles.js id of the avatar's character ("buddy" is the default). */
export const collectibleOf = (avatar) => (avatar?.character && avatar.character !== 'buddy' ? avatar.character : 'none');

/** What the character can wear right now: allowed for it and unlocked. */
export function closetItems(avatar, points, levels) {
  const c = collectibleOf(avatar);
  return CLOSET_ORDER
    .filter((id) => isAccessoryAllowed(c, id) && isAccessoryUnlocked(id, points, levels))
    .map((id) => ({ id, on: avatar?.accessory === id }));
}

/** True when the Market still has something this character could wear. */
export function moreInMarket(avatar, points, levels) {
  const c = collectibleOf(avatar);
  return CLOSET_ORDER.some((id) => isAccessoryAllowed(c, id) && !isAccessoryUnlocked(id, points, levels));
}

/** Pressing a closet item: put it on, or take it off if it is on. */
export const toggleWear = (avatar, id) => (avatar?.accessory === id ? 'none' : id);

/**
 * One Market card: its price and what its button can do.
 * state: wearing | wear | locked (with `missing` points) | notFor (this character can't wear it)
 */
export function marketItem(avatar, points, id, levels) {
  const cost = getAccessoryCost(id, levels);
  if (!isAccessoryAllowed(collectibleOf(avatar), id)) return { id, cost, state: 'notFor' };
  if (!Number.isFinite(cost)) return { id, cost: null, state: 'unknown' };
  if (!isAccessoryUnlocked(id, points, levels)) return { id, cost, state: 'locked', missing: cost - (Number(points) || 0) };
  return { id, cost, state: avatar?.accessory === id ? 'wearing' : 'wear' };
}

/** The old Me screen's rewards: points milestones (kept from Phase 2). */
export const REWARDS = [
  { key: 'me.badge.firstStep', points: 50, icon: 'check' },
  { key: 'me.badge.streak3', points: 150, icon: 'flame' },
  { key: 'me.badge.tenTasks', points: 300, icon: 'star' },
  { key: 'me.badge.helper', points: 500, icon: 'shield' },
];
