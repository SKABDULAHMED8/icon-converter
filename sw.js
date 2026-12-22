// Cache the app so it opens offline. Stale-while-revalidate: cached copy first, refreshed in the background.
const C = 'iconconverter-v3';
const FILES = ['./', 'style.css', 'app.js', 'ico.js', 'bg-remove.js', 'manifest.webmanifest', 'favicon.svg', 'favicon.ico', 'icon-192.png', 'icon-512.png',
  'png-to-ico/', 'jpg-to-ico/', 'svg-to-ico/', 'webp-to-ico/', 'heic-to-ico/', 'vendor/UTIF.js', 'vendor/heic2any.min.js'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(C).then(c => Promise.all(FILES.map(f => c.add(f).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith(caches.open(C).then(async c => {
    const hit = await c.match(r, { ignoreSearch: true });
    const net = fetch(r).then(res => { if (res.ok) c.put(r, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
});
