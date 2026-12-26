/* 의성상회 거래 장부 PWA 서비스 워커 — 오프라인에서도 바로 열리게
   이 파일은 /my-folder/ledger/ 아래에서만 동작한다(scope: ./).
   같은 출처의 다른 앱(루트 시장말 계산기, ac-tax) 캐시는 건드리지 않는다. */
const CACHE_NAME = 'sales-ledger-cache-v2';
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(CORE.map(async (url) => {
      try {
        const res = await fetch(url, { cache: 'reload' });
        if (res && res.ok) await cache.put(url, res);
      } catch (e) { /* 한 파일이 실패해도 설치는 계속 */ }
    }));
    await self.skipWaiting();
  })());
});

/* 루트(시장말 계산기) 서비스워커는 범위 안의 모든 페이지 이동을 자기 index.html 캐시에
   덮어쓴다. 이 장부를 처음 열 때 루트 SW가 그 이동을 가로채면 루트 오프라인 캐시에
   장부 화면이 들어가므로, 장부 화면이 들어간 항목만 원래 루트 화면으로 되돌린다. */
async function repairRootCache() {
  const ROOT_CACHE = 'market-calc-pwa-v4';
  try {
    if (!(await caches.has(ROOT_CACHE))) return;
    const cache = await caches.open(ROOT_CACHE);
    const root = new URL('../', self.location);
    const keys = [new URL('index.html', root).href, root.href];
    for (const key of keys) {
      const hit = await cache.match(key);
      if (!hit) continue;
      const text = await hit.text();
      if (!text.includes('<title>의성상회 거래 장부</title>')) continue;
      try {
        const res = await fetch(key, { cache: 'reload' });
        if (res && res.ok) await cache.put(key, res);
        else await cache.delete(key);
      } catch (e) {
        await cache.delete(key);
      }
    }
  } catch (e) { /* 캐시 접근이 안 되면 그냥 넘어간다 */ }
}

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    /* 이 장부 앱의 옛 캐시만 정리한다 (루트·ac-tax 캐시 보존) */
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => k.startsWith('sales-ledger-cache-') && k !== CACHE_NAME)
        .map((k) => caches.delete(k))
    );
    await repairRootCache();
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  /* 이 앱의 범위(/ledger/) 밖 요청은 직접 다루지 않는다 */
  if (!url.pathname.startsWith(new URL('./', self.location).pathname)) return;

  /* 페이지 열기: 온라인이면 최신본을 받고, 오프라인이면 저장본을 보여 준다 */
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const res = await fetch(req);
        if (res && res.ok) cache.put('./index.html', res.clone());
        return res;
      } catch (e) {
        return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
      }
    })());
    return;
  }

  /* 아이콘·매니페스트 등: 저장본 먼저, 없으면 인터넷에서 받아 저장 */
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(req, { ignoreSearch: true });
    if (cached) return cached;
    try {
      const res = await fetch(req);
      if (res && res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    } catch (e) {
      return cached || Response.error();
    }
  })());
});
