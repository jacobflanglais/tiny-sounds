// Cache the common page. The build query selects the checklist locally.
const start = self.registration.scope;
const cacheName = 'tiny-checklist-' + start;
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(cacheName);
  await cache.add(new Request(start, {cache:'reload'}));
  await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  url.search = '';
  if (event.request.mode !== 'navigate' || ![start, start+'index.html'].includes(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    try {
      const response = await fetch(event.request);
      if (response.ok) {
        await cache.put(start, response.clone());
        return response;
      }
      return await cache.match(start) || response;
    } catch {
      return await cache.match(start) || Response.error();
    }
  })());
});
