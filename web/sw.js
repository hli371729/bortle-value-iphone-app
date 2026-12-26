// Keeps the app itself on the phone. Opens from the saved copy straight away,
// then fetches any update for next time. Atlas tiles are saved by app.js.
const SHELL = 'shell-v2';
const FILES = ['./', 'app.js', 'core.js', 'astro.js', 'calendar.js', 'vendor/astronomy.js', 'style.css', 'manifest.webmanifest',
  'data/land.dat', 'data/cities.json', 'icons/180.png', 'icons/192.png', 'icons/512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('shell-') && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(SHELL);
    const key = request.mode === 'navigate' ? './' : request;
    const saved = await cache.match(key, { ignoreSearch: true });
    const update = fetch(request).then(async r => {
      if (r.ok) await cache.put(key, r.clone());
      return r;
    });
    if (!saved) return update;
    e.waitUntil(update.catch(() => {}));
    return saved;
  })());
});
