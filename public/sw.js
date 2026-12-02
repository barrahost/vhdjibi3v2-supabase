// Service worker minimal pour les notifications push (Web Push). Pas de cache
// offline ici volontairement -- seul rôle : recevoir et afficher les push, et
// ouvrir/rebasculer sur l'appli au clic.

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Bergerie', body: event.data ? event.data.text() : '' };
  }

  const title = data.title || 'Bergerie';
  const body = data.body || '';
  const options = {
    body,
    icon: data.icon || '/logo-192.png',
    badge: data.badge || '/logo-192.png',
    data: { url: data.url || '/' },
    // Même notification reçue plusieurs fois (ex. appareil abonné deux fois) : affichée une seule fois
    tag: data.tag || `${title}|${body}`.slice(0, 120),
    renotify: false,
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.navigate(url);
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    })
  );
});
