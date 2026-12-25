// Service worker: при установке кладёт все файлы приложения в кэш, дальше отвечает из кэша.
// После первой загрузки приложение работает в режиме полёта. Никаких запросов на сторонние адреса.

const VERSION = 'hv-lite-1.4.0';
const FILES = [
  './', 'index.html', 'app.js', 'manifest.webmanifest',
  'src/color.js', 'src/features.js', 'src/quality.js', 'src/risk.js', 'src/personalizer.js',
  'src/assistant.js', 'src/camera.js', 'src/roi.js', 'src/report.js', 'src/store.js', 'src/i18n.js',
  'i18n/ru.json', 'i18n/kk.json', 'i18n/en.json', 'kb/ru.json', 'kb/kk.json', 'kb/en.json', 'model/model.json',
  'styles/app.css', 'styles/print.css',
  'pilot.html', 'pilot-score.html', 'styles/pilot.css', 'src/pilot.js', 'src/pilot-store.js', 'src/pilot-score.js',
  'src/marking.js', 'src/score.js',
  'assets/icons/icon-192.png', 'assets/icons/icon-512.png', 'assets/icons/maskable-512.png',
  'assets/howto/light.svg', 'assets/howto/lid.svg', 'assets/howto/oval.svg', 'assets/howto/mark.svg',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' — мимо HTTP-кэша браузера: иначе новая версия могла сохранить старые файлы
  // (GitHub Pages отдаёт их с max-age=600) и показывать их до следующего обновления.
  const fresh = FILES.map((f) => new Request(f, { cache: 'reload' }));
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(fresh)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      if (e.request.mode === 'navigate') return caches.match('index.html');
      return fetch(e.request);
    }),
  );
});
