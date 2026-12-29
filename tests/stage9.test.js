/**
 * تست‌های مرحله ۹: آزمون کلی، سقف ۱۰ سوال، نوتیفیکیشن، بررسی تیم با هوش مصنوعی و تاریخچه آزمون‌ها.
 * هیچ تماس واقعی با Gemini یا سرویس گوگل زده نمی‌شود.
 * اجرا: node --test tests/stage9.test.js
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnv } = require('./apps-script-mock');

const ADMIN = 'hadi@bimebazar.com';
const SARA = 'sara@bimebazar.com';
const REZA = 'reza@bimebazar.com';
const MANAGER = 'manager@bimebazar.com';
const AI_KEY = 'AIzaSyTestKey_1234567890abcdef';

function codeOf(fn) {
  try { fn(); return null; } catch (e) { return e.message; }
}

function addApprovedQuestions(env, itemId, names, count) {
  const sheet = env.sheet('Questions');
  for (let i = 0; i < count; i++) {
    const qid = names + '-q' + (i + 1);
    sheet.appendRow([
      qid, itemId, 'درس نمونه', 'سوال تأییدشده ' + (i + 1) + ' درباره مزایای بیمه؟',
      JSON.stringify(['گزینه درست', 'گزینه دوم', 'گزینه سوم', 'گزینه چهارم']), 0,
      'توضیح پاسخ', 'بخش ' + (i + 1), 'approved', 'job-1', 'gemini-3.5-flash-lite',
      new Date().toISOString(), new Date().toISOString(), 'hadi', new Date().toISOString()
    ]);
  }
}

function world() {
  const env = createEnv();
  env.setup();
  env.addUser(SARA, 'سارا', 'learner', ['account', 'mlm']);
  env.addUser(REZA, 'رضا', 'learner', ['mlm']);
  env.addUser(MANAGER, 'مدیر تیم', 'team_manager', ['account']);
  env.addQuiz('acctFile0001', 'آزمون شروع', [
    { q: 'س۱', options: ['الف', 'ب', 'ج'], answer: 0 },
    { q: 'س۲', options: ['الف', 'ب'], answer: 1 }
  ], 70, true);
  env.setEmail(ADMIN);
  return env;
}

function createGlobalExam(env, opt) {
  const o = opt || {};
  const now = Date.now();
  return env.ctx.saveGlobalExam({
    title: o.title || 'آزمون کلی ماهانه',
    questionIds: o.questionIds || ['gq-q1', 'gq-q2'],
    passScore: o.passScore || 70,
    startAt: o.startAt || new Date(now - 3600000).toISOString(),
    endAt: o.endAt || new Date(now + 86400000).toISOString(),
    teamKeys: o.teamKeys || ['mlm'],
    active: o.active !== false,
    notify: o.notify !== false
  });
}

test('سقف ۱۰ سوال در آزمون درس و آزمون کلی و ساخت سوال', function () {
  const env = world();
  const eleven = [];
  for (let i = 0; i < 11; i++) eleven.push({ q: 'س' + i, options: ['الف', 'ب'], answer: 0 });
  assert.match(codeOf(function () { env.ctx.normalizeQuestions_(eleven); }), /حداکثر ۱۰ سوال/);
  assert.match(codeOf(function () { env.ctx.saveQuiz({ itemId: 'acctFile0001', itemName: 'آزمون', questions: eleven }); }), /حداکثر ۱۰ سوال/);
  addApprovedQuestions(env, 'acctFile0001', 'gq', 10);
  const tenIds = [];
  for (let i = 1; i <= 10; i++) tenIds.push('gq-q' + i);
  assert.equal(env.ctx.getGlobalExamAdmin().exams.length, 0);
  const made = createGlobalExam(env, { questionIds: tenIds });
  assert.equal(made.ok, true);
  const elevenIds = tenIds.concat(['gq-q1']);
  for (let i = 0; i < 12; i++) elevenIds.push('x' + i);
  assert.match(codeOf(function () { env.ctx.saveGlobalExam({ title: 'زیاد', questionIds: elevenIds, startAt: new Date().toISOString(), endAt: new Date(Date.now() + 3600000).toISOString() }); }), /حداکثر ۱۰ سوال/);
});

test('آزمون کلی: ساخت از سوال تأییدشده، انتشار زمان‌دار، نمایش خانه، پاسخ و ثبت در پرونده', function () {
  const env = world();
  addApprovedQuestions(env, 'acctFile0001', 'gq', 3);
  assert.match(codeOf(function () { env.ctx.saveGlobalExam({ title: 'نامعتبر', questionIds: ['nope'], startAt: new Date().toISOString(), endAt: new Date(Date.now() + 3600000).toISOString() }); }), /تاییدشده/);

  const now = Date.now();
  const future = createGlobalExam(env, { title: 'آزمون آینده', startAt: new Date(now + 3600000).toISOString(), endAt: new Date(now + 7200000).toISOString(), notify: false });
  const made = createGlobalExam(env, { title: 'آزمون فعال', questionIds: ['gq-q1', 'gq-q2'], teamKeys: ['account'] });
  assert.equal(made.ok, true);
  assert.equal(made.notified, 2, 'دو کارشناس تیم mlm پیام گرفتند');

  env.setEmail(SARA);
  const home = env.ctx.getHome();
  const active = home.globalExams.find((e) => e.examId === made.examId);
  assert.ok(active, 'آزمون فعال در خانه کارشناس می‌آید');
  assert.equal(active.status, 'active');
  assert.equal(active.available, true);
  assert.equal(active.questionCount, 2);
  assert.equal(home.globalExams.some((e) => e.examId === future.examId), true, 'آزمون آینده با وضعیت به‌زودی');
  assert.equal(home.globalExams.find((e) => e.examId === future.examId).available, false);

  assert.match(codeOf(function () { env.ctx.getGlobalExam(future.examId); }), /هنوز نرسیده/);
  const gq = env.ctx.getGlobalExam(made.examId);
  assert.equal(gq.questions.length, 2);
  assert.equal(gq.questions[0].answer, undefined, 'پاسخ درست قبل از ثبت لو نمی‌رود');
  const res = env.ctx.submitGlobalExam(made.examId, [0, 0]);
  assert.equal(res.score, 100);
  assert.equal(res.passed, true);
  assert.equal(res.review.length, 2);

  const progress = env.ctx.getMyProgress();
  assert.equal(progress.globalExams.find((e) => e.examId === made.examId).attempts, 1);
  assert.ok(progress.history.some((h) => h.examType === 'global' && h.examId === made.examId && h.score === 100));

  const notes = env.ctx.getNotifications();
  assert.ok(notes.unread >= 1);
  const examNote = notes.items.find((n) => n.type === 'global_exam' && n.refId === made.examId);
  assert.ok(examNote, 'اطلاع‌رسانی آزمون کلی از مسیر نوتیفیکیشن است');
  const read = env.ctx.markNotificationRead(examNote.id);
  assert.equal(read.unread, notes.unread - 1);
  assert.equal(env.ctx.getNotifications().items.find((n) => n.id === examNote.id).read, true);
  const cleared = env.ctx.markAllNotificationsRead();
  assert.equal(cleared.unread, 0);

  // آزمون تیم دیگر برای این کاربر قابل مشاهده نیست
  env.setEmail(REZA);
  assert.match(codeOf(function () { env.ctx.getGlobalExam(made.examId); }), /تیم شما/);
});

test('نوتیفیکیشن: ارسال به همه، تیم و کاربران مشخص + خوانده/نخوانده', function () {
  const env = world();
  const all = env.ctx.sendNotification({ title: 'پیام عمومی', body: 'متن پیام عمومی', all: true });
  assert.equal(all.sent, 3, 'سارا، رضا و مدیر تیم');
  const team = env.ctx.sendNotification({ title: 'پیام تیم', body: 'متن پیام تیم', teamKeys: ['mlm'] });
  assert.equal(team.sent, 2);
  const one = env.ctx.sendNotification({ title: 'پیام کاربر', body: 'متن پیام کاربر', recipients: 'sara, reza@bimebazar.com' });
  assert.equal(one.sent, 2);

  env.setEmail(SARA);
  let list = env.ctx.getNotifications();
  assert.equal(list.items.length, 3);
  assert.equal(list.unread, 3);
  const first = list.items[0];
  assert.equal(env.ctx.markNotificationRead(first.id).unread, 2);
  assert.equal(env.ctx.markAllNotificationsRead().unread, 0);
  env.setEmail(MANAGER);
  assert.equal(env.ctx.getNotifications().items.length, 1, 'مدیر تیم فقط پیام عمومی را گرفت');
  assert.match(codeOf(function () { env.ctx.sendNotification({ title: 'x', body: 'y', all: true }); }), /دسترسی/);
});

test('تاریخچه آزمون‌ها: یکپارچه درس و کلی، خلاصه دوره‌ای، فیلتر، دسترسی و خروجی', function () {
  const env = world();
  addApprovedQuestions(env, 'mlmFile00001', 'gq', 2);
  env.setEmail(SARA);
  env.ctx.submitQuiz('acctFile0001', [0, 1]);
  env.setEmail(ADMIN);
  const made = createGlobalExam(env, { title: 'آزمون کلی مهر', teamKeys: ['mlm'] });
  env.setEmail(SARA);
  env.ctx.submitGlobalExam(made.examId, [0, 0]);

  env.setEmail(ADMIN);
  const all = env.ctx.getExamHistory({});
  assert.ok(all.rows.some((r) => r.examType === 'lesson'));
  assert.ok(all.rows.some((r) => r.examType === 'global'));
  assert.equal(all.summary.count >= 2, true);
  assert.ok(all.periods.length >= 1);
  assert.ok(all.experts.some((e) => e.email === 'sara'));
  assert.ok(all.teams.some((t) => t.teamKey === 'mlm'));
  const standard = env.ctx.getExamHistory({ examType: 'global' });
  assert.ok(standard.rows.every((r) => r.examType === 'global'));
  assert.ok(standard.summary.count >= 1);
  const byExpert = env.ctx.getExamHistory({ email: 'sara' });
  assert.ok(byExpert.rows.every((r) => r.email === 'sara'));
  const wb = env.ctx.exportExamHistory({ teamKey: 'mlm' });
  assert.equal(wb.ok, true);
  assert.ok(wb.sheets.length >= 4);
  assert.ok(wb.sheets.some((s) => s.name === 'دوره‌ها'));

  env.setEmail(MANAGER);
  const mgr = env.ctx.getExamHistory({});
  assert.ok(mgr.rows.every((r) => (r.teamKeys || []).some((k) => ['account', 'mlm'].includes(k))));
  assert.equal(codeOf(function () { env.ctx.exportExamHistory({}); }), null);
  env.setEmail(SARA);
  assert.match(codeOf(function () { env.ctx.getExamHistory({}); }), /دسترسی/);
});

test('بررسی تیم با هوش مصنوعی: صف، کش، بدون تماس تکراری و دسترسی مدیر تیم', function () {
  const env = world();
  env.ctx.saveAiSettings({ apiKey: AI_KEY });
  let calls = 0;
  env.setGemini(function () {
    calls++;
    return {
      code: 200, headers: {},
      body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({
        score: 78, summary: 'وضعیت تیم متوسط رو به بالا است.',
        strengths: ['شرکت در آزمون‌ها'], risks: ['بخش‌های دیده‌نشده'], recommendations: ['آزمون دوره‌ای بعدی']
      }) }] } }] })
    };
  });

  const first = env.ctx.enqueueTeamReview('mlm');
  assert.equal(first.ok, true);
  assert.equal(first.job.status, 'pending');
  assert.equal(first.cached, false);
  const pending = env.ctx.enqueueTeamReview('mlm');
  assert.equal(pending.job.reviewId, first.job.reviewId, 'درخواست تکراری در صف، کار جدید نمی‌سازد');
  assert.equal(env.ctx.getTeamReview('mlm').job.status, 'pending');

  const run = env.ctx.runAiQueueNow();
  assert.equal(run.type, 'team_review');
  assert.equal(run.status, 'ready');
  assert.equal(calls, 1);
  assert.equal(run.review.result.score, 78);
  const cached = env.ctx.enqueueTeamReview('mlm');
  assert.equal(cached.cached, true);
  assert.equal(cached.job.status, 'ready');
  assert.equal(calls, 1, 'تماس دوباره با هوش مصنوعی انجام نشد');
  assert.equal(env.ctx.getTeamReview('mlm').job.result.score, 78);

  env.setEmail(MANAGER);
  assert.match(codeOf(function () { env.ctx.enqueueTeamReview('mlm'); }), /اجازه/);
  const own = env.ctx.enqueueTeamReview('account');
  assert.equal(own.ok, true);
  env.setEmail(SARA);
  assert.match(codeOf(function () { env.ctx.getTeamReview('mlm'); }), /اجازه/);
});

test('نسخه پیشرفت جدا از محتواست: ثبت آزمون کش آزمون‌ها و محتوا را باطل نمی‌کند', function () {
  const env = world();
  env.setEmail(SARA);
  assert.equal(env.ctx.getQuiz('acctFile0001').questions.length, 2);
  const dataBefore = env.ctx.dataVersion_();
  const attemptBefore = env.ctx.attemptVersion_();
  env.ctx.submitQuiz('acctFile0001', [0, 1]);
  assert.equal(env.ctx.dataVersion_(), dataBefore, 'نسخه محتوا با ثبت آزمون عوض نشد');
  assert.notEqual(env.ctx.attemptVersion_(), attemptBefore, 'نسخه پیشرفت باید عوض شود');
  assert.equal(env.ctx.getQuiz('acctFile0001').questions.length, 2);
});


test('بسته مدیریت تنبل است: bootstrap مدیر آن را دارد، bootstrap کارشناس ندارد و getAdminBundle برای کارشناس بسته است', function () {
  const env = world();
  env.setEmail(ADMIN);
  const adminBoot = env.ctx.getBootstrap();
  assert.match(adminBoot.adminHtml, /<script>/);
  assert.match(adminBoot.adminHtml, /function loadAdmin/);
  assert.match(adminBoot.adminHtml, /function bindAdminEvents/);
  assert.doesNotMatch(adminBoot.adminHtml, /function bootAuth/);
  assert.match(env.ctx.getAdminBundle().html, /function loadReports/);

  env.setEmail(MANAGER);
  const mgrBoot = env.ctx.getBootstrap();
  assert.equal(mgrBoot.adminHtml, undefined);

  env.setEmail(SARA);
  const saraBoot = env.ctx.getBootstrap();
  assert.equal(saraBoot.adminHtml, undefined);
  assert.match(codeOf(function () { env.ctx.getAdminBundle(); }), /دسترسی/);
});
