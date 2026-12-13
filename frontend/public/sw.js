/*
 * Focus Buddy service worker (Phase 6).
 * - Pages: always from the network; only when that fails (offline) the cached "You're offline"
 *   page (/offline.html, English and Hindi). Nothing else is cached: never API responses, never
 *   pages, never the child's data.
 */
const CACHE = 'focus-buddy-offline-v2';
const OFFLINE = ['/offline.html', '/icons/icon-192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(OFFLINE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin && OFFLINE.includes(url.pathname)) {
    // The offline page and its picture: from the network, or the cached copy when offline.
    event.respondWith(fetch(req).catch(() => caches.match(url.pathname, { cacheName: CACHE })));
    return;
  }
  if (req.mode !== 'navigate') return; // the browser handles everything else (API calls, scripts, pictures)
  event.respondWith(fetch(req).catch(() => caches.match('/offline.html', { cacheName: CACHE })));
});
