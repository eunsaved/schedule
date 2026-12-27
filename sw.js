// 일정 PWA service worker — schedule-pwa-v21
// build: 2026-12-27 (v2.0.11 · 캐시 분리 해소: HTML·CSS·JS 모두 network-first / 전체 화면 메모·토글·컨텍스트 메뉴·포커스 정리)
// · HTML navigation: network-first (cache: 'no-store'), falls back to the cached shell offline
// · CSS / JS / manifest: network-first (cache: 'no-store') — HTML과 버전이 어긋난 채 섞여 로드되는 사고를 원천 차단
// · Fonts / icons: cache-first (instant, offline-safe)
const CACHE = 'schedule-pwa-v21';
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
  return url.pathname.endsWith('/') || url.pathname.endsWith('/index.html') ||
    (request.mode === 'navigate' && !/\.[a-z0-9]+$/i.test(url.pathname));
}

// 버전 쿼리(?v=21)를 떼어낸 정규화 캐시 키 — 오프라인 폴백이 항상 최신 저장본을 찾도록
function cacheKeyFor(url) {
  return new URL(url.pathname, self.location.origin).href;
}

function isCodeAsset(url) {
  const p = url.pathname;
  return /\/styles\.css$/.test(p) || /\/app\.js$/.test(p) || /\/manifest\.json$/.test(p) || /\/sw\.js$/.test(p);
}

// 네트워크 응답을 돌려주고, 성공하면 정규화 키로 캐시에 덮어쓴다(오프라인 폴백용).
// 캐시 쓰기는 waitUntil로 묶여 응답이 끝난 뒤에도 워커가 살아 있을 때까지 저장된다.
function networkFirstWithCache(event, key, requestUrl, dbg) {
  const net = fetch(requestUrl, { cache: 'no-store', credentials: 'same-origin' })
    .then((res) => {
      if (dbg) dbg(`net status=${res && res.status} ok=${res && res.ok} type=${res && res.type} redirected=${res && res.redirected} url=${res && res.url}`);
      if (res && res.ok) {
        const clone = res.clone();
        return caches.open(CACHE)
          .then((c) => c.put(key, clone))
          .then(() => { if (dbg) dbg('put ok ' + key); })
          .catch((err) => {
            console.warn('[sw] cache put failed', key, err);
            if (dbg) dbg(`put FAIL ${key} :: ${err && (err.stack || err)} :: clone=${clone.type}/${clone.status}`);
            return caches.open('sw-debug-v21')
              .then((d) => d.put('/schedule/__swdebug__', new Response(`${key}\n${err && (err.stack || err)}\nput=${clone.type}/${clone.status}`)))
              .catch(() => {});
          })
          .then(() => res);
      }
      return res;
    });
  try { event.waitUntil(net.then(() => {}, () => {})); } catch (_) {}
  return net.catch(() => caches.match(key, { ignoreSearch: true })
    .then((hit) => hit || Response.error()));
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
            caches.open(CACHE).then((c) => c.put('./index.html', clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match('./index.html', { ignoreSearch: true })
          .then((hit) => hit || caches.match('./', { ignoreSearch: true })))
    );
    return;
  }

  // v2.0.11: CSS / JS / manifest → network-first (오프라인일 때만 캐시 폴백).
  // 예전처럼 cache-first로 두면 새 index.html + 옛 styles.css/app.js가 섞여 UI가 깨진다.
  if (isCodeAsset(url)) {
    const dbg = (m) => { caches.open('sw-debug-v21').then((d) => d.put('/schedule/__dbg__' + url.pathname.split('/').pop(), new Response(String(m)))).catch(() => {}); };
    dbg(`enter ${url.href} dest=${e.request.destination} mode=${e.request.mode}`);
    e.respondWith(networkFirstWithCache(e, cacheKeyFor(url), e.request.url, dbg));
    return;
  }

  // Fonts / icons → cache-first
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(e.request).then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, clone)).catch(() => {});
        }
        return res;
      }).catch(() => Response.error());
    })
  );
});
