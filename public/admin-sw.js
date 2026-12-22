// Dedicated Service Worker for the standalone Atelier Admin Console (/admin)
const ADMIN_CACHE = 'atelier-admin-shell-v3';

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('atelier-admin-shell-') && key !== ADMIN_CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Never intercept API calls, WebSockets, or cross-origin requests
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname === '/ws'
  ) {
    return;
  }

  // Network-first so installed Admin Console always stays up to date in real time
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (
          res.ok &&
          (url.pathname === '/admin' ||
            url.pathname.startsWith('/admin/') ||
            url.pathname.startsWith('/atelier-'))
        ) {
          const copy = res.clone();
          caches.open(ADMIN_CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
