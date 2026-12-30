/* NextGen Mix — service worker (network-first, offline shell fallback) */
const CACHE = 'ngmix-shell-v173';
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './style.css',
  './modules/state.js',
  './modules/i18n.js',
  './modules/osc.js',
  './modules/drivers/xr18-driver.js',
  './modules/drivers/x32-driver.js',
  './modules/drivers/qu24-driver.js',
  './modules/license.js',
  './modules/mixer-bridge.js',
  './modules/routing.css',
  './modules/routing.js',
  './modules/processing.js',
  './modules/fx.css',
  './modules/fx.js',
  './modules/fx-library.css',
  './modules/fx-library.js',
  './modules/channel-library.css',
  './modules/channel-library.js',
  './modules/stage-wizard.css',
  './modules/stage-wizard.js',
  './modules/scenes.css',
  './modules/cue-bridge.css',
  './modules/cue-bridge.js',
  './modules/scenes.js',
  './modules/tools.css',
  './modules/tools.js',
  './modules/settings.css',
  './modules/settings.js',
  './modules/rta-spectro.css',
  './modules/rta-spectro.js',
  './modules/xr-dsp-plus.css',
  './modules/xr-dsp-plus.js',
  './modules/meters-utility.css',
  './modules/meters-utility.js',
  './modules/mobile.css',
  './modules/mobile.js',
  './modules/mix-king/mix-king.css',
  './modules/mix-king/mix-king-sprites.js',
  './modules/mix-king/mix-king-audio.js',
  './modules/mix-king/mix-king.js',
  './modules/dev-scraper/dev-test-bypass.css',
  './modules/dev-scraper/dev-test-bypass.js',
  './modules/dev-scraper/scraper-xr18.js',
  './modules/dev-scraper/scraper-x32.js',
  './modules/dev-scraper/scraper-qu24.js',
  './modules/dev-scraper/qu24-proxy-wizard.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  e.respondWith(
    fetch(req, { cache: 'no-cache' }).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
      }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || caches.match('./index.html')))
  );
});
