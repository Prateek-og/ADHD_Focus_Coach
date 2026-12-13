/**
 * Buddy's closet (Me) and the Market cards. Accessories unlock by points
 * (`levels` from GET /market, see collectibles.unlockLevels). Every buddy can
 * wear every accessory; cap and glasses together, one neck item at a time.
 */
import { getAccessoryCost, isAccessoryUnlocked, toggleAccessory } from './collectibles.js';

/** Closet order: the design's cap, scarf, glasses, then our bow tie. */
export const CLOSET_ORDER = ['cap', 'scarf', 'glasses', 'bow'];

const wearing = (avatar, id) => Boolean(avatar?.accessories?.includes(id));

/** What can be worn right now (unlocked), and whether it is on. */
export function closetItems(avatar, points, levels) {
  return CLOSET_ORDER
    .filter((id) => isAccessoryUnlocked(id, points, levels))
    .map((id) => ({ id, on: wearing(avatar, id) }));
}

/** True when the Market still has something locked. */
export const moreInMarket = (points, levels) => CLOSET_ORDER.some((id) => !isAccessoryUnlocked(id, points, levels));

/** Pressing a closet item or a Market card: the new accessory list. */
export const toggleWear = (avatar, id) => toggleAccessory(avatar?.accessories, id);

/**
 * One Market card: its price and what its button can do.
 * state: wearing | wear | locked (with `missing` points) | unknown (the Market did not load)
 */
export function marketItem(avatar, points, id, levels) {
  const cost = getAccessoryCost(id, levels);
  if (!Number.isFinite(cost)) return { id, cost: null, state: 'unknown' };
  if (!isAccessoryUnlocked(id, points, levels)) return { id, cost, state: 'locked', missing: cost - (Number(points) || 0) };
  return { id, cost, state: wearing(avatar, id) ? 'wearing' : 'wear' };
}

/** The old Me screen's rewards: points milestones (kept from Phase 2). */
export const REWARDS = [
  { key: 'me.badge.firstStep', points: 50, icon: 'check' },
  { key: 'me.badge.streak3', points: 150, icon: 'flame' },
  { key: 'me.badge.tenTasks', points: 300, icon: 'star' },
  { key: 'me.badge.helper', points: 500, icon: 'shield' },
];
