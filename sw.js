const CACHE_NAME = 'hero-vision-v18-smc-confirmation-voice-20261218';
const ASSETS = ['./', './index.html', './manifest.json', './icon-512.png', './apple-touch-icon.png', './vision-chip.mjs', './screenshot-research.mjs', './gold-scan.mjs', './gold-contract.mjs', './gold-checks.mjs', './multi-chart-review.mjs'];

self.addEventListener('install', (e) => {
  // cache:'reload' bypasses the browser/GitHub Pages HTTP cache so a stale index.html is never re-stored
  e.waitUntil(caches.open(CACHE_NAME).then((cache) => Promise.all(ASSETS.map((u) => cache.add(new Request(u, { cache: 'reload' }))))));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("hero-vision-") && k !== CACHE_NAME).map((k) => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const isPage = e.request.mode === 'navigate' || (url.origin === self.location.origin && /(^|\/)(index\.html)?$/.test(url.pathname));

  if (isPage) {
    // Network-first for the app shell so new commits show up immediately; cache only as offline fallback
    e.respondWith(
      fetch(e.request.url, { cache: 'no-cache' })
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy)); }
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }
  e.respondWith(caches.match(e.request).then((cached) => cached || fetch(e.request)));
});
