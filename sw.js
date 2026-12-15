/*
 * Jimawi-AboAli Service Worker
 * يوفر العمل أوفلاين (Offline-First) للتطبيق.
 * يتطلب سياقًا آمنًا (HTTPS أو http://localhost) ليعمل.
 */
const CACHE_NAME = "jimawi-aboali-offline-v46";
const CACHE_PREFIX = "jimawi-aboali-offline-";
const ASSETS = [
  "./",
  "./index.html",
  "./sw.js",
  "./manifest.webmanifest",
  "./exercise-media.js",
  "./logo.png",
  "./logo-192.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  if(new URL(event.request.url).pathname.startsWith("/media/")) return;
  if(new URL(event.request.url).pathname.startsWith("/api/")) return;

  // استراتيجية: الكاش أولًا، ثم الشبكة مع تحديث الكاش.
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const networkFetch = fetch(event.request)
        .then((res) => {
          if (res && res.ok && res.type === "basic") {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(event.request, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
