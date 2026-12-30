/*******************************************************
 * آکادمی یادگیری بیمه‌بازار | صف سوال‌سازی و تأیید سوال‌ها
 *
 * صف در برگ AIQueue و سوال‌ها در برگ Questions ذخیره می‌شوند.
 * هر اجرا از processAiQueue فقط یک کار را برمی‌دارد و فقط یک درخواست به Gemini می‌فرستد.
 * سوال ساخته‌شده اول «در انتظار تأیید» است و فقط سوال «تأییدشده» در آزمون کارشناس می‌آید.
 *******************************************************/

const AI_QUEUE_PENDING = 'pending';
const AI_QUEUE_RUNNING = 'running';
const AI_QUEUE_READY = 'ready';
const AI_QUEUE_ERROR = 'error';

const QUESTION_PENDING = 'pending_review';
const QUESTION_APPROVED = 'approved';
const QUESTION_REJECTED = 'rejected';

const AI_DEFAULT_QUESTION_COUNT = 5;
const AI_MAX_QUESTION_COUNT = 10;
const AI_MAX_ATTEMPTS = 5;
const AI_MAX_PENDING_JOBS = 10;
const AI_STALE_RUNNING_MS = 15 * 60 * 1000;
const AI_COOLDOWN_PROP = 'GEMINI_COOLDOWN_UNTIL';

let _aiApprovedMemo = null;

function aiNowIso_() { return new Date().toISOString(); }

function aiQueueSheet_() {
  const cfg = getConfig_();
  return ensureSheet_(cfg.AI_QUEUE_SHEET, AI_QUEUE_HEADERS);
}

function questionsSheet_() {
  const cfg = getConfig_();
  return ensureSheet_(cfg.QUESTIONS_SHEET, QUESTION_HEADERS);
}

function queueRowToJob_(row) {
  return {
    jobId: String(row[0] || '').trim(),
    itemId: String(row[1] || '').trim(),
    itemName: cleanText_(row[2], 200),
    status: String(row[3] || '').trim().toLowerCase(),
    questionCount: Number(row[4]) || 0,
    resultCount: Number(row[5]) || 0,
    attempts: Number(row[6]) || 0,
    requestedBy: String(row[7] || '').trim(),
    requestedAt: toIso_(row[8]),
    startedAt: toIso_(row[9]),
    finishedAt: toIso_(row[10]),
    nextAttemptAt: toIso_(row[11]),
    model: String(row[12] || '').trim(),
    error: String(row[13] || '')
  };
}

function jobToQueueRow_(job) {
  return [
    job.jobId, job.itemId, job.itemName, job.status, job.questionCount, job.resultCount,
    job.attempts, job.requestedBy, job.requestedAt, job.startedAt, job.finishedAt,
    job.nextAttemptAt, job.model, job.error
  ];
}

function readAiQueue_() {
  const sheet = aiQueueSheet_();
  const rows = sheet.getDataRange().getValues();
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const job = queueRowToJob_(rows[i]);
    if (job.jobId) out.push(job);
  }
  return out;
}

function findAiQueueRow_(sheet, jobId) {
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === jobId) return { rowIndex: i + 1, job: queueRowToJob_(rows[i]) };
  }
  return null;
}

function updateQueueJobUnlocked_(jobId, patch) {
  const sheet = aiQueueSheet_();
  const found = findAiQueueRow_(sheet, jobId);
  if (!found) return null;
  const job = found.job;
  Object.keys(patch).forEach(function (k) { job[k] = patch[k]; });
  sheet.getRange(found.rowIndex, 1, 1, AI_QUEUE_HEADERS.length).setValues([jobToQueueRow_(job)]);
  return job;
}

function questionRowToObj_(row) {
  let options = [];
  try {
    const parsed = JSON.parse(String(row[4] || '[]'));
    if (Array.isArray(parsed)) options = parsed.map(function (o) { return String(o); });
  } catch (e) { options = []; }
  return {
    questionId: String(row[0] || '').trim(),
    itemId: String(row[1] || '').trim(),
    itemName: cleanText_(row[2], 200),
    question: String(row[3] === null || row[3] === undefined ? '' : row[3]),
    options: options,
    answerIndex: Number(row[5]),
    explanation: String(row[6] === null || row[6] === undefined ? '' : row[6]),
    source: String(row[7] === null || row[7] === undefined ? '' : row[7]),
    status: String(row[8] || '').trim().toLowerCase(),
    jobId: String(row[9] || '').trim(),
    model: String(row[10] || '').trim(),
    createdAt: toIso_(row[11]),
    updatedAt: toIso_(row[12]),
    approvedBy: String(row[13] || '').trim(),
    approvedAt: toIso_(row[14])
  };
}

function questionToRow_(q) {
  return [
    q.questionId, q.itemId, q.itemName, q.question, JSON.stringify(q.options), q.answerIndex,
    q.explanation, q.source, q.status, q.jobId, q.model, q.createdAt, q.updatedAt, q.approvedBy, q.approvedAt
  ];
}

function readQuestions_() {
  const sheet = questionsSheet_();
  const rows = sheet.getDataRange().getValues();
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const q = questionRowToObj_(rows[i]);
    if (q.questionId) out.push(q);
  }
  return out;
}

function invalidateAiQuestionCache_() {
  _aiApprovedMemo = null;
  cacheRemove_(['quizmeta_v1', 'paths_v1', 'aiapproved_v1']);
  bumpDataVersion_();
}

/* فقط سوال‌های تأییدشده برای آزمون؛ سوال در انتظار یا ردشده هرگز این‌جا نمی‌آید. */
function approvedAiQuestionsByItem_() {
  if (_aiApprovedMemo) return _aiApprovedMemo;
  const cacheKey = 'aiapproved_v1';
  const cached = cacheGetBig_(cacheKey);
  if (cached) { _aiApprovedMemo = cached; return cached; }
  const map = {};
  const sheet = questionsSheet_();
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    const q = questionRowToObj_(rows[i]);
    if (!q.questionId || q.status !== QUESTION_APPROVED || !q.itemId) continue;
    if (!q.question || q.options.length !== 4 || !isFinite(q.answerIndex) || q.answerIndex < 0 || q.answerIndex > 3) continue;
    if (!map[q.itemId]) map[q.itemId] = { itemName: q.itemName, questions: [] };
    if (q.itemName && !map[q.itemId].itemName) map[q.itemId].itemName = q.itemName;
    map[q.itemId].questions.push({
      questionId: q.questionId,
      q: q.question,
      options: q.options.slice(),
      answer: q.answerIndex,
      explanation: q.explanation,
      source: q.source,
      ai: true
    });
  }
  _aiApprovedMemo = map;
  cachePutBig_(cacheKey, map, CONFIG.CACHE_SECONDS);
  return map;
}

/* ---------------- تنظیمات هوش مصنوعی ---------------- */

function getAiData(token) {
  const user = getUserContext_(token);
  requireAdmin_(user);

  const settings = getAiSettingsPayload_();
  const jobs = readAiQueue_().sort(function (a, b) {
    return String(b.requestedAt).localeCompare(String(a.requestedAt));
  }).slice(0, 100);
  const queueSummary = { pending: 0, running: 0, ready: 0, error: 0 };
  jobs.forEach(function (j) { if (queueSummary[j.status] !== undefined) queueSummary[j.status]++; });

  const allQuestions = readQuestions_();
  const qSummary = { pending: 0, approved: 0, rejected: 0, total: allQuestions.length };
  allQuestions.forEach(function (q) {
    if (q.status === QUESTION_PENDING) qSummary.pending++;
    else if (q.status === QUESTION_APPROVED) qSummary.approved++;
    else if (q.status === QUESTION_REJECTED) qSummary.rejected++;
  });
  const questions = allQuestions.slice().sort(function (a, b) {
    return String(b.createdAt).localeCompare(String(a.createdAt));
  }).slice(0, 300);

  let cooldownUntil = '';
  try {
    const raw = Number(PropertiesService.getScriptProperties().getProperty(AI_COOLDOWN_PROP) || 0);
    if (isFinite(raw) && raw > Date.now()) cooldownUntil = new Date(raw).toISOString();
  } catch (e) { cooldownUntil = ''; }

  let missing = null;
  try { missing = buildMissingQuizLessons_(); } catch (e) { missing = { items: [], summary: { total: 0, missing: 0, withQuiz: 0, pendingReview: 0, queued: 0 }, error: (e && e.message) || '' }; }

  let reminders = null;
  try { reminders = buildReminderAdminPayload_(); }
  catch (e) {
    reminders = {
      settings: { enabled: true, intervalDays: 3, useGemini: false, geminiAvailable: false },
      history: [], totalHistory: 0, summary: { total: 0, sentLast7Days: 0, unread: 0, lastSentAt: '' },
      triggerInstalled: false, triggerError: (e && e.message) || '', lastRunAt: '', lastRunSummary: null
    };
  }

  return {
    settings: settings,
    reminders: reminders,
    queue: {
      items: jobs,
      summary: queueSummary,
      cooldownUntil: cooldownUntil,
      maxAttempts: AI_MAX_ATTEMPTS,
      maxPending: AI_MAX_PENDING_JOBS,
      maxBulk: AI_MAX_BULK_JOBS
    },
    questions: { items: questions, summary: qSummary },
    missing: missing,
    questionCountDefault: AI_DEFAULT_QUESTION_COUNT,
    questionCountMax: AI_MAX_QUESTION_COUNT
  };
}

function saveAiSettings(token, payload) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  if (!payload || typeof payload !== 'object') throw new Error('تنظیمات هوش مصنوعی معتبر نیست.');

  const props = PropertiesService.getScriptProperties();
  let model = '';
  if (payload.model !== undefined && payload.model !== null && String(payload.model).trim() !== '') {
    model = String(payload.model).trim();
    if (!GEMINI_MODELS.some(function (m) { return m.id === model; })) throw new Error('مدل انتخاب‌شده معتبر نیست.');
  }
  const keyInput = String(payload.apiKey === undefined || payload.apiKey === null ? '' : payload.apiKey).trim();
  let validKey = '';
  if (keyInput) validKey = validateGeminiKey_(keyInput);

  if (validKey) props.setProperty('GEMINI_API_KEY', validKey);
  else if (payload.clearKey === true) props.deleteProperty('GEMINI_API_KEY');
  if (model) props.setProperty('GEMINI_MODEL', model);

  return { ok: true, settings: getAiSettingsPayload_() };
}

function installAiTrigger(token) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  const ok = ensureAiTrigger_();
  if (!ok) {
    const detail = aiTriggerError_();
    throw new Error('ساخت زمان‌بند ممکن نشد' + (detail ? ': ' + detail : '') +
      '. یک بار تابع setupAcademy را در Apps Script اجرا کنید و دسترسی ساخت زمان‌بند را تأیید کنید؛ اگر باز هم نشد، از منوی Triggers زمان‌بند Time-driven برای تابع processAiQueue با فاصله ۵ دقیقه بسازید.');
  }
  return { ok: true, settings: getAiSettingsPayload_(), message: 'زمان‌بند صف هر ۵ دقیقه ساخته شد.' };
}

/* ---------------- صف سوال‌سازی ---------------- */

function enqueueQuestionJob(token, payload) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  if (!payload || typeof payload !== 'object') throw new Error('درخواست ساخت سوال معتبر نیست.');

  const settings = getGeminiSettings_();
  if (!settings.hasKey) {
    throw new Error('کلید Gemini ثبت نشده است. ابتدا در بخش هوش مصنوعی کلید را وارد و ذخیره کنید.');
  }

  const itemId = requireId_(payload.itemId, 'محتوای درس');
  let count = parseInt(payload.count, 10);
  if (!isFinite(count)) count = AI_DEFAULT_QUESTION_COUNT;
  if (count < 1 || count > AI_MAX_QUESTION_COUNT) throw new Error('تعداد سوال باید بین ۱ تا ۱۰ باشد.');

  const team = findTeamOfItem_(itemId, allTeamFolders_());
  if (!team) throw new Error('محتوای انتخاب‌شده در پوشه‌های تیم‌ها پیدا نشد. ابتدا محتوا را در درایو قرار دهید.');

  let itemName = '';
  try { itemName = cleanText_(driveGetMeta_(itemId).name, 200); } catch (e) { itemName = cleanText_(payload.itemName, 200); }
  if (!itemName) itemName = 'درس بدون نام';

  const job = {
    jobId: '',
    itemId: itemId,
    itemName: itemName,
    status: AI_QUEUE_PENDING,
    questionCount: count,
    resultCount: 0,
    attempts: 0,
    requestedBy: user.username,
    requestedAt: aiNowIso_(),
    startedAt: '',
    finishedAt: '',
    nextAttemptAt: '',
    model: settings.model,
    error: ''
  };

  withLock_(function () {
    const sheet = aiQueueSheet_();
    const rows = sheet.getDataRange().getValues();
    const existingIds = {};
    let activeTotal = 0;
    for (let i = 1; i < rows.length; i++) {
      const j = queueRowToJob_(rows[i]);
      if (!j.jobId) continue;
      existingIds[j.jobId] = true;
      if (j.status === AI_QUEUE_PENDING || j.status === AI_QUEUE_RUNNING) {
        activeTotal++;
        if (j.itemId === itemId) {
          throw new Error('برای این درس از قبل یک کار در صف یا در حال ساخت وجود دارد. تا تمام‌شدن آن صبر کنید.');
        }
      }
    }
    if (activeTotal >= AI_MAX_PENDING_JOBS) {
      throw new Error('صف ساخت سوال پر است (حداکثر ۱۰ کار در انتظار یا در حال ساخت). کمی بعد دوباره تلاش کنید.');
    }
    let id = '';
    do {
      id = 'j-' + String(Utilities.getUuid()).replace(/-/g, '').slice(0, 10);
    } while (existingIds[id]);
    job.jobId = id;
    sheet.appendRow(jobToQueueRow_(job));
  });

  return { ok: true, job: job };
}


/* ---------------- درس‌های بی‌آزمون و صف گروهی ---------------- */

const AI_MAX_BULK_JOBS = 200;

/* درس‌هایی که آزمون فعال پایه یا سوال تأییدشده هوش مصنوعی ندارند. */
function buildMissingQuizLessons_() {
  const teams = allTeamFolders_();
  const quizMap = {};
  listQuizzesRaw_().forEach(function (q) { quizMap[q.itemId] = q; });
  const approved = approvedAiQuestionsByItem_();
  const allQuestions = readQuestions_();
  const pendingByItem = {};
  allQuestions.forEach(function (q) {
    if (q.status === QUESTION_PENDING && q.itemId) pendingByItem[q.itemId] = (pendingByItem[q.itemId] || 0) + 1;
  });
  const activeJobs = {};
  readAiQueue_().forEach(function (j) {
    if ((j.status === AI_QUEUE_PENDING || j.status === AI_QUEUE_RUNNING) && j.itemId) activeJobs[j.itemId] = j;
  });

  const items = [];
  const seen = {};
  let total = 0;
  let withQuiz = 0;
  teams.forEach(function (team) {
    const out = [];
    try { collectFiles_(team.id, '', out, 0); } catch (e) { /* پوشه خوانده نشد */ }
    out.forEach(function (f) {
      if (!f.id || seen[f.id]) return;
      seen[f.id] = true;
      total++;
      const base = quizMap[f.id];
      const hasBase = !!(base && base.active && base.questionCount > 0);
      const aiCount = approved[f.id] ? approved[f.id].questions.length : 0;
      const hasQuiz = hasBase || aiCount > 0;
      if (hasQuiz) { withQuiz++; return; }
      const job = activeJobs[f.id] || null;
      items.push({
        itemId: f.id,
        itemName: cleanText_(f.name, 200),
        path: f.path || f.name,
        teamKey: team.key,
        teamName: team.name,
        baseQuestionCount: base ? base.questionCount : 0,
        baseActive: !!(base && base.active),
        aiApprovedCount: aiCount,
        aiPendingCount: pendingByItem[f.id] || 0,
        jobStatus: job ? job.status : '',
        jobId: job ? job.jobId : '',
        jobAttempts: job ? job.attempts : 0
      });
    });
  });
  items.sort(function (a, b) {
    if (a.teamName !== b.teamName) return String(a.teamName).localeCompare(String(b.teamName), 'fa');
    return String(a.path).localeCompare(String(b.path), 'fa');
  });
  items.forEach(function (it) { if (it.jobStatus) { /* فعال */ } });

  const pendingReview = items.filter(function (it) { return it.aiPendingCount > 0; }).length;
  const queued = items.filter(function (it) { return !!it.jobStatus; }).length;
  return {
    items: items,
    summary: {
      total: total,
      missing: items.length,
      withQuiz: withQuiz,
      pendingReview: pendingReview,
      queued: queued
    }
  };
}

function getMissingQuizLessons(token) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  return { ok: true, missing: buildMissingQuizLessons_() };
}

function enqueueMissingQuizJobs(token, payload) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  const p = payload || {};
  const settings = getGeminiSettings_();
  if (!settings.hasKey) {
    throw new Error('کلید Gemini ثبت نشده است. ابتدا در بخش هوش مصنوعی کلید را وارد و ذخیره کنید.');
  }
  let count = parseInt(p.count, 10);
  if (!isFinite(count)) count = AI_DEFAULT_QUESTION_COUNT;
  if (count < 1 || count > AI_MAX_QUESTION_COUNT) throw new Error('تعداد سوال باید بین ۱ تا ۱۰ باشد.');

  const missing = buildMissingQuizLessons_();
  let candidates = [];
  if (p.all === true || p.all === 'true' || p.all === 1) {
    candidates = missing.items.slice();
  } else {
    const wanted = Array.isArray(p.itemIds) ? p.itemIds.map(function (x) { return String(x || '').trim(); }).filter(Boolean) : [];
    if (!wanted.length) throw new Error('هیچ درسی انتخاب نشده است.');
    const byId = {};
    missing.items.forEach(function (it) { byId[it.itemId] = it; });
    const unknown = wanted.filter(function (id) { return !byId[id]; });
    if (unknown.length) throw new Error('برخی درس‌های انتخاب‌شده پیدا نشدند یا اکنون آزمون تأییدشده دارند. فهرست را تازه کنید.');
    const seen = {};
    wanted.forEach(function (id) { if (!seen[id]) { seen[id] = true; candidates.push(byId[id]); } });
  }
  const skipped = [];
  candidates = candidates.filter(function (it) {
    if (it.jobStatus) { skipped.push({ itemId: it.itemId, itemName: it.itemName, reason: 'active_job' }); return false; }
    return true;
  });
  if (!candidates.length) {
    return { ok: true, queued: 0, jobs: [], skipped: skipped, capped: false, message: 'درسی برای صف ساخت سوال باقی نمانده است.' };
  }

  const jobs = [];
  let capped = false;
  withLock_(function () {
    const sheet = aiQueueSheet_();
    const rows = sheet.getDataRange().getValues();
    const existingIds = {};
    const activeItems = {};
    let activeTotal = 0;
    for (let i = 1; i < rows.length; i++) {
      const j = queueRowToJob_(rows[i]);
      if (!j.jobId) continue;
      existingIds[j.jobId] = true;
      if (j.status === AI_QUEUE_PENDING || j.status === AI_QUEUE_RUNNING) {
        activeTotal++;
        if (j.itemId) activeItems[j.itemId] = true;
      }
    }
    const nowIso = aiNowIso_();
    const newRows = [];
    candidates.forEach(function (it) {
      if (activeItems[it.itemId]) { skipped.push({ itemId: it.itemId, itemName: it.itemName, reason: 'active_job' }); return; }
      if (activeTotal >= AI_MAX_BULK_JOBS) { capped = true; return; }
      let id = '';
      do {
        id = 'j-' + String(Utilities.getUuid()).replace(/-/g, '').slice(0, 10);
      } while (existingIds[id]);
      existingIds[id] = true;
      activeItems[it.itemId] = true;
      activeTotal++;
      const job = {
        jobId: id, itemId: it.itemId, itemName: it.itemName, status: AI_QUEUE_PENDING,
        questionCount: count, resultCount: 0, attempts: 0, requestedBy: user.username,
        requestedAt: nowIso, startedAt: '', finishedAt: '', nextAttemptAt: '',
        model: settings.model, error: ''
      };
      jobs.push(job);
      newRows.push(jobToQueueRow_(job));
    });
    if (newRows.length) {
      const start = Math.max(sheet.getLastRow(), 1) + 1;
      sheet.getRange(start, 1, newRows.length, AI_QUEUE_HEADERS.length).setValues(newRows);
    }
  });

  return {
    ok: true,
    queued: jobs.length,
    jobs: jobs,
    skipped: skipped,
    capped: capped,
    maxBulk: AI_MAX_BULK_JOBS,
    message: jobs.length
      ? ('برای ' + jobs.length + ' درس کار ساخت سوال در صف ثبت شد. هر اجرا یک درس را به Gemini می‌فرستد.')
      : 'کاری جدیدی در صف ثبت نشد.'
  };
}

function retryQuestionJob(token, jobId) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  const id = String(jobId || '').trim();
  if (!id) throw new Error('شناسه کار معتبر نیست.');
  const settings = getGeminiSettings_();
  let updated = null;
  withLock_(function () {
    const sheet = aiQueueSheet_();
    const found = findAiQueueRow_(sheet, id);
    if (!found) throw new Error('کار صف پیدا نشد.');
    if (found.job.status === AI_QUEUE_RUNNING) throw new Error('این کار همین حالا در حال ساخت است.');
    updated = updateQueueJobUnlocked_(id, {
      status: AI_QUEUE_PENDING,
      resultCount: 0,
      attempts: 0,
      startedAt: '',
      finishedAt: '',
      nextAttemptAt: '',
      model: settings.model,
      error: ''
    });
  });
  return { ok: true, job: updated };
}

/* ---------------- پردازش صف (زمان‌بند یا دکمه مدیر) ---------------- */

function processAiQueue() {
  try {
    return processAiQueueCore_();
  } catch (e) {
    logServerError_('processAiQueue', e);
    return { ok: false, processed: false, reason: 'error', message: (e && e.message) || 'پردازش صف ساخت سوال ناموفق بود.' };
  }
}

function runAiQueueNow(token) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  const settings = getGeminiSettings_();
  if (!settings.hasKey) {
    throw new Error('کلید Gemini ثبت نشده است. ابتدا در بخش هوش مصنوعی کلید را وارد و ذخیره کنید.');
  }
  return processAiQueueCore_();
}

function processAiQueueCore_() {
  const cfg = getConfig_();
  if (!cfg.SPREADSHEET_ID) return { ok: true, processed: false, reason: 'not_ready', message: 'راه‌اندازی اولیه انجام نشده است.' };

  const settings = getGeminiSettings_();
  if (!settings.hasKey) {
    return { ok: true, processed: false, reason: 'no_key', message: 'کلید Gemini ثبت نشده است. مدیر در بخش مدیریت → هوش مصنوعی کلید را وارد کند.' };
  }

  const props = PropertiesService.getScriptProperties();
  const now = Date.now();
  const cooldownRaw = Number(props.getProperty(AI_COOLDOWN_PROP) || 0);
  if (isFinite(cooldownRaw) && cooldownRaw > now) {
    return {
      ok: true, processed: false, reason: 'cooldown',
      nextAttemptAt: new Date(cooldownRaw).toISOString(),
      message: 'محدودیت Gemini فعال است؛ پردازش صف بعد از زمان اعلام‌شده ادامه پیدا می‌کند.'
    };
  }

  let claimed = null;
  try {
    claimed = withLock_(function () { return claimNextAiJob_(settings, now); });
  } catch (e) {
    logServerError_('processAiQueue claim', e);
    return { ok: false, processed: false, reason: 'locked', message: 'سامانه مشغول است؛ در اجرای بعدی صف پردازش می‌شود.' };
  }
  if (!claimed) {
    const review = processTeamReviewCore_(settings);
    if (review && review.processed) return review;
    return { ok: true, processed: false, reason: 'empty', message: 'کاری در صف نیست.' };
  }

  return executeClaimedAiJob_(claimed, settings);
}

function claimNextAiJob_(settings, now) {
  const jobs = readAiQueue_();
  const changed = [];
  jobs.forEach(function (job) {
    if (job.status !== AI_QUEUE_RUNNING) return;
    const started = Date.parse(job.startedAt);
    if (!isFinite(started) || now - started <= AI_STALE_RUNNING_MS) return;
    if (job.attempts >= AI_MAX_ATTEMPTS) {
      const patch = {
        status: AI_QUEUE_ERROR, finishedAt: new Date(now).toISOString(), nextAttemptAt: '',
        error: 'اجرای قبلی نیمه‌کاره ماند و تعداد تلاش‌ها به سقف رسید. دوباره تلاش کنید.'
      };
      Object.keys(patch).forEach(function (k) { job[k] = patch[k]; });
      changed.push({ jobId: job.jobId, patch: patch });
    } else {
      const patch = {
        status: AI_QUEUE_PENDING, startedAt: '', nextAttemptAt: '',
        error: 'اجرای قبلی نیمه‌کاره ماند؛ دوباره در صف قرار گرفت.'
      };
      Object.keys(patch).forEach(function (k) { job[k] = patch[k]; });
      changed.push({ jobId: job.jobId, patch: patch });
    }
  });
  changed.forEach(function (c) { updateQueueJobUnlocked_(c.jobId, c.patch); });

  const pending = jobs.filter(function (j) {
    if (j.status !== AI_QUEUE_PENDING) return false;
    if (!j.nextAttemptAt) return true;
    const at = Date.parse(j.nextAttemptAt);
    return !isFinite(at) || at <= now;
  }).sort(function (a, b) { return String(a.requestedAt).localeCompare(String(b.requestedAt)); });

  if (!pending.length) return null;
  const chosen = pending[0];
  const startedAt = new Date(now).toISOString();
  return updateQueueJobUnlocked_(chosen.jobId, {
    status: AI_QUEUE_RUNNING,
    startedAt: startedAt,
    finishedAt: '',
    nextAttemptAt: '',
    attempts: (Number(chosen.attempts) || 0) + 1,
    model: settings.model,
    error: ''
  });
}

function aiQuestionId_(existing) {
  let id = '';
  do {
    id = 'q-' + String(Utilities.getUuid()).replace(/-/g, '').slice(0, 10);
  } while (existing[id]);
  return id;
}

function executeClaimedAiJob_(job, settings) {
  try {
    const lesson = extractLessonContent_(job.itemId);
    const count = Number(job.questionCount) || AI_DEFAULT_QUESTION_COUNT;
    const prompt = buildQuestionPrompt_(lesson, count);
    const raw = callGeminiGenerate_(prompt, settings.model, settings.key);
    const parsed = parseAiQuestionsJson_(raw);
    const valid = validateAiQuestions_(parsed, count, count);

    const nowIso = aiNowIso_();
    const existingQuestions = readQuestions_();
    const existingIds = {};
    existingQuestions.forEach(function (q) { existingIds[q.questionId] = true; });

    const rows = valid.map(function (q) {
      const qid = aiQuestionId_(existingIds);
      existingIds[qid] = true;
      const sourceText = q.source ? (lesson.fileName + ' — ' + q.source) : lesson.fileName;
      return questionToRow_({
        questionId: qid,
        itemId: job.itemId,
        itemName: job.itemName,
        question: q.question,
        options: q.options,
        answerIndex: q.answerIndex,
        explanation: q.explanation,
        source: cleanText_(sourceText, 300),
        status: QUESTION_PENDING,
        jobId: job.jobId,
        model: settings.model,
        createdAt: nowIso,
        updatedAt: nowIso,
        approvedBy: '',
        approvedAt: ''
      });
    });

    withLock_(function () {
      const sheet = questionsSheet_();
      rows.forEach(function (row) { sheet.appendRow(row); });
      updateQueueJobUnlocked_(job.jobId, {
        status: AI_QUEUE_READY,
        resultCount: rows.length,
        finishedAt: nowIso,
        nextAttemptAt: '',
        model: settings.model,
        error: ''
      });
    });

    return {
      ok: true, processed: true, jobId: job.jobId, status: AI_QUEUE_READY, count: rows.length,
      message: rows.length + ' سوال ساخته شد و در انتظار تأیید مدیر است.'
    };
  } catch (err) {
    return handleAiJobFailure_(job, err, settings);
  }
}

function handleAiJobFailure_(job, err, settings) {
  const kind = (err && err.aiKind) || 'permanent';
  const message = (err && err.message) ? err.message : 'ساخت سوال ناموفق بود.';
  logServerError_('executeClaimedAiJob_', err);

  if (kind === 'rate_limit' || kind === 'transient') {
    const attempts = Number(job.attempts) || 1;
    if (attempts >= AI_MAX_ATTEMPTS) {
      const final = message + ' بعد از ' + attempts + ' تلاش متوقف شد؛ دوباره دستی تلاش کنید.';
      withLock_(function () {
        updateQueueJobUnlocked_(job.jobId, {
          status: AI_QUEUE_ERROR, finishedAt: new Date().toISOString(), nextAttemptAt: '',
          model: settings.model, error: final
        });
      });
      return { ok: false, processed: true, jobId: job.jobId, status: AI_QUEUE_ERROR, error: final, message: final };
    }

    let minutes = kind === 'rate_limit' ? 15 : 5;
    if (kind === 'rate_limit' && err.retryAfterSeconds > 0) minutes = Math.ceil(err.retryAfterSeconds / 60);
    minutes = Math.min(60, minutes * Math.pow(2, attempts - 1));
    const nextMs = Date.now() + minutes * 60000;
    const nextIso = new Date(nextMs).toISOString();
    const waitMsg = kind === 'rate_limit'
      ? 'محدودیت تعداد درخواست Gemini (خطای 429). این کار در صف می‌ماند و تلاش بعدی خودکار است.'
      : message + ' تلاش بعدی خودکار است.';

    withLock_(function () {
      updateQueueJobUnlocked_(job.jobId, {
        status: AI_QUEUE_PENDING, nextAttemptAt: nextIso, model: settings.model, error: waitMsg
      });
      if (kind === 'rate_limit') {
        try { PropertiesService.getScriptProperties().setProperty(AI_COOLDOWN_PROP, String(nextMs)); } catch (e) { /* بی‌اثر */ }
      }
    });
    return {
      ok: true, processed: true, jobId: job.jobId, status: AI_QUEUE_PENDING,
      nextAttemptAt: nextIso, error: waitMsg, message: waitMsg
    };
  }

  withLock_(function () {
    updateQueueJobUnlocked_(job.jobId, {
      status: AI_QUEUE_ERROR, finishedAt: new Date().toISOString(), nextAttemptAt: '',
      model: settings.model, error: cleanText_(message, 800)
    });
  });
  return { ok: false, processed: true, jobId: job.jobId, status: AI_QUEUE_ERROR, error: message, message: message };
}

/* ---------------- بررسی کل دیتای تیم با هوش مصنوعی (صف و کش) ---------------- */

function teamReviewsSheet_() {
  const cfg = getConfig_();
  return ensureSheet_(cfg.TEAM_REVIEWS_SHEET, TEAM_REVIEW_HEADERS);
}

function teamReviewRowToObj_(row) {
  let result = null;
  try { result = row[3] ? JSON.parse(row[3]) : null; } catch (e) { result = null; }
  return {
    reviewId: String(row[0] || '').trim(), teamKey: String(row[1] || '').trim(),
    status: String(row[2] || '').trim(), result: result, summary: cleanText_(row[4], 400),
    error: cleanText_(row[5], 800), requestedBy: String(row[6] || ''),
    requestedAt: toIso_(row[7]), startedAt: toIso_(row[8]), finishedAt: toIso_(row[9]),
    model: String(row[10] || ''), dataVersion: String(row[11] || '')
  };
}

function readTeamReviews_() {
  const sheet = teamReviewsSheet_();
  const out = [];
  if (sheet && sheet.getLastRow() > 1) {
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (!String(rows[i][0] || '').trim()) continue;
      out.push(teamReviewRowToObj_(rows[i]));
    }
  }
  return out;
}

function pubTeamReview_(r) {
  if (!r) return null;
  return {
    reviewId: r.reviewId, teamKey: r.teamKey, status: r.status, result: r.result,
    summary: r.summary, error: r.error, requestedBy: r.requestedBy,
    requestedAt: r.requestedAt, startedAt: r.startedAt, finishedAt: r.finishedAt,
    model: r.model, cached: r.status === AI_QUEUE_READY && r.dataVersion === progressVersion_()
  };
}

function teamReviewAccess_(user, teamKey) {
  const key = String(teamKey || '').trim().toLowerCase();
  if (teamKeys_().indexOf(key) === -1) throw new Error('تیم معتبر نیست.');
  if (user.role === 'admin') return key;
  if (user.role === 'team_manager' && (user.teams || []).indexOf(key) !== -1) return key;
  throw new Error('شما اجازه بررسی این تیم را ندارید.');
}

function getTeamReview(token, teamKey) {
  const user = getUserContext_(token);
  const key = teamReviewAccess_(user, teamKey);
  const list = readTeamReviews_().filter(function (r) { return r.teamKey === key; });
  list.sort(function (a, b) { return String(b.requestedAt).localeCompare(String(a.requestedAt)); });
  return { job: pubTeamReview_(list[0] || null) };
}

function enqueueTeamReview(token, teamKey) {
  const user = getUserContext_(token);
  const key = teamReviewAccess_(user, teamKey);
  const settings = getGeminiSettings_();
  if (!settings.hasKey) throw new Error('کلید Gemini ثبت نشده است. ابتدا در بخش هوش مصنوعی کلید را وارد و ذخیره کنید.');
  const ver = progressVersion_();
  const existing = readTeamReviews_().filter(function (r) { return r.teamKey === key; });
  existing.sort(function (a, b) { return String(b.requestedAt).localeCompare(String(a.requestedAt)); });
  const latest = existing[0] || null;
  if (latest && latest.status === AI_QUEUE_READY && latest.dataVersion === ver) {
    return { ok: true, cached: true, processed: false, job: pubTeamReview_(latest) };
  }
  if (latest && (latest.status === AI_QUEUE_PENDING || latest.status === AI_QUEUE_RUNNING)) {
    return { ok: true, cached: false, processed: false, job: pubTeamReview_(latest) };
  }
  const now = new Date().toISOString();
  const row = [newId_('tr-'), key, AI_QUEUE_PENDING, '', '', '', user.username, now, '', '', settings.model, ver];
  withLock_(function () {
    const sheet = teamReviewsSheet_();
    sheet.appendRow(row);
  });
  return { ok: true, cached: false, processed: false, job: pubTeamReview_(teamReviewRowToObj_(row)) };
}

function buildTeamReviewInput_(teamKey) {
  const users = loadUsers_();
  const teamCfg = findTeamByKey_(teamKey);
  const rows = loadAllExamHistoryRows_().filter(function (r) { return (r.teamKeys || []).indexOf(teamKey) !== -1; });
  const gaps = loadGapRowsCached_().filter(function (g) { return g.teamKey === teamKey; });
  const pendingGapsByEmail = {};
  gaps.forEach(function (g) { if (g.status === GAP_PENDING) pendingGapsByEmail[userKey_(g.email)] = (pendingGapsByEmail[userKey_(g.email)] || 0) + 1; });
  const byUser = {};
  Object.keys(users).forEach(function (k) {
    const u = users[k];
    if (!u || u.role !== 'learner' || (u.teams || []).indexOf(teamKey) === -1) return;
    byUser[userKey_(u.email)] = { name: u.name || u.fullName || u.username, attempts: 0, sum: 0, best: 0, last: 0, lastAt: '', passed: 0 };
  });
  rows.forEach(function (r) {
    const k = userKey_(r.email);
    if (!byUser[k]) byUser[k] = { name: r.name || r.email, attempts: 0, sum: 0, best: 0, last: 0, lastAt: '', passed: 0 };
    const x = byUser[k];
    x.attempts++; x.sum += r.score; if (r.score > x.best) x.best = r.score; if (r.passed) x.passed++;
    if (!x.lastAt || r.at > x.lastAt) { x.lastAt = r.at; x.last = r.score; }
  });
  const experts = Object.keys(byUser).map(function (k) {
    const x = byUser[k];
    return { name: x.name, attempts: x.attempts, avg: x.attempts ? Math.round(x.sum / x.attempts) : 0, best: x.best, last: x.last, passedRate: x.attempts ? Math.round((x.passed / x.attempts) * 100) : 0, pendingGaps: pendingGapsByEmail[k] || 0 };
  });
  const totalAttempts = rows.length;
  const avgAll = totalAttempts ? Math.round(rows.reduce(function (s, r) { return s + r.score; }, 0) / totalAttempts) : 0;
  const passedAll = rows.filter(function (r) { return r.passed; }).length;
  return {
    teamKey: teamKey, teamName: teamCfg ? teamCfg.name : teamKey,
    generatedAt: new Date().toISOString(),
    totals: { experts: experts.length, attempts: totalAttempts, avg: avgAll, passRate: totalAttempts ? Math.round((passedAll / totalAttempts) * 100) : 0, pendingGaps: gaps.filter(function (g) { return g.status === GAP_PENDING; }).length },
    experts: experts,
    recentExams: rows.slice(0, 30).map(function (r) { return { name: r.name, exam: r.examTitle, score: r.score, passed: r.passed, period: r.period }; })
  };
}

function buildTeamReviewPrompt_(input) {
  return [
    'تو دستیار تحلیل عملکرد آموزشی تیم فروش بیمه هستی.',
    'فقط بر اساس خلاصه داده زیر تحلیل کن و از دانش بیرونی یا حدس استفاده نکن.',
    'خروجی فقط JSON معتبر با کلیدهای score (عدد ۰ تا ۱۰۰)، summary (دو تا سه جمله فارسی)، strengths (آرایه حداکثر ۵ مورد)، risks (آرایه حداکثر ۵ مورد) و recommendations (آرایه حداکثر ۵ پیشنهاد عملی) باشد.',
    'نمره تیم را از میانگین نمرات آزمون‌ها، نرخ قبولی و بخش‌های دیده‌نشده تخمین بزن.',
    '',
    'خلاصه داده تیم:',
    JSON.stringify(input)
  ].join('\n');
}

function validateTeamReviewResult_(parsed) {
  if (!parsed || typeof parsed !== 'object') throw aiError_('خروجی بررسی تیم ساختار درست ندارد.', 'output');
  const score = Number(parsed.score);
  if (!isFinite(score) || score < 0 || score > 100) throw aiError_('نمره خروجی هوش مصنوعی باید بین ۰ تا ۱۰۰ باشد.', 'output');
  const summary = cleanText_(parsed.summary, 2000);
  if (!summary) throw aiError_('خلاصه خروجی هوش مصنوعی خالی است.', 'output');
  function arr(x) { return Array.isArray(x) ? x.map(function (v) { return cleanText_(v, 300); }).filter(function (v) { return !!v; }).slice(0, 5) : []; }
  return { score: Math.round(score), summary: summary, strengths: arr(parsed.strengths), risks: arr(parsed.risks), recommendations: arr(parsed.recommendations) };
}

function parseTeamReviewJson_(raw) {
  let s = String(raw === null || raw === undefined ? '' : raw).trim();
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start === -1 || end <= start) throw aiError_('خروجی هوش مصنوعی JSON معتبر نبود.', 'output');
  try { return JSON.parse(s.slice(start, end + 1)); }
  catch (e) { throw aiError_('خروجی هوش مصنوعی JSON معتبر نبود و خوانده نشد.', 'output'); }
}

function updateTeamReviewRow_(reviewId, patch) {
  withLock_(function () {
    const sheet = teamReviewsSheet_();
    if (!sheet || sheet.getLastRow() < 2) throw new Error('درخواست بررسی تیم پیدا نشد.');
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0] || '').trim() !== reviewId) continue;
      const old = teamReviewRowToObj_(rows[i]);
      const next = patch || {};
      const obj = {
        reviewId: old.reviewId, teamKey: old.teamKey,
        status: next.status !== undefined ? next.status : old.status,
        result: next.result !== undefined ? next.result : old.result,
        summary: next.summary !== undefined ? next.summary : old.summary,
        error: next.error !== undefined ? next.error : old.error,
        requestedBy: old.requestedBy, requestedAt: old.requestedAt,
        startedAt: next.startedAt !== undefined ? next.startedAt : old.startedAt,
        finishedAt: next.finishedAt !== undefined ? next.finishedAt : old.finishedAt,
        model: next.model !== undefined ? next.model : old.model,
        dataVersion: old.dataVersion
      };
      const row = [obj.reviewId, obj.teamKey, obj.status, obj.result ? JSON.stringify(obj.result) : '', obj.summary, obj.error, obj.requestedBy, obj.requestedAt ? new Date(obj.requestedAt) : '', obj.startedAt ? new Date(obj.startedAt) : '', obj.finishedAt ? new Date(obj.finishedAt) : '', obj.model, obj.dataVersion];
      sheet.getRange(i + 1, 1, 1, TEAM_REVIEW_HEADERS.length).setValues([row]);
      return;
    }
    throw new Error('درخواست بررسی تیم پیدا نشد.');
  });
}

function processTeamReviewCore_(settings) {
  let claimed = null;
  try {
    const list = readTeamReviews_().filter(function (r) { return r.status === AI_QUEUE_PENDING; });
    if (list.length) {
      list.sort(function (a, b) { return String(a.requestedAt).localeCompare(String(b.requestedAt)); });
      claimed = list[0];
    }
  } catch (e) { claimed = null; }
  if (!claimed) return { ok: true, processed: false, reason: 'empty', message: 'کاری در صف نیست.' };
  try {
    updateTeamReviewRow_(claimed.reviewId, { status: AI_QUEUE_RUNNING, startedAt: new Date().toISOString(), finishedAt: '', error: '', model: settings.model });
    claimed.status = AI_QUEUE_RUNNING;
  } catch (e) {
    return { ok: true, processed: false, reason: 'locked', message: 'سامانه مشغول است؛ در اجرای بعدی صف پردازش می‌شود.' };
  }
  try {
    const input = buildTeamReviewInput_(claimed.teamKey);
    const raw = callGeminiGenerate_(buildTeamReviewPrompt_(input), settings.model, settings.key);
    const result = validateTeamReviewResult_(parseTeamReviewJson_(raw));
    updateTeamReviewRow_(claimed.reviewId, { status: AI_QUEUE_READY, result: result, summary: result.summary, finishedAt: new Date().toISOString(), error: '' });
    return { ok: true, processed: true, type: 'team_review', jobId: claimed.reviewId, status: AI_QUEUE_READY, review: pubTeamReview_(teamReviewRowToObj_([claimed.reviewId, claimed.teamKey, AI_QUEUE_READY, JSON.stringify(result), result.summary, '', claimed.requestedBy, claimed.requestedAt, claimed.startedAt, new Date().toISOString(), settings.model, claimed.dataVersion])) };
  } catch (e) {
    const msg = (e && e.message) || 'بررسی تیم با هوش مصنوعی ناموفق بود.';
    try { updateTeamReviewRow_(claimed.reviewId, { status: AI_QUEUE_ERROR, error: cleanText_(msg, 800), finishedAt: new Date().toISOString() }); } catch (e2) { /* بی‌اثر */ }
    return { ok: false, processed: true, type: 'team_review', jobId: claimed.reviewId, status: AI_QUEUE_ERROR, error: msg, message: msg };
  }
}

/* ---------------- بررسی و ویرایش سوال‌ها ---------------- */

function reviewQuestions(token, payload) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  if (!payload || typeof payload !== 'object') throw new Error('درخواست بررسی سوال‌ها معتبر نیست.');

  const action = String(payload.action || '').trim();
  const statusMap = { approve: QUESTION_APPROVED, reject: QUESTION_REJECTED, pending: QUESTION_PENDING };
  const nextStatus = statusMap[action];
  if (!nextStatus) throw new Error('عملیات بررسی سوال معتبر نیست.');

  let ids = Array.isArray(payload.ids) ? payload.ids.slice() : (payload.id ? [payload.id] : []);
  ids = ids.map(function (x) { return String(x || '').trim(); }).filter(Boolean);
  if (!ids.length) throw new Error('حداقل یک سوال انتخاب کنید.');
  if (ids.length > 200) throw new Error('حداکثر ۲۰۰ سوال در یک بار مجاز است.');
  const wanted = {};
  ids.forEach(function (id) { wanted[id] = true; });

  const nowIso = aiNowIso_();
  const sheet = questionsSheet_();
  let updated = 0;
  withLock_(function () {
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      const q = questionRowToObj_(rows[i]);
      if (!q.questionId || !wanted[q.questionId]) continue;
      q.status = nextStatus;
      q.updatedAt = nowIso;
      if (nextStatus === QUESTION_APPROVED || nextStatus === QUESTION_REJECTED) {
        q.approvedBy = user.username;
        q.approvedAt = nowIso;
      } else {
        q.approvedBy = '';
        q.approvedAt = '';
      }
      sheet.getRange(i + 1, 1, 1, QUESTION_HEADERS.length).setValues([questionToRow_(q)]);
      updated++;
    }
  });
  if (!updated) throw new Error('سوال انتخاب‌شده پیدا نشد.');
  invalidateAiQuestionCache_();
  return { ok: true, updated: updated, status: nextStatus };
}

function saveQuestionEdit(token, payload) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  if (!payload || typeof payload !== 'object') throw new Error('داده سوال معتبر نیست.');

  const qid = String(payload.questionId || '').trim();
  if (!qid) throw new Error('شناسه سوال معتبر نیست.');
  const question = cleanText_(payload.question, 1000);
  if (!question) throw new Error('متن سوال لازم است.');
  const opts = Array.isArray(payload.options) ? payload.options.map(function (o) { return cleanText_(o, 500); }) : [];
  if (opts.length !== 4) throw new Error('سوال باید دقیقاً ۴ گزینه داشته باشد.');
  if (opts.some(function (o) { return !o; })) throw new Error('گزینه خالی مجاز نیست.');
  const seen = {};
  opts.forEach(function (o) {
    const k = o.toLowerCase();
    if (seen[k]) throw new Error('گزینه‌ها نباید تکراری باشند.');
    seen[k] = true;
  });
  const ans = Number(payload.answerIndex !== undefined ? payload.answerIndex : payload.answer);
  if (!isFinite(ans) || Math.floor(ans) !== ans || ans < 0 || ans > 3) throw new Error('گزینه درست باید یکی از ۴ گزینه باشد.');
  const explanation = cleanText_(payload.explanation, 1000);
  if (!explanation) throw new Error('توضیح کوتاه پاسخ لازم است.');
  const source = cleanText_(payload.source, 300);
  if (!source) throw new Error('منبع سوال (نام فایل و بخش) لازم است.');

  const nowIso = aiNowIso_();
  const sheet = questionsSheet_();
  let updated = null;
  withLock_(function () {
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      const q = questionRowToObj_(rows[i]);
      if (q.questionId !== qid) continue;
      q.question = question;
      q.options = opts;
      q.answerIndex = ans;
      q.explanation = explanation;
      q.source = source;
      q.updatedAt = nowIso;
      sheet.getRange(i + 1, 1, 1, QUESTION_HEADERS.length).setValues([questionToRow_(q)]);
      updated = q;
      break;
    }
  });
  if (!updated) throw new Error('سوال پیدا نشد.');
  invalidateAiQuestionCache_();
  return { ok: true, question: updated };
}
