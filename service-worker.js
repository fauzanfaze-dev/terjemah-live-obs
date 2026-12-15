const CACHE_PREFIX = "terjemah-live-" + self.registration.scope + "-";
const CACHE_NAME = CACHE_PREFIX + "v1.2.0";
const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css?v=1.2.0",
  "./app.js?v=1.2.0",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (!APP_SHELL.some((asset) => url.href === new URL(asset, self.registration.scope).href)) {
    if (request.mode !== "navigate" || !url.href.startsWith(self.registration.scope)) return;
    if (!["", "index.html"].includes(url.pathname.slice(new URL(self.registration.scope).pathname.length))) return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === "navigate") return caches.match(new URL("./index.html", self.registration.scope).href);
        return Response.error();
      }),
  );
});
