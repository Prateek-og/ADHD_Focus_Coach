/**
 * Hybrid avatar catalogue.
 *
 * The SVG dog stays the default avatar. Rive files are optional companions
 * that are only fetched when the child actually selects one (see page.js).
 * Accessories are SVG overlays rendered on top of the active avatar.
 * Names and descriptions are text keys (src/i18n/locales): use t(item.nameKey).
 *
 * accessoryAnchors are per-buddy AND per-accessory because every artboard
 * places its character differently:
 *   x, y  -> head/wear point as a fraction of the avatar stage
 *   size  -> accessory width as a fraction of the stage
 */

export const COLLECTIBLES = [
  {
    id: "none",
    nameKey: "collectible.none.name",
    icon: "🐶",
    file: null,
    descriptionKey: "collectible.none.description",
    // The SVG dog uses its native full-stage coordinates, no override needed.
    allowedAccessories: ["cap", "glasses", "scarf", "bow"],
  },
  {
    id: "ducky",
    nameKey: "collectible.ducky.name",
    icon: "🦆",
    file: "/rive/ducky.riv",
    descriptionKey: "collectible.ducky.description",
    allowedAccessories: ["cap", "glasses", "scarf", "bow"],
    accessoryAnchor: { x: 0.50, y: 0.45, size: 0.22 },
    accessoryAnchors: {
      cap: { x: 0.50, y: 0.33, size: 0.20 },
      glasses: { x: 0.50, y: 0.40, size: 0.18 },
      scarf: { x: 0.50, y: 0.56, size: 0.24 }, // ice-cream: in the middle
      bow: { x: 0.50, y: 0.55, size: 0.16 },
    },
  },
  {
    id: "robo",
    nameKey: "collectible.robo.name",
    icon: "🤖",
    file: "/rive/robo.riv",
    descriptionKey: "collectible.robo.description",
    // No glasses on Robo — its face is a display, specs look wrong.
    allowedAccessories: ["cap", "scarf", "bow"],
    accessoryAnchor: { x: 0.50, y: 0.55, size: 0.28 },
    accessoryAnchors: {
      cap: { x: 0.50, y: 0.30, size: 0.26 },
      scarf: { x: 0.50, y: 0.76, size: 0.30 }, // robot: low, below the eyes
      bow: { x: 0.50, y: 0.74, size: 0.20 },
    },
  },
  {
    id: "snek",
    nameKey: "collectible.snek.name",
    icon: "🐍",
    file: "/rive/snek.riv",
    descriptionKey: "collectible.snek.description",
    large: true,
    // Snek already has its own look — no accessories at all.
    allowedAccessories: [],
    accessoryAnchor: null,
    accessoryAnchors: {},
  },
  {
    id: "sobo",
    nameKey: "collectible.sobo.name",
    icon: "👾",
    file: "/rive/sobo.riv",
    descriptionKey: "collectible.sobo.description",
    large: true,
    // No hat on Sobo — it already wears its own head pieces.
    allowedAccessories: ["glasses", "scarf", "bow"],
    accessoryAnchor: { x: 0.50, y: 0.42, size: 0.22 },
    accessoryAnchors: {
      glasses: { x: 0.50, y: 0.40, size: 0.19 },
      scarf: { x: 0.50, y: 0.54, size: 0.20 },
      bow: { x: 0.50, y: 0.54, size: 0.15 },
    },
  },
];

export const ACCESSORIES = [
  { id: "none", nameKey: "accessory.none.name", icon: "✖️", descriptionKey: "accessory.none.description" },
  // Unlock levels come from the backend (GET /market, app/core/collectibles.py).
  { id: "cap", nameKey: "accessory.cap.name", icon: "🧢", descriptionKey: "accessory.cap.description" },
  { id: "glasses", nameKey: "accessory.glasses.name", icon: "👓", descriptionKey: "accessory.glasses.description" },
  { id: "scarf", nameKey: "accessory.scarf.name", icon: "🧣", descriptionKey: "accessory.scarf.description" },
  { id: "bow", nameKey: "accessory.bow.name", icon: "🎀", descriptionKey: "accessory.bow.description" },
];

export function getCollectible(id) {
  return COLLECTIBLES.find((item) => item.id === id) || COLLECTIBLES[0];
}

export function getAccessory(id) {
  return ACCESSORIES.find((item) => item.id === id) || ACCESSORIES[0];
}

/** Resolve the exact placement for a buddy + accessory pair. */
export function getAccessoryAnchor(collectibleId, accessoryId) {
  const buddy = getCollectible(collectibleId);
  return (
    buddy.accessoryAnchors?.[accessoryId] ||
    buddy.accessoryAnchor ||
    null
  );
}

/** Whether an accessory may be worn by a given buddy. */
export function isAccessoryAllowed(collectibleId, accessoryId) {
  if (!accessoryId || accessoryId === "none") return true;
  const buddy = getCollectible(collectibleId);
  if (!buddy.allowedAccessories) return true;
  return buddy.allowedAccessories.includes(accessoryId);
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

/**
 * Points needed before an accessory can be worn. "none" is always free; an
 * accessory whose level is unknown (the Market did not load) stays locked.
 */
export function getAccessoryCost(accessoryId, levels) {
  if (!accessoryId || accessoryId === "none") return 0;
  const cost = levels?.[accessoryId];
  return Number.isFinite(cost) ? cost : Infinity;
}

/** Unlock happens automatically as soon as the child has enough points. */
export function isAccessoryUnlocked(accessoryId, points, levels) {
  return (Number(points) || 0) >= getAccessoryCost(accessoryId, levels);
}
