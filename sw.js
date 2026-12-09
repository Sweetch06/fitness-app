// Shift Fit service worker: makes the app open instantly and work with no signal.
// Bump VERSION whenever you change files so phones pick up the update.
const VERSION = 'shiftfit-v12';
const FILES = ['./', './index.html', './videos.js', './manifest.webmanifest',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
  // exercise photos (public domain, free-exercise-db)
  './img/ex/abduction.jpg', './img/ex/arm-circles.jpg', './img/ex/arnold.jpg', './img/ex/assisted-pull-up.jpg', './img/ex/back-squat.jpg', './img/ex/band-pull-apart.jpg', './img/ex/bench.jpg', './img/ex/bicep-curl.jpg', './img/ex/bicycle.jpg', './img/ex/bulgarian.jpg', './img/ex/bw-squat.jpg', './img/ex/cable-row.jpg', './img/ex/calf-raise.jpg', './img/ex/calf-stretch.jpg', './img/ex/cat-cow.jpg', './img/ex/chest-fly.jpg', './img/ex/childs-pose.jpg', './img/ex/crunch.jpg', './img/ex/cycling.jpg', './img/ex/db-bench.jpg', './img/ex/db-row.jpg', './img/ex/dead-bug.jpg', './img/ex/deadlift.jpg', './img/ex/donkey-kick.jpg', './img/ex/elliptical.jpg', './img/ex/face-pull.jpg', './img/ex/foam-roll.jpg', './img/ex/front-raise.jpg', './img/ex/glute-bridge.jpg', './img/ex/goblet-squat.jpg', './img/ex/ham-curl.jpg', './img/ex/hammer-curl.jpg', './img/ex/hamstring-stretch.jpg', './img/ex/hiking.jpg', './img/ex/hip-flexor.jpg', './img/ex/hip-thrust.jpg', './img/ex/incline-db.jpg', './img/ex/incline-push-up.jpg', './img/ex/incline-walk.jpg', './img/ex/jump-rope.jpg', './img/ex/jump-squat.jpg', './img/ex/kb-swing.jpg', './img/ex/kickback.jpg', './img/ex/knee-plank.jpg', './img/ex/lat-pulldown.jpg', './img/ex/lateral-raise.jpg', './img/ex/leg-ext.jpg', './img/ex/leg-press.jpg', './img/ex/leg-raise.jpg', './img/ex/mountain-climber.jpg', './img/ex/neck-shoulder.jpg', './img/ex/ohp.jpg', './img/ex/plank.jpg', './img/ex/pull-up.jpg', './img/ex/push-up.jpg', './img/ex/rdl.jpg', './img/ex/reverse-lunge.jpg', './img/ex/rowing.jpg', './img/ex/running.jpg', './img/ex/russian-twist.jpg', './img/ex/seated-db-press.jpg', './img/ex/side-leg-raise.jpg', './img/ex/side-plank.jpg', './img/ex/skull-crusher.jpg', './img/ex/spin.jpg', './img/ex/stairmaster.jpg', './img/ex/step-up.jpg', './img/ex/sumo-squat.jpg', './img/ex/superman.jpg', './img/ex/thruster.jpg', './img/ex/treadmill-walk.jpg', './img/ex/tricep-dip.jpg', './img/ex/tricep-pushdown.jpg', './img/ex/walking-lunge.jpg', './img/ex/walking.jpg'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Own files: serve from cache straight away, refresh the cache in the background.
// Anything else (YouTube videos and thumbnails) goes to the network as normal.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  e.respondWith(caches.open(VERSION).then(async cache => {
    const cached = await cache.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request).then(res => {
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    }).catch(() => cached);
    return cached || fresh;
  }));
});
