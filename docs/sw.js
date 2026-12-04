// The service worker that lets the steward page open with no signal
// (offline first, spec "Offline working and fallback").
//
// It keeps a copy of the steward page and everything it loads. The page's
// own files are fetched from the network first, so a phone with signal
// always gets the latest version, but if the network has not answered in
// a few seconds the copy is used, so weak signal does not leave a steward
// staring at a blank screen. The Firebase SDK and the scanner polyfill come
// from CDNs at pinned versions that never change, so the copy is used
// straight away.
//
// Firestore's own traffic is not touched: offline scans are kept and sent
// by Firestore itself (js/firebase.js).
//
// tests/unit/service-worker.test.js checks that every file the steward
// page imports is in these lists.

const SHELL_CACHE = 'swf-shell';
const CDN_CACHE = 'swf-cdn-v1';
const NETWORK_WAIT_MS = 3000;

const SHELL_FILES = [
  'steward.html',
  'css/base.css',
  'js/steward.js',
  'js/firebase.js',
  'js/auth.js',
  'js/env.js',
  'js/scanner.js',
  'js/core/band-id.js',
  'js/core/booking.js',
  'js/core/entries.js',
  'js/core/search.js',
  'js/core/stage.js',
  'js/core/sync.js',
  'js/core/queue.js',
];

const CDN_FILES = [
  'https://www.gstatic.com/firebasejs/13.3.0/firebase-app.js',
  'https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js',
  'https://www.gstatic.com/firebasejs/13.3.0/firebase-auth.js',
  'https://cdn.jsdelivr.net/npm/barcode-detector@3.2.3/dist/es/ponyfill.js',
  'https://cdn.jsdelivr.net/npm/barcode-detector@3.2.3/dist/es/zxing-exported.js',
  'https://fastly.jsdelivr.net/npm/zxing-wasm@3.1.6/dist/reader/zxing_reader.wasm',
];

// Pinned CDN paths whose files never change once published.
const CDN_PREFIXES = [
  'https://www.gstatic.com/firebasejs/13.3.0/',
  'https://cdn.jsdelivr.net/npm/barcode-detector@3.2.3/',
  'https://fastly.jsdelivr.net/npm/zxing-wasm@3.1.6/',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const shell = await caches.open(SHELL_CACHE);
    // cache: 'reload' skips the browser's HTTP cache, which GitHub Pages
    // lets hold files for ten minutes.
    await shell.addAll(SHELL_FILES.map((f) => new Request(f, { cache: 'reload' })));
    // A CDN hiccup should not stop the page's own files being kept; any
    // file missed here is kept the first time the page loads it.
    const cdn = await caches.open(CDN_CACHE);
    await Promise.all(CDN_FILES.map((url) => cdn.add(url).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL_CACHE, CDN_CACHE]);
    for (const name of await caches.keys()) if (!keep.has(name)) await caches.delete(name);
    await self.clients.claim();
  })());
});

async function networkFirst(request) {
  const cache = await caches.open(SHELL_CACHE);
  const network = fetch(request, { cache: 'no-cache' }).then((response) => {
    if (response.ok) cache.put(request, response.clone());
    return response;
  });
  network.catch(() => {}); // A late network failure after the copy was used is expected.
  const cached = () => cache.match(request, { ignoreSearch: true });

  // Whichever comes first: the network, or the copy after a short wait.
  const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_WAIT_MS));
  try {
    const first = await Promise.race([network, timeout.then(cached)]);
    if (first) return first;
    return await network;
  } catch {
    const copy = await cached();
    if (copy) return copy;
    throw new Error('Offline, and this file has not been kept.');
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CDN_CACHE);
  const copy = await cache.match(request);
  if (copy) return copy;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin) {
    event.respondWith(networkFirst(request));
  } else if (CDN_PREFIXES.some((p) => request.url.startsWith(p))) {
    event.respondWith(cacheFirst(request));
  }
  // Anything else, including all Firestore and Auth traffic, is left alone.
});
