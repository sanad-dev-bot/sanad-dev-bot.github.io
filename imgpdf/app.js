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
  var lastPdf = null; /* {blob, filename} للمشاركة */

  /* استرجاع الإعدادات */
  try {
    var saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    if (saved.quality && QUALITY[saved.quality]) $('quality').value = saved.quality;
    if (saved.pageSize === 'a4' || saved.pageSize === 'fit') $('pageSize').value = saved.pageSize;
    if (['0', '24', '48'].indexOf(String(saved.margin)) !== -1) $('margin').value = String(saved.margin);
  } catch (e) {}
  function saveSettings() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        quality: $('quality').value,
        pageSize: $('pageSize').value,
        margin: $('margin').value
      }));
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

  function render() {
    var grid = $('pagesGrid');
    grid.innerHTML = '';
    $('pagesEmpty').hidden = pages.length > 0;
    $('clearRow').hidden = pages.length === 0;
    $('pagesCount').textContent = pages.length
      ? '(' + pages.length + ' من ' + MAX_PAGES + ')' : '';
    $('makeBtn').disabled = pages.length === 0 || building;

    pages.forEach(function (page, i) {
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
      card.querySelector('.meta span').textContent =
        page.name + ' · ' + page.width + '×' + page.height;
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

  $('clearBtn').addEventListener('click', function () {
    if (!window.confirm('تحذف كل الصور من القائمة؟ الصور الأصلية على جهازك مش هتتمس.')) return;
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
      lastPdf = { blob: blob, filename: filename };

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
      $('makeBtn').disabled = pages.length === 0;
    }
  }
  $('makeBtn').addEventListener('click', buildPdf);

  $('shareBtn').addEventListener('click', function () {
    if (!lastPdf) return;
    var file = new File([lastPdf.blob], lastPdf.filename,
      { type: 'application/pdf' });
    navigator.share({ files: [file], title: lastPdf.filename })
      .catch(function () {});
  });

  render();
})();
