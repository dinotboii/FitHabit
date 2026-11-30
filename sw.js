// Service worker: always the newest version when online, and the app still opens when offline.
// Every request for the app's own files goes to the network first, asking the server whether the file
// changed (unchanged files come back as a quick "not modified"). The answer is kept in a cache, which is
// used only when there's no connection.

const CACHE = "fithabit";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith((async () => {
    try {
      const response = await fetch(request, { cache: "no-cache" });
      if (response.ok) {
        const cache = await caches.open(CACHE);
        await cache.put(request, response.clone());
      }
      return response;
    } catch {
      // Offline: use the copy from last time
      const cached = await caches.match(request, { ignoreSearch: true });
      return cached || Response.error();
    }
  })());
});
