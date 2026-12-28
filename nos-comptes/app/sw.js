// Garde l'appli sur l'appareil pour qu'elle s'ouvre tout de suite, même sans réseau. Version et liste remplies par build.js.
const VERSION = '__VERSION__', FICHIERS = ['__FICHIERS__'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSION).then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== VERSION).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('message', e => { if (e.data === 'passer') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // les données ne passent jamais par ce cache
  e.respondWith(caches.open(VERSION).then(c => c.match(e.request.mode === 'navigate' ? '/' : e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch { /* message vide */ }
  e.waitUntil(self.registration.showNotification(d.title || 'Nos comptes', { body: d.body || '', icon: '/icones/192.png', badge: '/icones/badge.png', lang: 'fr' }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(l => (l[0] ? l[0].focus() : self.clients.openWindow('/#accueil'))));
});
