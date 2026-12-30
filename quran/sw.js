/* حفظ القرآن — Hamo Dev: كاش للصفحة ونص المصحف للعمل دون إنترنت بعد أول تحميل،
   وكاش منفصل لصوت التلاوة (آية بآية من Islamic Network / AlQuran Cloud CDN)
   عشان الآيات المشغلة تشتغل أوفلاين بعد أول مرة، بحد عدد ملفات وإخلاء الأقدم. */
const CACHE = "hamo-quran-v15";
const AUDIO_CACHE = "hamo-quran-audio-v1";
const AUDIO_MAX_FILES = 300;
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./quran-uthmani.txt"
];

/* Prompt-16: a new worker waits instead of taking over silently.
   The page shows a "فيه نسخة جديدة" banner and only when the user
   taps "حدّث الآن" does it post SKIP_WAITING; the page then reloads
   by the user's choice — never a forced reload. First install (no
   previous worker) still activates immediately on its own. */
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      cache.addAll(ASSETS.map((u) => new Request(u, { cache: "reload" }))))
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE && k !== AUDIO_CACHE)
          .map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isRecitationAudio(url) {
  return url.hostname === "cdn.islamic.network"
    && url.pathname.indexOf("/quran/audio/") === 0
    && url.pathname.endsWith(".mp3");
}

async function trimAudioCache(cache) {
  try {
    const keys = await cache.keys();
    // keys() بترجع بترتيب الإدخال تقريباً: امسح الأقدم لحد الحد
    for (let i = 0; i < keys.length - AUDIO_MAX_FILES; i++) {
      await cache.delete(keys[i]);
    }
  } catch (e) { /* الإخلاء أفضل جهد، مش لازم يكسر التشغيل */ }
}

async function audioResponse(request) {
  const cache = await caches.open(AUDIO_CACHE);
  const cached = await cache.match(request.url);
  if (cached) return cached;
  // اطلب الملف كاملاً من غير Range عشان ينفع يتخزن (Cache API بيرفض 206)
  const response = await fetch(request.url, { mode: "no-cors" });
  if (response && (response.ok || response.type === "opaque")) {
    try {
      await cache.put(request.url, response.clone());
      trimAudioCache(cache);
    } catch (e) { /* مساحة أو متصفح رافض: شغّل من غير تخزين */ }
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (isRecitationAudio(url)) {
    event.respondWith(
      audioResponse(event.request).catch(() => fetch(event.request))
    );
    return;
  }
  /* Prompt-15: the mushaf text, icons and manifest only change with
     a new CACHE version, so serve them cache-first instead of
     revalidating a 1.4MB text file on every single load. The page
     itself stays stale-while-revalidate below. */
  if (/\/(quran-uthmani\.txt|icon-\d+\.png|manifest\.webmanifest)$/
        .test(url.pathname)) {
    event.respondWith(
      caches.match(event.request, { ignoreSearch: true })
        .then((cached) => cached || fetch(event.request).then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(event.request, copy));
          }
          return res;
        })));
    return;
  }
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

/* Prompt-11: tapping the calm summary opens the review/progress
   section (or focuses the already-open page). */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data
      && event.notification.data.url) || "./index.html?go=marks";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if ("focus" in client) {
            if ("navigate" in client) client.navigate(target);
            return client.focus();
          }
        }
        return self.clients.openWindow(target);
      })
  );
});
