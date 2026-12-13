/*
 * Focus Buddy service worker (Phase 6).
 * - Pages: always from the network; only when that fails (offline) the cached "You're offline"
 *   page (/offline.html, English and Hindi). Nothing else is cached: never API responses, never
 *   pages, never the child's data.
 * - Web push: urgent-note alerts for the caregiver. The text comes from the backend and never
 *   contains the child's words or name.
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

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = {}; }
  const title = data.title || 'Focus Buddy';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: data.tag || 'focus-buddy-urgent',
    renotify: true,
    lang: data.lang || 'en',
    data: { url: data.url || '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
    const open = wins.find((w) => new URL(w.url).origin === self.location.origin);
    if (open) return open.focus().then((w) => (w && 'navigate' in w ? w.navigate(url) : w));
    return self.clients.openWindow(url);
  }));
});
