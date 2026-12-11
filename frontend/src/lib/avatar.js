'use client';
/**
 * The buddy's look: which character and which accessory. Stored in this
 * browser only (CLAUDE.md known issue 14c; Phase 5 moves it to the backend).
 * Choices from the old dashboard ("focus-buddy-proto-v2") are carried over.
 */
import { useMemo, useSyncExternalStore } from 'react';
import { isAccessoryAllowed, isAccessoryUnlocked } from './collectibles';

const KEY = 'focus-buddy-avatar';
const OLD_KEY = 'focus-buddy-proto-v2';
const EVENT = 'focus-buddy-avatar-change';
const DEFAULT = { character: 'buddy', accessory: 'none' };

function raw() {
  try {
    const now = localStorage.getItem(KEY);
    if (now) return now;
    const old = JSON.parse(localStorage.getItem(OLD_KEY) || 'null');
    if (old) {
      const character = old.collectible && old.collectible !== 'none' ? old.collectible : 'buddy';
      return JSON.stringify({ character, accessory: old.accessory || 'none' });
    }
  } catch { /* private mode or bad data */ }
  return null;
}

export function parseAvatar(text) {
  try {
    const v = JSON.parse(text || 'null');
    return { character: v?.character || 'buddy', accessory: v?.accessory || 'none' };
  } catch {
    return { ...DEFAULT };
  }
}

export function setAvatar(patch) {
  const next = { ...parseAvatar(raw()), ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(onChange) {
  const storage = (e) => { if (e.key === KEY) onChange(); };
  window.addEventListener(EVENT, onChange);
  window.addEventListener('storage', storage);
  return () => { window.removeEventListener(EVENT, onChange); window.removeEventListener('storage', storage); };
}

/** What the buddy wears at `points`: an accessory shows only once it is unlocked. */
export function wornLook(avatar, points) {
  const collectibleId = avatar.character === 'buddy' ? 'none' : avatar.character;
  const ok = isAccessoryUnlocked(avatar.accessory, points) && isAccessoryAllowed(collectibleId, avatar.accessory);
  return { character: avatar.character, accessory: ok ? avatar.accessory : 'none' };
}

export function useAvatar() {
  const text = useSyncExternalStore(subscribe, raw, () => null);
  return useMemo(() => parseAvatar(text), [text]);
}
