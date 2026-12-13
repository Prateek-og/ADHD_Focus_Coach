/**
 * The buddy's look: which character and which accessories, saved per child on
 * the backend (GET/PUT /children/{id}/avatar). AppProvider loads it with
 * initAvatar(); screens read it with useAvatar() and change it with setAvatar().
 *
 * Look: {character, accessories: []}. Cap and glasses can be worn together,
 * plus one neck item (scarf or bow tie), as on the API (src/lib/collectibles.js).
 */
import { useSyncExternalStore } from 'react';
import { characterOf, cleanAccessories, isAccessoryUnlocked } from './collectibles.js';

/** The browser-only keys from Phase 3, moved to the backend once and then removed. */
export const LEGACY_KEYS = ['focus-buddy-avatar', 'focus-buddy-proto-v2'];
const DEFAULT = Object.freeze({ character: 'buddy', accessories: Object.freeze([]) });

/** A look the screens and the API accept: a known character, a clean accessory list. */
export function cleanLook(value) {
  return { character: characterOf(value?.character), accessories: cleanAccessories(value?.accessories) };
}

/** API {character, accessories} -> the look (a retired character becomes Buddy). */
export const fromApi = (value) => cleanLook(value);

/** The look -> API body. */
export const toApi = (avatar) => cleanLook(avatar);

/** True when the server still has the default look (nothing chosen yet). */
export const isDefault = (avatar) => avatar.character === 'buddy' && !avatar.accessories?.length;

/** The look this browser kept in Phase 3, if any (one accessory then; old companions become Buddy). */
export function legacyAvatar(storage) {
  const one = (a) => (a && a !== 'none' ? [a] : []);
  try {
    const now = JSON.parse(storage.getItem(LEGACY_KEYS[0]) || 'null');
    if (now) return cleanLook({ character: now.character, accessories: one(now.accessory) });
    const old = JSON.parse(storage.getItem(LEGACY_KEYS[1]) || 'null');
    if (old) return cleanLook({ character: old.collectible, accessories: one(old.accessory) });
  } catch { /* private mode or bad data */ }
  return null;
}

export function forgetLegacyAvatar(storage) {
  for (const key of LEGACY_KEYS) {
    try { storage.removeItem(key); } catch { /* private mode */ }
  }
}

// ─── The store ────────────────────────────────────────────────

let current = DEFAULT;
let save = null; // (avatar) => Promise
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());

/** AppProvider: the loaded look and how to save a change (null: can't save). */
export function initAvatar(avatar, saver) {
  current = avatar ? cleanLook(avatar) : DEFAULT;
  save = saver;
  emit();
}

/**
 * Change the look ({character} and/or {accessories}). Shown at once; if the
 * save fails the old look comes back and the failure is logged (nothing is
 * kept only in this browser).
 */
export function setAvatar(patch) {
  const before = current;
  current = cleanLook({ ...current, ...patch });
  emit();
  if (!save) return;
  save(current).catch((err) => {
    console.warn('Could not save the buddy\'s look:', err?.message || err);
    current = before;
    emit();
  });
}

function subscribe(onChange) {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
}

/** What the buddy wears at `points`: an accessory shows only once it is unlocked. */
export function wornLook(avatar, points, levels) {
  const look = cleanLook(avatar);
  return { character: look.character, accessories: look.accessories.filter((a) => isAccessoryUnlocked(a, points, levels)) };
}

export function useAvatar() {
  return useSyncExternalStore(subscribe, () => current, () => DEFAULT);
}
