/**
 * The buddy's look: which character and which accessory, saved per child on
 * the backend (GET/PUT /children/{id}/avatar). AppProvider loads it with
 * initAvatar(); screens read it with useAvatar() and change it with setAvatar().
 *
 * The API keeps a list of accessories (Phase 5 allows cap + glasses + one neck
 * item); the screens still offer one at a time, so the list has 0 or 1 items.
 */
import { useSyncExternalStore } from 'react';
import { isAccessoryAllowed, isAccessoryUnlocked } from './collectibles.js';

/** The browser-only keys from Phase 3, moved to the backend once and then removed. */
export const LEGACY_KEYS = ['focus-buddy-avatar', 'focus-buddy-proto-v2'];
const DEFAULT = Object.freeze({ character: 'buddy', accessory: 'none' });

/** API {character, accessories: []} -> screen {character, accessory}. */
export function fromApi(value) {
  return {
    character: value?.character || 'buddy',
    accessory: value?.accessories?.[0] || 'none',
  };
}

/** Screen {character, accessory} -> API body. */
export function toApi(avatar) {
  return {
    character: avatar?.character || 'buddy',
    accessories: avatar?.accessory && avatar.accessory !== 'none' ? [avatar.accessory] : [],
  };
}

/** True when the server still has the default look (nothing chosen yet). */
export const isDefault = (avatar) => avatar.character === 'buddy' && avatar.accessory === 'none';

/** The look this browser kept in Phase 3, if any. */
export function legacyAvatar(storage) {
  try {
    const now = JSON.parse(storage.getItem(LEGACY_KEYS[0]) || 'null');
    if (now) return { character: now.character || 'buddy', accessory: now.accessory || 'none' };
    const old = JSON.parse(storage.getItem(LEGACY_KEYS[1]) || 'null');
    if (old) {
      const character = old.collectible && old.collectible !== 'none' ? old.collectible : 'buddy';
      return { character, accessory: old.accessory || 'none' };
    }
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
  current = avatar || DEFAULT;
  save = saver;
  emit();
}

/**
 * Change the look. Shown at once; if the save fails the old look comes back
 * and the failure is logged (nothing is kept only in this browser).
 */
export function setAvatar(patch) {
  const before = current;
  current = { ...current, ...patch };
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
  const collectibleId = avatar.character === 'buddy' ? 'none' : avatar.character;
  const ok = isAccessoryUnlocked(avatar.accessory, points, levels) && isAccessoryAllowed(collectibleId, avatar.accessory);
  return { character: avatar.character, accessory: ok ? avatar.accessory : 'none' };
}

export function useAvatar() {
  return useSyncExternalStore(subscribe, () => current, () => DEFAULT);
}
