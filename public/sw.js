// App-Dateien: erst Netz, sonst Kopie. So kommt jede neue Version sofort an und die App öffnet auch ohne Netz.
const C = 'discipals-1';
const DATEIEN = ['/', '/app.css', '/app.js', '/unbounded.woff2', '/inter.woff2', '/icon.svg'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(DATEIEN)).then(() => skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== C).map(n => caches.delete(n)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)).catch(() => {}); }
    return r;
  }).catch(async () => await caches.match(e.request) || (e.request.mode === 'navigate' ? await caches.match('/') : null) || Response.error()));
});
