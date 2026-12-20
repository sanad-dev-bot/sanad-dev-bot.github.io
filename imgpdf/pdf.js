/* بناء PDF بسيط وصحيح من صور JPEG — من غير مكتبات خارجية (Hamo Dev)
   كل صفحة: { jpeg:Uint8Array, imgW, imgH, pageW, pageH, x, y, drawW, drawH }
   الأبعاد بالنقاط (pt). يرجع Uint8Array بملف PDF كامل. */
(function (global) {
  'use strict';

  function buildPdf(pages, title) {
    var enc = new TextEncoder();
    var chunks = [];
    var length = 0;
    function push(data) {
      var bytes = typeof data === 'string' ? enc.encode(data) : data;
      chunks.push(bytes);
      length += bytes.length;
    }

    /* ترقيم الكائنات: 1=Catalog 2=Pages ثم لكل صفحة 3 كائنات */
    var pageObj = function (i) { return 3 + i * 3; };
    var contentObj = function (i) { return 4 + i * 3; };
    var imageObj = function (i) { return 5 + i * 3; };
    var infoObj = 3 + pages.length * 3;
    var totalObjects = infoObj;

    var offsets = [];
    function beginObj(num) {
      offsets[num] = length;
      push(num + ' 0 obj\n');
    }

    push('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');

    beginObj(1);
    push('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    beginObj(2);
    var kids = pages.map(function (_, i) { return pageObj(i) + ' 0 R'; }).join(' ');
    push('<< /Type /Pages /Kids [' + kids + '] /Count ' + pages.length + ' >>\nendobj\n');

    pages.forEach(function (p, i) {
      beginObj(pageObj(i));
      push('<< /Type /Page /Parent 2 0 R ' +
        '/MediaBox [0 0 ' + num(p.pageW) + ' ' + num(p.pageH) + '] ' +
        '/Resources << /XObject << /Im0 ' + imageObj(i) + ' 0 R >> >> ' +
        '/Contents ' + contentObj(i) + ' 0 R >>\nendobj\n');

      var content = 'q ' + num(p.drawW) + ' 0 0 ' + num(p.drawH) + ' ' +
        num(p.x) + ' ' + num(p.y) + ' cm /Im0 Do Q\n';
      beginObj(contentObj(i));
      push('<< /Length ' + enc.encode(content).length + ' >>\nstream\n');
      push(content);
      push('endstream\nendobj\n');

      beginObj(imageObj(i));
      push('<< /Type /XObject /Subtype /Image /Width ' + p.imgW +
        ' /Height ' + p.imgH + ' /ColorSpace /DeviceRGB ' +
        '/BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.jpeg.length +
        ' >>\nstream\n');
      push(p.jpeg);
      push('\nendstream\nendobj\n');
    });

    beginObj(infoObj);
    var safeTitle = String(title || 'Hamo Dev - Images to PDF')
      .replace(/[^\x20-\x7e]/g, '').slice(0, 80) || 'Hamo Dev - Images to PDF';
    push('<< /Title (' + safeTitle.replace(/([()\\])/g, '\\$1') + ') ' +
      '/Creator (Hamo Dev) /Producer (Hamo Dev) >>\nendobj\n');

    var xrefPos = length;
    push('xref\n0 ' + (totalObjects + 1) + '\n');
    push('0000000000 65535 f \n');
    for (var n = 1; n <= totalObjects; n++) {
      push(String(offsets[n]).padStart(10, '0') + ' 00000 n \n');
    }
    push('trailer\n<< /Size ' + (totalObjects + 1) + ' /Root 1 0 R /Info ' +
      infoObj + ' 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF\n');

    var out = new Uint8Array(length);
    var pos = 0;
    chunks.forEach(function (c) { out.set(c, pos); pos += c.length; });
    return out;
  }

  function num(v) {
    return String(Math.round(v * 100) / 100);
  }

  global.HamoPdf = { buildPdf: buildPdf };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { buildPdf: buildPdf };
  }
})(typeof window !== 'undefined' ? window : globalThis);
