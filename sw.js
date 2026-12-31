/* Hamo Dev — Service Worker خفيف للموقع الرئيسي.
   مهم: لا يلمس تنزيلات APK المجزأة ولا مجلدات نسخ الويب (لكل منها SW خاص).
   إصلاح سرعة 2026-12-31: مفيش تحميل مسبق للصفحات الضخمة عند التثبيت —
   قبل كده كل تحديث كان بيحمّل index.html وsanad.html (حوالي 1.6MB) في
   الخلفية وينافس تحميل الصفحة نفسها على الموبايل. دلوقتي الصفحات بتتخزن
   بس بعد ما الزائر يفتحها فعلاً. */
const CACHE = "hamo-site-own-v22";

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith("hamo-site-") && k !== CACHE)
          .map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  /* تنزيلات APK وأجزاؤها وبياناتها: تخرج للشبكة مباشرة من غير أي تدخل */
  if (/\.(apk|b64)(\.|$)/.test(url.pathname) ||
      url.pathname.endsWith(".parts.json")) return;

  const scopePath = new URL(self.registration.scope).pathname;
  const rel = url.pathname.slice(scopePath.length);

  /* مجلدات نسخ الويب لها Service Worker خاص بها — لا نتدخل */
  if (/^(quran|quiz|expenses|imgpdf)\//.test(rel)) return;

  const isPage = rel === "" || rel === "index.html" || rel === "sanad.html";
  const isAsset = rel === "manifest.webmanifest";
  if (!isPage && !isAsset) return;

  if (req.mode === "navigate" || isPage) {
    /* الصفحات: الشبكة أولاً دائماً (تحديثات فورية)،
       والكاش فقط لو النت مقطوع — عشان ما يظهرش تصميم قديم */
    const key = rel === "" ? "./index.html" : "./" + rel;
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(key, copy));
          }
          return res;
        })
        .catch(() => caches.match(key))
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      const network = fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
