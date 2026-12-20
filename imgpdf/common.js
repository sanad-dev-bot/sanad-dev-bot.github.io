/* Hamo Dev web — ثلج خفيف + تثبيت PWA + تنبيهات (مشترك بين نسخ الويب) */
(function () {
  'use strict';

  /* ثلج خفيف على Canvas: عدد قليل، يتوقف مع تقليل الحركة أو إخفاء الصفحة */
  var canvas = document.getElementById('snowCanvas');
  var reduced = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (canvas && !reduced && canvas.getContext) {
    var ctx = canvas.getContext('2d');
    var flakes = [];
    var raf = null;
    function resize() {
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      canvas.style.width = window.innerWidth + 'px';
      canvas.style.height = window.innerHeight + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var count = Math.min(70, Math.max(28, Math.floor(window.innerWidth / 18)));
      flakes = [];
      for (var i = 0; i < count; i++) {
        flakes.push({
          x: Math.random() * window.innerWidth,
          y: Math.random() * window.innerHeight,
          r: 0.9 + Math.random() * 2.3,
          vy: 0.35 + Math.random() * 0.85,
          vx: -0.25 + Math.random() * 0.5,
          sway: Math.random() * Math.PI * 2,
          swaySpeed: 0.004 + Math.random() * 0.01,
          alpha: 0.35 + Math.random() * 0.6
        });
      }
    }
    function tick() {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      ctx.fillStyle = '#e8f5ff';
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        f.sway += f.swaySpeed;
        f.y += f.vy;
        f.x += f.vx + Math.sin(f.sway) * 0.35;
        if (f.y > window.innerHeight + 6) { f.y = -6; f.x = Math.random() * window.innerWidth; }
        if (f.x > window.innerWidth + 6) f.x = -6;
        if (f.x < -6) f.x = window.innerWidth + 6;
        ctx.globalAlpha = f.alpha;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      raf = window.requestAnimationFrame(tick);
    }
    function start() { if (!raf) raf = window.requestAnimationFrame(tick); }
    function stop() { if (raf) { window.cancelAnimationFrame(raf); raf = null; } }
    resize();
    start();
    var resizeTimer = null;
    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(resize, 200);
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stop(); else start();
    });
  }

  /* تنبيه قصير */
  var toastEl = document.getElementById('toast');
  var toastTimer = null;
  window.hamoToast = function (msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 3600);
  };

  /* زر تثبيت PWA (أندرويد/كمبيوتر) — على آيفون التثبيت يدوي من سفاري */
  var deferredPrompt = null;
  var installBtn = document.getElementById('installBtn');
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
    if (installBtn) installBtn.hidden = false;
  });
  if (installBtn) {
    installBtn.addEventListener('click', function () {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then(function () {
        deferredPrompt = null;
        installBtn.hidden = true;
      });
    });
  }
  window.addEventListener('appinstalled', function () {
    if (installBtn) installBtn.hidden = true;
    window.hamoToast('تم التثبيت ✓ هتلاقي البرنامج على شاشتك الرئيسية');
  });

  /* Service Worker للعمل دون إنترنت بعد أول فتح */
  if ('serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.hostname === 'localhost' ||
       location.hostname === '127.0.0.1')) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () { /* تجاهل */ });
    });
  }
})();
