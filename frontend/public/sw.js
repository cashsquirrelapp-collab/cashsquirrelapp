// PWA installation only. Business APIs and financial documents always use the network.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith('cash-squirrel-')) await caches.delete(key);
  await self.clients.claim();
})()));

// Web notifications (2026-12-02): show what arrives; a tap opens that thing in the app. An open app is brought forward and
// asked to show it (nothing reloads, so nothing half typed is lost); if no window answers, one is opened.
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { /* an empty push still shows the app's name */ }
  event.waitUntil(self.registration.showNotification(data.title || 'กระรอกตุนเงิน', {
    body: data.body || '', icon: '/icons/app-icon-192-v4.png', tag: data.tag || 'krarok', data: { url: typeof data.url === 'string' && /^\/(?![\/\\])/.test(data.url) ? data.url : '/' },
  }));
});
// Only the signed-in app answers; other pages of the site stay silent.
const asks = (client, url) => new Promise(resolve => {
  const channel = new MessageChannel();
  const timer = setTimeout(() => resolve(false), 600);
  channel.port1.onmessage = () => { clearTimeout(timer); resolve(true); };
  try { client.postMessage({ type: 'krarok.open', url }, [channel.port2]); } catch { clearTimeout(timer); resolve(false); }
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of open) {
      if (await asks(client, url)) { await client.focus().catch(() => undefined); return; }
    }
    await self.clients.openWindow(url);
  })());
});
