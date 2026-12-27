// 일정 PWA service worker — schedule-pwa-v18
// build: 2026-12-27 (캐시 이름은 schedule-pwa-v18 유지 · 정적 자산 cache-first / HTML network-first)
// · Fonts / icons / CSS / JS / manifest: cache-first (instant, offline-safe)
// · HTML navigation: network-first (cache: 'no-store'), falls back to the cached shell offline
const CACHE = 'schedule-pwa-v18';
const STATIC_ASSETS = [
  './manifest.json',
  './icon-v2-192.png',
  './icon-v2-512.png',
  './fonts/SUIT-Variable.woff2',
  './styles.css',
  './app.js'
];
const SHELL_ASSETS = ['./', './index.html', ...STATIC_ASSETS];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL_ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
});

function isNavigation(request, url) {
  return request.mode === 'navigate' ||
    url.pathname.endsWith('/') ||
    url.pathname.endsWith('/index.html');
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin) return; // Google APIs etc. → browser default

  // HTML navigation → network-first
  if (isNavigation(e.request, url)) {
    e.respondWith(
      fetch(e.request, { cache: 'no-store' })
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE).then((c) => c.put('./index.html', clone));
          }
          return res;
        })
        .catch(() => caches.match('./index.html', { ignoreSearch: true })
          .then((hit) => hit || caches.match('./', { ignoreSearch: true })))
    );
    return;
  }

  // Static assets (SUIT font, icons, styles.css, app.js, manifest) → cache-first
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(e.request).then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, clone));
        }
        return res;
      });
    })
  );
});
