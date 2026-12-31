/**
 * تست‌های سرور سوال‌سازی با هوش مصنوعی (Ai.gs و Questions.gs) با لایه Gemini شبیه‌سازی‌شده.
 * هیچ تماس واقعی با Gemini یا سرویس گوگل زده نمی‌شود.
 * اجرا: node --test tests/ai.test.js
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createEnv } = require('./apps-script-mock');

const AI_KEY = 'AIzaSyTestKey_1234567890abcdef';
const TEXT_LESSON = 'بیمه تکمیلی درمان هزینه بستری و ویزیت پزشک را پوشش می‌دهد و سقف تعهد سالانه دارد. برای استفاده از خدمات، مدارک پزشکی باید به شرکت بیمه ارسال شود و در سامانه ثبت گردد.';
const BASE_QUESTIONS = [
  { q: 'سوال پایه ۱', options: ['الف', 'ب', 'ج', 'د'], answer: 0 },
  { q: 'سوال پایه ۲', options: ['الف', 'ب', 'ج', 'د'], answer: 1 },
  { q: 'سوال پایه ۳', options: ['الف', 'ب', 'ج', 'د'], answer: 2 },
  { q: 'سوال پایه ۴', options: ['الف', 'ب', 'ج', 'د'], answer: 3 }
];

function aiWorld(options) {
  const env = createEnv(options);
  env.setup();
  env.addUser('sara@bimebazar.com', 'سارا', 'learner', ['account', 'mlm']);
  env.addUser('reza@bimebazar.com', 'رضا', 'learner', ['mlm']);
  env.addUser('manager@bimebazar.com', 'مدیر تیم', 'team_manager', ['account']);
  env.addQuiz('acctFile0001', 'آزمون شروع', BASE_QUESTIONS, 70, true);
  env.addQuiz('mlmFile00001', 'آزمون معرفی', BASE_QUESTIONS, 70, true);
  env.addQuiz('aiMix00001', 'آزمون ترکیبی', BASE_QUESTIONS, 70, true);
  env.setEmail('hadi@bimebazar.com');
  return env;
}

function codeOf(fn) {
  try { fn(); return null; } catch (e) { return e.message; }
}

/* موارد دیده‌نشده کارشناس فعلی را می‌بندد تا آزمون دوباره باز شود. */
function clearMyGaps(env) {
  const token = env.state.currentToken;
  const user = env.ctx.getUserContext_(token);
  env.ctx.gapSummaryForUser_(user).pending.forEach(function (g) {
    const o = env.ctx.openLessonGap(g.gapId);
    if (o.needsConfirm) env.ctx.markLessonGapViewed(g.gapId);
  });
}

function okText(text) {
  return function () {
    return { code: 200, headers: {}, body: JSON.stringify({ candidates: [{ content: { parts: [{ text: text }] } }] }) };
  };
}

function okQuestions(list) { return okText(JSON.stringify({ questions: list })); }

function sampleQuestion(i, extra) {
  return Object.assign({
    question: 'سوال هوش مصنوعی شماره ' + i + ' درباره پوشش درمان؟',
    options: ['گزینه درست ' + i, 'گزینه دوم ' + i, 'گزینه سوم ' + i, 'گزینه چهارم ' + i],
    answerIndex: 0,
    explanation: 'توضیح کوتاه سوال ' + i,
    source: 'بخش ' + i
  }, extra || {});
}

function sampleList(n) {
  const out = [];
  for (let i = 1; i <= n; i++) out.push(sampleQuestion(i));
  return out;
}

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function addDocx(env, id, name, fixture, parent, mime) {
  const bytes = fs.readFileSync(path.join(__dirname, 'fixtures', fixture));
  return env.drive.addBinaryFile(name, bytes, mime || DOCX_MIME, parent || 'mlmFolder001', id);
}

function addLesson(env, id, opt) {
  const o = opt || {};
  return env.drive.addTextFile(o.name || (id + '.txt'), o.text !== undefined ? o.text : TEXT_LESSON, o.mime || 'text/plain', o.parent || 'mlmFolder001', id);
}

function enableAi(env, model) {
  return env.ctx.saveAiSettings({ apiKey: AI_KEY, model: model || 'gemini-3.5-flash-lite' });
}

function queueRow(env, jobId) {
  const rows = env.sheet('AIQueue').getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === jobId) return { index: i + 1, job: rows[i] };
  }
  return null;
}

function patchQueue(env, jobId, col, value) {
  const f = queueRow(env, jobId);
  assert.ok(f, 'ردیف صف برای ' + jobId);
  env.sheet('AIQueue').getRange(f.index, col).setValue(value);
}

function questionRows(env) {
  return env.sheet('Questions').getDataRange().getValues().slice(1).filter(function (r) { return r[0]; });
}

function resetCooldown(env, jobId) {
  env.setProp('GEMINI_COOLDOWN_UNTIL', String(Date.now() - 1000));
  if (jobId) patchQueue(env, jobId, 12, new Date(Date.now() - 1000).toISOString());
}

/* ---------------- کلید و تنظیمات ---------------- */

test('هوش مصنوعی: نبود کلید، ساخت سوال را غیرفعال می‌کند و هیچ درخواستی نمی‌فرستد', function () {
  const env = aiWorld();
  addLesson(env, 'aiNoKey0001');
  const data = env.ctx.getAiData();
  assert.equal(data.settings.hasKey, false);
  assert.equal(data.settings.keyHint, '');
  assert.equal(data.settings.model, 'gemini-3.5-flash-lite');
  assert.equal(data.settings.models.length, 4);
  assert.equal(data.settings.triggerInstalled, true, 'زمان‌بند در setupAcademy ساخته می‌شود');

  const errEnqueue = codeOf(function () { env.ctx.enqueueQuestionJob({ itemId: 'aiNoKey0001', count: 3 }); });
  assert.match(errEnqueue, /کلید Gemini ثبت نشده/);
  assert.match(codeOf(function () { env.ctx.runAiQueueNow(); }), /کلید Gemini ثبت نشده/);

  const r = env.ctx.processAiQueue();
  assert.equal(r.processed, false);
  assert.equal(r.reason, 'no_key');
  assert.match(r.message, /کلید Gemini ثبت نشده/);
  assert.equal(env.state.urlFetches.length, 0);
  assert.equal(queueRow(env, 'x'), null);
  assert.equal(env.sheet('AIQueue').getLastRow(), 1);

  // بدون کلید، ONLY No 911: لاگ گلوبال. سپس با ذخیره کلید فعال می‌شود.
  enableAi(env);
  const after = env.ctx.getAiData();
  assert.equal(after.settings.hasKey, true);
  assert.match(after.settings.keyHint, /cdef$/);
  const job = env.ctx.enqueueQuestionJob({ itemId: 'aiNoKey0001', count: 2 });
  assert.equal(job.job.status, 'pending');
  assert.equal(job.job.model, 'gemini-3.5-flash-lite');
});

test('هوش مصنوعی: ذخیره کلید و مدل؛ کلید فقط در Script Properties می‌ماند و در شیت/پاسخ/لینک نیست', function () {
  const env = aiWorld();
  addLesson(env, 'aiKey00001');
  const bad1 = codeOf(function () { env.ctx.saveAiSettings({ apiKey: 'short', model: 'gemini-3.5-flash-lite' }); });
  assert.match(bad1, /کلید Gemini معتبر نیست/);
  const bad2 = codeOf(function () { env.ctx.saveAiSettings({ apiKey: AI_KEY, model: 'gemini-unknown' }); });
  assert.match(bad2, /مدل انتخاب‌شده معتبر نیست/);
  assert.equal(env.getProp('GEMINI_API_KEY'), undefined, 'مدل نامعتبر نباید کلید را ذخیره کند');

  const saved = enableAi(env, 'gemini-3.8-flash');
  assert.equal(saved.settings.hasKey, true);
  assert.equal(saved.settings.model, 'gemini-3.8-flash');
  assert.equal(JSON.stringify(saved).indexOf(AI_KEY), -1);
  assert.equal(env.getProp('GEMINI_API_KEY'), AI_KEY);
  assert.equal(env.getProp('GEMINI_MODEL'), 'gemini-3.8-flash');

  const data = env.ctx.getAiData();
  assert.equal(JSON.stringify(data).indexOf(AI_KEY), -1);
  assert.equal(data.settings.keyHint, '••••cdef');
  assert.equal(data.settings.keyHint.indexOf('AIza'), -1);

  env.ctx.enqueueQuestionJob({ itemId: 'aiKey00001', count: 1 });
  const run = env.ctx.runAiQueueNow();
  assert.equal(run.status, 'ready');
  assert.equal(env.state.urlFetches.length, 1);
  const f = env.state.urlFetches[0];
  assert.match(f.url, /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/gemini-3\.8-flash:generateContent$/);
  assert.equal(f.url.indexOf(AI_KEY), -1, 'کلید نباید در URL باشد');
  assert.equal(f.headers['x-goog-api-key'], AI_KEY);
  assert.equal(f.method, 'post');
  const body = JSON.parse(f.payload);
  assert.equal(body.generationConfig.responseMimeType, 'application/json');
  assert.ok(body.generationConfig.responseSchema);
  assert.equal(body.contents[0].parts[0].text.indexOf(TEXT_LESSON) !== -1, true);

  // کلید در هیچ سلولی از هیچ برگی و در گزارش خطا نیست
  env.state.sheets.forEach(function (ss) {
    ss.sheets.forEach(function (sh) {
      sh.data.forEach(function (row) {
        (row || []).forEach(function (cell) {
          assert.equal(String(cell === null || cell === undefined ? '' : cell).indexOf(AI_KEY), -1, 'کلید در شیت ذخیره شده');
        });
      });
    });
  });

  // حذف کلید
  const cleared = env.ctx.saveAiSettings({ clearKey: true });
  assert.equal(cleared.settings.hasKey, false);
  assert.equal(env.getProp('GEMINI_API_KEY'), undefined);
  assert.match(codeOf(function () { env.ctx.enqueueQuestionJob({ itemId: 'aiKey00001', count: 1 }); }), /کلید Gemini ثبت نشده/);
});

test('هوش مصنوعی: فقط مدیر به تنظیمات، صف و تأیید سوال دسترسی دارد', function () {
  const env = aiWorld();
  addLesson(env, 'aiDeny0001');
  enableAi(env);
  const job = env.ctx.enqueueQuestionJob({ itemId: 'aiDeny0001', count: 1 });
  env.ctx.runAiQueueNow();
  const qid = questionRows(env)[0][0];
  env.setEmail('sara@bimebazar.com');
  assert.match(codeOf(function () { env.ctx.getAiData(); }), /فقط مدیر|دسترسی/);
  assert.match(codeOf(function () { env.ctx.saveAiSettings({ apiKey: AI_KEY }); }), /فقط مدیر|دسترسی/);
  assert.match(codeOf(function () { env.ctx.installAiTrigger(); }), /فقط مدیر|دسترسی/);
  assert.match(codeOf(function () { env.ctx.enqueueQuestionJob({ itemId: 'aiDeny0001', count: 1 }); }), /فقط مدیر|دسترسی/);
  assert.match(codeOf(function () { env.ctx.runAiQueueNow(); }), /فقط مدیر|دسترسی/);
  assert.match(codeOf(function () { env.ctx.retryQuestionJob(job.job.jobId); }), /فقط مدیر|دسترسی/);
  assert.match(codeOf(function () { env.ctx.reviewQuestions({ ids: [qid], action: 'approve' }); }), /فقط مدیر|دسترسی/);
  assert.match(codeOf(function () { env.ctx.saveQuestionEdit({ questionId: qid, question: 'x', options: ['a', 'b', 'c', 'd'], answerIndex: 0, explanation: 'e', source: 's' }); }), /فقط مدیر|دسترسی/);
  env.setEmail('manager@bimebazar.com');
  assert.match(codeOf(function () { env.ctx.getAiData(); }), /فقط مدیر|دسترسی/);
  assert.equal(questionRows(env)[0][8], 'pending_review', 'وضعیت سوال با درخواست غیرمدیر عوض نمی‌شود');
});

/* ---------------- صف و محدودیت‌ها ---------------- */

test('صف: هر اجرا فقط یک کار و یک درخواست؛ وضعیت‌ها pending/running/ready و جلوگیری از کار تکراری', function () {
  const env = aiWorld();
  addLesson(env, 'aiQueue0001');
  addLesson(env, 'aiQueue0002', { name: 'درس دوم.txt' });
  enableAi(env);
  const j1 = env.ctx.enqueueQuestionJob({ itemId: 'aiQueue0001', count: 3 });
  const j2 = env.ctx.enqueueQuestionJob({ itemId: 'aiQueue0002', count: 2 });
  assert.equal(j1.job.jobId === j2.job.jobId, false);
  assert.equal(queueRow(env, j1.job.jobId).job[3], 'pending');
  assert.match(codeOf(function () { env.ctx.enqueueQuestionJob({ itemId: 'aiQueue0001', count: 3 }); }), /از قبل یک کار/);
  assert.match(codeOf(function () { env.ctx.enqueueQuestionJob({ itemId: 'aiQueue00001', count: 0 }); }), /تعداد سوال/);
  assert.match(codeOf(function () { env.ctx.enqueueQuestionJob({ itemId: 'aiQueue00001', count: 11 }); }), /تعداد سوال/);
  assert.match(codeOf(function () { env.ctx.enqueueQuestionJob({ itemId: 'nonexistent1', count: 3 }); }), /پیدا نشد/);

  const r1 = env.ctx.runAiQueueNow();
  assert.equal(r1.processed, true);
  assert.equal(r1.status, 'ready');
  assert.equal(r1.jobId, j1.job.jobId);
  assert.equal(r1.count, 3);
  assert.equal(env.state.urlFetches.length, 1, 'فقط یک درخواست برای یک کار');
  const row1 = queueRow(env, j1.job.jobId).job;
  assert.equal(row1[3], 'ready');
  assert.equal(row1[5], 3);
  assert.equal(row1[6], 1, 'یک تلاش');
  assert.ok(row1[10], 'زمان پایان ثبت شده');
  assert.equal(row1[7], 'hadi');
  assert.equal(queueRow(env, j2.job.jobId).job[3], 'pending', 'کار دوم دست‌نخورده می‌ماند');

  let qs = questionRows(env);
  assert.equal(qs.length, 3);
  assert.equal(qs[0][1], 'aiQueue0001');
  assert.equal(qs[0][8], 'pending_review', 'سوال ساخته‌شده در انتظار تأیید است');
  assert.equal(qs[0][9], j1.job.jobId);
  assert.equal(qs[0][10], 'gemini-3.5-flash-lite');
  assert.equal(JSON.parse(qs[0][4]).length, 4);
  assert.equal(qs[0][5], 0);
  assert.equal(qs[0][7], 'aiQueue0001.txt — بخش 1');
  assert.ok(qs[0][6], 'توضیح پاسخ');
  assert.equal(qs[0][14], '', 'تأییدکننده خالی است');

  const r2 = env.ctx.processAiQueue();
  assert.equal(r2.status, 'ready');
  assert.equal(r2.jobId, j2.job.jobId);
  assert.equal(r2.count, 2);
  assert.equal(env.state.urlFetches.length, 2);
  assert.equal(questionRows(env).length, 5);

  const r3 = env.ctx.runAiQueueNow();
  assert.equal(r3.processed, false);
  assert.equal(r3.reason, 'empty');
  assert.equal(env.state.urlFetches.length, 2, 'صف خالی درخواست اضافه نمی‌فرستد');
});

test('صف: سقف کارهای فعال (۱۰) و بازیابی کار نیمه‌کاره و تلاش دوباره دستی', function () {
  const env = aiWorld();
  enableAi(env);
  const ids = [];
  for (let i = 1; i <= 11; i++) {
    const id = 'aiCap000' + String(i).padStart(2, '0');
    addLesson(env, id);
    ids.push(id);
  }
  const jobs = [];
  for (let i = 0; i < 10; i++) jobs.push(env.ctx.enqueueQuestionJob({ itemId: ids[i], count: 1 }));
  assert.match(codeOf(function () { env.ctx.enqueueQuestionJob({ itemId: ids[10], count: 1 }); }), /صف ساخت سوال پر است/);

  // کار نیمه‌کاره قدیمی (بیش از ۱۵ دقیقه) دوباره در صف قرار می‌گیرد
  const stuck = jobs[0].job.jobId;
  patchQueue(env, stuck, 4, 'running');
  patchQueue(env, stuck, 8, 'hadi');
  patchQueue(env, stuck, 9, new Date(Date.now() - 20 * 60000).toISOString());
  patchQueue(env, stuck, 10, new Date(Date.now() - 30 * 60000).toISOString());
  patchQueue(env, stuck, 7, 1);
  const r = env.ctx.runAiQueueNow();
  assert.equal(r.status, 'ready');
  assert.equal(r.jobId, stuck);
  assert.equal(env.state.urlFetches.length, 1);

  // تلاش دوباره برای کار ناموفق (اول بقیه صف خالی می‌شود)
  let drain = null;
  do { drain = env.ctx.runAiQueueNow(); } while (drain.processed);
  env.setGemini(function () { return { code: 401, body: '{}', headers: {} }; });
  const failed = env.ctx.enqueueQuestionJob({ itemId: ids[10], count: 1 });
  const rf = env.ctx.runAiQueueNow();
  assert.equal(rf.status, 'error');
  assert.equal(queueRow(env, failed.job.jobId).job[3], 'error');
  const retried = env.ctx.retryQuestionJob(failed.job.jobId);
  assert.equal(retried.job.status, 'pending');
  assert.equal(retried.job.attempts, 0);
  assert.equal(retried.job.error, '');
  env.setGemini(null);
  const rr = env.ctx.runAiQueueNow();
  assert.equal(rr.status, 'ready');
});

test('خطای 429: کار به انتظار با زمان تلاش بعدی برمی‌گردد، پیام روشن دارد و تا پایان محدودیت درخواستی فرستاده نمی‌شود', function () {
  const env = aiWorld();
  addLesson(env, 'ai42900001');
  enableAi(env);
  env.setGemini(function () { return { code: 429, headers: { 'Retry-After': '1200' }, body: '{"error":{"code":429}}' }; });
  const job = env.ctx.enqueueQuestionJob({ itemId: 'ai42900001', count: 2 });

  const r = env.ctx.runAiQueueNow();
  assert.equal(r.processed, true);
  assert.equal(r.status, 'pending');
  assert.match(r.message, /429|محدودیت/);
  assert.equal(env.state.urlFetches.length, 1);
  const row = queueRow(env, job.job.jobId).job;
  assert.equal(row[3], 'pending');
  assert.equal(row[6], 1);
  assert.match(String(row[13]), /محدودیت|429/);
  const next = Date.parse(row[11]);
  assert.ok(next > Date.now() + 10 * 60000, 'زمان تلاش بعدی در آینده');
  assert.ok(next <= Date.now() + 21 * 60000, 'حدود ۲۰ دقیقه با احترام به Retry-After');
  assert.ok(Number(env.getProp('GEMINI_COOLDOWN_UNTIL')) > Date.now(), 'محدودیت سراسری ثبت شده');
  assert.equal(questionRows(env).length, 0);

  // اجرای بعدی در زمان محدودیت: هیچ درخواستی نمی‌رود
  const r2 = env.ctx.processAiQueue();
  assert.equal(r2.processed, false);
  assert.equal(r2.reason, 'cooldown');
  assert.match(r2.message, /محدودیت Gemini/);
  assert.equal(env.state.urlFetches.length, 1);
  const data = env.ctx.getAiData();
  assert.ok(data.queue.cooldownUntil, 'مدیر زمان پایان محدودیت را می‌بیند');
  assert.ok(data.queue.items[0].nextAttemptAt, 'زمان تلاش بعدی به مدیر نشان داده می‌شود');

  // بعد از پایان محدودیت، همان کار با یک درخواست موفق می‌شود
  env.setGemini(null);
  resetCooldown(env, job.job.jobId);
  const r3 = env.ctx.runAiQueueNow();
  assert.equal(r3.status, 'ready');
  assert.equal(r3.jobId, job.job.jobId);
  assert.equal(env.state.urlFetches.length, 2);
  assert.equal(queueRow(env, job.job.jobId).job[6], 2, 'تلاش دوم');
});

test('خطای 429: بعد از سقف ۵ تلاش کار با خطا متوقف می‌شود و حلقه بی‌پایان نیست', function () {
  const env = aiWorld();
  addLesson(env, 'ai429max01');
  enableAi(env);
  env.setGemini(function () { return { code: 429, headers: {}, body: '{}' }; });
  const job = env.ctx.enqueueQuestionJob({ itemId: 'ai429max01', count: 1 });
  let last = null;
  for (let attempt = 1; attempt <= 5; attempt++) {
    resetCooldown(env, job.job.jobId);
    last = env.ctx.runAiQueueNow();
    assert.ok(last.processed, 'تلاش ' + attempt);
  }
  assert.equal(env.state.urlFetches.length, 5);
  assert.equal(last.status, 'error');
  assert.match(last.error, /بعد از 5 تلاش|متوقف/);
  const row = queueRow(env, job.job.jobId).job;
  assert.equal(row[3], 'error');
  assert.equal(row[6], 5);
  assert.equal(row[11] || '', '', 'زمان تلاش بعدی پاک شده');

  resetCooldown(env, job.job.jobId);
  const r = env.ctx.runAiQueueNow();
  assert.equal(r.processed, false);
  assert.equal(r.reason, 'empty');
  assert.equal(env.state.urlFetches.length, 5, 'بعد از خطا دیگر درخواستی نمی‌رود');
});

test('خطاهای موقت و دائمی Gemini: 500 و قطع شبکه تلاش بعدی دارند؛ 401 و 404 و 400 بدون تلاش دوباره خطا می‌دهند', function () {
  const env = aiWorld();
  addLesson(env, 'aiErr00001');
  enableAi(env);

  env.setGemini(function () { return { code: 500, body: 'oops', headers: {} }; });
  const j1 = env.ctx.enqueueQuestionJob({ itemId: 'aiErr00001', count: 1 });
  const r1 = env.ctx.runAiQueueNow();
  assert.equal(r1.status, 'pending');
  assert.match(r1.message, /خطای موقت|تلاش بعدی/);
  assert.equal(queueRow(env, j1.job.jobId).job[3], 'pending');
  assert.ok(Date.parse(queueRow(env, j1.job.jobId).job[11]) > Date.now());
  assert.ok(!env.getProp('GEMINI_COOLDOWN_UNTIL') || Number(env.getProp('GEMINI_COOLDOWN_UNTIL')) < Date.now(), 'خطای موقت محدودیت سراسری نمی‌سازد');

  // قطع شبکه
  resetCooldown(env, j1.job.jobId);
  env.setGemini(function () { throw new Error('connect timeout'); });
  const r2 = env.ctx.runAiQueueNow();
  assert.equal(r2.status, 'pending');
  assert.match(r2.message, /ارتباط با Gemini|تلاش بعدی/);
  assert.equal(queueRow(env, j1.job.jobId).job[6], 2);

  // همان کار با تلاش سوم موفق می‌شود
  env.setGemini(null);
  resetCooldown(env, j1.job.jobId);
  const r3 = env.ctx.runAiQueueNow();
  assert.equal(r3.status, 'ready');
  assert.equal(queueRow(env, j1.job.jobId).job[6], 3);

  // 401: کلید نامعتبر، بدون تلاش دوباره
  const cases = [
    { code: 401, body: '{}', expect: /کلید Gemini نامعتبر/ },
    { code: 403, body: '{}', expect: /نامعتبر است یا اجازه/ },
    { code: 404, body: '{}', expect: /مدل انتخاب‌شده در دسترس نیست/ },
    { code: 400, body: '{"error":{"message":"API key not valid"}}', expect: /کلید Gemini نامعتبر/ },
    { code: 400, body: '{"error":{"message":"model not found"}}', expect: /مدل انتخاب‌شده در دسترس نیست/ },
    { code: 400, body: '{"error":{"message":"bad request"}}', expect: /درخواست Gemini نامعتبر/ }
  ];
  for (let i = 0; i < cases.length; i++) {
    env.setGemini(function () { return cases[i]; });
    const j = env.ctx.enqueueQuestionJob({ itemId: 'aiErr00001', count: 1 });
    const before = env.state.urlFetches.length;
    const r = env.ctx.runAiQueueNow();
    assert.equal(r.status, 'error', 'کد ' + cases[i].code);
    assert.match(r.error, cases[i].expect);
    assert.equal(env.state.urlFetches.length, before + 1);
    const row = queueRow(env, j.job.jobId).job;
    assert.equal(row[3], 'error');
    assert.equal(row[6], 1);
    assert.equal(row[11] || '', '');
    resetCooldown(env, null);
  }
});

/* ---------------- اعتبارسنجی خروجی هوش مصنوعی ---------------- */

test('اعتبارسنجی خروجی Gemini: JSON بد، گزینه کم، گزینه خالی/تکراری، پاسخ نامعتبر و توضیح خالی رد می‌شوند', function () {
  const env = aiWorld();
  addLesson(env, 'aiBad00001');
  enableAi(env);
  const bad = [
    { name: 'متن غیر JSON', handler: okText('سلام این خروجی JSON نیست'), expect: /JSON معتبر/ },
    { name: 'JSON شکسته', handler: okText('{questions: [}'), expect: /JSON معتبر نبود/ },
    { name: 'پاکت پاسخ خراب', handler: function () { return { code: 200, body: '<html>error</html>', headers: {} }; }, expect: /ساختار JSON معتبر نداشت/ },
    { name: 'پاسخ خالی', handler: function () { return { code: 200, body: JSON.stringify({ candidates: [{ content: { parts: [] } }] }), headers: {} }; }, expect: /پاسخ Gemini خالی/ },
    { name: 'محتوا مسدود', handler: function () { return { code: 200, body: JSON.stringify({ candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }] }), headers: {} }; }, expect: /SAFETY/ },
    { name: 'فهرست خالی', handler: okQuestions([]), expect: /هیچ سوالی/ },
    { name: 'بدون فهرست سوال', handler: okText('{"data": []}'), expect: /فهرست سوال‌ها پیدا نشد/ },
    { name: 'فهرست آبجکت', handler: okText('{"questions": {}}'), expect: /فهرست سوال‌ها پیدا نشد/ },
    { name: 'سه گزینه', handler: okQuestions([sampleQuestion(1, { options: ['الف', 'ب', 'ج'] })]), expect: /دقیقاً ۴ گزینه/ },
    { name: 'پنج گزینه', handler: okQuestions([sampleQuestion(1, { options: ['a', 'b', 'c', 'd', 'e'] })]), expect: /دقیقاً ۴ گزینه/ },
    { name: 'گزینه خالی', handler: okQuestions([sampleQuestion(1, { options: ['الف', ' ', 'ج', 'د'] })]), expect: /گزینه خالی/ },
    { name: 'گزینه غیررشته', handler: okQuestions([sampleQuestion(1, { options: ['الف', null, 'ج', 'د'] })]), expect: /گزینه خالی/ },
    { name: 'گزینه تکراری', handler: okQuestions([sampleQuestion(1, { options: ['الف', 'الف', 'ج', 'د'] })]), expect: /گزینه تکراری/ },
    { name: 'متن سوال خالی', handler: okQuestions([sampleQuestion(1, { question: '   ' })]), expect: /متن خالی/ },
    { name: 'پاسخ ۴', handler: okQuestions([sampleQuestion(1, { answerIndex: 4 })]), expect: /answerIndex/ },
    { name: 'پاسخ منفی', handler: okQuestions([sampleQuestion(1, { answerIndex: -1 })]), expect: /answerIndex/ },
    { name: 'پاسخ غیرعدد', handler: okQuestions([sampleQuestion(1, { answerIndex: 'اول' })]), expect: /answerIndex/ },
    { name: 'پاسخ اعشاری', handler: okQuestions([sampleQuestion(1, { answerIndex: 1.5 })]), expect: /answerIndex/ },
    { name: 'توضیح خالی', handler: okQuestions([sampleQuestion(1, { explanation: '' })]), expect: /توضیح پاسخ خالی/ },
    { name: 'سوال غیرآبجکت', handler: okQuestions(['سوال متنی']), expect: /ساختار درست ندارد/ }
  ];
  for (let i = 0; i < bad.length; i++) {
    const c = bad[i];
    env.setGemini(c.handler);
    const before = env.state.urlFetches.length;
    const job = env.ctx.enqueueQuestionJob({ itemId: 'aiBad00001', count: 2 });
    const r = env.ctx.runAiQueueNow();
    assert.equal(r.status, 'error', c.name + ' باید خطا بدهد');
    assert.match(r.error, c.expect, c.name);
    assert.equal(env.state.urlFetches.length, before + 1, c.name + ': فقط یک درخواست');
    const row = queueRow(env, job.job.jobId).job;
    assert.equal(row[3], 'error', c.name + ': وضعیت صف');
    assert.equal(row[6], 1, c.name + ': خروجی بد دوباره تلاش نمی‌شود');
    assert.equal(row[5] || 0, 0, c.name + ': تعداد نتیجه صفر');
    assert.equal(questionRows(env).length, 0, c.name + ': سوال نامعتبر ذخیره نمی‌شود');
  }

  // خروجی معتبر با JSON داخل بلوک کد و سوال بیشتر از درخواست: فقط تعداد درخواستی ذخیره می‌شود
  env.setGemini(okText('```json\n' + JSON.stringify({ questions: sampleList(5) }) + '\n```'));
  const okJob = env.ctx.enqueueQuestionJob({ itemId: 'aiBad00001', count: 2 });
  const okRun = env.ctx.runAiQueueNow();
  assert.equal(okRun.status, 'ready');
  assert.equal(okRun.count, 2);
  assert.equal(queueRow(env, okJob.job.jobId).job[5], 2);
  const rows = questionRows(env);
  assert.equal(rows.length, 2);
  assert.equal(rows[0][8], 'pending_review');
  assert.equal(rows[0][5], 0);
  assert.equal(rows[0][7], 'aiBad00001.txt — بخش 1');

  // منبع خالی: نام فایل به تنهایی ثبت می‌شود (بدون خط تیره انتهایی)
  env.setGemini(okQuestions([sampleQuestion(1, { source: '', answerIndex: 2, options: ['الف', 'ب', 'ج', 'د'] })]));
  const r2 = env.ctx.runAiQueueNow();
  assert.equal(r2.processed, false, 'صف باید خالی باشد');
  env.ctx.enqueueQuestionJob({ itemId: 'aiBad00001', count: 1 });
  const r3 = env.ctx.runAiQueueNow();
  assert.equal(r3.status, 'ready');
  const last = questionRows(env).slice(-1)[0];
  assert.equal(last[7], 'aiBad00001.txt');
  assert.equal(last[5], 2);
});

/* ---------------- خواندن انواع فایل درس و خطاهای روشن ---------------- */

test('خواندن درس: متن، Markdown، Google Doc و زیرنویس ویدیو (vtt و srt با پسوند زبان)', function () {
  const env = aiWorld();
  enableAi(env);
  addLesson(env, 'aiTxt00001', { name: 'جزوه متنی.txt', text: 'متن آموزشی درباره شرایط بیمه تکمیلی درمان و سقف تعهد سالانه که برای تست کافی است.' });
  addLesson(env, 'aiMd000001', { name: 'خلاصه.md', mime: 'text/markdown', text: '# خلاصه\nپوشش دندان‌پزشکی و سقف سالانه و شرایط استفاده از خدمات در این متن آمده است.' });
  addLesson(env, 'aiDoc00001', { name: 'سند آموزشی', mime: 'application/vnd.google-apps.document', text: 'محتوای سند گوگل درباره مراحل ثبت خسارت درمان و مدارک لازم برای ارسال به بیمه.' });

  const checks = [
    { id: 'aiTxt00001', expect: /شرایط بیمه تکمیلی درمان/, source: 'جزوه متنی.txt — بخش 1' },
    { id: 'aiMd000001', expect: /پوشش دندان‌پزشکی/, source: 'خلاصه.md — بخش 1' },
    { id: 'aiDoc00001', expect: /محتوای سند گوگل/, source: 'سند آموزشی — بخش 1' }
  ];
  for (let i = 0; i < checks.length; i++) {
    const c = checks[i];
    env.ctx.enqueueQuestionJob({ itemId: c.id, count: 1 });
    const before = env.state.urlFetches.length;
    const r = env.ctx.runAiQueueNow();
    assert.equal(r.status, 'ready', c.id + ': ' + (r.error || ''));
    assert.equal(env.state.urlFetches.length, before + 1);
    const payload = env.state.urlFetches[env.state.urlFetches.length - 1].payload;
    assert.match(payload, c.expect);
    assert.match(payload, /\[بخش 1\]/);
    assert.equal(questionRows(env).slice(-1)[0][7], c.source);
  }

  // ویدیوی موجود acctFile0002 در پوشه جلسه اول: زیرنویس هم‌نام vtt
  env.drive.addTextFile('ویدیو معرفی.vtt', 'WEBVTT\n\n00:00:01.000 --> 00:00:04.000\n<v استاد>سلام، این زیرنویس آموزشی درباره بیمه درمان است.</v>\n\n00:00:05.000 --> 00:00:08.000\nشرایط استفاده را ببینید.', 'text/vtt', 'acctSub00001', 'subVtt00001');
  env.setGemini(okQuestions(sampleList(2)));
  env.ctx.enqueueQuestionJob({ itemId: 'acctFile0002', count: 2 });
  const rv = env.ctx.runAiQueueNow();
  assert.equal(rv.status, 'ready', rv.error);
  const vPayload = env.state.urlFetches[env.state.urlFetches.length - 1].payload;
  assert.match(vPayload, /سلام، این زیرنویس آموزشی درباره بیمه درمان است/);
  assert.equal(vPayload.indexOf('WEBVTT'), -1, 'سرآیند زیرنویس حذف می‌شود');
  assert.equal(vPayload.indexOf('-->'), -1, 'زمان‌بندی زیرنویس حذف می‌شود');
  assert.equal(vPayload.indexOf('<v '), -1, 'برچسب زیرنویس حذف می‌شود');
  assert.equal(questionRows(env).slice(-2)[0][7], 'ویدیو معرفی — بخش 1');
  assert.equal(questionRows(env).slice(-1)[0][7], 'ویدیو معرفی — بخش 2');

  // ویدیو با زیرنویس srt با پسوند زبان دار
  addLesson(env, 'vidSrt00001', { name: 'درس ویدیویی', mime: 'video/mp4', text: '', parent: 'acctSub00001' });
  env.drive.addTextFile('درس ویدیویی-fa.srt', '1\n00:00:00,000 --> 00:00:02,000\nمتن زیرنویس فارسی برای درس ویدیویی دوم.', 'application/x-subrip', 'acctSub00001', 'subSrt00001');
  env.ctx.enqueueQuestionJob({ itemId: 'vidSrt00001', count: 1 });
  const rs = env.ctx.runAiQueueNow();
  assert.equal(rs.status, 'ready', rs.error);
  assert.match(env.state.urlFetches[env.state.urlFetches.length - 1].payload, /متن زیرنویس فارسی برای درس ویدیویی دوم/);

  // متن بلند: حداکثر ۳۰۰۰۰ نویسه و بخش‌بندی
  const longText = ('متن بلند آموزشی درباره بیمه. ').repeat(1600) + 'پایان‌متن-خارج-از-محدوده';
  addLesson(env, 'aiLong00001', { name: 'بلند.txt', text: longText });
  env.ctx.enqueueQuestionJob({ itemId: 'aiLong00001', count: 1 });
  const rl = env.ctx.runAiQueueNow();
  assert.equal(rl.status, 'ready', rl.error);
  const lPayload = env.state.urlFetches[env.state.urlFetches.length - 1].payload;
  assert.equal(lPayload.indexOf('پایان‌متن-خارج-از-محدوده'), -1);
  assert.ok(lPayload.length < 32000, 'پرامپت محدود می‌ماند: ' + lPayload.length);
  assert.match(lPayload, /\[بخش 1\]/);
  assert.match(lPayload, /\[بخش 2\]/);
});

test('خطاهای روشن خواندن درس: نبود زیرنویس، خطای دسترسی، PDF بدون Drive API یا اسکن‌شده، لینک میانبر و نوع پشتیبانی‌نشده', function () {
  const env = aiWorld();
  enableAi(env);
  const failures = [];

  // ویدیو بدون زیرنویس
  addLesson(env, 'vidNoSub001', { name: 'ویدیو بدون زیرنویس', mime: 'video/mp4', text: '', parent: 'acctSub00001' });
  failures.push({ id: 'vidNoSub001', expect: /زیرنویس پیدا نشد/ });

  // زیرنویس خالی/کوتاه
  addLesson(env, 'vidBadSub01', { name: 'ویدیوی کوتاه', mime: 'video/mp4', text: '', parent: 'acctSub00001' });
  env.drive.addTextFile('ویدیوی کوتاه.vtt', 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nکوتاه', 'text/vtt', 'acctSub00001', 'subShort0001');
  failures.push({ id: 'vidBadSub01', expect: /زیرنویس ویدیو.*خالی یا خیلی کوتاه/ });

  // خطای دسترسی فایل متنی
  const noAccess = addLesson(env, 'aiDenied001', { name: 'بدون دسترسی.txt' });
  noAccess.readError = 'permission denied';
  failures.push({ id: 'aiDenied001', expect: /خوانده نشد یا دسترسی به آن وجود ندارد/ });

  // خطای دسترسی سند گوگل
  const docDenied = addLesson(env, 'aiDocDeny01', { name: 'سند بدون دسترسی', mime: 'application/vnd.google-apps.document' });
  docDenied.readError = 'no access';
  failures.push({ id: 'aiDocDeny01', expect: /سند گوگل «سند بدون دسترسی» خوانده نشد یا دسترسی/ });

  // لینک میانبر و نوع پشتیبانی‌نشده و متن خالی
  addLesson(env, 'aiShortcut1', { name: 'لینک میانبر', mime: 'application/vnd.google-apps.shortcut' });
  failures.push({ id: 'aiShortcut1', expect: /لینک میانبر/ });
  addLesson(env, 'aiImage0001', { name: 'تصویر.png', mime: 'image/png' });
  failures.push({ id: 'aiImage0001', expect: /پشتیبانی نمی‌شود/ });
  addLesson(env, 'aiEmpty0001', { name: 'خالی.txt', text: 'کوتاه' });
  failures.push({ id: 'aiEmpty0001', expect: /متن قابل خواندن در فایل «خالی.txt» پیدا نشد/ });

  // PDF بدون سرویس پیشرفته Drive API (فایل PDF موجود در پوشه MLM)
  failures.push({ id: 'mlmFile00001', expect: /سرویس پیشرفته Drive API/ });

  for (let i = 0; i < failures.length; i++) {
    const f = failures[i];
    const before = env.state.urlFetches.length;
    const qBefore = questionRows(env).length;
    const job = env.ctx.enqueueQuestionJob({ itemId: f.id, count: 2 });
    const r = env.ctx.runAiQueueNow();
    assert.equal(r.status, 'error', f.id);
    assert.match(r.error, f.expect, f.id);
    assert.equal(env.state.urlFetches.length, before, f.id + ': خطای خواندن درس هیچ درخواستی به Gemini نمی‌فرستد');
    assert.equal(queueRow(env, job.job.jobId).job[3], 'error');
    assert.equal(questionRows(env).length, qBefore);
  }

  // مدیر پیام خطای هر کار را در getAiData می‌بیند و می‌تواند دوباره تلاش کند
  const data = env.ctx.getAiData();
  const errored = data.queue.items.filter(function (j) { return j.status === 'error'; });
  assert.equal(errored.length, failures.length);
  assert.ok(errored.every(function (j) { return !!j.error; }));
  const retry = env.ctx.retryQuestionJob(errored[0].jobId);
  assert.equal(retry.job.status, 'pending');
});

test('PDF با سرویس پیشرفته Drive API: PDF معمولی با متن/OCR خوانده می‌شود، PDF اسکن‌شده خطای روشن می‌دهد و سند موقت پاک می‌شود', function () {
  const env = aiWorld({ advancedDrive: true });
  enableAi(env);
  const pdf = env.drive.items.get('mlmFile00001');
  pdf.ocrText = 'متن استخراج‌شده از PDF درباره پوشش بیمه تکمیلی درمان و شرایط ثبت خسارت که برای ساخت سوال استفاده می‌شود.';
  env.ctx.enqueueQuestionJob({ itemId: 'mlmFile00001', count: 2 });
  const r = env.ctx.runAiQueueNow();
  assert.equal(r.status, 'ready', r.error);
  assert.equal(r.count, 2);
  assert.match(env.state.urlFetches[0].payload, /متن استخراج‌شده از PDF/);
  assert.equal(questionRows(env)[0][7], 'معرفی محصول.pdf — بخش 1');
  const temps = env.drive.list().filter(function (x) { return x.mimeType === 'application/vnd.google-apps.document'; });
  assert.ok(temps.length >= 1, 'سند موقت ساخته شده');
  assert.ok(temps.every(function (x) { return x.trashed === true; }), 'سند موقت پاک شده است');

  // PDF اسکن‌شده: متن OCR خالی
  pdf.ocrText = '';
  const beforeFetch = env.state.urlFetches.length;
  env.ctx.enqueueQuestionJob({ itemId: 'mlmFile00001', count: 2 });
  const r2 = env.ctx.runAiQueueNow();
  assert.equal(r2.status, 'error');
  assert.match(r2.error, /PDF «معرفی محصول\.pdf» متن قابل خواندن|اسکن‌شده/);
  assert.equal(env.state.urlFetches.length, beforeFetch, 'PDF اسکن‌شده درخواستی نمی‌فرستد');
  assert.ok(env.drive.list().filter(function (x) { return x.mimeType === 'application/vnd.google-apps.document'; }).every(function (x) { return x.trashed === true; }));

  // خطای تبدیل/دسترسی PDF
  pdf.ocrText = 'متن قبلی برای این حالت مهم نیست و فقط برای تست است.';
  pdf.convertError = 'access denied';
  env.ctx.enqueueQuestionJob({ itemId: 'mlmFile00001', count: 2 });
  const r3 = env.ctx.runAiQueueNow();
  assert.equal(r3.status, 'error');
  assert.match(r3.error, /PDF «معرفی محصول\.pdf» خوانده نشد یا دسترسی به آن وجود ندارد/);
  assert.equal(env.state.urlFetches.length, beforeFetch);
});

/* ---------------- Word (docx) ---------------- */

test('Word (docx): فایل واقعی docx بدون Drive API خوانده می‌شود و متن درس به Gemini می‌رود', function () {
  const env = aiWorld();
  enableAi(env);
  addDocx(env, 'docxFile001', 'درس بیمه درمان.docx', 'lesson.docx');
  addDocx(env, 'docxFile002', 'راهنمای مرخصی.DOCX', 'minimal.docx', 'mlmFolder001', 'application/octet-stream');

  env.ctx.enqueueQuestionJob({ itemId: 'docxFile001', count: 2 });
  let r = env.ctx.runAiQueueNow();
  assert.equal(r.status, 'ready', r.error);
  assert.equal(r.count, 2);
  assert.equal(env.state.urlFetches.length, 1, 'برای خواندن docx درخواست اضافه‌ای به Gemini نمی‌رود');
  const payload = env.state.urlFetches[0].payload;
  assert.match(payload, /بیمه تکمیلی درمان/);
  assert.match(payload, /پوشش هزینه بستری و ویزیت پزشک <پایه> & خدمات پاراکلینیک/, 'موجودیت‌های XML درست رمزگشایی می‌شوند');
  assert.match(payload, /مرحله اول: ثبت مدارک پزشکی/);
  assert.match(payload, /مهلت ارسال: ۳۰ روز/);
  assert.match(payload, /سقف تعهد سالانه/);
  assert.match(payload, /۲۰۰ میلیون تومان/);
  assert.match(payload, /۸۰ درصد هزینه‌های درمانی/);
  assert.match(payload, /توجه: این بخش معتبر است و باید در پرامپت بیاید/);
  assert.match(payload, /متن اصلی کادر/);
  assert.match(payload, /نتیجه: با ثبت به‌موقع خسارت/);
  assert.equal(payload.indexOf('متن تکراری جایگزین'), -1, 'متن Fallback دوباره اضافه نمی‌شود');
  assert.equal(payload.indexOf('متن حذف‌شده نباید بیاید'), -1, 'متن حذف‌شده ویرایش ردشده نمی‌آید');
  assert.equal(payload.indexOf('PAGE'), -1, 'کد میدانی در پرامپت نمی‌آید');
  assert.match(payload, /بیمه تکمیلی درمان\\nپوشش هزینه بستری/, 'خط پاراگراف در متن استخراج‌شده حفظ می‌شود');
  assert.equal(questionRows(env)[0][7], 'درس بیمه درمان.docx — بخش 1');

  // تشخیص docx با پسوند وقتی MIME عمومی است و نبود Drive API
  env.ctx.enqueueQuestionJob({ itemId: 'docxFile002', count: 1 });
  r = env.ctx.runAiQueueNow();
  assert.equal(r.status, 'ready', r.error);
  assert.equal(env.state.urlFetches.length, 2);
  const p2 = env.state.urlFetches[1].payload;
  assert.match(p2, /راهنمای ثبت درخواست مرخصی/);
  assert.match(p2, /۲۶ روز کاری/);
  assert.equal(questionRows(env).slice(-1)[0][7], 'راهنمای مرخصی.DOCX — بخش 1');

  // استخراج مستقیم، سند موقت Drive نمی‌سازد (Drive API پیشرفته در این دنیا وجود ندارد)
  assert.equal(typeof env.ctx.Drive, 'undefined');
  const direct = env.ctx.extractLessonContent_('docxFile001');
  assert.equal(direct.kind, 'docx');
  assert.equal(direct.mimeType, DOCX_MIME);
  assert.match(direct.text, /سقف تعهد سالانه/);

  // متن بلند docx مثل بقیه منابع به ۳۰۰۰۰ نویسه محدود می‌شود
  assert.ok(direct.text.length < 30000);
});

test('Word (docx): اگر استخراج مستقیم ناموفق باشد Drive API تبدیل موقت می‌کند و بدون Drive API پیام روشن می‌دهد', function () {
  // با Drive API: فایل خراب/غیرقابل‌باز شدن ZIP با تبدیل موقت به Google Doc خوانده می‌شود
  const env = aiWorld({ advancedDrive: true });
  enableAi(env);
  const broken = addLesson(env, 'docxBroken01', { name: 'خراب.docx', text: 'این یک فایل zip نیست', mime: DOCX_MIME });
  broken.ocrText = 'متن جایگزین تبدیل Word درباره مرخصی استحقاقی و شرایط ثبت درخواست در سامانه.';
  env.ctx.enqueueQuestionJob({ itemId: 'docxBroken01', count: 1 });
  const ok = env.ctx.runAiQueueNow();
  assert.equal(ok.status, 'ready', ok.error);
  assert.match(env.state.urlFetches[0].payload, /متن جایگزین تبدیل Word/);
  const temps = env.drive.list().filter(function (x) { return x.mimeType === 'application/vnd.google-apps.document'; });
  assert.ok(temps.length >= 1, 'سند موقت ساخته شده');
  assert.ok(temps.every(function (x) { return x.trashed === true; }), 'سند موقت حذف شده است');

  // بدون Drive API: پیام روشن درباره docx سالم/Drive API و صفر درخواست به Gemini
  const env2 = aiWorld();
  enableAi(env2);
  addLesson(env2, 'docxBroken02', { name: 'خراب.docx', text: 'این یک فایل zip نیست', mime: DOCX_MIME });
  env2.ctx.enqueueQuestionJob({ itemId: 'docxBroken02', count: 1 });
  const bad = env2.ctx.runAiQueueNow();
  assert.equal(bad.status, 'error');
  assert.match(bad.error, /خواندن فایل Word «خراب\.docx» ممکن نشد/);
  assert.match(bad.error, /docx سالم/);
  assert.match(bad.error, /Drive API/);
  assert.equal(env2.state.urlFetches.length, 0, 'خواندن ناموفق docx درخواستی به Gemini نمی‌فرستد');

  // docx واقعی ولی خالی: پیام روشن و بدون درخواست
  addDocx(env2, 'docxEmpty001', 'خالی.docx', 'empty.docx');
  env2.ctx.enqueueQuestionJob({ itemId: 'docxEmpty001', count: 1 });
  const empty = env2.ctx.runAiQueueNow();
  assert.equal(empty.status, 'error');
  assert.match(empty.error, /متن قابل خواندن در فایل Word «خالی\.docx» پیدا نشد/);
  assert.equal(env2.state.urlFetches.length, 0);

  // Word قدیمی .doc پشتیبانی نمی‌شود و پیام راهنما دارد
  addLesson(env2, 'docLegacy001', { name: 'قدیمی.doc', text: 'متن فایل قدیمی', mime: 'application/msword' });
  env2.ctx.enqueueQuestionJob({ itemId: 'docLegacy001', count: 1 });
  const legacy = env2.ctx.runAiQueueNow();
  assert.equal(legacy.status, 'error');
  assert.match(legacy.error, /Word قدیمی/);
  assert.match(legacy.error, /\.docx/);
  assert.equal(env2.state.urlFetches.length, 0);

  // نوع پشتیبانی‌نشده حالا docx را در فهرست انواع پشتیبانی‌شده نام می‌برد
  addLesson(env2, 'image00001', { name: 'تصویر.png', text: 'x', mime: 'image/png' });
  env2.ctx.enqueueQuestionJob({ itemId: 'image00001', count: 1 });
  const unsupported = env2.ctx.runAiQueueNow();
  assert.equal(unsupported.status, 'error');
  assert.match(unsupported.error, /Word \(docx\)/);
});

/* ---------------- تأیید مدیر و نمایش در آزمون ---------------- */

test('تأیید مدیر: سوال در انتظار و ردشده در آزمون نمی‌آید؛ تأیید سوال را در آزمون کارشناس می‌آورد', function () {
  const env = aiWorld();
  enableAi(env);
  addLesson(env, 'mlmText0001', { name: 'درس متنی MLM.txt' });
  addLesson(env, 'aiMix00001', { name: 'درس ترکیبی.txt' });
  env.ctx.enqueueQuestionJob({ itemId: 'mlmText0001', count: 2 });
  assert.equal(env.ctx.runAiQueueNow().status, 'ready');
  env.ctx.enqueueQuestionJob({ itemId: 'aiMix00001', count: 2 });
  assert.equal(env.ctx.runAiQueueNow().status, 'ready');
  assert.equal(questionRows(env).length, 4);

  const rows = questionRows(env);
  const mlmQs = rows.filter(function (r) { return r[1] === 'mlmText0001'; });
  const mixQs = rows.filter(function (r) { return r[1] === 'aiMix00001'; });
  assert.equal(mlmQs.length, 2);
  assert.equal(mixQs.length, 2);
  assert.ok(mlmQs.every(function (r) { return r[8] === 'pending_review'; }));

  // قبل از تأیید: نه آزمون مستقل هوش مصنوعی هست، نه سوالی به آزمون موجود اضافه شده
  env.setEmail('sara@bimebazar.com');
  assert.match(codeOf(function () { env.ctx.getQuiz('mlmText0001'); }), /آزمونی تعریف نشده/);
  assert.match(codeOf(function () { env.ctx.submitQuiz('mlmText0001', [0]); }), /آزمون پیدا نشد/);
  const mixBefore = env.ctx.getQuiz('aiMix00001');
  assert.equal(mixBefore.questions.length, 4);
  assert.equal(JSON.stringify(mixBefore).indexOf(String(mixQs[0][3])), -1, 'سوال در انتظار در آزمون نیست');
  assert.match(codeOf(function () { env.ctx.submitQuiz('aiMix00001', [0, 1, 2, 3, 0]); }), /تعداد پاسخ/);
  // مدیر: متادیتای آزمون‌ها هنوز سوال تأییدشده ندارد
  env.setEmail('hadi@bimebazar.com');
  assert.equal(env.ctx.getAdminData().quizzes.some(function (q) { return q.itemId === 'mlmText0001'; }), false);
  let meta = env.ctx.loadQuizMeta_();
  assert.equal(meta['mlmText0001'], undefined);
  let rawList = env.ctx.listQuizzesRaw_();
  assert.equal(rawList.find(function (q) { return q.itemId === 'aiMix00001'; }).aiCount, 0);
  const adminQuizBefore = env.ctx.getQuizAdmin('aiMix00001');
  assert.equal(adminQuizBefore.questions.length, 4);
  assert.equal(adminQuizBefore.aiApprovedCount, 0);

  // تأیید یک سوال از هر درس
  const ap = env.ctx.reviewQuestions({ ids: [mlmQs[0][0], mixQs[0][0]], action: 'approve' });
  assert.equal(ap.updated, 2);
  assert.equal(ap.status, 'approved');
  const afterApprove = questionRows(env);
  const apRow = afterApprove.find(function (r) { return r[0] === mlmQs[0][0]; });
  assert.equal(apRow[8], 'approved');
  assert.equal(apRow[13], 'hadi');
  assert.ok(apRow[14], 'زمان تأیید ثبت شده');
  assert.notEqual(apRow[12], apRow[11], 'UpdatedAt به‌روز شده');

  // کارشناس: سوال تأییدشده در آزمون آمده، سوال در انتظار نیامده
  env.setEmail('sara@bimebazar.com');
  const onlyAi = env.ctx.getQuiz('mlmText0001');
  assert.equal(onlyAi.questions.length, 1);
  assert.equal(onlyAi.questions[0].q, String(mlmQs[0][3]));
  assert.equal(onlyAi.questions[0].options.length, 4);
  assert.equal(onlyAi.passScore, 70, 'حدنصاب پیش‌فرض آزمون هوش مصنوعی');
  assert.equal(JSON.stringify(onlyAi).indexOf(String(mlmQs[1][3])), -1, 'سوال در انتظار نیامده');
  assert.equal(Object.prototype.hasOwnProperty.call(onlyAi.questions[0], 'answer'), false, 'پاسخ درست به کارشناس لو نمی‌رود');

  const mixAfter = env.ctx.getQuiz('aiMix00001');
  assert.equal(mixAfter.questions.length, 5);
  assert.ok(mixAfter.questions.some(function (q) { return q.q === String(mixQs[0][3]); }), 'سوال تأییدشده در آزمون است (ترتیب تصادفی)');
  assert.equal(JSON.stringify(mixAfter).indexOf(String(mixQs[1][3])), -1, 'سوال در انتظار در آزمون ترکیبی نیست');
  const passMix = env.ctx.submitQuiz('aiMix00001', [0, 1, 2, 3, 0]);
  assert.equal(passMix.total, 5);
  assert.equal(passMix.correct, 5);
  assert.equal(passMix.score, 100);
  assert.equal(passMix.passed, true);
  assert.equal(passMix.review[4].q, String(mixQs[0][3]));
  assert.equal(passMix.review[4].correct, 0);
  const failMix = env.ctx.submitQuiz('aiMix00001', [0, 1, 2, 3, 1]);
  assert.equal(failMix.correct, 4);
  assert.equal(failMix.score, 80);
  assert.equal(failMix.passed, true);
  const aiOnlyPass = env.ctx.submitQuiz('mlmText0001', [0]);
  assert.equal(aiOnlyPass.passed, true);
  const aiOnlyFail = env.ctx.submitQuiz('mlmText0001', [2]);
  assert.equal(aiOnlyFail.score, 0);
  assert.equal(aiOnlyFail.passed, false);
  clearMyGaps(env); // پاسخ غلط آزمون همان درس را می‌بندد

  // آزمون مستقل هوش مصنوعی در فهرست مدیر و متادیتای آزمون‌ها می‌آید
  env.setEmail('hadi@bimebazar.com');
  meta = env.ctx.loadQuizMeta_();
  assert.equal(meta['mlmText0001'].passScore, 70);
  assert.equal(meta['mlmText0001'].aiOnly, true);
  assert.equal(meta['mlmText0001'].itemName, 'درس متنی MLM.txt');
  rawList = env.ctx.listQuizzesRaw_();
  assert.equal(rawList.find(function (q) { return q.itemId === 'aiMix00001'; }).aiCount, 1);
  assert.equal(rawList.find(function (q) { return q.itemId === 'aiMix00001'; }).questionCount, 4, 'سوال پایه جداست');
  const adminQuizAfter = env.ctx.getQuizAdmin('aiMix00001');
  assert.equal(adminQuizAfter.questions.length, 4, 'ویرایش آزمون فقط سوال پایه را نشان می‌دهد');
  assert.equal(adminQuizAfter.aiApprovedCount, 1);

  // رد کردن سوال تأییدشده: از آزمون حذف می‌شود (کش هم باطل می‌شود)
  env.ctx.reviewQuestions({ ids: [mlmQs[0][0]], action: 'reject' });
  env.setEmail('sara@bimebazar.com');
  assert.match(codeOf(function () { env.ctx.getQuiz('mlmText0001'); }), /آزمونی تعریف نشده/);
  assert.equal(env.ctx.getQuiz('aiMix00001').questions.length, 5, 'سوال دیگر دست‌نخورده است');
  const rejRow = questionRows(env).find(function (r) { return r[0] === mlmQs[0][0]; });
  assert.equal(rejRow[8], 'rejected');
  assert.equal(rejRow[13], 'hadi');

  // تأیید گروهی دو سوال باقی‌مانده + برگرداندن سوال ردشده به تأیید
  env.setEmail('hadi@bimebazar.com');
  const pendingNow = [mlmQs[1][0], mixQs[1][0]];
  assert.equal(env.ctx.reviewQuestions({ ids: pendingNow, action: 'approve' }).updated, 2);
  assert.equal(env.ctx.reviewQuestions({ ids: [mixQs[0][0]], action: 'reject' }).updated, 1);
  env.setEmail('sara@bimebazar.com');
  const mlmFinal = env.ctx.getQuiz('mlmText0001');
  assert.equal(mlmFinal.questions.length, 1);
  assert.equal(mlmFinal.questions[0].q, String(mlmQs[1][3]));
  const mixFinal = env.ctx.getQuiz('aiMix00001');
  assert.equal(mixFinal.questions.length, 5);
  assert.ok(mixFinal.questions.some(function (q) { return q.q === String(mixQs[1][3]); }), 'سوال تأییدشده در آزمون است (ترتیب تصادفی)');
  assert.equal(JSON.stringify(mixFinal).indexOf(String(mixQs[0][3])), -1, 'سوال ردشده از آزمون حذف شد');

  // لغو تأیید: سوال به انتظار برمی‌گردد و از آزمون می‌رود
  env.setEmail('hadi@bimebazar.com');
  assert.equal(env.ctx.reviewQuestions({ ids: [mlmQs[1][0]], action: 'pending' }).updated, 1);
  const backRow = questionRows(env).find(function (r) { return r[0] === mlmQs[1][0]; });
  assert.equal(backRow[8], 'pending_review');
  assert.equal(backRow[13], '', 'تأییدکننده پاک می‌شود');
  env.setEmail('sara@bimebazar.com');
  assert.match(codeOf(function () { env.ctx.getQuiz('mlmText0001'); }), /آزمونی تعریف نشده/);
});

test('ویرایش سوال توسط مدیر: اعتبارسنجی سخت‌گیرانه، حفظ وضعیت و اعمال فوری در آزمون', function () {
  const env = aiWorld();
  enableAi(env);
  addLesson(env, 'mlmText0001', { name: 'درس متنی MLM.txt' });
  env.ctx.enqueueQuestionJob({ itemId: 'mlmText0001', count: 2 });
  env.ctx.runAiQueueNow();
  const qid = questionRows(env)[0][0];
  const before = questionRows(env)[0];
  const valid = { questionId: qid, question: 'متن ویرایش‌شده سوال؟', options: ['یک', 'دو', 'سه', 'چهار'], answerIndex: 3, explanation: 'توضیح ویرایش‌شده', source: 'درس متنی MLM.txt — صفحه ۷' };

  const bads = [
    { patch: { question: '   ' }, expect: /متن سوال لازم/ },
    { patch: { options: ['یک', 'دو', 'سه'] }, expect: /دقیقاً ۴ گزینه/ },
    { patch: { options: ['یک', '', 'سه', 'چهار'] }, expect: /گزینه خالی/ },
    { patch: { options: ['یک', 'یک', 'سه', 'چهار'] }, expect: /تکراری/ },
    { patch: { answerIndex: 4 }, expect: /گزینه درست/ },
    { patch: { answerIndex: 1.5 }, expect: /گزینه درست/ },
    { patch: { explanation: ' ' }, expect: /توضیح کوتاه/ },
    { patch: { source: '' }, expect: /منبع سوال/ }
  ];
  for (let i = 0; i < bads.length; i++) {
    const payload = Object.assign({}, valid, bads[i].patch);
    const msg = codeOf(function () { env.ctx.saveQuestionEdit(payload); });
    assert.match(msg, bads[i].expect, 'مورد ' + i);
  }
  assert.match(codeOf(function () { env.ctx.saveQuestionEdit(Object.assign({}, valid, { questionId: 'q-missing' })); }), /سوال پیدا نشد/);
  assert.deepEqual(questionRows(env)[0], before, 'ویرایش نامعتبر چیزی را تغییر نمی‌دهد');

  const beforeEditMs = Date.now();
  while (Date.now() === beforeEditMs) { /* یک میلی‌ثانیه صبر تا UpdatedAt از CreatedAt جلو بزند */ }
  const saved = env.ctx.saveQuestionEdit(valid);
  assert.equal(saved.ok, true);
  const row = questionRows(env)[0];
  assert.equal(row[3], 'متن ویرایش‌شده سوال؟');
  assert.deepEqual(JSON.parse(row[4]), ['یک', 'دو', 'سه', 'چهار']);
  assert.equal(row[5], 3);
  assert.equal(row[6], 'توضیح ویرایش‌شده');
  assert.equal(row[7], 'درس متنی MLM.txt — صفحه ۷');
  assert.equal(row[8], 'pending_review', 'ویرایش وضعیت تأیید را عوض نمی‌کند');
  assert.equal(row[12] !== row[11], true, 'UpdatedAt عوض شد');

  // مدیر نمی‌تواند با ویرایش وضعیت را تغییر دهد
  env.ctx.saveQuestionEdit(Object.assign({}, valid, { status: 'approved', approvedBy: 'hacker' }));
  assert.equal(questionRows(env)[0][8], 'pending_review');
  assert.equal(questionRows(env)[0][13], '');

  // تأیید و نمایش نسخه ویرایش‌شده در آزمون
  env.ctx.reviewQuestions({ ids: [qid], action: 'approve' });
  env.setEmail('sara@bimebazar.com');
  const quiz = env.ctx.getQuiz('mlmText0001');
  assert.equal(quiz.questions.length, 1);
  assert.equal(quiz.questions[0].q, 'متن ویرایش‌شده سوال؟');
  assert.deepEqual(Array.from(quiz.questions[0].options).sort(), ['یک', 'دو', 'سه', 'چهار'].sort(), 'گزینه‌ها تصادفی نمایش داده می‌شوند');
  const sub = env.ctx.submitQuiz('mlmText0001', [3]);
  assert.equal(sub.correct, 1);
  assert.equal(sub.review[0].correct, 3);

  // ویرایش بعد از تأیید هم فوری در آزمون اعمال می‌شود و وضعیت تأیید می‌ماند
  env.setEmail('hadi@bimebazar.com');
  env.ctx.saveQuestionEdit(Object.assign({}, valid, { question: 'ویرایش دوم بعد از تأیید؟', answerIndex: 1 }));
  env.setEmail('sara@bimebazar.com');
  const quiz2 = env.ctx.getQuiz('mlmText0001');
  assert.equal(quiz2.questions[0].q, 'ویرایش دوم بعد از تأیید؟');
  assert.equal(env.ctx.submitQuiz('mlmText0001', [1]).correct, 1);
  assert.equal(questionRows(env)[0][8], 'approved');
});

test('زمان‌بند خودکار: setupAcademy و دکمه مدیر آن را یک بار می‌سازند و تکرار نمی‌شود', function () {
  const env = aiWorld();
  function aiTriggers() { return env.state.triggers.filter(function (t) { return t.handler === 'processAiQueue'; }); }
  assert.equal(aiTriggers().length, 1);
  assert.equal(aiTriggers()[0].minutes, 5);
  assert.equal(env.ctx.getAiData().settings.triggerInstalled, true);
  assert.equal(env.state.triggers.filter(function (t) { return t.handler === 'processLessonReminders'; }).length, 1, 'زمان‌بند یادآوری هم ساخته می‌شود');

  const again = env.ctx.setupAcademy();
  assert.equal(again.ok, true);
  assert.equal(again.aiTrigger, true);
  assert.equal(aiTriggers().length, 1, 'زمان‌بند تکراری ساخته نمی‌شود');
  assert.equal(env.ctx.ensureAiTrigger_(), true);
  assert.equal(aiTriggers().length, 1);

  env.state.triggers = env.state.triggers.filter(function (t) { return t.handler !== 'processAiQueue'; });
  assert.equal(env.ctx.getAiData().settings.triggerInstalled, false);
  const installed = env.ctx.installAiTrigger();
  assert.equal(installed.settings.triggerInstalled, true);
  assert.equal(aiTriggers().length, 1);
  assert.equal(aiTriggers()[0].handler, 'processAiQueue');
  assert.equal(aiTriggers()[0].minutes, 5);
  env.ctx.installAiTrigger();
  assert.equal(aiTriggers().length, 1);
});
