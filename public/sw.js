// Service worker of the installed app. It only shows offline.html when the server can't be reached.
// KPI data is never stored on the phone, and the app's own files always come from the server.
const CACHE = 'sti-k-offline-1'; // raise the number when one of these files changes
const FILES = ['/offline.html', '/css/offline.css'];
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))));
});
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const { pathname, origin } = new URL(e.request.url);
  if (origin !== location.origin) return;
  // Only the app page and the offline page's style: everything else, also the Cloudflare pages, goes straight to the network.
  if (e.request.mode === 'navigate' && pathname === '/') e.respondWith(fetch(e.request).catch(async () => (await caches.match('/offline.html')) || Response.error()));
  else if (pathname === '/css/offline.css') e.respondWith(fetch(e.request).catch(async () => (await caches.match(pathname)) || Response.error()));
});
