// オフラインでも開けるように、アプリ一式を端末に置く。
// ファイルを変えて公開するときは VERSION を上げる。
const VERSION = 'nagisa-1';
const FILES = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest',
  'js/main.js', 'js/engine.js', 'js/data.js', 'js/store.js', 'js/ui.js', 'js/shore.js', 'js/sound.js', 'js/session.js', 'js/pages.js',
  'fonts/antique.woff2', 'fonts/kaku-500.woff2', 'fonts/kaku-700.woff2',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('nagisa-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async c => (await c.match(e.request, { ignoreSearch: true })) ?? (e.request.mode === 'navigate' ? await c.match('index.html') : undefined) ?? fetch(e.request)));
});
