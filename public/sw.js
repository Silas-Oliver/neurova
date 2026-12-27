// Neurova service worker. Lets the site open without a connection.
//
// Each release is stored whole, in a cache of its own, when its worker installs: the pages,
// the scripts and styles they ask for by version, and the sign-in picture. scripts/build.mjs
// writes the release and the list in below. Offline, a visitor therefore gets one release or
// another, never the pages of one with the scripts of the next, and the last release goes
// when the new one is safely in.
//
// Online, pages always come from the network. A worker that preferred its own copy of the
// HTML would pin visitors to an old release forever, and that failure mode has already cost
// this project an afternoon. Files with a version or a content hash in their address can
// never change, so those are served from the cache without asking.

const RELEASE = '';
const FILES = [];
const CACHE = 'neurova-' + RELEASE;

async function keepRelease() {
  const cache = await caches.open(CACHE);
  await Promise.all(FILES.map(async (file) => {
    const res = await fetch(file, { cache: 'reload' });
    if (!res.ok) throw new Error(file + ' answered ' + res.status);
    // While a release is spreading through the host's network, an old page can still be
    // handed out next to this new worker. Every page names its release, so check, and give
    // up if it is the wrong one: the browser tries again on the next visit.
    if (/\/$|\.html$/.test(file) && !(await res.clone().text()).includes(RELEASE)) {
      throw new Error(file + ' is from another release');
    }
    await cache.put(file, res);
  }));
}

self.addEventListener('install', (event) => {
  // Take over straight away rather than waiting for every tab to close.
  self.skipWaiting();
  event.waitUntil(keepRelease());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Offline, or the network refused. The query on a page's address is the visitor's (a shared
// link, a sign-in code) and on a file is its version, so neither has to match here. A page
// that is not kept falls back to the app itself, but only a page does: answering a failed
// image, script or stylesheet with an HTML document is not a degraded response, it is the
// wrong type, and iOS once cached that answer hard as the home screen icon.
async function fallback(req, url) {
  const cache = await caches.open(CACHE);
  const loose = { ignoreSearch: true };
  const hit = await cache.match(req, loose);
  if (hit) return hit;
  if (req.mode !== 'navigate') return Response.error();
  return (await cache.match(url.pathname + '.html', loose))
    || (await cache.match('/', loose))
    || Response.error();
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  // Same-origin only. Firebase auth and Firestore, and the Google Fonts stylesheets, must
  // reach the network untouched -- caching an auth response would be both useless and a
  // way to serve one visitor's state to another.
  let url;
  try { url = new URL(req.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;

  // Icons and the manifest are handled by nobody here: no respondWith, so the browser
  // fetches them itself exactly as it would with no worker installed.
  //
  // This worker has already broken the home screen icon once, by answering same-origin
  // misses with index.html -- a PNG request handed an HTML document, which iOS caches
  // hard and never re-checks. That specific bug is fixed, and every icon now serves 200
  // as image/png, byte-identical to the repo. iOS still would not take it, through a
  // delete and re-add.
  //
  // Add to Home Screen is a one-shot fetch by the system at an unpredictable moment, and
  // whether it is even routed through a worker is not something this file can verify. It
  // has nothing to gain from being here -- these files are small, rarely change, and are
  // not needed for the site to open offline -- and a demonstrated history of being
  // damaged by it. So it steps out of the way.
  if (/^\/icons\//.test(url.pathname) ||
      /^\/(apple-touch-icon[^/]*\.png|favicon[^/]*\.png|icon\.svg|manifest\.json)$/.test(url.pathname)) {
    return;
  }

  const fixed = (url.searchParams.has('v') || url.pathname.startsWith('/assets/')) && req.mode !== 'navigate';
  event.respondWith((async () => {
    const kept = fixed && await caches.match(req);
    if (kept) return kept;
    try { return await fetch(req); } catch (e) { return fallback(req, url); }
  })());
});
