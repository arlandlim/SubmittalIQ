/* SubmittalIQ offline cache. Bump VERSION on every release so devices update automatically. */
const VERSION = 'siq-v1.1.0';
const CORE = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/db.js', 'js/parse.js', 'js/search.js', 'js/ai.js', 'js/export.js', 'js/sample.js', 'js/review.js', 'js/app.js'];
const LIBS = ['lib/pdf.min.js', 'lib/pdf.worker.min.js', 'lib/mammoth.browser.min.js', 'lib/xlsx.full.min.js', 'lib/jszip.min.js', 'lib/jspdf.umd.min.js', 'lib/pptxgen.bundle.js'];

self.addEventListener('install', (e) => {
  const fresh = (list) => list.map((u) => new Request(u, { cache: 'reload' })); // bypass the browser's HTTP cache so updates are complete
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(fresh(CORE)).then(() => c.addAll(fresh(LIBS)).catch(() => {}))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', (e) => { if (e.data === 'skipWaiting') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // AI calls go straight to the network
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match('index.html'))));
});
