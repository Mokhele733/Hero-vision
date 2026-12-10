const CACHE = 'hero-vision-v12';
const ASSETS = ['./', './index.html', './manifest.json', './icon-512.png', './apple-touch-icon.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS))); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((n) => n !== CACHE).map((n) => caches.delete(n))))); self.clients.claim(); });
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const save = (res) => { if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return res; };
  // Pages: network first, so each GitHub deploy shows up. Everything else: cache first.
  e.respondWith(e.request.mode === 'navigate'
    ? fetch(e.request).then(save).catch(() => caches.match(e.request).then((r) => r || caches.match('./index.html')))
    : caches.match(e.request).then((r) => r || fetch(e.request).then(save)));
});
