/* حفظ القرآن — Hamo Dev: كاش للصفحة ونص المصحف للعمل دون إنترنت بعد أول تحميل،
   وكاش منفصل لصوت التلاوة (آية بآية من Islamic Network / AlQuran Cloud CDN)
   عشان الآيات المشغلة تشتغل أوفلاين بعد أول مرة، بحد عدد ملفات وإخلاء الأقدم. */
const CACHE = "hamo-quran-v2";
const AUDIO_CACHE = "hamo-quran-audio-v1";
const AUDIO_MAX_FILES = 300;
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
