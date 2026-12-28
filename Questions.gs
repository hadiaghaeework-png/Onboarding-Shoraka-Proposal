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

  return {
    settings: settings,
    queue: {
      items: jobs,
      summary: queueSummary,
      cooldownUntil: cooldownUntil,
      maxAttempts: AI_MAX_ATTEMPTS,
      maxPending: AI_MAX_PENDING_JOBS
    },
    questions: { items: questions, summary: qSummary },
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
    throw new Error('ساخت زمان‌بند ممکن نشد. در Apps Script منوی Triggers یک زمان‌بند برای تابع processAiQueue با فاصله ۵ دقیقه بسازید.');
  }
  return { ok: true, settings: getAiSettingsPayload_() };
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
  if (!claimed) return { ok: true, processed: false, reason: 'empty', message: 'کاری در صف نیست.' };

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
