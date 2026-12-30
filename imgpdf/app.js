/* صور إلى PDF — نسخة الويب (Hamo Dev): معالجة محلية كاملة بلا رفع */
(function () {
  'use strict';

  var MAX_PAGES = 50;
  var STORE_KEY = 'hamo-imgpdf-web-v1';
  var QUALITY = {
    high: { maxDim: 2200, jpeg: 0.88 },
    medium: { maxDim: 1650, jpeg: 0.78 },
    low: { maxDim: 1100, jpeg: 0.62 }
  };

  var $ = function (id) { return document.getElementById(id); };
  var pages = []; /* {id, file, url, name, width, height, rotation} */
  var building = false;
  /* البرومبت التامن: بحث وفلاتر وترتيب عرض الصفحات (عرض بس،
     ترتيب صفحات الـPDF لا يتغير). */
  var pageFilter = 'all';
  var pageSort = 'page';

  function normalizeSearch(str) {
    return String(str == null ? '' : str)
      .replace(/[٠-٩]/g, function (c) {
        return String(c.charCodeAt(0) - 0x660);
      })
      .replace(/[۰-۹]/g, function (c) {
        return String(c.charCodeAt(0) - 0x6F0);
      })
      .toLowerCase()
      .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
      .replace(/[إأآٱ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/[ىئ]/g, 'ي')
      .replace(/ؤ/g, 'و')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function searchMatches(haystack, query) {
    var q = normalizeSearch(query);
    if (!q) return true;
    var hay = normalizeSearch(haystack);
    return q.split(' ').every(function (token) {
      return !token || hay.indexOf(token) !== -1;
    });
  }
  function pageFiltersActive() {
    return !!$('pageSearch').value.trim() || pageFilter !== 'all' ||
      pageSort !== 'page';
  }
  function clearPageFilters() {
    pageFilter = 'all';
    pageSort = 'page';
    $('pageSearch').value = '';
    render();
  }
  function syncPageChips() {
    var values = { filter: pageFilter, sort: pageSort };
    document.querySelectorAll('[data-chip-group]').forEach(function (chip) {
      chip.setAttribute('aria-pressed',
        values[chip.dataset.chipGroup] === chip.dataset.chipValue
          ? 'true' : 'false');
    });
    $('clearPageSearch').hidden = !pageFiltersActive();
  }
  var lastPdf = null; /* {blob, filename} للمشاركة */

  /* إعدادات إضافية من النسخة الموحدة (غلاف/إطار الأندرويد وترقيم
     الصفحات) تتحفظ هنا وترجع في التصدير، حتى لو الويب ما بيطبقهاش. */
  var extraSettings = { pageNumbers: false, cover: 0, frame: 0 };
  /* بيانات آخر ملف (الاسم والصفحات والحجم والتاريخ) محلياً،
     من غير الملف نفسه ولا صوره. */
  var LAST_KEY = 'hamo-imgpdf-last-v1';
  var lastMeta = null;
  try {
    var savedMeta = JSON.parse(localStorage.getItem(LAST_KEY) || 'null');
    if (savedMeta && typeof savedMeta.filename === 'string' &&
        savedMeta.filename) {
      lastMeta = {
        filename: savedMeta.filename,
        pages: Number(savedMeta.pages) || 0,
        size: Number(savedMeta.size) || 0,
        createdAt: Number(savedMeta.createdAt) || 0,
        quality: savedMeta.quality || ''
      };
    }
  } catch (e) {}
  function persistLastMeta() {
    try {
      if (lastMeta) {
        localStorage.setItem(LAST_KEY, JSON.stringify(lastMeta));
      } else {
        localStorage.removeItem(LAST_KEY);
      }
    } catch (e) {}
  }
  /* استرجاع الإعدادات */
  try {
    var saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    if (saved.quality && QUALITY[saved.quality]) $('quality').value = saved.quality;
    if (saved.pageSize === 'a4' || saved.pageSize === 'fit') $('pageSize').value = saved.pageSize;
    if (['0', '24', '48'].indexOf(String(saved.margin)) !== -1) $('margin').value = String(saved.margin);
    if (typeof saved.pageNumbers === 'boolean') {
      extraSettings.pageNumbers = saved.pageNumbers;
    }
    if (isFinite(Number(saved.cover))) {
      extraSettings.cover = Math.max(0, Math.min(8, Number(saved.cover)));
    }
    if (isFinite(Number(saved.frame))) {
      extraSettings.frame = Math.max(0, Math.min(6, Number(saved.frame)));
    }
  } catch (e) {}
  function saveSettings() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        quality: $('quality').value,
        pageSize: $('pageSize').value,
        margin: $('margin').value,
        pageNumbers: !!extraSettings.pageNumbers,
        cover: extraSettings.cover || 0,
        frame: extraSettings.frame || 0
      }));
    } catch (e) {}
    /* البرومبت الثاني عشر: نسخة تلقائية محلية بعد كل تغيير. */
    try {
      if (typeof writeAutoBackup === 'function') writeAutoBackup(true);
    } catch (e) {}
  }
  ['quality', 'pageSize', 'margin'].forEach(function (id) {
    $(id).addEventListener('change', saveSettings);
  });

  function toast(msg) { if (window.hamoToast) window.hamoToast(msg); }

  function loadImageSize(url) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        resolve({ width: img.naturalWidth, height: img.naturalHeight });
      };
      img.onerror = reject;
      img.src = url;
    });
  }

  async function addFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || [])
      .filter(function (f) { return /^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(f.name); });
    if (!files.length) {
      toast('ما لقيناش صور في اللي اخترته — اختار ملفات صور');
      return;
    }
    var room = MAX_PAGES - pages.length;
    if (room <= 0) {
      toast('وصلت للحد الأقصى ' + MAX_PAGES + ' صورة في الملف الواحد');
      return;
    }
    var trimmed = files.length > room;
    files = files.slice(0, room);
    var added = 0, failed = 0;
    for (var i = 0; i < files.length; i++) {
      var file = files[i];
      var url = URL.createObjectURL(file);
      try {
        var size = await loadImageSize(url);
        if (!size.width || !size.height) throw new Error('bad image');
        pages.push({
          id: 'p-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
          file: file, url: url, name: file.name || 'صورة',
          width: size.width, height: size.height, rotation: 0
        });
        added++;
      } catch (e) {
        URL.revokeObjectURL(url);
        failed++;
      }
    }
    render();
    if (added) toast('اتضافت ' + added + ' صورة ✓' +
      (trimmed ? ' (وصلنا لحد ' + MAX_PAGES + ' صورة)' : ''));
    if (failed) {
      toast('تعذّرت قراءة ' + failed + ' صورة — جرّب تحويلها JPG الأول');
    }
  }


  /* بطاقة البطل: الصفحات الجاهزة + الإعدادات الحالية + أشرطة من
     الصور الحقيقية المختارة (سعة، اتجاه، تدوير يدوي). */
  /* Prompt 7: digit language from appearance settings. */
  function arNum(n) {
    return Number(n).toLocaleString(
      document.documentElement.dataset.digits === 'english'
        ? 'en-US' : 'ar-EG');
  }
  document.addEventListener('hamo-appearance', function () {
    render();
  });
  function renderHero() {
    renderReport();
    var big = $('heroBig');
    if (!big) return;
    var n = pages.length;
    big.textContent = n === 0
      ? 'لسه ما اخترتش صور'
      : arNum(n) + (n === 1 ? ' صفحة جاهزة' : ' صفحات جاهزة') + ' في ملفك';
    var qText = $('quality').selectedOptions[0]
      ? $('quality').selectedOptions[0].textContent.split('—')[0].trim() : '';
    var sizeText = $('pageSize').value === 'a4' ? 'A4' : 'على مقاس الصورة';
    var marginText = $('margin').value === '0' ? 'من غير هامش'
      : $('margin').value === '48' ? 'هامش كبير' : 'هامش صغير';
    $('heroSub').textContent = (n === 0
      ? 'ابدأ من الإجراءات السريعة تحت: اختيار صور أو تصوير بالكاميرا، لحد ' +
        arNum(MAX_PAGES) + ' صورة في الملف الواحد. '
      : 'رتّب الصفحات من قسم الترتيب، وبعدين أنشئ الـPDF من إعدادات الملف. ') +
      'الجودة ' + qText + ' · مقاس الصفحة ' + sizeText + ' · ' + marginText +
      ((lastPdf || lastMeta) ? ' · آخر PDF أنشأته: ' + (lastPdf || lastMeta).filename : '');
    var portrait = 0, landscape = 0, rotated = 0;
    pages.forEach(function (p) {
      if (p.height >= p.width) portrait++; else landscape++;
      if (p.rotation) rotated++;
    });
    $('heroCapVal').textContent = arNum(n) + ' / ' + arNum(MAX_PAGES);
    $('heroOrientVal').textContent = arNum(portrait) + ' / ' + arNum(landscape);
    $('heroRotVal').textContent = arNum(rotated);
    requestAnimationFrame(function () {
      $('heroCapFill').style.width =
        (MAX_PAGES ? Math.round(n * 100 / MAX_PAGES) : 0) + '%';
      $('heroOrientFill').style.width =
        (n ? Math.round(portrait * 100 / n) : 0) + '%';
      $('heroRotFill').style.width =
        (n ? Math.round(rotated * 100 / n) : 0) + '%';
    });
  }

  /* إجراءات سريعة بأيقونات مرسومة بالكود */
  $('qaPick').addEventListener('click', function () { $('fileInput').click(); });
  $('qaCamera').addEventListener('click', function () { $('cameraInput').click(); });
  $('qaPages').addEventListener('click', function () {
    $('pages').scrollIntoView({ behavior: 'smooth' });
  });
  $('qaOpts').addEventListener('click', function () {
    $('opts').scrollIntoView({ behavior: 'smooth' });
  });
  ['quality', 'pageSize', 'margin'].forEach(function (id) {
    $(id).addEventListener('change', renderHero);
  });

  function render() {
    var grid = $('pagesGrid');
    grid.innerHTML = '';
    syncPageChips();
    var query = $('pageSearch').value.trim();
    var visible = pages.map(function (page, i) {
      return { page: page, i: i };
    }).filter(function (entry) {
      var page = entry.page;
      if (pageFilter === 'portrait' && page.height < page.width) {
        return false;
      }
      if (pageFilter === 'landscape' && page.height >= page.width) {
        return false;
      }
      if (pageFilter === 'rotated' && !page.rotation) return false;
      if (!query) return true;
      return searchMatches('صفحة ' + (entry.i + 1) + ' ' + page.name +
        ' ' + page.width + 'x' + page.height +
        (page.rotation ? ' مدوّرة ' + page.rotation : '') +
        (page.height >= page.width ? ' طولية' : ' عرضية'), query);
    }).sort(function (a, b) {
      if (pageSort === 'newest') return b.i - a.i;
      if (pageSort === 'biggest') {
        var diff = ((b.page.file && b.page.file.size) || 0) -
          ((a.page.file && a.page.file.size) || 0);
        if (diff) return diff;
      }
      if (pageSort === 'name') {
        var c = normalizeSearch(a.page.name)
          .localeCompare(normalizeSearch(b.page.name));
        if (c) return c;
      }
      return a.i - b.i;
    });
    $('pagesResultCount').textContent = pages.length
      ? 'يعرض ' + arNum(visible.length) + ' من ' + arNum(pages.length) +
        ' صورة' + (pageFiltersActive()
          ? ' — البحث والفلاتر عرض بس، ترتيب الصفحات ثابت' : '')
      : '';
    $('pagesEmpty').hidden = pages.length > 0;
    $('pagesNoMatch').hidden = !(pages.length > 0 && visible.length === 0);
    $('clearRow').hidden = pages.length === 0;
    if (pages.length && window.hamoCount) {
      window.hamoCount($('pagesCount'), pages.length, function (n) {
        return '(' + Math.round(n) + ' من ' + MAX_PAGES + ')';
      });
    } else {
      $('pagesCount').textContent = pages.length
        ? '(' + pages.length + ' من ' + MAX_PAGES + ')' : '';
      if (!pages.length) $('pagesCount').dataset.hamoValue = 0;
    }
    $('makeBtn').disabled = pages.length === 0 || building;
    renderHero();
    renderAchievements();

    visible.forEach(function (entry) {
      var page = entry.page, i = entry.i;
      var card = document.createElement('article');
      card.className = 'page-card';
      card.innerHTML =
        '<div class="thumb"><img alt="" /></div>' +
        '<div class="meta"><b></b><span></span></div>' +
        '<div class="page-actions">' +
          '<button type="button" data-act="up" aria-label="نقل الصفحة للأمام">⬆️</button>' +
          '<button type="button" data-act="down" aria-label="نقل الصفحة للخلف">⬇️</button>' +
          '<button type="button" data-act="rotate" aria-label="تدوير الصورة 90 درجة">🔄</button>' +
          '<button type="button" data-act="del" class="del" aria-label="حذف الصورة من القائمة">🗑️</button>' +
        '</div>';
      var img = card.querySelector('img');
      img.src = page.url;
      img.alt = 'معاينة الصفحة ' + (i + 1);
      img.style.transform = 'rotate(' + page.rotation + 'deg)';
      card.querySelector('.meta b').textContent = 'صفحة ' + (i + 1);
      var sizeKb = page.file && page.file.size
        ? ' · ' + (page.file.size >= 1048576
            ? (page.file.size / 1048576).toFixed(1) + ' ميجا'
            : Math.max(1, Math.round(page.file.size / 1024)) + ' كيلوبايت')
        : '';
      card.querySelector('.meta span').textContent =
        page.name + ' · ' + page.width + '×' + page.height + sizeKb +
        (page.rotation ? ' · ↻' + page.rotation + '°' : '');
      var up = card.querySelector('[data-act="up"]');
      var down = card.querySelector('[data-act="down"]');
      up.disabled = i === 0;
      down.disabled = i === pages.length - 1;
      up.addEventListener('click', function () { move(i, -1); });
      down.addEventListener('click', function () { move(i, 1); });
      card.querySelector('[data-act="rotate"]').addEventListener('click', function () {
        page.rotation = (page.rotation + 90) % 360;
        render();
      });
      card.querySelector('[data-act="del"]').addEventListener('click', function () {
        URL.revokeObjectURL(page.url);
        pages.splice(i, 1);
        render();
        toast('اتحذفت الصورة من القائمة (الأصلية على جهازك زي ما هي)');
      });
      grid.appendChild(card);
    });
  }

  function move(index, dir) {
    var target = index + dir;
    if (target < 0 || target >= pages.length) return;
    var t = pages[index];
    pages[index] = pages[target];
    pages[target] = t;
    render();
  }

  $('pickBtn').addEventListener('click', function () { $('fileInput').click(); });
  $('cameraBtn').addEventListener('click', function () { $('cameraInput').click(); });
  $('fileInput').addEventListener('change', function () {
    addFiles(this.files);
    this.value = '';
  });
  $('cameraInput').addEventListener('change', function () {
    addFiles(this.files);
    this.value = '';
  });

  var dropzone = $('dropzone');
  ['dragenter', 'dragover'].forEach(function (ev) {
    dropzone.addEventListener(ev, function (e) {
      e.preventDefault();
      dropzone.classList.add('drag');
    });
  });
  ['dragleave', 'drop'].forEach(function (ev) {
    dropzone.addEventListener(ev, function (e) {
      e.preventDefault();
      dropzone.classList.remove('drag');
    });
  });
  dropzone.addEventListener('drop', function (e) {
    if (e.dataTransfer) addFiles(e.dataTransfer.files);
  });

  $('clearBtn').addEventListener('click', async function () {
    var ok = window.hamoConfirm
      ? await window.hamoConfirm('مسح كل الصور؟',
          'تحذف كل الصور من القائمة؟ الصور الأصلية على جهازك مش هتتمس.', 'مسح الكل')
      : window.confirm('تحذف كل الصور من القائمة؟');
    if (!ok) return;
    pages.forEach(function (p) { URL.revokeObjectURL(p.url); });
    pages = [];
    render();
  });

  /* تحويل صورة واحدة لـJPEG مضغوط مع التدوير، على Canvas محلي */
  async function pageToJpeg(page, quality) {
    var bitmap = null;
    if (window.createImageBitmap) {
      try {
        bitmap = await createImageBitmap(page.file, { imageOrientation: 'from-image' });
      } catch (e) { bitmap = null; }
    }
    var source = bitmap;
    var srcW, srcH;
    if (bitmap) {
      srcW = bitmap.width; srcH = bitmap.height;
    } else {
      source = await new Promise(function (resolve, reject) {
        var img = new Image();
        img.onload = function () { resolve(img); };
        img.onerror = reject;
        img.src = page.url;
      });
      srcW = source.naturalWidth; srcH = source.naturalHeight;
    }
    var rotated = page.rotation % 180 !== 0;
    var outW0 = rotated ? srcH : srcW;
    var outH0 = rotated ? srcW : srcH;
    var scale = Math.min(1, quality.maxDim / Math.max(outW0, outH0));
    var outW = Math.max(1, Math.round(outW0 * scale));
    var outH = Math.max(1, Math.round(outH0 * scale));

    var canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);
    ctx.save();
    ctx.translate(outW / 2, outH / 2);
    ctx.rotate(page.rotation * Math.PI / 180);
    var drawW = srcW * scale, drawH = srcH * scale;
    ctx.drawImage(source, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
    if (bitmap && bitmap.close) bitmap.close();

    var blob = await new Promise(function (resolve) {
      canvas.toBlob(resolve, 'image/jpeg', quality.jpeg);
    });
    if (!blob) throw new Error('encode failed');
    var bytes = new Uint8Array(await blob.arrayBuffer());
    return { jpeg: bytes, imgW: outW, imgH: outH };
  }

  function layoutPage(imgW, imgH) {
    var mode = $('pageSize').value;
    var margin = Number($('margin').value) || 0;
    if (mode === 'fit') {
      var longSide = 842;
      var s = longSide / Math.max(imgW, imgH);
      var pw = Math.round(imgW * s), ph = Math.round(imgH * s);
      return { pageW: pw, pageH: ph, x: 0, y: 0, drawW: pw, drawH: ph };
    }
    var landscape = imgW > imgH;
    var pageW = landscape ? 842 : 595;
    var pageH = landscape ? 595 : 842;
    var availW = pageW - margin * 2, availH = pageH - margin * 2;
    var fit = Math.min(availW / imgW, availH / imgH);
    var drawW = imgW * fit, drawH = imgH * fit;
    return {
      pageW: pageW, pageH: pageH,
      x: (pageW - drawW) / 2, y: (pageH - drawH) / 2,
      drawW: drawW, drawH: drawH
    };
  }

  function cleanFilename() {
    var name = $('filename').value.trim()
      .replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, '-').slice(0, 80);
    if (!name) name = 'hamo-dev-pdf';
    if (!/\.pdf$/i.test(name)) name += '.pdf';
    return name;
  }

  function setProgress(done, total, text) {
    $('progressBox').hidden = false;
    $('progressText').textContent = text;
    var pct = total ? Math.round(done * 100 / total) : 0;
    $('progressFill').style.width = pct + '%';
    $('progressBox').querySelector('.progress-bar')
      .setAttribute('aria-valuenow', pct);
  }

  async function buildPdf() {
    if (building || !pages.length) return;
    building = true;
    if (window.hamoLoading) {
      window.hamoLoading($('progressBox'), true);
    }
    $('makeBtn').disabled = true;
    $('shareBtn').hidden = true;
    var quality = QUALITY[$('quality').value] || QUALITY.medium;
    try {
      var pdfPages = [];
      for (var i = 0; i < pages.length; i++) {
        setProgress(i, pages.length,
          'جارٍ تجهيز الصفحة ' + (i + 1) + ' من ' + pages.length + '…');
        var converted = await pageToJpeg(pages[i], quality);
        var layout = layoutPage(converted.imgW, converted.imgH);
        pdfPages.push(Object.assign({}, converted, layout));
        /* سيب المتصفح يتنفس بين الصفحات عشان الواجهة ما تتجمدش */
        await new Promise(function (r) { setTimeout(r, 0); });
      }
      setProgress(pages.length, pages.length, 'جارٍ تجميع ملف الـPDF…');
      var bytes = window.HamoPdf.buildPdf(pdfPages, 'Hamo Dev - Images to PDF');
      var blob = new Blob([bytes], { type: 'application/pdf' });
      var filename = cleanFilename();
      lastPdf = { blob: blob, filename: filename,
        pages: pages.length, size: blob.size,
        createdAt: Date.now(),
        quality: $('quality').selectedOptions[0]
          ? $('quality').selectedOptions[0].textContent
              .split('—')[0].trim() : '' };
      lastMeta = { filename: lastPdf.filename, pages: lastPdf.pages,
        size: lastPdf.size, createdAt: lastPdf.createdAt,
        quality: lastPdf.quality };
      persistLastMeta();
      recordPdfCreation(lastPdf.createdAt, lastPdf.pages);
      renderHero();
      renderAchievements();
      try {
        if (typeof writeAutoBackup === 'function') writeAutoBackup(true);
      } catch (e) {}

      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 120000);

      var sizeMb = (blob.size / (1024 * 1024)).toFixed(2);
      setProgress(pages.length, pages.length,
        'تم ✓ نزل ملف ' + filename + ' (' + pages.length + ' صفحة، ' +
        sizeMb + ' ميجابايت)');
      toast('تم إنشاء الـPDF وتنزيله ✓');
      maybeDoneNotify(filename, lastPdf.pages, lastPdf.size);
      /* البرومبت 19: الطباعة متاحة دايماً، مش مربوطة بدعم المشاركة */
      $('printLastBtn').hidden = false;
      $('printLastBtn').disabled = false;
      if (navigator.canShare) {
        try {
          var file = new File([blob], filename, { type: 'application/pdf' });
          if (navigator.canShare({ files: [file] })) {
            $('shareBtn').hidden = false;
            $('shareBtn').disabled = false;
          }
        } catch (e) {}
      }
    } catch (err) {
      setProgress(0, 1, 'حصلت مشكلة أثناء الإنشاء — جرّب جودة أخف أو صور أقل.');
      toast('فشل إنشاء الـPDF — جرّب جودة أخف أو قلّل عدد الصور');
    } finally {
      building = false;
      if (window.hamoLoading) {
        window.hamoLoading($('progressBox'), false);
      }
      $('makeBtn').disabled = pages.length === 0;
    }
  }

  /* البرومبت التاسع: تقارير ومشاركة أنيقة — بطاقة ملفك الحالي
     وآخر PDF من البيانات الحقيقية، بلا أسماء صور أصلية. */
  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return 'غير معروف';
    if (bytes < 1024) return arNum(bytes) + ' بايت';
    if (bytes < 1024 * 1024) {
      return arNum(Math.round(bytes / 1024)) + ' كيلوبايت';
    }
    return arNum(Math.round(bytes / (1024 * 1024) * 100) / 100) +
      ' ميجابايت';
  }
  function reportText() {
    var lines = ['📄 بطاقة ملفي — صور إلى PDF'];
    var n = pages.length;
    if (!n) {
      lines.push('لسه ما اخترتش صور للملف الحالي.');
    } else {
      var totalSize = 0;
      pages.forEach(function (p) {
        totalSize += (p.file && p.file.size) || 0;
      });
      var qText = $('quality').selectedOptions[0]
        ? $('quality').selectedOptions[0].textContent
            .split('—')[0].trim() : '';
      var sizeText = $('pageSize').value === 'a4'
        ? 'A4' : 'على مقاس الصورة';
      lines.push('🖼️ صور مختارة: ' + arNum(n) +
        '  ·  صفحات الملف: ' + arNum(n));
      lines.push('⚙️ الجودة: ' + qText + '  ·  مقاس الصفحة: ' +
        sizeText + '  ·  حجم الصور الأصلية: ' +
        formatBytes(totalSize));
    }
    var meta = lastPdf || lastMeta;
    if (meta) {
      lines.push('🏆 آخر إنجاز: ' + meta.filename);
      lines.push('📑 صفحاته: ' + arNum(meta.pages || 0) +
        '  ·  حجمه: ' + formatBytes(meta.size) +
        (meta.quality ? '  ·  الجودة: ' + meta.quality : ''));
      if (meta.createdAt) {
        lines.push('🗓️ اتعمل: ' + new Date(meta.createdAt)
          .toLocaleString('ar-EG',
            { dateStyle: 'long', timeStyle: 'short' }));
      }
    } else if (n) {
      lines.push('جاهز تنشئ ملفك من ' + arNum(n) + ' صفحة.');
    }
    lines.push('المطور: محمد أسامة • Hamo Dev');
    return lines.join('\n');
  }
  function renderReport() {
    var el = $('reportPreview');
    if (el) el.textContent = reportText();
  }
  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
  }
  $('shareReportTextBtn').addEventListener('click', async function () {
    var text = reportText();
    if (navigator.share) {
      try {
        await navigator.share({ title: 'بطاقة ملفي', text: text });
        return;
      } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(text);
      toast('اتنسخ ملخص الملف ✓ الصقه في أي مكان');
    } catch (e) { toast('تعذّرت المشاركة على جهازك'); }
  });
  $('copyReportBtn').addEventListener('click', async function () {
    try {
      await navigator.clipboard.writeText(reportText());
      toast('اتنسخ ملخص الملف ✅');
    } catch (e) { toast('تعذر النسخ'); }
  });
  function reportImageBlob() {
    return new Promise(function (resolve) {
      var canvas = document.createElement('canvas');
      canvas.width = 1080; canvas.height = 1350;
      var ctx = canvas.getContext('2d');
      var grad = ctx.createLinearGradient(0, 0, 0, 1350);
      grad.addColorStop(0, '#1b1408');
      grad.addColorStop(1, '#0a1428');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1080, 1350);
      ctx.strokeStyle = '#e9b44c';
      ctx.lineWidth = 6;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(36, 36, 1008, 1278, 48);
      else ctx.rect(36, 36, 1008, 1278);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.direction = 'rtl';
      var lines = reportText().split('\n');
      var y = 230;
      lines.forEach(function (line, i) {
        if (i === 0) {
          ctx.fillStyle = '#e9b44c';
          ctx.font = '900 64px Cairo, sans-serif';
          y += 30;
        } else if (line.indexOf('🏆') === 0) {
          ctx.fillStyle = '#ffffff';
          ctx.font = '900 54px Cairo, sans-serif';
          y += 44;
          while (ctx.measureText(line).width > 920 &&
              line.length > 4) {
            line = line.slice(0, -2) + '…';
          }
        } else if (i === lines.length - 1) {
          ctx.fillStyle = '#9fb3c8';
          ctx.font = '600 40px Cairo, sans-serif';
          y = 1240;
        } else {
          ctx.fillStyle = '#f1f5f9';
          ctx.font = '600 46px Cairo, sans-serif';
          y += 34;
        }
        ctx.fillText(line, 540, y);
        y += parseInt(ctx.font, 10) * 1.15;
      });
      canvas.toBlob(resolve, 'image/png');
    });
  }
  $('shareReportImgBtn').addEventListener('click', async function () {
    var blob = await reportImageBlob();
    if (!blob) { toast('تعذّر إنشاء الصورة'); return; }
    var name = 'hamo-imgpdf-card.png';
    var file = null;
    try { file = new File([blob], name, { type: 'image/png' }); }
    catch (e) { }
    if (file && navigator.canShare &&
        navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file],
          title: 'بطاقة ملفي', text: reportText() });
        return;
      } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    downloadBlob(blob, name);
    toast('نزلت بطاقة ملفك ✓ شاركها من ملفاتك');
  });


  /* البرومبت 19: طباعة ومشاركة أجمل — معاينة قبل طباعة/
     مشاركة آخر PDF أو ملخصه، مسارات الملفات بره دايماً
     واسم آخر ملف بره الملخص إلا باختيار صريح لكل تقرير،
     وترتيب الصفحات ما بيتلمسش. مش مقفول ورا الاشتراك. */
  var summaryIncludeName = false;
  var printPreviewMode = 'summary-print';
  function summaryDateLabel() {
    return new Date().toLocaleDateString('ar-EG',
      { day: 'numeric', month: 'long', year: 'numeric' });
  }
  function summaryHasData() {
    return pages.length > 0 || !!(lastPdf || lastMeta);
  }
  function summaryIncludedText(includeName) {
    return 'اللي هيظهر في الملخص: عدد الصور والصفحات ' +
      'والجودة ومقاس الصفحة، وعدد صفحات آخر ملف وحجمه ' +
      'وتاريخ إنشائه' +
      (includeName
        ? ' واسم آخر ملف لأنك اخترت تضمينه.'
        : '. اسم آخر ملف مش هيظهر إلا لو اخترت تضمينه ' +
          'في المعاينة.') +
      ' مسارات الملفات وأسماء صورك الأصلية مش بتظهر أبداً.';
  }
  function summaryPdfLines(includeName) {
    var lines = ['ملخص ملفي — صور إلى PDF',
      'اتعمل في ' + summaryDateLabel()];
    if (!summaryHasData()) {
      lines.push('لسه ما اخترتش صور ومفيش ملف PDF اتعمل، ' +
        'فمفيش ملخص يتطبع أو يتشارك.');
      lines.push('المطور: محمد أسامة • Hamo Dev');
      return lines;
    }
    var n = pages.length;
    if (n) {
      var totalSize = 0;
      pages.forEach(function (p) {
        totalSize += (p.file && p.file.size) || 0;
      });
      var qText = $('quality').selectedOptions[0]
        ? $('quality').selectedOptions[0].textContent
            .split('—')[0].trim() : '';
      var sizeText = $('pageSize').value === 'a4'
        ? 'A4' : 'على مقاس الصورة';
      lines.push('صور مختارة: ' + arNum(n) +
        '  ·  صفحات الملف: ' + arNum(n));
      lines.push('الجودة: ' + qText + '  ·  مقاس الصفحة: ' +
        sizeText + '  ·  حجم الصور الأصلية: ' +
        formatBytes(totalSize));
    } else {
      lines.push('لسه ما اخترتش صور للملف الحالي.');
    }
    var meta = lastPdf || lastMeta;
    if (meta) {
      lines.push(includeName
        ? 'آخر ملف: ' + meta.filename
        : 'آخر ملف أنشأته جاهز (اسمه مش معروض باختيارك).');
      lines.push('صفحاته: ' + arNum(meta.pages || 0) +
        '  ·  حجمه: ' + formatBytes(meta.size) +
        (meta.quality ? '  ·  الجودة: ' + meta.quality : ''));
      if (meta.createdAt) {
        lines.push('اتعمل: ' + new Date(meta.createdAt)
          .toLocaleString('ar-EG',
            { dateStyle: 'long', timeStyle: 'short' }));
      }
    } else if (n) {
      lines.push('جاهز تنشئ ملفك من ' + arNum(n) + ' صفحة.');
    }
    lines.push('المطور: محمد أسامة • Hamo Dev');
    return lines;
  }
  function lastPdfPreviewText() {
    var meta = lastPdf || lastMeta;
    if (!meta) return 'لسه مفيش ملف PDF.';
    var lines = [meta.filename,
      'الصفحات: ' + arNum(meta.pages || 0),
      'الحجم: ' + formatBytes(meta.size)];
    if (meta.createdAt) {
      lines.push('اتعمل: ' + new Date(meta.createdAt)
        .toLocaleString('ar-EG',
          { dateStyle: 'long', timeStyle: 'short' }));
    }
    lines.push('المطور: محمد أسامة • Hamo Dev');
    return lines.join('\n');
  }
  function refreshPrintPreview() {
    var isSummary = printPreviewMode.indexOf('summary') === 0;
    var empty = isSummary ? !summaryHasData() : !lastPdf;
    $('printPreviewText').textContent = isSummary
      ? summaryPdfLines(summaryIncludeName).join('\n')
      : lastPdfPreviewText();
    $('printPreviewIncluded').textContent = isSummary
      ? summaryIncludedText(summaryIncludeName) +
        ' مفيش حاجة هتتبعت لأي مكان إلا لما تختار وجهة ' +
        'بنفسك في نافذة النظام.'
      : 'اللي هيحصل: الملف نفسه بصفحاته وبنفس ترتيبها ' +
        'هيروح لنافذة النظام وانت اللي تختار الوجهة. ' +
        'مسار الملف على جهازك مش هيظهر، ومفيش حاجة ' +
        'هتتبعت قبل اختيارك.';
    var inc = $('printIncluded');
    if (inc) {
      inc.textContent = summaryIncludedText(summaryIncludeName);
    }
    $('printPreviewNameWrap').hidden = !isSummary;
    var go = $('printPreviewGo');
    go.disabled = empty;
    go.setAttribute('aria-disabled', empty ? 'true' : 'false');
    $('printPreviewName').disabled =
      empty || !(lastPdf || lastMeta);
  }
  function openPrintPreview(mode) {
    printPreviewMode = mode;
    var forPrint = /print$/.test(mode);
    $('printPreviewTitle').textContent =
      (mode.indexOf('summary') === 0
        ? '🖨️ معاينة الملخص قبل '
        : '📄 معاينة آخر ملف قبل ') +
      (forPrint ? 'الطباعة' : 'المشاركة');
    $('printPreviewGo').textContent =
      forPrint ? '🖨️ طباعة' : '📄 مشاركة';
    $('printPreviewName').checked = summaryIncludeName;
    refreshPrintPreview();
    $('printPreviewDialog').hidden = false;
    $('printPreviewGo').focus();
  }
  function closePrintPreview() {
    $('printPreviewDialog').hidden = true;
  }
  if ($('printIncluded')) {
    $('printIncluded').textContent = summaryIncludedText(summaryIncludeName);
  }
  $('printPreviewBtn').addEventListener('click', function () {
    openPrintPreview('summary-print');
  });
  $('sharePdfReportBtn').addEventListener('click', function () {
    openPrintPreview('summary-share');
  });
  $('printPreviewCancel').addEventListener('click',
    closePrintPreview);
  $('printPreviewName').addEventListener('change', function (e) {
    summaryIncludeName = !!e.target.checked;
    refreshPrintPreview();
  });
  $('printPreviewDialog').addEventListener('click', function (e) {
    if (e.target === this) closePrintPreview();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' &&
        !$('printPreviewDialog').hidden) closePrintPreview();
  });
  function fillPrintSheet(lines, title) {
    var sheet = $('printSheet');
    sheet.textContent = '';
    var head = document.createElement('div');
    head.className = 'print-head';
    var h = document.createElement('h1');
    h.textContent = title;
    var sub = document.createElement('p');
    sub.textContent = summaryDateLabel() +
      '  •  المطور: محمد أسامة';
    head.appendChild(h);
    head.appendChild(sub);
    sheet.appendChild(head);
    lines.forEach(function (line, i) {
      var p = document.createElement('p');
      p.className = 'print-line' + (i === 0 ? ' print-title' : '');
      p.textContent = line;
      sheet.appendChild(p);
    });
    var foot = document.createElement('p');
    foot.className = 'print-foot';
    foot.textContent = 'المطور: محمد أسامة • Hamo Dev';
    sheet.appendChild(foot);
  }
  function summaryPdfBlob() {
    var lines = summaryPdfLines(summaryIncludeName);
    var perPage = 32;
    var pageCount = Math.max(1, Math.ceil(lines.length / perPage));
    var jobs = [];
    for (var pg = 0; pg < pageCount; pg++) {
      jobs.push((function (page) {
        return new Promise(function (resolve) {
          var canvas = document.createElement('canvas');
          canvas.width = 1240; canvas.height = 1754;
          var ctx = canvas.getContext('2d');
          var hc = document.documentElement
            .getAttribute('data-contrast') === 'high';
          ctx.fillStyle = hc ? '#ffffff' : '#fff8ec';
          ctx.fillRect(0, 0, 1240, 1754);
          ctx.fillStyle = hc ? '#000000' : '#1b1408';
          ctx.fillRect(0, 0, 1240, 192);
          ctx.fillStyle = hc ? '#000000' : '#b97f26';
          ctx.fillRect(0, 192, 1240, 8);
          ctx.direction = 'rtl';
          ctx.textAlign = 'right';
          ctx.fillStyle = hc ? '#ffffff' : '#e9b44c';
          ctx.font = '900 44px Cairo, sans-serif';
          ctx.fillText('صور إلى PDF — ملخص ملفي', 1140, 88);
          ctx.font = '600 27px Cairo, sans-serif';
          ctx.fillStyle = hc ? '#ffffff' : '#f3e3c2';
          ctx.fillText(summaryDateLabel() +
            '  •  المطور: محمد أسامة', 1140, 142);
          var y = 276;
          lines.slice(page * perPage, (page + 1) * perPage)
            .forEach(function (line, i) {
              var head = (page * perPage + i) === 0;
              ctx.fillStyle = hc ? '#000000'
                : (head ? '#8a5a12' : '#2a1d0e');
              ctx.font = (head ? '900 34px' : '600 30px') +
                ' Cairo, sans-serif';
              var text = line;
              while (ctx.measureText(text).width > 1040 &&
                  text.length > 4) {
                text = text.slice(0, -2) + '…';
              }
              ctx.fillText(text, 1140, y);
              y += 44;
            });
          ctx.textAlign = 'center';
          ctx.fillStyle = hc ? '#000000' : '#2a1d0e';
          ctx.font = '600 25px Cairo, sans-serif';
          ctx.fillText('صفحة ' + arNum(page + 1) + ' من ' +
            arNum(pageCount) +
            '  •  المطور: محمد أسامة • Hamo Dev', 620, 1692);
          canvas.toBlob(function (blob) {
            blob.arrayBuffer().then(function (buf) {
              resolve({ jpeg: new Uint8Array(buf),
                imgW: 1240, imgH: 1754, pageW: 595, pageH: 842,
                x: 0, y: 0, drawW: 595, drawH: 842 });
            });
          }, 'image/jpeg', 0.92);
        });
      })(pg));
    }
    return Promise.all(jobs).then(function (pdfPages) {
      var bytes = window.HamoPdf.buildPdf(pdfPages,
        'Hamo Dev - Images to PDF Summary');
      return new Blob([bytes], { type: 'application/pdf' });
    });
  }
  function printLastPdfWeb() {
    if (!lastPdf) return;
    var url = URL.createObjectURL(lastPdf.blob);
    var frame = document.createElement('iframe');
    frame.style.display = 'none';
    frame.src = url;
    frame.onload = function () {
      try {
        frame.contentWindow.focus();
        frame.contentWindow.print();
      } catch (e) {
        window.open(url, '_blank');
      }
      setTimeout(function () {
        frame.remove();
        URL.revokeObjectURL(url);
      }, 60000);
    };
    document.body.appendChild(frame);
  }
  $('printPreviewGo').addEventListener('click', async function () {
    var mode = printPreviewMode;
    closePrintPreview();
    if (mode === 'summary-print') {
      if (!summaryHasData()) return;
      fillPrintSheet(summaryPdfLines(summaryIncludeName),
        'صور إلى PDF — ملخص ملفي');
      setTimeout(function () { window.print(); }, 60);
      return;
    }
    if (mode === 'last-print') { printLastPdfWeb(); return; }
    if (mode === 'last-share') {
      if (!lastPdf) return;
      try {
        var f = new File([lastPdf.blob], lastPdf.filename,
          { type: 'application/pdf' });
        await navigator.share({ files: [f],
          title: lastPdf.filename });
      } catch (e) { /* إلغاء المستخدم مش خطأ */ }
      return;
    }
    if (!summaryHasData()) return;
    try {
      var blob = await summaryPdfBlob();
      var name = 'hamo-imgpdf-summary.pdf';
      var file = null;
      try {
        file = new File([blob], name,
          { type: 'application/pdf' });
      } catch (e) {}
      if (file && navigator.canShare &&
          navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file],
          title: 'ملخص ملفي' });
        return;
      }
      downloadBlob(blob, name);
      toast('نزل ملخص ملفك PDF ✓ شاركه من ملفاتك');
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      toast('تعذّرت مشاركة PDF على جهازك');
    }
  });

  $('makeBtn').addEventListener('click', buildPdf);

  $('shareBtn').addEventListener('click', function () {
    if (!lastPdf) return;
    openPrintPreview('last-share');
  });
  $('printLastBtn').addEventListener('click', function () {
    if (!lastPdf) return;
    openPrintPreview('last-print');
  });

  /* البرومبت التامن: بحث فوري + شرائح فلاتر/ترتيب + مسح الكل */
  $('pageSearch').addEventListener('input', render);
  document.querySelectorAll('[data-chip-group]').forEach(function (chip) {
    chip.addEventListener('click', function () {
      if (chip.dataset.chipGroup === 'filter') {
        pageFilter = chip.dataset.chipValue;
      } else if (chip.dataset.chipGroup === 'sort') {
        pageSort = chip.dataset.chipValue;
      }
      render();
    });
  });
  $('clearPageSearch').addEventListener('click', clearPageFilters);
  $('pagesClearAll').addEventListener('click', clearPageFilters);

  /* ---- البرومبت الثامن عشر: إنجازات لطيفة وتحديات خفيفة ----
     من ملفات PDF أُنشئت فعلاً وصفحاتها بس. السجل محلي (وقت
     الإنشاء وعدد الصفحات فقط — لا صور ولا أسماء) ويبدأ من آخر
     ملف حقيقي مسجل أصلاً إن وُجد. لا عملة وهمية ولا ميزة
     مقفولة وراها، والتحديات اختيارية من غير إشعارات مزعجة
     ولا عقاب. يدخل النسخة الاحتياطية من غير أسرار؛ وعند
     الاستعادة تُنقّى القيم بحدود معقولة ويُعاد حساب التقدم
     من السجل نفسه. */
  var ACH_KEY = 'hamo-imgpdf-ach-p18';
  var ACH_KNOWN = ['files1', 'files3', 'files5', 'files10',
    'files25', 'files50', 'pages10', 'pages25', 'pages50',
    'pages100', 'pages250', 'pages500', 'days3', 'days7',
    'days14', 'days30', 'big10', 'big25', 'big50'];
  function achCleanCelebrated(list) {
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (id) {
      if (ACH_KNOWN.indexOf(id) >= 0 && out.indexOf(id) < 0) {
        out.push(id);
      }
    });
    return out;
  }
  function achSanitizeHistory(csv) {
    var now = Date.now();
    var seen = {};
    var entries = [];
    String(csv || '').split(',').forEach(function (part) {
      var kv = part.trim().split(':');
      if (kv.length !== 2) return;
      var ms = Number(kv[0]);
      var pages = Number(kv[1]);
      if (!Number.isInteger(ms) || !Number.isInteger(pages) ||
          ms < 1577836800000 || ms > now + 86400000 ||
          pages < 1 || pages > 10000) return;
      var key = ms + ':' + pages;
      if (seen[key]) return;
      seen[key] = true;
      entries.push([ms, pages]);
    });
    entries.sort(function (a, b) { return a[0] - b[0]; });
    if (entries.length > 500) {
      entries = entries.slice(entries.length - 500);
    }
    return entries.map(function (e) {
      return e[0] + ':' + e[1];
    }).join(',');
  }
  function achState() {
    var fallback = { enabled: true, challenges: true,
      celebrated: [], history: '' };
    try {
      var raw = localStorage.getItem(ACH_KEY);
      if (raw == null) {
        if (lastMeta && lastMeta.createdAt > 0 &&
            lastMeta.pages > 0) {
          fallback.history = achSanitizeHistory(
            lastMeta.createdAt + ':' + lastMeta.pages);
        }
        achSave(fallback);
        return fallback;
      }
      var saved = JSON.parse(raw);
      if (!saved || typeof saved !== 'object') return fallback;
      return {
        enabled: saved.enabled !== false,
        challenges: saved.challenges !== false,
        celebrated: achCleanCelebrated(
          Array.isArray(saved.celebrated) ? saved.celebrated
            : String(saved.celebrated || '').split(',')),
        history: achSanitizeHistory(saved.history || '')
      };
    } catch (e) { return fallback; }
  }
  function achSave(st) {
    try {
      localStorage.setItem(ACH_KEY, JSON.stringify({
        enabled: !!st.enabled, challenges: !!st.challenges,
        celebrated: achCleanCelebrated(st.celebrated),
        history: achSanitizeHistory(st.history || '')
      }));
    } catch (e) {}
  }
  function recordPdfCreation(createdMs, pageCount) {
    try {
      var st = achState();
      var before = st.history ? st.history.split(',').length : 0;
      var joined = (st.history ? st.history + ',' : '') +
        createdMs + ':' + pageCount;
      var clean = achSanitizeHistory(joined);
      var after = clean ? clean.split(',').length : 0;
      if (after <= before) {
        clean = achSanitizeHistory(joined + ',' +
          (createdMs + 1) + ':' + pageCount);
      }
      st.history = clean;
      achSave(st);
    } catch (e) {}
  }
  function achIso(ms) {
    var d = new Date(ms);
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }
  function achCompute() {
    var st = achState();
    var entries = st.history ? st.history.split(',')
      .map(function (part) {
        var kv = part.split(':');
        return { date: achIso(Number(kv[0])),
          pages: Number(kv[1]) };
      }) : [];
    var totalPages = 0;
    var biggest = 0;
    var distinct = [];
    entries.forEach(function (e) {
      totalPages += e.pages;
      if (e.pages > biggest) biggest = e.pages;
      if (distinct.indexOf(e.date) < 0) distinct.push(e.date);
    });
    var items = [];
    [[1, 'أول ملف PDF أنشأته'], [3, '3 ملفات PDF أنشأتها'],
     [5, '5 ملفات PDF أنشأتها'], [10, '10 ملفات PDF أنشأتها'],
     [25, '25 ملف PDF أنشأتها'], [50, '50 ملف PDF أنشأتها']]
      .forEach(function (pair) {
        items.push({ id: 'files' + pair[0], group: 'files',
          title: pair[1], target: pair[0],
          current: entries.length,
          date: entries.length >= pair[0]
            ? entries[pair[0] - 1].date : null });
      });
    [10, 25, 50, 100, 250, 500].forEach(function (t) {
      var when = null;
      var acc = 0;
      entries.forEach(function (e) {
        acc += e.pages;
        if (when == null && acc >= t) when = e.date;
      });
      items.push({ id: 'pages' + t, group: 'pages',
        title: t + ' صفحة في ملفاتك كلها', target: t,
        current: totalPages, date: when });
    });
    [3, 7, 14, 30].forEach(function (t) {
      items.push({ id: 'days' + t, group: 'days',
        title: 'إنشاء PDF في ' + t + ' أيام مختلفة',
        target: t, current: distinct.length,
        date: distinct.length >= t ? distinct[t - 1] : null });
    });
    [10, 25, 50].forEach(function (t) {
      var when = null;
      entries.forEach(function (e) {
        if (when == null && e.pages >= t) when = e.date;
      });
      items.push({ id: 'big' + t, group: 'big',
        title: 'ملف واحد من ' + t + ' صفحة أو أكتر',
        target: t, current: biggest, date: when });
    });
    items.forEach(function (it) {
      it.unlocked = it.current >= it.target;
      if (!it.unlocked) it.date = null;
    });
    var from = new Date();
    from.setDate(from.getDate() - 6);
    var fromIso = achIso(from.getTime());
    var todayIso = achIso(Date.now());
    var last7 = entries.filter(function (e) {
      return e.date >= fromIso && e.date <= todayIso;
    }).length;
    return { items: items, last7: last7 };
  }
  function achPrettyDate(iso) {
    try {
      var parts = iso.split('-').map(Number);
      return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]))
        .toLocaleDateString('ar-EG',
          { day: 'numeric', month: 'long', year: 'numeric',
            timeZone: 'UTC' });
    } catch (e) { return iso; }
  }
  function achRow(label, valueText, current, target, done) {
    var row = document.createElement('div');
    row.className = 'ach-row' + (done ? ' done' : '');
    var head = document.createElement('div');
    head.className = 'ach-head';
    var name = document.createElement('span');
    name.textContent = (done ? '✓ ' : '○ ') + label;
    var val = document.createElement('span');
    val.className = 'ach-val';
    val.textContent = valueText;
    head.appendChild(name);
    head.appendChild(val);
    row.appendChild(head);
    var track = document.createElement('div');
    track.className = 'ach-track';
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-label', label + ' — ' + valueText);
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', String(target));
    track.setAttribute('aria-valuenow',
      String(Math.min(current, target)));
    var fill = document.createElement('div');
    fill.className = 'ach-fill';
    fill.style.width =
      Math.round(Math.min(current, target) * 100 / target) + '%';
    track.appendChild(fill);
    row.appendChild(track);
    return row;
  }
  function achButton(label, desc, onClick) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn ghost';
    b.textContent = label;
    b.setAttribute('aria-label', desc);
    b.addEventListener('click', onClick);
    return b;
  }
  function renderAchievements() {
    var box = $('achBox');
    if (!box) return;
    var st = achState();
    box.innerHTML = '';
    if (!st.enabled) {
      var off = document.createElement('p');
      off.className = 'ach-intro';
      off.textContent = 'الإنجازات والتحديات مقفولة دلوقتي — ' +
        'ملفاتك وكل وظايف البرنامج زي ما هي، ومفيش أي ميزة ' +
        'مقفولة وراها.';
      box.appendChild(off);
      var actions0 = document.createElement('div');
      actions0.className = 'ach-actions';
      actions0.appendChild(achButton('إظهار الإنجازات والتحديات',
        'إظهار قسم الإنجازات والتحديات الخفيفة', function () {
          var next = achState();
          next.enabled = true;
          achSave(next);
          renderAchievements();
        }));
      box.appendChild(actions0);
      return;
    }
    var data = achCompute();
    var fresh = data.items.filter(function (it) {
      return it.unlocked &&
        st.celebrated.indexOf(it.id) < 0;
    });
    var section = document.getElementById('achievements');
    var visible = section && !section.hidden &&
      !document.documentElement.dataset.privacyLocked;
    if (fresh.length && visible) {
      st.celebrated = achCleanCelebrated(
        st.celebrated.concat(fresh.map(function (it) {
          return it.id;
        })));
      achSave(st);
      var banner = document.createElement('p');
      banner.className = 'ach-banner';
      banner.setAttribute('role', 'status');
      banner.textContent = '🎉 إنجاز جديد من ملفاتك الحقيقية: ' +
        fresh.map(function (it) { return it.title; }).join('، ') +
        ' — أحسنت، على مهلك ومن غير ضغط.';
      box.appendChild(banner);
      try {
        var ap = JSON.parse(localStorage.getItem(
          'hamo-appearance-v1') || '{}');
        if (ap.haptic !== false && navigator.vibrate &&
            navigator.userActivation &&
            navigator.userActivation.hasBeenActive) {
          navigator.vibrate(30);
        }
      } catch (e) {}
    }
    var intro = document.createElement('p');
    intro.className = 'ach-intro';
    intro.textContent = 'من ملفات PDF أنشأتها فعلاً وصفحاتها ' +
      'بس — السجل وقت وصفحات فقط من غير صور ولا أسماء، ومفيش ' +
      'عملة وهمية ولا ميزة مقفولة ورا أي إنجاز. تقدر تخفي ' +
      'القسم من «تخصيص أعمق» أو تقفله من تحت.';
    box.appendChild(intro);
    ['files', 'pages', 'days', 'big'].forEach(function (group) {
      var nextShown = false;
      data.items.forEach(function (it) {
        if (it.group !== group) return;
        if (it.unlocked) {
          box.appendChild(achRow(it.title,
            'اتفتح في ' + achPrettyDate(it.date),
            it.target, it.target, true));
        } else if (!nextShown) {
          nextShown = true;
          box.appendChild(achRow(it.title,
            arNum(Math.min(it.current, it.target)) +
              ' من ' + arNum(it.target),
            it.current, it.target, false));
        }
      });
    });
    if (st.challenges) {
      var chTitle = document.createElement('h3');
      chTitle.className = 'ach-ch-title';
      chTitle.textContent = '🌿 تحديات خفيفة (اختيارية)';
      box.appendChild(chTitle);
      box.appendChild(achRow(
        'آخر ٧ أيام: أنشئ ملف PDF واحد لو محتاجه',
        data.last7 >= 1 ? 'تم ✓' : 'لسه — من غير أي ضغط',
        Math.min(data.last7, 1), 1, data.last7 >= 1));
      box.appendChild(achRow(
        'ملفك الجاي: جهّز ٣ صور على الأقل',
        arNum(Math.min(pages.length, 3)) + ' من ' + arNum(3) +
          ' صور',
        pages.length, 3, pages.length >= 3));
      var chNote = document.createElement('p');
      chNote.className = 'ach-note';
      chNote.textContent = 'لو ما كملتش تحدي مفيش عقاب ولا ' +
        'سلسلة بتضيع ولا إشعارات مزعجة — دي مجرد تشجيع هادي ' +
        'على مهلك.';
      box.appendChild(chNote);
    }
    var actions = document.createElement('div');
    actions.className = 'ach-actions';
    actions.appendChild(achButton(
      st.challenges ? 'إخفاء التحديات الخفيفة'
        : 'إظهار التحديات الخفيفة',
      st.challenges ? 'إخفاء التحديات الخفيفة الاختيارية'
        : 'إظهار التحديات الخفيفة الاختيارية', function () {
        var next = achState();
        next.challenges = !next.challenges;
        achSave(next);
        renderAchievements();
      }));
    actions.appendChild(achButton('إيقاف الإنجازات والتحديات',
      'إيقاف قسم الإنجازات والتحديات الخفيفة', function () {
        var next = achState();
        next.enabled = false;
        achSave(next);
        renderAchievements();
      }));
    box.appendChild(actions);
  }
  function achBackup() {
    var st = achState();
    return { enabled: st.enabled, challenges: st.challenges,
      celebrated: st.celebrated.join(','), history: st.history };
  }
  function cleanAchievements(ach, bad) {
    if (!ach || typeof ach !== 'object' || Array.isArray(ach)) {
      bad();
    }
    var clean = {};
    ['enabled', 'challenges'].forEach(function (k) {
      if (ach[k] != null) {
        if (typeof ach[k] !== 'boolean') bad();
        clean[k] = ach[k];
      }
    });
    if (ach.celebrated != null) {
      var list = null;
      if (Array.isArray(ach.celebrated)) list = ach.celebrated;
      else if (typeof ach.celebrated === 'string' &&
          ach.celebrated.length <= 500) {
        list = ach.celebrated ? ach.celebrated.split(',') : [];
      } else bad();
      if (list.length > 50) bad();
      list.forEach(function (x) {
        if (typeof x !== 'string' || x.length > 40) bad();
      });
      clean.celebrated = achCleanCelebrated(list);
    }
    if (ach.history != null) {
      if (typeof ach.history !== 'string' ||
          ach.history.length > 20000) bad();
      clean.history = achSanitizeHistory(ach.history);
    }
    return clean;
  }

  render();

  /* ---- البرومبت الثاني عشر: نسخ احتياطي واستعادة موحدة ----
     صيغة واحدة للويب والأندرويد: إعدادات الملف والمظهر وبيانات
     آخر PDF بس. صور المستخدم وملف الـPDF نفسه لا يدخلان النسخة،
     وحالة الاشتراك والأسرار كذلك، ومن غير رفع لأي سيرفر.
     الاستعادة بمعاينة وتأكيد ونسخة أمان قبل الاستبدال. */
  var BACKUP_AUTO_KEY = 'hamo-imgpdf-backup-auto-v1';
  var BACKUP_SAFETY_KEY = 'hamo-imgpdf-backup-safety-v1';
  var BACKUP_NOTICE_KEY = 'hamo-backup-notice';
  var BACKUP_MAX_BYTES = 10 * 1024 * 1024;

  function appearanceNow() {
    var s = { theme: 'dark', font: 'medium', haptic: true,
      motion: true, digits: 'arabic', accent: 0, background: 0,
      sectionOrder: [], sectionHidden: [] };
    try {
      var saved = JSON.parse(
        localStorage.getItem('hamo-appearance-v1') || '{}');
      if (saved.theme === 'light') s.theme = 'light';
      if (['small', 'medium', 'large'].indexOf(saved.font) >= 0) {
        s.font = saved.font;
      }
      if (saved.haptic === false) s.haptic = false;
      if (saved.motion === false) s.motion = false;
      if (saved.digits === 'english') s.digits = 'english';
      /* Prompt 17 customization (choices only, no secrets). */
      if (Number.isInteger(saved.accent)) {
        s.accent = Math.max(0, Math.min(5, saved.accent));
      }
      if (Number.isInteger(saved.background)) {
        s.background = Math.max(0, Math.min(5, saved.background));
      }
      ['sectionOrder', 'sectionHidden'].forEach(function (k) {
        if (Array.isArray(saved[k])) {
          s[k] = saved[k].filter(function (x) {
            return typeof x === 'string';
          }).slice(0, 50);
        }
      });
    } catch (e) {}
    s.customize = { accent: s.accent, background: s.background,
      sectionOrder: s.sectionOrder.slice(),
      sectionHidden: s.sectionHidden.slice() };
    return s;
  }
  /* Prompt 17: validate appearance.customize from a backup.
     Accepts section lists as arrays (web) or csv strings (Android).
     Returns a clean object or throws via the app's error path. */
  function cleanCustomize(cz, bad) {
    if (!cz || typeof cz !== 'object' || Array.isArray(cz)) bad();
    var clean = {};
    ['accent', 'background'].forEach(function (k) {
      if (cz[k] != null) {
        if (!Number.isInteger(cz[k]) || cz[k] < 0 || cz[k] > 5) {
          bad();
        }
        clean[k] = cz[k];
      }
    });
    ['sectionOrder', 'sectionHidden'].forEach(function (k) {
      if (cz[k] == null) return;
      var list = null;
      if (Array.isArray(cz[k])) list = cz[k];
      else if (typeof cz[k] === 'string' && cz[k].length <= 500) {
        list = cz[k] ? cz[k].split(',') : [];
      } else bad();
      if (list.length > 50) bad();
      clean[k] = list.map(function (x) {
        if (typeof x !== 'string' || x.length > 40) bad();
        return x;
      });
    });
    return clean;
  }
  function doneAlertsNow() {
    try {
      return localStorage.getItem('hamo-imgpdf-notif-p11') === '1';
    } catch (e) { return false; }
  }
  function marginName(value) {
    return String(value) === '0' ? 'none'
      : String(value) === '48' ? 'large' : 'small';
  }
  function buildBackup() {
    var meta = lastPdf || lastMeta;
    return {
      format: 'hamo-backup', version: 1, app: 'hamo-imgpdf',
      appVersion: 'web', exportedAt: new Date().toISOString(),
      data: {
        settings: {
          quality: $('quality').value,
          margin: marginName($('margin').value),
          pageSize: $('pageSize').value,
          pageNumbers: !!extraSettings.pageNumbers,
          cover: extraSettings.cover || 0,
          frame: extraSettings.frame || 0,
          appearance: appearanceNow(),
          doneAlerts: doneAlertsNow()
        },
        achievements: achBackup(),
        lastPdf: meta ? {
          name: meta.filename, pages: meta.pages || 0,
          sizeBytes: meta.size || 0,
          createdAt: meta.createdAt || 0
        } : null
      }
    };
  }
  function storeLocalBackup(key) {
    try {
      localStorage.setItem(key, JSON.stringify({
        savedAt: Date.now(), backup: buildBackup()
      }));
      return true;
    } catch (e) { return false; }
  }
  function readLocalBackup(key) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return null;
      var wrapped = JSON.parse(raw);
      return wrapped && wrapped.backup ? wrapped : null;
    } catch (e) { return null; }
  }
  function backupTimeText(ms) {
    if (!ms) return 'لسه مفيش';
    try {
      return new Date(ms).toLocaleString('ar-EG',
        { dateStyle: 'long', timeStyle: 'short' });
    } catch (e) { return new Date(ms).toISOString(); }
  }
  function refreshBackupStatus() {
    var el = $('backupStatus');
    if (!el) return;
    var auto = readLocalBackup(BACKUP_AUTO_KEY);
    var safety = readLocalBackup(BACKUP_SAFETY_KEY);
    var meta = lastPdf || lastMeta;
    el.textContent = '🔄 النسخة التلقائية المحلية: ' +
      (auto ? backupTimeText(auto.savedAt) : 'لسه مفيش') +
      '\n🛟 نسخة الأمان قبل آخر استبدال: ' +
      (safety ? backupTimeText(safety.savedAt) : 'لسه مفيش') +
      '\n📄 آخر ملف: ' + (meta ? meta.filename : 'لسه مفيش');
    var safetyBtn = $('restoreSafetyBtn');
    if (safetyBtn) {
      safetyBtn.disabled = !safety;
      safetyBtn.style.opacity = safety ? '' : '0.45';
    }
  }
  function writeAutoBackup(force) {
    var existing = readLocalBackup(BACKUP_AUTO_KEY);
    if (!force && existing &&
        Date.now() - (existing.savedAt || 0) < 6 * 60 * 60 * 1000) {
      return true;
    }
    var ok = storeLocalBackup(BACKUP_AUTO_KEY);
    refreshBackupStatus();
    return ok;
  }
  function backupError(msg) {
    var e = new Error(msg);
    e.isBackupError = true;
    return e;
  }
  function countIgnoredSecrets(obj) {
    if (!obj || typeof obj !== 'object') return 0;
    var keys = ['premium', 'premium_active', 'premium_expires',
      'subscription', 'dev_pin', 'master_code', 'secret',
      'activation_code', 'privacy', 'privacy_lock', 'privacy_pin'];
    return keys.filter(function (k) {
      return Object.prototype.hasOwnProperty.call(obj, k);
    }).length;
  }
  /* تحليل صارم: أي قيمة تالفة ترفض الملف كله من غير تغيير. */
  function parseBackup(text) {
    var t = String(text == null ? '' : text).trim();
    if (t.charCodeAt(0) === 0xFEFF) t = t.slice(1).trim();
    if (!t) throw backupError('الملف فاضي');
    var root;
    try { root = JSON.parse(t); }
    catch (e) {
      throw backupError('الملف ده مش نسخة احتياطية سليمة من صور إلى PDF — إعداداتك زي ما هي');
    }
    if (!root || typeof root !== 'object' || Array.isArray(root)) {
      throw backupError('الملف ده مش نسخة احتياطية سليمة من صور إلى PDF');
    }
    if (root.format && root.format !== 'hamo-backup') {
      throw backupError('النسخة دي مش من صور إلى PDF');
    }
    if (root.app && root.app !== 'hamo-imgpdf' &&
        root.app !== 'hamo-imgpdf-web') {
      throw backupError('النسخة دي مش من صور إلى PDF أو أحدث من البرنامج — حدّث البرنامج الأول');
    }
    if (root.version != null && Number(root.version) > 1) {
      throw backupError('النسخة دي أحدث من البرنامج — حدّث البرنامج الأول');
    }
    var body = (root.data && typeof root.data === 'object')
      ? root.data : root;
    var settings = body.settings;
    if (!settings || typeof settings !== 'object') {
      throw backupError('الملف ده مش نسخة احتياطية سليمة من صور إلى PDF');
    }
    var data = { exportedAt: root.exportedAt || null,
      ignoredSecrets: countIgnoredSecrets(root) +
        countIgnoredSecrets(body) + countIgnoredSecrets(settings) };
    function badSettings() {
      throw backupError('إعدادات النسخة تالفة');
    }
    if (settings.quality != null) {
      if (!QUALITY[settings.quality]) badSettings();
      data.quality = settings.quality;
    }
    if (settings.margin != null) {
      if (settings.margin === 'none' || settings.margin === 0 ||
          settings.margin === '0') data.margin = '0';
      else if (settings.margin === 'small' || settings.margin === 24 ||
          settings.margin === '24') data.margin = '24';
      else if (settings.margin === 'large' || settings.margin === 48 ||
          settings.margin === '48') data.margin = '48';
      else badSettings();
    }
    if (settings.pageSize != null) {
      if (settings.pageSize !== 'a4' && settings.pageSize !== 'fit') {
        badSettings();
      }
      data.pageSize = settings.pageSize;
    }
    if (settings.pageNumbers != null) {
      if (typeof settings.pageNumbers !== 'boolean') badSettings();
      data.pageNumbers = settings.pageNumbers;
    }
    ['cover', 'frame'].forEach(function (k) {
      if (settings[k] != null) {
        var v = Number(settings[k]);
        var max = k === 'cover' ? 8 : 6;
        if (!isFinite(v) || Math.floor(v) !== v || v < 0 || v > max) {
          badSettings();
        }
        data[k] = v;
      }
    });
    var ap = settings.appearance;
    if (ap && typeof ap === 'object') {
      var clean = {};
      if (ap.theme != null) {
        if (ap.theme !== 'dark' && ap.theme !== 'light') badSettings();
        clean.theme = ap.theme;
      }
      if (ap.font != null) {
        if (['small', 'medium', 'large'].indexOf(ap.font) < 0) {
          badSettings();
        }
        clean.font = ap.font;
      }
      ['haptic', 'motion'].forEach(function (k) {
        if (ap[k] != null) {
          if (typeof ap[k] !== 'boolean') badSettings();
          clean[k] = ap[k];
        }
      });
      if (ap.digits != null) {
        if (ap.digits !== 'arabic' && ap.digits !== 'english') {
          badSettings();
        }
        clean.digits = ap.digits;
      }
      if (ap.customize != null) {
        clean.customize = cleanCustomize(ap.customize,
          badSettings);
      }
      data.appearance = clean;
    }
    if (settings.doneAlerts != null) {
      if (typeof settings.doneAlerts !== 'boolean') badSettings();
      data.doneAlerts = settings.doneAlerts;
    }
    if (body.achievements != null) {
      data.achievements = cleanAchievements(body.achievements,
        badSettings);
    }
    data.hasLastPdf = false;
    data.lastMeta = null;
    if (body.lastPdf != null) {
      var last = body.lastPdf;
      if (typeof last !== 'object' || Array.isArray(last) ||
          typeof last.name !== 'string' || !last.name.trim() ||
          last.name.length > 300) {
        throw backupError('بيانات آخر ملف في النسخة تالفة');
      }
      var pages = Number(last.pages || 0);
      var size = Number(last.sizeBytes != null ? last.sizeBytes
        : last.size || 0);
      var created = Number(last.createdAt != null ? last.createdAt
        : last.createdMs || 0);
      if (!isFinite(pages) || Math.floor(pages) !== pages ||
          pages < 0 || pages > 10000 || !isFinite(size) || size < 0 ||
          size > 100 * 1024 * 1024 * 1024 || !isFinite(created) ||
          created < 0) {
        throw backupError('بيانات آخر ملف في النسخة تالفة');
      }
      data.hasLastPdf = true;
      data.lastMeta = {
        filename: last.name.trim(), pages: pages, size: size,
        createdAt: created, quality: ''
      };
    }
    return data;
  }
  function qualityLabel(value) {
    return value === 'high' ? 'عالية'
      : value === 'low' ? 'خفيفة' : 'متوسطة';
  }
  /* Prompt 20: backup stamps are stored as ISO but shown readable. */
  function prettyStamp(stamp) {
    var d = new Date(stamp);
    if (isNaN(d.getTime())) return stamp;
    try {
      return d.toLocaleString('ar-EG', { day: 'numeric', month: 'long',
        year: 'numeric', hour: 'numeric', minute: '2-digit' });
    } catch (e) { return stamp; }
  }
  function prettyDay(iso) {
    var d = new Date(iso + 'T12:00:00');
    if (isNaN(d.getTime())) return iso;
    try {
      return d.toLocaleDateString('ar-EG', { day: 'numeric',
        month: 'long', year: 'numeric' });
    } catch (e) { return iso; }
  }
  function backupPreviewText(data, sourceLabel) {
    var q = data.quality || $('quality').value;
    var m = data.margin != null ? data.margin : $('margin').value;
    var marginText = String(m) === '0' ? 'من غير هامش'
      : String(m) === '48' ? 'هامش كبير' : 'هامش صغير';
    var lines = ['المصدر: ' + sourceLabel];
    if (data.exportedAt) lines.push('تاريخ النسخة: ' + prettyStamp(data.exportedAt));
    lines.push('الإعدادات في النسخة: جودة ' + qualityLabel(q) +
      '، ' + marginText +
      (data.pageSize ? '، مقاس الصفحة ' +
        (data.pageSize === 'a4' ? 'A4' : 'على مقاس الصورة') : '') +
      '، ترقيم الصفحات ' +
      ((data.pageNumbers != null ? data.pageNumbers
        : extraSettings.pageNumbers) ? 'مفعّل' : 'غير مفعّل'));
    if ((data.cover || 0) > 0 || (data.frame || 0) > 0) {
      lines.push('غلاف/إطار نسخة الأندرويد هيتحفظوا هنا ويرجعوا معاك لو صدّرت، ونسخة الويب ما بتطبقهمش على الملف.');
    }
    if (data.hasLastPdf) {
      lines.push('بيانات آخر ملف: ' + data.lastMeta.filename +
        ' (' + arNum(data.lastMeta.pages) + ' صفحة، ' +
        formatBytes(data.lastMeta.size) + ')');
      lines.push('الملف نفسه مش في النسخة، فبياناته هتظهر في البطاقة لكن المشاركة هتشتغل بعد إنشاء PDF جديد.');
    } else {
      lines.push('النسخة من غير بيانات آخر ملف: بيانات ملفك الحالي هتتمسح من البطاقة.');
    }
    if (data.ignoredSecrets) {
      lines.push('ملحوظة: الملف فيه بيانات اشتراك/أسرار، وهتتجاهل تماماً — الاشتراك ما بيتنقلش بالنسخة.');
    }
    lines.push('');
    lines.push('صورك الحالية المختارة مش هتتلمس. الاستعادة هتستبدل الإعدادات وبيانات آخر ملف، وقبلها هنحفظ نسخة أمان محلية من حالتك الحالية تقدر ترجع لها.');
    return lines.join('\n');
  }
  function applyBackup(data) {
    if (building) {
      toast('انتظر انتهاء إنشاء الـPDF أولاً');
      return;
    }
    if (!storeLocalBackup(BACKUP_SAFETY_KEY)) {
      toast('تعذر حفظ نسخة الأمان — الاستعادة اتوقفت وإعداداتك زي ما هي');
      return;
    }
    if (data.quality) $('quality').value = data.quality;
    if (data.margin != null) $('margin').value = data.margin;
    if (data.pageSize) $('pageSize').value = data.pageSize;
    if (data.pageNumbers != null) {
      extraSettings.pageNumbers = data.pageNumbers;
    }
    if (data.cover != null) extraSettings.cover = data.cover;
    if (data.frame != null) extraSettings.frame = data.frame;
    lastPdf = null;
    lastMeta = data.hasLastPdf ? data.lastMeta : null;
    persistLastMeta();
    if (data.achievements) {
      var achNext = achState();
      if (data.achievements.enabled != null) {
        achNext.enabled = data.achievements.enabled;
      }
      if (data.achievements.challenges != null) {
        achNext.challenges = data.achievements.challenges;
      }
      if (data.achievements.celebrated != null) {
        achNext.celebrated = data.achievements.celebrated;
      }
      if (data.achievements.history != null) {
        achNext.history = data.achievements.history;
      }
      achSave(achNext);
    } else {
      var achSeed = achState();
      achSeed.history = lastMeta && lastMeta.createdAt > 0 &&
          lastMeta.pages > 0
        ? achSanitizeHistory(lastMeta.createdAt + ':' +
            lastMeta.pages)
        : '';
      achSave(achSeed);
    }
    $('shareBtn').hidden = true;
    $('shareBtn').disabled = true;
    saveSettings();
    var reload = false;
    if (data.appearance) {
      var current = appearanceNow();
      delete current.customize;
      var incoming = Object.assign({}, data.appearance);
      if (incoming.customize) {
        var cz = incoming.customize;
        if (cz.accent != null) incoming.accent = cz.accent;
        if (cz.background != null) {
          incoming.background = cz.background;
        }
        if (cz.sectionOrder != null) {
          incoming.sectionOrder = cz.sectionOrder;
        }
        if (cz.sectionHidden != null) {
          incoming.sectionHidden = cz.sectionHidden;
        }
        delete incoming.customize;
      }
      var merged = Object.assign({}, current, incoming);
      if (JSON.stringify(merged) !== JSON.stringify(current)) {
        try {
          localStorage.setItem('hamo-appearance-v1',
            JSON.stringify(merged));
        } catch (e) {}
        reload = true;
      }
    }
    if (data.doneAlerts != null) {
      try {
        localStorage.setItem('hamo-imgpdf-notif-p11',
          data.doneAlerts ? '1' : '0');
      } catch (e) {}
      if (typeof notifStatus === 'function') {
        try { notifStatus(); } catch (e) {}
      }
    }
    /* نسخة تلقائية بعد تطبيق كل الإعدادات، مش قبلها. */
    writeAutoBackup(true);
    refreshBackupStatus();
    render();
    var notice = 'تمت الاستعادة ✅ إعداداتك وبيانات آخر ملف اتحدثت، ونسخة الأمان محفوظة لو عايز ترجع';
    if (reload) {
      try { sessionStorage.setItem(BACKUP_NOTICE_KEY, notice); }
      catch (e) {}
      location.reload();
    } else {
      toast(notice);
    }
  }
  function confirmRestore(data, sourceLabel) {
    var preview = backupPreviewText(data, sourceLabel);
    if (window.hamoConfirm) {
      window.hamoConfirm('معاينة الاستعادة', preview,
        'استعادة واستبدال', false).then(function (ok) {
          if (ok) applyBackup(data);
        });
    } else if (window.confirm(preview)) {
      applyBackup(data);
    }
  }
  function restoreLocal(key, label) {
    var wrapped = readLocalBackup(key);
    if (!wrapped) {
      toast('لسه مفيش نسخة محفوظة هنا');
      return;
    }
    try {
      confirmRestore(parseBackup(JSON.stringify(wrapped.backup)), label);
    } catch (e) {
      toast(e && e.isBackupError ? e.message
        : 'النسخة المحلية تالفة — إعداداتك زي ما هي');
    }
  }

  $('exportBackupBtn').addEventListener('click', function () {
    downloadBlob(new Blob([JSON.stringify(buildBackup(), null, 2)],
      { type: 'application/json' }),
      'hamo-imgpdf-backup-' +
        new Date().toISOString().slice(0, 10) + '.json');
    toast('نزلت النسخة الاحتياطية ✓ احفظها في مكان أمين');
  });
  $('importBackupBtn').addEventListener('click', function () {
    $('importBackupFile').click();
  });
  $('importBackupFile').addEventListener('change', function () {
    var file = this.files && this.files[0];
    this.value = '';
    if (!file) return;
    if (file.size > BACKUP_MAX_BYTES) {
      toast('الملف أكبر من ١٠ ميجا — دي مش نسخة سليمة من البرنامج');
      return;
    }
    var reader = new FileReader();
    reader.onerror = function () {
      toast('تعذّرت قراءة الملف — إعداداتك زي ما هي');
    };
    reader.onload = function () {
      try {
        confirmRestore(parseBackup(String(reader.result)),
          'ملف اخترته بنفسك');
      } catch (e) {
        toast(e && e.isBackupError ? e.message
          : 'الملف ده مش نسخة احتياطية سليمة من صور إلى PDF — إعداداتك زي ما هي');
      }
    };
    reader.readAsText(file);
  });
  $('localSnapshotBtn').addEventListener('click', function () {
    toast(writeAutoBackup(true)
      ? 'اتحفظت نسخة محلية دلوقتي ✅' : 'تعذر حفظ النسخة المحلية');
    refreshBackupStatus();
  });
  $('restoreAutoBtn').addEventListener('click', function () {
    restoreLocal(BACKUP_AUTO_KEY, 'النسخة التلقائية المحلية');
  });
  $('restoreSafetyBtn').addEventListener('click', function () {
    restoreLocal(BACKUP_SAFETY_KEY, 'نسخة الأمان المحلية');
  });
  writeAutoBackup(false);
  refreshBackupStatus();
  try {
    var backupNotice = sessionStorage.getItem(BACKUP_NOTICE_KEY);
    if (backupNotice) {
      sessionStorage.removeItem(BACKUP_NOTICE_KEY);
      setTimeout(function () { toast(backupNotice); }, 600);
    }
  } catch (e) {}

  /* ---- البرومبت الحادي عشر: اختصارات PWA + إشعارات متصفح هادئة ----
     الويب ما يقدرش يركّب ودجت حقيقي؛ الاختصارات في الـmanifest
     بتفتح هنا بـ?open=… وإشعار الاكتمال اختياري بإذن صريح بس. */
  var NOTIF_KEY = 'hamo-imgpdf-notif-p11';
  function notifOn() {
    try { return localStorage.getItem(NOTIF_KEY) === '1'; }
    catch (e) { return false; }
  }
  function notifStatus(msg) {
    var el = $('notifStatus');
    if (el) el.textContent = msg;
    var btn = $('notifBtn');
    if (btn) btn.textContent = notifOn()
      ? '🔕 إيقاف إشعار اكتمال الـPDF في المتصفح'
      : '🔔 تفعيل إشعار اكتمال الـPDF في المتصفح';
  }
  function showCalmNotification(title, body, tag) {
    var opts = { body: body, tag: tag, renotify: false,
      icon: 'icon-192.png', dir: 'rtl', lang: 'ar' };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready.then(function (reg) {
        return reg.showNotification(title, opts);
      }).catch(function () {
        try { new Notification(title, opts); } catch (e) {}
      });
    } else {
      try { new Notification(title, opts); } catch (e) {}
    }
  }
  /* إشعار واحد بـtag ثابت يستبدل السابق بدل التراكم، ولا يتكرر
     لنفس الملف بنفس وقت إنشائه. */
  function maybeDoneNotify(filename, pages, size) {
    try {
      if (!notifOn() || !('Notification' in window) ||
          Notification.permission !== 'granted') return;
      var key = 'hamo-imgpdf-notif-last-p11';
      var stamp = filename + '|' +
        (lastPdf && lastPdf.createdAt ? lastPdf.createdAt : '');
      if (localStorage.getItem(key) === stamp) return;
      localStorage.setItem(key, stamp);
      showCalmNotification('✓ تم إنشاء الـPDF — صور إلى PDF',
        filename + (pages ? ' · ' + pages + ' صفحة' : '') +
          (size ? ' · ' + formatBytes(size) : ''),
        'hamo-imgpdf-done');
    } catch (e) {}
  }
  (function initHomeTools() {
    var btn = $('notifBtn');
    if (btn) {
      btn.addEventListener('click', function () {
        if (notifOn()) {
          try { localStorage.setItem(NOTIF_KEY, '0'); } catch (e) {}
          notifStatus('اتقفل إشعار اكتمال الـPDF في المتصفح.');
          return;
        }
        if (!('Notification' in window)) {
          notifStatus('المتصفح ده ما بيدعمش إشعارات الويب — الإشعار مش هيشتغل هنا.');
          return;
        }
        Notification.requestPermission().then(function (perm) {
          if (perm === 'granted') {
            try { localStorage.setItem(NOTIF_KEY, '1'); } catch (e) {}
            notifStatus('اتفعّل: هيوصلك إشعار واحد هادئ عند اكتمال كل PDF، وبيستبدل اللي قبله.');
          } else {
            notifStatus('من غير إذن الإشعارات الإشعار مش هيظهر — تقدر تفعّله من إعدادات المتصفح للموقع ده.');
          }
        }).catch(function () {
          notifStatus('تعذّر طلب إذن الإشعارات في المتصفح ده.');
        });
      });
    }
    notifStatus(notifOn()
      ? 'إشعار اكتمال الـPDF مفعّل في المتصفح ده.'
      : 'إشعار الاكتمال مقفول — فعّله لو عايز إشعاراً هادئاً لما ملفك يجهز.');
    /* وجهة اختصار PWA: ?open=pick|camera|last — المتصفح ما يسمحش
       بفتح منتقي الملفات تلقائياً من غير ضغطة، فنوصل للزر ونركّز عليه. */
    try {
      var open = new URLSearchParams(location.search).get('open');
      if (open === 'pick' || open === 'camera' || open === 'last') {
        setTimeout(function () {
          if (open === 'last') {
            var r = $('report');
            if (r) r.scrollIntoView({ behavior: 'smooth' });
            if (!lastPdf) toast('لسه مفيش ملف في الجلسة دي — اختر صور وأنشئ أول PDF');
          } else {
            var sec = $('pick');
            if (sec) sec.scrollIntoView({ behavior: 'smooth' });
            var b = $(open === 'camera' ? 'cameraBtn' : 'pickBtn');
            if (b) b.focus({ preventScroll: true });
          }
        }, 450);
      }
    } catch (e) {}
  })();

})();


/* ---- Prompt 6: first-use tour (once, skippable, replayable) ---- */
(function () {
  'use strict';
  var KEY = 'hamo-imgpdf-tour-prompt6-done';
  var STEPS = [["🖼️", "اختار صورك", "اضغط «اختيار صور من الجهاز» أو «تصوير بالكاميرا»، أو اسحب الصور وأفلتها هنا، لحد 50 صورة في الملف الواحد. كل صورة تبقى صفحة في الـPDF."], ["↕️", "رتّب الصفحات", "في قسم الصفحات رتّب بالأسهم، ودوّر أي صورة محتاجة تعديل اتجاه، أو احذفها. ترتيب الصور هنا هو ترتيب صفحات الـPDF بالظبط."], ["📄", "أنشئ الـPDF ونزّله", "اكتب اسماً للملف أو سيبه فاضياً، واضبط الجودة ومقاس الصفحة والهامش، ثم اضغط «إنشاء الـPDF وتنزيله» فينزل على جهازك وتقدر تشاركه."], ["🔒", "صورك لا تخرج من جهازك", "التحويل بيتم داخل متصفحك بالكامل: مفيش رفع لأي سيرفر. المساعدة والأسئلة الشائعة تحت خالص لو احتجت أي شرح تاني."]];
  var overlay = document.getElementById('tourOverlay');
  if (!overlay) return;
  var icon = document.getElementById('tourIcon');
  var title = document.getElementById('tourTitle');
  var body = document.getElementById('tourBody');
  var dots = document.getElementById('tourDots');
  var skip = document.getElementById('tourSkip');
  var prev = document.getElementById('tourPrev');
  var next = document.getElementById('tourNext');
  var step = 0, lastFocus = null;
  function render() {
    icon.textContent = STEPS[step][0];
    title.textContent = STEPS[step][1];
    body.textContent = STEPS[step][2];
    var d = '';
    for (var i = 0; i < STEPS.length; i++) d += (i === step ? '●' : '○');
    dots.textContent = d;
    prev.style.visibility = step === 0 ? 'hidden' : 'visible';
    next.textContent = step === STEPS.length - 1 ? 'ابدأ الآن ✓' : 'التالي';
  }
  function open() {
    step = 0; render();
    lastFocus = document.activeElement;
    overlay.hidden = false;
    next.focus();
  }
  function close() {
    overlay.hidden = true;
    try { localStorage.setItem(KEY, '1'); } catch (e) {}
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  skip.addEventListener('click', close);
  prev.addEventListener('click', function () { if (step > 0) { step--; render(); } });
  next.addEventListener('click', function () {
    if (step < STEPS.length - 1) { step++; render(); } else close();
  });
  overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
  document.addEventListener('keydown', function (e) {
    if (overlay.hidden) return;
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') {
      var f = [skip, prev, next].filter(function (b) {
        return b && b.style.visibility !== 'hidden' &&
          b.offsetParent !== null;
      });
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault(); last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault(); first.focus();
      }
    }
  });
  var replay = document.getElementById('tourReplayBtn');
  if (replay) replay.addEventListener('click', open);
  var seen = false;
  try { seen = !!localStorage.getItem(KEY); } catch (e) {}
  if (!seen) setTimeout(open, 2600); /* after the splash (~1.5s) */
})();
