/*******************************************************
 * آکادمی یادگیری بیمه‌بازار | منطق یادگیری
 * آزمون‌ها، کتابخانه، پیشرفت، مسیر یادگیری و ثبت بازدید
 *******************************************************/

/* ---------------- کتابخانه ---------------- */

function bootstrapForUser_(user) {
  const cfg = getConfig_();
  const root = getRootFolderMeta_();
  const teams = findTeamFolders_(user);
  const boot = {
    user: publicUser_(user),
    rootName: root.name,
    teams: teams,
    pageSize: cfg.PAGE_SIZE,
    isAdmin: user.role === 'admin',
    canReport: user.role === 'admin' || user.role === 'team_manager',
    demo: !!user.demo
  };
  // بسته مدیریت فقط برای مدیر در bootstrap می‌آید تا کارشناس‌ها حجم آن را نگیرند.
  if (user.role === 'admin') boot.adminHtml = include('Admin');
  return boot;
}

/* یک تماس واحد برای شروع: bootstrap + داده خانه + وضعیت تغییر پسورد. */
function getBootstrap(token) {
  const user = getUserContext_(token);
  const boot = bootstrapForUser_(user);
  boot.mustChangePassword = !!user.mustChangePassword;
  boot.home = homeForUser_(user);
  return boot;
}

/* بارگذاری تنبل بسته مدیریت/گزارش‌ها؛ کارشناس اجازه ندارد. */
function getAdminBundle(token) {
  const user = getUserContext_(token);
  if (user.role !== 'admin' && user.role !== 'team_manager') {
    throw new Error('شما دسترسی لازم برای این عملیات را ندارید.');
  }
  return { html: include('Admin') };
}

function getLibraryPage(token, folderId, pageToken, searchText, typeFilter, teamKey) {
  const user = getUserContext_(token);
  const cfg = getConfig_();
  const safeTeamKey = String(teamKey || '').trim();
  if (teamKeys_().indexOf(safeTeamKey) === -1) throw new Error('تیم معتبر نیست.');

  const teams = findTeamFolders_(user);
  const team = teams.find(function (t) { return t.key === safeTeamKey; });
  if (!team) throw new Error('به این تیم دسترسی ندارید.');

  let targetId = team.id;
  if (folderId) {
    targetId = requireId_(folderId, 'شناسه پوشه');
    if (!isWithinTeam_(targetId, team.id)) throw new Error('دسترسی به این پوشه مجاز نیست.');
  }

  const safeType = ['all', 'folder', 'file'].indexOf(typeFilter) !== -1 ? typeFilter : 'all';
  const safeSearch = cleanText_(searchText, 100);
  const safeToken = (typeof pageToken === 'string' && pageToken.length <= 4000 && !/['"\\]/.test(pageToken)) ? pageToken : '';

  // فهرست فرزندان یک بار خوانده و کش می‌شود؛ صفحه‌بندی، فیلتر و جست‌وجو روی همان فهرست کش‌شده انجام می‌شود.
  const all = driveAppListAll_(targetId, safeType, safeSearch);
  let offset = 0;
  if (safeToken.indexOf('o:') === 0) offset = Math.max(0, parseInt(safeToken.slice(2), 10) || 0);
  const rawItems = all.slice(offset, offset + cfg.PAGE_SIZE);
  const nextPageToken = (offset + cfg.PAGE_SIZE < all.length) ? ('o:' + (offset + cfg.PAGE_SIZE)) : '';

  const quizMap = loadQuizMeta_();
  const items = rawItems.map(function (it) {
    const meta = quizMap[it.id];
    it.quiz = meta ? { available: true, passScore: meta.passScore } : { available: false };
    return it;
  });

  let folderName = '';
  try { folderName = driveGetMeta_(targetId).name; } catch (e) { folderName = ''; }

  return {
    items: items,
    nextPageToken: nextPageToken,
    hasMore: !!nextPageToken,
    folderId: targetId,
    folderName: folderName
  };
}

function markViewed(token, itemId) {
  const user = getUserContext_(token);
  const id = requireId_(itemId, 'شناسه محتوا');
  const teams = findTeamFolders_(user);
  assertItemInTeam_(id, teams);
  const cfg = getConfig_();

  withLock_(function () {
    const sheet = ensureSheet_(cfg.VIEWS_SHEET, VIEW_HEADERS);
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0] || '').trim().toLowerCase() === user.email && String(rows[i][1] || '').trim() === id) return;
    }
    sheet.appendRow([user.email, id, new Date()]);
  });
  bumpAttemptVersion_();
  return { ok: true };
}

/* ---------------- آزمون‌ها ---------------- */

function parseQuestions_(raw) {
  let parsed;
  try { parsed = JSON.parse(raw); }
  catch (e) { throw new Error('ساختار سوالات آزمون معتبر نیست.'); }
  return normalizeQuestions_(parsed);
}

function normalizeQuestions_(list) {
  if (!Array.isArray(list) || !list.length) throw new Error('آزمون باید حداقل یک سوال داشته باشد.');
  if (list.length > 10) throw new Error('تعداد سوالات هر آزمون حداکثر ۱۰ سوال است.');
  return list.map(function (q, idx) {
    const num = idx + 1;
    if (!q || typeof q !== 'object') throw new Error('سوال ' + num + ' معتبر نیست.');
    const text = cleanText_(q.q, 1000);
    if (!text) throw new Error('متن سوال ' + num + ' خالی است.');
    if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 8) {
      throw new Error('سوال ' + num + ' باید بین ۲ تا ۸ گزینه داشته باشد.');
    }
    const options = q.options.map(function (o) { return cleanText_(o, 500); });
    if (options.some(function (o) { return !o; })) throw new Error('گزینه خالی در سوال ' + num + ' وجود دارد.');
    const answer = Number(q.answer);
    if (!isFinite(answer) || Math.floor(answer) !== answer || answer < 0 || answer >= options.length) {
      throw new Error('پاسخ درست سوال ' + num + ' معتبر نیست.');
    }
    const out = { q: text, options: options, answer: answer };
    const source = cleanText_(q.source, 300);
    if (source) out.source = source;
    if (q.questionId) out.questionId = String(q.questionId).trim().slice(0, 80);
    if (q.itemId) out.itemId = String(q.itemId).trim().slice(0, 80);
    return out;
  });
}

function loadQuizMeta_() {
  const cached = cacheGet_('quizmeta_v1');
  if (cached) return cached;

  const cfg = getConfig_();
  const map = {};
  const inactive = {};
  const sheet = ensureSheet_(cfg.QUIZ_SHEET, QUIZ_HEADERS);
  if (sheet && sheet.getLastRow() > 1) {
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      const id = String(rows[i][0] || '').trim();
      if (!id) continue;
      if (!toBoolCell_(rows[i][4], true)) { inactive[id] = true; continue; }
      map[id] = { passScore: clampPass_(rows[i][3]), itemName: cleanText_(rows[i][1], 200) };
    }
  }
  // سوال‌های تأییدشده هوش مصنوعی هم آزمون می‌سازند، حتی اگر در برگ Quizzes ردیفی نداشته باشند.
  const approved = approvedAiQuestionsByItem_();
  Object.keys(approved).forEach(function (itemId) {
    if (map[itemId] || inactive[itemId]) return;
    map[itemId] = { passScore: 70, itemName: approved[itemId].itemName || 'آزمون', aiOnly: true };
  });
  cachePut_('quizmeta_v1', map, cfg.CACHE_SECONDS);
  return map;
}

function findBaseQuizRow_(itemId) {
  const cfg = getConfig_();
  const sheet = ensureSheet_(cfg.QUIZ_SHEET, QUIZ_HEADERS);
  if (!sheet || sheet.getLastRow() < 2) return null;
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() !== itemId) continue;
    return {
      rowIndex: i + 1,
      itemId: itemId,
      itemName: cleanText_(rows[i][1], 200),
      rawQuestions: rows[i][2],
      passScore: clampPass_(rows[i][3]),
      active: toBoolCell_(rows[i][4], true)
    };
  }
  return null;
}

function baseQuestionsFromRow_(raw) {
  const rawStr = String(raw === null || raw === undefined ? '' : raw).trim();
  if (!rawStr || rawStr === '[]') return [];
  return parseQuestions_(raw);
}

function combineQuizQuestions_(baseQuestions, aiQuestions) {
  const out = baseQuestions.slice();
  (aiQuestions || []).forEach(function (q) {
    out.push({
      q: q.q, options: q.options.slice(), answer: q.answer,
      explanation: q.explanation || '', source: q.source || '', questionId: q.questionId || '', ai: true
    });
  });
  return out.slice(0, 10);
}

function findQuiz_(itemId, includeInactive) {
  const cacheKey = 'quiz_v' + dataVersion_() + '_' + itemId + (includeInactive ? '_all' : '');
  const cached = cacheGet_(cacheKey);
  if (cached && cached.found !== undefined) return cached.quiz;
  const row = findBaseQuizRow_(itemId);
  const approved = approvedAiQuestionsByItem_();
  const aiList = approved[itemId] ? approved[itemId].questions : [];
  let out = null;
  if (row) {
    if (!row.active && !includeInactive) out = null;
    else {
      const base = baseQuestionsFromRow_(row.rawQuestions);
      const combined = combineQuizQuestions_(base, aiList).slice(0, 10);
      out = combined.length ? {
        rowIndex: row.rowIndex,
        itemId: itemId,
        itemName: row.itemName || (approved[itemId] && approved[itemId].itemName) || '',
        questions: combined,
        aiCount: aiList.length,
        passScore: row.passScore,
        active: row.active
      } : null;
    }
  } else if (aiList.length) {
    out = {
      rowIndex: 0,
      itemId: itemId,
      itemName: (approved[itemId] && approved[itemId].itemName) || '',
      questions: combineQuizQuestions_([], aiList),
      aiCount: aiList.length,
      passScore: 70,
      active: true
    };
  }
  cachePut_(cacheKey, { found: true, quiz: out }, CONFIG.CACHE_SECONDS);
  return out;
}

function listQuizzesRaw_() {
  const sheet = ensureSheet_(getConfig_().QUIZ_SHEET, QUIZ_HEADERS);
  const approved = approvedAiQuestionsByItem_();
  const out = [];
  if (sheet && sheet.getLastRow() > 1) {
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      const id = String(rows[i][0] || '').trim();
      if (!id) continue;
      let count = 0;
      let error = '';
      try { count = baseQuestionsFromRow_(rows[i][2]).length; } catch (e) { error = e.message; }
      out.push({
        itemId: id,
        itemName: cleanText_(rows[i][1], 200),
        passScore: clampPass_(rows[i][3]),
        active: toBoolCell_(rows[i][4], true),
        questionCount: count,
        aiCount: approved[id] ? approved[id].questions.length : 0,
        error: error
      });
    }
  }
  return out;
}

/* ---------------- تنظیمات آزمون، زمان‌دار شدن و تصادفی‌سازی ---------------- */

const EXAM_SETTINGS_PROP = 'EXAM_SETTINGS';
const EXAM_SESSION_PREFIX = 'examsess_';
const EXAM_SESSION_GRACE_MS = 60000;

function defaultExamSettings_() {
  return { timeLimitMinutes: 10, shuffleQuestions: true, shuffleOptions: true, allowBack: true };
}

function getExamSettings_() {
  const def = defaultExamSettings_();
  let parsed = {};
  try {
    const raw = PropertiesService.getScriptProperties().getProperty(EXAM_SETTINGS_PROP);
    if (raw) parsed = JSON.parse(raw) || {};
  } catch (e) { parsed = {}; }
  const t = Number(parsed.timeLimitMinutes);
  return {
    timeLimitMinutes: isFinite(t) && t >= 0 ? Math.min(180, Math.round(t)) : def.timeLimitMinutes,
    shuffleQuestions: parsed.shuffleQuestions === undefined ? def.shuffleQuestions : !!parsed.shuffleQuestions,
    shuffleOptions: parsed.shuffleOptions === undefined ? def.shuffleOptions : !!parsed.shuffleOptions,
    allowBack: parsed.allowBack === undefined ? def.allowBack : !!parsed.allowBack
  };
}

function pubExamSettings_(s) {
  return {
    timeLimitMinutes: s.timeLimitMinutes,
    untimed: !s.timeLimitMinutes,
    shuffleQuestions: !!s.shuffleQuestions,
    shuffleOptions: !!s.shuffleOptions,
    allowBack: !!s.allowBack
  };
}

function getExamSettings(token) {
  getUserContext_(token);
  return { settings: pubExamSettings_(getExamSettings_()) };
}

function saveExamSettings(token, payload) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  if (!payload || typeof payload !== 'object') throw new Error('تنظیمات آزمون معتبر نیست.');
  const cur = getExamSettings_();
  const rawMinutes = payload.timeLimitMinutes;
  const minutes = (rawMinutes === undefined || rawMinutes === null || rawMinutes === '') ? cur.timeLimitMinutes : Number(rawMinutes);
  if (!isFinite(minutes) || Math.floor(minutes) !== minutes || minutes < 0 || minutes > 180) {
    throw new Error('زمان آزمون باید عددی بین ۰ تا ۱۸۰ دقیقه باشد (۰ یعنی بدون زمان).');
  }
  function boolOf(v, fallback) {
    if (v === undefined || v === null) return fallback;
    return v === true || v === 1 || v === '1' || v === 'true' || v === 'on';
  }
  const next = {
    timeLimitMinutes: minutes,
    shuffleQuestions: boolOf(payload.shuffleQuestions, cur.shuffleQuestions),
    shuffleOptions: boolOf(payload.shuffleOptions, cur.shuffleOptions),
    allowBack: boolOf(payload.allowBack, cur.allowBack)
  };
  PropertiesService.getScriptProperties().setProperty(EXAM_SETTINGS_PROP, JSON.stringify(next));
  try { bumpDataVersion_(); } catch (e) { /* بی‌اثر */ }
  return {
    ok: true,
    settings: pubExamSettings_(next),
    message: 'تنظیمات آزمون ذخیره شد: ' + (minutes ? ('زمان ' + minutes + ' دقیقه، ') : 'بدون زمان، ') +
      (next.shuffleQuestions ? 'ترتیب سوال‌ها تصادفی، ' : 'ترتیب سوال‌ها ثابت، ') +
      (next.shuffleOptions ? 'ترتیب گزینه‌ها تصادفی' : 'ترتیب گزینه‌ها ثابت') +
      (next.allowBack ? '، بازگشت به سوال قبلی مجاز.' : '، بازگشت به سوال قبلی غیرفعال.')
  };
}

/* فیشر-ییتس: جابه‌جایی تصادفی بدون تغییر آرایه ورودی. */
function shuffleArray_(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

/* ترتیب نمایش سوال‌ها و گزینه‌ها برای هر کارشناس؛ نگاشت به ایندکس اصلی سوال/گزینه. */
function buildExamOrder_(questions, settings) {
  let order = questions.map(function (q, i) { return i; });
  if (settings.shuffleQuestions) order = shuffleArray_(order);
  return order.map(function (qi) {
    let opts = [];
    for (let j = 0; j < questions[qi].options.length; j++) opts.push(j);
    if (settings.shuffleOptions) opts = shuffleArray_(opts);
    return { qi: qi, opts: opts };
  });
}

function identityExamOrder_(questions) {
  return questions.map(function (q, i) {
    const opts = [];
    for (let j = 0; j < q.options.length; j++) opts.push(j);
    return { qi: i, opts: opts };
  });
}

function displayExamQuestions_(questions, order) {
  return order.map(function (o, displayIndex) {
    const q = questions[o.qi];
    return {
      displayIndex: displayIndex,
      origIndex: o.qi,
      q: q.q,
      options: o.opts.map(function (k) { return q.options[k]; }),
      correctDisplay: o.opts.indexOf(Number(q.answer)),
      correctOrig: Number(q.answer),
      source: q.source || ''
    };
  });
}

function createExamSession_(user, kind, id, questions, settings) {
  const now = Date.now();
  const sessionId = 'ex-' + String(Utilities.getUuid()).replace(/-/g, '');
  const limit = Number(settings.timeLimitMinutes) || 0;
  const sess = {
    sessionId: sessionId, user: userKey_(user.email), kind: kind, id: String(id),
    startedAt: now, deadline: limit ? now + limit * 60000 : 0, timeLimitMinutes: limit,
    order: buildExamOrder_(questions, settings)
  };
  const ttl = Math.min(21600, Math.max(600, (limit || 10) * 60 + 600));
  cachePut_(EXAM_SESSION_PREFIX + sessionId, sess, ttl);
  return sess;
}

function loadExamSession_(sessionId, user, kind, id) {
  const sid = String(sessionId || '').trim();
  if (!/^ex-[a-z0-9]{8,80}$/i.test(sid)) throw new Error('نشست آزمون معتبر نیست. آزمون را دوباره باز کنید.');
  const sess = cacheGet_(EXAM_SESSION_PREFIX + sid);
  if (!sess || sess.sessionId !== sid) throw new Error('نشست آزمون منقضی شده است. آزمون را دوباره باز کنید.');
  if (sess.user !== userKey_(user.email) || sess.kind !== kind || sess.id !== String(id)) {
    throw new Error('نشست آزمون با این آزمون هم‌خوان نیست. آزمون را دوباره باز کنید.');
  }
  if (sess.deadline && Date.now() > Number(sess.deadline) + EXAM_SESSION_GRACE_MS) {
    throw new Error('زمان آزمون تمام شده است و پاسخ‌ها بعد از پایان وقت ثبت نمی‌شوند.');
  }
  return sess;
}

function examRuleFields_(settings, sess) {
  return {
    sessionId: sess.sessionId,
    timeLimitMinutes: settings.timeLimitMinutes,
    untimed: !settings.timeLimitMinutes,
    allowBack: settings.allowBack,
    shuffleQuestions: settings.shuffleQuestions,
    shuffleOptions: settings.shuffleOptions,
    startedAt: new Date(sess.startedAt).toISOString(),
    deadline: sess.deadline ? new Date(sess.deadline).toISOString() : ''
  };
}

function getQuiz(token, itemId) {
  const user = getUserContext_(token);
  const id = requireId_(itemId, 'شناسه محتوا');
  const teams = findTeamFolders_(user);
  assertItemInTeam_(id, teams);

  const quiz = findQuiz_(id, false);
  if (!quiz) throw new Error('برای این محتوا آزمونی تعریف نشده است.');
  assertNoPendingGap_(user, id);
  const settings = getExamSettings_();
  const sess = createExamSession_(user, 'lesson', id, quiz.questions, settings);
  const display = displayExamQuestions_(quiz.questions, sess.order);
  const out = {
    itemId: quiz.itemId,
    itemName: quiz.itemName,
    passScore: quiz.passScore,
    kind: 'lesson',
    questions: display.map(function (q) { return { q: q.q, options: q.options }; })
  };
  const rules = examRuleFields_(settings, sess);
  Object.keys(rules).forEach(function (k) { out[k] = rules[k]; });
  return out;
}

/* در صورت نبود sessionId (سازگاری با نسخه قبل) ترتیب اصلی ملاک است. */
function gradeExamSubmission_(questions, order, answers) {
  const display = displayExamQuestions_(questions, order);
  let correct = 0;
  const originalClean = questions.map(function () { return -1; });
  const chosenDisplay = display.map(function (d, i) {
    const a = Number(answers[i]);
    const ok = isFinite(a) && Math.floor(a) === a && a >= 0 && a < d.options.length;
    if (!ok) return -1;
    originalClean[d.origIndex] = order[i].opts[a];
    if (a === d.correctDisplay) correct++;
    return a;
  });
  return { display: display, correct: correct, chosenDisplay: chosenDisplay, originalClean: originalClean };
}

function submitQuiz(token, itemId, answers, sessionId) {
  const user = getUserContext_(token);
  const id = requireId_(itemId, 'شناسه محتوا');
  if (!Array.isArray(answers) || answers.length > 200) throw new Error('پاسخ‌ها معتبر نیستند.');

  const teams = findTeamFolders_(user);
  const team = assertItemInTeam_(id, teams);

  const quiz = findQuiz_(id, false);
  if (!quiz) throw new Error('آزمون پیدا نشد.');
  assertNoPendingGap_(user, id);
  if (answers.length !== quiz.questions.length) throw new Error('تعداد پاسخ‌ها با تعداد سوالات برابر نیست.');
  if (quiz.questions.length > 10) throw new Error('تعداد سوالات هر آزمون حداکثر ۱۰ سوال است.');

  let order;
  const sid = String(sessionId || '').trim();
  if (sid) {
    const sess = loadExamSession_(sid, user, 'lesson', id);
    order = sess.order;
  } else {
    order = identityExamOrder_(quiz.questions);
  }
  const graded = gradeExamSubmission_(quiz.questions, order, answers);
  const correct = graded.correct;
  const cleanAnswers = graded.originalClean;

  const score = Math.round((correct / quiz.questions.length) * 100);
  const passed = score >= quiz.passScore;
  const cfg = getConfig_();

  // برای هر پاسخ غلط یک مورد «بخش دیده‌نشده» ساخته می‌شود؛ آزمون همین درس تا دیدن بخش‌ها بسته می‌ماند.
  bumpAttemptVersion_();
  const created = createGapsForWrongAnswers_(user, team ? team.key : '', quiz, cleanAnswers);
  if (created.length) bumpAttemptVersion_();

  const ts = new Date();
  withLock_(function () {
    ensureSheet_(cfg.ATTEMPTS_SHEET, ATTEMPTS_HEADERS)
      .appendRow([ts, user.email, quiz.itemId, quiz.itemName, score, passed, JSON.stringify(cleanAnswers)]);
    try {
      ensureSheet_(cfg.EXAM_HISTORY_SHEET, EXAM_HISTORY_HEADERS)
        .appendRow([attemptId_(ts, user.email, quiz.itemId, 'lesson'), ts, user.email, user.userId, user.name, (user.teams || []).join(','), 'lesson', quiz.itemId, quiz.itemName, periodOfIso_(ts.toISOString()), score, passed, quiz.passScore, quiz.questions.length, correct]);
    } catch (e) { logServerError_('submitQuiz history', e); }
  });
  if (sid) cacheRemove_([EXAM_SESSION_PREFIX + sid]);

  const gapByQuestion = {};
  const gapList = [];
  if (created.length) {
    const ctx = buildLessonGuideContext_(quiz.itemId, quiz.itemName);
    created.forEach(function (g) {
      const item = pubGap_(g, { guide: guideFromContext_(ctx, g.source) });
      gapByQuestion[g.questionIndex] = item.gapId;
      gapList.push(item);
    });
  }

  // مرور پاسخ‌ها در همان ترتیب نمایش داده‌شده به کارشناس برمی‌گردد.
  const review = graded.display.map(function (d, i) {
    return {
      q: d.q, options: d.options, correct: d.correctDisplay, chosen: graded.chosenDisplay[i],
      source: d.source, hasSource: !!d.source,
      gapId: gapByQuestion[d.origIndex] || ''
    };
  });

  return {
    score: score,
    passed: passed,
    correct: correct,
    total: quiz.questions.length,
    passScore: quiz.passScore,
    review: review,
    gaps: gapList
  };
}

/* ---------------- تلاش‌ها، پیشرفت و مسیر ---------------- */

function loadUserAttempts_(email) {
  const key = 'att_v' + progressVersion_() + '_' + userKey_(email);
  const cached = cacheGetBig_(key);
  if (cached) return cached;
  const sheet = ensureSheet_(getConfig_().ATTEMPTS_SHEET, ATTEMPTS_HEADERS);
  const out = [];
  if (sheet && sheet.getLastRow() > 1) {
    const rows = sheet.getDataRange().getValues();
    const e = userKey_(email);
    for (let i = 1; i < rows.length; i++) {
      if (userKey_(rows[i][1]) !== e) continue;
      const itemId = String(rows[i][2] || '').trim();
      if (!itemId) continue;
      out.push({
        at: toIso_(rows[i][0]),
        itemId: itemId,
        itemName: cleanText_(rows[i][3], 200),
        score: Number(rows[i][4]) || 0,
        passed: toBoolCell_(rows[i][5], false)
      });
    }
  }
  cachePutBig_(key, out, CONFIG.CACHE_SECONDS);
  return out;
}

function aggregateAttempts_(rows) {
  const byQuiz = {};
  rows.forEach(function (r) {
    let cur = byQuiz[r.itemId];
    if (!cur) {
      cur = byQuiz[r.itemId] = {
        itemId: r.itemId, itemName: r.itemName,
        attempts: 0, bestScore: 0, passed: false, lastScore: 0, lastAt: ''
      };
    }
    cur.attempts++;
    if (r.score > cur.bestScore) cur.bestScore = r.score;
    cur.passed = cur.passed || r.passed;
    cur.lastScore = r.score;
    if (!cur.lastAt || r.at > cur.lastAt) cur.lastAt = r.at;
    if (r.itemName) cur.itemName = r.itemName;
  });
  const items = Object.keys(byQuiz).map(function (k) { return byQuiz[k]; });
  items.sort(function (a, b) { return String(b.lastAt).localeCompare(String(a.lastAt)); });
  let passedCount = 0;
  items.forEach(function (x) { if (x.passed) passedCount++; });
  const recent = rows.slice().sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); }).slice(0, 5);
  return { byQuiz: byQuiz, items: items, passedCount: passedCount, recent: recent };
}

function loadUserViews_(email) {
  const key = 'views_v' + progressVersion_() + '_' + userKey_(email);
  const cached = cacheGetBig_(key);
  if (cached) return cached;
  const map = {};
  const sheet = ensureSheet_(getConfig_().VIEWS_SHEET, VIEW_HEADERS);
  if (sheet && sheet.getLastRow() > 1) {
    const rows = sheet.getDataRange().getValues();
    const e = userKey_(email);
    for (let i = 1; i < rows.length; i++) {
      if (userKey_(rows[i][0]) !== e) continue;
      const itemId = String(rows[i][1] || '').trim();
      if (itemId) map[itemId] = toIso_(rows[i][2]);
    }
  }
  cachePutBig_(key, map, CONFIG.CACHE_SECONDS);
  return map;
}

function loadPathRows_() {
  const cached = cacheGet_('paths_v1');
  if (cached) return cached;
  const sheet = ensureSheet_(getConfig_().PATHS_SHEET, PATH_HEADERS);
  const out = [];
  const validTeamKeys = teamKeys_();
  if (sheet && sheet.getLastRow() > 1) {
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      const teamKey = String(rows[i][0] || '').trim().toLowerCase();
      const itemId = String(rows[i][1] || '').trim();
      if (validTeamKeys.indexOf(teamKey) === -1 || !isDriveId_(itemId)) continue;
      out.push({
        teamKey: teamKey,
        itemId: itemId,
        order: Number(rows[i][2]) || i,
        title: cleanText_(rows[i][3], 150),
        required: toBoolCell_(rows[i][4], true)
      });
    }
  }
  cachePut_('paths_v1', out, CONFIG.CACHE_SECONDS);
  return out;
}

function buildLearningState_(user, teams, meta, byQuiz, views) {
  const teamByKey = {};
  teams.forEach(function (t) { teamByKey[t.key] = t; });

  const allowedKeys = teams.map(function (t) { return t.key; });
  const pathRows = loadPathRows_()
    .filter(function (r) { return allowedKeys.indexOf(r.teamKey) !== -1; })
    .sort(function (a, b) {
      return (allowedKeys.indexOf(a.teamKey) - allowedKeys.indexOf(b.teamKey)) || (a.order - b.order);
    });

  let items = pathRows.map(function (r) {
    const m = meta[r.itemId];
    const hasQuiz = !!m;
    const passed = !!(byQuiz[r.itemId] && byQuiz[r.itemId].passed);
    const viewed = !!views[r.itemId];
    const done = hasQuiz ? passed : viewed;
    return {
      teamKey: r.teamKey,
      teamName: (teamByKey[r.teamKey] && teamByKey[r.teamKey].name) || r.teamKey,
      itemId: r.itemId,
      title: realItemName_(r.itemId, r.title || (m && m.itemName)),
      required: r.required,
      hasQuiz: hasQuiz,
      passScore: hasQuiz ? m.passScore : 0,
      viewed: viewed,
      passed: passed,
      status: done ? 'done' : ((viewed || passed) ? 'progress' : 'todo')
    };
  });

  // آزمون‌های در دسترس کاربر در همه تیم‌های مجاز
  const quizzes = [];
  Object.keys(meta).forEach(function (itemId) {
    const team = findTeamOfItem_(itemId, teams);
    if (!team) return;
    const agg = byQuiz[itemId];
    quizzes.push({
      itemId: itemId,
      itemName: realItemName_(itemId, meta[itemId].itemName),
      passScore: meta[itemId].passScore,
      teamKey: team.key,
      teamName: team.name,
      passed: !!(agg && agg.passed),
      bestScore: agg ? agg.bestScore : 0,
      attempts: agg ? agg.attempts : 0
    });
  });

  // اگر مسیری تعریف نشده باشد، آزمون‌های در دسترس به‌عنوان مسیر پیش‌فرض نمایش داده می‌شوند.
  const usingDefault = items.length === 0 && quizzes.length > 0;
  if (usingDefault) {
    items = quizzes.map(function (q) {
      return {
        teamKey: q.teamKey, teamName: q.teamName, itemId: q.itemId, title: q.itemName,
        required: true, hasQuiz: true, passScore: q.passScore, viewed: false,
        passed: q.passed, status: q.passed ? 'done' : 'todo'
      };
    });
  }

  let done = 0;
  items.forEach(function (x) { if (x.status === 'done') done++; });
  const total = items.length;
  const percent = total ? Math.round((done / total) * 100) : 0;

  const nextTasks = items
    .filter(function (x) { return x.status !== 'done'; })
    .sort(function (a, b) { return (a.required === b.required) ? 0 : (a.required ? -1 : 1); })
    .slice(0, 3);

  return { items: items, quizzes: quizzes, total: total, done: done, percent: percent, nextTasks: nextTasks, usingDefault: usingDefault };
}

function getHomeDashboard_(user) {
  const scope = user.role === 'admin' ? 'admin' : ('mgr_' + (user.teams || []).slice().sort().join('_'));
  const key = 'homedash_v' + progressVersion_() + '_' + scope;
  const cached = cacheGetBig_(key);
  if (cached) return cached;
  const out = buildHomeDashboard_(user);
  cachePutBig_(key, out, CONFIG.CACHE_SECONDS);
  return out;
}

function buildHomeDashboard_(user) {
  const cfg = getConfig_();
  const allTeams = allTeamFolders_();
  const allowed = user.role === 'admin' ? allTeams : allTeams.filter(function (t) { return user.teams.indexOf(t.key) !== -1; });
  const allowedKeys = allowed.map(function (t) { return t.key; });
  const teamByKey = {};
  const membersByTeam = {};
  const passedByTeam = {};
  const participantsByTeam = {};
  const attemptsByTeam = {};
  allowed.forEach(function (t) {
    teamByKey[t.key] = t;
    membersByTeam[t.key] = [];
    passedByTeam[t.key] = {};
    participantsByTeam[t.key] = {};
    attemptsByTeam[t.key] = 0;
  });

  const users = loadUsers_();
  let expertsTotal = 0;
  let activeTotal = 0;
  Object.keys(users).forEach(function (k) {
    const u = users[k];
    if (u.role === 'admin') return;
    const mine = (u.teams || []).filter(function (tk) { return allowedKeys.indexOf(tk) !== -1; });
    mine.forEach(function (tk) { membersByTeam[tk].push(u); });
    if (u.role === 'learner' && mine.length) {
      expertsTotal++;
      if (u.active) activeTotal++;
    }
  });

  const teamByItem = {};
  const recent = [];
  let totalAttempts = 0;
  const sheet = ensureSheet_(cfg.ATTEMPTS_SHEET, ATTEMPTS_HEADERS);
  if (sheet && sheet.getLastRow() > 1) {
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      const itemId = String(rows[i][2] || '').trim();
      if (!itemId) continue;
      let tk = teamByItem[itemId];
      if (tk === undefined) {
        const t = findTeamOfItem_(itemId, allTeams);
        tk = t ? t.key : '';
        teamByItem[itemId] = tk;
      }
      if (allowedKeys.indexOf(tk) === -1) continue;
      const email = String(rows[i][1] || '').trim().toLowerCase();
      const score = Number(rows[i][4]) || 0;
      const passed = toBoolCell_(rows[i][5], false);
      const rec = users[email];
      totalAttempts++;
      attemptsByTeam[tk]++;
      participantsByTeam[tk][email] = true;
      if (passed && rec && rec.role === 'learner') passedByTeam[tk][email] = true;
      recent.push({
        at: toIso_(rows[i][0]), name: rec ? rec.name : DELETED_USER_NAME, username: email,
        team: tk, teamName: teamByKey[tk] ? teamByKey[tk].name : tk,
        itemName: cleanText_(rows[i][3], 200), score: score, passed: passed
      });
    }
  }
  recent.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });

  let membersTotal = 0;
  const passedTotal = {};
  allowed.forEach(function (t) {
    Object.keys(passedByTeam[t.key] || {}).forEach(function (k) { passedTotal[k] = true; });
  });
  const teams = allowed.map(function (t) {
    const members = membersByTeam[t.key] || [];
    const learners = members.filter(function (u) { return u.role === 'learner'; });
    const experts = learners.length;
    const active = learners.filter(function (u) { return u.active; }).length;
    const passed = Object.keys(passedByTeam[t.key] || {}).length;
    const participants = Object.keys(participantsByTeam[t.key] || {}).length;
    membersTotal += members.length;
    return {
      key: t.key, name: t.name, members: members.length, experts: experts, active: active,
      activePercent: experts ? Math.round((active / experts) * 100) : 0,
      participants: participants, passed: passed,
      progress: experts ? Math.round((passed / experts) * 100) : 0,
      attempts: attemptsByTeam[t.key] || 0
    };
  });

  const lagging = teams.filter(function (t) { return t.experts > 0; })
    .slice()
    .sort(function (a, b) { return (a.progress - b.progress) || (b.attempts - a.attempts); })
    .slice(0, 3);

  return {
    scope: user.role,
    generatedAt: new Date().toISOString(),
    totals: {
      teams: teams.length, members: membersTotal, experts: expertsTotal, active: activeTotal,
      activePercent: expertsTotal ? Math.round((activeTotal / expertsTotal) * 100) : 0,
      progress: expertsTotal ? Math.round((Object.keys(passedTotal).length / expertsTotal) * 100) : 0,
      attempts: totalAttempts
    },
    teams: teams,
    lagging: lagging,
    recent: recent.slice(0, 8)
  };
}

function homeForUser_(user) {
  if (user.role === 'admin' || user.role === 'team_manager') {
    return {
      user: publicUser_(user),
      teams: findTeamFolders_(user),
      dashboard: getHomeDashboard_(user),
      notifications: notificationSummaryForUser_(user)
    };
  }
  const teams = findTeamFolders_(user);
  const meta = loadQuizMeta_();
  const rows = loadUserAttempts_(user.email);
  const agg = aggregateAttempts_(rows);
  const views = loadUserViews_(user.email);
  const learning = buildLearningState_(user, teams, meta, agg.byQuiz, views);
  const globalExams = globalExamSummaryForUser_(user);
  const history = loadUserExamHistory_(user).slice(0, 100);

  return {
    user: publicUser_(user),
    teams: teams,
    stats: {
      teams: teams.length,
      attempted: agg.items.length,
      passed: agg.passedCount,
      attempts: rows.length,
      pathTotal: learning.total,
      pathDone: learning.done,
      pathPercent: learning.percent
    },
    path: learning.items,
    nextTasks: learning.nextTasks,
    recent: agg.recent,
    quizzes: learning.quizzes,
    globalExams: globalExams,
    history: history,
    gaps: gapSummaryForUser_(user),
    notifications: notificationSummaryForUser_(user)
  };
}

function getHome(token) {
  const user = getUserContext_(token);
  return homeForUser_(user);
}

function getMyProgress(token) {
  const user = getUserContext_(token);
  const teams = findTeamFolders_(user);
  const meta = loadQuizMeta_();
  const rows = loadUserAttempts_(user.email);
  const agg = aggregateAttempts_(rows);
  const views = loadUserViews_(user.email);
  const learning = buildLearningState_(user, teams, meta, agg.byQuiz, views);

  // نمای پروفایل کامل از همان داده‌های کش‌شده کاربر (بدون خواندن دوباره شیت‌های Attempts/Views/Users)
  let profile = null;
  try {
    const rec = getUserById_(user.userId) || user;
    const allTeams = allTeamFolders_();
    const teamKeys = teams.map(function (t) { return t.key; });
    const profileAttempts = [ATTEMPTS_HEADERS.slice()];
    rows.forEach(function (r) {
      profileAttempts.push([r.at, user.username, r.itemId, r.itemName, r.score, r.passed, '[]']);
    });
    const profileViews = [VIEW_HEADERS.slice()];
    Object.keys(views).forEach(function (itemId) { profileViews.push([user.username, itemId, views[itemId]]); });
    profile = buildExpertProfile_(rec, teamKeys, allTeams, meta, loadPathRows_(), profileAttempts, profileViews, null);
  } catch (e) { profile = null; }

  const fallbackLessons = learning.items.map(function (p) {
    const q = agg.byQuiz[p.itemId];
    const ats = rows.filter(function (r) { return r.itemId === p.itemId; }).slice().sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
    const last = ats[0] || null;
    let st = 'unseen';
    if (p.hasQuiz) st = (q && q.passed) ? 'passed' : (q && q.attempts ? 'taken' : (p.viewed ? 'viewed' : 'unseen'));
    else st = p.viewed ? 'viewed' : 'unseen';
    return {
      itemId: p.itemId, team: p.teamKey, teamName: p.teamName, title: p.title, hasQuiz: p.hasQuiz, passScore: p.passScore,
      status: st, viewed: !!p.viewed, lastViewedAt: views[p.itemId] || '', passed: !!(q && q.passed), bestScore: q ? q.bestScore : 0,
      attemptsCount: ats.length, attempts: ats.map(function (r) { return { at: r.at, score: r.score, passed: r.passed }; }),
      lastScore: last ? last.score : 0, lastPassed: !!(last && last.passed), lastAttemptAt: last ? last.at : '',
      lastStatus: last ? (last.passed ? 'passed' : 'failed') : st
    };
  });
  const lessonStatus = (profile && profile.lessons) ? profile.lessons : fallbackLessons;

  return {
    email: user.email,
    items: agg.items,
    attempted: agg.items.length,
    passed: agg.passedCount,
    attempts: rows.length,
    lessons: lessonStatus,
    quizzes: learning.quizzes,
    path: learning.items,
    pathTotal: learning.total,
    pathDone: learning.done,
    pathPercent: learning.percent,
    pathPercent: learning.percent,
    usingDefaultPath: learning.usingDefault,
    globalExams: globalExamSummaryForUser_(user),
    history: loadUserExamHistory_(user).slice(0, 100),
    gaps: gapSummaryForUser_(user),
    notifications: notificationSummaryForUser_(user),
    profile: profile
  };
}

/* ---------------- آزمون‌های کلی، نوتیفیکیشن و تاریخچه آزمون ---------------- */

function attemptId_(ts, email, examId, examType) {
  return 'ah-' + String((ts instanceof Date ? ts.getTime() : Date.now())) + '-' + userKey_(email).replace(/[^a-z0-9]/g, '').slice(0, 12) + '-' + String(examType || 'lesson').slice(0, 6) + '-' + String(examId || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 10);
}

function periodOfIso_(value) {
  const s = toIso_(value);
  const m = /^(\d{4})-(\d{2})/.exec(s);
  return m ? (m[1] + '-' + m[2]) : '';
}

function parseDateInput_(value) {
  if (value instanceof Date && !isNaN(value.getTime())) return value;
  const s = String(value === null || value === undefined ? '' : value).trim();
  if (!s) return null;
  const d = new Date(s);
  if (isNaN(d.getTime())) return null;
  return d;
}

function globalExamRowToObj_(row, withQuestions) {
  const obj = {
    examId: String(row[0] || '').trim(),
    title: cleanText_(row[1], 200),
    passScore: clampPass_(row[3]),
    startAt: toIso_(row[4]),
    endAt: toIso_(row[5]),
    teamKeys: parseTeams_(row[6]),
    active: toBoolCell_(row[7], true),
    createdBy: String(row[8] || ''),
    createdAt: toIso_(row[9]),
    updatedAt: toIso_(row[10])
  };
  if (withQuestions) {
    let questions = [];
    try { questions = normalizeQuestions_(JSON.parse(row[2] || '[]')).slice(0, 10); } catch (e) { questions = []; }
    obj.questions = questions;
  }
  return obj;
}

function loadGlobalExams_() {
  const key = 'globalexams_v' + dataVersion_();
  const cached = cacheGetBig_(key);
  if (cached) return cached;
  const cfg = getConfig_();
  const out = [];
  const sheet = ensureSheet_(cfg.GLOBAL_EXAMS_SHEET, GLOBAL_EXAM_HEADERS);
  if (sheet && sheet.getLastRow() > 1) {
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (!String(rows[i][0] || '').trim()) continue;
      out.push(globalExamRowToObj_(rows[i], true));
    }
  }
  cachePutBig_(key, out, CONFIG.CACHE_SECONDS);
  return out;
}

function globalExamStatus_(exam, nowMs) {
  const start = Date.parse(exam.startAt);
  const end = Date.parse(exam.endAt);
  if (!exam.active) return 'inactive';
  if (isFinite(start) && nowMs < start) return 'upcoming';
  if (isFinite(end) && nowMs > end) return 'closed';
  return 'active';
}

function globalExamAllowedForUser_(exam, user) {
  if (user.role === 'admin') return true;
  const teams = (user.teams || []).map(function (t) { return String(t).toLowerCase(); });
  if (!exam.teamKeys.length) return true;
  return exam.teamKeys.some(function (k) { return teams.indexOf(k) !== -1; });
}

function loadUserExamHistory_(user) {
  const key = 'userhist_v' + progressVersion_() + '_' + userKey_(user.email);
  const cached = cacheGetBig_(key);
  if (cached) return cached;
  const cfg = getConfig_();
  const email = userKey_(user.email);
  const out = [];
  const sheet = ensureSheet_(cfg.EXAM_HISTORY_SHEET, EXAM_HISTORY_HEADERS);
  if (sheet && sheet.getLastRow() > 1) {
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (userKey_(rows[i][2]) !== email) continue;
      out.push({
        at: toIso_(rows[i][1]), email: String(rows[i][2] || ''), userId: String(rows[i][3] || ''),
        name: cleanText_(rows[i][4], 120), teamKeys: parseTeams_(rows[i][5]),
        examType: String(rows[i][6] || 'lesson'), examId: String(rows[i][7] || ''),
        examTitle: cleanText_(rows[i][8], 200), period: String(rows[i][9] || periodOfIso_(rows[i][1])),
        score: Number(rows[i][10]) || 0, passed: toBoolCell_(rows[i][11], false),
        passScore: clampPass_(rows[i][12]), total: Number(rows[i][13]) || 0, correct: Number(rows[i][14]) || 0
      });
    }
  }
  out.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
  cachePutBig_(key, out, Math.min(CONFIG.CACHE_SECONDS, 120));
  return out;
}

function globalExamSummaryForUser_(user) {
  const now = Date.now();
  const list = loadGlobalExams_().filter(function (e) { return globalExamAllowedForUser_(e, user) && e.active; });
  const hist = loadUserExamHistory_(user);
  return list.map(function (e) {
    const mine = hist.filter(function (h) { return h.examType === 'global' && h.examId === e.examId; });
    let best = 0; let passed = false; let last = 0;
    mine.forEach(function (h) { if (h.score > best) best = h.score; if (h.passed) passed = true; last = h.score; });
    const status = globalExamStatus_(e, now);
    return {
      examId: e.examId, title: e.title || 'آزمون کلی', passScore: e.passScore,
      startAt: e.startAt, endAt: e.endAt, teamKeys: e.teamKeys,
      status: status, available: status === 'active', questionCount: (e.questions || []).length,
      attempts: mine.length, bestScore: best, lastScore: mine.length ? last : 0, passed: passed
    };
  }).sort(function (a, b) {
    const rank = { active: 0, upcoming: 1, closed: 2, inactive: 3 };
    return (rank[a.status] - rank[b.status]) || String(a.startAt).localeCompare(String(b.startAt));
  });
}

function findGlobalExam_(examId) {
  const id = String(examId || '').trim();
  if (!/^[A-Za-z0-9_-]{3,60}$/.test(id)) throw new Error('شناسه آزمون کلی معتبر نیست.');
  const exam = loadGlobalExams_().filter(function (e) { return e.examId === id; })[0];
  if (!exam) throw new Error('آزمون کلی پیدا نشد.');
  return exam;
}

function getGlobalExam(token, examId) {
  const user = getUserContext_(token);
  const exam = findGlobalExam_(examId);
  if (!globalExamAllowedForUser_(exam, user)) throw new Error('این آزمون برای تیم شما تعریف نشده است.');
  const status = globalExamStatus_(exam, Date.now());
  if (status === 'upcoming') throw new Error('زمان شروع این آزمون کلی هنوز نرسیده است.');
  if (status === 'closed') throw new Error('زمان این آزمون کلی تمام شده است.');
  if (status !== 'active') throw new Error('این آزمون کلی فعال نیست.');
  if (!exam.questions || !exam.questions.length) throw new Error('سوالی برای این آزمون کلی ثبت نشده است.');
  const settings = getExamSettings_();
  const sess = createExamSession_(user, 'global', exam.examId, exam.questions, settings);
  const display = displayExamQuestions_(exam.questions, sess.order);
  const out = {
    examId: exam.examId, itemName: exam.title, title: exam.title,
    passScore: exam.passScore, endAt: exam.endAt, kind: 'global',
    questions: display.map(function (q) { return { q: q.q, options: q.options }; })
  };
  const rules = examRuleFields_(settings, sess);
  Object.keys(rules).forEach(function (k) { out[k] = rules[k]; });
  return out;
}

function submitGlobalExam(token, examId, answers, sessionId) {
  const user = getUserContext_(token);
  const exam = findGlobalExam_(examId);
  if (!globalExamAllowedForUser_(exam, user)) throw new Error('این آزمون برای تیم شما تعریف نشده است.');
  const status = globalExamStatus_(exam, Date.now());
  if (status === 'upcoming') throw new Error('زمان شروع این آزمون کلی هنوز نرسیده است.');
  if (status === 'closed') throw new Error('زمان این آزمون کلی تمام شده است.');
  if (status !== 'active') throw new Error('این آزمون کلی فعال نیست.');
  const quiz = findGlobalExam_(examId);
  const questions = quiz.questions || [];
  if (!questions.length) throw new Error('سوالی برای این آزمون کلی ثبت نشده است.');
  if (questions.length > 10) throw new Error('تعداد سوالات هر آزمون حداکثر ۱۰ سوال است.');
  if (!Array.isArray(answers) || answers.length !== questions.length) throw new Error('تعداد پاسخ‌ها با تعداد سوالات برابر نیست.');
  let order;
  const sid = String(sessionId || '').trim();
  if (sid) {
    const sess = loadExamSession_(sid, user, 'global', quiz.examId);
    order = sess.order;
  } else {
    order = identityExamOrder_(questions);
  }
  const graded = gradeExamSubmission_(questions, order, answers);
  const correct = graded.correct;
  const cleanAnswers = graded.originalClean;
  const score = Math.round((correct / questions.length) * 100);
  const passed = score >= quiz.passScore;
  const cfg = getConfig_();
  const ts = new Date();
  withLock_(function () {
    ensureSheet_(cfg.EXAM_HISTORY_SHEET, EXAM_HISTORY_HEADERS).appendRow([
      attemptId_(ts, user.email, quiz.examId, 'global'), ts, user.email, user.userId, user.name,
      (user.teams || []).join(','), 'global', quiz.examId, quiz.title,
      periodOfIso_(ts.toISOString()), score, passed, quiz.passScore, questions.length, correct
    ]);
  });
  if (sid) cacheRemove_([EXAM_SESSION_PREFIX + sid]);
  bumpAttemptVersion_();
  return {
    examId: quiz.examId, itemId: quiz.examId, itemName: quiz.title,
    score: score, passed: passed, correct: correct, total: questions.length,
    passScore: quiz.passScore, gaps: [],
    review: graded.display.map(function (d, i) {
      return { q: d.q, options: d.options, correct: d.correctDisplay, chosen: graded.chosenDisplay[i], source: d.source, hasSource: !!d.source, gapId: '' };
    })
  };
}

function loadAllExamHistoryRows_() {
  const key = 'examhist_v' + progressVersion_();
  const cached = cacheGetBig_(key);
  if (cached) return cached;
  const cfg = getConfig_();
  const users = loadUsers_();
  const meta = loadQuizMeta_();
  const out = [];
  const seen = {};
  function add(row) {
    const k = userKey_(row.email) + '|' + row.examType + '|' + row.examId + '|' + row.at + '|' + row.score;
    if (seen[k]) return;
    seen[k] = true;
    out.push(row);
  }
  const attemptsSheet = ensureSheet_(cfg.ATTEMPTS_SHEET, ATTEMPTS_HEADERS);
  if (attemptsSheet && attemptsSheet.getLastRow() > 1) {
    const rows = attemptsSheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      const email = String(rows[i][1] || '').trim();
      if (!email) continue;
      const rec = users[userKey_(email)];
      const itemId = String(rows[i][2] || '').trim();
      const at = toIso_(rows[i][0]);
      add({
        attemptId: attemptId_(new Date(at), email, itemId, 'lesson'), at: at, email: email,
        userId: rec ? rec.userId : '', name: rec ? rec.name : DELETED_USER_NAME,
        teamKeys: rec ? (rec.teams || []).slice() : [], examType: 'lesson', examId: itemId,
        examTitle: cleanText_(rows[i][3], 200), period: periodOfIso_(at),
        score: Number(rows[i][4]) || 0, passed: toBoolCell_(rows[i][5], false),
        passScore: meta[itemId] ? meta[itemId].passScore : 70, total: 0, correct: 0
      });
    }
  }
  const histSheet = ensureSheet_(cfg.EXAM_HISTORY_SHEET, EXAM_HISTORY_HEADERS);
  if (histSheet && histSheet.getLastRow() > 1) {
    const rows = histSheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      const email = String(rows[i][2] || '').trim();
      if (!email) continue;
      const at = toIso_(rows[i][1]);
      add({
        attemptId: String(rows[i][0] || ''), at: at, email: email, userId: String(rows[i][3] || ''),
        name: cleanText_(rows[i][4], 120) || DELETED_USER_NAME, teamKeys: parseTeams_(rows[i][5]),
        examType: String(rows[i][6] || 'lesson'), examId: String(rows[i][7] || ''),
        examTitle: cleanText_(rows[i][8], 200), period: String(rows[i][9] || periodOfIso_(at)),
        score: Number(rows[i][10]) || 0, passed: toBoolCell_(rows[i][11], false),
        passScore: clampPass_(rows[i][12]), total: Number(rows[i][13]) || 0, correct: Number(rows[i][14]) || 0
      });
    }
  }
  out.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
  cachePutBig_(key, out, Math.min(CONFIG.CACHE_SECONDS, 120));
  return out;
}

function filterHistoryRows_(rows, user, filters) {
  const f = filters && typeof filters === 'object' ? filters : {};
  const allowedTeams = user.role === 'admin' ? teamKeys_() : (user.teams || []).slice();
  const teamKey = String(f.teamKey || '').trim().toLowerCase();
  const email = String(f.email || f.userId || '').trim().toLowerCase();
  const type = String(f.examType || '').trim().toLowerCase();
  const from = String(f.from || '').trim();
  const to = String(f.to || '').trim();
  return rows.filter(function (r) {
    if (user.role !== 'admin' && !(r.teamKeys || []).some(function (k) { return (user.teams || []).indexOf(k) !== -1; })) return false;
    if (teamKey && teamKey !== 'all' && (r.teamKeys || []).indexOf(teamKey) === -1) return false;
    if (email && userKey_(r.email) !== email && String(r.userId || '').toLowerCase() !== email) return false;
    if (type && type !== 'all' && r.examType !== type) return false;
    const day = String(r.at || '').slice(0, 10);
    if (from && day < from) return false;
    if (to && day > to) return false;
    if (f.period && r.period !== String(f.period)) return false;
    return true;
  });
}

function summarizeHistory_(rows) {
  const periodsMap = {};
  const expertsMap = {};
  const teamsMap = {};
  let totalScore = 0;
  let passedCount = 0;
  let best = 0;
  rows.forEach(function (r) {
    totalScore += r.score;
    if (r.passed) passedCount++;
    if (r.score > best) best = r.score;
    const p = r.period || periodOfIso_(r.at) || 'نامشخص';
    if (!periodsMap[p]) periodsMap[p] = { period: p, count: 0, sum: 0, best: 0, last: 0, passed: 0, lastAt: '' };
    const pm = periodsMap[p];
    pm.count++; pm.sum += r.score; if (r.score > pm.best) pm.best = r.score; if (r.passed) pm.passed++;
    if (!pm.lastAt || r.at > pm.lastAt) { pm.lastAt = r.at; pm.last = r.score; }
    const em = userKey_(r.email);
    if (!expertsMap[em]) expertsMap[em] = { email: r.email, userId: r.userId, name: r.name, teamKeys: r.teamKeys || [], count: 0, sum: 0, best: 0, last: 0, lastAt: '', passed: 0, periods: {} };
    const ex = expertsMap[em];
    ex.count++; ex.sum += r.score; if (r.score > ex.best) ex.best = r.score; if (r.passed) ex.passed++;
    if (!ex.lastAt || r.at > ex.lastAt) { ex.lastAt = r.at; ex.last = r.score; }
    if (!ex.periods[p]) ex.periods[p] = { period: p, count: 0, sum: 0, best: 0 };
    ex.periods[p].count++; ex.periods[p].sum += r.score; if (r.score > ex.periods[p].best) ex.periods[p].best = r.score;
    (r.teamKeys || []).forEach(function (tk) {
      if (!teamsMap[tk]) teamsMap[tk] = { teamKey: tk, count: 0, sum: 0, best: 0, last: 0, lastAt: '', passed: 0 };
      const tm = teamsMap[tk];
      tm.count++; tm.sum += r.score; if (r.score > tm.best) tm.best = r.score; if (r.passed) tm.passed++;
      if (!tm.lastAt || r.at > tm.lastAt) { tm.lastAt = r.at; tm.last = r.score; }
    });
  });
  const periods = Object.keys(periodsMap).map(function (k) {
    const x = periodsMap[k];
    return { period: x.period, count: x.count, avg: Math.round(x.sum / x.count), best: x.best, last: x.last, passRate: Math.round((x.passed / x.count) * 100), lastAt: x.lastAt };
  }).sort(function (a, b) { return String(b.period).localeCompare(String(a.period)); });
  const experts = Object.keys(expertsMap).map(function (k) {
    const x = expertsMap[k];
    const pList = Object.keys(x.periods).sort().map(function (pk) {
      const p = x.periods[pk];
      return { period: pk, count: p.count, avg: Math.round(p.sum / p.count), best: p.best };
    });
    const recent = pList.slice(-2);
    const trend = recent.length < 2 ? 'flat' : (recent[1].avg > recent[0].avg ? 'up' : (recent[1].avg < recent[0].avg ? 'down' : 'flat'));
    return { email: x.email, userId: x.userId, name: x.name, teamKeys: x.teamKeys, count: x.count, avg: Math.round(x.sum / x.count), best: x.best, last: x.last, lastAt: x.lastAt, passRate: Math.round((x.passed / x.count) * 100), trend: trend, periods: pList };
  }).sort(function (a, b) { return (b.avg - a.avg) || String(b.lastAt).localeCompare(String(a.lastAt)); });
  const teamNameMap = teamNamesByKey_();
  const teams = Object.keys(teamsMap).map(function (k) {
    const x = teamsMap[k];
    return { teamKey: k, teamName: teamNameMap[k] || k, count: x.count, avg: Math.round(x.sum / x.count), best: x.best, last: x.last, lastAt: x.lastAt, passRate: Math.round((x.passed / x.count) * 100) };
  });
  const sorted = rows.slice().sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
  return {
    summary: { count: rows.length, avg: rows.length ? Math.round(totalScore / rows.length) : 0, best: best, last: sorted[0] ? sorted[0].score : 0, lastAt: sorted[0] ? sorted[0].at : '', passRate: rows.length ? Math.round((passedCount / rows.length) * 100) : 0, passed: passedCount },
    periods: periods, experts: experts, teams: teams
  };
}

function getExamHistory(token, filters) {
  const user = getUserContext_(token);
  requireRole_(user, ['admin', 'team_manager']);
  const f = filters && typeof filters === 'object' ? filters : {};
  const rows = filterHistoryRows_(loadAllExamHistoryRows_(), user, f);
  const s = summarizeHistory_(rows);
  return {
    rows: rows.slice(0, 400), totalRows: rows.length, summary: s.summary,
    periods: s.periods, experts: s.experts, teams: s.teams, filters: f,
    generatedAt: new Date().toISOString()
  };
}

function exportExamHistory(token, filters) {
  const user = getUserContext_(token);
  requireRole_(user, ['admin', 'team_manager']);
  const f = filters && typeof filters === 'object' ? filters : {};
  const rows = filterHistoryRows_(loadAllExamHistoryRows_(), user, f);
  const s = summarizeHistory_(rows);
  const sumRows = [['تاریخچه آزمون‌های آکادمی شوراکا'], ['تاریخ گزارش', jalaliDateLabel_(new Date())], ['تعداد نتایج', s.summary.count], ['میانگین', s.summary.avg + '٪'], ['بهترین', s.summary.best + '٪'], ['آخرین', s.summary.last + '٪'], ['نرخ قبولی', s.summary.passRate + '٪'], [], ['دوره', 'تعداد', 'میانگین', 'بهترین', 'آخرین', 'نرخ قبولی']];
  s.periods.forEach(function (p) { sumRows.push([p.period, p.count, p.avg + '٪', p.best + '٪', p.last + '٪', p.passRate + '٪']); });
  const expRows = [['نام', 'ایمیل', 'تیم‌ها', 'تعداد', 'میانگین', 'بهترین', 'آخرین', 'نرخ قبولی', 'روند']];
  s.experts.forEach(function (e) { expRows.push([e.name, e.email, e.teamKeys.join('، '), e.count, e.avg + '٪', e.best + '٪', e.last + '٪', e.passRate + '٪', e.trend === 'up' ? 'صعودی' : (e.trend === 'down' ? 'نزولی' : 'ثابت')]); });
  const rowRows = [['زمان', 'نام', 'ایمیل', 'تیم‌ها', 'نوع', 'عنوان آزمون', 'دوره', 'نمره', 'نتیجه', 'حدنصاب']];
  rows.forEach(function (r) { rowRows.push([exportDateText_(r.at), r.name, r.email, (r.teamKeys || []).join('، '), r.examType === 'global' ? 'آزمون کلی' : 'آزمون درس', r.examTitle, r.period, r.score + '٪', r.passed ? 'قبول' : 'رد', r.passScore + '٪']); });
  return writeWorkbook_('تاریخچه آزمون‌ها', [
    { name: 'خلاصه', rows: sumRows }, { name: 'دوره‌ها', rows: [['دوره', 'میانگین']].concat(s.periods.map(function (p) { return [p.period, p.avg]; })) },
    { name: 'کارشناسان', rows: expRows }, { name: 'نتایج', rows: rowRows }
  ], { key: 'history' });
}

/* ---------------- نوتیفیکیشن‌ها ---------------- */

function loadNotificationRows_() {
  const key = 'notifrows_v' + notificationVersion_();
  const cached = cacheGetBig_(key);
  if (cached) return cached;
  const cfg = getConfig_();
  const out = [];
  const sheet = ensureSheet_(cfg.NOTIFICATIONS_SHEET, NOTIFICATION_HEADERS);
  if (sheet && sheet.getLastRow() > 1) {
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (!String(rows[i][0] || '').trim()) continue;
      out.push({
        id: String(rows[i][0] || ''), userId: String(rows[i][1] || ''), email: String(rows[i][2] || ''),
        fullName: cleanText_(rows[i][3], 120), title: cleanText_(rows[i][4], 200), body: cleanText_(rows[i][5], 2000),
        type: String(rows[i][6] || 'message'), refId: String(rows[i][7] || ''),
        createdBy: String(rows[i][8] || ''), createdAt: toIso_(rows[i][9]), readAt: toIso_(rows[i][10])
      });
    }
  }
  cachePutBig_(key, out, CONFIG.CACHE_SECONDS);
  return out;
}

function notificationSummaryForUser_(user) {
  const email = userKey_(user.email);
  const all = loadNotificationRows_();
  let unread = 0;
  all.forEach(function (n) { if (userKey_(n.email) === email && !n.readAt) unread++; });
  return { unread: unread };
}

function getNotifications(token) {
  const user = getUserContext_(token);
  const email = userKey_(user.email);
  const all = loadNotificationRows_();
  const items = all.filter(function (n) { return userKey_(n.email) === email; })
    .sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); })
    .slice(0, 100)
    .map(function (n) { return { id: n.id, title: n.title, body: n.body, type: n.type, refId: n.refId, createdAt: n.createdAt, readAt: n.readAt, read: !!n.readAt }; });
  let unread = 0;
  items.forEach(function (n) { if (!n.read) unread++; });
  return { items: items, unread: unread };
}

function markNotificationRead(token, id) {
  const user = getUserContext_(token);
  const nid = String(id || '').trim();
  if (!nid) throw new Error('شناسه پیام معتبر نیست.');
  const cfg = getConfig_();
  const email = userKey_(user.email);
  withLock_(function () {
    const sheet = ensureSheet_(cfg.NOTIFICATIONS_SHEET, NOTIFICATION_HEADERS);
    if (!sheet || sheet.getLastRow() < 2) throw new Error('پیام پیدا نشد.');
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0] || '').trim() !== nid || userKey_(rows[i][2]) !== email) continue;
      if (!rows[i][10]) sheet.getRange(i + 1, 11).setValue(new Date());
      return;
    }
    throw new Error('پیام پیدا نشد.');
  });
  bumpNotificationVersion_();
  const sum = notificationSummaryForUser_(user);
  return { ok: true, unread: sum.unread };
}

function markAllNotificationsRead(token) {
  const user = getUserContext_(token);
  const cfg = getConfig_();
  const email = userKey_(user.email);
  let updated = 0;
  withLock_(function () {
    const sheet = ensureSheet_(cfg.NOTIFICATIONS_SHEET, NOTIFICATION_HEADERS);
    if (!sheet || sheet.getLastRow() < 2) return;
    const rows = sheet.getDataRange().getValues();
    const now = new Date();
    for (let i = 1; i < rows.length; i++) {
      if (userKey_(rows[i][2]) !== email || rows[i][10]) continue;
      sheet.getRange(i + 1, 11).setValue(now);
      updated++;
    }
  });
  if (updated) bumpNotificationVersion_();
  return { ok: true, updated: updated, unread: 0 };
}

