/* Keeps First Sight working offline. Everything is served from one saved copy, so files never mix versions.
   For every release, raise the number here and VERSION in app.js: that is what makes devices fetch the new copy. */
const CACHE = 'first-sight-8';
const FILES = ['./', 'style.css', 'glyphs.js', 'engine.js', 'listen.js', 'app.js', 'piano.mp3', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil((async () => {
  const old = (await caches.keys()).filter(n => n.startsWith('first-sight-') && n !== CACHE);
  await Promise.all(old.map(n => caches.delete(n)));
  await self.clients.claim();
  // Versions before 7 did not know how to swap themselves for a newer one, so do it for them.
  if (old.some(n => +n.slice(12) < 7)) for (const c of await self.clients.matchAll({ type: 'window' })) { const u = new URL(c.url); u.search = '?updated'; if (c.navigate) c.navigate(u.href).catch(() => {}); }
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(hit => hit || fetch(e.request)));
});
