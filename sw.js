/**
 * Service Worker de Rumbo.
 * - Precarga la "app shell" para que funcione sin conexión.
 * - Red primero para el código (versiones siempre coherentes) y caché primero para imágenes y fuentes.
 * - Al cambiar CACHE_VERSION se instala la versión nueva y se activa sola (skipWaiting):
 *   la app se recarga automáticamente en cuanto es seguro hacerlo.
 */
const CACHE_VERSION = 'rumbo-v1.7.1';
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
  './js/ui/views/sections.js',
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
  './js/domain/counters.js',
  './js/ui/focus.js',
  './js/ui/onboarding.js',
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
  // Se guarda archivo a archivo: si alguno falta en el servidor, el resto se guarda igual
  // y la actualización no se bloquea. cache: 'reload' evita copias antiguas de la caché HTTP.
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_VERSION);
    await Promise.all(SHELL.map((url) => cache.add(new Request(url, { cache: 'reload' }))
      .catch((err) => console.warn('[sw] no se pudo guardar', url, err))));
    await self.skipWaiting();
  })());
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

/**
 * Estrategia:
 * - Páginas, JavaScript, CSS y manifest: primero la red (así nunca se mezclan archivos de
 *   versiones distintas) y, sin conexión, la copia guardada.
 * - Imágenes y fuentes: primero la copia guardada (cambian poco y cargan al instante).
 */
const NETWORK_FIRST = /\.(?:html|js|css|webmanifest)$|\/$/;

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  const networkFirst = req.mode === 'navigate' || NETWORK_FIRST.test(url.pathname);
  event.respondWith(networkFirst ? fromNetwork(req) : fromCache(req));
});

async function fromNetwork(req) {
  const cache = await caches.open(CACHE_VERSION);
  try {
    const res = await fetch(req, { cache: 'no-cache' });
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    const cached = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
    if (cached) return cached;
    if (req.mode === 'navigate') return (await cache.match('./index.html')) || (await cache.match('./'));
    return new Response('', { status: 504, statusText: 'Sin conexión' });
  }
}

async function fromCache(req) {
  const cache = await caches.open(CACHE_VERSION);
  const cached = await cache.match(req);
  if (cached) return cached;
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    return new Response('', { status: 504, statusText: 'Sin conexión' });
  }
}
