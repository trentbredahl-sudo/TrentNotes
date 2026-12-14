// Offline support for the installed app. Hand-written, no packages.
// The page is network first, so a new deploy shows up as soon as there is signal.
// Hashed files in assets/ never change, so they are cache first.
// Requests to other sites (GitHub sync) are never touched.

const CACHE = 'trent-notes-v2';
const PAGE = new URL('./', self.location).href;
const SHELL = ['./', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];

/** Caches the page plus every asset it names, then drops assets no longer named. */
async function cachePage(cache, response) {
  const html = await response.clone().text();
  await cache.put(PAGE, response);
  const named = new Set();
  for (const m of html.matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+)"/g)) {
    named.add(new URL(m[1], PAGE).href);
  }
  await Promise.all([...named].map((url) => cache.match(url).then((hit) => hit || cache.add(url))));
  for (const req of await cache.keys()) {
    if (req.url.includes('/assets/') && !named.has(req.url)) await cache.delete(req);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(SHELL.slice(1));
      const res = await fetch(PAGE, { cache: 'no-store' });
      if (res.ok) await cachePage(cache, res);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        try {
          const res = await fetch(req, { cache: 'no-store' });
          if (res.ok) event.waitUntil(cachePage(cache, res.clone()));
          return res;
        } catch {
          return (await cache.match(PAGE)) || Response.error();
        }
      })(),
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      // ignoreVary: the page asks for its module with an Origin header, the install step did not.
      const hit = await cache.match(req, { ignoreVary: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok && req.url.includes('/assets/')) cache.put(req, res.clone());
      return res;
    })(),
  );
});
