'use strict';
// Scope-specific caches allow multiple GitHub Pages projects on one origin.
const PREFIX = `tiny-sounds-${new URL(self.registration.scope).pathname}-`;
const VERSION = 'v34.3';
const CACHE = PREFIX + VERSION;
const ASSETS = ['./', './index.html', './styles.css', './design.css', './app.js', './clip-tools.js', './updates.js', './catalog.js', './bonus-sounds.js', './learning.js', './profiles.js', './board-sync.js', './family.js', './sync.js', './sync-config.js', './ios-return.js', './vendor/supabase.js', './vendor/LICENSE-supabase', './demo-sounds.js', './SOUND-CREDITS.md', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png'];
self.addEventListener('message', event => {
  if (event.data?.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());
});
self.addEventListener('install', event => {
  // Keep the previous worker in control until the app can safely switch.
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(ASSETS.map(path => new Request(new URL(path, self.registration.scope), {cache:'reload'})));
    for (const path of ['./','./index.html']) {
      const page = await cache.match(path);
      if (!(await page.text()).includes(`name="app-version" content="${VERSION}"`)) {
        await caches.delete(CACHE);
        throw new Error('The new release has not finished publishing.');
      }
    }
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  event.respondWith(caches.open(CACHE).then(async cache => {
    const cached = await cache.match(event.request, {ignoreSearch:true});
    if (cached) return cached;
    try { return await fetch(event.request); }
    catch(error) {
      if (event.request.mode === 'navigate') return cache.match('./index.html');
      throw error;
    }
  }));
});
