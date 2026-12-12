// Vault & Key service worker — network-first, never caches API or auth calls.
const CACHE_NAME = 'vault-and-key-v1';
const PRECACHE = [
  './', './index.html', './style.css', './manifest.webmanifest',
  './js/vault-engine.js', './js/app.js',
  './icons/carbyne-192.png', './icons/carbyne-512.png', './icons/carbyne-64.png', './icons/graphene-64.png',
  './icons/maskable-192.png', './icons/maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // third-party / API / auth hosts are never intercepted
  if (/\/(api|auth|oauth|login)(\/|$)/i.test(url.pathname) || url.search.includes('token=')) return;
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html'))),
  );
});
