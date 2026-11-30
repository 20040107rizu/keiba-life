const cacheName = 'keiba-life-v11-icon';
const core = ['/', '/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/apple-touch-icon.png', '/favicon-48.png', '/hero.webp', '/horse-0.webp', '/horse-1.webp', '/horse-2.webp', '/racehorse.webp', '/grandstand.webp', '/gacha-stable.webp', '/race-woodland.webp', '/trainer.webp'];
self.addEventListener('install', event => {
 event.waitUntil((async () => {
  const cache = await caches.open(cacheName);
  const home = await fetch('/', { cache: 'no-store' });
  if (!home.ok) throw new Error('Home unavailable');
  const html = await home.clone().text();
  await cache.put('/', home);
  const assets = [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+\.(?:js|css))"/g)].map(match => match[1]);
  await cache.addAll([...new Set([...core.slice(1), ...assets])].map(path => new Request(path, { cache: 'reload' })));
  await self.skipWaiting();
 })());
});
self.addEventListener('activate', event => {
 event.waitUntil((async () => {
  const keys = await caches.keys();
  await Promise.all(keys.filter(key => key.startsWith('keiba-life-') && key !== cacheName).map(key => caches.delete(key)));
  await self.clients.claim();
 })());
});
// アプリが新しい版を見つけたら、待たずに切り替える
self.addEventListener('message', event => { if (event.data === 'skip-waiting') self.skipWaiting(); });
self.addEventListener('fetch', event => {
 const url = new URL(event.request.url);
 if (url.pathname.startsWith('/video/') || url.pathname === '/version.json' || url.origin !== location.origin || event.request.method !== 'GET') return;
 if (event.request.mode === 'navigate') {
  event.respondWith(fetch(event.request, { cache: 'no-store' }).catch(() => caches.match('/')));
 } else if (url.pathname.startsWith('/horses/')) {
  event.respondWith((async () => {
   const cache = await caches.open(cacheName);
   const hit = await cache.match(event.request);
   if (hit) return hit;
   const response = await fetch(event.request);
   if (response.ok) await cache.put(event.request, response.clone()).catch(() => {});
   return response;
  })());
 } else if (url.pathname.startsWith('/_next/static/') || core.includes(url.pathname)) {
  event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request)));
 }
});
