// 일정 PWA service worker — schedule-pwa-v48
// build: 2026-12-31 (v2.2.0 · CSS/JS 대청소·분리 · 공휴일 · 우선순위 정렬 · 되돌리기 토스트 · Cloudflare 이중 백업 · 테마 아이콘 색상 누수 수정)
// · HTML navigation: network-first (cache: 'no-store'), falls back to the cached shell offline
// · CSS / JS / manifest: network-first (cache: 'no-store') — HTML과 버전이 어긋난 채 섞여 로드되는 사고를 원천 차단
// · Fonts: cache-first — SUIT(기본)는 install precache, 손글씨 7종은 runtime cache(처음 쓸 때 한 번만 다운로드)
// · Icons: cache-first (instant, offline-safe)
const CACHE = 'schedule-pwa-v48';
const STATIC_ASSETS = [
  './manifest.json',
  './icon-v5-192.png',
  './icon-v5-512.png',
  './fonts/SUIT-Variable.woff2',
  './css/base.css',
  './css/layout.css',
  './css/views.css',
  './css/editor.css',
  './css/themes.css',
  './css/features.css',
  './js/icons.js',
  './js/holidays.js',
  './js/cloud-backup.js',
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

// 활성화: 현재 캐시를 제외한 모든 구형 캐시(schedule-pwa-v40 이하·기타)를 지운 뒤 페이지를 제어한다.
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isNavigation(request, url) {
  // 에셋 파일 확장자(.css/.js/.png…)로 끝나는 요청은 내비게이션이 아니라 일반 요청으로 다룬다
  return url.pathname.endsWith('/') || url.pathname.endsWith('/index.html') ||
    (request.mode === 'navigate' && !/\.[a-z0-9]+$/i.test(url.pathname));
}

// 버전 쿼리(?v=48)를 떼어낸 정규화 캐시 키 — 오프라인 폴백이 항상 최신 저장본을 찾도록
function cacheKeyFor(url) {
  return new URL(url.pathname, self.location.origin).href;
}

function isCodeAsset(url) {
  const p = url.pathname;
  return /\.css$/.test(p) || /\.js$/.test(p) || /\/manifest\.json$/.test(p);
}

// 네트워크 응답을 돌려주고, 성공하면 정규화 키로 캐시에 덮어쓴다(오프라인 폴백용).
// 캐시 쓰기는 waitUntil로 묶어 응답이 끝난 뒤에도 저장이 끝날 때까지 워커가 살아 있게 한다.
function networkFirstWithCache(event, key, requestUrl) {
  const net = fetch(requestUrl, { cache: 'no-store', credentials: 'same-origin' })
    .then((res) => {
      if (res && res.ok) {
        const clone = res.clone();
        return caches.open(CACHE)
          .then((c) => c.put(key, clone))
          .catch(() => {})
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
    e.respondWith(networkFirstWithCache(e, cacheKeyFor(url), e.request.url));
    return;
  }

  // v2.1.17: /fonts/ → runtime cache-first.
  // 손글씨 폰트 7종(합계 약 10MB)은 install precache(STATIC_ASSETS)에 넣지 않는다 — 첫 로딩이 느려지므로
  // 설정 폰트 목록을 열어 실제로 요청될 때 한 번만 받아 캐시에 넣고, 이후엔 오프라인/재실행에서도 즉시 쓴다.
  if (/\/fonts\//.test(url.pathname)) {
    e.respondWith(
      caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        return fetch(e.request).then((res) => {
          if (res && res.ok) c.put(e.request, res.clone()).catch(() => {});
          return res;
        }).catch(() => Response.error());
      }))
    );
    return;
  }

  // Icons → cache-first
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
