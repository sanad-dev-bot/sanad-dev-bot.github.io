/* Hamo Dev web — تثبيت PWA + تنبيهات (مشترك بين نسخ الويب) */
(function () {
  'use strict';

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


  /* ---- Prompt 7: appearance settings (theme / font / haptic /
     motion / digits), persisted in localStorage and applied
     before first paint by the inline head script. ---- */
  var SETTINGS_KEY = 'hamo-appearance-v1';
  var settings = { theme: 'dark', font: 'medium', haptic: true,
    motion: true, digits: 'arabic', contrast: false,
    accent: 0, background: 0, sectionOrder: [],
    sectionHidden: [] };
  try {
    var savedSettings = JSON.parse(
      localStorage.getItem(SETTINGS_KEY) || '{}');
    if (savedSettings.theme === 'light') settings.theme = 'light';
    if (['small', 'medium', 'large'].indexOf(savedSettings.font) >= 0) {
      settings.font = savedSettings.font;
    }
    if (savedSettings.haptic === false) settings.haptic = false;
    if (savedSettings.motion === false) settings.motion = false;
    if (savedSettings.digits === 'english') settings.digits = 'english';
    if (Number.isInteger(savedSettings.accent)) {
      settings.accent = Math.max(0,
        Math.min(5, savedSettings.accent));
    }
    if (Number.isInteger(savedSettings.background)) {
      settings.background = Math.max(0,
        Math.min(5, savedSettings.background));
    }
    if (Array.isArray(savedSettings.sectionOrder)) {
      settings.sectionOrder = savedSettings.sectionOrder
        .filter(function (x) { return typeof x === 'string'; })
        .slice(0, 50);
    }
    if (Array.isArray(savedSettings.sectionHidden)) {
      settings.sectionHidden = savedSettings.sectionHidden
        .filter(function (x) { return typeof x === 'string'; })
        .slice(0, 50);
    }
    if (savedSettings.contrast === true) settings.contrast = true;
    else if (savedSettings.contrast === undefined && window.matchMedia &&
        window.matchMedia('(prefers-contrast: more)').matches) {
      settings.contrast = true; /* system asked for more contrast */
    }
  } catch (e) { }
  window.hamoSettings = settings;

  var applySettings = function () {
    var root = document.documentElement;
    root.dataset.theme = settings.theme;
    root.dataset.font = settings.font;
    root.dataset.motion = settings.motion ? 'on' : 'off';
    root.dataset.digits = settings.digits;
    root.dataset.contrast = settings.contrast ? 'high' : 'normal';
    root.dataset.accent = String(settings.accent);
    root.dataset.bg = String(settings.background);
    var cs = document.querySelector('meta[name="color-scheme"]');
    if (cs) cs.setAttribute('content', settings.theme);
    var tc = document.querySelector('meta[name="theme-color"]');
    if (tc) tc.setAttribute('content',
      settings.theme === 'light' ? '#f3e3c2' : '#1a2440');
    document.querySelectorAll('[data-appearance]').forEach(
      function (btn) {
        var parts = btn.getAttribute('data-appearance').split(':');
        btn.setAttribute('aria-pressed',
          String(settings[parts[0]] === parts[1]));
      });
    var hapticBox = document.getElementById('setHaptic');
    if (hapticBox) hapticBox.checked = !settings.haptic;
    var motionBox = document.getElementById('setMotion');
    if (motionBox) motionBox.checked = !settings.motion;
    var contrastBox = document.getElementById('setContrast');
    if (contrastBox) contrastBox.checked = settings.contrast;
  };
  var saveSettings = function () {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (e) { }
    applySettings();
    try {
      document.dispatchEvent(new CustomEvent('hamo-appearance',
        { detail: settings }));
    } catch (e) { }
  };
  applySettings();

  document.querySelectorAll('[data-appearance]').forEach(
    function (btn) {
      btn.addEventListener('click', function () {
        var parts = btn.getAttribute('data-appearance').split(':');
        settings[parts[0]] = parts[1];
        saveSettings();
        window.hamoToast('اتحفظت إعدادات المظهر ✓');
      });
    });
  var hapticBoxEl = document.getElementById('setHaptic');
  if (hapticBoxEl) {
    hapticBoxEl.addEventListener('change', function () {
      settings.haptic = !hapticBoxEl.checked;
      saveSettings();
      if (settings.haptic && navigator.vibrate) {
        try { navigator.vibrate(12); } catch (e) { }
      }
    });
  }
  var motionBoxEl = document.getElementById('setMotion');
  if (motionBoxEl) {
    motionBoxEl.addEventListener('change', function () {
      settings.motion = !motionBoxEl.checked;
      saveSettings();
      if (window.hamoSetMotion) window.hamoSetMotion(settings.motion);
      if (!settings.motion) {
        document.querySelectorAll('.card,.dropzone,.sec-head')
          .forEach(function (el) { el.classList.add('inview'); });
      }
    });
  }

  /* Light haptic tick on important presses (phones only; a no-op
     where navigator.vibrate does not exist). */
  document.addEventListener('click', function (e) {
    if (!settings.haptic || !navigator.vibrate) return;
    var t = e.target;
    if (t && t.closest &&
        t.closest('button,a.btn,.quick-tile,.month-nav,.hamo-fab')) {
      try { navigator.vibrate(10); } catch (err) { }
    }
  }, true);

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

  /* البرومبت 16: Service Worker للعمل دون إنترنت بعد أول فتح،
     وكشف تحديث حقيقي: لو نزلت نسخة جديدة يظهر بانر «فيه نسخة
     جديدة» وزر التحديث يعيد التحميل باختيار المستخدم بس — ممنوع
     إعادة تحميل قسرية تضيّع إدخالاً، ومفيش تحديث والصفحة مقفولة:
     الكشف بيحصل والصفحة مفتوحة، والتطبيق عند اختيارك. */
  var swRegistration = null;
  var updateReloadArmed = false;
  var updateBannerDismissed = false;
  var lastUpdateCheckAt = 0;

  function updateStatusEl() {
    return document.getElementById('updateStatus');
  }
  function setUpdateStatus(msg) {
    var el = updateStatusEl();
    if (el) el.textContent = msg;
  }
  function showUpdateBanner() {
    if (updateBannerDismissed) return;
    if (document.getElementById('hamoUpdateBanner')) return;
    var banner = document.createElement('div');
    banner.id = 'hamoUpdateBanner';
    banner.className = 'update-banner';
    banner.setAttribute('role', 'status');
    banner.innerHTML =
      '<div class="update-banner-text"><strong>✨ فيه نسخة جديدة جاهزة</strong>' +
      '<span>حدّث لما تخلص اللي في إيدك — مش هنعيد تحميل الصفحة ' +
      'من نفسنا عشان إدخالك ما يضيعش.</span></div>' +
      '<div class="update-banner-btns">' +
      '<button type="button" class="btn good" id="hamoUpdateNow">تحديث دلوقتي</button>' +
      '<button type="button" class="btn ghost" id="hamoUpdateLater">بعدين</button>' +
      '</div>';
    document.body.appendChild(banner);
    document.getElementById('hamoUpdateNow')
      .addEventListener('click', applyUpdate);
    document.getElementById('hamoUpdateLater')
      .addEventListener('click', function () {
        updateBannerDismissed = true;
        banner.remove();
        setUpdateStatus('فيه نسخة جديدة مستنية — اضغط «فحص التحديثات» ' +
          'أو حدّث الصفحة لما تكون جاهز.');
      });
    setUpdateStatus('فيه نسخة جديدة جاهزة — حدّثها من البانر اللي ظهر تحت.');
  }
  function applyUpdate() {
    var waiting = swRegistration && swRegistration.waiting;
    updateReloadArmed = true;
    if (waiting) {
      waiting.postMessage({ type: 'SKIP_WAITING' });
      /* احتياط: لو ما وصلش controllerchange، إعادة التحميل دي
         باختيار المستخدم نفسه بعد ضغطه الزر. */
      setTimeout(function () {
        if (updateReloadArmed) window.location.reload();
      }, 3500);
    } else {
      window.location.reload();
    }
  }
  function watchInstalling(reg) {
    var worker = reg.installing;
    if (!worker) return;
    worker.addEventListener('statechange', function () {
      if (worker.state === 'installed' &&
          navigator.serviceWorker.controller) {
        showUpdateBanner();
      }
    });
  }
  /* فحص يدوي صادق: يطلب من المتصفح يدور على Service Worker أحدث
     من نفس موقع حمو، ويرجع بنتيجة واضحة من غير وعود كاذبة. */
  function checkForUpdates(manual) {
    if (!('serviceWorker' in navigator) || !swRegistration) {
      if (manual) {
        setUpdateStatus('المتصفح ده مش بيدعم فحص التحديثات هنا، ' +
          'لكن تحديث الصفحة يدوياً بيجيب أحدث نسخة منشورة.');
      }
      return Promise.resolve('unsupported');
    }
    lastUpdateCheckAt = Date.now();
    if (manual) setUpdateStatus('بنفحص التحديثات من موقع حمو الرسمي…');
    return swRegistration.update().then(function () {
      if (swRegistration.waiting &&
          navigator.serviceWorker.controller) {
        updateBannerDismissed = false;
        showUpdateBanner();
        return 'waiting';
      }
      if (swRegistration.installing) {
        watchInstalling(swRegistration);
        if (manual) {
          setUpdateStatus('فيه نسخة جديدة بتنزل دلوقتي — ' +
            'هيظهر بانر التحديث أول ما تجهز.');
        }
        return 'installing';
      }
      if (manual) {
        setUpdateStatus('إنت على أحدث نسخة منشورة من نسخة الويب ✓');
      }
      return 'latest';
    }).catch(function () {
      if (manual) {
        setUpdateStatus('ما قدرناش نفحص دلوقتي (النت مقطوع أو بطيء). ' +
          'البرنامج شغال أوفلاين عادي، وجرب تاني لما النت يرجع.');
      }
      return 'error';
    });
  }
  window.hamoCheckForUpdates = function () {
    return checkForUpdates(true);
  };

  if ('serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.hostname === 'localhost' ||
       location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.addEventListener('controllerchange',
      function () {
        /* إعادة التحميل بس لو المستخدم ضغط «تحديث دلوقتي» بنفسه. */
        if (updateReloadArmed) {
          updateReloadArmed = false;
          window.location.reload();
        }
      });
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').then(function (reg) {
        swRegistration = reg;
        lastUpdateCheckAt = Date.now();
        if (reg.waiting && navigator.serviceWorker.controller) {
          showUpdateBanner();
        }
        reg.addEventListener('updatefound', function () {
          watchInstalling(reg);
        });
      }).catch(function () { /* تجاهل: البرنامج شغال من غير كاش */ });
    });
    document.addEventListener('visibilitychange', function () {
      /* فحص مهذب عند الرجوع للصفحة، مرة في الساعة كحد أقصى. */
      if (document.visibilityState === 'visible' && swRegistration &&
          Date.now() - lastUpdateCheckAt >= 60 * 60 * 1000) {
        checkForUpdates(false);
      }
    });
  }
  var checkUpdateBtn = document.getElementById('checkUpdateBtn');
  if (checkUpdateBtn) {
    checkUpdateBtn.addEventListener('click', function () {
      checkForUpdates(true);
    });
  }

  /* ---- Prompt 2: living motion (counters, entrances, loading) ---- */
  var systemReducedMotion = !!(window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var reducedMotion = systemReducedMotion || !settings.motion;
  window.hamoReducedMotion = reducedMotion;
  window.hamoSetMotion = function (on) {
    reducedMotion = systemReducedMotion || !on;
    window.hamoReducedMotion = reducedMotion;
  };

  /* ---- Prompt 5: adaptive quality (cinematic finish that knows
     when to back off). Tier from deviceMemory / cores / save-data,
     then a short frame-time probe steps it down if real frames
     run slow. q-low also switches motion off entirely. Any
     failure lands on the flat safe tier, never a broken page. ---- */
  var quality = 'high';
  var applyQuality = function (q) {
    quality = q;
    var root = document.documentElement;
    root.classList.remove('q-med');
    root.classList.remove('q-low');
    if (q !== 'high') root.classList.add('q-' + q);
    window.hamoQuality = q;
    if (q === 'low') {
      reducedMotion = true;
      window.hamoReducedMotion = true;
    }
  };
  try {
    var mem = navigator.deviceMemory || 0;        /* GB (Chrome) */
    var cores = navigator.hardwareConcurrency || 0;
    var saveData = !!(navigator.connection &&
      navigator.connection.saveData);
    if (saveData || (mem && mem <= 2) || (cores && cores <= 2)) {
      quality = 'low';
    } else if ((mem && mem <= 4) || (cores && cores <= 4)) {
      quality = 'med';
    }
    applyQuality(quality);
  } catch (e) {
    try { applyQuality('low'); } catch (ignored) {}
  }
  /* Frame-time probe: ~90 real frames after warm-up. Skipped when
     already low or reduced-motion (nothing left to save). */
  if (quality !== 'low' && !reducedMotion &&
      window.requestAnimationFrame) {
    var probeFrames = 0, probeSlow = 0, probeTotal = 0, probeLast = 0;
    var probe = function (ts) {
      if (probeLast) {
        var dt = ts - probeLast;
        if (probeFrames >= 10 && dt > 0 && dt < 250) {
          probeTotal += dt;
          if (dt > 32) probeSlow++;
        }
        probeFrames++;
      }
      probeLast = ts;
      if (probeFrames < 100) {
        window.requestAnimationFrame(probe);
        return;
      }
      var counted = Math.max(1, probeFrames - 10);
      var avg = probeTotal / counted;
      var jank = probeSlow / counted;
      if (avg > 34 || jank > 0.35) applyQuality('low');
      else if ((avg > 22 || jank > 0.18) && quality === 'high') {
        applyQuality('med');
      }
    };
    window.requestAnimationFrame(probe);
  }

  /* Staggered card entrance as sections scroll into view. The
     hidden start state only exists under html.js-motion, so with
     JS off (or reduced motion) everything is simply visible. */
  var revealEls = document.querySelectorAll('.card,.dropzone,.sec-head');
  if (reducedMotion || !('IntersectionObserver' in window)) {
    revealEls.forEach(function (el) { el.classList.add('inview'); });
  } else {
    document.documentElement.classList.add('js-motion');
    var revealObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('inview');
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08 });
    revealEls.forEach(function (el, i) {
      el.style.transitionDelay = (Math.min(i, 3) * 60) + 'ms';
      revealObserver.observe(el);
    });
  }

  /* Animated number counter: rolls from the element's previous
     value to the new one; final value instantly when reduced. */
  var counterFrames = new WeakMap();
  window.hamoCount = function (el, value, format) {
    if (!el) return;
    format = format || function (n) { return String(Math.round(n)); };
    var from = Number(el.dataset.hamoValue);
    if (!isFinite(from)) from = 0;
    el.dataset.hamoValue = value;
    if (counterFrames.has(el)) {
      cancelAnimationFrame(counterFrames.get(el));
      counterFrames.delete(el);
    }
    if (reducedMotion || from === value) {
      el.textContent = format(value);
      return;
    }
    var start = null;
    var frame = function (ts) {
      if (!start) start = ts;
      var t = Math.min(1, (ts - start) / 600);
      var eased = 1 - Math.pow(1 - t, 3);
      el.textContent = format(from + (value - from) * eased);
      if (t < 1) {
        counterFrames.set(el, requestAnimationFrame(frame));
      } else {
        counterFrames.delete(el);
        el.textContent = format(value);
      }
    };
    counterFrames.set(el, requestAnimationFrame(frame));
  };

  /* Section transition (slide + fade) for nav/month jumps. */
  window.hamoTransition = function (el) {
    if (!el || reducedMotion) return;
    el.classList.remove('section-in');
    void el.offsetWidth;
    el.classList.add('section-in');
  };
  document.querySelectorAll('a[href^="#"]').forEach(function (a) {
    a.addEventListener('click', function () {
      var id = a.getAttribute('href').slice(1);
      var target = id && document.getElementById(id);
      if (target) {
        window.hamoTransition(
          target.closest('section') || target);
      }
    });
  });

  /* Loading dots inside a container, only while work runs. */
  window.hamoLoading = function (el, show) {
    if (!el) return;
    var dots = el.querySelector('.hamo-loading');
    if (show) {
      if (!dots) {
        dots = document.createElement('span');
        dots.className = 'hamo-loading';
        dots.setAttribute('aria-hidden', 'true');
        dots.innerHTML = '<i></i><i></i><i></i>';
        el.appendChild(dots);
      }
      dots.hidden = false;
    } else if (dots) {
      dots.hidden = true;
    }
  };

  /* ---- Prompt 4: luxury micro-details ---- */

  /* Elegant classified toast: success / error / info medallion.
     Error wording wins so a failed save never reads as success. */
  window.hamoToastKind = function (msg) {
    var errors = ['تعذر', 'تعذّر', 'غير صحيح', 'انتهت', 'انتهى', 'مقفل',
      'لا يوجد', 'اكتب', 'أدخل', 'انتظر', 'الحد الأقصى', 'محاولات',
      'لم تُ', 'فشل', 'خطأ', 'ممتلئة', 'على الأقل', 'أولاً', 'مش نسخة',
      'ما لقيناش', 'وصلت للحد'];
    var successes = ['✓', '✅', 'تم ', 'تمت', 'اتسجل', 'اتحفظ', 'اتضافت',
      'اتحذفت', 'نجاح', 'نزلت', 'نزل ملف', 'خلص'];
    var i;
    for (i = 0; i < errors.length; i++) {
      if (msg.indexOf(errors[i]) !== -1) return 'error';
    }
    for (i = 0; i < successes.length; i++) {
      if (msg.indexOf(successes[i]) !== -1) return 'success';
    }
    return 'info';
  };
  var baseToast = window.hamoToast;
  window.hamoToast = function (msg, kind) {
    var k = kind || window.hamoToastKind(msg);
    if (toastEl) {
      toastEl.dataset.kind = k;
      toastEl.setAttribute('role', k === 'error' ? 'alert' : 'status');
      toastEl.setAttribute('aria-live',
        k === 'error' ? 'assertive' : 'polite');
    }
    baseToast((k === 'error' ? 'خطأ: '
      : k === 'success' ? 'نجاح: ' : '') + msg);
  };

  /* Glass confirmation dialog (replaces window.confirm): same
     yes/no semantics, warm glass panel, Esc/backdrop = cancel,
     focus returns to the button that opened it. */
  window.hamoConfirm = function (title, msg, okText, safe) {
    return new Promise(function (resolve) {
      var backdrop = document.getElementById('hamoDialog');
      if (!backdrop) { resolve(window.confirm(msg)); return; }
      var titleEl = document.getElementById('hamoDialogTitle');
      var msgEl = document.getElementById('hamoDialogMsg');
      var okBtn = document.getElementById('hamoDialogOk');
      var cancelBtn = document.getElementById('hamoDialogCancel');
      var opener = document.activeElement;
      titleEl.textContent = title;
      msgEl.textContent = msg;
      okBtn.textContent = okText || 'تأكيد';
      okBtn.classList.toggle('safe', !!safe);
      backdrop.hidden = false;
      cancelBtn.focus();
      function done(value) {
        backdrop.hidden = true;
        okBtn.onclick = null;
        cancelBtn.onclick = null;
        backdrop.onclick = null;
        document.removeEventListener('keydown', onKey, true);
        if (opener && opener.focus) opener.focus();
        resolve(value);
      }
      function onKey(e) {
        if (e.key === 'Escape') { e.preventDefault(); done(false); }
        if (e.key === 'Tab') {
          var f = [cancelBtn, okBtn].filter(function (b) {
            return b && !b.disabled && b.offsetParent !== null;
          });
          if (!f.length) return;
          var first = f[0], last = f[f.length - 1];
          if (e.shiftKey && document.activeElement === first) {
            e.preventDefault(); last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault(); first.focus();
          }
        }
      }
      okBtn.onclick = function () { done(true); };
      cancelBtn.onclick = function () { done(false); };
      backdrop.onclick = function (e) {
        if (e.target === backdrop) done(false);
      };
      document.addEventListener('keydown', onKey, true);
    });
  };

  /* Elegant splash: once per session, tap or ~1.5s to enter.
     The inline guard in the page hides it before first paint on
     repeat views within the same session. */
  var splash = document.getElementById('hamoSplash');
  if (splash && !splash.hidden) {
    var splashDone = false;
    var dismissSplash = function () {
      if (splashDone) return;
      splashDone = true;
      try { sessionStorage.setItem('hamoSplashSeen', '1'); } catch (e) {}
      splash.classList.add('hide');
      setTimeout(function () { splash.remove(); },
        reducedMotion ? 0 : 400);
    };
    splash.addEventListener('click', dismissSplash);
    splash.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
        e.preventDefault(); dismissSplash();
      }
    });
    setTimeout(dismissSplash, reducedMotion ? 500 : 1500);
  } else if (splash) {
    splash.remove();
  }

  /* Floating action: scroll to its section (and focus a field),
     or trigger the page's own add button. */
  var fab = document.getElementById('hamoFab');
  if (fab) {
    fab.addEventListener('click', function () {
      var clickId = fab.dataset.click;
      if (clickId) {
        var targetBtn = document.getElementById(clickId);
        if (targetBtn) { targetBtn.click(); return; }
      }
      var target = document.getElementById(fab.dataset.target || '');
      if (target) {
        target.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth',
          block: 'start' });
        if (window.hamoTransition) window.hamoTransition(target);
      }
      var focusEl = document.getElementById(fab.dataset.focus || '');
      if (focusEl) {
        setTimeout(function () { focusEl.focus({ preventScroll: true }); },
          reducedMotion ? 0 : 550);
      }
    });
  }

  /* ---- Prompt 13: privacy + optional PIN lock (off by default).
     The PIN itself is never stored: only a random salt and a
     PBKDF2-HMAC-SHA-256 hash in localStorage. Honest limit: web
     protection is weaker than Android — anyone with this browser
     profile can clear site data or inspect localStorage, and the
     data itself is not encrypted. The lock is a gate, not a safe.
     Wrong-attempt waiting counts only while the page is open
     (monotonic clock + checkpointed remaining), so changing the
     device clock cannot shorten it and reloading resumes it. ---- */
  var privacySection = document.getElementById('privacy');
  if (privacySection) {
    var PRIV_APP = privacySection.getAttribute('data-privacy-app') || 'app';
    var PRIV_NAME = privacySection.getAttribute('data-privacy-name') || '';
    var PRIV_KEY = 'hamo-privacy-' + PRIV_APP + '-v1';
    var PRIV_ITERATIONS = 210000;
    var PRIV_MAX_ATTEMPTS = 5;
    var privUnlocked = false;
    var privBusy = false;
    var privHiddenAt = 0;
    var privLockEndsAt = 0; // performance.now() deadline, page-open only
    var $p = function (id) { return document.getElementById(id); };

    var privRecord = function () {
      try {
        var rec = JSON.parse(localStorage.getItem(PRIV_KEY) || 'null');
        if (rec && rec.enabled && rec.salt && rec.hash) return rec;
      } catch (e) { }
      return null;
    };
    var privSave = function (rec) {
      try {
        if (rec) localStorage.setItem(PRIV_KEY, JSON.stringify(rec));
        else localStorage.removeItem(PRIV_KEY);
        return true;
      } catch (e) { return false; }
    };
    var privNormalize = function (s) {
      var out = '';
      s = String(s == null ? '' : s);
      for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        if (c >= 0x660 && c <= 0x669) c = 48 + c - 0x660;
        else if (c >= 0x6F0 && c <= 0x6F9) c = 48 + c - 0x6F0;
        var ch = String.fromCharCode(c);
        if (/\s/.test(ch)) continue;
        if (ch < '0' || ch > '9') return '';
        out += ch;
      }
      return out;
    };
    var privWeak = function (pin) {
      if (pin.length < 4 || pin.length > 8) return true;
      var same = true, up = true, down = true;
      for (var i = 1; i < pin.length; i++) {
        var d = pin.charCodeAt(i) - pin.charCodeAt(i - 1);
        if (d !== 0) same = false;
        if (d !== 1) up = false;
        if (d !== -1) down = false;
      }
      return same || up || down;
    };
    var privHex = function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf),
        function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    };
    var privFromHex = function (hex) {
      var out = new Uint8Array(hex.length / 2);
      for (var i = 0; i < out.length; i++) {
        out[i] = parseInt(hex.substr(i * 2, 2), 16);
      }
      return out;
    };
    var privHash = function (pin, saltHex, iterations) {
      if (!window.crypto || !crypto.subtle || !crypto.getRandomValues) {
        return Promise.reject(new Error('no-webcrypto'));
      }
      return crypto.subtle.importKey('raw',
          new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits'])
        .then(function (key) {
          return crypto.subtle.deriveBits({
            name: 'PBKDF2', salt: privFromHex(saltHex),
            iterations: iterations, hash: 'SHA-256'
          }, key, 256);
        }).then(privHex);
    };
    var privVerify = function (pin) {
      var rec = privRecord();
      if (!rec) return Promise.resolve(false);
      return privHash(privNormalize(pin), rec.salt,
          rec.iterations || PRIV_ITERATIONS).then(function (hash) {
        var diff = hash.length ^ rec.hash.length;
        for (var i = 0; i < Math.min(hash.length, rec.hash.length); i++) {
          diff |= hash.charCodeAt(i) ^ rec.hash.charCodeAt(i);
        }
        return diff === 0;
      }).catch(function () { return false; });
    };
    var privDuration = function (level) {
      return level <= 0 ? 60000 : (level === 1 ? 300000 : 900000);
    };
    var privRemaining = function () {
      var rec = privRecord();
      if (!rec) return 0;
      if (privLockEndsAt > 0) {
        return Math.max(0, privLockEndsAt - performance.now());
      }
      return Math.min(900000, Math.max(0, rec.remainingMs || 0));
    };
    var privCheckpoint = function () {
      var rec = privRecord();
      if (!rec) return;
      rec.remainingMs = Math.round(privRemaining());
      if (rec.remainingMs <= 0) privLockEndsAt = 0;
      privSave(rec);
    };
    var privRegisterFailure = function () {
      var rec = privRecord();
      if (!rec) return 'الرقم السري غير صحيح';
      rec.fails = (rec.fails || 0) + 1;
      var msg;
      if (rec.fails >= PRIV_MAX_ATTEMPTS) {
        var ms = privDuration(rec.level || 0);
        rec.level = (rec.level || 0) + 1;
        rec.fails = 0;
        rec.remainingMs = ms;
        privLockEndsAt = performance.now() + ms;
        msg = '🔒 محاولات خاطئة كتير — الانتظار ' + (ms / 1000)
          + ' ثانية قبل محاولة جديدة';
      } else {
        msg = '❌ الرقم السري غير صحيح — باقي '
          + (PRIV_MAX_ATTEMPTS - rec.fails) + ' محاولة';
      }
      privSave(rec);
      return msg;
    };
    var privClearAttempts = function () {
      var rec = privRecord();
      if (!rec) return;
      rec.fails = 0; rec.level = 0; rec.remainingMs = 0;
      privLockEndsAt = 0;
      privSave(rec);
    };

    /* Lock overlay (built here so it covers everything, incl. tour). */
    var overlay = document.createElement('div');
    overlay.className = 'privacy-lock-overlay';
    overlay.id = 'privacyLockOverlay';
    overlay.hidden = true;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'شاشة قفل البرنامج');
    overlay.innerHTML =
      '<div class="privacy-lock-card">'
      + '<div class="privacy-lock-icon" aria-hidden="true">🔐</div>'
      + '<h2></h2>'
      + '<p>البرنامج مقفول برقم سري اخترته بنفسك. دخّله عشان تكمل.</p>'
      + '<label for="privacyUnlockPin">الرقم السري</label>'
      + '<input id="privacyUnlockPin" type="password" inputmode="numeric"'
      + ' autocomplete="current-password" maxlength="12" />'
      + '<button type="button" class="btn good" id="privacyUnlockBtn">'
      + '🔓 فتح البرنامج</button>'
      + '<p class="privacy-lock-msg" id="privacyLockMsg"'
      + ' aria-live="polite"></p>'
      + '<p class="privacy-lock-dev">المطور: محمد أسامة</p>'
      + '</div>';
    overlay.querySelector('h2').textContent = PRIV_NAME;
    document.body.appendChild(overlay);

    var privRefresh = function () {
      var enabled = !!privRecord();
      var status = $p('privacyStatus');
      if (status) status.textContent = enabled
        ? '🔐 قفل البرنامج مفعّل بالرقم السري'
        : '🔓 قفل البرنامج غير مفعّل (الافتراضي)';
      var show = function (id, on) {
        var el = $p(id); if (el) el.hidden = !on;
      };
      show('privacyEnableBtn', !enabled);
      show('privacyChangeBtn', enabled);
      show('privacyDisableBtn', enabled);
      show('privacyLockNowBtn', enabled);
      var cur = $p('privacyCurrentWrap');
      if (cur) cur.hidden = !enabled;
    };
    var privShowOverlay = function () {
      privUnlocked = false;
      document.documentElement.dataset.privacyLocked = '1';
      overlay.hidden = false;
      var rec = privRecord();
      if (rec && (rec.remainingMs || 0) > 0 && privLockEndsAt <= 0) {
        privLockEndsAt = performance.now()
          + Math.min(900000, rec.remainingMs);
      }
      var msg = $p('privacyLockMsg');
      if (msg) msg.textContent = '';
      var field = $p('privacyUnlockPin');
      if (field) { field.value = ''; field.focus(); }
    };
    var privHideOverlay = function () {
      privUnlocked = true;
      delete document.documentElement.dataset.privacyLocked;
      overlay.hidden = true;
      var field = $p('privacyUnlockPin');
      if (field) field.value = '';
      privRefresh();
    };
    var privToast = function (msg) {
      if (window.hamoToast) window.hamoToast(msg);
      var status = $p('privacyStatus');
      if (status && !privRecord()) privRefresh();
    };

    var privTryUnlock = function () {
      if (privBusy) return;
      var remaining = privRemaining();
      var msg = $p('privacyLockMsg');
      if (remaining > 0) {
        if (msg) msg.textContent = '🔒 استنى '
          + Math.ceil(remaining / 1000)
          + ' ثانية قبل محاولة جديدة بالرقم السري';
        return;
      }
      privBusy = true;
      privVerify($p('privacyUnlockPin').value).then(function (ok) {
        privBusy = false;
        if (ok) {
          privClearAttempts();
          privHideOverlay();
        } else {
          $p('privacyUnlockPin').value = '';
          if (msg) msg.textContent = privRegisterFailure();
        }
      });
    };
    $p('privacyUnlockBtn').addEventListener('click', privTryUnlock);
    $p('privacyUnlockPin').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') privTryUnlock();
    });
    /* Countdown + checkpoint while locked. */
    setInterval(function () {
      if (overlay.hidden) return;
      var remaining = privRemaining();
      privCheckpoint();
      var msg = $p('privacyLockMsg');
      var field = $p('privacyUnlockPin');
      if (field) field.disabled = remaining > 0;
      if (msg && remaining > 0) {
        msg.textContent = '🔒 محاولات خاطئة كتير — استنى '
          + Math.ceil(remaining / 1000)
          + ' ثانية قبل ما تحاول تاني بالرقم السري';
      } else if (msg && msg.textContent.indexOf('🔒 محاولات') === 0) {
        msg.textContent = 'تقدر تحاول دلوقتي';
      }
    }, 500);

    var privSetPin = function (change) {
      if (privBusy) return;
      var a = privNormalize($p('privacyPinNew').value);
      var b = privNormalize($p('privacyPinConfirm').value);
      if (a.length < 4 || a.length > 8) {
        privToast('الرقم السري لازم يكون من ٤ إلى ٨ أرقام'); return;
      }
      if (privWeak(a)) {
        privToast('الرقم ده سهل التخمين — اختار رقماً مش تسلسلاً ولا مكرراً');
        return;
      }
      if (a !== b) {
        privToast('الرقمان مش زي بعض — كرر نفس الرقم'); return;
      }
      privBusy = true;
      var currentOk = change
        ? privVerify($p('privacyPinCurrent').value)
        : Promise.resolve(true);
      currentOk.then(function (ok) {
        if (!ok) {
          privBusy = false;
          privToast(privRegisterFailure());
          return null;
        }
        var saltBytes = new Uint8Array(16);
        crypto.getRandomValues(saltBytes);
        var salt = privHex(saltBytes.buffer);
        return privHash(a, salt, PRIV_ITERATIONS).then(function (hash) {
          return { salt: salt, hash: hash };
        });
      }).then(function (made) {
        privBusy = false;
        if (!made) return;
        var rec = { v: 1, enabled: true, salt: made.salt,
          hash: made.hash, iterations: PRIV_ITERATIONS,
          fails: 0, level: 0, remainingMs: 0 };
        if (!privSave(rec)) {
          privToast('تعذر حفظ القفل في المتصفح، حاول تاني'); return;
        }
        privUnlocked = true;
        $p('privacyPinNew').value = '';
        $p('privacyPinConfirm').value = '';
        if ($p('privacyPinCurrent')) $p('privacyPinCurrent').value = '';
        privRefresh();
        privToast(change ? '🔐 اتغيّر الرقم السري'
          : '🔐 اتفعّل قفل البرنامج — هيطلب الرقم عند فتحه من جديد');
      }).catch(function () {
        privBusy = false;
        privToast('المتصفح ده مش بيدعم التشفير اللازم للقفل '
          + '(WebCrypto) — جرّب متصفحاً حديثاً أو نسخة الأندرويد');
      });
    };
    $p('privacyEnableBtn').addEventListener('click', function () {
      privSetPin(false);
    });
    $p('privacyChangeBtn').addEventListener('click', function () {
      privSetPin(true);
    });
    $p('privacyDisableBtn').addEventListener('click', function () {
      if (privBusy) return;
      privBusy = true;
      privVerify($p('privacyPinCurrent').value).then(function (ok) {
        privBusy = false;
        if (!ok) { privToast(privRegisterFailure()); return; }
        privSave(null);
        privLockEndsAt = 0;
        privUnlocked = false;
        $p('privacyPinCurrent').value = '';
        privRefresh();
        privToast('🔓 اتقفل قفل البرنامج');
      });
    });
    $p('privacyLockNowBtn').addEventListener('click', function () {
      if (privRecord()) privShowOverlay();
    });

    /* Blur while the tab is hidden; re-lock after 5 hidden minutes. */
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        document.documentElement.classList.add('privacy-blurred');
        privHiddenAt = Date.now();
        privCheckpoint();
      } else {
        document.documentElement.classList.remove('privacy-blurred');
        if (privRecord() && privUnlocked && privHiddenAt > 0
            && Date.now() - privHiddenAt > 5 * 60 * 1000) {
          privShowOverlay();
        }
        privHiddenAt = 0;
      }
    });
    window.addEventListener('beforeunload', privCheckpoint);
    window.addEventListener('storage', function (e) {
      if (e.key !== PRIV_KEY) return;
      if (!privRecord() && !overlay.hidden) privHideOverlay();
      privRefresh();
    });

    privRefresh();
    if (privRecord()) privShowOverlay();
    else delete document.documentElement.dataset.privacyLocked;
  }



  /* ---- Prompt 17: deeper customization ----
     Warm accent palette (contrast-audited AA in dark/light, high
     contrast wins), code/CSS-drawn warm backgrounds, and home
     section reorder/hide. Local only (localStorage), included in
     the backup as appearance.customize with no secrets. Essential
     sections can move but never hide, so no function loses its
     only entry point. */
  var ACCENT_NAMES = ['دهبي (الافتراضي)', 'عنبري', 'طيني',
    'وردي دافي', 'زيتوني', 'برقوقي'];
  var ACCENT_DARK = ['#e9b44c', '#f59e42', '#f08a5d', '#f49ac1',
    '#b7c65c', '#d8a7e8'];
  var ACCENT_LIGHT = ['#7a5514', '#8a4b08', '#9a3b14', '#9d2c5a',
    '#4a5e0e', '#6d3485'];
  var BG_NAMES = ['الافتراضية', 'ليلة عنبرية', 'قهوة دافية',
    'غروب طيني', 'زيتوني ليلي', 'برقوقي دافي'];
  var BG_DARK = [['#1a2440', '#0d1626', '#060b16'],
    ['#2b1d10', '#1c1208', '#0e0803'],
    ['#2a1a12', '#1b100b', '#0d0705'],
    ['#33201a', '#211310', '#120806'],
    ['#232a14', '#161c0c', '#0a0e05'],
    ['#2a1a30', '#1b1020', '#0d0712']];
  var BG_LIGHT = [['#f9efda', '#f3e3c2', '#ead3a8'],
    ['#fcf0d8', '#f8e5c0', '#f2d8a8'],
    ['#faeddd', '#f3e0c8', '#ead0ae'],
    ['#fdefe3', '#f9e0cc', '#f3cdb2'],
    ['#f5f2de', '#ebe8c6', '#ddd9ac'],
    ['#faf1f6', '#f3e4ee', '#e9d2e0']];

  function clampChoice(v, count) {
    v = Math.floor(Number(v) || 0);
    return v < 0 ? 0 : (v >= count ? count - 1 : v);
  }
  function sanitizeSectionOrder(saved, ids) {
    var out = [];
    (Array.isArray(saved) ? saved : []).forEach(function (id) {
      if (ids.indexOf(id) >= 0 && out.indexOf(id) < 0) out.push(id);
    });
    ids.forEach(function (id) {
      if (out.indexOf(id) < 0) out.push(id);
    });
    return out;
  }
  function sanitizeHiddenSections(saved, ids, essential) {
    var out = [];
    (Array.isArray(saved) ? saved : []).forEach(function (id) {
      var i = ids.indexOf(id);
      if (i >= 0 && !essential[i] && out.indexOf(id) < 0) {
        out.push(id);
      }
    });
    return out;
  }
  function moveSection(order, id, dir) {
    var out = order.slice();
    var i = out.indexOf(id);
    var j = i + (dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= out.length) return out;
    var tmp = out[i]; out[i] = out[j]; out[j] = tmp;
    return out;
  }
  window.hamoCustomize = {
    clampChoice: clampChoice,
    sanitizeSectionOrder: sanitizeSectionOrder,
    sanitizeHiddenSections: sanitizeHiddenSections,
    moveSection: moveSection,
    accentNames: ACCENT_NAMES, bgNames: BG_NAMES
  };

  var sectionEls = Array.prototype.slice.call(
    document.querySelectorAll('[data-p17-section]'));
  var sectionIds = sectionEls.map(function (el) {
    return el.getAttribute('data-p17-section');
  });
  var sectionEssential = sectionEls.map(function (el) {
    return el.getAttribute('data-p17-essential') === '1';
  });
  var sectionById = {};
  sectionEls.forEach(function (el) {
    sectionById[el.getAttribute('data-p17-section')] = el;
  });

  function applySections() {
    if (!sectionEls.length) return;
    var order = sanitizeSectionOrder(settings.sectionOrder,
      sectionIds);
    var hidden = sanitizeHiddenSections(settings.sectionHidden,
      sectionIds, sectionEssential);
    settings.sectionOrder = order;
    settings.sectionHidden = hidden;
    var parent = sectionEls[0].parentNode;
    order.forEach(function (id) {
      var el = sectionById[id];
      if (el && parent) parent.appendChild(el);
      if (el) el.hidden = hidden.indexOf(id) >= 0;
    });
  }

  var customizeBox = document.getElementById('customizeBox');
  if (customizeBox && sectionEls.length) {
    var pendingAccent = settings.accent;
    var pendingBg = settings.background;
    var html = '<h3 class="a11y-head">🎨 تخصيص أعمق</h3>' +
      '<p class="note a11y-note">لون مميز وخلفية دافية وترتيب ' +
      'أقسام على ذوقك. التخصيص محفوظ على جهازك بس، وبيدخل ' +
      'النسخة الاحتياطية من غير أي أسرار.' +
      (settings.contrast
        ? ' ملحوظة: التباين العالي شغال دلوقتي، فهو اللي بيحكم ' +
          'الألوان لحد ما تقفله.' : '') + '</p>' +
      '<h3 class="p17-label">معاينة حية</h3>' +
      '<div class="p17-preview" id="p17Preview" role="img">' +
      '<b id="p17PrevTitle">عنوان القسم باللون المميز</b>' +
      '<span id="p17PrevBody">نص عادي على الخلفية المختارة — ' +
      'لازم يفضل واضح ومقروء في الداكن والفاتح.</span>' +
      '<span class="p17-pill" id="p17PrevPill">زر باللون المميز</span>' +
      '</div>' +
      '<h3 class="p17-label">اللون المميز</h3>' +
      '<div class="p17-swatches" role="group" ' +
      'aria-label="اللون المميز">';
    ACCENT_NAMES.forEach(function (name, i) {
      html += '<span class="p17-cell"><button type="button" ' +
        'class="p17-swatch" data-p17-accent="' + i + '"></button>' +
        '<span>' + name + '</span></span>';
    });
    html += '</div><h3 class="p17-label">الخلفية الدافية</h3>' +
      '<div class="p17-swatches" role="group" aria-label="الخلفية">';
    BG_NAMES.forEach(function (name, i) {
      html += '<span class="p17-cell"><button type="button" ' +
        'class="p17-bgswatch" data-p17-bg="' + i + '"></button>' +
        '<span>' + name + '</span></span>';
    });
    html += '</div><div class="p17-actions">' +
      '<button type="button" class="btn" id="p17Apply">' +
      'تطبيق اللون والخلفية</button>' +
      '<button type="button" class="btn ghost" id="p17Default">' +
      'رجوع للافتراضي</button></div>' +
      '<h3 class="p17-label">ترتيب أقسام الرئيسية</h3>' +
      '<p class="note a11y-note">حرّك أي قسم لفوق أو لتحت، واخفي ' +
      'اللي مش محتاجه — بيتنفذ فوراً وبيتحفظ على جهازك. الأقسام ' +
      'الأساسية ما بتتخفيش عشان وظايفها تفضل في متناولك دايماً.</p>' +
      '<div id="p17Rows"></div>' +
      '<div class="p17-actions">' +
      '<button type="button" class="btn ghost" id="p17Restore">' +
      'استعادة الترتيب الافتراضي</button></div>';
    customizeBox.innerHTML = html;

    var preview = document.getElementById('p17Preview');
    var prevTitle = document.getElementById('p17PrevTitle');
    var prevPill = document.getElementById('p17PrevPill');
    function refreshPreview() {
      var light = settings.theme === 'light';
      var page = (light ? BG_LIGHT : BG_DARK)[pendingBg];
      var accent = (light ? ACCENT_LIGHT : ACCENT_DARK)[pendingAccent];
      preview.style.background = 'linear-gradient(180deg,' +
        page[0] + ',' + page[1] + ' 55%,' + page[2] + ')';
      preview.style.borderColor = accent;
      prevTitle.style.color = accent;
      prevPill.style.background = accent;
      prevPill.style.color = light ? '#ffffff' : '#1a1405';
      preview.setAttribute('aria-label', 'معاينة حية: اللون ' +
        ACCENT_NAMES[pendingAccent] + ' على خلفية ' +
        BG_NAMES[pendingBg]);
      customizeBox.querySelectorAll('[data-p17-accent]')
        .forEach(function (btn) {
          var i = Number(btn.getAttribute('data-p17-accent'));
          btn.style.background =
            (light ? ACCENT_LIGHT : ACCENT_DARK)[i];
          btn.classList.toggle('on', i === pendingAccent);
          btn.setAttribute('aria-pressed',
            String(i === pendingAccent));
          btn.setAttribute('aria-label', 'اللون المميز: ' +
            ACCENT_NAMES[i] + (i === pendingAccent
              ? '، المختار في المعاينة' : ''));
        });
      customizeBox.querySelectorAll('[data-p17-bg]')
        .forEach(function (btn) {
          var i = Number(btn.getAttribute('data-p17-bg'));
          var stops = (light ? BG_LIGHT : BG_DARK)[i];
          btn.style.background = 'linear-gradient(180deg,' +
            stops[0] + ',' + stops[1] + ' 55%,' + stops[2] + ')';
          btn.classList.toggle('on', i === pendingBg);
          btn.setAttribute('aria-pressed', String(i === pendingBg));
          btn.setAttribute('aria-label', 'الخلفية: ' + BG_NAMES[i] +
            (i === pendingBg ? '، المختارة في المعاينة' : ''));
        });
    }
    customizeBox.querySelectorAll('[data-p17-accent]')
      .forEach(function (btn) {
        btn.addEventListener('click', function () {
          pendingAccent =
            Number(btn.getAttribute('data-p17-accent'));
          refreshPreview();
        });
      });
    customizeBox.querySelectorAll('[data-p17-bg]')
      .forEach(function (btn) {
        btn.addEventListener('click', function () {
          pendingBg = Number(btn.getAttribute('data-p17-bg'));
          refreshPreview();
        });
      });
    document.getElementById('p17Apply')
      .addEventListener('click', function () {
        settings.accent = pendingAccent;
        settings.background = pendingBg;
        saveSettings();
        window.hamoToast('اتطبق اللون والخلفية ✓');
      });
    document.getElementById('p17Default')
      .addEventListener('click', function () {
        pendingAccent = 0;
        pendingBg = 0;
        settings.accent = 0;
        settings.background = 0;
        saveSettings();
        refreshPreview();
        window.hamoToast('رجع اللون والخلفية للافتراضي ✓');
      });
    document.addEventListener('hamo-appearance', refreshPreview);
    refreshPreview();

    var rowsBox = document.getElementById('p17Rows');
    function refreshRows(focusId, focusKind) {
      var order = sanitizeSectionOrder(settings.sectionOrder,
        sectionIds);
      var hidden = sanitizeHiddenSections(settings.sectionHidden,
        sectionIds, sectionEssential);
      rowsBox.innerHTML = '';
      order.forEach(function (id, pos) {
        var idx = sectionIds.indexOf(id);
        var el = sectionById[id];
        var label = el.getAttribute('data-p17-label') || id;
        var ess = sectionEssential[idx];
        var isHidden = hidden.indexOf(id) >= 0;
        var row = document.createElement('div');
        row.className = 'p17-row';
        var name = document.createElement('span');
        name.className = 'p17-row-name' + (isHidden ? ' dim' : '');
        name.textContent = label + (ess ? '  •  أساسي' : '') +
          (isHidden ? '  •  مخفي' : '');
        row.appendChild(name);
        function mkBtn(text, aria, disabled, fn, kind) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'p17-mini';
          b.textContent = text;
          b.setAttribute('aria-label', aria);
          b.disabled = !!disabled;
          if (fn) b.addEventListener('click', fn);
          row.appendChild(b);
          if (focusId === id && focusKind === kind) {
            setTimeout(function () { b.focus(); }, 0);
          }
          return b;
        }
        mkBtn('▲', 'نقل قسم ' + label + ' لفوق', pos === 0,
          function () {
            settings.sectionOrder = moveSection(
              sanitizeSectionOrder(settings.sectionOrder,
                sectionIds), id, -1);
            saveSettings();
            applySections();
            refreshRows(id, 'up');
          }, 'up');
        mkBtn('▼', 'نقل قسم ' + label + ' لتحت',
          pos === order.length - 1, function () {
            settings.sectionOrder = moveSection(
              sanitizeSectionOrder(settings.sectionOrder,
                sectionIds), id, 1);
            saveSettings();
            applySections();
            refreshRows(id, 'down');
          }, 'down');
        mkBtn(ess ? 'أساسي' : (isHidden ? 'إظهار' : 'إخفاء'),
          ess ? 'قسم ' + label + ' أساسي وما بيتخفيش'
            : (isHidden ? 'إظهار قسم ' + label
              : 'إخفاء قسم ' + label),
          ess, ess ? null : function () {
            var h = sanitizeHiddenSections(settings.sectionHidden,
              sectionIds, sectionEssential);
            var at = h.indexOf(id);
            if (at >= 0) h.splice(at, 1); else h.push(id);
            settings.sectionHidden = h;
            saveSettings();
            applySections();
            refreshRows(id, 'hide');
          }, 'hide');
        rowsBox.appendChild(row);
      });
    }
    refreshRows(null, null);
    document.getElementById('p17Restore')
      .addEventListener('click', function () {
        settings.sectionOrder = sectionIds.slice();
        settings.sectionHidden = [];
        saveSettings();
        applySections();
        refreshRows(null, null);
        window.hamoToast('رجع ترتيب الأقسام للافتراضي ✓');
      });
  }
  applySections();

  /* ---- Prompt 14: high contrast toggle + keyboard shortcuts ---- */
  var contrastBoxEl = document.getElementById('setContrast');
  if (contrastBoxEl) {
    contrastBoxEl.addEventListener('change', function () {
      settings.contrast = contrastBoxEl.checked;
      saveSettings();
      window.hamoToast(settings.contrast
        ? 'اتفعّل التباين العالي ✓' : 'رجع التباين العادي ✓');
    });
  }
  var shortcutsBackdrop = document.getElementById('shortcutsDialog');
  var shortcutsClose = document.getElementById('shortcutsClose');
  var shortcutsBtn = document.getElementById('shortcutsBtn');
  var shortcutsOpener = null;
  function closeShortcuts() {
    if (!shortcutsBackdrop || shortcutsBackdrop.hidden) return;
    shortcutsBackdrop.hidden = true;
    if (shortcutsOpener && shortcutsOpener.focus) {
      shortcutsOpener.focus();
    }
  }
  function openShortcuts() {
    if (!shortcutsBackdrop) return;
    shortcutsOpener = document.activeElement;
    shortcutsBackdrop.hidden = false;
    if (shortcutsClose) shortcutsClose.focus();
  }
  if (shortcutsBtn) shortcutsBtn.addEventListener('click', openShortcuts);
  if (shortcutsClose) {
    shortcutsClose.addEventListener('click', closeShortcuts);
  }
  if (shortcutsBackdrop) {
    shortcutsBackdrop.addEventListener('click', function (e) {
      if (e.target === shortcutsBackdrop) closeShortcuts();
    });
  }
  document.addEventListener('keydown', function (e) {
    if (shortcutsBackdrop && !shortcutsBackdrop.hidden) {
      if (e.key === 'Escape') { e.preventDefault(); closeShortcuts(); }
      if (e.key === 'Tab') {
        e.preventDefault();
        if (shortcutsClose) shortcutsClose.focus();
      }
      return;
    }
    var t = e.target;
    var typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' ||
      t.tagName === 'SELECT' || t.isContentEditable);
    if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '?' || e.key === '؟') {
      e.preventDefault(); openShortcuts();
    } else if (e.key === '/') {
      var search = document.getElementById('search') ||
        document.getElementById('pageSearch');
      if (search) { e.preventDefault(); search.focus(); }
    } else if (e.key === 'n' || e.key === 'N') {
      var fab = document.getElementById('hamoFab');
      if (fab) { e.preventDefault(); fab.click(); }
    }
  });
})();
