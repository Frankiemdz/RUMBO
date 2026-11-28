/**
 * Service Worker de Rumbo.
 * - Precarga la "app shell" para que funcione sin conexión.
 * - Estrategia stale-while-revalidate: responde desde caché al instante y actualiza en segundo plano.
 * - Al cambiar CACHE_VERSION se instala la versión nueva y se activa sola (skipWaiting):
 *   la app se recarga automáticamente en cuanto es seguro hacerlo.
 */
const CACHE_VERSION = 'rumbo-v1.5.2';
const SHELL = [
  './',
  './css/base.css',
  './css/components.css',
  './css/themes.css',
  './fonts/inter-latin-ext-wght-normal.woff2',
  './fonts/inter-latin-wght-normal.woff2',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './icons/icon-192.png',
  './icons/logo.svg',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './index.html',
  './js/app.js',
  './js/config.js',
  './js/ui/feedback.js',
  './js/ui/theme.js',
  './js/ui/blockKinds.js',
  './js/core/date.js',
  './js/core/db.js',
  './js/core/router.js',
  './js/core/store.js',
  './js/core/utils.js',
  './js/core/validate.js',
  './js/domain/achievements.js',
  './js/domain/backup.js',
  './js/domain/categories.js',
  './js/domain/goals.js',
  './js/domain/ics.js',
  './js/domain/planner.js',
  './js/domain/shiftParser.js',
  './js/domain/shifts.js',
  './js/domain/stats.js',
  './js/domain/streaks.js',
  './js/domain/study.js',
  './js/domain/tasks.js',
  './js/ui/components/components.js',
  './js/ui/components/icons.js',
  './js/ui/components/logo.js',
  './js/ui/components/overlay.js',
  './js/ui/components/timeline.js',
  './js/ui/forms/goalForm.js',
  './js/ui/forms/shiftForm.js',
  './js/ui/forms/studyForm.js',
  './js/ui/forms/taskForm.js',
  './js/ui/views/agenda.js',
  './js/ui/views/goals.js',
  './js/ui/views/home.js',
  './js/ui/views/progress.js',
  './js/ui/views/settings.js',
  './js/ui/views/study.js',
  './js/ui/views/tasks.js',
  './js/ui/views/work.js',
  './manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  // cache: 'reload' evita copiar archivos antiguos de la caché HTTP del navegador
  event.waitUntil(caches.open(CACHE_VERSION)
    .then((c) => c.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_VERSION);
    const cached = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
    const network = fetch(req).then((res) => {
      if (res.ok && res.type === 'basic') cache.put(req, res.clone());
      return res;
    }).catch(() => null);
    if (cached) { event.waitUntil(network); return cached; }
    const res = await network;
    if (res) return res;
    if (req.mode === 'navigate') return cache.match('./index.html');
    return new Response('', { status: 504, statusText: 'Sin conexión' });
  })());
});
