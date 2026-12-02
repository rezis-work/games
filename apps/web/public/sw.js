// Neon Vault PWA Service Worker
// Enables full installability across Android, Chrome, Edge & Desktop browsers
// while keeping API, WebSocket, and live casino pages always fresh.

const CACHE_NAME = "neon-vault-shell-v1";
const STATIC_ASSETS = ["/icon-192.png", "/icon-512.png", "/logo.svg", "/favicon.ico"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .catch(() => undefined)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  // Never intercept API calls, WebSockets, or cross-origin requests
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) {
    return;
  }

  // Network-first with static asset fallback
  event.respondWith(
    fetch(req).catch(() => caches.match(req).then((cached) => cached ?? Response.error())),
  );
});
