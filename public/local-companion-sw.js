// Retirement endpoint for already-installed local routing workers. Never proxy requests.
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  await self.clients.claim();
  await self.registration.unregister();
})()));
