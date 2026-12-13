'use client';
import { useSyncExternalStore } from 'react';

/** Laptop layout (sidebar) from this width up; mobile layout (bottom tabs) below. */
export const WIDE_QUERY = '(min-width: 1024px)';
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

function useMedia(query, serverValue) {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(query);
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => serverValue,
  );
}

/** True for the laptop layout (1024 px wide and up). */
export const useWide = () => useMedia(WIDE_QUERY, true);
export const useReducedMotion = () => useMedia(REDUCED_MOTION_QUERY, false);

/** A short window (a laptop's browser window is often about 650 px high): smaller pictures, so nothing scrolls. */
export const SHORT_QUERY = '(max-height: 820px)';
export const useShort = () => useMedia(SHORT_QUERY, false);
