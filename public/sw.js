// Neurova service worker.
//
// Two strategies, split on one question: can this URL's bytes ever change?
//
// The HTML cannot be versioned -- it is what the browser asks for by name -- so it is
// network-first. Always try the network, cache what comes back, fall back to the cache
// only when the network cannot be reached. A worker that preferred its own copy of the
// HTML would pin visitors to an old release forever, and that failure mode has already
// cost this project an afternoon.
//
// Assets carrying ?v= are the opposite case. The version string changes on every
// release, so a given URL names one exact set of bytes for all time and can be served
// from disk without asking anyone. This is what the ?v= convention is FOR, and leaving
// those on the network meant shared.js and shared.css -- the two largest things the
// site loads -- were re-fetched on every visit for no reason.
//
// The staleness this worker was built to avoid cannot happen here, because the lookup
// is an exact-URL match. A new release asks for a URL the cache has never seen, misses,
// and goes to the network. Only the offline path below uses ignoreSearch, where pairing
// last release's CSS with this release's HTML beats not opening at all.

const CACHE = 'neurova-runtime-v2';

self.addEventListener('install', () => {
  // Take over straight away rather than waiting for every tab to close.
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function store(req, res) {
  if (res && res.ok) {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
  }
  return res;
}

// Offline, or the network refused. Exact match first, then the same URL under a
// different ?v=, then the app shell -- but the shell is for navigations ONLY. It used to
// be returned for any same-origin GET that missed, which meant a failed image, script or
// stylesheet fetch was answered with an HTML document. That is not a degraded response,
// it is the wrong type: a PNG request handed index.html does not render, and the one
// that bit was apple-touch-icon.png, where a single bad fetch is enough because iOS
// caches a web clip's icon hard and does not go back for it.
function fallback(req) {
  return caches.match(req).then((hit) => {
    if (hit) return hit;
    return caches.match(req, { ignoreSearch: true }).then((loose) => {
      if (loose) return loose;
      if (req.mode === 'navigate') {
        return caches.match('./index.html', { ignoreSearch: true });
      }
      return Response.error();
    });
  });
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

  // Files in /assets/ are built with a hash of their contents in the name, which makes the
  // same promise as ?v=.
  if ((url.searchParams.has('v') || url.pathname.startsWith('/assets/')) && req.mode !== 'navigate') {
    event.respondWith(
      caches.match(req).then((hit) =>
        hit || fetch(req).then((res) => store(req, res)).catch(() => fallback(req))
      )
    );
    return;
  }

  event.respondWith(
    fetch(req).then((res) => store(req, res)).catch(() => fallback(req))
  );
});
