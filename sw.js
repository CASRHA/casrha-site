/* =====================================================================
   CASRHA FOUNDATION — Service Worker
   Offline caching, asset precaching, and instant loading
   ===================================================================== */

const CACHE_NAME = 'casrha-cache-v1';
const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/about.html',
  '/sac.html',
  '/psetac.html',
  '/training/',
  '/training/index.html',
  '/certificate-request/',
  '/certificate-request/index.html',
  '/certificate-request/style.css',
  '/certificate-request/script.js',
  '/certificate-request/CERTIFICATE.jpg',
  '/dr-john-balogun/',
  '/dr-john-balogun/index.html',
  '/css/styles.css',
  '/js/main.js',
  '/manifest.webmanifest',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/assets/logo/casrha-round.webp',
  '/assets/logo/casrha-round.jpg',
  '/assets/logo/casrha-full-logo.png'
];

// Install: cache essential assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_URLS);
    }).then(() => self.skipWaiting())
  );
});

// Activate: clear old caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch: Stale-while-revalidate for assets, Network-first for navigation
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests and external third-party POSTs (like Google Forms)
  if (request.method !== 'GET') return;
  if (!url.protocol.startsWith('http')) return;

  // HTML navigation requests: Network first, fall back to cache
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return networkResponse;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          const fallback = await caches.match('/index.html');
          return fallback || new Response('Offline - CASRHA Foundation', {
            headers: { 'Content-Type': 'text/html' }
          });
        })
    );
    return;
  }

  // Static assets (CSS, JS, images, fonts): Stale-While-Revalidate
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      const fetchPromise = fetch(request).then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && (url.origin === self.location.origin || url.hostname.includes('fonts.g'))) {
          const copy = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return networkResponse;
      }).catch(() => cachedResponse);

      return cachedResponse || fetchPromise;
    })
  );
});
