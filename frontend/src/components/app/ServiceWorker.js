'use client';
/**
 * Registers public/sw.js for the whole app: the "You're offline" page and web-push alerts.
 * It caches nothing else (never API responses). No text.
 */
import { useEffect } from 'react';

export default function ServiceWorker() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .catch((err) => console.warn('Service worker not registered:', err?.message || err));
  }, []);
  return null;
}
