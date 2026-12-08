// Offline shell: network-first for the app files so updates land quickly, cache as fallback.
// Data always comes live from the API (never cached), so every device sees the same thing.
const CACHE = 'life-planner-v2';
const SHELL = [
  './', 'index.html', 'css/app.css', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png',
  'js/app.js', 'js/store.js', 'js/utils.js', 'js/model.js', 'js/ui.js', 'js/icons.js', 'js/insights.js',
  'js/report.js', 'js/theme.js', 'js/datatable.js',
  'js/views/common.js', 'js/views/home.js', 'js/views/budget.js', 'js/views/prices.js', 'js/views/meals.js', 'js/views/goals.js', 'js/views/more.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/') || url.pathname.includes('/uploads/')) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html')))
  );
});
