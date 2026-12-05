// SYSPro Point of Sales — Network-First Service Worker
// __SYSPRO_SW_VERSION__ otomatis diisi timestamp unik oleh build-deploy.ps1 saat rilis
const CACHE_VERSION = '__SYSPRO_SW_VERSION__';
const CACHE_NAME = CACHE_VERSION.startsWith('__')
  ? 'syspro-pos-nf-20261205'
  : CACHE_VERSION;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE_NAME));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            // Hapus semua cache app versi lama, tetapi pertahankan cache media offline CFD
            if (key !== CACHE_NAME && !key.toLowerCase().includes('cfd')) {
              return caches.delete(key);
            }
            return Promise.resolve(false);
          }),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Lewati origin eksternal (termasuk Local Print Bridge 127.0.0.1:9100)
  if (url.origin !== self.location.origin) return;

  // Jangan pernah cache endpoint API, WebSocket, uploads, atau installer downloads
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/ws/') ||
    url.pathname.startsWith('/uploads/') ||
    url.pathname.startsWith('/downloads/') ||
    url.pathname === '/sw.js'
  ) {
    return;
  }

  // Navigasi HTML (index.html & SPA routes): Network-First dengan bypass HTTP cache
  if (req.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html') {
    event.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy)).catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const cached = (await caches.match(req)) || (await caches.match('/index.html'));
          return cached || Response.error();
        }),
    );
    return;
  }

  // Aset statis same-origin (JS/CSS/ikon/font): Network-First dengan fallback cache saat offline
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(async () => {
        const cached = await caches.match(req);
        return cached || Response.error();
      }),
  );
});