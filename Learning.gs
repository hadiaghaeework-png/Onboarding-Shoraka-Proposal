/*******************************************************
 * آکادمی یادگیری بیمه‌بازار | منطق یادگیری
 * آزمون‌ها، کتابخانه، پیشرفت، مسیر یادگیری و ثبت بازدید
 *******************************************************/

/* ---------------- کتابخانه ---------------- */

function bootstrapForUser_(user) {
  const cfg = getConfig_();
  const root = getRootFolderMeta_();
  const teams = findTeamFolders_(user);
  return {
    user: publicUser_(user),
    rootName: root.name,
    teams: teams,
    pageSize: cfg.PAGE_SIZE,
    isAdmin: user.role === 'admin',
    canReport: user.role === 'admin' || user.role === 'team_manager',
    demo: !!user.demo
  };
}

/* یک تماس واحد برای شروع: bootstrap + داده خانه + وضعیت تغییر پسورد. */
function getBootstrap(token) {
  const user = getUserContext_(token);
  const boot = bootstrapForUser_(user);
  boot.mustChangePassword = !!user.mustChangePassword;
  boot.home = homeForUser_(user);
  return boot;
}

function getLibraryPage(token, folderId, pageToken, searchText, typeFilter, teamKey) {
  const user = getUserContext_(token);
  const cfg = getConfig_();
  const safeTeamKey = String(teamKey || '').trim();
  if (TEAM_KEYS.indexOf(safeTeamKey) === -1) throw new Error('تیم معتبر نیست.');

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
  bumpDataVersion_();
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
  if (list.length > 100) throw new Error('تعداد سوالات آزمون حداکثر ۱۰۰ است.');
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
  return out;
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
      const combined = combineQuizQuestions_(base, aiList);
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

function getQuiz(token, itemId) {
  const user = getUserContext_(token);
  const id = requireId_(itemId, 'شناسه محتوا');
  const teams = findTeamFolders_(user);
  assertItemInTeam_(id, teams);

  const quiz = findQuiz_(id, false);
  if (!quiz) throw new Error('برای این محتوا آزمونی تعریف نشده است.');
  assertNoPendingGap_(user, id);
  return {
    itemId: quiz.itemId,
    itemName: quiz.itemName,
    passScore: quiz.passScore,
    questions: quiz.questions.map(function (q) { return { q: q.q, options: q.options }; })
  };
}

function submitQuiz(token, itemId, answers) {
  const user = getUserContext_(token);
  const id = requireId_(itemId, 'شناسه محتوا');
  if (!Array.isArray(answers) || answers.length > 200) throw new Error('پاسخ‌ها معتبر نیستند.');

  const teams = findTeamFolders_(user);
  const team = assertItemInTeam_(id, teams);

  const quiz = findQuiz_(id, false);
  if (!quiz) throw new Error('آزمون پیدا نشد.');
  assertNoPendingGap_(user, id);
  if (answers.length !== quiz.questions.length) throw new Error('تعداد پاسخ‌ها با تعداد سوالات برابر نیست.');

  let correct = 0;
  const cleanAnswers = quiz.questions.map(function (q, i) {
    const a = Number(answers[i]);
    const ok = isFinite(a) && Math.floor(a) === a && a >= 0 && a < q.options.length;
    if (ok && a === Number(q.answer)) correct++;
    return ok ? a : -1;
  });

  const score = Math.round((correct / quiz.questions.length) * 100);
  const passed = score >= quiz.passScore;
  const cfg = getConfig_();

  withLock_(function () {
    ensureSheet_(cfg.ATTEMPTS_SHEET, ATTEMPTS_HEADERS)
      .appendRow([new Date(), user.email, quiz.itemId, quiz.itemName, score, passed, JSON.stringify(cleanAnswers)]);
  });

  // برای هر پاسخ غلط یک مورد «بخش دیده‌نشده» ساخته می‌شود؛ آزمون همین درس تا دیدن بخش‌ها بسته می‌ماند.
  bumpDataVersion_();
  const created = createGapsForWrongAnswers_(user, team ? team.key : '', quiz, cleanAnswers);
  if (created.length) bumpDataVersion_();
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

  // مرور پاسخ‌ها فقط بعد از ثبت تلاش برگردانده می‌شود.
  const review = quiz.questions.map(function (q, i) {
    return {
      q: q.q, options: q.options, correct: q.answer, chosen: cleanAnswers[i],
      source: q.source || '', hasSource: !!q.source,
      gapId: gapByQuestion[i] || ''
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
  const key = 'att_v' + dataVersion_() + '_' + userKey_(email);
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
  const key = 'views_v' + dataVersion_() + '_' + userKey_(email);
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
  if (sheet && sheet.getLastRow() > 1) {
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      const teamKey = String(rows[i][0] || '').trim().toLowerCase();
      const itemId = String(rows[i][1] || '').trim();
      if (TEAM_KEYS.indexOf(teamKey) === -1 || !isDriveId_(itemId)) continue;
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
      title: r.title || (m && m.itemName) || 'محتوای آموزشی',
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
      itemName: meta[itemId].itemName || 'آزمون',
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
  const key = 'homedash_v' + dataVersion_() + '_' + scope;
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
      dashboard: getHomeDashboard_(user)
    };
  }
  const teams = findTeamFolders_(user);
  const meta = loadQuizMeta_();
  const rows = loadUserAttempts_(user.email);
  const agg = aggregateAttempts_(rows);
  const views = loadUserViews_(user.email);
  const learning = buildLearningState_(user, teams, meta, agg.byQuiz, views);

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
    gaps: gapSummaryForUser_(user)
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

  return {
    email: user.email,
    items: agg.items,
    attempted: agg.items.length,
    passed: agg.passedCount,
    attempts: rows.length,
    quizzes: learning.quizzes,
    path: learning.items,
    pathTotal: learning.total,
    pathDone: learning.done,
    pathPercent: learning.percent,
    usingDefaultPath: learning.usingDefault,
    gaps: gapSummaryForUser_(user),
    profile: profile
  };
}
