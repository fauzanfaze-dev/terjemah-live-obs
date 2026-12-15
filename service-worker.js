const CACHE_PREFIX = "terjemah-live-" + self.registration.scope + "-";
const CACHE_NAME = CACHE_PREFIX + "v1.4.0";
const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css?v=1.4.0",
  "./app.js?v=1.4.0",
  "./manifest.webmanifest",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png"
];

const MODEL_ASSETS = [
  "./browser-engine.mjs?v=1.4.0",
  "./browser-worker.mjs?v=1.4.0",
  "./capture-processor.js?v=1.4.0",
  "./vendor/transformers.min.js",
  "./vendor/ort.bundle.min.mjs",
  "./vendor/ort-wasm-simd-threaded.jsep.mjs",
  "./vendor/ort-wasm-simd-threaded.jsep.wasm"
];
const managedAssets = new Set([...APP_SHELL, ...MODEL_ASSETS].map(
  (asset) => new URL(asset, self.registration.scope).href,
));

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
  if (!managedAssets.has(url.href)) {
    if (request.mode !== "navigate" || !url.href.startsWith(self.registration.scope)) return;
    if (!["", "index.html"].includes(url.pathname.slice(new URL(self.registration.scope).pathname.length))) return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {}));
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
