// REMONTADA storefront service worker: offline app shell + cache-first static assets.
const CACHE = 'remontada-store-v1';
const SHELL = ['/', '/manifest.webmanifest', '/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET') return;
  // Network-first for API/order traffic; cache-first for static assets.
  if (url.pathname.startsWith('/api/')) return;
  event.respondWith(
    caches.match(event.request).then((hit) => {
      const fetchPromise = fetch(event.request)
        .then((res) => {
          if (res.ok && (url.origin === self.location.origin || url.hostname.includes('githubusercontent'))) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(event.request, copy));
          }
          return res;
        })
        .catch(() => hit || caches.match('/'));
      return hit || fetchPromise;
    })
  );
});
