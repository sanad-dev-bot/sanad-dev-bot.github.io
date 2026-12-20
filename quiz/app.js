/* أسئلة وذكاء — نسخة الويب (Hamo Dev) */
(function () {
  'use strict';

  var LEVEL_NAMES = ['البداية', 'معلومات عامة', 'تحدي خفيف', 'أقوى شوية',
    'بطل المعلومات', 'حزمة الرياضة', 'حزمة الجغرافيا',
    'حزمة العلوم والذكاء', 'حزمة التحدي', 'النهائي الكبير'];
  var LEVEL_DESC = [
    'أسئلة عامة سهلة للبداية',
    'عام وجغرافيا وتاريخ وفن وأدب',
    'خليط أوسع ومعاه رياضة',
    'كل التصنيفات ما عدا الذكاء',
    'كل التصنيفات مخلوطة',
    'أسئلة رياضة بس',
    'أسئلة جغرافيا بس',
    'علوم وذكاء بس',
    'كل التصنيفات — تحدي حقيقي',
    'الجولة الأخيرة: كل حاجة'
  ];
  var CATEGORIES = ['عام', 'رياضة', 'جغرافيا', 'علوم', 'ذكاء', 'تاريخ', 'فن وأدب'];
  var LETTERS = ['أ', 'ب', 'ج', 'د'];
  var STORE_KEY = 'hamo-quiz-web-v1';
  var QUESTION_SECONDS = 20;

  function loadState() {
    var fallback = { unlocked: 1, best: 0, played: 0, totalCorrect: 0,
      totalAnswered: 0, recent: [], levelBest: {} };
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return fallback;
      var s = JSON.parse(raw);
      if (!s || typeof s !== 'object') return fallback;
      for (var k in fallback) if (s[k] === undefined) s[k] = fallback[k];
      if (!Array.isArray(s.recent)) s.recent = [];
      if (!s.levelBest || typeof s.levelBest !== 'object') s.levelBest = {};
      s.unlocked = Math.max(1, Math.min(10, s.unlocked | 0 || 1));
      return s;
    } catch (e) { return fallback; }
  }
  var state = loadState();
  function saveState() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) {}
  }

  var $ = function (id) { return document.getElementById(id); };
  var homeScreen = $('homeScreen'), gameScreen = $('gameScreen'),
      resultScreen = $('resultScreen');

  function show(screen) {
    homeScreen.hidden = screen !== 'home';
    gameScreen.hidden = screen !== 'game';
    resultScreen.hidden = screen !== 'result';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderStats() {
    $('statBest').textContent = state.best;
    $('statPlayed').textContent = state.played;
    $('statAccuracy').textContent = state.totalAnswered
      ? Math.round(state.totalCorrect * 100 / state.totalAnswered) + '٪' : '—';
    $('statUnlocked').textContent = state.unlocked;
  }

  function renderLevels() {
    var grid = $('levelGrid');
    grid.innerHTML = '';
    LEVEL_NAMES.forEach(function (name, i) {
      var level = i + 1;
      var locked = level > state.unlocked;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'level-btn';
      btn.disabled = locked;
      btn.setAttribute('aria-label', locked
        ? 'المرحلة ' + level + ' ' + name + ' — مقفولة، اخلص المرحلة اللي قبلها بـ6 إجابات صح على الأقل'
        : 'العب المرحلة ' + level + ' ' + name);
      var best = state.levelBest[level];
      btn.innerHTML =
        '<span class="num">المرحلة ' + level + (locked ? ' 🔒' : '') + '</span>' +
        '<h3></h3><p></p>' +
        (locked
          ? '<p class="best">اخلص المرحلة اللي قبلها بـ6 إجابات صح على الأقل</p>'
          : (best ? '<p class="best">أحسن نتيجة هنا: ' + best + ' نقطة</p>' : ''));
      btn.querySelector('h3').textContent = name;
      btn.querySelectorAll('p')[0].textContent = LEVEL_DESC[i] + ' · 10 أسئلة';
      btn.addEventListener('click', function () { startRun({ level: level }); });
      grid.appendChild(btn);
    });
    var catRow = $('catRow');
    catRow.innerHTML = '';
    CATEGORIES.forEach(function (cat) {
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'cat-chip';
      chip.textContent = cat;
      chip.addEventListener('click', function () { startRun({ category: cat }); });
      catRow.appendChild(chip);
    });
  }

  /* مجمّع أسئلة كل مرحلة — نفس منطق نسخة الأندرويد */
  function poolFor(run) {
    var pool = [];
    for (var i = 0; i < QUESTIONS.length; i++) {
      var cat = QUESTIONS[i][0];
      var inside;
      if (run.category) inside = cat === run.category;
      else switch (run.level) {
        case 1: inside = cat === 'عام'; break;
        case 2: inside = ['عام', 'جغرافيا', 'تاريخ', 'فن وأدب'].indexOf(cat) !== -1; break;
        case 3: inside = ['عام', 'رياضة', 'جغرافيا', 'تاريخ', 'فن وأدب'].indexOf(cat) !== -1; break;
        case 4: inside = cat !== 'ذكاء'; break;
        case 6: inside = cat === 'رياضة'; break;
        case 7: inside = cat === 'جغرافيا'; break;
        case 8: inside = cat === 'علوم' || cat === 'ذكاء'; break;
        default: inside = true; break; /* 5 و9 و10: كل التصنيفات */
      }
      if (inside) pool.push(i);
    }
    return pool;
  }

  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  /* اختيار متوازن بين التصنيفات مع تفضيل الأسئلة اللي ما ظهرتش قريب */
  function pickQuestions(run) {
    var pool = poolFor(run);
    var recent = {};
    state.recent.forEach(function (v) { recent[v] = true; });
    var byCat = {};
    pool.forEach(function (qi) {
      var cat = QUESTIONS[qi][0];
      (byCat[cat] = byCat[cat] || []).push(qi);
    });
    var groups = Object.keys(byCat).map(function (cat) {
      var g = shuffle(byCat[cat].slice());
      g.sort(function (a, b) { return (recent[a] ? 1 : 0) - (recent[b] ? 1 : 0); });
      return g;
    });
    shuffle(groups);
    var want = Math.min(10, pool.length);
    var picked = [], round = 0;
    while (picked.length < want) {
      var added = false;
      for (var gi = 0; gi < groups.length && picked.length < want; gi++) {
        if (round < groups[gi].length) { picked.push(groups[gi][round]); added = true; }
      }
      if (!added) break;
      round++;
    }
    shuffle(picked);
    var merged = picked.slice();
    state.recent.forEach(function (v) {
      if (merged.indexOf(v) === -1 && merged.length < 30) merged.push(v);
    });
    state.recent = merged.slice(0, 30);
    saveState();
    return picked;
  }

  var run = null; /* {level|category, questions[], index, score, correct, streak, bestStreak, results[], lifelines{}} */
  var timerId = null, deadline = 0, remainingMs = 0, answering = false, nextTimer = null;

  function startRun(config) {
    run = {
      level: config.level || 0,
      category: config.category || '',
      questions: pickQuestions(config),
      index: 0, score: 0, correct: 0, streak: 0, bestStreak: 0,
      results: [],
      lifelines: { fifty: false, time: false, skip: false }
    };
    if (!run.questions.length) {
      if (window.hamoToast) window.hamoToast('مفيش أسئلة متاحة دلوقتي');
      return;
    }
    show('game');
    showQuestion();
  }

  function stopTimer() {
    if (timerId) { clearInterval(timerId); timerId = null; }
  }

  function startTimer(ms) {
    stopTimer();
    remainingMs = ms;
    deadline = Date.now() + ms;
    updateTimerUI();
    timerId = setInterval(function () {
      remainingMs = deadline - Date.now();
      if (remainingMs <= 0) {
        remainingMs = 0;
        updateTimerUI();
        stopTimer();
        answer(null); /* الوقت خلص */
        return;
      }
      updateTimerUI();
    }, 100);
  }

  function updateTimerUI() {
    var total = QUESTION_SECONDS * 1000 + (run && run.extraMs ? run.extraMs : 0);
    var pct = Math.max(0, Math.min(100, remainingMs * 100 / total));
    $('timerFill').style.width = pct + '%';
    $('timerText').textContent = Math.ceil(remainingMs / 1000);
    $('timerBar').classList.toggle('low', remainingMs <= 5000);
  }

  /* إيقاف المؤقت لما الصفحة تتخفى (تبديل برامج) واستئنافه عند الرجوع */
  document.addEventListener('visibilitychange', function () {
    if (!run || answering || gameScreen.hidden) return;
    if (document.hidden) {
      remainingMs = Math.max(0, deadline - Date.now());
      stopTimer();
    } else if (remainingMs > 0) {
      startTimer(remainingMs);
    }
  });

  function renderDots() {
    var dots = $('progressDots');
    dots.innerHTML = '';
    run.questions.forEach(function (_, i) {
      var s = document.createElement('span');
      if (i < run.results.length) s.className = run.results[i] ? 'ok' : 'no';
      else if (i === run.index) s.className = 'now';
      dots.appendChild(s);
    });
  }

  function showQuestion() {
    answering = false;
    run.extraMs = 0;
    var q = QUESTIONS[run.questions[run.index]];
    $('qPos').textContent = (run.index + 1) + '/' + run.questions.length;
    $('qScore').textContent = run.score;
    $('qStreak').textContent = run.streak;
    $('streakPill').hidden = run.streak < 2;
    $('qCat').textContent = 'تصنيف: ' + q[0] +
      (run.level ? ' · المرحلة ' + run.level + ' — ' + LEVEL_NAMES[run.level - 1]
                 : ' · جولة تصنيف');
    $('qText').textContent = q[1];
    $('feedback').textContent = '';
    $('feedback').className = 'feedback';
    renderDots();

    var options = shuffle([q[2], q[3], q[4], q[5]]);
    var box = $('answersBox');
    box.innerHTML = '';
    options.forEach(function (opt, i) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'answer';
      btn.dataset.value = opt;
      var letter = document.createElement('span');
      letter.className = 'letter';
      letter.textContent = LETTERS[i];
      var text = document.createElement('span');
      text.textContent = opt;
      btn.appendChild(letter);
      btn.appendChild(text);
      btn.addEventListener('click', function () { answer(opt); });
      box.appendChild(btn);
    });

    $('lifeFifty').disabled = run.lifelines.fifty;
    $('lifeTime').disabled = run.lifelines.time;
    $('lifeSkip').disabled = run.lifelines.skip;
    startTimer(QUESTION_SECONDS * 1000);
    var first = box.querySelector('.answer');
    if (first && window.matchMedia('(pointer:fine)').matches) first.focus();
  }

  function answer(chosen) {
    if (!run || answering) return;
    answering = true;
    stopTimer();
    var q = QUESTIONS[run.questions[run.index]];
    var correctText = q[2];
    var isCorrect = chosen !== null && chosen === correctText;
    var skipped = chosen === 'skip';

    var buttons = $('answersBox').querySelectorAll('.answer');
    buttons.forEach(function (btn) {
      btn.disabled = true;
      if (btn.dataset.value === correctText) btn.classList.add('correct');
      else if (chosen !== null && btn.dataset.value === chosen) btn.classList.add('wrong');
      else btn.classList.add('dim');
    });

    var feedback = $('feedback');
    if (isCorrect) {
      var timeBonus = Math.round(remainingMs / 1000) * 5;
      var gained = 100 + timeBonus + run.streak * 10;
      run.score += gained;
      run.correct++;
      run.streak++;
      run.bestStreak = Math.max(run.bestStreak, run.streak);
      feedback.textContent = 'صح ✓ +' + gained + ' نقطة';
      feedback.className = 'feedback ok';
    } else {
      run.streak = 0;
      feedback.textContent = skipped
        ? 'تخطيت السؤال — الإجابة الصح: ' + correctText
        : (chosen === null
            ? 'الوقت خلص ⏱️ الإجابة الصح: ' + correctText
            : 'غلط ✗ الإجابة الصح: ' + correctText);
      feedback.className = 'feedback no';
    }
    run.results.push(isCorrect);
    $('qScore').textContent = run.score;
    $('qStreak').textContent = run.streak;
    $('streakPill').hidden = run.streak < 2;
    renderDots();

    nextTimer = setTimeout(function () {
      run.index++;
      if (run.index >= run.questions.length) finishRun();
      else showQuestion();
    }, 1400);
  }

  function finishRun() {
    stopTimer();
    var total = run.questions.length;
    state.played++;
    state.totalCorrect += run.correct;
    state.totalAnswered += total;
    if (run.score > state.best) state.best = run.score;
    var unlockedNow = false;
    if (run.level) {
      if (!state.levelBest[run.level] || run.score > state.levelBest[run.level]) {
        state.levelBest[run.level] = run.score;
      }
      if (run.correct >= 6 && run.level === state.unlocked && state.unlocked < 10) {
        state.unlocked++;
        unlockedNow = true;
      }
    }
    saveState();
    renderStats();
    renderLevels();

    $('resultTitle').textContent = run.level
      ? 'نتيجة المرحلة ' + run.level + ' — ' + LEVEL_NAMES[run.level - 1]
      : 'نتيجة جولة ' + run.category;
    $('resultScore').textContent = run.score + ' نقطة';
    $('resCorrect').textContent = run.correct + '/' + total;
    $('resAccuracy').textContent = Math.round(run.correct * 100 / total) + '٪';
    $('resStreak').textContent = run.bestStreak;
    var msg;
    if (run.correct === total) msg = 'علامة كاملة! انت بطل معلومات بجد 🏆';
    else if (run.correct >= 8) msg = 'ممتاز! معلوماتك قوية جداً 🌟';
    else if (run.correct >= 6) msg = 'أحسنت! عديت المرحلة 👏';
    else if (run.correct >= 4) msg = 'قريب! محتاج 6 إجابات صح عشان تعدي — جرّب تاني 💪';
    else msg = 'البداية صعبة على الكل — جرّب تاني وهتتحسن بسرعة ❄️';
    if (unlockedNow) msg += ' وفتحت المرحلة ' + state.unlocked + ' 🔓';
    $('resultMsg').textContent = msg;
    show('result');
  }

  $('lifeFifty').addEventListener('click', function () {
    if (!run || answering || run.lifelines.fifty) return;
    run.lifelines.fifty = true;
    this.disabled = true;
    var correctText = QUESTIONS[run.questions[run.index]][2];
    var wrong = Array.prototype.slice.call(
      $('answersBox').querySelectorAll('.answer'))
      .filter(function (b) { return b.dataset.value !== correctText && !b.disabled; });
    shuffle(wrong).slice(0, 2).forEach(function (b) {
      b.disabled = true;
      b.classList.add('dim');
    });
  });

  $('lifeTime').addEventListener('click', function () {
    if (!run || answering || run.lifelines.time) return;
    run.lifelines.time = true;
    this.disabled = true;
    run.extraMs = (run.extraMs || 0) + 10000;
    remainingMs = Math.max(0, deadline - Date.now()) + 10000;
    startTimer(remainingMs);
    if (window.hamoToast) window.hamoToast('زودناك 10 ثوانٍ ⏱️');
  });

  $('lifeSkip').addEventListener('click', function () {
    if (!run || answering || run.lifelines.skip) return;
    run.lifelines.skip = true;
    this.disabled = true;
    answer('skip');
  });

  $('quitBtn').addEventListener('click', function () {
    stopTimer();
    clearTimeout(nextTimer);
    run = null;
    renderStats();
    renderLevels();
    show('home');
  });

  $('againBtn').addEventListener('click', function () {
    if (!run) { show('home'); return; }
    startRun(run.level ? { level: run.level } : { category: run.category });
  });
  $('homeBtn').addEventListener('click', function () { show('home'); });

  $('shareBtn').addEventListener('click', function () {
    if (!run) return;
    var text = 'جبت ' + run.score + ' نقطة (' + run.correct + ' من ' +
      run.questions.length + ' صح) في «أسئلة وذكاء» من Hamo Dev ❄️ جرّب بنفسك: ' +
      'https://sanad-dev-bot.github.io/quiz/';
    if (navigator.share) {
      navigator.share({ title: 'أسئلة وذكاء — Hamo Dev', text: text }).catch(function () {});
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        if (window.hamoToast) window.hamoToast('اتنسخت نتيجتك — الصقها في أي مكان ✓');
      }).catch(function () {});
    }
  });

  /* اختصارات لوحة المفاتيح: 1-4 للإجابة */
  document.addEventListener('keydown', function (e) {
    if (gameScreen.hidden || answering) return;
    var n = parseInt(e.key, 10);
    if (n >= 1 && n <= 4) {
      var btn = $('answersBox').querySelectorAll('.answer')[n - 1];
      if (btn && !btn.disabled) btn.click();
    }
  });

  renderStats();
  renderLevels();
})();
