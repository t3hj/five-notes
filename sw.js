'use strict';

/* Five Notes offline support: cache the app shell, serve it stale-while-revalidate. */

const CACHE = 'five-notes-v100';
const SHELL = [
  '.',
  'index.html',
  'styles.css',
  'logic.js',
  'app.js',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

// The files the game cannot run without. Icons and the
// manifest are decoration beside them.
const CORE = ['index.html', 'styles.css', 'logic.js', 'app.js'];

// A host with an SPA fallback answers logic.js itself with
// index.html: 200, unredirected, text/html. Cached as the
// script, it passes the core check and the offline game
// cannot run. HTML is only the shell's own pages; any other
// shell file answered as HTML is that fallback page. An API
// fallback answers the same script as application/json, and
// a wrong image type is not the icon either: a shell file
// answered as something it is not is a fallback, whatever
// the type. No type at all is left alone — some plain hosts
// send none — and text/plain is how those hosts spell every
// text file they serve.
function shellTypeMismatch(path, response) {
  const type = ((response.headers
    && response.headers.get('content-type')) || '')
    .split(';')[0].trim().toLowerCase();
  if (!type) return false;
  const expected = path === '.' || path.endsWith('.html')
    ? ['text/html', 'application/xhtml+xml', 'text/plain']
    : path.endsWith('.css') ? ['text/css', 'text/plain']
    : path.endsWith('.js')
      ? ['text/javascript', 'application/javascript',
        'application/x-javascript', 'text/ecmascript',
        'application/ecmascript', 'text/plain']
    : path.endsWith('.webmanifest')
      ? ['application/manifest+json', 'application/json',
        'application/octet-stream', 'text/plain']
    : path.endsWith('.svg')
      ? ['image/svg+xml', 'application/xml', 'text/xml',
        'text/plain']
    : path.endsWith('.png')
      ? ['image/png', 'image/x-png', 'application/octet-stream']
    : null;
  return expected !== null && !expected.includes(type);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      // One file at a time: caching the shell atomically meant
      // a single missing icon rejected the whole install and
      // the game had no offline copy at all. A file that fails
      // here is fetched and cached on its first real request.
      // But an update whose core files failed must not install
      // either: activate would delete the previous, working
      // cache and leave the incomplete shell as the offline
      // game. The core lands whole or the old copy stands.
      .then(async (cache) => {
        // Fetched and judged, not cache.add: that follows
        // redirects, so a host answering a shell file with a
        // redirect to a login page installed that page as
        // the offline game and the core check below saw a
        // response and passed. Only a plain, unredirected
        // answer is cached, as in revalidation.
        await Promise.allSettled(SHELL.map(async (path) => {
          const response = await fetch(path);
          if (response.ok && !response.redirected
            && !shellTypeMismatch(path, response)) {
            await cache.put(path, response);
          }
        }));
        const landed = await Promise.all(CORE.map((path) => cache.match(path)));
        if (landed.some((response) => !response)) {
          throw new Error('core shell incomplete');
        }
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // Cache storage is shared by every app on this origin (on
      // GitHub Pages that is every project site): deleting every
      // other cache wiped a sibling app's offline copy, and the
      // bare "five-notes-" prefix is one another app can share.
      // Only the versioned names this worker writes are its own.
      .then((keys) => Promise.all(keys
        .filter((k) => /^five-notes-v\d+$/.test(k) && k !== CACHE)
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  // Only this game's own path is ours to answer for: on the
  // shared GitHub Pages origin a worker scoped wider than its
  // folder (or moved to the root) would intercept a sibling
  // app's pages, and its offline fallback would serve the
  // Five Notes shell where that app should have been. Scope alone
  // does not settle it at the root, where every sibling sits
  // inside the scope: only the shell files themselves are
  // Five Notes's to answer for, and everything else is left to
  // the browser (and its own worker) untouched.
  const scopePath = new URL(self.registration.scope).pathname;
  if (!new URL(request.url).pathname.startsWith(scopePath)) return;
  const path = new URL(request.url).pathname.slice(scopePath.length);
  if (!SHELL.includes(path === '' ? '.' : path)) return;
  event.respondWith(
    caches.match(request, { ignoreSearch: true, cacheName: CACHE }).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          // Only the shell reaches here, and only a good copy of
          // it is cached: any same-origin GET used to be stored
          // under its query-stripped path, so a variant or
          // unrelated page could overwrite a shell file and the
          // cache grew without bound. The query variant itself
          // is the same overwrite: its answer was stored under
          // the plain path, as was a redirect's landing page.
          // Only a plain, unredirected shell answer is cached;
          // the variant still serves the visit that asked.
          if (response.ok && !response.redirected && !new URL(request.url).search
            && !shellTypeMismatch(path === '' ? '.' : path, response)) {
            const copy = response.clone();
            // Cache under the plain path: a shared link's tracking
            // query used to mint a fresh cache entry per visit.
            const key = new URL(request.url);
            key.search = '';
            key.hash = '';
            // A full cache must not fail a fetch that succeeded.
            return caches.open(CACHE)
              .then((cache) => cache.put(key.toString(), copy))
              .then(() => response, () => response);
          }
          return response;
        })
        .catch(async () => {
          if (cached) return cached;
          // Offline at the game's own address with no cached copy
          // of that spelling of it: serve the shell, not a
          // browser error.
          if (request.mode === 'navigate') {
            const shell = await caches.match('index.html', { ignoreSearch: true, cacheName: CACHE });
            if (shell) return shell;
          }
          throw new Error('offline and not cached');
        });
      // The revalidation must outlive the fetch event: without
      // waitUntil the browser could stop the worker as soon as the
      // cached response was served, and the fresh shell copy the
      // stale-while-revalidate promise depends on never landed.
      event.waitUntil(network.catch(() => {}));
      return cached || network;
    }),
  );
});
