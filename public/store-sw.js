// REMONTADA storefront service worker.
// v3: the page (HTML) is always fetched from the network when possible, so a new
// deploy shows up; images and other assets come from the cache instantly and are
// refreshed in the background. The cache is only a fallback when offline.
const CACHE = 'remontada-store-v3';
const SHELL = ['/', '/manifest.webmanifest', '/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network with a hard timeout, so a slow connection never blocks the page.
const networkWithTimeout = (request, ms) =>
  Promise.race([
    fetch(request, { cache: 'no-cache' }),
    new Promise((_, reject) => setTimeout(() => reject(new Error('sw-timeout')), ms)),
  ]);

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // fonts/CDNs go straight to the network
  if (url.pathname.startsWith('/api/')) return;
  if (url.pathname.startsWith('/pos-')) return; // POS has its own service worker

  // The app itself: network first (with timeout), cache only as a fallback.
  if (request.mode === 'navigate') {
    event.respondWith(
      networkWithTimeout(request, 4000)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((c) => c.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match(request).then((hit) => hit || caches.match('/')))
    );
    return;
  }

  // Everything else: serve from cache immediately, refresh in the background.
  event.respondWith(
    caches.match(request).then((hit) => {
      const refresh = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((c) => c.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => hit);
      return hit || refresh;
    })
  );
});
