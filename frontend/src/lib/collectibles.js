/**
 * The buddies and their accessories (Phase 5). The backend is the source of
 * truth for the rules (app/core/collectibles.py); this file has the art and
 * the same rules for the screens.
 *
 * Four characters, all free. Each .riv file draws all four accessories.
 * still: the character's idle picture (cut from the kit's preview sheet and
 * placed like the Rive frame), shown while the .riv loads or if Rive fails.
 * Names are text keys (src/i18n/locales): use t(character.nameKey).
 */

export const CHARACTERS = Object.freeze([
  { id: 'buddy', nameKey: 'character.buddy', file: '/avatars/buddy.riv', still: '/avatars/buddy.png' },
  { id: 'momo', nameKey: 'character.momo', file: '/avatars/momo.riv', still: '/avatars/momo.png' },
  { id: 'tara', nameKey: 'character.tara', file: '/avatars/tara.riv', still: '/avatars/tara.png' },
  { id: 'golu', nameKey: 'character.golu', file: '/avatars/golu.riv', still: '/avatars/golu.png' },
]);
export const DEFAULT_CHARACTER = 'buddy';

/** A known character id; a retired Phase 3 companion or an unknown id is Buddy. */
export const characterOf = (id) => (CHARACTERS.some((c) => c.id === id) ? id : DEFAULT_CHARACTER);
export const getCharacter = (id) => CHARACTERS.find((c) => c.id === characterOf(id));

/** The accessories, in the API's order (head items first, then the neck items). */
export const ACCESSORIES = Object.freeze(['cap', 'glasses', 'scarf', 'bow']);
export const NECK_ITEMS = Object.freeze(['scarf', 'bow']);

/**
 * A list the API accepts: known items, each once, in order, at most one neck
 * item (the first one listed wins).
 */
export function cleanAccessories(list) {
  const picked = new Set();
  let neck = null;
  for (const id of Array.isArray(list) ? list : []) {
    if (!ACCESSORIES.includes(id)) continue;
    if (NECK_ITEMS.includes(id)) {
      if (neck) continue;
      neck = id;
    }
    picked.add(id);
  }
  return ACCESSORIES.filter((id) => picked.has(id));
}

/**
 * Pressing an accessory: off if it is on, else on. Cap and glasses go
 * together; putting on the scarf takes off the bow tie and the other way round.
 */
export function toggleAccessory(list, id) {
  const now = cleanAccessories(list);
  if (now.includes(id)) return now.filter((a) => a !== id);
  const kept = NECK_ITEMS.includes(id) ? now.filter((a) => !NECK_ITEMS.includes(a)) : now;
  return cleanAccessories([...kept, id]);
}

/**
 * The unlock levels from GET /market: {cap: 0, glasses: 200, ...}. The
 * backend owns them (app/core/collectibles.py).
 */
export function unlockLevels(market) {
  const levels = {};
  for (const item of market?.accessories || []) levels[item.id] = Number(item.unlock_points) || 0;
  return levels;
}

/** Points needed for an accessory; one whose level is unknown (the Market did not load) stays locked. */
export function getAccessoryCost(accessoryId, levels) {
  const cost = levels?.[accessoryId];
  return Number.isFinite(cost) ? cost : Infinity;
}

/** Unlock happens automatically as soon as the child has enough points. */
export function isAccessoryUnlocked(accessoryId, points, levels) {
  return (Number(points) || 0) >= getAccessoryCost(accessoryId, levels);
}
