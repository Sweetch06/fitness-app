// Shift Fit service worker: makes the app open instantly and work with no signal.
// Bump VERSION whenever you change files so phones pick up the update.
const VERSION = 'shiftfit-v23';
const FILES = ['./', './index.html', './manifest.webmanifest',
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

// The app page itself: network first so fixes arrive on the next open, but never wait more than
// 3 seconds; with no or slow signal the saved copy opens instead. Everything else (photos, icons):
// saved copy first, refreshed in the background. YouTube and the API always go to the network.
const timeout = (p, ms) => new Promise(res => { const t = setTimeout(() => res(null), ms); p.then(r => { clearTimeout(t); res(r); }, () => { clearTimeout(t); res(null); }); });

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  const isPage = e.request.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html');
  e.respondWith(caches.open(VERSION).then(async cache => {
    const fresh = fetch(e.request).then(res => { if (res.ok) cache.put(isPage ? './' : e.request, res.clone()); return res; });
    if (isPage) {
      const res = await timeout(fresh, 3000);
      if (res) return res;
      const cached = await cache.match('./') || await cache.match(e.request, { ignoreSearch: true });
      return cached || fresh;
    }
    const cached = await cache.match(e.request, { ignoreSearch: true });
    fresh.catch(() => {});
    return cached || fresh;
  }));
});

// Push notifications from your partner (comments, cheers, likes, new photos, finished workouts).
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: 'Shift Fit', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Shift Fit', {
    body: d.body || '', tag: d.tag || undefined, renotify: !!d.tag,
    icon: './icons/icon-192.png', badge: './icons/icon-192.png', data: { url: d.url || '' },
  }));
});

// Tapping a notification opens the app (or brings it forward) at the right place.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) { c.postMessage({ sfOpen: url }); if ('focus' in c) return c.focus(); }
    return self.clients.openWindow('./' + (url ? '#open=' + encodeURIComponent(url) : ''));
  }));
});
