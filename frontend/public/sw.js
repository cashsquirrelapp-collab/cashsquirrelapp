// PWA installation only. Business APIs and financial documents always use the network.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('cash-squirrel-')) await caches.delete(key);
  await self.clients.claim();
})()));

// Web notifications (2026-12-02): show what arrives; a tap opens the app on that page. A window already there is brought
// forward; one on another page is left as it is (something may be half typed) and the page opens in a new window.
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { /* an empty push still shows the app's name */ }
  event.waitUntil(self.registration.showNotification(data.title || 'กระรอกตุนเงิน', {
    body: data.body || '', icon: '/icons/app-icon-192-v4.png', tag: data.tag || 'krarok', data: { url: typeof data.url === 'string' && /^\/(?![\/\\])/.test(data.url) ? data.url : '/' },
  }));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const there = open.find(client => new URL(client.url).pathname === new URL(url).pathname);
    if (there) await there.focus(); else await self.clients.openWindow(url);
  })());
});
