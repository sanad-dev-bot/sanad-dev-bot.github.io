/* حاسبة المصاريف — نسخة الويب (Hamo Dev): بيانات محلية + تصدير/استيراد */
(function () {
  'use strict';

  var STORE_KEY = 'hamo-expenses-web-v1';
  var EXPENSE_CATS = ['أكل', 'مواصلات', 'فواتير', 'تسوق', 'صحة', 'تعليم', 'ترفيه', 'أخرى'];
  var INCOME_CATS = ['راتب', 'دخل إضافي', 'أخرى'];
  var CAT_COLORS = {
    'أكل': '#f59e0b', 'مواصلات': '#38bdf8', 'فواتير': '#fb7185',
    'تسوق': '#a78bfa', 'صحة': '#34d399', 'تعليم': '#60a5fa',
    'ترفيه': '#f472b6', 'راتب': '#34d399', 'دخل إضافي': '#2dd4bf',
    'أخرى': '#94a3b8'
  };
  var MONTH_NAMES = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
    'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

  function loadState() {
    var fallback = { tx: [], budget: 0 };
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return fallback;
      var s = JSON.parse(raw);
      if (!s || !Array.isArray(s.tx)) return fallback;
      s.tx = s.tx.filter(validTx);
      s.budget = Math.max(0, Number(s.budget) || 0);
      return s;
    } catch (e) { return fallback; }
  }
  function validTx(t) {
    return t && (t.type === 'expense' || t.type === 'income') &&
      isFinite(Number(t.amount)) && Number(t.amount) > 0 &&
      typeof t.category === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.date || '');
  }
  var state = loadState();
  function saveState() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
    catch (e) {
      if (window.hamoToast) window.hamoToast('مساحة التخزين ممتلئة — صدّر نسخة احتياطية وامسح عمليات قديمة');
    }
  }

  var $ = function (id) { return document.getElementById(id); };
  var now = new Date();
  var viewYear = now.getFullYear(), viewMonth = now.getMonth(); /* 0-11 */
  var currentType = 'expense';
  var editingId = null;

  function fmt(n) {
    var rounded = Math.round(n * 100) / 100;
    return rounded.toLocaleString('ar-EG', { maximumFractionDigits: 2 }) + ' ج.م';
  }
  function monthKey(y, m) {
    return y + '-' + String(m + 1).padStart(2, '0');
  }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') +
      '-' + String(d.getDate()).padStart(2, '0');
  }
  function monthTx() {
    var key = monthKey(viewYear, viewMonth);
    return state.tx.filter(function (t) { return t.date.slice(0, 7) === key; });
  }

  function setType(type) {
    currentType = type;
    $('typeExpense').className = type === 'expense' ? 'on-expense' : '';
    $('typeIncome').className = type === 'income' ? 'on-income' : '';
    $('typeExpense').setAttribute('aria-pressed', type === 'expense' ? 'true' : 'false');
    $('typeIncome').setAttribute('aria-pressed', type === 'income' ? 'true' : 'false');
    var cats = type === 'expense' ? EXPENSE_CATS : INCOME_CATS;
    var sel = $('category');
    var previous = sel.value;
    sel.innerHTML = '';
    cats.forEach(function (c) {
      var o = document.createElement('option');
      o.value = c; o.textContent = c;
      sel.appendChild(o);
    });
    if (cats.indexOf(previous) !== -1) sel.value = previous;
  }
  $('typeExpense').addEventListener('click', function () { setType('expense'); });
  $('typeIncome').addEventListener('click', function () { setType('income'); });

  function render() {
    $('monthTitle').textContent = MONTH_NAMES[viewMonth] + ' ' + viewYear;
    var list = monthTx();
    var expense = 0, income = 0;
    list.forEach(function (t) {
      if (t.type === 'expense') expense += Number(t.amount);
      else income += Number(t.amount);
    });
    $('sumExpense').textContent = fmt(expense);
    $('sumIncome').textContent = fmt(income);
    $('sumNet').textContent = fmt(income - expense);
    var today = todayStr();
    var todaySum = 0;
    state.tx.forEach(function (t) {
      if (t.type === 'expense' && t.date === today) todaySum += Number(t.amount);
    });
    $('sumToday').textContent = fmt(todaySum);

    /* الميزانية */
    if (state.budget > 0) {
      $('budgetBox').hidden = false;
      var pct = Math.min(100, Math.round(expense * 100 / state.budget));
      $('budgetFill').style.width = pct + '%';
      $('budgetBar').classList.toggle('over', expense > state.budget);
      $('budgetBar').setAttribute('aria-valuenow', pct);
      $('budgetText').textContent = expense > state.budget
        ? '⚠️ عديت ميزانيتك (' + fmt(state.budget) + ') بـ' + fmt(expense - state.budget)
        : 'ميزانيتك ' + fmt(state.budget) + ' — صرفت ' + pct + '٪ ولسه فاضل ' +
          fmt(state.budget - expense);
    } else {
      $('budgetBox').hidden = true;
    }

    /* أشرطة التصنيفات */
    var sums = {};
    list.forEach(function (t) {
      if (t.type === 'expense') sums[t.category] = (sums[t.category] || 0) + Number(t.amount);
    });
    var cats = Object.keys(sums).sort(function (a, b) { return sums[b] - sums[a]; });
    var bars = $('catBars');
    bars.innerHTML = '';
    $('catEmpty').hidden = cats.length > 0;
    cats.forEach(function (cat) {
      var row = document.createElement('div');
      row.className = 'cat-bar-row';
      var pct = expense ? Math.round(sums[cat] * 100 / expense) : 0;
      row.innerHTML = '<span class="name"></span>' +
        '<span class="cat-track"><i></i></span><span class="val"></span>';
      row.querySelector('.name').textContent = cat;
      var fill = row.querySelector('i');
      fill.style.width = pct + '%';
      fill.style.background = CAT_COLORS[cat] || '#94a3b8';
      row.querySelector('.val').textContent = fmt(sums[cat]) + ' (' + pct + '٪)';
      bars.appendChild(row);
    });

    /* قائمة العمليات */
    var q = $('search').value.trim();
    var visible = list.filter(function (t) {
      if (!q) return true;
      return t.category.indexOf(q) !== -1 ||
        (t.note || '').indexOf(q) !== -1 ||
        String(t.amount).indexOf(q) !== -1;
    }).sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    var box = $('txList');
    box.innerHTML = '';
    $('txEmpty').hidden = visible.length > 0;
    $('txEmpty').textContent = q
      ? 'مفيش عمليات مطابقة لبحثك في الشهر ده.'
      : 'مفيش عمليات في الشهر ده لسه — ضيف أول عملية من فوق.';
    visible.forEach(function (t) {
      var row = document.createElement('article');
      row.className = 'tx';
      var day = t.date.slice(8, 10) + '/' + t.date.slice(5, 7) + '/' + t.date.slice(0, 4);
      row.innerHTML =
        '<span class="dot" aria-hidden="true"></span>' +
        '<div class="info"><b></b><span></span></div>' +
        '<span class="amount ' + (t.type === 'expense' ? 'out' : 'in') + '"></span>' +
        '<button type="button" class="edit" aria-label="تعديل العملية">✏️</button>' +
        '<button type="button" class="del" aria-label="حذف العملية">🗑️</button>';
      row.querySelector('.dot').style.background = CAT_COLORS[t.category] || '#94a3b8';
      row.querySelector('.info b').textContent = t.category + (t.note ? ' — ' + t.note : '');
      row.querySelector('.info span').textContent =
        (t.type === 'expense' ? 'مصروف' : 'دخل') + ' · ' + day;
      row.querySelector('.amount').textContent =
        (t.type === 'expense' ? '−' : '+') + fmt(Number(t.amount));
      row.querySelector('.edit').addEventListener('click', function () { startEdit(t); });
      row.querySelector('.del').addEventListener('click', function () {
        if (!window.confirm('تحذف العملية دي؟ (' + t.category + ' ' + fmt(Number(t.amount)) + ')')) return;
        state.tx = state.tx.filter(function (x) { return x.id !== t.id; });
        if (editingId === t.id) cancelEdit();
        saveState();
        render();
        if (window.hamoToast) window.hamoToast('اتحذفت العملية');
      });
      box.appendChild(row);
    });
  }

  function startEdit(t) {
    editingId = t.id;
    setType(t.type);
    $('amount').value = t.amount;
    $('category').value = t.category;
    $('date').value = t.date;
    $('note').value = t.note || '';
    $('submitBtn').textContent = 'حفظ التعديل ✓';
    $('cancelEditBtn').hidden = false;
    $('add').scrollIntoView({ behavior: 'smooth' });
    $('amount').focus();
  }
  function cancelEdit() {
    editingId = null;
    $('txForm').reset();
    $('date').value = todayStr();
    $('submitBtn').textContent = 'إضافة العملية ✓';
    $('cancelEditBtn').hidden = true;
  }
  $('cancelEditBtn').addEventListener('click', cancelEdit);

  $('txForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var amount = Number($('amount').value);
    if (!isFinite(amount) || amount <= 0) {
      if (window.hamoToast) window.hamoToast('اكتب مبلغ أكبر من صفر');
      $('amount').focus();
      return;
    }
    var data = {
      type: currentType,
      amount: Math.round(amount * 100) / 100,
      category: $('category').value,
      date: $('date').value || todayStr(),
      note: $('note').value.trim().slice(0, 120)
    };
    if (editingId) {
      state.tx = state.tx.map(function (t) {
        return t.id === editingId ? Object.assign({}, t, data) : t;
      });
      if (window.hamoToast) window.hamoToast('اتحفظ التعديل ✓');
      cancelEdit();
    } else {
      data.id = 'tx-' + Date.now().toString(36) + '-' +
        Math.random().toString(36).slice(2, 8);
      data.createdAt = Date.now();
      state.tx.push(data);
      if (window.hamoToast) {
        window.hamoToast(data.type === 'expense' ? 'اتسجل المصروف ✓' : 'اتسجل الدخل ✓');
      }
      $('amount').value = '';
      $('note').value = '';
      $('amount').focus();
    }
    /* لو العملية في شهر تاني، روح لشهرها عشان تشوفها */
    viewYear = Number(data.date.slice(0, 4));
    viewMonth = Number(data.date.slice(5, 7)) - 1;
    saveState();
    render();
  });

  $('prevMonth').addEventListener('click', function () {
    viewMonth--;
    if (viewMonth < 0) { viewMonth = 11; viewYear--; }
    render();
  });
  $('nextMonth').addEventListener('click', function () {
    viewMonth++;
    if (viewMonth > 11) { viewMonth = 0; viewYear++; }
    render();
  });
  $('search').addEventListener('input', render);

  $('budgetForm').addEventListener('submit', function (e) {
    e.preventDefault();
    state.budget = Math.max(0, Number($('budget').value) || 0);
    saveState();
    render();
    if (window.hamoToast) {
      window.hamoToast(state.budget > 0
        ? 'اتحفظت الميزانية: ' + fmt(state.budget) + ' شهرياً ✓'
        : 'اتلغت الميزانية');
    }
  });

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

  $('exportJsonBtn').addEventListener('click', function () {
    var payload = {
      app: 'hamo-expenses-web', version: 1,
      exportedAt: new Date().toISOString(),
      budget: state.budget, tx: state.tx
    };
    downloadBlob(new Blob([JSON.stringify(payload, null, 2)],
      { type: 'application/json' }),
      'hamo-expenses-backup-' + todayStr() + '.json');
    if (window.hamoToast) window.hamoToast('نزلت النسخة الاحتياطية ✓ احفظها في مكان أمين');
  });

  $('exportCsvBtn').addEventListener('click', function () {
    var lines = ['التاريخ,النوع,التصنيف,المبلغ,ملحوظة'];
    state.tx.slice().sort(function (a, b) {
      return a.date < b.date ? -1 : 1;
    }).forEach(function (t) {
      var esc = function (v) {
        return '"' + String(v === undefined ? '' : v).replace(/"/g, '""') + '"';
      };
      lines.push([t.date, t.type === 'expense' ? 'مصروف' : 'دخل',
        esc(t.category), t.amount, esc(t.note || '')].join(','));
    });
    /* BOM عشان الإكسل يقرأ العربي صح */
    downloadBlob(new Blob(['\ufeff' + lines.join('\r\n')],
      { type: 'text/csv;charset=utf-8' }),
      'hamo-expenses-' + todayStr() + '.csv');
    if (window.hamoToast) window.hamoToast('نزل ملف CSV ✓ يفتح في إكسل');
  });

  $('importBtn').addEventListener('click', function () { $('importFile').click(); });
  $('importFile').addEventListener('change', function () {
    var file = this.files && this.files[0];
    this.value = '';
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(String(reader.result));
        var incoming = Array.isArray(data) ? data : data.tx;
        if (!Array.isArray(incoming)) throw new Error('bad file');
        var existing = {};
        state.tx.forEach(function (t) { existing[t.id] = true; });
        var added = 0, skipped = 0;
        incoming.forEach(function (t) {
          if (!validTx(t)) { skipped++; return; }
          if (t.id && existing[t.id]) { skipped++; return; }
          var clean = {
            id: t.id || ('tx-' + Date.now().toString(36) + '-' +
              Math.random().toString(36).slice(2, 8)),
            type: t.type,
            amount: Math.round(Number(t.amount) * 100) / 100,
            category: String(t.category).slice(0, 60),
            date: t.date,
            note: String(t.note || '').slice(0, 120),
            createdAt: Number(t.createdAt) || Date.now()
          };
          existing[clean.id] = true;
          state.tx.push(clean);
          added++;
        });
        if (!state.budget && data && Number(data.budget) > 0) {
          state.budget = Number(data.budget);
          $('budget').value = state.budget;
        }
        saveState();
        render();
        if (window.hamoToast) {
          window.hamoToast('الاستيراد خلص: اتضافت ' + added + ' عملية' +
            (skipped ? ' واتخطينا ' + skipped + ' (مكررة أو غير سليمة)' : '') + ' ✓');
        }
      } catch (err) {
        if (window.hamoToast) {
          window.hamoToast('الملف ده مش نسخة احتياطية سليمة من حاسبة المصاريف');
        }
      }
    };
    reader.readAsText(file);
  });

  setType('expense');
  $('date').value = todayStr();
  if (state.budget > 0) $('budget').value = state.budget;
  render();
})();
