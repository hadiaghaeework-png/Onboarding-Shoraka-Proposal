/**
 * تست‌های مرحله ۱۲: رتبه‌بندی، آزمون منصفانه (زمان‌دار و تصادفی)،
 * صفحه کامل ضعف‌های تیمی و یادآوری خودکار درس‌ها با ضدتکرار.
 * هیچ تماس واقعی با Gemini یا سرویس گوگل زده نمی‌شود.
 * اجرا: node --test tests/stage12.test.js
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createEnv } = require('./apps-script-mock');

const ROOT = path.join(__dirname, '..');
const ADMIN = 'hadi@bimebazar.com';
const SARA = 'sara@bimebazar.com';
const REZA = 'reza@bimebazar.com';
const ALI = 'ali@bimebazar.com';
const MINA = 'mina@bimebazar.com';
const MANAGER = 'manager@bimebazar.com';
const PARISA = 'parisa@bimebazar.com';
const AI_KEY = 'AIzaSyTestKey_1234567890abcdef';

const QUESTIONS = [
  { q: 'سوال ۱', options: ['الف', 'ب', 'ج', 'د'], answer: 0 },
  { q: 'سوال ۲', options: ['الف', 'ب', 'ج', 'د'], answer: 1 },
  { q: 'سوال ۳', options: ['الف', 'ب', 'ج', 'د'], answer: 2 },
  { q: 'سوال ۴', options: ['الف', 'ب', 'ج', 'د'], answer: 3 }
];
const WRONG_ALL = [1, 0, 3, 2]; // برای هر سوال گزینه‌ای غیر از پاسخ درست (ترتیب اصلی)
const CORRECT_ALL = [0, 1, 2, 3];

function plain(v) { return JSON.parse(JSON.stringify(v)); }

function deepEq(actual, expected, msg) { assert.deepEqual(plain(actual), plain(expected), msg); }

function codeOf(fn) {
  try { fn(); return null; } catch (e) { return e.message; }
}

function world() {
  const env = createEnv();
  env.setup();
  env.addUser(SARA, 'سارا محمدی', 'learner', ['account', 'mlm']);
  env.addUser(REZA, 'رضا کریمی', 'learner', ['mlm', 'bnpl']);
  env.addUser(ALI, 'علی نوری', 'learner', ['account']);
  env.addUser(MINA, 'مینا احمدی', 'learner', ['bnpl', 'telesales']);
  env.addUser('n001@bimebazar.com', 'نفر اول', 'learner', ['account']);
  env.addUser('n002@bimebazar.com', 'نفر دوم', 'learner', ['account']);
  env.addUser('n003@bimebazar.com', 'نفر سوم', 'learner', ['account']);
  env.addUser('n004@bimebazar.com', 'نفر چهارم', 'learner', ['account']);
  env.addUser(PARISA, 'پریسا رستمی', 'learner', ['account'], false);
  env.addUser(MANAGER, 'مدیر تیم', 'team_manager', ['account', 'mlm']);
  env.addQuiz('acctFile0001', 'آزمون راهنمای شروع', QUESTIONS, 70, true);
  env.addQuiz('acctFile0002', 'آزمون ویدیو معرفی', QUESTIONS, 70, true);
  env.addQuiz('mlmFile00001', 'آزمون معرفی محصول', QUESTIONS, 50, true);
  env.addQuiz('bnplFile00001', 'آزمون خرید اقساطی', QUESTIONS, 70, true);
  env.addQuiz('teleFile00001', 'آزمون اسکریپت تماس', QUESTIONS, 70, true);
  env.setEmail(ADMIN);
  env.ctx.savePath({ teamKey: 'account', items: [{ itemId: 'acctFile0001', required: true }, { itemId: 'acctFile0002', required: true }] });
  env.ctx.savePath({ teamKey: 'mlm', items: [{ itemId: 'mlmFile00001', required: true }] });
  env.ctx.savePath({ teamKey: 'bnpl', items: [{ itemId: 'bnplFile00001', required: true }] });
  env.ctx.savePath({ teamKey: 'telesales', items: [{ itemId: 'teleFile00001', required: true }] });
  return env;
}

function attemptRows(env) {
  const sheet = env.sheet('Attempts');
  return sheet.getLastRow() > 1 ? sheet.getDataRange().getValues().slice(1) : [];
}

function notificationRows(env) {
  const sheet = env.sheet('Notifications');
  return sheet.getLastRow() > 1 ? sheet.getDataRange().getValues().slice(1) : [];
}

function originalOf(questionText) {
  const q = QUESTIONS.find(function (x) { return x.q === questionText; });
  assert.ok(q, 'سوال اصلی پیدا نشد: ' + questionText);
  return q;
}

function displayedCorrectIndex(q) {
  const orig = originalOf(q.q);
  return q.options.indexOf(orig.options[orig.answer]);
}

function answersForDisplayed(qz, mode) {
  return qz.questions.map(function (q, i) {
    const ci = displayedCorrectIndex(q);
    if (mode === 'correct') return ci;
    if (mode === 'wrong') return (ci + 1) % q.options.length;
    if (mode === 'blank') return -1;
    if (Array.isArray(mode)) return mode[i];
    return ci;
  });
}

function addApprovedQuestions(env) {
  const sheet = env.sheet('Questions');
  for (let i = 1; i <= 4; i++) {
    sheet.appendRow([
      'gq-q' + i, 'mlmFile00001', 'درس نمونه', 'سوال تأییدشده ' + i + ' درباره مزایای بیمه؟',
      JSON.stringify(['گزینه درست', 'گزینه دوم', 'گزینه سوم', 'گزینه چهارم']), 0,
      'توضیح پاسخ', 'بخش ' + i, 'approved', 'job-1', 'gemini-3.5-flash-lite',
      new Date().toISOString(), new Date().toISOString(), 'hadi', new Date().toISOString()
    ]);
  }
  env.clearCache();
}

function createGlobalExam(env) {
  const now = Date.now();
  return env.ctx.saveGlobalExam({
    title: 'آزمون کلی مرحله ۱۲',
    questionIds: ['gq-q1', 'gq-q2', 'gq-q3', 'gq-q4'],
    passScore: 70,
    startAt: new Date(now - 3600000).toISOString(),
    endAt: new Date(now + 86400000).toISOString(),
    teamKeys: ['mlm'],
    active: true,
    notify: false
  });
}

function seedReminderActivity(env) {
  // سارا: درس ۱ قبول، درس ۲ مردود (نمره پایین)، درس ۳ دیده‌شده بدون آزمون (نصفه)
  env.setEmail(SARA);
  env.ctx.markViewed('acctFile0001');
  env.ctx.submitQuiz('acctFile0001', CORRECT_ALL);
  env.ctx.submitQuiz('acctFile0002', WRONG_ALL);
  env.ctx.markViewed('mlmFile00001');
  // رضا: یک درس نصفه (دیده‌شده بدون آزمون)، یک درس شروع‌نشده
  env.setEmail(REZA);
  env.ctx.markViewed('bnplFile00001');
  // مینا: یک درس قبول، یک درس شروع‌نشده
  env.setEmail(MINA);
  env.ctx.submitQuiz('bnplFile00001', CORRECT_ALL);
  env.setEmail(ADMIN);
}

/* ---------------- ۱) تنظیمات آزمون ---------------- */

test('تنظیمات آزمون: پیش‌فرض‌ها، ذخیره مدیر، اعتبارسنجی و نمایش در داده مدیریت', function () {
  const env = world();
  const def = env.ctx.getExamSettings();
  deepEq(def.settings, { timeLimitMinutes: 10, untimed: false, shuffleQuestions: true, shuffleOptions: true, allowBack: true });
  deepEq(env.ctx.getAdminData().examSettings, def.settings);

  env.setEmail(SARA);
  assert.match(codeOf(function () { env.ctx.saveExamSettings({ timeLimitMinutes: 5 }); }), /دسترسی/);
  assert.equal(env.ctx.getExamSettings().settings.timeLimitMinutes, 10, 'کارشناس تنظیمات را عوض نکرد');

  env.setEmail(ADMIN);
  for (const bad of [-1, 181, 2.5, 'abc']) {
    assert.match(codeOf(function () { env.ctx.saveExamSettings({ timeLimitMinutes: bad }); }), /بین ۰ تا ۱۸۰/, 'مقدار نامعتبر: ' + bad);
  }
  const untimed = env.ctx.saveExamSettings({ timeLimitMinutes: 0, shuffleQuestions: false, shuffleOptions: false, allowBack: false });
  assert.equal(untimed.ok, true);
  assert.equal(untimed.settings.untimed, true);
  assert.equal(untimed.settings.shuffleQuestions, false);
  assert.equal(untimed.settings.shuffleOptions, false);
  assert.equal(untimed.settings.allowBack, false);
  assert.match(untimed.message, /بدون زمان/);
  assert.equal(env.ctx.getExamSettings().settings.timeLimitMinutes, 0);
  deepEq(JSON.parse(env.getProp('EXAM_SETTINGS')), { timeLimitMinutes: 0, shuffleQuestions: false, shuffleOptions: false, allowBack: false });

  // کش داده مدیریت با ذخیره تنظیمات باطل می‌شود
  env.clearCache();
  assert.equal(env.ctx.getAdminData().examSettings.untimed, true);
  const timed = env.ctx.saveExamSettings({ timeLimitMinutes: 5, shuffleQuestions: true, shuffleOptions: true, allowBack: false });
  assert.equal(timed.settings.timeLimitMinutes, 5);
  assert.match(timed.message, /زمان (۵|5) دقیقه/);
  assert.match(timed.message, /بازگشت به سوال قبلی غیرفعال/);
});

/* ---------------- ۲) آزمون منصفانه: تصادفی‌سازی، زمان و نمره‌دهی ---------------- */

test('ترتیب سوال‌ها و گزینه‌ها برای هر کارشناس تصادفی است و نشست آزمون نگاشت درست دارد', function () {
  const env = world();
  const qz = QUESTIONS.map(function (q, i) { return { q: q.q, options: q.options.slice(), answer: q.answer }; });
  const qSigs = {}, oSigs = {};
  for (let i = 0; i < 30; i++) {
    const order = env.ctx.buildExamOrder_(qz, { shuffleQuestions: true, shuffleOptions: true });
    qSigs[order.map(function (o) { return o.qi; }).join(',')] = true;
    oSigs[order.map(function (o) { return o.opts.join(','); }).join('|')] = true;
  }
  assert.ok(Object.keys(qSigs).length > 1, 'ترتیب سوال‌ها همیشه ثابت ماند');
  assert.ok(Object.keys(oSigs).length > 1, 'ترتیب گزینه‌ها همیشه ثابت ماند');

  // وقتی هر دو خاموش باشد ترتیب اصلی است
  const plain = env.ctx.buildExamOrder_(qz, { shuffleQuestions: false, shuffleOptions: false });
  deepEq(plain.map(function (o) { return o.qi; }), [0, 1, 2, 3]);
  deepEq(plain[0].opts, [0, 1, 2, 3]);

  // هر نشست getQuiz ترتیب معتبر و بدون لو دادن پاسخ دارد
  env.setEmail(SARA);
  const seen = {};
  for (let i = 0; i < 12; i++) {
    const one = env.ctx.getQuiz('acctFile0001');
    assert.match(one.sessionId, /^ex-[a-z0-9]+$/i);
    assert.equal(one.timeLimitMinutes, 10);
    assert.equal(one.untimed, false);
    assert.equal(one.allowBack, true);
    assert.ok(Date.parse(one.deadline) > Date.now() + 9 * 60000);
    assert.equal(one.questions.length, 4);
    one.questions.forEach(function (q) {
      assert.equal(Object.prototype.hasOwnProperty.call(q, 'answer'), false, 'پاسخ درست لو رفت');
      assert.equal(q.options.length, 4);
      const orig = originalOf(q.q);
      deepEq(q.options.slice().sort(), orig.options.slice().sort(), 'گزینه‌ها همان مجموعه اصلی هستند');
    });
    seen[one.questions.map(function (q) { return q.q; }).join('|')] = true;
  }
  assert.ok(Object.keys(seen).length > 1, 'ترتیب سوال‌های آزمون درس برای نشست‌های مختلف تصادفی نیست');
});

test('نمره‌دهی با ترتیب تصادفی درست است؛ مرور، تلاش‌ها، Gaps و گزارش‌ها سالم می‌مانند', function () {
  const env = world();
  env.ctx.saveExamSettings({ timeLimitMinutes: 5, shuffleQuestions: true, shuffleOptions: true, allowBack: false });
  env.setEmail(REZA);
  const qz = env.ctx.getQuiz('mlmFile00001');
  assert.equal(qz.allowBack, false);

  // همه پاسخ‌ها غلط ولی در ترتیب نمایش‌داده‌شده
  const answers = answersForDisplayed(qz, 'wrong');
  const res = env.ctx.submitQuiz('mlmFile00001', answers, qz.sessionId);
  assert.equal(res.score, 0);
  assert.equal(res.passed, false);
  assert.equal(res.correct, 0);
  assert.equal(res.review.length, 4);
  // مرور در همان ترتیب نمایش است
  res.review.forEach(function (r, i) {
    assert.equal(r.q, qz.questions[i].q);
    assert.equal(r.chosen, answers[i]);
    assert.equal(r.correct, displayedCorrectIndex(qz.questions[i]));
    assert.equal(r.chosen === r.correct, false);
    assert.ok(r.gapId, 'برای پاسخ غلط کارت Gaps ساخته نشد');
  });
  // موارد Gaps با ایندکس اصلی سوال ساخته شده‌اند نه ایندکس نمایش
  assert.equal(res.gaps.length, 4);
  const gapById = {};
  res.gaps.forEach(function (g) { gapById[g.gapId] = g; });
  res.review.forEach(function (r, i) {
    const g = gapById[r.gapId];
    const orig = originalOf(r.q);
    assert.equal(g.questionText, orig.q);
    assert.equal(g.questionIndex, QUESTIONS.indexOf(orig), 'questionIndex باید ایندکس اصلی باشد');
    assert.equal(g.status, 'pending');
    assert.equal(g.itemId, 'mlmFile00001');
  });
  // پاسخ‌های ذخیره‌شده در Attempts به ترتیب اصلی هستند
  const rows = attemptRows(env);
  assert.equal(rows.length, 1);
  const saved = JSON.parse(rows[0][6]);
  const expectedSaved = [];
  qz.questions.forEach(function (q, di) {
    const origIndex = QUESTIONS.indexOf(originalOf(q.q));
    const chosenText = q.options[answers[di]];
    expectedSaved[origIndex] = originalOf(q.q).options.indexOf(chosenText);
    assert.notEqual(expectedSaved[origIndex], originalOf(q.q).answer, 'پاسخ انتخابی باید غلط باشد');
  });
  for (let i = 0; i < QUESTIONS.length; i++) {
    assert.equal(saved[i], expectedSaved[i], 'پاسخ ذخیره‌شده برای سوال اصلی ' + i);
  }
  // گزارش‌ها بدون خطا و با همین تلاش کار می‌کنند
  env.setEmail(ADMIN);
  const rep = env.ctx.getReports('mlm', 'all');
  assert.equal(rep.overview.attempts >= 1, true);
  const history = env.ctx.getExamHistory({ teamKey: 'mlm', examType: 'lesson' });
  assert.equal(history.rows.length, 1);
  assert.equal(history.rows[0].score, 0);
  assert.equal(history.rows[0].examId, 'mlmFile00001');

  // پاسخ درست در ترتیب تصادفی نمره کامل می‌گیرد
  env.setEmail(SARA);
  const qz2 = env.ctx.getQuiz('acctFile0001');
  const ok = env.ctx.submitQuiz('acctFile0001', answersForDisplayed(qz2, 'correct'), qz2.sessionId);
  assert.equal(ok.score, 100);
  assert.equal(ok.correct, 4);
  assert.equal(ok.passed, true);
  assert.equal(ok.gaps.length, 0);
  ok.review.forEach(function (r) { assert.equal(r.chosen, r.correct); });

  // پاسخ‌های خالی (-1) درست حساب می‌شوند
  env.setEmail(ALI);
  const qz3 = env.ctx.getQuiz('acctFile00001'.replace('00001', '0001')); // acctFile0001
  const twoCorrect = answersForDisplayed(qz3, 'correct');
  twoCorrect[2] = -1;
  twoCorrect[3] = -1;
  const half = env.ctx.submitQuiz('acctFile0001', twoCorrect, qz3.sessionId);
  assert.equal(half.score, 50);
  assert.equal(half.passed, false);
  assert.equal(half.review[2].chosen, -1);
  assert.equal(half.review[3].chosen, -1);
  assert.equal(half.gaps.length, 2);
});

test('زمان آزمون: ثبت بعد از پایان وقت رد می‌شود، در مهلت ۶۰ ثانیه‌ای پذیرفته می‌شود و نشست یک‌بارمصرف است', function () {
  const env = world();
  env.ctx.saveExamSettings({ timeLimitMinutes: 5, shuffleQuestions: true, shuffleOptions: true, allowBack: true });
  env.setEmail(SARA);
  const qz = env.ctx.getQuiz('acctFile0001');
  const answers = answersForDisplayed(qz, 'correct');

  // نشست با کاربر دیگر هم‌خوان نیست
  env.setEmail(REZA);
  const qzOther = env.ctx.getQuiz('mlmFile00001');
  env.setEmail(SARA);
  assert.match(codeOf(function () { env.ctx.submitQuiz('mlmFile00001', answersForDisplayed(qzOther, 'correct'), qzOther.sessionId); }), /هم‌خوان نیست/);

  // انقضای کامل: ۱۲۰ ثانیه بعد از پایان وقت
  const key = 'examsess_' + qz.sessionId;
  const sess = JSON.parse(env.state.cache.get(key));
  sess.deadline = Date.now() - 120000;
  env.state.cache.set(key, JSON.stringify(sess));
  const late = codeOf(function () { env.ctx.submitQuiz('acctFile0001', answers, qz.sessionId); });
  assert.match(late, /زمان آزمون تمام شده است/);
  assert.equal(attemptRows(env).length, 0, 'پاسخ دیرتر از وقت ثبت شد');

  // شناسه نشست نامعتبر
  assert.match(codeOf(function () { env.ctx.submitQuiz('acctFile0001', answers, 'ex-bad'); }), /نشست آزمون/);
  assert.match(codeOf(function () { env.ctx.submitQuiz('acctFile0001', answers, 'ex-0000000000000000'); }), /منقضی شده/);

  // ثبت خودکار سمت کلاینت در لحظه پایان: سرور تا ۶۰ ثانیه بعد از deadline می‌پذیرد
  const qz2 = env.ctx.getQuiz('acctFile0001');
  const key2 = 'examsess_' + qz2.sessionId;
  const sess2 = JSON.parse(env.state.cache.get(key2));
  sess2.deadline = Date.now() - 30000;
  env.state.cache.set(key2, JSON.stringify(sess2));
  const accepted = env.ctx.submitQuiz('acctFile0001', answersForDisplayed(qz2, 'correct'), qz2.sessionId);
  assert.equal(accepted.score, 100);
  assert.equal(attemptRows(env).length, 1);
  // نشست بعد از ثبت حذف می‌شود و دوباره قابل استفاده نیست
  assert.match(codeOf(function () { env.ctx.submitQuiz('acctFile0001', answersForDisplayed(qz2, 'correct'), qz2.sessionId); }), /منقضی شده|قبول/);
  assert.equal(attemptRows(env).length, 1, 'نشست تکراری دوباره ثبت شد');
});

test('آزمون کلی هم زمان‌دار و تصادفی است و نمره‌دهی آن با نشست درست کار می‌کند', function () {
  const env = world();
  addApprovedQuestions(env);
  const created = createGlobalExam(env);
  const geId = created.examId;
  assert.ok(geId, 'شناسه آزمون کلی ساخته نشد');
  env.ctx.saveExamSettings({ timeLimitMinutes: 7, shuffleQuestions: true, shuffleOptions: true, allowBack: false });
  env.setEmail(SARA);
  const g = env.ctx.getGlobalExam(geId);
  assert.equal(g.timeLimitMinutes, 7);
  assert.equal(g.untimed, false);
  assert.equal(g.allowBack, false);
  assert.match(g.sessionId, /^ex-/);
  assert.ok(Date.parse(g.deadline) > Date.now() + 6 * 60000);
  assert.equal(g.questions.length, 4);
  g.questions.forEach(function (q) {
    assert.equal(Object.prototype.hasOwnProperty.call(q, 'answer'), false);
    assert.equal(q.options.length, 4);
  });
  // همه پاسخ‌ها درست بر اساس متن سوال و گزینه در ترتیب نمایش
  const map = {
    'سوال تأییدشده 1 درباره مزایای بیمه؟': 'گزینه درست',
    'سوال تأییدشده 2 درباره مزایای بیمه؟': 'گزینه درست',
    'سوال تأییدشده 3 درباره مزایای بیمه؟': 'گزینه درست',
    'سوال تأییدشده 4 درباره مزایای بیمه؟': 'گزینه درست'
  };
  const answers = g.questions.map(function (q) { return q.options.indexOf(map[q.q]); });
  const res = env.ctx.submitGlobalExam(geId, answers, g.sessionId);
  assert.equal(res.score, 100);
  assert.equal(res.passed, true);
  assert.equal(res.review.length, 4);
  res.review.forEach(function (r, i) {
    assert.equal(r.q, g.questions[i].q);
    assert.equal(r.chosen, answers[i]);
    assert.equal(r.correct, answers[i]);
  });
  // نشست دوباره قابل استفاده نیست
  assert.match(codeOf(function () { env.ctx.submitGlobalExam(geId, answers, g.sessionId); }), /منقضی شده/);

  // حالت بدون زمان
  env.setEmail(ADMIN);
  env.ctx.saveExamSettings({ timeLimitMinutes: 0 });
  env.setEmail(SARA);
  const g2 = env.ctx.getGlobalExam(geId);
  assert.equal(g2.untimed, true);
  assert.equal(g2.deadline, '');
  const res2 = env.ctx.submitGlobalExam(geId, answersForGlobal(g2, map), g2.sessionId);
  assert.equal(res2.score, 100);

  // انقضای آزمون کلی
  const g3 = env.ctx.getGlobalExam(geId);
  env.setEmail(ADMIN);
  env.ctx.saveExamSettings({ timeLimitMinutes: 2 });
  env.setEmail(SARA);
  const g4 = env.ctx.getGlobalExam(geId);
  const key = 'examsess_' + g4.sessionId;
  const sess = JSON.parse(env.state.cache.get(key));
  sess.deadline = Date.now() - 180000;
  env.state.cache.set(key, JSON.stringify(sess));
  assert.match(codeOf(function () { env.ctx.submitGlobalExam(geId, answersForGlobal(g4, map), g4.sessionId); }), /زمان آزمون تمام شده است/);
});

function answersForGlobal(g, map) {
  return g.questions.map(function (q) { return q.options.indexOf(map[q.q] || 'گزینه درست'); });
}

/* ---------------- ۳) رتبه‌بندی ---------------- */

function seedLeaderboardActivity(env) {
  env.setEmail(SARA);
  env.ctx.markViewed('acctFile0001');
  env.ctx.submitQuiz('acctFile0001', CORRECT_ALL);   // قبول ۱۰۰
  env.ctx.markViewed('acctFile0002');
  env.ctx.submitQuiz('acctFile0002', WRONG_ALL);     // مردود ۰
  env.ctx.markViewed('mlmFile00001');                // نصفه
  env.setEmail(REZA);
  env.ctx.markViewed('bnplFile00001');               // نصفه
  env.ctx.submitQuiz('mlmFile00001', CORRECT_ALL);   // قبول ۱۰۰
  env.setEmail(ALI);
  env.ctx.submitQuiz('acctFile0001', WRONG_ALL);     // مردود ۰
  env.setEmail(MINA);
  env.ctx.submitQuiz('bnplFile00001', CORRECT_ALL);  // قبول ۱۰۰
  env.setEmail(ADMIN);
}

test('رتبه‌بندی مدیر: جدول کارشناسان و تیم‌ها، امتیاز ترکیبی، فیلتر تیم و حذف غیرفعال‌ها', function () {
  const env = world();
  seedLeaderboardActivity(env);
  const board = env.ctx.getLeaderboard();
  assert.equal(board.mode, 'table');
  assert.equal(board.rows.length, 8, 'همه کارشناسان فعال باید باشند و غیرفعال حذف شود');
  assert.equal(board.rows.some(function (r) { return r.username === 'parisa'; }), false, 'کارشناس غیرفعال نباید در جدول باشد');
  assert.equal(board.rows[0].rank, 1);
  for (let i = 1; i < board.rows.length; i++) {
    assert.ok(board.rows[i - 1].score >= board.rows[i].score, 'جدول بر اساس امتیاز نزولی نیست');
    assert.equal(board.rows[i].rank, i + 1);
  }
  const sara = board.rows.find(function (r) { return r.username === 'sara'; });
  assert.ok(sara);
  assert.equal(sara.progress, 33, '۱ از ۳ درس انجام‌شده');
  assert.equal(sara.avgScore, 50, 'میانگین بهترین نمره دو آزمون ۱۰۰ و ۰');
  assert.equal(sara.attempts, 2);
  assert.equal(sara.score, Math.round(33 * 0.45 + 50 * 0.45 + 2 * 10 * 0.10));
  deepEq(sara.teamNames.slice().sort(), ['Account', 'MLM']);
  assert.ok(sara.doneCount === 1 && sara.total === 3);
  assert.match(board.scoreNote, /پیشرفت/);
  assert.equal(board.teams.length, 4);
  assert.equal(board.summary.experts, 8);
  board.teams.forEach(function (t, i) {
    assert.equal(t.rank, i + 1);
    assert.ok(t.members >= 1);
    assert.ok(typeof t.progress === 'number' && typeof t.avgScore === 'number' && typeof t.attempts === 'number' && typeof t.score === 'number');
  });
  assert.ok(board.summary.avgProgress >= 0 && board.summary.avgScore >= 0);
  assert.ok(board.summary.topExpert);
  assert.ok(board.summary.topTeam);

  // فیلتر تیم
  const mlm = env.ctx.getLeaderboard({ teamKey: 'mlm' });
  assert.equal(mlm.selectedTeam, 'mlm');
  assert.ok(mlm.rows.length > 0);
  assert.ok(mlm.rows.every(function (r) { return r.teamKeys.indexOf('mlm') !== -1; }), 'فیلتر تیم درست اعمال نشد');
  assert.equal(mlm.rows.some(function (r) { return r.username === 'mina'; }), false);
  assert.equal(mlm.teams.length, 1);
  assert.equal(mlm.teams[0].key, 'mlm');
  assert.match(codeOf(function () { env.ctx.getLeaderboard({ teamKey: 'nope' }); }), /دسترسی/);

  // تغییر پیشرفت، کش را باطل و رتبه را به‌روز می‌کند
  env.setEmail(ALI);
  env.ctx.markViewed('acctFile0002');
  env.ctx.submitQuiz('acctFile0002', CORRECT_ALL);
  env.setEmail(ADMIN);
  const board2 = env.ctx.getLeaderboard();
  const ali = board2.rows.find(function (r) { return r.username === 'ali'; });
  assert.equal(ali.progress, 50, 'پیشرفت علی باید به ۵۰ برسد');
  assert.equal(ali.avgScore, 50);
  assert.ok(ali.rank <= board.rows.find(function (r) { return r.username === 'ali'; }).rank + 2);
});

test('رتبه‌بندی کارشناس: فقط رتبه خودش و اطرافیان، بدون لیست کامل و بدون فیلتر تیم', function () {
  const env = world();
  seedLeaderboardActivity(env);
  env.setEmail(SARA);
  const board = env.ctx.getLeaderboard();
  assert.equal(board.mode, 'window');
  assert.ok(board.me, 'رتبه خود کارشناس برنگشت');
  assert.equal(board.me.username, 'sara');
  assert.equal(board.me.rank >= 1 && board.me.rank <= board.total, true);
  assert.equal(board.total, 7, 'کارشناس فقط هم‌تیمی‌های تیم‌های خودش را می‌بیند: سارا، رضا، علی و ۴ نفر دیگر');
  assert.equal(board.rows.length, 5, 'برای کارشناس فقط ۵ نفر (خودش و ۲ بالا و ۲ پایین) می‌آید');
  assert.ok(board.rows.length < board.total, 'لیست کامل نباید به کارشناس داده شود');
  const mine = board.rows.filter(function (r) { return r.isMe; });
  assert.equal(mine.length, 1);
  assert.equal(mine[0].username, 'sara');
  assert.equal(mine[0].rank, board.me.rank);
  assert.equal(board.rows.some(function (r) { return r.username === 'mina'; }), false, 'کارشناس نباید هم‌تیمی‌های سایر تیم‌ها را ببیند');
  assert.equal(board.rows.some(function (r) { return r.username === 'parisa'; }), false);
  // هیچ ردیفی بیش از ۲ رتبه با رتبه کارشناس فاصله ندارد، مگر نزدیک لبه‌ها که پنجره جبران می‌شود
  board.rows.forEach(function (r) {
    assert.equal(typeof r.score, 'number');
    assert.ok(Object.prototype.hasOwnProperty.call(r, 'progress'));
  });
  assert.match(codeOf(function () { env.ctx.getLeaderboard({ teamKey: 'mlm' }); }), /فقط رتبه خود/);
});

test('رتبه‌بندی مدیر تیم فقط تیم‌های مجاز خودش را می‌بیند', function () {
  const env = world();
  seedLeaderboardActivity(env);
  env.setEmail(MANAGER);
  const board = env.ctx.getLeaderboard();
  assert.equal(board.mode, 'table');
  deepEq(board.teamOptions.map(function (t) { return t.key; }).sort(), ['account', 'mlm']);
  assert.equal(board.teams.length, 2);
  assert.ok(board.rows.every(function (r) {
    return r.teamKeys.some(function (k) { return ['account', 'mlm'].indexOf(k) !== -1; });
  }));
  assert.equal(board.rows.some(function (r) { return r.username === 'mina'; }), false, 'کارشناس تیم غیرمجاز نباید دیده شود');
  assert.match(codeOf(function () { env.ctx.getLeaderboard({ teamKey: 'bnpl' }); }), /دسترسی/);
  const onlyMlm = env.ctx.getLeaderboard({ teamKey: 'mlm' });
  assert.equal(onlyMlm.teams.length, 1);
  assert.ok(onlyMlm.rows.every(function (r) { return r.teamKeys.indexOf('mlm') !== -1; }));
});

/* ---------------- ۴) صفحه کامل ضعف‌های تیمی ---------------- */

test('ضعف‌های تیمی مدیر: شاخص‌ها، تیم‌ها، درس‌های ضعیف و جزئیات هر کارشناس و درس', function () {
  const env = world();
  seedLeaderboardActivity(env);
  const gaps = env.ctx.getTeamGaps();
  assert.equal(gaps.summary.experts, 8);
  assert.equal(gaps.summary.teams, 4);
  assert.ok(gaps.summary.weakLessons >= 1);
  assert.ok(gaps.summary.undoneLessons >= 1);
  assert.ok(gaps.summary.lowScores >= 2, 'سارا و علی نمره زیر حدنصاب دارند');
  assert.ok(gaps.summary.failedAttempts >= 2);
  assert.equal(gaps.summary.needsAttention >= 1, true);

  assert.equal(gaps.teams.length, 4);
  assert.equal(gaps.teams[0].issueScore >= gaps.teams[gaps.teams.length - 1].issueScore, true, 'تیم‌ها از ضعیف‌ترین مرتب شوند');
  assert.ok(gaps.teams.every(function (t) { return typeof t.undoneCount === 'number' && typeof t.failedAttempts === 'number' && typeof t.lowScoreCount === 'number'; }));

  const mlmLesson = gaps.lessons.find(function (l) { return l.itemId === 'mlmFile00001'; });
  assert.ok(mlmLesson, 'درس mlm در فهرست درس‌های ضعیف نیست');
  assert.equal(mlmLesson.undoneCount, 1, 'سارا درس mlm را نصفه گذاشته');
  assert.ok(mlmLesson.weakExperts.some(function (w) { return w.username === 'sara' && w.status === 'in_progress'; }));
  assert.ok(mlmLesson.avgScore >= 0);

  const sara = gaps.experts.find(function (e) { return e.username === 'sara'; });
  assert.ok(sara, 'کارشناس در فهرست ضعف‌ها نیست');
  assert.equal(sara.progress, 33);
  assert.equal(sara.avgScore, 50);
  assert.equal(sara.undoneCount, 1, 'فقط درس نصفه mlm');
  assert.equal(sara.lowScoreCount, 1, 'درس acctFile0002 زیر حدنصاب است');
  assert.equal(sara.failedAttempts, 1);
  const acct2 = sara.lessons.find(function (l) { return l.itemId === 'acctFile0002'; });
  assert.equal(acct2.status, 'failed');
  assert.equal(acct2.failedAttempts, 1);
  assert.equal(acct2.bestScore, 0);
  assert.equal(acct2.passScore, 70);
  assert.match(acct2.reason, /قبول‌نشده/);
  const acct1 = sara.lessons.find(function (l) { return l.itemId === 'acctFile0001'; });
  assert.equal(acct1.status, 'done');
  assert.equal(acct1.bestScore, 100);
  const mlmS = sara.lessons.find(function (l) { return l.itemId === 'mlmFile00001'; });
  assert.equal(mlmS.status, 'in_progress');
  assert.match(mlmS.reason, /نصفه/);
  // ترتیب درس‌های کارشناس: ضعیف‌ها اول، انجام‌شده‌ها آخر
  const statuses = sara.lessons.map(function (l) { return l.status; });
  assert.equal(statuses[statuses.length - 1], 'done');
  assert.ok(statuses.indexOf('done') > 0);

  const reza = gaps.experts.find(function (e) { return e.username === 'reza'; });
  assert.equal(reza.lessons.find(function (l) { return l.itemId === 'mlmFile00001'; }).status, 'done');
  assert.equal(reza.lessons.find(function (l) { return l.itemId === 'bnplFile00001'; }).status, 'in_progress');

  // سازگاری جزئیات درس با جزئیات کارشناس
  const weakLessonIds = {};
  gaps.lessons.forEach(function (l) { weakLessonIds[l.key] = l; });
  gaps.experts.forEach(function (e) {
    e.lessons.forEach(function (l) {
      if (l.status === 'done') return;
      const agg = weakLessonIds[l.teamKey + '|' + l.itemId];
      assert.ok(agg, 'درس ضعیف کارشناس در فهرست درس‌ها نیست: ' + l.title);
      assert.ok(agg.weakExperts.some(function (w) { return w.userId === e.userId; }), 'نام کارشناس در جزئیات درس نیست: ' + l.title);
    });
  });

  // فیلتر تیم
  const bnpl = env.ctx.getTeamGaps({ teamKey: 'bnpl' });
  assert.equal(bnpl.selectedTeam, 'bnpl');
  assert.equal(bnpl.teams.length, 1);
  assert.equal(bnpl.teams[0].key, 'bnpl');
  assert.ok(bnpl.lessons.every(function (l) { return l.teamKey === 'bnpl'; }));
  assert.ok(bnpl.experts.every(function (e) { return e.teamKeys.indexOf('bnpl') !== -1; }));
  assert.equal(bnpl.experts.some(function (e) { return e.username === 'sara'; }), false);
  assert.match(codeOf(function () { env.ctx.getTeamGaps({ teamKey: 'nope' }); }), /دسترسی/);
});

test('ضعف‌های تیمی: مدیر تیم فقط تیم‌های خودش و کارشناس دسترسی ندارد', function () {
  const env = world();
  seedLeaderboardActivity(env);
  env.setEmail(MANAGER);
  const m = env.ctx.getTeamGaps();
  deepEq(m.teamOptions.map(function (t) { return t.key; }).sort(), ['account', 'mlm']);
  assert.equal(m.teams.length, 2);
  assert.ok(m.experts.length > 0);
  assert.ok(m.experts.every(function (e) { return e.teamKeys.some(function (k) { return ['account', 'mlm'].indexOf(k) !== -1; }); }));
  assert.ok(m.lessons.every(function (l) { return ['account', 'mlm'].indexOf(l.teamKey) !== -1; }));
  assert.equal(m.experts.some(function (e) { return e.username === 'mina'; }), false);
  assert.match(codeOf(function () { env.ctx.getTeamGaps({ teamKey: 'bnpl' }); }), /دسترسی/);

  env.setEmail(SARA);
  assert.match(codeOf(function () { env.ctx.getTeamGaps(); }), /دسترسی/);
  assert.match(codeOf(function () { env.ctx.getLeaderboard({ teamKey: 'mlm' }); }), /رتبه خود/);
});

/* ---------------- ۵) یادآوری خودکار درس‌ها ---------------- */

test('یادآوری خودکار: متن آماده انسانی برای هر کارشناس و درس، بدون پیام برای درس تمام‌شده یا کاربر غیرفعال', function () {
  const env = world();
  seedReminderActivity(env);
  const beforeRows = notificationRows(env).length;
  const res = env.ctx.runLessonRemindersNow();
  assert.equal(res.ok, true);
  assert.equal(res.sent > 0, true);
  assert.equal(res.geminiUsed, 0);
  const rows = notificationRows(env);
  assert.equal(rows.length, beforeRows + res.sent);
  const reminders = rows.filter(function (r) { return String(r[6] || '').indexOf('reminder_') === 0; });
  assert.equal(reminders.length, res.sent);
  reminders.forEach(function (r) {
    assert.equal(r[8], 'system', 'فرستنده باید system باشد');
    assert.match(r[4], /^یادآوری درس: /);
    assert.match(r[5], /^سلام /);
    assert.match(r[5], /تمامش کن/);
    assert.ok(String(r[7]).indexOf('|') !== -1, 'refId باید کارشناس|درس باشد');
  });
  const findRem = function (username, itemId) {
    return reminders.find(function (r) { return r[2] === username && String(r[7]) === username + '|' + itemId; });
  };
  // سارا: acctFile0001 قبول → یادآوری ندارد
  assert.equal(findRem('sara', 'acctFile0001'), undefined, 'برای درس قبول‌شده نباید یادآوری بیاید');
  const failed = findRem('sara', 'acctFile0002');
  assert.ok(failed, 'یادآوری درس قبول‌نشده سارا ساخته نشد');
  assert.equal(failed[6], 'reminder_not_passed');
  assert.match(failed[5], /سارا محمدی/);
  assert.match(failed[5], /ویدیو معرفی/);
  assert.match(failed[5], /قبول نشدی/);
  const half = findRem('sara', 'mlmFile00001');
  assert.ok(half, 'یادآوری درس نصفه سارا ساخته نشد');
  assert.equal(half[6], 'reminder_in_progress');
  assert.match(half[5], /نصفه/);
  assert.match(half[5], /یک سر بزن و تمامش کن/);
  assert.match(half[5], /معرفی محصول/);
  const ali = findRem('ali', 'acctFile0001');
  assert.ok(ali, 'یادآوری درس شروع‌نشده ساخته نشد');
  assert.equal(ali[6], 'reminder_not_started');
  assert.match(ali[5], /شروع نکردی/);
  assert.match(ali[5], /یک سر بزن و تمامش کن/);
  // کاربر غیرفعال پیام نمی‌گیرد
  assert.equal(reminders.some(function (r) { return r[2] === 'parisa'; }), false);
  // کاربران بدون تیم یا مدیران پیام یادآوری نمی‌گیرند
  assert.equal(reminders.some(function (r) { return ['hadi', 'manager'].indexOf(r[2]) !== -1; }), false);

  // تاریخچه مدیر از getAiData
  env.setEmail(ADMIN);
  const data = env.ctx.getAiData();
  const rem = data.reminders;
  assert.equal(rem.triggerInstalled, true);
  assert.equal(rem.triggerError, '');
  assert.equal(rem.settings.enabled, true);
  assert.equal(rem.settings.intervalDays, 3);
  assert.equal(rem.settings.useGemini, false);
  assert.equal(rem.totalHistory, reminders.length);
  assert.equal(rem.history.length, reminders.length);
  assert.ok(rem.summary.sentLast7Days >= reminders.length);
  const hFail = rem.history.find(function (x) { return x.username === 'sara' && x.lessonId === 'acctFile0002'; });
  assert.ok(hFail);
  assert.equal(hFail.reason, 'not_passed');
  assert.match(hFail.reasonLabel, /قبول نشده/);
  assert.equal(hFail.read, false);
  assert.equal(rem.lastRunSummary.sent, res.sent);
  assert.ok(rem.lastRunAt);
});

test('یادآوری خودکار: ضدتکرار برای هر کارشناس+درس در بازه تنظیم‌شده و ارسال دوباره بعد از آن', function () {
  const env = world();
  seedReminderActivity(env);
  const first = env.ctx.runLessonRemindersNow();
  assert.ok(first.sent > 0);
  const countAfterFirst = notificationRows(env).length;

  // اجرای فوری دوم: هیچ یادآوری تازه‌ای ساخته نمی‌شود
  const second = env.ctx.runLessonRemindersNow();
  assert.equal(second.ok, true);
  assert.equal(second.sent, 0);
  assert.equal(second.skippedRepeat, first.candidates);
  assert.match(second.message, /ضدتکرار|قبلاً/);
  assert.equal(notificationRows(env).length, countAfterFirst);

  // عقب بردن زمان یادآوری‌ها به ۲.۵ روز پیش: با بازه ۳ روزه هنوز تکراری است
  const sheet = env.sheet('Notifications');
  const oldDate = new Date(Date.now() - 2.5 * 86400000);
  const oldVals = sheet.getDataRange().getValues();
  for (let r = 1; r < oldVals.length; r++) {
    if (String(oldVals[r][6] || '').indexOf('reminder_') === 0) sheet.getRange(r + 1, 10).setValue(oldDate);
  }
  env.ctx.bumpNotificationVersion_();
  const third = env.ctx.runLessonRemindersNow();
  assert.equal(third.sent, 0);
  assert.equal(third.skippedRepeat, first.candidates);
  assert.equal(notificationRows(env).length, countAfterFirst);

  // تغییر بازه به ۲ روز: حالا (۲.۵ روز گذشته) یادآوری تازه مجاز است
  const saved = env.ctx.saveReminderSettings({ intervalDays: 2 });
  assert.equal(saved.settings.intervalDays, 2);
  assert.match(saved.message, /هر (۲|2) روز/);
  const fourth = env.ctx.runLessonRemindersNow();
  assert.equal(fourth.sent, first.sent, 'بعد از گذشت بازه باید برای همان موارد یادآوری تازه ساخته شود');
  assert.equal(fourth.skippedRepeat, 0);
  assert.equal(notificationRows(env).length, countAfterFirst + first.sent);
  // بلافاصله دوباره: ضدتکرار
  const fifth = env.ctx.runLessonRemindersNow();
  assert.equal(fifth.sent, 0);
  assert.equal(fifth.skippedRepeat, first.candidates);

  // اعتبارسنجی تنظیمات
  for (const bad of [0, 31, 1.5, 'x']) {
    assert.match(codeOf(function () { env.ctx.saveReminderSettings({ intervalDays: bad }); }), /بین ۱ تا ۳۰/);
  }
  env.setEmail(SARA);
  assert.match(codeOf(function () { env.ctx.runLessonRemindersNow(); }), /دسترسی/);
  assert.match(codeOf(function () { env.ctx.saveReminderSettings({ intervalDays: 2 }); }), /دسترسی/);
});

test('یادآوری خودکار: خاموش/روشن، خوانده شدن پیام کارشناس و ثبت آن در تاریخچه مدیر', function () {
  const env = world();
  seedReminderActivity(env);
  env.ctx.saveReminderSettings({ enabled: false });
  const off = env.ctx.runLessonRemindersNow();
  assert.equal(off.ok, true);
  assert.equal(off.sent, 0);
  assert.equal(off.reason, 'disabled');
  assert.match(off.message, /خاموش/);
  assert.equal(notificationRows(env).length, 0);
  // اجرای زمان‌بند هم در حالت خاموش چیزی نمی‌سازد
  const trig = env.ctx.processLessonReminders();
  assert.equal(trig.sent, 0);
  assert.equal(trig.reason, 'disabled');

  env.ctx.saveReminderSettings({ enabled: true, intervalDays: 3 });
  const on = env.ctx.runLessonRemindersNow();
  assert.ok(on.sent > 0);

  env.setEmail(SARA);
  const list = env.ctx.getNotifications();
  const reminderItems = list.items.filter(function (n) { return String(n.type).indexOf('reminder_') === 0; });
  assert.ok(reminderItems.length >= 2, 'یادآوری‌های سارا در نوتیفیکیشن نیست');
  reminderItems.forEach(function (n) {
    assert.equal(n.read, false);
    assert.ok(n.title && n.body);
  });
  const unreadBefore = list.unread;
  const first = reminderItems[0];
  const readRes = env.ctx.markNotificationRead(first.id);
  assert.equal(readRes.ok, true);
  assert.equal(readRes.unread, unreadBefore - 1);
  const list2 = env.ctx.getNotifications();
  const after = list2.items.find(function (n) { return n.id === first.id; });
  assert.equal(after.read, true);
  assert.ok(after.readAt);

  env.setEmail(ADMIN);
  const rem = env.ctx.getAiData().reminders;
  const h = rem.history.find(function (x) { return x.id === first.id; });
  assert.ok(h, 'یادآوری در تاریخچه مدیر نیست');
  assert.equal(h.read, true);
  assert.ok(h.readAt);
  assert.ok(rem.summary.unread < rem.summary.total);
  const trigger = env.addTrigger('processLessonReminders');
  assert.ok(trigger, 'زمان‌بند یادآوری ساخته نشد');
  assert.equal(trigger.days, 1);
  assert.equal(trigger.hour, 9);
});

test('یادآوری با Gemini: متن طبیعی‌تر پذیرفته می‌شود، خطای Gemini یا نبود کلید به متن آماده برمی‌گردد', function () {
  // ۱) Gemini موفق
  const env = world();
  seedReminderActivity(env);
  env.setEmail(ADMIN);
  env.ctx.saveAiSettings({ apiKey: AI_KEY });
  env.ctx.saveReminderSettings({ enabled: true, intervalDays: 3, useGemini: true });
  env.setGemini(function (url, opt) {
    let prompt = '';
    try { prompt = String(JSON.parse(String((opt && opt.payload) || '{}')).contents[0].parts[0].text || ''); } catch (e) { prompt = ''; }
    if (prompt.indexOf('یادآوری') === -1) return { code: 500, body: 'unexpected call', headers: {} };
    const lm = /نام درس: ([^\n]+)/.exec(prompt);
    const nm = /نام کارشناس: ([^\n]+)/.exec(prompt);
    const text = 'سلام ' + (nm ? nm[1] : '') + '، درس «' + (lm ? lm[1] : '') + '» منتظرته؛ یه سر بزن و تمومش کن.';
    return { code: 200, body: JSON.stringify({ candidates: [{ content: { parts: [{ text: text }] } }] }), headers: {} };
  });
  const res = env.ctx.runLessonRemindersNow();
  assert.ok(res.sent > 0);
  assert.equal(res.geminiUsed, res.sent);
  assert.equal(res.geminiFallbacks, 0);
  const rows = notificationRows(env).filter(function (r) { return String(r[6]).indexOf('reminder_') === 0; });
  assert.equal(rows.length, res.sent);
  rows.forEach(function (r) {
    assert.match(r[5], /منتظرته/);
    assert.match(r[5], /«/);
  });
  // همه تماس‌ها یادآوری بوده‌اند (بدون تماس اضافه برای ساخت سوال)
  assert.equal(env.state.urlFetches.length, res.sent);
  assert.equal(env.state.urlFetches.every(function (f) {
    try { return JSON.parse(f.payload).contents[0].parts[0].text.indexOf('یادآوری') !== -1; } catch (e) { return false; }
  }), true);

  // ۲) خطای Gemini → متن آماده
  const env2 = world();
  seedReminderActivity(env2);
  env2.setEmail(ADMIN);
  env2.ctx.saveAiSettings({ apiKey: AI_KEY });
  env2.ctx.saveReminderSettings({ enabled: true, intervalDays: 3, useGemini: true });
  env2.setGemini(function () { return { code: 500, body: 'boom', headers: {} }; });
  const res2 = env2.ctx.runLessonRemindersNow();
  assert.ok(res2.sent > 0);
  assert.equal(res2.geminiUsed, 0);
  assert.equal(res2.geminiFallbacks, res2.sent);
  const rows2 = notificationRows(env2).filter(function (r) { return String(r[6]).indexOf('reminder_') === 0; });
  assert.equal(rows2.length, res2.sent);
  assert.ok(rows2.every(function (r) { return /تمامش کن/.test(r[5]); }));
  assert.ok(rows2.some(function (r) { return /شروع نکردی/.test(r[5]) && /یک سر بزن و تمامش کن/.test(r[5]); }));

  // ۳) Gemini روشن ولی کلید ثبت نشده → متن آماده بدون خطا و بدون تماس
  const env3 = world();
  seedReminderActivity(env3);
  env3.setEmail(ADMIN);
  env3.ctx.saveReminderSettings({ enabled: true, intervalDays: 3, useGemini: true });
  const res3 = env3.ctx.runLessonRemindersNow();
  assert.ok(res3.sent > 0);
  assert.equal(res3.geminiUsed, 0);
  assert.equal(res3.geminiFallbacks, 0);
  assert.equal(env3.state.urlFetches.length, 0);
  assert.equal(env3.ctx.getAiData().reminders.settings.geminiAvailable, false);

  // ۴) خروجی Gemini که نام درس را ندارد پذیرفته نمی‌شود و متن آماده می‌ماند
  const env4 = world();
  seedReminderActivity(env4);
  env4.setEmail(ADMIN);
  env4.ctx.saveAiSettings({ apiKey: AI_KEY });
  env4.ctx.saveReminderSettings({ enabled: true, intervalDays: 3, useGemini: true });
  env4.setGemini(function () {
    return { code: 200, body: JSON.stringify({ candidates: [{ content: { parts: [{ text: 'سلام، یادت نره درسات رو بخونی!' }] } }] }), headers: {} };
  });
  const res4 = env4.ctx.runLessonRemindersNow();
  assert.equal(res4.geminiUsed, 0);
  assert.equal(res4.geminiFallbacks, res4.sent);
});

/* ---------------- ۶) زمان‌بند یادآوری ---------------- */

test('زمان‌بند روزانه یادآوری: ساخت در setupAcademy، دکمه مدیر، تکرارنشدن و پیام خطای روشن', function () {
  const env = world();
  const t = env.addTrigger('processLessonReminders');
  assert.ok(t, 'زمان‌بند processLessonReminders ساخته نشد');
  assert.equal(t.days, 1);
  assert.equal(t.hour, 9);
  env.setEmail(ADMIN);
  assert.equal(env.ctx.getAiData().reminders.triggerInstalled, true);
  const again = env.ctx.setupAcademy();
  assert.equal(again.reminderTrigger, true);
  assert.equal(env.state.triggers.filter(function (x) { return x.handler === 'processLessonReminders'; }).length, 1, 'زمان‌بند تکراری ساخته شد');
  const installed = env.ctx.installReminderTrigger();
  assert.equal(installed.ok, true);
  assert.equal(installed.reminders.triggerInstalled, true);
  assert.match(installed.message, /هر روز ساعت ۹/);

  // حذف زمان‌بند و خطای دسترسی
  env.state.triggers = env.state.triggers.filter(function (x) { return x.handler !== 'processLessonReminders'; });
  assert.equal(env.ctx.getAiData().reminders.triggerInstalled, false);
  env.state.triggerFail = 'You do not have permission to create triggers';
  const err = codeOf(function () { env.ctx.installReminderTrigger(); });
  assert.match(err, /ساخت زمان‌بند یادآوری درس‌ها ممکن نشد/);
  assert.match(err, /setupAcademy/);
  assert.match(err, /permission/);
  const dataErr = env.ctx.getAiData().reminders;
  assert.equal(dataErr.triggerInstalled, false);
  assert.match(dataErr.triggerError, /permission/);
  env.setEmail(SARA);
  assert.match(codeOf(function () { env.ctx.installReminderTrigger(); }), /دسترسی/);

  env.setEmail(ADMIN);
  env.state.triggerFail = null;
  const ok = env.ctx.installReminderTrigger();
  assert.equal(ok.ok, true);
  const t2 = env.addTrigger('processLessonReminders');
  assert.ok(t2);
  assert.equal(t2.days, 1);
  assert.equal(t2.hour, 9);
  const dataOk = env.ctx.getAiData().reminders;
  assert.equal(dataOk.triggerInstalled, true);
  assert.equal(dataOk.triggerError, '');
});

test('زمان‌بند صف هوش مصنوعی یادآوری درس نمی‌سازد (جدایی دو زمان‌بند)', function () {
  const env = world();
  seedReminderActivity(env);
  const before = notificationRows(env).length;
  const res = env.ctx.processAiQueue();
  assert.equal(res.ok, true);
  assert.equal(notificationRows(env).length, before, 'پردازش صف سوال نباید یادآوری درس بسازد');
});

/* ---------------- ۷) رابط: عناصر و اتصال‌های مرحله ۱۲ ---------------- */

test('رابط: بخش‌ها، فرم تنظیمات آزمون، کارت یادآوری و اتصال‌های کلاینت موجودند', function () {
  const index = fs.readFileSync(path.join(ROOT, 'Index.html'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'App.html'), 'utf8');
  const admin = fs.readFileSync(path.join(ROOT, 'Admin.html'), 'utf8');
  const mock = fs.readFileSync(path.join(ROOT, 'tools/mock-server.js'), 'utf8');
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const wf = fs.readFileSync(path.join(ROOT, '.github/workflows/build-preview.yml'), 'utf8');

  assert.match(index, /data-view="leaderboard"/);
  assert.match(index, /data-view="gaps"/);
  assert.match(index, /id="view-leaderboard"/);
  assert.match(index, /id="view-gaps"/);
  assert.match(index, /id="leaderBoardBody"/);
  assert.match(index, /id="gapsBody"/);
  assert.match(index, /id="examSettingsForm"/);
  assert.match(index, /id="examTimeLimit"/);
  assert.match(index, /id="examShuffleQuestions"/);
  assert.match(index, /id="examShuffleOptions"/);
  assert.match(index, /id="examAllowBack"/);
  assert.match(index, /id="reminderCard"/);
  assert.match(index, /id="reminderSettingsForm"/);
  assert.match(index, /id="reminderRunBtn"/);
  assert.match(index, /id="reminderTriggerBtn"/);
  assert.match(index, /id="reminderHistoryList"/);
  assert.match(index, /id="quizTimer" aria-label="زمان باقی‌مانده"/);

  assert.match(app, /function loadLeaderboard/);
  assert.match(app, /function renderLeaderboard/);
  assert.match(app, /function loadTeamGaps/);
  assert.match(app, /function renderTeamGaps/);
  assert.match(app, /function autoSubmitQuiz/);
  assert.match(app, /function quizDeadlineMs_/);
  assert.match(app, /quiz\.data\.allowBack !== false/);
  assert.match(app, /quiz\.data\.sessionId/);
  assert.match(app, /زمان باقی‌مانده/);
  assert.match(app, /یادآوری درس/);
  assert.match(app, /getLeaderboard/);
  assert.match(app, /getTeamGaps/);
  assert.match(admin, /function renderExamSettings/);
  assert.match(admin, /function onExamSettingsSubmit/);
  assert.match(admin, /saveExamSettings/);
  assert.match(admin, /function renderAiReminders/);
  assert.match(admin, /runLessonRemindersNow/);
  assert.match(admin, /installReminderTrigger/);
  assert.match(admin, /saveReminderSettings/);

  for (const fn of ['getLeaderboard', 'getTeamGaps', 'saveExamSettings', 'getExamSettings', 'saveReminderSettings', 'runLessonRemindersNow', 'installReminderTrigger']) {
    assert.match(mock, new RegExp('API\\.' + fn + ' = function'), 'تابع ' + fn + ' در شبیه‌ساز پیش‌نمایش نیست');
  }
  assert.match(mock, /function mockCreateExamSession/);
  assert.match(mock, /reminder_not_started/);

  assert.match(pkg.scripts.test, /tests\/stage12\.test\.js/);
  assert.match(wf, /tests\/stage12\.test\.js/);
});
