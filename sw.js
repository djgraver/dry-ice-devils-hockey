// Offline support. Installing copies the whole game to the device; after that every start and reload comes from
// there, never from the network. V must match VERSION in js/data.js, and FILES must list every file the page uses:
// one wrong path stops the whole install. `node tools/offline-files.js` checks both.
'use strict';
const V = 9,
  PREFIX = 'dry-ice-devils-app-v', // other games on the same github.io address share this storage, so say whose it is
  CACHE = PREFIX + V,
  WAIT = 3000;
const FILES = [
  './',
  'index.html',
  'style.css',
  'manifest.webmanifest',
  'js/crest.js',
  'js/three.min.js',
  'js/data.js',
  'js/sim.js',
  'js/moves.js',
  'js/meta.js',
  'js/art.js',
  'js/gfx.js',
  'js/audio.js',
  'js/input.js',
  'js/match.js',
  'js/banter.js',
  'js/locker.js',
  'js/nav.js',
  'js/ui.js',
  'js/offline.js',
  'fonts/racing-sans-one.woff2',
  'fonts/racing-sans-one-ext.woff2',
  'fonts/saira-semi-condensed-500.woff2',
  'fonts/saira-semi-condensed-500-ext.woff2',
  'fonts/saira-semi-condensed-600.woff2',
  'fonts/saira-semi-condensed-600-ext.woff2',
  'fonts/saira-semi-condensed-700.woff2',
  'fonts/saira-semi-condensed-700-ext.woff2',
  'fonts/saira-semi-condensed-800.woff2',
  'fonts/saira-semi-condensed-800-ext.woff2',
  'icons/icon-96.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
];

// ?v= and no-store get past the browser's and the host's own caches, so two versions never mix.
async function keep(cache, f) {
  const r = await fetch(f + '?v=' + V, { cache: 'no-store' });
  if (!r.ok) throw new Error('Offline install failed: ' + f + ' answered ' + r.status);
  await cache.put(f, r);
}
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(FILES.map((f) => keep(c, f)))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

// A new version waits until the person taps to update.
self.addEventListener('message', (e) => {
  if (e.data === 'update') self.skipWaiting();
});

async function net(req) {
  const c = new AbortController(),
    t = setTimeout(() => c.abort(), WAIT);
  try {
    return await fetch(req, { signal: c.signal });
  } catch (x) {
    return new Response('Offline', { status: 503, headers: { 'content-type': 'text/plain' } });
  } finally {
    clearTimeout(t);
  }
}
async function answer(req) {
  const c = await caches.open(CACHE),
    hit = req.mode === 'navigate' ? await c.match('index.html') : await c.match(req, { ignoreSearch: true });
  return hit || net(req);
}
self.addEventListener('fetch', (e) => {
  if (e.request.method === 'GET' && e.request.url.startsWith(self.registration.scope)) e.respondWith(answer(e.request));
});
