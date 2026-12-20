/* حفظ القرآن — Hamo Dev: كاش للصفحة ونص المصحف للعمل دون إنترنت بعد أول تحميل */
const CACHE = "hamo-quran-v1";
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./quran-uthmani.txt"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cached) => {
      const network = fetch(event.request)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(event.request, copy));
          }
          return res;
        })
        .catch(() => cached);
      /* الصفحة والنص من الكاش فوراً مع تحديث في الخلفية */
      return cached || network;
    })
  );
});
