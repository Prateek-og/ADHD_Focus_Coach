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

/**
 * The Me screen's rewards. Each is earned by what it says, counted by the API
 * (GET /progress/summary): finished steps, streak days (the longest streak, so a
 * streak reward stays earned), finished tasks, or points.
 */
export const REWARDS = [
  { id: 'firstStep', key: 'me.badge.firstStep', counts: 'steps', goal: 1, icon: 'check' },
  { id: 'streak3', key: 'me.badge.streak3', counts: 'days', goal: 3, icon: 'flame' },
  { id: 'tenTasks', key: 'me.badge.tenTasks', counts: 'tasks', goal: 10, icon: 'star' },
  { id: 'helper', key: 'me.badge.helper', counts: 'points', goal: 500, icon: 'shield' },
];

const count = (n) => Math.max(0, Math.floor(Number(n) || 0));

/** What the rewards count, from the progress summary. */
export function rewardCounts(summary) {
  const s = summary || {};
  return {
    steps: count(s.steps_completed),
    days: Math.max(count(s.longest_streak), count(s.current_streak)),
    tasks: count(s.tasks_completed),
    points: count(s.points),
  };
}

/** { got, have, goal } for one reward; `have` never shows more than the goal. */
export function rewardState(reward, summary) {
  const have = rewardCounts(summary)[reward.counts];
  return { got: have >= reward.goal, have: Math.min(have, reward.goal), goal: reward.goal };
}
