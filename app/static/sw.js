const CACHE = "mandiledger-v7";
const ASSETS = [
  "/",
  "/index.html",
  "/styles.css",
  "/manifest.webmanifest",
  "/js/app.js",
  "/js/router.js",
  "/js/api.js",
  "/js/voice.js",
  "/js/ui.js",
  "/js/queue.js",
  "/js/screens/welcome.js",
  "/js/screens/language.js",
  "/js/screens/role.js",
  "/js/screens/home.js",
  "/js/screens/auction.js",
  "/js/screens/review.js",
  "/js/screens/ledger.js",
  "/js/screens/weigh.js",
  "/js/screens/weigh_history.js",
  "/js/screens/farmer.js",
  "/js/screens/lot.js",
  "/js/screens/settings.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (url.pathname.startsWith("/api/") || url.pathname === "/health") return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((resp) => {
        if (resp && resp.status === 200 && event.request.method === "GET") {
          const copy = resp.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        }
        return resp;
      }).catch(() => caches.match("/index.html"));
    })
  );
});

