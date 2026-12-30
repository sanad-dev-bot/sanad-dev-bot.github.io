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
    if (!t || (t.type !== 'expense' && t.type !== 'income')) return false;
    var amount = Number(t.amount);
    if (!isFinite(amount) || amount <= 0 || amount > 1e12) return false;
    if (typeof t.category !== 'string' || !t.category.trim()) return false;
    var date = t.date || '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    var y = Number(date.slice(0, 4)), m = Number(date.slice(5, 7)),
      d = Number(date.slice(8, 10));
    var dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d;
  }
  var state = loadState();
  function saveState() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
    catch (e) {
      if (window.hamoToast) window.hamoToast('مساحة التخزين ممتلئة — صدّر نسخة احتياطية وامسح عمليات قديمة');
      return;
    }
    /* البرومبت الثاني عشر: نسخة تلقائية محلية بعد كل حفظ. */
    try {
      if (typeof writeAutoBackup === 'function') writeAutoBackup(true);
    } catch (e) {}
  }

  var $ = function (id) { return document.getElementById(id); };
  var now = new Date();
  var viewYear = now.getFullYear(), viewMonth = now.getMonth(); /* 0-11 */
  var currentType = 'expense';
  var editingId = null;
  /* البرومبت التامن: بحث وفلاتر وترتيب العرض (لا يغيّر البيانات). */
  var listType = 'all';
  var listCategory = null;
  var listPeriod = 'viewMonth';
  var listSort = 'newest';

  /* تطبيع عربي: همزات/تاء مربوطة/ألف مقصورة/تشكيل/أرقام عربية،
     فـ«كهربا» تلاقي «كهرباء» و«اكل» تلاقي «أكل». */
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
  function periodMatches(date) {
    if (listPeriod === 'all') return true;
    if (listPeriod === 'viewMonth') {
      return date.slice(0, 7) === monthKey(viewYear, viewMonth);
    }
    var today = todayStr();
    if (listPeriod === 'today') return date === today;
    if (listPeriod === 'thisMonth') {
      return date.slice(0, 7) === today.slice(0, 7);
    }
    var d = new Date();
    if (listPeriod === 'lastMonth') {
      d.setDate(1);
      d.setMonth(d.getMonth() - 1);
      return date.slice(0, 7) ===
        d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    }
    if (listPeriod === 'last7') {
      d.setDate(d.getDate() - 6);
      var from = d.getFullYear() + '-' +
        String(d.getMonth() + 1).padStart(2, '0') + '-' +
        String(d.getDate()).padStart(2, '0');
      return date >= from && date <= today;
    }
    return true;
  }
  function filtersActive() {
    return !!$('search').value.trim() || listType !== 'all' ||
      !!listCategory || listPeriod !== 'viewMonth' ||
      listSort !== 'newest';
  }
  function clearListFilters() {
    listType = 'all';
    listCategory = null;
    listPeriod = 'viewMonth';
    listSort = 'newest';
    $('search').value = '';
    render();
  }
  function syncChips() {
    var values = {
      type: listType, period: listPeriod, sort: listSort,
      category: listCategory || 'all'
    };
    document.querySelectorAll('[data-chip-group]').forEach(function (chip) {
      var on = values[chip.dataset.chipGroup] === chip.dataset.chipValue;
      chip.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $('clearSearch').hidden = !filtersActive();
  }

  /* Animated counter with a plain fallback (common.js loads after
     * this file, so the first render simply sets the value). */
  function count(el, value) {
    if (window.hamoCount) window.hamoCount(el, value, fmt);
    else el.textContent = fmt(value);
  }

  /* Prompt 7: digit language from appearance settings. */
  function digitLocale() {
    return document.documentElement.dataset.digits === 'english'
      ? 'en-US' : 'ar-EG';
  }
  function fmt(n) {
    var rounded = Math.round(n * 100) / 100;
    return rounded.toLocaleString(digitLocale(),
      { maximumFractionDigits: 2 }) + ' ج.م';
  }
  function digitsStr(s) {
    s = String(s);
    if (document.documentElement.dataset.digits === 'english') {
      return s.replace(/[٠-٩]/g, function (c) {
        return String(c.charCodeAt(0) - 0x660);
      });
    }
    return s.replace(/[0-9]/g, function (c) {
      return String.fromCharCode(0x660 + Number(c));
    });
  }
  document.addEventListener('hamo-appearance', function () {
    render();
  });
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
    count($('sumExpense'), expense);
    count($('sumIncome'), income);
    count($('sumNet'), income - expense);
    var today = todayStr();
    var todaySum = 0;
    state.tx.forEach(function (t) {
      if (t.type === 'expense' && t.date === today) todaySum += Number(t.amount);
    });
    count($('sumToday'), todaySum);
    renderHero(expense, income, todaySum);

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
    maybeBudgetNotify(expense);

    renderReport(list, expense, income);
    renderAchievements();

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
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'cat-bar-row';
      row.setAttribute('aria-label',
        'عرض عمليات تصنيف ' + cat);
      row.addEventListener('click', function () {
        listCategory = cat;
        listType = 'expense';
        render();
        $('list').scrollIntoView({ behavior: 'smooth' });
      });
      var pct = expense ? Math.round(sums[cat] * 100 / expense) : 0;
      row.innerHTML = '<span class="name"></span>' +
        '<span class="cat-track"><i></i></span><span class="val"></span>';
      row.querySelector('.name').textContent = cat;
      var fill = row.querySelector('i');
      fill.style.width = '0%';
      fill.style.background = CAT_COLORS[cat] || '#94a3b8';
      requestAnimationFrame(function () {
        fill.style.width = pct + '%';
      });
      row.querySelector('.val').textContent = fmt(sums[cat]) + ' (' + pct + '٪)';
      bars.appendChild(row);
    });

    /* قائمة العمليات: بحث فوري + فلاتر + ترتيب (عرض بس) */
    syncChips();
    var q = $('search').value.trim();
    var visible = state.tx.filter(function (t) {
      if (!periodMatches(t.date)) return false;
      if (listType !== 'all' && t.type !== listType) return false;
      if (listCategory && t.category !== listCategory) return false;
      if (!q) return true;
      return searchMatches(t.category + ' ' + (t.note || '') + ' ' +
        t.amount + ' ' + t.date + ' ' +
        (t.type === 'expense' ? 'مصروف' : 'دخل'), q);
    }).sort(function (a, b) {
      if (listSort === 'biggest' || listSort === 'smallest') {
        var diff = listSort === 'biggest'
          ? Number(b.amount) - Number(a.amount)
          : Number(a.amount) - Number(b.amount);
        if (diff) return diff;
      }
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    $('txCount').textContent = state.tx.length
      ? 'يعرض ' + digitsStr(String(visible.length)) + ' من ' +
        digitsStr(String(state.tx.length)) + ' عملية' +
        (filtersActive()
          ? ' — البحث والفلاتر عرض بس، بياناتك زي ما هي' : '')
      : '';
    var box = $('txList');
    box.innerHTML = '';
    $('txEmpty').hidden = visible.length > 0;
    $('txEmptyText').textContent = filtersActive()
      ? 'مفيش عمليات مطابقة لبحثك أو فلاترك — جرّب كلمة تانية أو وسّع الفلاتر، بياناتك زي ما هي.'
      : 'مفيش عمليات في الشهر ده لسه — ضيف أول عملية من فوق.';
    $('txClearAll').hidden = !filtersActive();
    visible.forEach(function (t) {
      var row = document.createElement('article');
      row.className = 'tx';
      var day = digitsStr(t.date.slice(8, 10) + '/' + t.date.slice(5, 7) + '/' + t.date.slice(0, 4));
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
      row.querySelector('.del').addEventListener('click', async function () {
        var ok = window.hamoConfirm
          ? await window.hamoConfirm('حذف العملية؟',
              'تحذف العملية دي؟ (' + t.category + ' ' + fmt(Number(t.amount)) + ') لا يمكن التراجع بعد الحذف.', 'حذف')
          : window.confirm('تحذف العملية دي؟');
        if (!ok) return;
        state.tx = state.tx.filter(function (x) { return x.id !== t.id; });
        if (editingId === t.id) cancelEdit();
        saveState();
        render();
        if (window.hamoToast) window.hamoToast('اتحذفت العملية');
      });
      box.appendChild(row);
    });
  }


  /* بطاقة البطل: صافي الشهر + أعلى تصنيف + رسم 7 أيام + الميزانية،
     كلها من العمليات الحقيقية المحفوظة على الجهاز. */
  function renderHero(expense, income, todaySum) {
    var net = income - expense;
    var heroNet = $('heroNet');
    if (!heroNet) return;
    count(heroNet, net);
    heroNet.classList.toggle('negative', net < 0);
    var sums = {};
    monthTx().forEach(function (t) {
      if (t.type === 'expense') {
        sums[t.category] = (sums[t.category] || 0) + Number(t.amount);
      }
    });
    var topCat = null, topSum = 0;
    Object.keys(sums).forEach(function (c) {
      if (sums[c] > topSum) { topSum = sums[c]; topCat = c; }
    });
    $('heroSub').textContent = 'صافي الشهر (الدخل − المصروفات) · ' +
      'مصروفات النهارده ' + fmt(todaySum) + ' · مصروفات الشهر ' +
      fmt(expense) + ' · دخل الشهر ' + fmt(income) +
      (topCat
        ? ' · أعلى تصنيف: ' + topCat + ' (' + fmt(topSum) + ')'
        : ' · لسه ما فيش مصروفات مسجلة الشهر ده — ضيف أول مصروف من الإجراءات السريعة تحت');
    /* أعمدة آخر 7 أيام */
    var dayNames = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
    var values = [], labels = [];
    for (var i = 6; i >= 0; i--) {
      var d = new Date();
      d.setDate(d.getDate() - i);
      var iso = d.getFullYear() + '-' +
        String(d.getMonth() + 1).padStart(2, '0') + '-' +
        String(d.getDate()).padStart(2, '0');
      var sum = 0;
      state.tx.forEach(function (t) {
        if (t.type === 'expense' && t.date === iso) sum += Number(t.amount);
      });
      values.push(sum);
      labels.push(i === 0 ? 'اليوم' : dayNames[d.getDay()]);
    }
    var max = Math.max.apply(null, values.concat([0]));
    var chart = $('heroChart'), lab = $('heroChartLabels');
    chart.innerHTML = '';
    lab.innerHTML = '';
    values.forEach(function (v, idx) {
      var col = document.createElement('div');
      col.className = 'mini-col';
      var pct = max > 0 ? Math.max(4, Math.round(v * 100 / max)) : 4;
      col.innerHTML = '<span class="mini-val"></span><span class="mini-bar' +
        (idx === 6 ? ' today' : '') + '"></span>';
      col.querySelector('.mini-val').textContent =
        v > 0 ? Math.round(v).toLocaleString(digitLocale()) : '';
      var bar = col.querySelector('.mini-bar');
      bar.style.height = '3px';
      requestAnimationFrame(function () {
        bar.style.height = pct + '%';
      });
      chart.appendChild(col);
      var s = document.createElement('span');
      s.textContent = labels[idx];
      lab.appendChild(s);
    });
    chart.setAttribute('aria-label',
      'مصروفات آخر سبعة أيام: ' + labels.map(function (l, idx) {
        return l + ' ' + fmt(values[idx]);
      }).join('، '));
    var hb = $('heroBudget');
    if (state.budget > 0) {
      var left = state.budget - expense;
      hb.textContent = left >= 0
        ? '🎯 فاضل من ميزانيتك ' + fmt(left) + ' من ' + fmt(state.budget)
        : '🎯 عدّيت ميزانيتك بـ' + fmt(-left) +
          ' (الميزانية ' + fmt(state.budget) + ')';
      hb.className = 'hero-budget ' + (left >= 0 ? 'ok' : 'over');
    } else {
      hb.textContent = '🎯 من غير ميزانية شهرية لسه — حدّدها من قسم الميزانية والنسخ الاحتياطي تحت';
      hb.className = 'hero-budget';
    }
  }

  /* إجراءات سريعة بأيقونات مرسومة بالكود */
  function goTo(id) {
    var el = $(id);
    /* Prompt 17: a hidden section is never a dead button — fall
       back to the essential summary and say where to unhide it. */
    if (el && el.hidden) {
      if (window.hamoToast) window.hamoToast('القسم ده مخفي من «تخصيص أعمق» في إعدادات المظهر — ' +
        'تقدر تظهره من هناك');
      el = $('month') || $('appearance');
    }
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  }
  $('qaExpense').addEventListener('click', function () {
  setType('expense'); goTo('add'); $('amount').focus();
  });
  $('qaIncome').addEventListener('click', function () {
    setType('income'); goTo('add'); $('amount').focus();
  });
  $('qaList').addEventListener('click', function () { goTo('list'); });
  $('qaTools').addEventListener('click', function () { goTo('tools'); });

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
    if (window.hamoTransition) {
      window.hamoTransition(document.querySelector('.summary'));
    }
  });
  $('nextMonth').addEventListener('click', function () {
    viewMonth++;
    if (viewMonth > 11) { viewMonth = 0; viewYear++; }
    render();
    if (window.hamoTransition) {
      window.hamoTransition(document.querySelector('.summary'));
    }
  });
  $('search').addEventListener('input', render);
  /* البرومبت التامن: شرائح الفلاتر والترتيب + مسح الكل */
  (function buildCategoryChips() {
    var wrap = $('catChips');
    var all = ['all'].concat(EXPENSE_CATS).concat(
      INCOME_CATS.filter(function (c) {
        return EXPENSE_CATS.indexOf(c) === -1;
      }));
    all.forEach(function (cat) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip';
      chip.dataset.chipGroup = 'category';
      chip.dataset.chipValue = cat;
      chip.setAttribute('aria-pressed', cat === 'all' ? 'true' : 'false');
      chip.textContent = cat === 'all' ? 'كل التصنيفات' : cat;
      wrap.appendChild(chip);
    });
  })();
  document.querySelectorAll('[data-chip-group]').forEach(function (chip) {
    chip.addEventListener('click', function () {
      var group = chip.dataset.chipGroup;
      var value = chip.dataset.chipValue;
      if (group === 'type') listType = value;
      else if (group === 'period') listPeriod = value;
      else if (group === 'sort') listSort = value;
      else if (group === 'category') {
        listCategory = value === 'all' ? null : value;
      }
      render();
    });
  });
  $('clearSearch').addEventListener('click', clearListFilters);
  $('txClearAll').addEventListener('click', clearListFilters);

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


  /* البرومبت التاسع: تقارير ومشاركة أنيقة — ملخص الشهر المعروض
     من العمليات الحقيقية، بلا ملحوظات أبداً في النص/الصورة. */
  function monthReportText(list, expense, income) {
    var net = income - expense;
    var sums = {};
    list.forEach(function (t) {
      if (t.type === 'expense') {
        sums[t.category] = (sums[t.category] || 0) + Number(t.amount);
      }
    });
    var topCat = null, topSum = 0;
    Object.keys(sums).forEach(function (c) {
      if (sums[c] > topSum) { topSum = sums[c]; topCat = c; }
    });
    var lines = ['📊 ملخص ' + MONTH_NAMES[viewMonth] + ' ' +
      digitsStr(String(viewYear)) + ' — حاسبة المصاريف'];
    if (!list.length) {
      lines.push('لسه ما فيش عمليات مسجلة الشهر ده.');
    } else {
      lines.push('💵 الدخل: ' + fmt(income));
      lines.push('💸 المصروفات: ' + fmt(expense));
      lines.push((net < 0 ? '📉 الصافي: −' : '📈 الصافي: ') +
        fmt(Math.abs(net)));
      lines.push('🧾 عدد العمليات: ' + digitsStr(String(list.length)));
      if (topCat) {
        lines.push('🏷️ أعلى تصنيف مصروفات: ' + topCat +
          ' (' + fmt(topSum) + ')');
      }
      if (state.budget > 0) {
        var left = state.budget - expense;
        lines.push(left >= 0
          ? '🎯 فاضل من الميزانية: ' + fmt(left) + ' من ' +
            fmt(state.budget)
          : '🎯 عدّيت الميزانية بـ' + fmt(-left) +
            ' (الميزانية ' + fmt(state.budget) + ')');
      }
      if (net > 0 && income > 0) {
        lines.push('🏆 إنجاز الشهر: صافي موجب ' + fmt(net) +
          ' — كمّل كده!');
      } else if (state.budget > 0 && expense > 0 &&
          expense <= state.budget) {
        lines.push('🏆 إنجاز الشهر: مصروفاتك جوه الميزانية لحد دلوقتي.');
      }
    }
    lines.push('المطور: محمد أسامة • Hamo Dev');
    return lines.join('\n');
  }
  function currentReportText() {
    var list = monthTx(), expense = 0, income = 0;
    list.forEach(function (t) {
      if (t.type === 'expense') expense += Number(t.amount);
      else income += Number(t.amount);
    });
    return monthReportText(list, expense, income);
  }
  function renderReport(list, expense, income) {
    var el = $('reportPreview');
    if (el) el.textContent = monthReportText(list, expense, income);
  }
  function toastMsg(m) { if (window.hamoToast) window.hamoToast(m); }
  $('shareReportTextBtn').addEventListener('click', async function () {
    var text = currentReportText();
    if (navigator.share) {
      try {
        await navigator.share({ title: 'ملخص الشهر', text: text });
        return;
      } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(text);
      toastMsg('اتنسخ ملخص الشهر ✓ الصقه في أي مكان');
    } catch (e) { toastMsg('تعذّرت المشاركة على جهازك'); }
  });
  $('copyReportBtn').addEventListener('click', async function () {
    try {
      await navigator.clipboard.writeText(currentReportText());
      toastMsg('اتنسخ ملخص الشهر ✅');
    } catch (e) { toastMsg('تعذر النسخ'); }
  });
  $('exportMonthCsvBtn').addEventListener('click', function () {
    var lines = ['التاريخ,النوع,التصنيف,المبلغ,ملحوظة'];
    monthTx().slice().sort(function (a, b) {
      return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0);
    }).forEach(function (t) {
      var esc = function (v) {
        return '"' + String(v === undefined ? '' : v)
          .replace(/"/g, '""') + '"';
      };
      lines.push([t.date, t.type === 'expense' ? 'مصروف' : 'دخل',
        esc(t.category),
        Number(t.amount).toFixed(2), esc(t.note || '')].join(','));
    });
    downloadBlob(new Blob(['\ufeff' + lines.join('\r\n')],
      { type: 'text/csv;charset=utf-8' }),
      'hamo-expenses-' + monthKey(viewYear, viewMonth) + '.csv');
    toastMsg('نزل CSV الشهر المعروض ✓ يفتح في إكسل');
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
      var lines = currentReportText().split('\n');
      var y = 210;
      lines.forEach(function (line, i) {
        if (i === 0) {
          ctx.fillStyle = '#e9b44c';
          ctx.font = '900 62px Cairo, sans-serif';
          y += 30;
        } else if (line.indexOf('📈') === 0 ||
            line.indexOf('📉') === 0) {
          ctx.fillStyle = '#ffffff';
          ctx.font = '900 72px Cairo, sans-serif';
          y += 46;
        } else if (i === lines.length - 1) {
          ctx.fillStyle = '#9fb3c8';
          ctx.font = '600 40px Cairo, sans-serif';
          y = 1240;
        } else {
          ctx.fillStyle = '#f1f5f9';
          ctx.font = '600 48px Cairo, sans-serif';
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
    if (!blob) { toastMsg('تعذّر إنشاء الصورة'); return; }
    var name = 'hamo-expenses-' + monthKey(viewYear, viewMonth) + '.png';
    var file = null;
    try { file = new File([blob], name, { type: 'image/png' }); }
    catch (e) { }
    if (file && navigator.canShare &&
        navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file],
          title: 'ملخص الشهر', text: currentReportText() });
        return;
      } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    downloadBlob(blob, name);
    toastMsg('نزلت صورة ملخص الشهر ✓ شاركها من ملفاتك');
  });


  /* البرومبت 19: طباعة ومشاركة أجمل — تقرير PDF شهري أنيق
     من العمليات الحقيقية، معاينة قبل الطباعة أو المشاركة،
     وملاحظات العمليات بره افتراضياً ولا تدخل إلا باختيار
     صريح لكل تقرير. مش مقفول ورا الاشتراك. */
  var reportIncludeNotes = false;
  var printPreviewForPrint = true;
  function reportDateLabel() {
    return new Date().toLocaleDateString('ar-EG',
      { day: 'numeric', month: 'long', year: 'numeric' });
  }
  function reportIncludedText(includeNotes) {
    return 'اللي هيظهر في التقرير: عنوان الشهر وتاريخه، ' +
      'الإجماليات، المصروفات حسب التصنيف، وقائمة عمليات ' +
      'الشهر (التاريخ والنوع والتصنيف والمبلغ)' +
      (includeNotes
        ? ' وملاحظات العمليات لأنك اخترت تضمينها.'
        : '. ملاحظات العمليات مش هتظهر إلا لو اخترت ' +
          'تضمينها في المعاينة.');
  }
  function reportPdfLines(includeNotes) {
    var list = monthTx().slice().sort(function (a, b) {
      return a.date < b.date ? -1 : (a.date > b.date ? 1 : 0);
    });
    var label = MONTH_NAMES[viewMonth] + ' ' +
      digitsStr(String(viewYear));
    var lines = ['تقرير ' + label + ' — حاسبة المصاريف',
      'اتعمل في ' + reportDateLabel()];
    if (!list.length) {
      lines.push('لسه ما فيش عمليات مسجلة الشهر ده، ' +
        'فمفيش تقرير يتطبع أو يتشارك.');
      lines.push('المطور: محمد أسامة • Hamo Dev');
      return lines;
    }
    var expense = 0, income = 0, sums = {};
    list.forEach(function (t) {
      if (t.type === 'expense') {
        expense += Number(t.amount);
        sums[t.category] = (sums[t.category] || 0) +
          Number(t.amount);
      } else income += Number(t.amount);
    });
    var net = income - expense;
    lines.push('الدخل: ' + fmt(income));
    lines.push('المصروفات: ' + fmt(expense));
    lines.push((net < 0 ? 'الصافي: −' : 'الصافي: ') +
      fmt(Math.abs(net)));
    lines.push('عدد العمليات: ' + digitsStr(String(list.length)));
    if (state.budget > 0) {
      var left = state.budget - expense;
      lines.push(left >= 0
        ? 'فاضل من الميزانية: ' + fmt(left) + ' من ' +
          fmt(state.budget)
        : 'عدّيت الميزانية بـ' + fmt(-left) + ' (الميزانية ' +
          fmt(state.budget) + ')');
    }
    var cats = Object.keys(sums).sort();
    if (cats.length) {
      lines.push('المصروفات حسب التصنيف:');
      cats.forEach(function (c) {
        lines.push('• ' + c + ': ' + fmt(sums[c]));
      });
    }
    lines.push('عمليات الشهر:');
    list.forEach(function (t) {
      var row = digitsStr(t.date) + '  ' +
        (t.type === 'expense' ? 'مصروف' : 'دخل') + '  ' +
        t.category + '  ' + fmt(Number(t.amount));
      if (includeNotes && t.note && String(t.note).trim()) {
        row += '  —  ' + String(t.note).trim();
      }
      lines.push(row);
    });
    lines.push('المطور: محمد أسامة • Hamo Dev');
    return lines;
  }
  function refreshPrintPreview() {
    var lines = reportPdfLines(reportIncludeNotes);
    $('printPreviewText').textContent = lines.join('\n');
    $('printPreviewIncluded').textContent =
      reportIncludedText(reportIncludeNotes) +
      ' مفيش حاجة هتتبعت لأي مكان إلا لما تختار وجهة ' +
      'بنفسك في نافذة النظام.';
    var inc = $('printIncluded');
    if (inc) inc.textContent =
      reportIncludedText(reportIncludeNotes);
    var empty = monthTx().length === 0;
    var go = $('printPreviewGo');
    go.disabled = empty;
    go.setAttribute('aria-disabled', empty ? 'true' : 'false');
    $('printPreviewNotes').disabled = empty;
  }
  function openPrintPreview(forPrint) {
    printPreviewForPrint = forPrint;
    $('printPreviewTitle').textContent =
      '🖨️ معاينة التقرير قبل ' + (forPrint ? 'الطباعة' : 'المشاركة');
    $('printPreviewGo').textContent =
      forPrint ? '🖨️ طباعة' : '📄 مشاركة PDF';
    $('printPreviewNotes').checked = reportIncludeNotes;
    refreshPrintPreview();
    $('printPreviewDialog').hidden = false;
    $('printPreviewGo').focus();
  }
  function closePrintPreview() {
    $('printPreviewDialog').hidden = true;
  }
  if ($('printIncluded')) {
    $('printIncluded').textContent = reportIncludedText(reportIncludeNotes);
  }
  $('printPreviewBtn').addEventListener('click', function () {
    openPrintPreview(true);
  });
  $('sharePdfReportBtn').addEventListener('click', function () {
    openPrintPreview(false);
  });
  $('printPreviewCancel').addEventListener('click',
    closePrintPreview);
  $('printPreviewNotes').addEventListener('change', function (e) {
    reportIncludeNotes = !!e.target.checked;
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
    sub.textContent = reportDateLabel() +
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
  /* بناء PDF من صفحات JPEG مرسومة بالكانفس (من غير مكتبات). */
  function jpegPdfBlob(pages, title) {
    var enc = new TextEncoder();
    var chunks = [], length = 0, offsets = [];
    function push(d) {
      var b = typeof d === 'string' ? enc.encode(d) : d;
      chunks.push(b); length += b.length;
    }
    var pageObj = function (i) { return 3 + i * 3; };
    var contentObj = function (i) { return 4 + i * 3; };
    var imageObj = function (i) { return 5 + i * 3; };
    var infoObj = 3 + pages.length * 3;
    function beginObj(n) { offsets[n] = length; push(n + ' 0 obj\n'); }
    push('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
    beginObj(1);
    push('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    beginObj(2);
    push('<< /Type /Pages /Kids [' + pages.map(function (_, i) {
      return pageObj(i) + ' 0 R';
    }).join(' ') + '] /Count ' + pages.length + ' >>\nendobj\n');
    pages.forEach(function (p, i) {
      beginObj(pageObj(i));
      push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] ' +
        '/Resources << /XObject << /Im0 ' + imageObj(i) +
        ' 0 R >> >> /Contents ' + contentObj(i) +
        ' 0 R >>\nendobj\n');
      var content = 'q 595 0 0 842 0 0 cm /Im0 Do Q\n';
      beginObj(contentObj(i));
      push('<< /Length ' + content.length + ' >>\nstream\n' +
        content + 'endstream\nendobj\n');
      beginObj(imageObj(i));
      push('<< /Type /XObject /Subtype /Image /Width ' + p.w +
        ' /Height ' + p.h + ' /ColorSpace /DeviceRGB ' +
        '/BitsPerComponent 8 /Filter /DCTDecode /Length ' +
        p.jpeg.length + ' >>\nstream\n');
      push(p.jpeg);
      push('\nendstream\nendobj\n');
    });
    beginObj(infoObj);
    var safe = String(title || 'Hamo Dev')
      .replace(/[^\x20-\x7e]/g, '').slice(0, 80) || 'Hamo Dev';
    push('<< /Title (' + safe.replace(/([()\\])/g, '\\$1') +
      ') /Creator (Hamo Dev) /Producer (Hamo Dev) >>\nendobj\n');
    var xref = length;
    push('xref\n0 ' + (infoObj + 1) + '\n0000000000 65535 f \n');
    for (var n = 1; n <= infoObj; n++) {
      push(String(offsets[n]).padStart(10, '0') + ' 00000 n \n');
    }
    push('trailer\n<< /Size ' + (infoObj + 1) +
      ' /Root 1 0 R /Info ' + infoObj + ' 0 R >>\nstartxref\n' +
      xref + '\n%%EOF\n');
    return new Blob(chunks, { type: 'application/pdf' });
  }
  function reportPdfBlob() {
    var lines = reportPdfLines(reportIncludeNotes);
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
          ctx.fillText('حاسبة المصاريف — تقرير ' +
            MONTH_NAMES[viewMonth] + ' ' +
            digitsStr(String(viewYear)), 1140, 88);
          ctx.font = '600 27px Cairo, sans-serif';
          ctx.fillStyle = hc ? '#ffffff' : '#f3e3c2';
          ctx.fillText(reportDateLabel() +
            '  •  المطور: محمد أسامة', 1140, 142);
          var y = 276;
          lines.slice(page * perPage, (page + 1) * perPage)
            .forEach(function (line, i) {
              var head = (page * perPage + i) === 0 ||
                /:$/.test(line);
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
          ctx.fillText('صفحة ' + digitsStr(String(page + 1)) +
            ' من ' + digitsStr(String(pageCount)) +
            '  •  المطور: محمد أسامة • Hamo Dev', 620, 1692);
          canvas.toBlob(function (blob) {
            blob.arrayBuffer().then(function (buf) {
              resolve({ jpeg: new Uint8Array(buf),
                w: 1240, h: 1754 });
            });
          }, 'image/jpeg', 0.92);
        });
      })(pg));
    }
    return Promise.all(jobs).then(function (pages) {
      return jpegPdfBlob(pages, 'Hamo Dev - Expenses Report');
    });
  }
  $('printPreviewGo').addEventListener('click', async function () {
    if (monthTx().length === 0) return;
    var forPrint = printPreviewForPrint;
    closePrintPreview();
    if (forPrint) {
      fillPrintSheet(reportPdfLines(reportIncludeNotes),
        'حاسبة المصاريف — تقرير ' + MONTH_NAMES[viewMonth] +
        ' ' + digitsStr(String(viewYear)));
      setTimeout(function () { window.print(); }, 60);
      return;
    }
    try {
      var blob = await reportPdfBlob();
      var name = 'hamo-expenses-' +
        monthKey(viewYear, viewMonth) + '.pdf';
      var file = null;
      try {
        file = new File([blob], name,
          { type: 'application/pdf' });
      } catch (e) {}
      if (file && navigator.canShare &&
          navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file],
          title: 'تقرير الشهر' });
        return;
      }
      downloadBlob(blob, name);
      toastMsg('نزل تقرير الشهر PDF ✓ شاركه من ملفاتك');
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      toastMsg('تعذّرت مشاركة PDF على جهازك');
    }
  });

  /* ---- البرومبت الثامن عشر: إنجازات لطيفة وتحديات خفيفة ----
     من العمليات المسجلة فعلاً بس: مراحل وصلتها، تقدمك للجاية،
     وتاريخ فتح كل إنجاز. لا نشاط مخترع ولا عملة وهمية ولا ميزة
     مقفولة وراها، والتحديات اختيارية من غير إشعارات مزعجة ولا
     عقاب ولا سلسلة بتضيع. الحالة محلية وتدخل النسخة الاحتياطية
     من غير أسرار؛ وعند الاستعادة تُنقّى ويُعاد حساب التقدم من
     العمليات نفسها فملف مصنوع لا يزوّر إنجازاً. */
  var ACH_KEY = 'hamo-expenses-ach-p18';
  var ACH_KNOWN = ['tx1', 'tx10', 'tx25', 'tx50', 'tx100', 'tx250',
    'days3', 'days7', 'days14', 'days30', 'days60',
    'budget1', 'budget3', 'budget6', 'budget12'];
  function achCleanCelebrated(list) {
    var out = [];
    (Array.isArray(list) ? list : []).forEach(function (id) {
      if (ACH_KNOWN.indexOf(id) >= 0 && out.indexOf(id) < 0) {
        out.push(id);
      }
    });
    return out;
  }
  function achState() {
    var fallback = { enabled: true, challenges: true,
      celebrated: [] };
    try {
      var saved = JSON.parse(localStorage.getItem(ACH_KEY) ||
        'null');
      if (!saved || typeof saved !== 'object') return fallback;
      return {
        enabled: saved.enabled !== false,
        challenges: saved.challenges !== false,
        celebrated: achCleanCelebrated(
          Array.isArray(saved.celebrated) ? saved.celebrated
            : String(saved.celebrated || '').split(','))
      };
    } catch (e) { return fallback; }
  }
  function achSave(st) {
    try {
      localStorage.setItem(ACH_KEY, JSON.stringify({
        enabled: !!st.enabled, challenges: !!st.challenges,
        celebrated: achCleanCelebrated(st.celebrated)
      }));
    } catch (e) {}
  }
  function achMonthEnd(month) {
    var y = Number(month.slice(0, 4));
    var m = Number(month.slice(5, 7));
    var last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return month + '-' + String(last).padStart(2, '0');
  }
  function achCompute() {
    var dates = state.tx.map(function (t) { return t.date; })
      .filter(function (d) { return validTxDate(d); }).sort();
    var distinct = [];
    dates.forEach(function (d) {
      if (distinct.indexOf(d) < 0) distinct.push(d);
    });
    var monthExp = {};
    state.tx.forEach(function (t) {
      if (t.type !== 'expense') return;
      var month = t.date.slice(0, 7);
      monthExp[month] = (monthExp[month] || 0) +
        Math.round(Number(t.amount) * 100);
    });
    var budgetCents = Math.round((Number(state.budget) || 0) * 100);
    var thisMonth = todayStr().slice(0, 7);
    var budgetMonths = Object.keys(monthExp).sort()
      .filter(function (month) {
        return budgetCents > 0 && month < thisMonth &&
          monthExp[month] > 0 && monthExp[month] <= budgetCents;
      });
    var items = [];
    [[1, 'أول عملية مسجلة'], [10, '10 عملية مسجلة'],
     [25, '25 عملية مسجلة'], [50, '50 عملية مسجلة'],
     [100, '100 عملية مسجلة'], [250, '250 عملية مسجلة']]
      .forEach(function (pair) {
        items.push({ id: 'tx' + pair[0], group: 'tx',
          title: pair[1], target: pair[0],
          current: dates.length,
          date: dates.length >= pair[0]
            ? dates[pair[0] - 1] : null });
      });
    [3, 7, 14, 30, 60].forEach(function (t) {
      items.push({ id: 'days' + t, group: 'days',
        title: 'تسجيل في ' + t + ' أيام مختلفة', target: t,
        current: distinct.length,
        date: distinct.length >= t ? distinct[t - 1] : null });
    });
    [1, 3, 6, 12].forEach(function (t) {
      items.push({ id: 'budget' + t, group: 'budget',
        title: t === 1
          ? 'شهر مكتمل مصروفاته المسجلة جوه ميزانيتك الحالية'
          : t + ' شهور مكتملة مصروفاتها المسجلة جوه ' +
            'ميزانيتك الحالية',
        target: t, current: budgetMonths.length,
        date: budgetMonths.length >= t
          ? achMonthEnd(budgetMonths[t - 1]) : null });
    });
    items.forEach(function (it) {
      it.unlocked = it.current >= it.target;
      if (!it.unlocked) it.date = null;
    });
    var today = todayStr();
    var from = new Date();
    from.setDate(from.getDate() - 6);
    var fromIso = from.getFullYear() + '-' +
      String(from.getMonth() + 1).padStart(2, '0') + '-' +
      String(from.getDate()).padStart(2, '0');
    var last7 = [];
    var todayCount = 0;
    dates.forEach(function (d) {
      if (d === today) todayCount++;
      if (d >= fromIso && d <= today &&
          last7.indexOf(d) < 0) last7.push(d);
    });
    return { items: items, todayCount: todayCount,
      last7Days: last7.length, budgetCents: budgetCents };
  }
  function validTxDate(d) {
    return /^\d{4}-\d{2}-\d{2}$/.test(d || '');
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
        'بياناتك وكل وظايف البرنامج زي ما هي، ومفيش أي ميزة ' +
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
      banner.textContent = '🎉 إنجاز جديد من بياناتك الحقيقية: ' +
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
    intro.textContent = 'من عملياتك المسجلة فعلاً بس — لا نشاط ' +
      'مخترع ولا عملة وهمية، ومفيش ميزة مقفولة ورا أي إنجاز. ' +
      'تقدر تخفي القسم كله من «تخصيص أعمق» أو تقفله من تحت.';
    box.appendChild(intro);
    ['tx', 'days', 'budget'].forEach(function (group) {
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
            digitsStr(String(Math.min(it.current, it.target))) +
              ' من ' + digitsStr(String(it.target)),
            it.current, it.target, false));
        }
      });
    });
    if (data.budgetCents <= 0) {
      var note = document.createElement('p');
      note.className = 'ach-note';
      note.textContent = 'إنجازات الشهور جوه الميزانية هتظهر ' +
        'لما تحدد ميزانية شهرية من قسم الميزانية.';
      box.appendChild(note);
    }
    if (st.challenges) {
      var chTitle = document.createElement('h3');
      chTitle.className = 'ach-ch-title';
      chTitle.textContent = '🌿 تحديات خفيفة (اختيارية)';
      box.appendChild(chTitle);
      box.appendChild(achRow(
        'النهارده: سجّل عملية واحدة لو حصلت فعلاً',
        data.todayCount >= 1 ? 'تم النهارده ✓'
          : 'لسه — من غير أي ضغط',
        Math.min(data.todayCount, 1), 1, data.todayCount >= 1));
      box.appendChild(achRow(
        'آخر ٧ أيام: تسجيل في ٣ أيام مختلفة',
        digitsStr(String(Math.min(data.last7Days, 3))) +
          ' من ' + digitsStr('3') + ' أيام',
        data.last7Days, 3, data.last7Days >= 3));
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
      celebrated: st.celebrated.join(',') };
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
    return clean;
  }

  /* ---- البرومبت الثاني عشر: نسخ احتياطي واستعادة موحدة ----
     صيغة واحدة للويب والأندرويد: العمليات والميزانية والإعدادات
     بس، من غير حالة اشتراك أو أسرار، ومن غير رفع لأي سيرفر.
     الاستعادة بمعاينة وتأكيد ونسخة أمان قبل الاستبدال، والملف
     التالف يُرفض كله. النسخة التلقائية والأمان في localStorage. */
  var BACKUP_AUTO_KEY = 'hamo-expenses-backup-auto-v1';
  var BACKUP_SAFETY_KEY = 'hamo-expenses-backup-safety-v1';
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
  function budgetAlertsNow() {
    try {
      return localStorage.getItem('hamo-expenses-notif-p11') === '1';
    } catch (e) { return false; }
  }
  function buildBackup() {
    return {
      format: 'hamo-backup', version: 1, app: 'hamo-expenses',
      appVersion: 'web', exportedAt: new Date().toISOString(),
      data: {
        transactions: state.tx.map(function (t) {
          return {
            id: t.id, income: t.type === 'income',
            amount: Math.round(Number(t.amount) * 100) / 100,
            category: String(t.category || 'أخرى'),
            note: String(t.note || ''), date: t.date
          };
        }),
        budgetCents: Math.round((Number(state.budget) || 0) * 100),
        achievements: achBackup(),
        settings: {
          appearance: appearanceNow(),
          budgetAlerts: budgetAlertsNow()
        }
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
    el.textContent = '🔄 النسخة التلقائية المحلية: ' +
      (auto ? backupTimeText(auto.savedAt) : 'لسه مفيش') +
      '\n🛟 نسخة الأمان قبل آخر استبدال: ' +
      (safety ? backupTimeText(safety.savedAt) : 'لسه مفيش') +
      '\n🧾 عملياتك الحالية: ' + state.tx.length + ' عملية';
    var safetyBtn = $('restoreSafetyBtn');
    if (safetyBtn) {
      safetyBtn.disabled = !safety;
      safetyBtn.style.opacity = safety ? '' : '0.45';
    }
  }
  /* تلقائية: بعد كل حفظ بيانات، وعند الفتح لو غائبة أو قديمة.
     لا تُكتب فوق نسخة موجودة ببيانات فاضية عند الفتح. */
  function writeAutoBackup(force) {
    var existing = readLocalBackup(BACKUP_AUTO_KEY);
    if (!force) {
      if (existing &&
          Date.now() - (existing.savedAt || 0) < 6 * 60 * 60 * 1000) {
        return true;
      }
      if (existing && !state.tx.length && !state.budget) return true;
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
    var keys = ['premium', 'premium_active', 'premium_expiry',
      'subscription', 'dev_pin', 'master_code', 'secret',
      'activation_code', 'privacy', 'privacy_lock', 'privacy_pin'];
    return keys.filter(function (k) {
      return Object.prototype.hasOwnProperty.call(obj, k);
    }).length;
  }
  function validBackupDate(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return false;
    var y = Number(date.slice(0, 4));
    var m = Number(date.slice(5, 7));
    var d = Number(date.slice(8, 10));
    if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) {
      return false;
    }
    var dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 &&
      dt.getUTCDate() === d;
  }
  /* تحليل صارم: أي عملية تالفة ترفض الملف كله. يقبل الصيغة
     الموحدة وصيغة الويب القديمة ومصفوفة عمليات خام. */
  function parseBackup(text) {
    var t = String(text == null ? '' : text).trim();
    if (t.charCodeAt(0) === 0xFEFF) t = t.slice(1).trim();
    if (!t) throw backupError('الملف فاضي');
    var root;
    try { root = JSON.parse(t); }
    catch (e) {
      throw backupError('الملف ده مش نسخة احتياطية سليمة من حاسبة المصاريف — بياناتك زي ما هي');
    }
    var data = { tx: [], hasBudget: false, budget: 0,
      hasSettings: false, appearance: null, budgetAlerts: null,
      achievements: null,
      exportedAt: null, ignoredSecrets: 0 };
    var arr;
    if (Array.isArray(root)) {
      arr = root;
    } else if (root && typeof root === 'object') {
      if (root.format && root.format !== 'hamo-backup') {
        throw backupError('النسخة دي مش من حاسبة المصاريف');
      }
      if (root.app && root.app !== 'hamo-expenses' &&
          root.app !== 'hamo-expenses-web') {
        throw backupError('النسخة دي مش من حاسبة المصاريف أو أحدث من البرنامج — حدّث البرنامج الأول');
      }
      if (root.version != null && Number(root.version) > 1) {
        throw backupError('النسخة دي أحدث من البرنامج — حدّث البرنامج الأول');
      }
      var body = (root.data && typeof root.data === 'object')
        ? root.data : root;
      data.exportedAt = root.exportedAt || body.exportedAt || null;
      arr = Array.isArray(body.transactions) ? body.transactions
        : Array.isArray(body.tx) ? body.tx : null;
      if (!arr) {
        throw backupError('الملف ده مش نسخة احتياطية سليمة من حاسبة المصاريف');
      }
      data.ignoredSecrets = countIgnoredSecrets(root) +
        countIgnoredSecrets(body);
      if (body.budgetCents != null) {
        var cents = Number(body.budgetCents);
        if (!isFinite(cents) || cents < 0 || cents >= 1e11 ||
            Math.floor(cents) !== cents) {
          throw backupError('ميزانية النسخة تالفة');
        }
        data.hasBudget = true;
        data.budget = cents / 100;
      } else if (body.budget != null) {
        var budget = Number(body.budget);
        if (!isFinite(budget) || budget < 0 || budget >= 1e9) {
          throw backupError('ميزانية النسخة تالفة');
        }
        data.hasBudget = true;
        data.budget = Math.round(budget * 100) / 100;
      }
      if (body.achievements != null) {
        data.achievements = cleanAchievements(body.achievements,
          function () {
            throw backupError('إعدادات النسخة تالفة');
          });
      }
      var settings = body.settings;
      if (settings && typeof settings === 'object') {
        data.ignoredSecrets += countIgnoredSecrets(settings);
        var ap = settings.appearance;
        if (ap && typeof ap === 'object') {
          var clean = {};
          if (ap.theme != null) {
            if (ap.theme !== 'dark' && ap.theme !== 'light') {
              throw backupError('إعدادات النسخة تالفة');
            }
            clean.theme = ap.theme;
          }
          if (ap.font != null) {
            if (['small', 'medium', 'large'].indexOf(ap.font) < 0) {
              throw backupError('إعدادات النسخة تالفة');
            }
            clean.font = ap.font;
          }
          ['haptic', 'motion'].forEach(function (k) {
            if (ap[k] != null) {
              if (typeof ap[k] !== 'boolean') {
                throw backupError('إعدادات النسخة تالفة');
              }
              clean[k] = ap[k];
            }
          });
          if (ap.digits != null) {
            if (ap.digits !== 'arabic' && ap.digits !== 'english') {
              throw backupError('إعدادات النسخة تالفة');
            }
            clean.digits = ap.digits;
          }
          if (ap.customize != null) {
            clean.customize = cleanCustomize(ap.customize,
              function () {
                throw backupError('إعدادات النسخة تالفة');
              });
          }
          data.appearance = clean;
          data.hasSettings = true;
        }
        if (settings.budgetAlerts != null) {
          if (typeof settings.budgetAlerts !== 'boolean') {
            throw backupError('إعدادات النسخة تالفة');
          }
          data.budgetAlerts = settings.budgetAlerts;
          data.hasSettings = true;
        }
      }
    } else {
      throw backupError('الملف ده مش نسخة احتياطية سليمة من حاسبة المصاريف');
    }
    if (arr.length > 20000) {
      throw backupError('النسخة فيها عمليات أكتر من الحد المعقول — اترفضت');
    }
    var seen = {};
    arr.forEach(function (item, i) {
      function bad() {
        throw backupError('في عملية تالفة في النسخة — اترفضت كلها وبياناتك زي ما هي');
      }
      if (!item || typeof item !== 'object') bad();
      var amount = Number(item.amount);
      if (typeof item.amount !== 'number' || !isFinite(amount) ||
          amount <= 0 || amount > 1e12 ||
          Math.round(amount * 100) <= 0) bad();
      var type;
      if (typeof item.income === 'boolean') {
        type = item.income ? 'income' : 'expense';
      } else if (item.type === 'expense' || item.type === 'income') {
        type = item.type;
      } else bad();
      if (!validBackupDate(item.date)) bad();
      if (typeof item.category !== 'string' ||
          !item.category.trim() || item.category.length > 200) bad();
      if (item.note != null && typeof item.note !== 'string') bad();
      if (item.note && item.note.length > 5000) bad();
      var id = item.id != null ? String(item.id) : 'tx-restored-' + i;
      if (seen[id]) id = id + '-' + i;
      seen[id] = true;
      data.tx.push({
        id: id, type: type,
        amount: Math.round(amount * 100) / 100,
        category: item.category.trim().slice(0, 50),
        date: item.date,
        note: String(item.note || '').slice(0, 1000),
        createdAt: Number(item.createdAt) || Date.now()
      });
    });
    return data;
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
    var income = 0, expense = 0, min = null, max = null;
    data.tx.forEach(function (t) {
      if (t.type === 'income') income += t.amount;
      else expense += t.amount;
      if (!min || t.date < min) min = t.date;
      if (!max || t.date > max) max = t.date;
    });
    var lines = ['المصدر: ' + sourceLabel];
    if (data.exportedAt) lines.push('تاريخ النسخة: ' + prettyStamp(data.exportedAt));
    lines.push('عمليات في النسخة: ' + data.tx.length +
      ' (حالياً عندك ' + state.tx.length + ')');
    lines.push('دخلها ' + fmt(income) + ' ومصروفاتها ' + fmt(expense));
    if (min) lines.push('من ' + prettyDay(min) + ' إلى ' + prettyDay(max));
    lines.push(data.hasBudget
      ? 'الميزانية في النسخة: ' + fmt(data.budget)
      : 'النسخة من غير ميزانية: ميزانيتك الحالية هتفضل زي ما هي.');
    lines.push(data.hasSettings
      ? 'إعدادات المظهر والتنبيه في النسخة هتتطبق.'
      : 'النسخة من غير إعدادات: إعداداتك الحالية هتفضل زي ما هي.');
    if (data.ignoredSecrets) {
      lines.push('ملحوظة: الملف فيه بيانات اشتراك/أسرار، وهتتجاهل تماماً — الاشتراك ما بيتنقلش بالنسخة.');
    }
    lines.push('');
    lines.push('الاستعادة هتستبدل عملياتك الحالية بعمليات النسخة. قبل الاستبدال هنحفظ نسخة أمان محلية من حالتك الحالية تقدر ترجع لها من نفس القسم.');
    return lines.join('\n');
  }
  function applyBackup(data) {
    if (!storeLocalBackup(BACKUP_SAFETY_KEY)) {
      toastMsg('تعذر حفظ نسخة الأمان — الاستعادة اتوقفت وبياناتك زي ما هي');
      return;
    }
    state.tx = data.tx;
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
      achSave(achNext);
    }
    if (data.hasBudget) {
      state.budget = data.budget;
      $('budget').value = data.budget > 0 ? data.budget : '';
    }
    saveState();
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
    if (data.budgetAlerts != null) {
      try {
        localStorage.setItem('hamo-expenses-notif-p11',
          data.budgetAlerts ? '1' : '0');
      } catch (e) {}
      if (typeof notifStatus === 'function') {
        try { notifStatus(); } catch (e) {}
      }
    }
    /* نسخة تلقائية بعد تطبيق كل الإعدادات، مش قبلها. */
    writeAutoBackup(true);
    refreshBackupStatus();
    render();
    var notice = 'تمت الاستعادة ✅ عملياتك دلوقتي ' + data.tx.length +
      ' عملية، ونسخة الأمان محفوظة لو عايز ترجع';
    if (reload) {
      try { sessionStorage.setItem(BACKUP_NOTICE_KEY, notice); }
      catch (e) {}
      location.reload();
    } else {
      toastMsg(notice);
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
      toastMsg('لسه مفيش نسخة محفوظة هنا');
      return;
    }
    try {
      confirmRestore(parseBackup(JSON.stringify(wrapped.backup)), label);
    } catch (e) {
      toastMsg(e && e.isBackupError ? e.message
        : 'النسخة المحلية تالفة — بياناتك زي ما هي');
    }
  }

  $('exportJsonBtn').addEventListener('click', function () {
    downloadBlob(new Blob([JSON.stringify(buildBackup(), null, 2)],
      { type: 'application/json' }),
      'hamo-expenses-backup-' + todayStr() + '.json');
    toastMsg('نزلت النسخة الاحتياطية ✓ احفظها في مكان أمين');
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
    if (file.size > BACKUP_MAX_BYTES) {
      toastMsg('الملف أكبر من ١٠ ميجا — دي مش نسخة سليمة من البرنامج');
      return;
    }
    var toolsBox = $('importBtn').parentNode;
    if (window.hamoLoading) window.hamoLoading(toolsBox, true);
    var reader = new FileReader();
    reader.onerror = function () {
      if (window.hamoLoading) window.hamoLoading(toolsBox, false);
      toastMsg('تعذّرت قراءة الملف — بياناتك زي ما هي');
    };
    reader.onload = function () {
      if (window.hamoLoading) window.hamoLoading(toolsBox, false);
      try {
        confirmRestore(parseBackup(String(reader.result)),
          'ملف اخترته بنفسك');
      } catch (e) {
        toastMsg(e && e.isBackupError ? e.message
          : 'الملف ده مش نسخة احتياطية سليمة من حاسبة المصاريف — بياناتك زي ما هي');
      }
    };
    reader.readAsText(file);
  });
  $('localSnapshotBtn').addEventListener('click', function () {
    toastMsg(writeAutoBackup(true)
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
      setTimeout(function () { toastMsg(backupNotice); }, 600);
    }
  } catch (e) {}

    /* ---- البرومبت الحادي عشر: اختصارات PWA + إشعارات متصفح هادئة ----
     الويب ما يقدرش يركّب ودجت حقيقي؛ الاختصارات في الـmanifest
     بتفتح هنا بـ?open=… وإشعار الميزانية اختياري بإذن صريح بس. */
  var NOTIF_KEY = 'hamo-expenses-notif-p11';
  function notifOn() {
    try { return localStorage.getItem(NOTIF_KEY) === '1'; }
    catch (e) { return false; }
  }
  function notifStatus(msg) {
    var el = $('notifStatus');
    if (el) el.textContent = msg;
    var btn = $('notifBtn');
    if (btn) btn.textContent = notifOn()
      ? '🔕 إيقاف تنبيه الميزانية في المتصفح'
      : '🔔 تفعيل تنبيه الميزانية في المتصفح';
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
  /* مستوى التنبيه: 0 هادئ، 1 عند ٨٠٪، 2 عند التجاوز؛ من غير تكرار
     لنفس المستوى في نفس الشهر (tag ثابت يستبدل الإشعار السابق). */
  function maybeBudgetNotify(monthExpense) {
    try {
      if (!notifOn() || !('Notification' in window) ||
          Notification.permission !== 'granted') return;
      var budget = Number(state.budget) || 0;
      var level = budget > 0 && monthExpense >= budget ? 2
        : budget > 0 && monthExpense >= budget * 0.8 ? 1 : 0;
      var month = todayStr().slice(0, 7);
      var key = 'hamo-expenses-notif-state-p11';
      var last = localStorage.getItem(key) || '';
      if (level === 0) {
        if (last) localStorage.removeItem(key);
        return;
      }
      var parts = last.split(':');
      if (parts[0] === month && Number(parts[1]) >= level) return;
      localStorage.setItem(key, month + ':' + level);
      showCalmNotification('🎯 ميزانية الشهر — حاسبة المصاريف',
        level === 2
          ? 'عدّيت ميزانية الشهر بـ' + fmt(monthExpense - budget)
          : 'صرفت ' + fmt(monthExpense) + ' من ميزانيتك ' +
            fmt(budget) + ' — قربت من الحد',
        'hamo-expenses-budget');
    } catch (e) {}
  }
  (function initHomeTools() {
    var btn = $('notifBtn');
    if (btn) {
      btn.addEventListener('click', function () {
        if (notifOn()) {
          try { localStorage.setItem(NOTIF_KEY, '0'); } catch (e) {}
          notifStatus('اتقفل تنبيه الميزانية في المتصفح.');
          return;
        }
        if (!('Notification' in window)) {
          notifStatus('المتصفح ده ما بيدعمش إشعارات الويب — التنبيه مش هيشتغل هنا.');
          return;
        }
        Notification.requestPermission().then(function (perm) {
          if (perm === 'granted') {
            try { localStorage.setItem(NOTIF_KEY, '1'); } catch (e) {}
            notifStatus('اتفعّل: هيوصلك إشعار واحد هادئ عند ٨٠٪ من الميزانية وواحد عند تجاوزها، من غير تكرار.');
            render();
          } else {
            notifStatus('من غير إذن الإشعارات التنبيه مش هيظهر — تقدر تفعّله من إعدادات المتصفح للموقع ده.');
          }
        }).catch(function () {
          notifStatus('تعذّر طلب إذن الإشعارات في المتصفح ده.');
        });
      });
    }
    notifStatus(notifOn()
      ? 'تنبيه الميزانية مفعّل في المتصفح ده.'
      : 'تنبيه الميزانية مقفول — فعّله لو عايز إشعاراً هادئاً عند الاقتراب من حد الميزانية.');
    /* وجهة اختصار PWA: ?open=add|reports|search */
    try {
      var open = new URLSearchParams(location.search).get('open');
      if (open === 'add' || open === 'reports' || open === 'search') {
        setTimeout(function () {
          if (open === 'add') {
            setType('expense'); goTo('add');
            var a = $('amount'); if (a) a.focus({ preventScroll: true });
          } else if (open === 'reports') {
            goTo('report');
          } else {
            goTo('list');
            var s = $('search'); if (s) s.focus({ preventScroll: true });
          }
        }, 450);
      }
    } catch (e) {}
  })();

  setType('expense');
  $('date').value = todayStr();
  if (state.budget > 0) $('budget').value = state.budget;
  render();
})();


/* ---- Prompt 6: first-use tour (once, skippable, replayable) ---- */
(function () {
  'use strict';
  var KEY = 'hamo-expenses-tour-prompt6-done';
  var STEPS = [["💸", "أضف مصروفاً أو دخلاً", "من قسم «إضافة عملية» اختر «مصروف» أو «دخل»، واكتب المبلغ واختر التصنيف، والملحوظة والتاريخ اختياريان. اضغط «إضافة العملية» فتتحدث الإجماليات فوراً."], ["🎯", "حدّد ميزانية شهرك", "في قسم «أدوات» حط سقفاً شهرياً لمصروفاتك، وهنبين لك صرفت كام وفاضل كام بشريط الميزانية. صفر يعني من غير ميزانية."], ["🗂️", "التصنيفات توضح فلوسك راحت فين", "أكل ومواصلات وفواتير وتسوق وصحة وتعليم وترفيه وراتب ودخل إضافي وأخرى. أشرطة التصنيفات تبين أكبر بنود صرفك، وتقدر تبحث في العمليات."], ["🔒", "بياناتك على جهازك بس", "عملياتك محفوظة محلياً في متصفحك، من غير حساب ومن غير ما تطلع لأي سيرفر. وصدّر نسخة احتياطية JSON أو جدول CSV من قسم «أدوات» كل فترة."]];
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
