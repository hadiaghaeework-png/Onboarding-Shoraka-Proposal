/**
 * تست‌های مرحله ۱۱: رفع openItem، نام واقعی درس‌ها، وضعیت درس/تلاش کارشناس،
 * گزارش ثابت و اشتراک‌گذاری، زمان‌بند صف و صفحه ورود.
 * هیچ تماس واقعی با Gemini یا سرویس گوگل زده نمی‌شود.
 * اجرا: node --test tests/stage11.test.js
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
const QUESTIONS = [
  { q: 'سوال ۱', options: ['الف', 'ب', 'ج', 'د'], answer: 0 },
  { q: 'سوال ۲', options: ['الف', 'ب', 'ج', 'د'], answer: 1 },
  { q: 'سوال ۳', options: ['الف', 'ب', 'ج', 'د'], answer: 2 },
  { q: 'سوال ۴', options: ['الف', 'ب', 'ج', 'د'], answer: 3 }
];

function codeOf(fn) {
  try { fn(); return null; } catch (e) { return e.message; }
}

function world() {
  const env = createEnv();
  env.setup();
  env.addUser(SARA, 'سارا', 'learner', ['account', 'mlm']);
  env.addUser('reza@bimebazar.com', 'رضا', 'learner', ['mlm']);
  env.addUser('manager@bimebazar.com', 'مدیر تیم', 'team_manager', ['account']);
  env.addQuiz('acctFile0001', 'آزمون راهنمای شروع', QUESTIONS, 70, true);
  env.addQuiz('acctFile0002', 'آزمون ویدیو معرفی', QUESTIONS, 70, true);
  env.addQuiz('mlmFile00001', 'آزمون معرفی محصول', QUESTIONS, 50, true);
  env.setEmail(ADMIN);
  return env;
}

function fileIdOf(url) {
  const m = String(url || '').match(/\/d\/([^/]+)/);
  return m ? m[1] : '';
}

/* ---------------- ۲) نام واقعی فایل‌ها ---------------- */

test('نام واقعی فایل درایو در مسیر کارشناس و پنل مدیر دیده می‌شود', function () {
  const env = world();
  const saved = env.ctx.savePath({
    teamKey: 'account',
    items: [
      { itemId: 'acctFile0001', title: '', required: true },
      { itemId: 'acctFile0002', title: '', required: false }
    ]
  });
  assert.equal(saved.count, 2);
  const adminPath = env.ctx.getTeamPath('account');
  assert.equal(adminPath.items[0].title, 'راهنمای شروع.pdf');
  assert.equal(adminPath.items[1].title, 'ویدیو معرفی');

  env.setEmail(SARA);
  const prog = env.ctx.getMyProgress();
  assert.equal(prog.path[0].title, 'راهنمای شروع.pdf');
  assert.equal(prog.path[1].title, 'ویدیو معرفی');
  assert.equal(prog.lessons[0].title, 'راهنمای شروع.pdf');
  assert.equal(prog.profile.lessons[0].title, 'راهنمای شروع.pdf');
  assert.ok(prog.path.every(function (p) { return p.title !== 'محتوای آموزشی'; }));

});

/* ---------------- ۳) وضعیت درس و تلاش‌ها برای کارشناس ---------------- */

test('کارشناس وضعیت درس، تعداد تلاش، نمره و آخرین وضعیت را می‌گیرد', function () {
  const env = world();
  env.setEmail(SARA);
  env.ctx.markViewed('acctFile0001');
  env.ctx.markViewed('acctFile0002');
  const r1 = env.ctx.submitQuiz('acctFile0001', [0, 1, 2, 3]); // ۴ از ۴ = ۱۰۰ قبول
  assert.equal(r1.passed, true);

  let prog = env.ctx.getMyProgress();
  let lesson = prog.lessons.find(function (l) { return l.itemId === 'acctFile0001'; });
  assert.equal(lesson.title, 'راهنمای شروع.pdf');
  assert.equal(lesson.attemptsCount, 1);
  assert.equal(lesson.lastScore, 100);
  assert.equal(lesson.lastPassed, true);
  assert.equal(lesson.lastStatus, 'passed');
  assert.ok(lesson.lastAttemptAt);
  assert.equal(lesson.status, 'passed');
  assert.equal(lesson.attempts.length, 1);
  assert.equal(prog.profile.lessons.find(function (l) { return l.itemId === 'acctFile0001'; }).lastScore, 100);

  const r2 = env.ctx.submitQuiz('acctFile0001', [3, 3, 3, 3]); // ۱ از ۴ = ۲۵ رد
  assert.equal(r2.passed, false);
  prog = env.ctx.getMyProgress();
  lesson = prog.lessons.find(function (l) { return l.itemId === 'acctFile0001'; });
  assert.equal(lesson.attemptsCount, 2);
  assert.equal(lesson.lastScore, 25);
  assert.equal(lesson.lastPassed, false);
  assert.equal(lesson.lastStatus, 'failed');
  assert.equal(lesson.bestScore, 100);
  assert.equal(lesson.status, 'passed');

  const viewed = prog.lessons.find(function (l) { return l.itemId === 'acctFile0002'; });
  assert.equal(viewed.status, 'viewed');
  assert.equal(viewed.attemptsCount, 0);
  assert.equal(viewed.lastScore, 0);
});

/* ---------------- ۵ و ۶) گزارش ثابت و اشتراک‌گذاری ---------------- */

test('گزارش سیستمی یک فایل ثابت در پوشه گزارش‌ها دارد و هر بار همان به‌روز می‌شود', function () {
  const env = world();
  env.setEmail(SARA);
  env.ctx.markViewed('acctFile0001');
  env.ctx.submitQuiz('acctFile0001', [0, 1, 2, 3]);
  env.setEmail(ADMIN);
  const before = env.state.sheets.size;
  const wb1 = env.ctx.exportReports({ teamKey: 'all', range: 'all' });
  assert.equal(wb1.ok, true);
  assert.equal(wb1.name, 'گزارش آکادمی');
  assert.equal(wb1.reused, false);
  assert.equal(wb1.shared, true);
  assert.equal(wb1.shareWarning, '');
  const fileId = fileIdOf(wb1.url);
  assert.ok(fileId);
  assert.equal(env.state.sheets.size, before + 1);
  const folder = env.ctx.reportsFolder_();
  assert.equal(folder.getName(), 'گزارش‌ها');
  const files = env.drive.list().filter(function (f) {
    return f.mimeType !== 'application/vnd.google-apps.folder' && f.parents.indexOf(folder.id) !== -1;
  });
  assert.equal(files.filter(function (f) { return f.name === 'گزارش آکادمی'; }).length, 1);
  const reportFile = env.drive.getFileById(fileId);
  assert.equal(reportFile.getSharingAccess(), 'ANYONE_WITH_LINK');
  assert.equal(reportFile.getSharingPermission(), 'VIEW');
  assert.equal(env.getProp('REPORT_FILE_ID_system'), fileId);
  const sheetCountFile1 = env.state.sheets.get(fileId).getSheets().length;
  assert.equal(sheetCountFile1, 5);

  // تلاش جدید و خروجی دوباره: همان فایل، همان لینک، بدون فایل تازه
  env.setEmail(SARA);
  env.ctx.markViewed('acctFile0001');
  env.ctx.submitQuiz('acctFile0001', [3, 3, 3, 3]);
  env.setEmail(ADMIN);
  const wb2 = env.ctx.exportReports({ teamKey: 'all', range: 'all' });
  assert.equal(wb2.id, wb1.id);
  assert.equal(wb2.url, wb1.url);
  assert.equal(wb2.name, 'گزارش آکادمی');
  assert.equal(wb2.reused, true);
  assert.equal(env.state.sheets.size, before + 1);
  assert.equal(env.drive.list().filter(function (f) { return f.name === 'گزارش آکادمی'; }).length, 1);
  assert.equal(env.state.sheets.get(fileId).getSheets().length, 5);
  const activityCsv = wb2.sheets[4].csv;
  assert.equal((activityCsv.match(/رد/g) || []).length, (activityCsv.match(/قبول/g) || []).length); // دو تلاش: یکی قبول یکی رد

  // خروجی جزئی مدیر تیم هم همان فایل سیستمی را به‌روز می‌کند
  env.setEmail('manager@bimebazar.com');
  const mw = env.ctx.exportReports({ teamKey: 'all', range: '7' });
  assert.equal(mw.id, wb1.id);
  assert.equal(mw.name, 'گزارش آکادمی');
});

test('گزارش کارشناس و تاریخچه آزمون‌ها فایل ثابت جدا دارند و اشتراک دارند', function () {
  const env = world();
  const saraId = env.ctx.getUserByUsername_('sara').userId;
  env.setEmail(SARA);
  env.ctx.markViewed('acctFile0001');
  env.ctx.submitQuiz('acctFile0001', [0, 1, 2, 3]);
  env.setEmail(ADMIN);
  const a1 = env.ctx.exportReports({ userId: saraId });
  const a2 = env.ctx.exportReports({ userId: saraId });
  assert.equal(a1.name, 'گزارش کارشناس sara');
  assert.equal(a1.id, a2.id);
  assert.equal(a1.url, a2.url);
  assert.equal(a2.reused, true);
  assert.equal(a1.shared, true);
  assert.equal(env.drive.getFileById(a1.id).getSharingAccess(), 'ANYONE_WITH_LINK');
  assert.ok(env.getProp('REPORT_FILE_ID_expert_' + saraId));

  const h1 = env.ctx.exportExamHistory({ period: 'all' });
  const h2 = env.ctx.exportExamHistory({ period: 'all' });
  assert.equal(h1.name, 'تاریخچه آزمون‌ها');
  assert.equal(h1.id, h2.id);
  assert.equal(h2.reused, true);
  assert.equal(h1.shared, true);
  assert.equal(env.drive.getFileById(h1.id).getSharingAccess(), 'ANYONE_WITH_LINK');
  assert.equal(env.getProp('REPORT_FILE_ID_history'), h1.id);
  assert.notEqual(h1.id, a1.id);
});

test('اگر اشتراک‌گذاری سازمانی اجازه ندهد گزارش حفظ می‌شود و پیام روشن برمی‌گردد', function () {
  const env = world();
  env.state.shareFail = 'Sharing is disabled by your organization';
  const wb = env.ctx.exportReports({ teamKey: 'all', range: 'all' });
  assert.equal(wb.ok, true);
  assert.equal(wb.shared, false);
  assert.match(wb.shareWarning, /اشتراک‌گذاری خودکار فایل گزارش/);
  assert.match(wb.shareWarning, /محدودیت.*سازمانی/);
  assert.ok(wb.sheets.length === 5);
  assert.ok(env.state.sheets.get(wb.id));
  // خروجی بعدی هم با همین فایل کار می‌کند
  env.state.shareFail = '';
  const wb2 = env.ctx.exportReports({ teamKey: 'all', range: 'all' });
  assert.equal(wb2.id, wb.id);
  assert.equal(wb2.shared, true);
});

/* ---------------- ۸) زمان‌بند صف هوش مصنوعی ---------------- */

test('setupAcademy زمان‌بند processAiQueue هر ۵ دقیقه را می‌سازد و scope آن در manifest هست', function () {
  const env = world();
  const trigger = env.addTrigger('processAiQueue');
  assert.ok(trigger, 'زمان‌بند ساخته شد');
  assert.equal(trigger.minutes, 5);
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'appsscript.json'), 'utf8'));
  assert.ok(manifest.oauthScopes.includes('https://www.googleapis.com/auth/script.scriptapp'));
  assert.ok(manifest.oauthScopes.includes('https://www.googleapis.com/auth/spreadsheets'));
  assert.ok(manifest.oauthScopes.includes('https://www.googleapis.com/auth/drive'));
  assert.ok(manifest.oauthScopes.includes('https://www.googleapis.com/auth/script.external_request'));
  assert.equal(manifest.webapp.executeAs, 'USER_DEPLOYING');
  assert.equal(manifest.webapp.access, 'ANYONE_ANONYMOUS');
  const res = env.ctx.setupAcademy();
  assert.match(String(res.message), /زمان‌بند صف هوش مصنوعی فعال است/);
});

test('ساخت زمان‌بند از پنل مدیر موفق می‌شود و در صورت خطا پیام دقیق و روشن می‌دهد', function () {
  const env = createEnv();
  env.setup();
  // حذف زمان‌بند موجود برای آزمون ساخت از پنل
  env.state.triggers.length = 0;
  env.clearCache();
  const s0 = env.ctx.getAiSettingsPayload_();
  assert.equal(s0.triggerInstalled, false);
  const ok = env.ctx.installAiTrigger(env.token);
  assert.equal(ok.ok, true);
  assert.equal(ok.settings.triggerInstalled, true);
  assert.match(ok.message, /زمان‌بند/);
  assert.equal(env.addTrigger('processAiQueue').minutes, 5);

  // خطای ساخت: پیام شامل علت و راهنمای setupAcademy است و در تنظیمات ذخیره می‌شود
  env.state.triggers.length = 0;
  env.state.triggerFail = 'You do not have permission to create triggers';
  env.clearCache();
  const err = codeOf(function () { env.ctx.installAiTrigger(env.token); });
  assert.match(err, /ساخت زمان‌بند ممکن نشد/);
  assert.match(err, /You do not have permission to create triggers/);
  assert.match(err, /setupAcademy/);
  const s1 = env.ctx.getAiSettingsPayload_();
  assert.equal(s1.triggerInstalled, false);
  assert.match(s1.triggerError, /permission to create triggers/);
  // خطا با ساخت موفق پاک می‌شود
  env.state.triggerFail = '';
  const ok2 = env.ctx.installAiTrigger(env.token);
  assert.equal(ok2.ok, true);
  assert.equal(env.ctx.getAiSettingsPayload_().triggerError, '');
});

/* ---------------- ۱، ۴، ۷) رابط کاربری ---------------- */

test('رابط: openItem در App تعریف شده و از بسته تنبل مدیریت جدا است', function () {
  const app = fs.readFileSync(path.join(ROOT, 'App.html'), 'utf8');
  const admin = fs.readFileSync(path.join(ROOT, 'Admin.html'), 'utf8');
  assert.match(app, /function openItem\(id\)/);
  assert.match(app, /openItem\(ds\.id\)/);
  assert.doesNotMatch(app, /function openItem\([^)]*\)[\s\S]{0,400}profileDetailsHtml/);
  // openItem فقط به openFile/توست داخل App وابسته است
  const fn = app.slice(app.indexOf('function openItem(id)'), app.indexOf('function openItem(id)') + 300);
  assert.match(fn, /openFile\(id,/);
  assert.match(fn, /drive\.google\.com\/open\?id=/);
  assert.ok(admin.indexOf('function openItem') === -1);
  assert.match(app, /function renderLearnerProfile\(data\)/);
  assert.doesNotMatch(app, /profileDetailsHtml/);
  const index = fs.readFileSync(path.join(ROOT, 'Index.html'), 'utf8');
  assert.match(index, /id="myProfileBody"/);
  assert.match(app, /learner-lesson/);
  assert.match(app, /آخرین وضعیت/);
});

test('رابط: فرم ورود تگ form واقعی با name، autocomplete و دکمه submit دارد', function () {
  const index = fs.readFileSync(path.join(ROOT, 'Index.html'), 'utf8');
  const form = index.slice(index.indexOf('<form id="loginForm"'), index.indexOf('</form>', index.indexOf('<form id="loginForm"')));
  assert.match(form, /name="loginForm"/);
  assert.match(form, /method="post"/);
  assert.match(form, /autocomplete="on"/);
  assert.match(form, /id="loginUsername"[^>]*name="username"[^>]*autocomplete="username"|name="username"[^>]*autocomplete="username"/);
  assert.match(form, /id="loginPassword"[^>]*name="password"[^>]*autocomplete="current-password"|name="password"[^>]*autocomplete="current-password"/);
  assert.match(form, /<button type="submit"[^>]*id="loginBtn"/);
  assert.match(form, /required/);
});

test('رابط: انیمیشن‌های ملایم اضافه شده و prefers-reduced-motion آن‌ها را خاموش می‌کند', function () {
  const css = fs.readFileSync(path.join(ROOT, 'Styles.html'), 'utf8');
  assert.match(css, /@keyframes cardIn/);
  assert.match(css, /@keyframes modalIn/);
  assert.match(css, /\.view:not\(\[hidden\]\)\{animation:/);
  assert.match(css, /\.btn:active:not\(:disabled\)\{transform:/);
  assert.match(css, /\.admin-pane:not\(\[hidden\]\)\{animation:/);
  const lastReduce = css.lastIndexOf('@media (prefers-reduced-motion:reduce)');
  assert.ok(lastReduce > css.lastIndexOf('@keyframes modalIn'));
  assert.match(css.slice(lastReduce), /animation:none !important/);
  assert.match(css.slice(lastReduce), /transition:none !important/);
});
