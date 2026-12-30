/* حاسبة المصاريف — Hamo Dev: كاش لملفات البرنامج للعمل دون إنترنت بعد أول فتح */
const CACHE = "hamo-expenses-web-v22";
const ASSETS = ["./", "./index.html", "./style.css", "./common.js", "./app.js", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      /* البرومبت 16: لا تفعيل قسري — النسخة الجديدة تستنى اختيار
         المستخدم من بانر «فيه نسخة جديدة» عشان إدخاله ما يضيعش. */
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith("hamo-expenses-web-") && k !== CACHE)
          .map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  /* ملفات التنزيل لا تُلمس أبداً */
  if (/\.(apk|b64)(\.|$)/.test(url.pathname) || url.pathname.endsWith(".parts.json")) return;
  if (req.mode === "navigate") {
    /* الصفحة: الشبكة أولاً عشان التحديثات توصل، والكاش عند انقطاع النت */
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put("./index.html", copy));
          }
          return res;
        })
        .catch(() => caches.match("./index.html"))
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

/* البرومبت الحادي عشر: الضغط على إشعار الميزانية يفتح التقارير */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true })
      .then((list) => {
        for (const c of list) {
          if ("focus" in c) { c.navigate("./?open=reports"); return c.focus(); }
        }
        return clients.openWindow("./?open=reports");
      })
  );
});

/* البرومبت 16: التفعيل بس لما المستخدم يضغط «تحديث دلوقتي». */
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});
