/**
 * تست‌های سرور «بخش دیده‌نشده درس» (Gaps.gs): پاسخ غلط، قفل آزمون، باز کردن بخش،
 * آزاد شدن آزمون، سوال بدون منبع، نمای مدیر و سرعت با ۵۰۰ کاربر.
 * اجرا: node --test tests/gaps.test.js
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnv } = require('./apps-script-mock');

const ADMIN = 'hadi@bimebazar.com';
const SARA = 'sara@bimebazar.com';
const REZA = 'reza@bimebazar.com';
const MANAGER = 'manager@bimebazar.com';

const Q4 = [
  { q: 'سوال ۱', options: ['الف', 'ب', 'ج', 'د'], answer: 0 },
  { q: 'سوال ۲', options: ['الف', 'ب', 'ج', 'د'], answer: 1 },
  { q: 'سوال ۳', options: ['الف', 'ب', 'ج', 'د'], answer: 2 },
  { q: 'سوال ۴', options: ['الف', 'ب', 'ج', 'د'], answer: 3 }
];

function withSources() {
  return [
    { q: 'سوال منبع‌دار ۱', options: ['الف', 'ب', 'ج', 'د'], answer: 0, source: 'راهنمای شروع.pdf — صفحه ۴' },
    { q: 'سوال منبع‌دار ۲', options: ['الف', 'ب', 'ج', 'د'], answer: 1, source: 'راهنمای شروع.pdf — بخش ۲' },
    Q4[2],
    Q4[3]
  ];
}

function world() {
  const env = createEnv();
  env.setup();
  env.addUser(SARA, 'سارا محمدی', 'learner', ['account', 'mlm']);
  env.addUser(REZA, 'رضا کریمی', 'learner', ['account', 'mlm']);
  env.addUser(MANAGER, 'مریم رضایی', 'team_manager', ['account']);
  env.addQuiz('acctFile0001', 'آزمون شروع', withSources(), 70, true);
  env.addQuiz('mlmFile00001', 'آزمون MLM', Q4, 70, true);
  env.setEmail(ADMIN);
  return env;
}

function codeOf(fn) {
  try { fn(); return null; } catch (e) { return e.message; }
}

function gapRows(env) {
  return env.sheet('LessonGaps').getDataRange().getValues().slice(1).filter(function (r) { return r[0]; });
}

function byId(env, gapId) {
  return gapRows(env).find(function (r) { return r[0] === gapId; });
}

function addTextLesson(env, id, name, text, parent, mime) {
  return env.drive.addTextFile(name, text, mime || 'text/plain', parent || 'mlmFolder001', id);
}

test('پاسخ غلط: مورد LessonGaps با منبع ساخته می‌شود، مرور پاسخ منبع دارد و فقط آزمون همان درس قفل می‌شود', function () {
  const env = world();
  env.setEmail(SARA);
  const res = env.ctx.submitQuiz('acctFile0001', [1, 1, 2, 3]); // فقط سوال ۱ غلط
  assert.equal(res.correct, 3);
  assert.equal(res.score, 75);
  assert.equal(res.passed, true, 'قبولی در آزمون هم مورد دیده‌نشده می‌سازد');
  assert.equal(res.gaps.length, 1);
  const gap = res.gaps[0];
  assert.equal(gap.questionIndex, 0);
  assert.equal(gap.source, 'راهنمای شروع.pdf — صفحه ۴');
  assert.equal(gap.hasSource, true);
  assert.equal(gap.section, 'صفحه 4');
  assert.equal(gap.pageNum, 4);
  assert.equal(gap.status, 'pending');
  assert.equal(gap.guide.kind, 'pdf');
  assert.match(gap.guide.link, /#page=4$/);
  assert.equal(res.review[0].hasSource, true);
  assert.equal(res.review[0].source, 'راهنمای شروع.pdf — صفحه ۴');
  assert.equal(res.review[0].gapId, gap.gapId);
  assert.equal(res.review[1].gapId, '');

  const rows = gapRows(env);
  assert.equal(rows.length, 1);
  assert.equal(rows[0][0], gap.gapId);
  assert.equal(rows[0][1], 'sara');
  assert.equal(rows[0][3], 'سارا محمدی');
  assert.equal(rows[0][4], 'account');
  assert.equal(rows[0][5], 'acctFile0001');
  assert.equal(rows[0][6], 'آزمون شروع');
  assert.equal(rows[0][7], 0);
  assert.equal(rows[0][8], 'سوال منبع‌دار ۱');
  assert.equal(rows[0][9], 'راهنمای شروع.pdf — صفحه ۴');
  assert.equal(rows[0][10], 'pending');
  assert.ok(rows[0][11], 'تاریخ ایجاد ثبت شده');

  // آزمون همان درس بسته است؛ پیام نام درس و بخش را می‌گوید
  const lock = codeOf(function () { env.ctx.getQuiz('acctFile0001'); });
  assert.match(lock, /آزمون شروع/);
  assert.match(lock, /صفحه 4|صفحه ۴/);
  assert.match(lock, /رفتن به بخش/);
  const lockSubmit = codeOf(function () { env.ctx.submitQuiz('acctFile0001', [0, 1, 2, 3]); });
  assert.match(lockSubmit, /صفحه/);
  assert.equal(env.sheet('Attempts').getDataRange().getValues().length, 2, 'تلاش دوم ثبت نشد');

  // آزمون درس دیگر آزاد است
  const other = env.ctx.getQuiz('mlmFile00001');
  assert.equal(other.questions.length, 4);
  const otherSubmit = env.ctx.submitQuiz('mlmFile00001', [0, 1, 2, 3]);
  assert.equal(otherSubmit.score, 100);

  // کارشناس دیگر قفل ندارد
  env.setEmail(REZA);
  assert.equal(env.ctx.getQuiz('acctFile0001').questions.length, 4);
});

test('باز کردن بخش: PDF با صفحه، متن با همان بخش، سند و ویدیو با زمان همان بخش', function () {
  // PDF صفحه ۴
  let env = world();
  env.setEmail(SARA);
  let res = env.ctx.submitQuiz('acctFile0001', [1, 1, 2, 3]);
  let opened = env.ctx.openLessonGap(res.gaps[0].gapId);
  assert.equal(opened.needsConfirm, false);
  assert.equal(opened.unlocked, true);
  assert.equal(opened.gap.status, 'viewed');
  assert.equal(opened.guide.kind, 'pdf');
  assert.match(opened.guide.link, /#page=4$/);
  assert.equal(opened.gap.resolvedBy, 'sara');
  assert.equal(opened.gap.resolvedByName, 'سارا محمدی');
  assert.ok(opened.gap.viewedAt);
  assert.equal(env.ctx.getQuiz('acctFile0001').questions.length, 4, 'بعد از دیدن بخش، آزمون باز شد');

  // متن: بخش ۲ از متن بلند
  env = world();
  const longText = 'الف'.repeat(600) + '\n' + 'ب'.repeat(600) + '\n' + 'ج'.repeat(300);
  addTextLesson(env, 'gapText0001', 'جزوه متنی.txt', longText, 'mlmFolder001');
  env.addQuiz('gapText0001', 'آزمون جزوه', [
    { q: 'سوال متن', options: ['۱', '۲', '۳', '۴'], answer: 0, source: 'جزوه متنی.txt — بخش ۲' },
    { q: 'سوال دوم', options: ['۱', '۲', '۳', '۴'], answer: 0 }
  ], 70, true);
  env.setEmail(SARA);
  res = env.ctx.submitQuiz('gapText0001', [1, 0]);
  opened = env.ctx.openLessonGap(res.gaps[0].gapId);
  assert.equal(opened.guide.kind, 'text');
  assert.equal(opened.guide.hasSource, true);
  assert.equal(opened.guide.section, 'بخش 2');
  assert.equal(opened.guide.sectionText, 'ج'.repeat(300), 'فقط همان بخش نمایش داده می‌شود');
  assert.equal(opened.gap.status, 'viewed');

  // Google Doc: بخش ۱
  env = world();
  const docText = 'متن سند آموزشی درباره بیمه درمان و شرایط استفاده از خدمات. ' + 'د'.repeat(1200) + '\n' + 'س'.repeat(1600);
  addTextLesson(env, 'gapDoc00001', 'راهنمای سند', docText, 'mlmFolder001', 'application/vnd.google-apps.document');
  env.addQuiz('gapDoc00001', 'آزمون سند', [
    { q: 'سوال سند', options: ['۱', '۲', '۳', '۴'], answer: 1, source: 'راهنمای سند — بخش ۱' },
    { q: 'سوال دوم', options: ['۱', '۲', '۳', '۴'], answer: 0 }
  ], 70, true);
  env.setEmail(SARA);
  res = env.ctx.submitQuiz('gapDoc00001', [0, 0]);
  opened = env.ctx.openLessonGap(res.gaps[0].gapId);
  assert.equal(opened.guide.kind, 'doc');
  assert.ok(opened.guide.sectionText.indexOf('متن سند آموزشی') === 0);
  assert.ok(opened.guide.sectionText.length <= 2500);

  // ویدیو با زیرنویس: زمان شروع بخش ۲ حدود ۰۱:۴۰ و لینک با t=
  env = world();
  env.drive.addFile('ویدیو مثال.mp4', 'video/mp4', 'acctSub00001', 'gapVideo0001', 1048576);
  const cue1 = 'ن'.repeat(1600);
  const cue2 = 'م'.repeat(1600);
  env.drive.addTextFile('ویدیو مثال.vtt', 'WEBVTT\n\n00:00:05.000 --> 00:00:20.000\n' + cue1 + '\n\n00:01:40.000 --> 00:02:10.000\n' + cue2,
    'text/vtt', 'acctSub00001', 'gapVideoSub1');
  env.addQuiz('gapVideo0001', 'آزمون ویدیو', [
    { q: 'سوال ویدیو', options: ['۱', '۲', '۳', '۴'], answer: 0, source: 'ویدیو مثال.mp4 — بخش ۲' },
    { q: 'سوال دوم', options: ['۱', '۲', '۳', '۴'], answer: 0 }
  ], 70, true);
  env.setEmail(SARA);
  res = env.ctx.submitQuiz('gapVideo0001', [1, 0]);
  opened = env.ctx.openLessonGap(res.gaps[0].gapId);
  assert.equal(opened.guide.kind, 'video');
  assert.equal(opened.guide.seconds, 100);
  assert.equal(opened.guide.timeLabel, '01:40');
  assert.match(opened.guide.link, /#t=100$/);
  assert.equal(opened.guide.sectionText, cue2);
  assert.equal(opened.gap.status, 'viewed');
});

test('سوال بدون منبع: پیام روشن، بستن آزمون، باز کردن فایل و علامت دیده‌شده', function () {
  const env = world();
  env.setEmail(SARA);
  const res = env.ctx.submitQuiz('mlmFile00001', [0, 0, 2, 3]); // سوال ۲ غلط، بدون منبع
  assert.equal(res.gaps.length, 1);
  const gap = res.gaps[0];
  assert.equal(gap.hasSource, false);
  assert.equal(gap.guide.hasSource, false);
  assert.match(gap.guide.note, /راهنمای بخش موجود نیست/);
  assert.match(gap.guide.link, /mlmFile00001/);
  assert.equal(res.review[1].hasSource, false);

  const lock = codeOf(function () { env.ctx.getQuiz('mlmFile00001'); });
  assert.match(lock, /آزمون MLM/);
  assert.match(lock, /دیده‌شده/);

  // قبل از باز کردن فایل، علامت دیده‌شده رد می‌شود
  assert.match(codeOf(function () { env.ctx.markLessonGapViewed(gap.gapId); }), /ابتدا فایل درس را باز کنید/);
  assert.equal(byId(env, gap.gapId)[10], 'pending');

  // باز کردن فایل: فقط زمان باز کردن ثبت می‌شود و قفل باز نمی‌شود
  const opened = env.ctx.openLessonGap(gap.gapId);
  assert.equal(opened.needsConfirm, true);
  assert.equal(opened.unlocked, false);
  assert.equal(opened.gap.status, 'pending');
  assert.ok(opened.gap.openedAt);
  assert.match(codeOf(function () { env.ctx.getQuiz('mlmFile00001'); }), /دیده‌شده/);

  // علامت دیده‌شده: قفل باز می‌شود
  const marked = env.ctx.markLessonGapViewed(gap.gapId);
  assert.equal(marked.gap.status, 'viewed');
  assert.equal(marked.gap.resolvedBy, 'sara');
  assert.equal(marked.gap.resolvedByName, 'سارا محمدی');
  assert.equal(env.ctx.getQuiz('mlmFile00001').questions.length, 4);
  const pass = env.ctx.submitQuiz('mlmFile00001', [0, 1, 2, 3]);
  assert.equal(pass.score, 100);
});

test('قفل و دسترسی: مورد دیگران باز نمی‌شود، غیرمدیر نمی‌تواند دستی دیده‌شده کند، سوال بدون منبع تکراری نمی‌شود', function () {
  const env = world();
  env.setEmail(SARA);
  const res = env.ctx.submitQuiz('acctFile0001', [1, 0, 0, 0]); // هر چهار غلط
  assert.equal(res.gaps.length, 4);
  const gapId = res.gaps[0].gapId;
  assert.equal(env.ctx.openLessonGap(gapId).gap.status, 'viewed');

  // کارشناس دیگر نمی‌تواند مورد سارا را باز یا علامت بزند
  env.setEmail(REZA);
  assert.match(codeOf(function () { env.ctx.openLessonGap(gapId); }), /برای شما ثبت نشده/);
  assert.match(codeOf(function () { env.ctx.markLessonGapViewed(res.gaps[1].gapId); }), /برای شما ثبت نشده/);
  assert.match(codeOf(function () { env.ctx.resolveLessonGap(res.gaps[1].gapId); }), /دسترسی/);
  assert.match(codeOf(function () { env.ctx.getLessonGapsAdmin(); }), /دسترسی/);

  // مدیر تیم هم نمی‌تواند دستی دیده‌شده کند
  env.setEmail(MANAGER);
  assert.match(codeOf(function () { env.ctx.resolveLessonGap(res.gaps[1].gapId); }), /دسترسی/);
  const mgrView = env.ctx.getLessonGapsAdmin();
  assert.equal(mgrView.canResolve, false);
  assert.equal(mgrView.items.length, 4, 'مدیر تیم فقط موارد تیم خودش را می‌بیند');
  assert.ok(mgrView.items.every(function (g) { return g.teamKey === 'account'; }));
  assert.match(codeOf(function () { env.ctx.getLessonGapsAdmin({ teamKey: 'mlm' }); }), /دسترسی ندارید/);

  // شناسه نامعتبر
  assert.match(codeOf(function () { env.ctx.openLessonGap('x'); }), /شناسه مورد/);
  assert.match(codeOf(function () { env.ctx.openLessonGap('gap_notfound0001'); }), /پیدا نشد/);
});

test('نمای مدیر و مدیر تیم: شمارش به تفکیک کارشناس و تیم و علامت دستی با ثبت نام مدیر', function () {
  const env = world();
  // سارا: دو مورد در account (یکی دیده می‌شود) و یک مورد در mlm
  env.setEmail(SARA);
  let r = env.ctx.submitQuiz('acctFile0001', [1, 0, 2, 3]); // سوال ۱ و ۲ غلط
  assert.equal(r.gaps.length, 2);
  env.ctx.openLessonGap(r.gaps[0].gapId); // دیده شد
  r = env.ctx.submitQuiz('mlmFile00001', [0, 1, 3, 3]); // سوال ۳ غلط (بدون منبع، تیم mlm)
  assert.equal(r.gaps.length, 1);
  // رضا: یک مورد در mlm
  env.setEmail(REZA);
  r = env.ctx.submitQuiz('mlmFile00001', [1, 1, 2, 3]); // سوال ۱ غلط
  const rezaGap = r.gaps[0].gapId;

  env.setEmail(ADMIN);
  const all = env.ctx.getLessonGapsAdmin();
  assert.equal(all.canResolve, true);
  assert.equal(all.totals.total, 4);
  assert.equal(all.totals.pending, 3);
  assert.equal(all.totals.viewed, 1);
  assert.equal(all.items[0].status, 'pending', 'موارد در انتظار اول می‌آیند');
  const accTeam = all.byTeam.find(function (t) { return t.key === 'account'; });
  const mlmTeam = all.byTeam.find(function (t) { return t.key === 'mlm'; });
  assert.equal(accTeam.total, 2);
  assert.equal(accTeam.pending, 1);
  assert.equal(accTeam.viewed, 1);
  assert.equal(mlmTeam.total, 2);
  assert.equal(mlmTeam.pending, 2);
  const saraUser = all.byUser.find(function (u) { return u.email === 'sara' && u.teamKey === 'mlm'; });
  assert.equal(saraUser.pending, 1);
  assert.equal(saraUser.fullName, 'سارا محمدی');
  const rezaUser = all.byUser.find(function (u) { return u.email === 'reza' && u.teamKey === 'mlm'; });
  assert.equal(rezaUser.pending, 1);

  // فیلترها
  const pendingMlm = env.ctx.getLessonGapsAdmin({ teamKey: 'mlm', status: 'pending' });
  assert.equal(pendingMlm.items.length, 2);
  assert.ok(pendingMlm.items.every(function (g) { return g.teamKey === 'mlm' && g.status === 'pending'; }));
  assert.equal(pendingMlm.totals.total, 2, 'شمارش فیلتر تیم بدون توجه به فیلتر وضعیت است');
  assert.equal(env.ctx.getLessonGapsAdmin({ status: 'viewed' }).items.length, 1);

  // مدیر تیم Account فقط تیم خودش را می‌بیند
  env.setEmail(MANAGER);
  const mgrView = env.ctx.getLessonGapsAdmin();
  assert.equal(mgrView.totals.total, 2);
  assert.equal(mgrView.byTeam.length, 1);
  assert.equal(mgrView.byTeam[0].key, 'account');

  // علامت دستی مدیر: نام مدیر ثبت می‌شود و قفل رضا باز می‌شود
  env.setEmail(ADMIN);
  const resolved = env.ctx.resolveLessonGap(rezaGap);
  assert.equal(resolved.gap.status, 'viewed');
  assert.equal(resolved.gap.resolvedBy, 'hadi');
  assert.equal(resolved.gap.resolvedByName, 'مدیر سامانه');
  assert.ok(resolved.gap.resolvedAt);
  const row = byId(env, rezaGap);
  assert.equal(row[10], 'viewed');
  assert.equal(row[14], 'hadi');
  assert.equal(row[15], 'مدیر سامانه');
  assert.ok(row[16]);
  const again = env.ctx.resolveLessonGap(rezaGap);
  assert.equal(again.alreadyViewed, true, 'تکرار بی‌اثر است');
  assert.equal(env.ctx.getLessonGapsAdmin({ status: 'pending' }).items.length, 2);
  env.setEmail(REZA);
  assert.equal(env.ctx.getQuiz('mlmFile00001').questions.length, 4);
});

test('خانه و پیشرفت کارشناس: موارد در انتظار با دکمه رفتن به بخش و موارد دیده‌شده', function () {
  const env = world();
  env.setEmail(SARA);
  const r1 = env.ctx.submitQuiz('acctFile0001', [1, 0, 2, 3]); // دو مورد در انتظار
  const home = env.ctx.getHome();
  assert.ok(home.gaps, 'خانه خلاصه موارد را دارد');
  assert.equal(home.gaps.pendingCount, 2);
  assert.equal(home.gaps.viewedCount, 0);
  assert.equal(home.gaps.pending.length, 2);
  const first = home.gaps.pending[0];
  assert.equal(first.status, 'pending');
  assert.equal(first.source, r1.gaps[0].source);
  assert.equal(first.section, 'صفحه 4');
  assert.match(first.link, /#page=4$/);
  assert.equal(first.hasSource, true);
  assert.equal(first.itemName, 'آزمون شروع');

  // بعد از باز کردن یکی، در پیشرفت دیده می‌شود
  env.ctx.openLessonGap(r1.gaps[0].gapId);
  const prog = env.ctx.getMyProgress();
  assert.equal(prog.gaps.pendingCount, 1);
  assert.equal(prog.gaps.viewedCount, 1);
  assert.equal(prog.gaps.viewed[0].gapId, r1.gaps[0].gapId);
  assert.equal(prog.gaps.viewed[0].resolvedBy, 'sara');
  assert.equal(prog.gaps.pending[0].gapId, r1.gaps[1].gapId);
  assert.equal(prog.gaps.pending[0].section, 'بخش 2');
  assert.equal(prog.gaps.pending[0].hasSource, true);
});

test('سرعت: ۵۰۰ کاربر و صدها مورد؛ خواندن LessonGaps یک بار و بدون خواندن فایل‌ها در نمای مدیر', function () {
  const env = createEnv();
  env.setup();
  // ۵۰۰ کاربر (مدیر + ۴۹۹ کارشناس) با افزودن مستقیم به شیت برای سرعت تست
  const usersSheet = env.sheet('Users');
  const base = env.ctx.getUserByUsername_('hadi');
  for (let i = 1; i <= 499; i++) {
    const uname = 'user' + i;
    usersSheet.appendRow([
      'u-perf-' + i, 'کارشناس ' + i, uname, 'x', 'y', '',
      'learner', i % 2 ? 'account,mlm' : 'mlm', 'active', false,
      '2026-01-01T00:00:00.000Z', '', ''
    ]);
  }
  env.clearCache();
  assert.ok(base);
  env.addQuiz('acctFile0001', 'آزمون شروع', withSources(), 70, true);
  env.addQuiz('mlmFile00001', 'آزمون MLM', Q4, 70, true);

  // ۳۰۰ مورد برای ۳۰۰ کاربر مختلف در دو تیم
  const gapsSheet = env.sheet('LessonGaps');
  const now = Date.now();
  const rows = [];
  for (let i = 1; i <= 300; i++) {
    const team = i % 3 === 0 ? 'mlm' : 'account';
    const item = team === 'mlm' ? 'mlmFile00001' : 'acctFile0001';
    rows.push([
      'gap_perf_' + String(i).padStart(4, '0'), 'user' + i, 'u-perf-' + i, 'کارشناس ' + i, team,
      item, item === 'mlmFile00001' ? 'آزمون MLM' : 'آزمون شروع', i % 4, 'سوال آزمایشی ' + i,
      'راهنمای شروع.pdf — صفحه ۴', i % 5 === 0 ? 'viewed' : 'pending',
      new Date(now - i * 60000).toISOString(), '', i % 5 === 0 ? new Date(now - i * 50000).toISOString() : '', '', '', ''
    ]);
  }
  gapsSheet.getRange(2, 1, rows.length, 17).setValues(rows);

  // کارشناس user1: دو مورد در انتظار در account
  gapRows(env).forEach(function () {});
  gapsSheet.appendRow([
    'gap_mine_0001', 'user1', 'u-perf-1', 'کارشناس 1', 'account', 'acctFile0001', 'آزمون شروع', 0,
    'سوال منبع‌دار ۱', 'راهنمای شروع.pdf — صفحه ۴', 'pending', new Date(now).toISOString(), '', '', '', '', ''
  ]);
  gapsSheet.appendRow([
    'gap_mine_0002', 'user1', 'u-perf-1', 'کارشناس 1', 'account', 'acctFile0001', 'آزمون شروع', 1,
    'سوال منبع‌دار ۲', 'راهنمای شروع.pdf — بخش ۲', 'pending', new Date(now).toISOString(), '', '', '', '', '', ''
  ]);

  // شمارنده خواندن LessonGaps و فایل‌های درایو
  let gapReads = 0;
  const origGapRead = gapsSheet.getDataRange.bind(gapsSheet);
  gapsSheet.getDataRange = function () { gapReads++; return origGapRead(); };
  let fileReads = 0;
  let lessonFileReads = 0;
  const origGetFile = env.drive.getFileById.bind(env.drive);
  env.drive.getFileById = function (id) {
    fileReads++;
    if (id === 'acctFile0001' || id === 'mlmFile00001') lessonFileReads++;
    return origGetFile(id);
  };

  // نمای مدیر با ۵۰۰ کاربر و ۳۰۲ مورد (کش خالی)
  env.setEmail(ADMIN);
  env.clearCache();
  gapReads = 0; fileReads = 0;
  let t0 = Date.now();
  const admin = env.ctx.getLessonGapsAdmin();
  const adminMs = Date.now() - t0;
  assert.equal(admin.totals.total, 302);
  assert.equal(admin.byUser.length > 250, true);
  assert.equal(gapReads, 1, 'نمای مدیر فقط یک بار LessonGaps را می‌خواند');
  assert.equal(fileReads, 0, 'نمای مدیر فایل درایو نمی‌خواند');
  console.log('  اندازه‌گیری نمای مدیر با ۵۰۰ کاربر و ۳۰۲ مورد: ' + adminMs + 'ms');
  assert.ok(adminMs < 1500, 'نمای مدیر باید سریع باشد: ' + adminMs + 'ms');

  // خانه کارشناس (سرد): یک بار LessonGaps، بدون خواندن محتوای درس‌ها
  env.setEmail('user1');
  env.clearCache();
  gapReads = 0; fileReads = 0; lessonFileReads = 0;
  t0 = Date.now();
  const home = env.ctx.getHome();
  const homeMs = Date.now() - t0;
  assert.equal(home.gaps.pendingCount, 3);
  assert.equal(gapReads, 1, 'خانه فقط یک بار LessonGaps را می‌خواند');
  assert.equal(lessonFileReads <= 2, true, 'خواندن شناسه درس به تعداد سه مورد افزایش پیدا نمی‌کند: ' + lessonFileReads);
  console.log('  اندازه‌گیری خانه کارشناس (۵۰۰ کاربر، کش خالی): ' + homeMs + 'ms، خواندن LessonGaps: ' + gapReads + '، خواندن شناسه درس: ' + lessonFileReads);
  assert.ok(homeMs < 1500, 'خانه باید سریع باشد: ' + homeMs + 'ms');

  // قفل getQuiz از همان کش LessonGaps می‌خواند: صفر بار شیت (و در حالت سرد حداکثر یک بار)
  gapReads = 0; fileReads = 0; lessonFileReads = 0;
  assert.match(codeOf(function () { env.ctx.getQuiz('acctFile0001'); }), /صفحه/);
  assert.ok(gapReads <= 1, 'قفل آزمون حداکثر یک بار LessonGaps را می‌خواند: ' + gapReads);
  assert.equal(fileReads, 0, 'قفل آزمون فایل درایو نمی‌خواند');
  env.clearCache();
  gapReads = 0; fileReads = 0; lessonFileReads = 0;
  assert.match(codeOf(function () { env.ctx.getQuiz('acctFile0001'); }), /صفحه/);
  assert.equal(gapReads, 1, 'قفل آزمون در حالت سرد یک بار LessonGaps را می‌خواند');
  assert.ok(fileReads <= 4, 'قفل آزمون فقط متادیتای مسیر را می‌خواند: ' + fileReads);
  assert.ok(lessonFileReads <= 1, 'قفل آزمون فقط متادیتای فایل درس را می‌خواند، نه محتوا: ' + lessonFileReads);
});
