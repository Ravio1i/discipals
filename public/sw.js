// App-Dateien: erst Netz, sonst Kopie. So kommt jede neue Version sofort an und die App öffnet auch ohne Netz.
const C = 'discipals-36';
const DATEIEN = ['/', '/app.css', '/app.js', '/sora.woff2', '/icon.svg'];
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

// Der Push selbst ist leer: den Text holt sich das Gerät hier ab. Ohne Netz oder Anmeldung gibt es einen neutralen Satz,
// weil der Browser zu jedem Push eine Meldung erwartet.
self.addEventListener('push', e => e.waitUntil((async () => {
  let alle = [];
  try { const r = await fetch('/api/push/next'); if (r.ok) alle = (await r.json()).all; } catch (_) {}
  if (!alle.length) alle = [{ id: 'x', title: 'Discipals', body: 'In deiner Gruppe tut sich was.' }];
  for (const m of alle) await registration.showNotification(m.title, { body: m.body, tag: m.id, icon: '/icon.svg', badge: '/icon.svg' });
})()));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  // Immer zu „Heute“: ein offenes Fenster bekommt Bescheid und kommt nach vorn, sonst geht eines auf.
  // Antwortet das Fenster nicht (es lief schon vor dieser Version und hört noch nicht zu), wird es dorthin geschickt.
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async f => {
    if (!f[0]) return clients.openWindow('/#heute');
    const k = new MessageChannel(), da = new Promise(r => { k.port1.onmessage = () => r(true); setTimeout(r, 500, false); });
    f[0].postMessage({ geh: 'heute' }, [k.port2]);
    const fenster = await f[0].focus().catch(() => f[0]);
    const hoert = await da;
    k.port1.close();
    if (!hoert) await fenster.navigate('/#heute').catch(() => clients.openWindow('/#heute'));
  }));
});
// Erneuert der Browser das Abo, bekommt der Server die neue Adresse
self.addEventListener('pushsubscriptionchange', e => e.waitUntil((async () => {
  const { key } = await (await fetch('/api/push/key')).json();
  const abo = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await fetch('/api/push/subscribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: abo.endpoint }) });
})().catch(() => {})));
