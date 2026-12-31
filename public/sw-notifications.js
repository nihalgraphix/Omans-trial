// Custom service worker notification & app badge handler imported by VitePWA Workbox

async function applySwAppBadge(count) {
  const safeCount = Math.max(0, Math.floor(Number(count) || 0));
  const nav = self.navigator;
  if (!nav) return;
  try {
    if (safeCount > 0 && typeof nav.setAppBadge === 'function') {
      await nav.setAppBadge(safeCount);
    } else if (safeCount <= 0 && typeof nav.clearAppBadge === 'function') {
      await nav.clearAppBadge();
    }
  } catch {
    // Badging API unavailable or rejected in this context
  }
}

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'SYNC_APP_BADGE') {
    event.waitUntil(applySwAppBadge(data.count));
    return;
  }

  if (data.type === 'SHOW_APP_NOTIFICATION' && data.title) {
    const options = data.options && typeof data.options === 'object' ? data.options : {};
    event.waitUntil(
      self.registration.showNotification(String(data.title), options).catch(() => {})
    );
  }
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {
      title: "Oman's Foods & Beverages",
      body: event.data ? event.data.text() : 'New update received',
    };
  }

  const title = payload.title || "Oman's Foods & Beverages";
  const body = payload.body || 'New update received';
  const badgeCount = payload.badgeCount ?? payload.unreadCount;
  const targetUrl = typeof payload.url === 'string' && payload.url ? payload.url : '/';

  event.waitUntil(
    (async () => {
      if (badgeCount !== undefined) {
        await applySwAppBadge(badgeCount);
      }
      await self.registration.showNotification(title, {
        body,
        icon: payload.icon || '/pwa-192x192.png',
        badge: payload.badge || '/pwa-192x192.png',
        tag: payload.tag || `omans-push-${Date.now()}`,
        renotify: Boolean(payload.urgent),
        requireInteraction: Boolean(payload.urgent),
        vibrate: payload.urgent ? [180, 90, 180] : undefined,
        data: {
          url: targetUrl,
          tab: payload.tab || '',
          chatShopId: payload.chatShopId || '',
          notificationId: payload.notificationId || '',
        },
      });
    })()
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification && event.notification.data ? event.notification.data : {};
  const targetUrl = typeof data.url === 'string' && data.url ? data.url : '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          client.postMessage({
            type: 'NOTIFICATION_CLICK',
            url: targetUrl,
            tab: data.tab || '',
            chatShopId: data.chatShopId || '',
            notificationId: data.notificationId || '',
          });
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
