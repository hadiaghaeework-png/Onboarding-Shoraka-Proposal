/**
 * تست واحد توابع سرور (Code.gs، Learning.gs، AdminServer.gs) با Node.
 * اجرا: node --test tests/
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createEnv } = require('./apps-script-mock');
const FIXTURES = path.join(__dirname, 'fixtures');
const fixture = function (name) { return fs.readFileSync(path.join(FIXTURES, name), 'utf8'); };

const ADMIN = 'hadi@bimebazar.com';
const SARA = 'sara@bimebazar.com';       // learner: account, mlm
const REZA = 'reza@bimebazar.com';       // learner: mlm
const MANAGER = 'manager@bimebazar.com'; // team_manager: account
const INACTIVE = 'inactive@bimebazar.com';

/* موارد دیده‌نشده کارشناس فعلی را می‌بندد تا آزمون دوباره باز شود (تست‌های قدیمی که چند بار پشت‌سرهم آزمون می‌دهند). */
function clearMyGaps(env) {
  const token = env.state.currentToken;
  if (!token) return;
  const user = env.ctx.getUserContext_(token);
  env.ctx.gapSummaryForUser_(user).pending.forEach(function (g) {
    const o = env.ctx.openLessonGap(g.gapId);
    if (o.needsConfirm) env.ctx.markLessonGapViewed(g.gapId);
  });
}

const QUESTIONS = [
  { q: 'سوال ۱', options: ['الف', 'ب', 'ج'], answer: 0 },
  { q: 'سوال ۲', options: ['الف', 'ب'], answer: 1 },
  { q: 'سوال ۳', options: ['الف', 'ب'], answer: 0 },
  { q: 'سوال ۴', options: ['الف', 'ب'], answer: 1 }
];

function world(options) {
  const env = createEnv(options);
  env.setup();
  env.addUser(SARA, 'سارا', 'learner', ['account', 'mlm']);
  env.addUser(REZA, 'رضا', 'learner', ['mlm']);
  env.addUser(MANAGER, 'مدیر تیم', 'team_manager', ['account']);
  env.addUser(INACTIVE, 'غیرفعال', 'learner', ['account'], false);
  env.addQuiz('acctFile0001', 'آزمون راهنمای شروع', QUESTIONS, 70, true);
  env.addQuiz('mlmFile00001', 'آزمون معرفی محصول', QUESTIONS, 50, true);
  env.addQuiz('bnplFile00001', 'آزمون فروش', QUESTIONS, 70, true);
  return env;
}

function codeOf(fn) {
  try { fn(); return null; } catch (e) { return e.message; }
}

/* ---------------- ابزارها ---------------- */

test('ابزارهای پایه: تیم‌ها، حدنصاب، بولین سلول، شناسه و ایمیل', function () {
  const env = createEnv();
  const c = env.ctx;
  assert.deepEqual(Array.from(c.parseTeams_('Account, mlm, telesales, bad')), ['account', 'mlm', 'telesales']);
  assert.deepEqual(Array.from(c.parseTeams_('')), []);
  assert.equal(c.clampPass_(0), 1);
  assert.equal(c.clampPass_(150), 100);
  assert.equal(c.clampPass_('x'), 70);
  assert.equal(c.clampPass_(72.6), 73);
  assert.equal(c.toBoolCell_('FALSE', true), false);
  assert.equal(c.toBoolCell_('خیر', true), false);
  assert.equal(c.toBoolCell_('', true), true);
  assert.equal(c.toBoolCell_(false, true), false);
  assert.equal(c.isDriveId_('14or5GdiS6QoRbq3fIQWW-Yf0y8s2bUJ8'), true);
  assert.equal(c.isDriveId_("x' or '1'='1"), false);
  assert.equal(c.isDriveId_('abc'), false);
  assert.equal(c.isValidEmail_('a@b.co'), true);
  assert.equal(c.isValidEmail_('a@b'), false);
  assert.equal(c.escapeQuery_("a'b\\c"), "a\\'b\\\\c");
  assert.equal(c.cleanText_('  سلام\n دنیا  ', 100), 'سلام دنیا');
  assert.equal(c.cleanText_('abcdef', 3), 'abc');
  assert.equal(codeOf(function () { c.requireId_("bad'id", 'شناسه'); }).includes('معتبر نیست'), true);
});

test('اعتبارسنجی سوال‌های آزمون', function () {
  const env = createEnv();
  const c = env.ctx;
  const ok = c.normalizeQuestions_(QUESTIONS);
  assert.equal(ok.length, 4);
  assert.equal(ok[0].answer, 0);
  assert.match(codeOf(function () { c.normalizeQuestions_([]); }), /حداقل یک سوال/);
  assert.match(codeOf(function () { c.normalizeQuestions_([{ q: 'a', options: ['x'], answer: 0 }]); }), /۲ تا ۸ گزینه/);
  assert.match(codeOf(function () { c.normalizeQuestions_([{ q: 'a', options: ['x', 'y'], answer: 2 }]); }), /پاسخ درست/);
  assert.match(codeOf(function () { c.normalizeQuestions_([{ q: ' ', options: ['x', 'y'], answer: 0 }]); }), /متن سوال/);
  assert.match(codeOf(function () { c.normalizeQuestions_([{ q: 'a', options: ['x', ' '], answer: 0 }]); }), /گزینه خالی/);
  assert.match(codeOf(function () { c.parseQuestions_('not json'); }), /ساختار سوالات آزمون/);
  assert.equal(c.normalizeQuestions_([{ q: '  س ', options: [' الف ', 'ب'], answer: 1 }])[0].q, 'س');
  const big = [];
  for (let i = 0; i < 11; i++) big.push({ q: 'q' + i, options: ['a', 'b'], answer: 0 });
  assert.match(codeOf(function () { c.normalizeQuestions_(big); }), /حداکثر ۱۰/);
});

/* ---------------- هویت و دسترسی ---------------- */

/* ---------------- راه‌اندازی خودکار و صفحه خطا ---------------- */

const USER_HEADERS = ['userId', 'fullName', 'username', 'passwordHash', 'passwordSalt', 'passwordEnc', 'role', 'teams', 'status', 'mustChangePassword', 'createdAt', 'lastLoginAt', 'lastSeenAt'];
const SHEET_HEADERS = {
  Quizzes: ['ItemId', 'ItemName', 'QuestionsJSON', 'PassScore', 'Active'],
  Attempts: ['Timestamp', 'Email', 'ItemId', 'ItemName', 'Score', 'Passed', 'AnswersJSON'],
  Paths: ['TeamKey', 'ItemId', 'Order', 'Title', 'Required'],
  Views: ['Email', 'ItemId', 'ViewedAt'],
  AttemptsArchive: ['Timestamp', 'Email', 'ItemId', 'ItemName', 'Score', 'Passed', 'AnswersJSON'],
  AIQueue: ['JobId', 'ItemId', 'ItemName', 'Status', 'QuestionCount', 'ResultCount', 'Attempts', 'RequestedBy', 'RequestedAt', 'StartedAt', 'FinishedAt', 'NextAttemptAt', 'Model', 'Error'],
  Questions: ['QuestionId', 'ItemId', 'ItemName', 'Question', 'OptionsJSON', 'AnswerIndex', 'Explanation', 'Source', 'Status', 'JobId', 'Model', 'CreatedAt', 'UpdatedAt', 'ApprovedBy', 'ApprovedAt'],
  LessonGaps: ['GapId', 'Email', 'UserId', 'FullName', 'TeamKey', 'ItemId', 'ItemName', 'QuestionIndex', 'QuestionText', 'Source', 'Status', 'CreatedAt', 'OpenedAt', 'ViewedAt', 'ResolvedBy', 'ResolvedByName', 'ResolvedAt'],
  Users: USER_HEADERS
};

function headersOf(env, sheetName) {
  const sheet = env.sheet(sheetName);
  const len = SHEET_HEADERS[sheetName].length;
  return sheet.getRange(1, 1, 1, len).getValues()[0].join('|');
}

function teamFolderNames(env, rootId) {
  const root = env.drive.getFolderById(rootId);
  const names = [];
  const it = root.getFolders();
  while (it.hasNext()) names.push(it.next().getName());
  return names;
}

test('setupAcademy روی محیط خالی: پوشه‌ها، شیت، برگ‌ها، مدیر و کلید رمز را خودکار می‌سازد', function () {
  const env = createEnv();
  // نه شیتی هست، نه پوشه‌ای، نه Script Property
  const res = env.ctx.setupAcademy();
  assert.equal(res.ok, true);
  assert.match(res.spreadsheetUrl, /^https:\/\/docs\.google\.com\/spreadsheets\/d\//);
  assert.equal(env.getProp('ACADEMY_SPREADSHEET_ID'), res.spreadsheetId);
  assert.equal(env.getProp('ROOT_FOLDER_ID'), res.rootFolderId);
  assert.ok(env.getProp('PASSWORD_ENC_KEY'));
  assert.equal(env.state.sheets.size, 1, 'فقط یک شیت داده ساخته می‌شود');

  const root = env.drive.getFolderById(res.rootFolderId);
  assert.equal(root.getName(), 'آکادمی شوراکا');
  const folders = teamFolderNames(env, res.rootFolderId);
  ['Account', 'MLM', 'BNPL', 'Tele Sales'].forEach(function (name) {
    assert.ok(folders.indexOf(name) !== -1, 'پوشه تیم ' + name);
  });
  assert.equal(env.drive.getFileById(res.spreadsheetId).parents[0], res.rootFolderId, 'شیت داخل پوشه اصلی ساخته می‌شود');

  const ss = env.state.sheets.get(res.spreadsheetId);
  assert.ok(ss);
  Object.keys(SHEET_HEADERS).forEach(function (name) {
    assert.ok(ss.getSheetByName(name), 'برگ ' + name);
    assert.equal(headersOf(env, name), SHEET_HEADERS[name].join('|'), 'سرستون‌های ' + name);
  });

  // بدون ADMIN_USERNAME/ADMIN_PASSWORD: کاربر admin و پسورد موقت ساخته می‌شود
  assert.equal(res.adminUsername, 'admin');
  assert.equal(res.adminCreated, true);
  assert.ok(res.adminPassword && res.adminPassword.length >= 8);
  assert.match(res.adminPassword, /[a-z]/);
  assert.match(res.adminPassword, /[0-9]/);
  assert.equal(env.getProp('ADMIN_USERNAME'), 'admin');
  assert.equal(env.getProp('ADMIN_PASSWORD'), res.adminPassword);
  assert.match(res.message, /پسورد موقت/);
  assert.equal(env.sheet('Users').getLastRow(), 2); // سرستون + مدیر

  const login = env.raw.doLogin('admin', res.adminPassword);
  assert.equal(login.user.role, 'admin');
  assert.equal(login.user.username, 'admin');
  assert.equal(login.mustChangePassword, true);
  assert.deepEqual(Array.from(login.user.teams), ['account', 'mlm', 'bnpl', 'telesales']);
});

test('setupAcademy با ADMIN_USERNAME/ADMIN_PASSWORD از Script Properties همان‌ها را استفاده می‌کند', function () {
  const env = createEnv();
  env.setProp('ADMIN_USERNAME', 'hadi');
  env.setProp('ADMIN_PASSWORD', 'Admin@12345');
  const res = env.ctx.setupAcademy();
  assert.equal(res.adminUsername, 'hadi');
  assert.equal(res.adminCreated, true);
  assert.equal(res.adminPassword, '');
  assert.match(res.message, /کاربر مدیر hadi ساخته شد/);
  assert.equal(env.raw.doLogin('hadi', 'Admin@12345').user.role, 'admin');
  // پسورد ضعیف از Script Properties رد می‌شود
  const env2 = createEnv();
  env2.setProp('ADMIN_USERNAME', 'hadi');
  env2.setProp('ADMIN_PASSWORD', 'weak');
  assert.match(codeOf(function () { env2.ctx.setupAcademy(); }), /ADMIN_PASSWORD|پسورد/);
});

test('اجرای دوباره setupAcademy بی‌خطر است و داده‌ها، مدیر و Script Properties را خراب نمی‌کند', function () {
  const env = createEnv();
  const first = env.ctx.setupAcademy();
  const login = env.raw.doLogin('admin', first.adminPassword);
  env.raw.changePassword(login.token, first.adminPassword, 'Owner@12345');

  // داده نمونه: کاربر، آزمون، تلاش، بازدید و مسیر
  const folders = teamFolderNames(env, first.rootFolderId);
  assert.ok(folders.length >= 4);
  const root = env.drive.getFolderById(first.rootFolderId);
  let accountId = '';
  const it = root.getFolders();
  while (it.hasNext()) { const f = it.next(); if (f.getName() === 'Account') accountId = f.getId(); }
  env.drive.addFile('راهنمای شروع.pdf', 'application/pdf', accountId, 'acctFile0001', 1024);
  env.addUser('sara', 'سارا', 'learner', ['account', 'mlm'], true, 'Pass@1234');
  env.addQuiz('acctFile0001', 'آزمون راهنما', QUESTIONS, 70, true);
  env.setEmail('sara');
  env.ctx.submitQuiz('acctFile0001', [0, 1, 0, 1]);
  env.ctx.markViewed('acctFile0001');

  const before = {};
  const rowsBefore = {};
  ['Users', 'Quizzes', 'Attempts', 'Paths', 'Views', 'AttemptsArchive'].forEach(function (name) {
    rowsBefore[name] = env.sheet(name).getDataRange().getValues();
  });
  ['ROOT_FOLDER_ID', 'ACADEMY_SPREADSHEET_ID', 'PASSWORD_ENC_KEY', 'ADMIN_USERNAME', 'ADMIN_PASSWORD'].forEach(function (key) {
    before[key] = env.getProp(key);
  });

  const second = env.ctx.setupAcademy();
  assert.equal(second.ok, true);
  assert.equal(second.adminCreated, false, 'مدیر تکراری ساخته نمی‌شود');
  assert.equal(second.adminUsername, 'admin');
  assert.equal(second.adminPassword, '');
  assert.match(second.message, /از قبل وجود دارد/);
  assert.equal(second.spreadsheetId, first.spreadsheetId);
  assert.equal(second.rootFolderId, first.rootFolderId);
  assert.equal(env.state.sheets.size, 1, 'شیت دوم ساخته نمی‌شود');
  assert.equal(env.drive.getFolderById(first.rootFolderId).getFolders().hasNext(), true);
  assert.equal(teamFolderNames(env, first.rootFolderId).length, 4, 'پوشه تکراری ساخته نمی‌شود');
  Object.keys(before).forEach(function (key) {
    assert.equal(env.getProp(key), before[key], 'Script Property ' + key + ' عوض نمی‌شود');
  });
  Object.keys(rowsBefore).forEach(function (name) {
    assert.deepEqual(env.sheet(name).getDataRange().getValues(), rowsBefore[name], 'داده‌های ' + name + ' دست‌نخورده می‌مانند');
  });
  assert.equal(env.sheet('Users').getLastRow(), 3); // سرستون + مدیر + سارا
  env.raw.doLogin('admin', 'Owner@12345');
  env.raw.doLogin('sara', 'Pass@1234');
});

test('ورود قبل از راه‌اندازی پیام روشن SETUP_NEEDED می‌دهد و شیت خالی نمی‌سازد', function () {
  const env = createEnv();
  assert.match(codeOf(function () { env.raw.doLogin('admin', 'Admin@12345'); }), /^SETUP_NEEDED:/);
  assert.equal(env.state.sheets.size, 0, 'ورود ناموفق نباید شیت بسازد');
  // شیت هست ولی مدیر ساخته نشده
  const env2 = createEnv();
  env2.setProp('ADMIN_USERNAME', 'hadi');
  env2.setProp('ADMIN_PASSWORD', '');
  env2.ctx.setupAcademy();
  const env3 = createEnv();
  const ss = env3.ctx.getSpreadsheet_(); // خودترمیمی: شیت و برگ‌ها ساخته می‌شوند
  assert.ok(ss.getSheetByName('Users'));
  env3.setProp('ACADEMY_SPREADSHEET_ID', ss.getId());
  assert.equal(env3.ctx.getSpreadsheet_().getId(), ss.getId());
  assert.match(codeOf(function () { env3.raw.doLogin('admin', 'Admin@12345'); }), /^SETUP_NEEDED:/);
});

test('نبود شیت: doGet صفحه راهنمای فارسی با دکمه تلاش دوباره نشان می‌دهد، نه صفحه سفید', function () {
  const env = createEnv();
  const out = env.ctx.doGet();
  const html = out.getContent();
  assert.ok(html.length > 500, 'صفحه خروجی نباید خالی باشد');
  assert.match(html, /dir="rtl"/);
  assert.match(html, /<html lang="fa"/);
  assert.match(html, /هنوز راه‌اندازی نشده است/);
  assert.match(html, /setupAcademy/);
  assert.match(html, /تلاش دوباره/);
  assert.match(html, /id="retryBtn"/);
  assert.match(html, /location\.reload\(\)/);
  assert.equal(html.indexOf('id="loginScreen"') === -1, true, 'صفحه راه‌اندازی نباید صفحه ورود ناقص نشان دهد');
  assert.equal(out.title, 'آکادمی یادگیری شرکا | شرکای بیمه بازار');
  assert.equal(env.state.sheets.size, 0, 'doGet در حالت نبود شیت نباید چیزی بسازد');
  // اگر فقط برگ مدیر ناقص باشد هم صفحه راهنما با همان مورد نشان داده می‌شود
  const env2 = createEnv();
  env2.setProp('ADMIN_USERNAME', 'hadi');
  env2.setProp('ADMIN_PASSWORD', 'Admin@12345');
  env2.ctx.setupAcademy();
  const ss = env2.state.sheets.get(env2.getProp('ACADEMY_SPREADSHEET_ID'));
  ss.deleteSheet(ss.getSheetByName('Paths'));
  const ready = env2.ctx.doGet().getContent();
  assert.match(ready, /id="loginScreen"/, 'برگ ناقص خودکار ساخته می‌شود و برنامه باز می‌شود');
  assert.ok(ss.getSheetByName('Paths'), 'برگ Paths در doGet خودکار ساخته شد');
  // نبود کاربر مدیر: صفحه راهنما با مورد کاربر مدیر
  const users = ss.getSheetByName('Users');
  for (let r = users.getLastRow(); r >= 2; r--) users.deleteRow(r);
  const setupHtml = env2.ctx.doGet().getContent();
  assert.match(setupHtml, /هنوز راه‌اندازی نشده است/);
  assert.match(setupHtml, /کاربر مدیر/);
});

test('خطای doGet، include یا قالب: صفحه خطای فارسی با تلاش دوباره به‌جای صفحه سفید', function () {
  const env = world();
  const ok = env.ctx.doGet().getContent();
  assert.match(ok, /id="loginScreen"/);
  assert.match(ok, /id="bootError"/);
  assert.match(ok, /id="loginSetup"/);
  assert.equal(/<\?/.test(ok), false);

  env.state.htmlFail = 'include';
  const badInclude = env.ctx.doGet().getContent();
  assert.match(badInclude, /باز کردن برنامه ممکن نشد/);
  assert.match(badInclude, /setupAcademy/);
  assert.match(badInclude, /id="retryBtn"/);
  assert.equal(badInclude.indexOf('id="loginScreen"') === -1, true);
  assert.ok(badInclude.replace(/<[^>]+>/g, '').trim().length > 80, 'صفحه خطا خالی نیست');

  env.state.htmlFail = 'evaluate';
  const badTemplate = env.ctx.doGet().getContent();
  assert.match(badTemplate, /باز کردن برنامه ممکن نشد/);
  assert.match(badTemplate, /جزئیات فنی خطا/);
  assert.match(badTemplate, /simulated template failure/);
  assert.match(badTemplate, /id="retryBtn"/);
  assert.equal(badTemplate.indexOf('AdminServer.gs') !== -1, true, 'راهنمای نام فایل‌ها با نام جدید');
  assert.equal(badTemplate.indexOf('Admin.gs<') === -1, true);
});

test('نبود یک برگ: توابع سرور برگ را خودکار با سرستون درست می‌سازند و شیت داده را هم دوباره می‌سازند', function () {
  const env = world();
  const ss = env.state.lastSpreadsheet;
  ['Quizzes', 'Attempts', 'Paths', 'Views', 'AttemptsArchive'].forEach(function (name) {
    ss.deleteSheet(ss.getSheetByName(name));
  });
  env.setEmail(ADMIN);
  const adm = env.ctx.getAdminData();
  assert.equal(adm.quizzes.length, 0);
  ['Quizzes', 'Attempts', 'Paths', 'Views', 'AttemptsArchive'].forEach(function (name) {
    assert.ok(env.sheet(name), 'برگ ' + name + ' خودکار ساخته شد');
    assert.equal(headersOf(env, name), SHEET_HEADERS[name].join('|'));
  });
  env.ctx.saveQuiz({ itemId: 'acctFile0001', itemName: 'آزمون تازه', questions: QUESTIONS });
  assert.equal(env.sheet('Quizzes').getLastRow(), 2);
  env.setEmail(SARA);
  assert.ok(env.ctx.getHome());
  env.ctx.markViewed('acctFile0001');
  assert.equal(env.sheet('Views').getLastRow(), 2);

  // حذف کل شیت داده: اولین فراخوانی بعدی آن را با برگ‌های کامل دوباره می‌سازد
  const oldId = env.getProp('ACADEMY_SPREADSHEET_ID');
  env.state.sheets.delete(oldId);
  env.clearCache();
  const fresh = env.ctx.getSpreadsheet_();
  assert.notEqual(fresh.getId(), oldId);
  assert.equal(env.getProp('ACADEMY_SPREADSHEET_ID'), fresh.getId());
  Object.keys(SHEET_HEADERS).forEach(function (name) {
    assert.ok(fresh.getSheetByName(name), 'برگ ' + name + ' در شیت تازه');
    assert.equal(fresh.getSheetByName(name).getRange(1, 1, 1, SHEET_HEADERS[name].length).getValues()[0].join('|'), SHEET_HEADERS[name].join('|'));
  });
});

test('tools/install.gs در پروژه خالی همه‌چیز را می‌سازد و برنامه اصلی دوباره نمی‌سازد', function () {
  const env = createEnv({ noApp: true });
  const installSource = fs.readFileSync(path.join(__dirname, '..', 'tools', 'install.gs'), 'utf8');
  require('node:vm').runInContext(installSource, env.ctx, { filename: 'install.gs' });
  const res = env.ctx.setupAcademy();
  assert.equal(res.ok, true);
  assert.equal(res.adminUsername, 'admin');
  assert.ok(res.adminPassword && res.adminPassword.length >= 8);
  assert.equal(env.getProp('ACADEMY_SPREADSHEET_ID'), res.spreadsheetId);
  assert.equal(env.getProp('ROOT_FOLDER_ID'), res.rootFolderId);
  assert.ok(env.getProp('PASSWORD_ENC_KEY'));
  assert.equal(env.getProp('ADMIN_USERNAME'), 'admin');
  assert.equal(env.getProp('ADMIN_PASSWORD'), res.adminPassword);
  const ss = env.state.sheets.get(res.spreadsheetId);
  Object.keys(SHEET_HEADERS).forEach(function (name) {
    const sh = ss.getSheetByName(name);
    assert.ok(sh, 'برگ ' + name);
    assert.equal(sh.getRange(1, 1, 1, SHEET_HEADERS[name].length).getValues()[0].join('|'), SHEET_HEADERS[name].join('|'), 'سرستون‌های ' + name);
  });
  assert.equal(ss.getSheetByName('Users').getLastRow(), 2);
  assert.equal(env.drive.getFileById(res.spreadsheetId).parents[0], res.rootFolderId);
  ['Account', 'MLM', 'BNPL', 'Tele Sales'].forEach(function (name) {
    assert.ok(teamFolderNames(env, res.rootFolderId).indexOf(name) !== -1, 'پوشه تیم ' + name);
  });

  env.loadAppFiles();
  const login = env.raw.doLogin('admin', res.adminPassword);
  assert.equal(login.user.role, 'admin');
  assert.equal(login.mustChangePassword, true);
  env.raw.changePassword(login.token, res.adminPassword, 'Owner@12345');

  const again = env.ctx.setupAcademy();
  assert.equal(again.ok, true);
  assert.equal(again.adminCreated, false);
  assert.equal(again.spreadsheetId, res.spreadsheetId);
  assert.equal(again.rootFolderId, res.rootFolderId);
  assert.equal(env.state.sheets.size, 1);
  assert.equal(ss.getSheetByName('Users').getLastRow(), 2);
  assert.equal(env.raw.doLogin('admin', 'Owner@12345').user.role, 'admin');
  const html = env.ctx.doGet().getContent();
  assert.match(html, /id="loginScreen"/);
  // اجرای دوباره install.gs هم بی‌خطر است
  require('node:vm').runInContext(installSource, env.ctx, { filename: 'install-again.gs' });
  const third = env.ctx.setupAcademy();
  assert.equal(third.adminCreated, false);
  assert.equal(env.state.sheets.size, 1);
  assert.equal(env.raw.doLogin('admin', 'Owner@12345').user.role, 'admin');
});

test('شناسایی کاربر از توکن نشست و رد توکن نامعتبر، منقضی و غیرفعال', function () {
  const env = world();
  env.setEmail(ADMIN);
  assert.equal(env.ctx.getUserContext_(env.token).role, 'admin');
  assert.deepEqual(Array.from(env.ctx.getUserContext_(env.token).teams), ['account', 'mlm', 'bnpl', 'telesales']);

  env.setEmail(SARA);
  const sara = env.ctx.getUserContext_(env.token);
  assert.equal(sara.role, 'learner');
  assert.equal(sara.username, 'sara');
  assert.deepEqual(Array.from(sara.teams), ['account', 'mlm']);

  // توکن نامعتبر و بدون توکن
  assert.match(codeOf(function () { env.raw.getBootstrap('bad-token'); }), /^AUTH_EXPIRED:/);
  assert.match(codeOf(function () { env.raw.getHome(''); }), /^AUTH_EXPIRED:/);

  // توکن منقضی: expiresAt در کش به گذشته برده می‌شود
  const sessionKey = 'sess_v2_' + env.token;
  const sess = JSON.parse(env.state.cache.get(sessionKey));
  sess.expiresAt = Date.now() - 1000;
  env.state.cache.set(sessionKey, JSON.stringify(sess));
  assert.match(codeOf(function () { env.raw.getBootstrap(env.token); }), /^AUTH_EXPIRED:/);

  // کاربر غیرفعال
  env.setEmail(INACTIVE);
  assert.match(codeOf(function () { env.raw.getBootstrap(env.token); }), /^AUTH_EXPIRED:/);
  assert.match(codeOf(function () { env.raw.doLogin('inactive', 'Pass@1234'); }), /غیرفعال/);
});

test('هش نمکی پسورد، رمزگذاری AES و بررسی پسورد درست و اشتباه', function () {
  const env = world();
  const rec = env.ctx.getUserByUsername_('sara');
  assert.ok(rec.passwordSalt && rec.passwordSalt.length >= 32);
  assert.ok(rec.passwordHash && rec.passwordHash.length === 64);
  assert.notEqual(rec.passwordHash, 'Pass@1234');
  assert.equal(env.ctx.hashPassword_('Pass@1234', rec.passwordSalt), rec.passwordHash);
  assert.equal(env.ctx.verifyPassword_('Pass@1234', rec.passwordSalt, rec.passwordHash), true);
  assert.equal(env.ctx.verifyPassword_('wrong', rec.passwordSalt, rec.passwordHash), false);
  assert.ok(/^v1:/.test(rec.passwordEnc));
  assert.equal(env.ctx.decryptPassword_(rec.passwordEnc), 'Pass@1234');
  // دو کاربر با پسورد یکسان هش متفاوت دارند چون نمک تصادفی است
  const env2 = createEnv(); env2.setup(); env2.addUser('sara@bimebazar.com', 'سارا', 'learner', ['account']);
  assert.notEqual(env2.ctx.getUserByUsername_('sara').passwordSalt, rec.passwordSalt);

  const ok = env.raw.doLogin('sara', 'Pass@1234');
  assert.ok(ok.token && ok.token.length >= 64);
  assert.equal(ok.user.username, 'sara');
  assert.throws(function () { env.raw.doLogin('sara', 'wrong'); }, /یوزر یا پسورد اشتباه/);
  assert.throws(function () { env.raw.doLogin('ghost', 'Pass@1234'); }, /یوزر یا پسورد اشتباه/);
  assert.throws(function () { env.raw.doLogin('sara', ''); }, /یوزر یا پسورد اشتباه/);
  assert.equal(env.raw.getSession(ok.token).username, 'sara');
  assert.equal(env.raw.doLogout(ok.token).ok, true);
  assert.throws(function () { env.raw.getSession(ok.token); }, /AUTH_EXPIRED:/);
});

test('قفل موقت بعد از پنج تلاش ناموفق و پیام فارسی', function () {
  const env = world();
  for (let i = 0; i < 4; i++) {
    assert.throws(function () { env.raw.doLogin('sara', 'bad-pass'); }, /یوزر یا پسورد اشتباه/);
  }
  assert.throws(function () { env.raw.doLogin('sara', 'bad-pass'); }, /۵ تلاش ناموفق/);
  // حتی پسورد درست هم در مدت قفل رد می‌شود
  assert.throws(function () { env.raw.doLogin('sara', 'Pass@1234'); }, /قفل/);
});

test('mustChangePassword، تغییر پسورد و نمایش/تغییر پسورد توسط مدیر', function () {
  const env = world();
  const adminId = env.ctx.getUserByUsername_('hadi').userId;
  // مدیر پسورد سارا را می‌بیند
  env.setEmail(ADMIN);
  const saraId = env.ctx.getUserByUsername_('sara').userId;
  assert.equal(env.ctx.getUserPassword(saraId).password, 'Pass@1234');
  assert.throws(function () { env.ctx.setUserPassword(saraId, 'weak'); }, /پسورد/);
  assert.equal(env.ctx.setUserPassword(saraId, 'NewPass@123').ok, true);
  env.setEmail(SARA);
  assert.throws(function () { env.raw.doLogin('sara', 'Pass@1234'); }, /یوزر یا پسورد اشتباه/);
  const login = env.raw.doLogin('sara', 'NewPass@123');
  assert.equal(login.mustChangePassword, true);
  assert.equal(env.raw.getSession(login.token).mustChangePassword, true);
  assert.throws(function () { env.raw.changePassword(login.token, 'wrong', 'Another@123'); }, /پسورد فعلی اشتباه/);
  assert.throws(function () { env.raw.changePassword(login.token, 'NewPass@123', 'weak'); }, /پسورد/);
  assert.equal(env.raw.changePassword(login.token, 'NewPass@123', 'Another@123').ok, true);
  assert.equal(env.raw.getSession(login.token).mustChangePassword, false);
  env.setEmail(ADMIN);
  assert.equal(env.ctx.getUserPassword(saraId).password, 'Another@123');
  // کارشناس به تابع مدیر دسترسی ندارد
  env.setEmail(SARA);
  assert.throws(function () { env.ctx.getUserPassword(adminId); }, /دسترسی لازم/);
  assert.throws(function () { env.ctx.setUserPassword(saraId, 'Hacked@123'); }, /دسترسی لازم/);
  // لاگین آخرین بازدید را ثبت می‌کند
  assert.ok(env.ctx.getUserByUsername_('sara').lastLoginAt);
});

test('getBootstrap تیم‌های مجاز و پرچم گزارش را برمی‌گرداند', function () {
  const env = world();
  env.setEmail(MANAGER);
  const boot = env.ctx.getBootstrap();
  assert.deepEqual(Array.from(boot.teams, function (t) { return t.key; }), ['account']);
  assert.equal(boot.canReport, true);
  assert.equal(boot.isAdmin, false);
  assert.equal(boot.demo, false);
  assert.equal(boot.pageSize, 12);
});

/* ---------------- کتابخانه و صفحه‌بندی ---------------- */

test('getLibraryPage: دسترسی تیم، پوشه بیرون تیم و ورودی نامعتبر را رد می‌کند', function () {
  const env = world();
  env.setEmail(SARA);
  assert.equal(codeOf(function () { env.ctx.getLibraryPage('', '', '', 'all', 'telesales'); }), 'به این تیم دسترسی ندارید.');
  assert.equal(codeOf(function () { env.ctx.getLibraryPage('mlmFile00001', '', '', 'all', 'account'); }), 'دسترسی به این پوشه مجاز نیست.');
  assert.equal(codeOf(function () { env.ctx.getLibraryPage('', '', '', 'all', 'bad'); }), 'تیم معتبر نیست.');
  assert.equal(codeOf(function () { env.ctx.getLibraryPage("x' or '1'='1", '', '', 'all', 'account'); }), 'شناسه پوشه معتبر نیست.');

  const root = env.ctx.getLibraryPage('', '', '', 'all', 'account');
  assert.equal(root.folderId, 'acctFolder01');
  assert.equal(root.folderName, 'اکانت');
  assert.equal(root.hasMore, false);

  const sub = env.ctx.getLibraryPage('acctSub00001', '', '', 'all', 'account');
  assert.equal(sub.items.length, 1);
  assert.equal(sub.items[0].name, 'ویدیو معرفی');
  assert.equal(sub.items[0].icon, 'VIDEO');

  // فیلتر و جست‌وجو
  const onlyFiles = env.ctx.getLibraryPage('', '', '', 'file', 'account');
  assert.equal(onlyFiles.items.every(function (i) { return i.kind === 'file'; }), true);
  const search = env.ctx.getLibraryPage('', '', 'راهنما', 'all', 'account');
  assert.equal(search.items.length, 1);
  assert.equal(search.items[0].name, 'راهنمای شروع.pdf');
});

test('صفحه‌بندی: ۲۷ آیتم با اندازه صفحه ۱۰ در سه صفحه بدون تکرار و بدون جاافتادگی', function () {
  const env = world();
  for (let i = 1; i <= 25; i++) env.drive.addFile('فایل ' + String(i).padStart(2, '0') + '.pdf', 'application/pdf', 'acctFolder01');
  env.setProp('PAGE_SIZE', '10');
  env.clearCache();
  env.setEmail(SARA);

  const seen = [];
  let token = '';
  let pages = 0;
  let guard = 0;
  do {
    const res = env.ctx.getLibraryPage('', token, '', 'all', 'account');
    assert.equal(res.items.length <= 10, true);
    res.items.forEach(function (it) { seen.push(it.id); });
    token = res.nextPageToken;
    assert.equal(res.hasMore, !!res.nextPageToken);
    pages++;
    guard++;
  } while (token && guard < 10);

  assert.equal(pages, 3);
  assert.equal(seen.length, 27);
  assert.equal(new Set(seen).size, 27);
  // پوشه‌ها قبل از فایل‌ها می‌آیند
  const firstPage = env.ctx.getLibraryPage('', '', '', 'all', 'account');
  assert.equal(firstPage.items[0].kind, 'folder');
  // توکن دست‌کاری‌شده نادیده گرفته می‌شود
  const badToken = env.ctx.getLibraryPage('', "o:10'", '', 'all', 'account');
  assert.equal(badToken.items.length, 10);
  // فیلتر «فایل» هم صفحه‌بندی درست دارد: ۲۶ فایل در سه صفحه ۱۰، ۱۰ و ۶
  const filesMid = env.ctx.getLibraryPage('', 'o:10', '', 'file', 'account');
  assert.equal(filesMid.items.length, 10);
  assert.equal(filesMid.hasMore, true);
  const filesPage = env.ctx.getLibraryPage('', 'o:20', '', 'file', 'account');
  assert.equal(filesPage.items.length, 6);
  assert.equal(filesPage.hasMore, false);
});

test('نقشه آزمون‌ها یک بار خوانده و به آیتم‌ها متصل می‌شود', function () {
  const env = world();
  env.setEmail(SARA);
  const quizSheet = env.sheet('Quizzes');
  const original = quizSheet.getDataRange.bind(quizSheet);
  let reads = 0;
  quizSheet.getDataRange = function () { reads++; return original(); };
  const page = env.ctx.getLibraryPage('', '', '', 'all', 'account');
  env.ctx.getLibraryPage('', '', '', 'all', 'account');
  const guide = page.items.find(function (i) { return i.id === 'acctFile0001'; });
  assert.equal(guide.quiz.available, true);
  assert.equal(guide.quiz.passScore, 70);
  const sub = page.items.find(function (i) { return i.kind === 'folder'; });
  assert.equal(sub.quiz.available, false);
  assert.equal(reads, 1);
});

/* ---------------- آزمون ---------------- */

test('getQuiz: کنترل تیم، نبود آزمون و پنهان ماندن پاسخ درست', function () {
  const env = world();
  env.setEmail(SARA);
  const q = env.ctx.getQuiz('acctFile0001');
  assert.equal(q.itemName, 'آزمون راهنمای شروع');
  assert.equal(q.questions.length, 4);
  assert.equal('answer' in q.questions[0], false);

  assert.match(codeOf(function () { env.ctx.getQuiz('bnplFile00001'); }), /دسترسی ندارید/);
  assert.match(codeOf(function () { env.ctx.getQuiz('acctFile0002'); }), /آزمونی تعریف نشده/);
  assert.match(codeOf(function () { env.ctx.getQuiz("bad'id"); }), /معتبر نیست/);

  env.setEmail(REZA);
  assert.match(codeOf(function () { env.ctx.getQuiz('acctFile0001'); }), /دسترسی ندارید/);
});

test('submitQuiz: نمره‌دهی سمت سرور، قبولی، مرور پاسخ‌ها و ثبت تلاش', function () {
  const env = world();
  env.setEmail(SARA);
  const res = env.ctx.submitQuiz('acctFile0001', [0, 1, 0, 0]);
  assert.equal(res.correct, 3);
  assert.equal(res.total, 4);
  assert.equal(res.score, 75);
  assert.equal(res.passed, true);
  assert.equal(res.passScore, 70);
  assert.equal(res.review.length, 4);
  assert.equal(res.review[0].correct, 0);
  assert.equal(res.review[3].chosen, 0);
  assert.equal(res.review[3].correct, 1);
  clearMyGaps(env); // پاسخ غلط آزمون همین درس را تا دیدن بخش می‌بندد

  const rows = env.sheet('Attempts').getDataRange().getValues();
  assert.equal(rows.length, 2);
  assert.equal(rows[1][1], 'sara');
  assert.equal(rows[1][2], 'acctFile0001');
  assert.equal(rows[1][4], 75);
  assert.equal(rows[1][5], true);
  assert.deepEqual(JSON.parse(rows[1][6]), [0, 1, 0, 0]);

  // پاسخ خارج از بازه و منفی، غلط حساب می‌شود
  const failed = env.ctx.submitQuiz('acctFile0001', [5, -1, 9, 3]);
  assert.equal(failed.correct, 0);
  assert.equal(failed.score, 0);
  assert.equal(failed.passed, false);
  assert.deepEqual(JSON.parse(env.sheet('Attempts').getDataRange().getValues()[2][6]), [-1, -1, -1, -1]);

  // حدنصاب دقیق: ۵۰ برای آزمون MLM با ۲ پاسخ درست
  env.setEmail(REZA);
  const half = env.ctx.submitQuiz('mlmFile00001', [0, 1, 5, 5]);
  assert.equal(half.score, 50);
  assert.equal(half.passed, true);
});

test('submitQuiz: ورودی نامعتبر و تیم غیرمجاز رد می‌شود', function () {
  const env = world();
  env.setEmail(SARA);
  assert.match(codeOf(function () { env.ctx.submitQuiz('acctFile0001', 'bad'); }), /پاسخ‌ها معتبر نیستند/);
  assert.match(codeOf(function () { env.ctx.submitQuiz('acctFile0001', [0, 1]); }), /تعداد پاسخ‌ها/);
  assert.match(codeOf(function () { env.ctx.submitQuiz('bnplFile00001', [0, 1, 0, 1]); }), /دسترسی ندارید/);
  assert.match(codeOf(function () { env.ctx.submitQuiz("x' or '1'='1", [0]); }), /معتبر نیست/);
  assert.match(codeOf(function () { env.ctx.submitQuiz('acctFile0002', [0]); }), /آزمونی تعریف نشده|آزمون پیدا نشد/);
  assert.equal(env.sheet('Attempts').getLastRow(), 1); // فقط سرستون
});

test('آزمون غیرفعال نمایش داده نمی‌شود', function () {
  const env = world();
  env.addQuiz('teleFile00001', 'آزمون غیرفعال', QUESTIONS, 60, 'FALSE');
  env.setEmail(ADMIN);
  assert.match(codeOf(function () { env.ctx.getQuiz('teleFile00001'); }), /آزمونی تعریف نشده/);
  const listing = env.ctx.getAdminData().quizzes.find(function (q) { return q.itemId === 'teleFile00001'; });
  assert.equal(listing.active, false);
});

/* ---------------- مدیریت آزمون و کاربر ---------------- */

test('saveQuiz و deleteQuiz: فقط مدیر، اعتبارسنجی محتوا و باطل شدن کش', function () {
  const env = world();
  env.setEmail(SARA);
  assert.match(codeOf(function () { env.ctx.saveQuiz({ itemId: 'acctFile0002', itemName: 'x', questions: QUESTIONS }); }), /دسترسی لازم/);

  env.setEmail(ADMIN);
  assert.match(codeOf(function () { env.ctx.saveQuiz({ itemId: 'bnplFile00001', itemName: ' ', questions: QUESTIONS }); }), /نام آزمون/);
  assert.match(codeOf(function () { env.ctx.saveQuiz({ itemId: 'acctFile0002', itemName: 'x', questions: [] }); }), /حداقل یک سوال/);
  assert.match(codeOf(function () { env.ctx.saveQuiz({ itemId: 'notInAnyTeam01', itemName: 'x', questions: QUESTIONS }); }), /پیدا نشد/);

  // ساخت آزمون جدید برای فایل داخل تیم
  const saved = env.ctx.saveQuiz({ itemId: 'acctFile0002', itemName: ' آزمون ویدیو ', questions: [{ q: 'س', options: ['a', 'b'], answer: 0 }], passScore: 0, active: true });
  assert.equal(saved.ok, true);
  assert.equal(env.ctx.getQuiz('acctFile0002').itemName, 'آزمون ویدیو');
  assert.equal(env.ctx.getQuiz('acctFile0002').passScore, 1); // حدنصاب به بازه ۱ تا ۱۰۰ محدود شد

  // ذخیره دوباره همان محتوا ردیف تکراری نمی‌سازد
  const before = env.sheet('Quizzes').getLastRow();
  env.ctx.saveQuiz({ itemId: 'acctFile0002', itemName: 'آزمون ویرایش‌شده', questions: QUESTIONS, passScore: 80, active: true });
  assert.equal(env.sheet('Quizzes').getLastRow(), before);
  assert.equal(env.ctx.getQuiz('acctFile0002').itemName, 'آزمون ویرایش‌شده');

  // حذف
  env.ctx.deleteQuiz('acctFile0002');
  assert.equal(env.sheet('Quizzes').getLastRow(), before - 1);
  assert.match(codeOf(function () { env.ctx.deleteQuiz('acctFile0002'); }), /پیدا نشد/);
});

test('saveUser و deleteUser: یوزرنیم یکتا، اعتبارسنجی، محافظت از آخرین مدیر و حذف', function () {
  const env = world();
  env.setEmail(SARA);
  assert.match(codeOf(function () { env.ctx.saveUser({ username: 'x.y', fullName: 'x', password: 'User@1234', role: 'learner', teams: ['account'] }); }), /دسترسی لازم/);

  env.setEmail(ADMIN);
  assert.match(codeOf(function () { env.ctx.saveUser({ username: 'bad name', fullName: 'x', password: 'User@1234', role: 'learner', teams: ['account'] }); }), /یوزرنیم/);
  assert.match(codeOf(function () { env.ctx.saveUser({ username: 'x.y', fullName: 'x', password: 'User@1234', role: 'root', teams: ['account'] }); }), /نقش معتبر/);
  assert.match(codeOf(function () { env.ctx.saveUser({ username: 'x.y', fullName: 'x', password: 'User@1234', role: 'learner', teams: [] }); }), /حداقل یک تیم/);
  assert.match(codeOf(function () { env.ctx.saveUser({ username: 'x.y', fullName: 'x', password: 'weak', role: 'learner', teams: ['account'] }); }), /پسورد/);
  assert.match(codeOf(function () { env.ctx.saveUser({ username: 'x.y', fullName: 'x', role: 'learner', teams: ['account'] }); }), /پسورد لازم/);
  assert.match(codeOf(function () { env.ctx.saveUser({ username: 'sara', fullName: 'x', password: 'User@1234', role: 'learner', teams: ['account'] }); }), /قبلاً ثبت/);
  assert.match(codeOf(function () { env.ctx.saveUser({ username: 'hadi', fullName: 'x', password: 'User@1234', role: 'learner', teams: ['account'] }); }), /قبلاً ثبت|مدیر/);

  const adminId = env.ctx.getUserByUsername_('hadi').userId;
  assert.match(codeOf(function () { env.ctx.saveUser({ userId: adminId, username: 'hadi', fullName: 'هادی', role: 'learner', teams: ['account'] }); }), /حداقل یک مدیر فعال/);
  assert.match(codeOf(function () { env.ctx.saveUser({ userId: adminId, username: 'hadi', fullName: 'هادی', role: 'admin', status: 'disabled' }); }), /حداقل یک مدیر فعال/);

  const created = env.ctx.saveUser({ username: 'New.User', fullName: 'کاربر جدید', password: 'User@1234', role: 'learner', teams: ['account', 'bad'] });
  assert.equal(created.username, 'new.user');
  env.raw.doLogin('new.user', 'User@1234');
  const rec = env.ctx.getUserByUsername_('new.user');
  assert.deepEqual(Array.from(rec.teams), ['account']);

  // مدیر دوم اضافه می‌شود و می‌تواند مدیر اول را حذف کند
  env.setEmail(ADMIN);
  const admin2 = env.ctx.saveUser({ username: 'admin2', fullName: 'مدیر دوم', password: 'Admin2@1234', role: 'admin', teams: [] });
  env.setEmail('admin2');
  assert.match(codeOf(function () { env.ctx.deleteUser(admin2.userId); }), /حساب خودتان/);
  env.ctx.deleteUser(adminId);
  assert.equal(codeOf(function () { env.ctx.deleteUser(created.userId); }), null);
  assert.match(codeOf(function () { env.ctx.deleteUser('u-nobody'); }), /پیدا نشد/);
  // مدیر دوم دیگر تنها مدیر است و نمی‌تواند غیرفعال شود
  assert.match(codeOf(function () { env.ctx.saveUser({ userId: admin2.userId, username: 'admin2', fullName: 'مدیر دوم', role: 'learner', teams: ['account'] }); }), /حداقل یک مدیر فعال/);
});

/* ---------------- مسیر یادگیری و پیشرفت ---------------- */

test('markViewed: کنترل تیم و جلوگیری از ردیف تکراری', function () {
  const env = world();
  env.setEmail(SARA);
  assert.equal(env.ctx.markViewed('acctFile0001').ok, true);
  env.ctx.markViewed('acctFile0001');
  assert.equal(env.sheet('Views').getLastRow(), 2);
  assert.match(codeOf(function () { env.ctx.markViewed('bnplFile00001'); }), /دسترسی ندارید/);
  assert.match(codeOf(function () { env.ctx.markViewed("bad'id"); }), /معتبر نیست/);
});

test('savePath: فقط مدیر، فقط محتوای همان تیم و بدون تکرار', function () {
  const env = world();
  env.setEmail(SARA);
  assert.match(codeOf(function () { env.ctx.savePath({ teamKey: 'account', items: [] }); }), /دسترسی لازم/);

  env.setEmail(ADMIN);
  assert.match(codeOf(function () { env.ctx.savePath({ teamKey: 'bad', items: [] }); }), /تیم معتبر/);
  assert.match(codeOf(function () { env.ctx.savePath({ teamKey: 'account', items: [{ itemId: 'mlmFile00001' }] }); }), /خارج از پوشه این تیم/);
  assert.match(codeOf(function () { env.ctx.savePath({ teamKey: 'account', items: [{ itemId: 'acctFile0001' }, { itemId: 'acctFile0001' }] }); }), /دوبار/);

  const res = env.ctx.savePath({
    teamKey: 'account',
    items: [
      { itemId: 'acctFile0001', title: '', required: true },
      { itemId: 'acctFile0002', title: 'ویدیو معرفی', required: false }
    ]
  });
  assert.equal(res.count, 2);
  const path = env.ctx.getTeamPath('account');
  assert.equal(path.items.length, 2);
  assert.equal(path.items[0].title, 'راهنمای شروع.pdf');
  assert.equal(path.items[0].hasQuiz, true);
  assert.equal(path.items[1].title, 'ویدیو معرفی');

  // تیم دیگر دست‌نخورده می‌ماند
  env.ctx.savePath({ teamKey: 'mlm', items: [{ itemId: 'mlmFile00001', title: 'شروع', required: true }] });
  assert.equal(env.ctx.getTeamPath('account').items.length, 2);
  assert.equal(env.ctx.getTeamPath('mlm').items.length, 1);

  // حذف مسیر تیم با فهرست خالی
  env.ctx.savePath({ teamKey: 'mlm', items: [] });
  assert.equal(env.ctx.getTeamPath('mlm').items.length, 0);
});

test('مسیر یادگیری: وضعیت مراحل، درصد پیشرفت و کارهای بعدی', function () {
  const env = world();
  env.setEmail(ADMIN);
  env.ctx.savePath({
    teamKey: 'account',
    items: [
      { itemId: 'acctFile0001', title: '', required: true },   // آزمون دارد
      { itemId: 'acctFile0002', title: 'ویدیو', required: false } // آزمون ندارد
    ]
  });

  env.setEmail(SARA);
  let home = env.ctx.getHome();
  assert.equal(home.stats.pathTotal, 2);
  assert.equal(home.stats.pathDone, 0);
  assert.equal(home.stats.pathPercent, 0);
  assert.equal(home.nextTasks.length, 2);
  assert.equal(home.nextTasks[0].itemId, 'acctFile0001'); // اجباری اول
  assert.equal(home.nextTasks[0].status, 'todo');

  // بازدید ویدیو → انجام‌شده
  env.ctx.markViewed('acctFile0002');
  home = env.ctx.getHome();
  assert.equal(home.stats.pathDone, 1);
  assert.equal(home.stats.pathPercent, 50);
  assert.equal(home.nextTasks.length, 1);
  assert.equal(home.nextTasks[0].itemId, 'acctFile0001');

  // مشاهده ویدیو + قبولی آزمون → ۱۰۰٪
  env.ctx.markViewed('acctFile0001');
  home = env.ctx.getHome();
  assert.equal(home.path[0].status, 'progress'); // آزمون دیده شده ولی هنوز قبول نشده
  env.ctx.submitQuiz('acctFile0001', [0, 1, 0, 1]);
  home = env.ctx.getHome();
  assert.equal(home.stats.pathDone, 2);
  assert.equal(home.stats.pathPercent, 100);
  assert.equal(home.nextTasks.length, 0);
  assert.equal(home.stats.passed, 1);
  assert.equal(home.recent.length, 1);
  assert.equal(home.recent[0].itemId, 'acctFile0001');
});

test('بدون مسیر تعریف‌شده، آزمون‌های در دسترس به‌عنوان مسیر پیش‌فرض نمایش داده می‌شوند', function () {
  const env = world();
  env.setEmail(SARA);
  const home = env.ctx.getHome();
  assert.equal(home.stats.pathTotal, 2); // acctFile0001 و mlmFile00001
  assert.equal(home.quizzes.length, 2);
  assert.equal(home.nextTasks.length, 2);
  env.ctx.submitQuiz('acctFile0001', [0, 1, 0, 1]);
  const after = env.ctx.getHome();
  assert.equal(after.stats.pathDone, 1);
  assert.equal(after.stats.pathPercent, 50);
});

test('getMyProgress: جمع‌بندی چند تلاش و بهترین نمره', function () {
  const env = world();
  env.setEmail(SARA);
  env.ctx.submitQuiz('acctFile0001', [5, 5, 5, 5]); // ۰
  clearMyGaps(env);
  env.ctx.submitQuiz('acctFile0001', [0, 1, 0, 1]); // ۱۰۰
  env.ctx.submitQuiz('acctFile0001', [0, 1, 0, 0]); // ۷۵
  const p = env.ctx.getMyProgress();
  assert.equal(p.attempted, 1);
  assert.equal(p.passed, 1);
  assert.equal(p.attempts, 3);
  assert.equal(p.items.length, 1);
  assert.equal(p.items[0].attempts, 3);
  assert.equal(p.items[0].bestScore, 100);
  assert.equal(p.items[0].lastScore, 75);
  assert.equal(p.items[0].passed, true);
  assert.equal(p.pathTotal >= 1, true);
});

/* ---------------- گزارش‌ها و مدیریت ---------------- */

test('گزارش‌ها: جمع‌بندی، فیلتر تیم و محدودیت مدیر تیم', function () {
  const env = world();
  env.setEmail(SARA);
  env.ctx.submitQuiz('acctFile0001', [0, 1, 0, 1]); // ۱۰۰ قبول
  env.setEmail(REZA);
  env.ctx.submitQuiz('mlmFile00001', [5, 5, 5, 5]); // ۰ رد

  env.setEmail(ADMIN);
  const all = env.ctx.getReports('all');
  assert.equal(all.totalAttempts, 2);
  assert.equal(all.summary.length, 2);
  assert.equal(all.byQuiz.length, 2);
  const account = env.ctx.getReports('account');
  assert.equal(account.totalAttempts, 1);
  assert.equal(account.attempts[0].email, 'sara');
  assert.equal(account.attempts[0].team, 'account');
  assert.equal(account.byQuiz[0].passRate, 100);
  assert.equal(account.summary[0].passedCount, 1);
  const mlm = env.ctx.getReports('mlm');
  assert.equal(mlm.byQuiz[0].passRate, 0);

  env.setEmail(MANAGER);
  const mgr = env.ctx.getReports('all');
  assert.equal(mgr.totalAttempts, 1);
  assert.deepEqual(Array.from(mgr.teams, function (t) { return t.key; }), ['account']);
  assert.match(codeOf(function () { env.ctx.getReports('mlm'); }), /دسترسی ندارید/);

  env.setEmail(SARA);
  assert.match(codeOf(function () { env.ctx.getReports('all'); }), /دسترسی لازم/);
});

test('خانه مدیر و مدیر تیم: داشبورد تیمی بدون مسیر و آزمون شخصی', function () {
  const env = world();
  env.setEmail(SARA);
  env.ctx.submitQuiz('acctFile0001', [0, 1, 0, 1]); // قبول در account
  env.setEmail(REZA);
  env.ctx.submitQuiz('mlmFile00001', [0, 0, 0, 0]); // رد در mlm

  env.setEmail(SARA);
  const learner = env.ctx.getHome();
  assert.equal(learner.dashboard, undefined);
  assert.ok(learner.path.length >= 1);

  env.setEmail(ADMIN);
  const admin = env.ctx.getHome();
  assert.equal(admin.dashboard.scope, 'admin');
  assert.equal(admin.path, undefined);
  assert.equal(admin.nextTasks, undefined);
  assert.equal(admin.dashboard.teams.length, 4);
  assert.equal(admin.dashboard.totals.experts, 3);
  assert.equal(admin.dashboard.totals.active, 2);
  assert.equal(admin.dashboard.totals.activePercent, 67);
  assert.equal(admin.dashboard.totals.attempts, 2);
  const account = admin.dashboard.teams.find(function (t) { return t.key === 'account'; });
  assert.equal(account.experts, 2);
  assert.equal(account.activePercent, 50);
  assert.equal(account.progress, 50);
  assert.equal(account.passed, 1);
  assert.equal(admin.dashboard.lagging.length >= 1, true);
  assert.equal(admin.dashboard.lagging[0].progress <= admin.dashboard.lagging[admin.dashboard.lagging.length - 1].progress, true);
  assert.equal(admin.dashboard.recent.length, 2);
  assert.equal(admin.dashboard.recent.some(function (r) { return r.team === 'mlm'; }), true);

  env.setEmail(MANAGER);
  const mgr = env.ctx.getHome();
  assert.equal(mgr.dashboard.scope, 'team_manager');
  assert.equal(mgr.path, undefined);
  assert.deepEqual(Array.from(mgr.dashboard.teams.map(function (t) { return t.key; })), ['account']);
  assert.equal(mgr.dashboard.totals.teams, 1);
  assert.equal(mgr.dashboard.totals.attempts, 1);
  assert.equal(mgr.dashboard.teams[0].progress, 50);
});

test('getAdminData و getTeamContent: فقط نقش‌های مجاز', function () {
  const env = world();
  env.setEmail(SARA);
  assert.match(codeOf(function () { env.ctx.getAdminData(); }), /دسترسی لازم/);
  assert.match(codeOf(function () { env.ctx.getTeamContent('account'); }), /دسترسی لازم/);

  env.setEmail(MANAGER);
  assert.deepEqual(Array.from(env.ctx.getTeamContent('account').items.map(function (i) { return i.id; })).sort(), ['acctFile0001', 'acctFile0002']);
  assert.match(codeOf(function () { env.ctx.getTeamContent('mlm'); }), /دسترسی ندارید/);

  env.setEmail(ADMIN);
  const data = env.ctx.getAdminData();
  assert.equal(data.users.length, 5);
  assert.equal(data.quizzes.length, 3);
  assert.equal(data.teams.length, 4);
  assert.equal(Array.isArray(data.paths), true);
  assert.equal(data.me, env.ctx.getUserByUsername_('hadi').userId);
});

test('getQuizAdmin پاسخ درست را برای ویرایش برمی‌گرداند و فقط برای مدیر است', function () {
  const env = world();
  env.setEmail(SARA);
  assert.match(codeOf(function () { env.ctx.getQuizAdmin('acctFile0001'); }), /دسترسی لازم/);
  env.setEmail(ADMIN);
  const q = env.ctx.getQuizAdmin('acctFile0001');
  assert.equal(q.questions[0].answer, 0);
  assert.equal(q.passScore, 70);
  assert.equal(q.active, true);
});

test('آرشیو تلاش‌ها: ردیف‌های قدیمی منتقل و بقیه حفظ می‌شوند', function () {
  const env = world();
  env.setEmail(SARA);
  env.ctx.submitQuiz('acctFile0001', [0, 1, 0, 1]);
  env.sheet('Attempts').appendRow([new Date('2024-01-15T10:00:00Z'), SARA, 'acctFile0001', 'قدیمی', 40, false, '[]']);

  assert.match(codeOf(function () { env.ctx.archiveAttempts(12); }), /دسترسی لازم/);
  env.setEmail(ADMIN);
  const res = env.ctx.archiveAttempts(12);
  assert.equal(res.archived, 1);
  assert.equal(res.remaining, 1);
  assert.equal(env.sheet('Attempts').getLastRow(), 2); // سرستون + تلاش جدید
  assert.equal(env.sheet('AttemptsArchive').getLastRow(), 2);
  assert.equal(env.sheet('AttemptsArchive').getDataRange().getValues()[1][3], 'قدیمی');

  const again = env.ctx.archiveAttempts(12);
  assert.equal(again.archived, 0);
});

/* ---------------- محتوا و یادآور ---------------- */

test('uploadContent: فقط مدیر، محدودیت نوع و حجم، و ساخت فایل در پوشه تیم', function () {
  const env = world();
  const pdfB64 = Buffer.from('%PDF-1.4 test').toString('base64');

  env.setEmail(SARA);
  assert.match(codeOf(function () { env.ctx.uploadContent({ teamKey: 'account', name: 'a.pdf', mimeType: 'application/pdf', dataBase64: pdfB64 }); }), /دسترسی لازم/);

  env.setEmail(ADMIN);
  assert.match(codeOf(function () { env.ctx.uploadContent({ teamKey: 'bad', name: 'a.pdf', mimeType: 'application/pdf', dataBase64: pdfB64 }); }), /تیم معتبر/);
  assert.match(codeOf(function () { env.ctx.uploadContent({ teamKey: 'account', name: 'a.exe', mimeType: 'application/octet-stream', dataBase64: pdfB64 }); }), /نوع فایل مجاز نیست/);
  assert.match(codeOf(function () { env.ctx.uploadContent({ teamKey: 'account', name: 'a.pdf', mimeType: 'image/svg+xml', dataBase64: pdfB64 }); }), /نوع محتوای فایل مجاز نیست/);
  assert.match(codeOf(function () { env.ctx.uploadContent({ teamKey: 'account', name: 'a.pdf', mimeType: 'application/pdf', dataBase64: 'not base64!!' }); }), /محتوای فایل معتبر نیست/);
  const tooBig = 'A'.repeat(Math.ceil(5 * 1024 * 1024 / 3) * 4 + 8);
  assert.match(codeOf(function () { env.ctx.uploadContent({ teamKey: 'account', name: 'a.pdf', mimeType: 'application/pdf', dataBase64: tooBig }); }), /حداکثر ۵ مگابایت/);

  const up = env.ctx.uploadContent({ teamKey: 'bnpl', name: 'راهنمای جدید.pdf', mimeType: 'application/pdf', dataBase64: pdfB64 });
  assert.equal(up.ok, true);
  assert.equal(env.state.drive.uploads.length, 1);
  assert.equal(env.state.drive.uploads[0].parent, 'bnplFolder01');
  assert.equal(env.state.drive.uploads[0].name, 'راهنمای جدید.pdf');
  assert.equal(env.state.drive.uploads[0].size, 13);
});

test('sendReminderEmails با مدل یوزر و پسورد (بدون ستون ایمیل) پیام روشن می‌دهد', function () {
  const env = world();
  env.setEmail(ADMIN);
  assert.match(codeOf(function () { env.ctx.sendReminderEmails('account'); }), /غیرفعال/);
  assert.equal(env.state.emails.length, 0);
  env.setEmail(SARA);
  assert.match(codeOf(function () { env.ctx.sendReminderEmails('account'); }), /دسترسی لازم/);
});

test('همه توابع عمومی برای کاربر ناشناس خطای دسترسی می‌دهند', function () {
  const env = world();
  env.setEmail('ghost@bimebazar.com');
  const calls = [
    function () { env.ctx.getBootstrap(); },
    function () { env.ctx.getHome(); },
    function () { env.ctx.getMyProgress(); },
    function () { env.ctx.getLibraryPage('', '', '', 'all', 'account'); },
    function () { env.ctx.getQuiz('acctFile0001'); },
    function () { env.ctx.submitQuiz('acctFile0001', [0]); },
    function () { env.ctx.markViewed('acctFile0001'); },
    function () { env.ctx.getAdminData(); },
    function () { env.ctx.getTeamContent('account'); },
    function () { env.ctx.getTeamPath('account'); },
    function () { env.ctx.getQuizAdmin('acctFile0001'); },
    function () { env.ctx.saveQuiz({}); },
    function () { env.ctx.deleteQuiz('acctFile0001'); },
    function () { env.ctx.saveUser({}); },
    function () { env.ctx.deleteUser('x@y.com'); },
    function () { env.ctx.listUsers({}); },
    function () { env.ctx.generatePassword(); },
    function () { env.ctx.previewUserImport({ csvText: fixture('valid.csv') }); },
    function () { env.ctx.importUsers({ csvText: fixture('valid.csv') }); },
    function () { env.ctx.savePath({}); },
    function () { env.ctx.uploadContent({}); },
    function () { env.ctx.archiveAttempts(12); },
    function () { env.ctx.sendReminderEmails('account'); },
    function () { env.ctx.getReports('all'); }
  ];
  calls.forEach(function (fn, i) {
    const msg = codeOf(fn);
    assert.ok(msg && /AUTH_EXPIRED|دسترسی/.test(msg), 'فراخوانی ' + i + ' باید خطای دسترسی بدهد اما داد: ' + msg);
  });
});

test('مدیریت آزمون خراب: خواندن جدول آزمون‌ها خطا را گزارش می‌کند نه اینکه کل برنامه را بخواباند', function () {
  const env = world();
  env.addQuiz('acctFile0002', 'آزمون خراب', '{not-json', 70, true);
  env.setEmail(ADMIN);
  const data = env.ctx.getAdminData();
  const broken = data.quizzes.find(function (q) { return q.itemId === 'acctFile0002'; });
  assert.equal(broken.error, 'ساختار سوالات آزمون معتبر نیست.');
  env.setEmail(SARA);
  assert.match(codeOf(function () { env.ctx.getQuiz('acctFile0002'); }), /ساختار سوالات آزمون معتبر نیست/);
  // آیتم خراب جلوی دیدن کتابخانه را نمی‌گیرد
  const page = env.ctx.getLibraryPage('', '', '', 'all', 'account');
  assert.equal(page.items.length >= 1, true);
});

/* ---------------- پنل کاربران: فهرست، فیلتر و اجرای گروهی ---------------- */

test('listUsers: صفحه‌بندی ۵۰تایی، جست‌وجوی نام/یوزرنیم، فیلتر تیم/نقش/وضعیت و شمارش نقش‌ها', function () {
  const env = world();
  env.setEmail(ADMIN);
  const all = env.ctx.listUsers({});
  assert.equal(all.pageSize, 50);
  assert.equal(all.total, 5);
  assert.equal(all.users.length, 5);
  assert.equal(all.summary.total, 5);
  assert.equal(all.summary.admin, 1);
  assert.equal(all.summary.team_manager, 1);
  assert.equal(all.summary.learner, 3);
  assert.equal(all.summary.disabled, 1);
  assert.equal('passwordHash' in all.users[0], false);
  assert.ok('lastLoginAt' in all.users[0] && 'lastSeenAt' in all.users[0]);

  assert.equal(env.ctx.listUsers({ search: 'سارا' }).total, 1);
  assert.equal(env.ctx.listUsers({ search: 'REZA' }).total, 1);
  assert.equal(env.ctx.listUsers({ role: 'team_manager' }).total, 1);
  assert.equal(env.ctx.listUsers({ status: 'disabled' }).total, 1);
  assert.equal(env.ctx.listUsers({ team: 'account' }).total, 4); // مدیر همه تیم‌ها + سارا + مدیر تیم + غیرفعال
  assert.equal(env.ctx.listUsers({ team: 'mlm', role: 'learner' }).total, 2);
  assert.equal(env.ctx.listUsers({ search: 'هیچ‌کس' }).total, 0);
});

test('پیش‌نمایش ورود گروهی: ردیف‌های معتبر، تکراری، یوزرنیم بد، تیم ناشناخته، نقش نامعتبر و ستون ناقص', function () {
  const env = world();
  env.setEmail(ADMIN);
  const ok = env.ctx.previewUserImport({ csvText: fixture('valid.csv') });
  assert.equal(ok.totalRows, 3);
  assert.equal(ok.validCount, 3);
  assert.equal(ok.errorCount, 0);
  const z = ok.rows[0];
  assert.equal(z.username, 'zahra.k');
  assert.equal(z.role, 'learner');
  assert.equal(z.passwordAuto, false);
  assert.deepEqual(Array.from(z.teams), ['account', 'mlm']);
  assert.equal(ok.rows[1].passwordAuto, true);
  assert.equal(ok.rows[2].role, 'learner'); // نقش خالی
  assert.equal(env.sheet('Users').getLastRow(), 6); // پیش‌نمایش چیزی نمی‌سازد

  const bad = env.ctx.previewUserImport({ csvText: fixture('invalid-rows.csv') });
  assert.equal(bad.validCount, 1);
  assert.equal(bad.errorCount, 4);
  const reasons = bad.rows.map(function (r) { return r.errors.join(' '); }).join(' | ');
  assert.match(reasons, /یوزرنیم بد/);
  assert.match(reasons, /تیم ناشناخته: تیم‌ناموجود/);
  assert.match(reasons, /نقش نامعتبر/);
  assert.match(reasons, /پسورد باید/);

  const dup = env.ctx.previewUserImport({ csvText: fixture('duplicate.csv') });
  assert.equal(dup.validCount, 1);
  assert.equal(dup.errorCount, 2);
  assert.match(dup.rows[1].errors.join(' '), /تکراری در فایل/);
  assert.match(dup.rows[2].errors.join(' '), /قبلاً در سامانه/);

  assert.throws(function () { env.ctx.previewUserImport({ csvText: fixture('missing-columns.csv') }); }, /ستون.*تیم‌ها/);
  assert.throws(function () { env.ctx.previewUserImport({ csvText: '' }); }, /متن CSV یا لینک/);
  assert.throws(function () { env.ctx.previewUserImport({ csvText: 'نام کامل,یوزرنیم,پسورد,نقش,تیم‌ها\n' }); }, /هیچ ردیف/);

  // سرستون انگلیسی
  const en = env.ctx.previewUserImport({ csvText: 'fullName,username,password,role,teams\nکاربر تست,test.user,,Team Manager,MLM\n' });
  assert.equal(en.validCount, 1);
  assert.equal(en.rows[0].role, 'team_manager');
  assert.deepEqual(Array.from(en.rows[0].teams), ['mlm']);
});

test('ورود گروهی از فایل CSV درایو با لینک یا شناسه', function () {
  const env = world();
  env.setEmail(ADMIN);
  env.drive.addTextFile('users-import.csv', fixture('valid.csv'), 'text/csv', null, 'csvFile0001');
  const res = env.ctx.previewUserImport({ driveUrl: 'https://drive.google.com/file/d/csvFile0001/view?usp=sharing' });
  assert.equal(res.validCount, 3);
  assert.equal(env.ctx.previewUserImport({ driveFileId: 'csvFile0001' }).validCount, 3);
  assert.throws(function () { env.ctx.previewUserImport({ driveUrl: 'https://drive.google.com/file/d/noSuchFile99/view' }); }, /پیدا نشد|دسترسی/);
  assert.throws(function () { env.ctx.previewUserImport({ driveUrl: 'not a link' }); }, /لینک یا شناسه/);
});

test('importUsers: ساخت کاربران معتبر، پسورد ساخته‌شده قابل ورود، رد تکراری و خطادار، یوزرنیم کوچک', function () {
  const env = world();
  env.setEmail(ADMIN);
  const res = env.ctx.importUsers({ csvText: fixture('valid.csv') });
  assert.equal(res.createdCount, 3);
  assert.equal(res.skippedCount, 0);
  assert.equal(res.aborted, false);
  assert.equal(env.sheet('Users').getLastRow(), 9); // ۵ کاربر + ۳ کاربر جدید + سرستون

  const ali = res.created.find(function (c) { return c.username === 'ali.m'; });
  assert.equal(ali.role, 'team_manager');
  assert.match(ali.password, /^[a-z]{6}-[0-9]{4}$/);
  const maryam = res.created.find(function (c) { return c.username === 'maryam.new'; });
  assert.equal(maryam.role, 'learner');
  assert.deepEqual(Array.from(maryam.teams), ['bnpl']);
  assert.match(maryam.password, /^[a-z]{6}-[0-9]{4}$/);

  // پسورد ساخته‌شده ذخیره شده و کاربر می‌تواند وارد شود
  const login = env.raw.doLogin('ali.m', ali.password);
  assert.equal(login.user.username, 'ali.m');
  assert.equal(login.mustChangePassword, true);
  assert.equal(env.raw.doLogin('maryam.new', maryam.password).user.role, 'learner');
  assert.equal(env.raw.doLogin('zahra.k', 'Kiwi-4821').user.username, 'zahra.k');

  // دوباره همان فایل: همه یوزرنیم‌ها تکراری‌اند و چیزی ساخته نمی‌شود
  env.setEmail(ADMIN);
  const again = env.ctx.importUsers({ csvText: fixture('valid.csv') });
  assert.equal(again.createdCount, 0);
  assert.equal(again.skippedCount, 3);
  assert.match(again.skipped[0].errors.join(' '), /قبلاً در سامانه/);

  // ردیف‌های خطادار ساخته نمی‌شوند و دلیل کنار ردیف می‌ماند
  const bad = env.ctx.importUsers({ csvText: fixture('invalid-rows.csv') });
  assert.equal(bad.createdCount, 1);
  assert.equal(bad.skippedCount, 4);
  assert.match(bad.skipped.map(function (s) { return s.errors.join(' '); }).join(' | '), /تیم ناشناخته/);
});

test('importUsers: خطای وسط ذخیره‌سازی متوقف می‌شود و ردیف‌های ساخته‌شده گزارش می‌شوند', function () {
  const env = world();
  env.setEmail(ADMIN);
  const lines = ['نام کامل,یوزرنیم,پسورد,نقش,تیم‌ها'];
  for (let i = 1; i <= 30; i++) lines.push('کاربر ' + i + ',user.imp.' + i + ',,کارشناس,account');
  env.sheet('Users').writeFail = { remaining: 1 }; // دسته اول (۲۵ نفر) نوشته می‌شود، دسته دوم خطا می‌دهد (ثبت lastSeenAt از مسیر عادی هر تماس حذف شده است)
  const res = env.ctx.importUsers({ csvText: lines.join('\n') });
  delete env.sheet('Users').writeFail;
  assert.equal(res.aborted, true);
  assert.equal(res.createdCount, 25);
  assert.equal(res.skippedCount, 5);
  assert.ok(res.abortError);
  assert.equal(res.skipped.every(function (s) { return /خطای ذخیره‌سازی/.test(s.errors.join(' ')); }), true);
  assert.equal(env.raw.doLogin('user.imp.1', res.created[0].password).user.username, 'user.imp.1');
  assert.throws(function () { env.raw.doLogin('user.imp.26', 'whatever1'); }, /یوزر یا پسورد اشتباه/);
  // ۵ ردیف باقی‌مانده هنوز ساخته نشده‌اند و در پیش‌نمایش بعدی معتبرند
  env.setEmail(ADMIN);
  const next = env.ctx.previewUserImport({ csvText: lines.join('\n') });
  assert.equal(next.validCount, 5);
  assert.equal(next.errorCount, 25);
});

test('دسترسی غیرمدیر به توابع پنل کاربران و ورود گروهی رد می‌شود', function () {
  const env = world();
  env.setEmail(MANAGER);
  assert.match(codeOf(function () { env.ctx.listUsers({}); }), /دسترسی لازم/);
  assert.match(codeOf(function () { env.ctx.generatePassword(); }), /دسترسی لازم/);
  assert.match(codeOf(function () { env.ctx.previewUserImport({ csvText: fixture('valid.csv') }); }), /دسترسی لازم/);
  assert.match(codeOf(function () { env.ctx.importUsers({ csvText: fixture('valid.csv') }); }), /دسترسی لازم/);
  env.setEmail(SARA);
  assert.match(codeOf(function () { env.ctx.listUsers({}); }), /دسترسی لازم/);

  env.setEmail(ADMIN);
  const gen = env.ctx.generatePassword();
  assert.match(gen.password, /^[a-z]{6}-[0-9]{4}$/);
});

test('بودجه عملکرد: فهرست و فیلتر با ۵۰۰ کاربر مصنوعی سریع است و فقط ۵۰ ردیف برمی‌گرداند', function () {
  const env = world();
  env.setEmail(ADMIN);
  const sheet = env.sheet('Users');
  const rows = [];
  const roles = ['learner', 'learner', 'learner', 'team_manager', 'admin'];
  const keys = ['account', 'mlm', 'bnpl', 'telesales'];
  for (let i = 1; i <= 500; i++) {
    rows.push([
      'u-perf-' + i, 'کاربر آزمایشی ' + i, 'user.perf.' + String(i).padStart(3, '0'),
      '0'.repeat(64), '0'.repeat(32), 'v1:dummy', roles[i % roles.length],
      keys[i % keys.length], i % 20 === 0 ? 'disabled' : 'active', false,
      '2026-01-01T00:00:00.000Z', '', ''
    ]);
  }
  sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, 13).setValues(rows);
  env.clearCache();
  env.setEmail(ADMIN);

  const t0 = performance.now();
  const cold = env.ctx.listUsers({ page: 1 });
  const t1 = performance.now();
  const cached = env.ctx.listUsers({ page: 2, role: 'learner', team: 'account' });
  const t2 = performance.now();
  const t3 = performance.now();
  const adminData = env.ctx.getAdminData();
  const t4 = performance.now();

  assert.equal(cold.total, 505);
  assert.equal(cold.users.length, 50);
  assert.equal(cold.totalPages, 11);
  assert.equal(cold.summary.total, 505);
  assert.equal(cold.summary.admin + cold.summary.team_manager + cold.summary.learner, 505);
  assert.ok(cached.users.length > 0 && cached.users.length <= 50);
  assert.ok(cached.total > 50 && cached.total < 505);
  assert.equal(cached.page, 2);
  assert.ok(cached.users.every(function (u) { return u.role === 'learner' && u.teams.indexOf('account') !== -1; }));
  assert.equal(adminData.users.length, 50);
  const coldMs = Math.round((t1 - t0) * 10) / 10;
  const cachedMs = Math.round((t2 - t1) * 10) / 10;
  const adminMs = Math.round((t4 - t3) * 10) / 10;
  console.log('# perf listUsers cold=' + coldMs + 'ms cached+filter=' + cachedMs + 'ms getAdminData=' + adminMs + 'ms');
  assert.ok(coldMs < 1000, 'listUsers cold took ' + coldMs + 'ms');
  assert.ok(cachedMs < 300, 'listUsers cached took ' + cachedMs + 'ms');
});

/* ---------------- مرحله ۳: گزارش‌ها، پروفایل، حضور و خروجی اکسل ---------------- */

test('گزارش‌ها: درصد پیشرفت، درس پاس‌شده، وضعیت درس‌ها و ضعیف‌ترین درس', function () {
  const env = world();
  const saraId = env.ctx.getUserByUsername_('sara').userId;
  const rezaId = env.ctx.getUserByUsername_('reza').userId;
  env.setEmail(ADMIN);
  env.ctx.savePath({ teamKey: 'account', items: [{ itemId: 'acctFile0001', required: true }, { itemId: 'acctFile0002', required: false }] });

  env.setEmail(SARA);
  env.ctx.markViewed('acctFile0002');
  const pass = env.ctx.submitQuiz('acctFile0001', [0, 1, 0, 1]); // ۱۰۰ قبول
  assert.equal(pass.passed, true);
  env.ctx.submitQuiz('mlmFile00001', [5, 5, 5, 5]); // ۰ رد
  clearMyGaps(env);
  env.ctx.submitQuiz('mlmFile00001', [0, 1, 0, 1]); // ۱۰۰ قبول
  env.setEmail(REZA);
  env.ctx.submitQuiz('mlmFile00001', [5, 5, 5, 5]); // ۰ رد
  clearMyGaps(env);
  env.ctx.submitQuiz('mlmFile00001', [5, 5, 5, 5]); // ۰ رد

  env.setEmail(ADMIN);
  const rep = env.ctx.getReports('all', 'all');
  assert.equal(rep.range, 'all');
  assert.equal(rep.totalAttempts, 5);
  assert.equal(rep.overview.experts, 3); // sara، reza، inactive
  assert.equal(rep.overview.attempts, 5);
  const account = rep.teams.find(function (t) { return t.key === 'account'; });
  const mlm = rep.teams.find(function (t) { return t.key === 'mlm'; });
  assert.equal(account.expertsCount, 2);
  assert.equal(account.progress, 50); // sara ۱۰۰٪ (درس پاس + درس دیده‌شده)، inactive ۰٪
  assert.equal(account.passedQuizzes, 1);
  assert.equal(mlm.passRate, 25); // ۱ قبولی از ۴ تلاش
  assert.equal(mlm.failedAttempts, 3);
  assert.equal(mlm.progress, 50); // sara ۱۰۰٪، reza ۰٪
  assert.equal(rep.weakestTeams.length, 2);
  assert.ok(rep.weakestTeams.every(function (t) { return t.progress === 50; }));
  assert.equal(rep.weakestLessons[0].itemId, 'mlmFile00001');
  assert.equal(rep.weakestLessons[0].failed, 3);
  assert.equal(rep.weakestLessons[0].passedLearners, 1);

  const adminProfile = env.ctx.getExpertProfile(saraId);
  const s = adminProfile.summary;
  assert.equal(s.fullName, 'سارا');
  assert.equal(s.progress, 100);
  assert.equal(s.passedLessons, 2);
  assert.equal(s.doneLessons, 3);
  assert.equal(s.totalLessons, 3);
  assert.equal(s.attempts, 3);
  const welcome = adminProfile.lessons.find(function (l) { return l.itemId === 'acctFile0001'; });
  assert.equal(welcome.status, 'passed');
  assert.equal(welcome.bestScore, 100);
  assert.equal(welcome.attemptsCount, 1);
  const video = adminProfile.lessons.find(function (l) { return l.itemId === 'acctFile0002'; });
  assert.equal(video.status, 'viewed');
  assert.ok(video.lastViewedAt);
  const mlmLesson = adminProfile.lessons.find(function (l) { return l.itemId === 'mlmFile00001'; });
  assert.equal(mlmLesson.status, 'passed');
  assert.equal(mlmLesson.attemptsCount, 2);
  assert.equal(mlmLesson.bestScore, 100);
  assert.equal(mlmLesson.attempts.map(function (a) { return a.score; }).sort(function (a, b) { return a - b; }).join(','), '0,100');

  // پیشرفت من هم همان پروفایل را دارد
  env.setEmail(SARA);
  const mine = env.ctx.getMyProgress();
  assert.equal(mine.profile.summary.progress, 100);
  assert.equal(mine.profile.lessons.length, 3);

  // مدیر تیم فقط کارشناس تیم خودش را می‌بیند؛ سرور تیم دیگر را رد می‌کند
  env.setEmail(MANAGER);
  assert.equal(env.ctx.getExpertProfile(saraId).summary.username, 'sara');
  assert.match(codeOf(function () { env.ctx.getExpertProfile(rezaId); }), /دسترسی ندارید/);
  assert.match(codeOf(function () { env.ctx.getReports('mlm'); }), /دسترسی ندارید/);
  env.setEmail(SARA);
  assert.match(codeOf(function () { env.ctx.getExpertProfile(saraId); }), /دسترسی لازم/);
});

test('گزارش‌ها: نام کاربر از شیت Users می‌آید، کاربر حذف‌شده جای خالی نمی‌ماند و فیلتر بازه کار می‌کند', function () {
  const env = world();
  const attempts = env.sheet('Attempts');
  const oldAt = new Date(Date.now() - 45 * 86400000);
  const recentAt = new Date(Date.now() - 2 * 86400000);
  attempts.appendRow([oldAt, 'sara', 'acctFile0001', 'آزمون راهنمای شروع', 100, true, '[]']);
  attempts.appendRow([recentAt, 'sara@bimebazar.com', 'acctFile0001', 'آزمون راهنمای شروع', 50, false, '[]']);
  attempts.appendRow([recentAt, 'ghost.user', 'acctFile0001', 'آزمون راهنمای شروع', 100, true, '[]']);
  env.clearCache();
  env.setEmail(ADMIN);

  const all = env.ctx.getReports('account', 'all');
  assert.equal(all.totalAttempts, 3);
  const saraSummary = all.summary.find(function (s) { return s.email === 'sara'; });
  assert.equal(saraSummary.name, 'سارا');
  assert.equal(saraSummary.attempts, 2);
  const ghostSummary = all.summary.find(function (s) { return s.email === 'ghost.user'; });
  assert.equal(ghostSummary.name, 'کاربر حذف‌شده');
  const ghostAttempt = all.attempts.find(function (a) { return a.email === 'ghost.user'; });
  assert.equal(ghostAttempt.name, 'کاربر حذف‌شده');
  // نام کاربر در خلاصه هرگز خالی نیست
  assert.ok(all.summary.every(function (s) { return !!s.name.trim(); }));

  const week = env.ctx.getReports('account', '7');
  assert.equal(week.range, '7');
  assert.equal(week.totalAttempts, 2); // تلاش ۴۵ روز پیش حذف می‌شود
  const month = env.ctx.getReports('account', '30');
  assert.equal(month.totalAttempts, 2);
  assert.ok(month.from && month.to);
});

test('حضور آنلاین: ضربان در کش ذخیره می‌شود و بعد از ۹۰ ثانیه بدون ضربان آفلاین می‌شود', function () {
  const env = world();
  const saraId = env.ctx.getUserByUsername_('sara').userId;
  env.setEmail(SARA);
  const hb = env.ctx.heartbeat();
  assert.equal(hb.ok, true);
  const saraToken = env.token;
  env.setEmail(ADMIN);
  let rep = env.ctx.getReports('all', 'all');
  let expert = rep.experts.find(function (e) { return e.username === 'sara'; });
  assert.equal(expert.online, true);
  assert.equal(rep.overview.online >= 1, true);

  // شیت ۱۰۰ ثانیه پیش را نشان می‌دهد و کش حضور هم ۹۵ ثانیه پیش است: آفلاین
  const sheet = env.sheet('Users');
  const rows = sheet.getDataRange().getValues();
  let rowIdx = -1;
  for (let i = 1; i < rows.length; i++) if (String(rows[i][2]) === 'sara') { rowIdx = i + 1; break; }
  assert.ok(rowIdx > 1);
  sheet.getRange(rowIdx, 13).setValue(new Date(Date.now() - 100000).toISOString());
  env.state.cache.set('presence_v1_' + saraId, JSON.stringify({ at: Date.now() - 95000 }));
  env.clearCache();
  env.setEmail(ADMIN);
  rep = env.ctx.getReports('all', 'all');
  expert = rep.experts.find(function (e) { return e.username === 'sara'; });
  assert.equal(expert.online, false);

  // ضربان دوباره از همان نشست، کاربر را آنلاین می‌کند
  env.raw.heartbeat(saraToken);
  env.setEmail(ADMIN);
  rep = env.ctx.getReports('all', 'all');
  expert = rep.experts.find(function (e) { return e.username === 'sara'; });
  assert.equal(expert.online, true);
  assert.ok(expert.lastSeenAt);
});

test('خروجی اکسل: گوگل‌شیت پنج‌برگی برای کل سیستم، خروجی کارشناس و محدودیت نقش‌ها', function () {
  const env = world();
  const saraId = env.ctx.getUserByUsername_('sara').userId;
  const rezaId = env.ctx.getUserByUsername_('reza').userId;
  env.setEmail(SARA);
  env.ctx.submitQuiz('acctFile0001', [0, 1, 0, 1]);
  env.ctx.markViewed('acctFile0002');
  env.setEmail(REZA);
  env.ctx.submitQuiz('mlmFile00001', [5, 5, 5, 5]);

  env.setEmail(ADMIN);
  const wb = env.ctx.exportReports({ teamKey: 'all', range: 'all' });
  assert.equal(wb.ok, true);
  assert.equal(wb.name, 'گزارش آکادمی');
  assert.match(wb.url, /^https:\/\/docs\.google\.com\/spreadsheets\/d\//);
  assert.equal(Array.from(wb.sheets, function (s) { return s.name; }).join('|'), 'خلاصه|تیم‌ها|کارشناسان|وضعیت درس‌ها|آخرین فعالیت‌ها');
  wb.sheets.forEach(function (sh) {
    assert.match(sh.csvUrl, /\/export\?format=csv&gid=\d+$/);
    assert.ok(sh.csv.length > 20);
  });
  const ss = env.state.sheets.get(wb.id);
  assert.ok(ss);
  assert.ok(ss.getSheetByName('خلاصه'));
  assert.ok(ss.getSheetByName('کارشناسان').getLastRow() >= 4); // سرستون + کارشناسان
  assert.match(wb.sheets[2].csv, /سارا/);
  assert.match(wb.sheets[3].csv, /معرفی محصول\.pdf/);
  assert.match(wb.sheets[4].csv, /قبول|رد/);

  const pw = env.ctx.exportReports({ userId: saraId });
  assert.equal(pw.scope, 'expert');
  assert.equal(pw.name, 'گزارش کارشناس sara');
  assert.equal(Array.from(pw.sheets, function (s) { return s.name; }).join('|'), 'خلاصه|وضعیت درس‌ها|تلاش‌ها');
  assert.match(pw.sheets[1].csv, /پاس شده/);
  assert.match(pw.sheets[2].csv, /قبول/);

  env.setEmail(MANAGER);
  assert.match(codeOf(function () { env.ctx.exportReports({ teamKey: 'mlm' }); }), /دسترسی ندارید/);
  assert.match(codeOf(function () { env.ctx.exportReports({ userId: rezaId }); }), /دسترسی ندارید/);
  const mw = env.ctx.exportReports({ teamKey: 'all', range: '7' });
  assert.equal(mw.scope, 'system');
  assert.equal(mw.sheets.length, 5);
  const teamLines = mw.sheets[1].csv.replace(/^\uFEFF/, '').split('\r\n');
  assert.equal(teamLines.length, 2); // سرستون + فقط تیم Account

  env.setEmail(SARA);
  assert.match(codeOf(function () { env.ctx.exportReports({ teamKey: 'all' }); }), /دسترسی لازم/);
  assert.match(codeOf(function () { env.ctx.exportReports({ userId: saraId }); }), /دسترسی لازم/);
});

test('بودجه عملکرد گزارش‌ها: ۵۰۰ کاربر و ۲۵۰۰ تلاش در یک تماس سریع است', function () {
  const env = world();
  env.setEmail(ADMIN);
  const usersSheet = env.sheet('Users');
  const urows = [];
  const keys = ['account', 'mlm', 'bnpl', 'telesales'];
  for (let i = 1; i <= 500; i++) {
    urows.push([
      'u-rep-' + i, 'کارشناس گزارش ' + i, 'user.rep.' + String(i).padStart(3, '0'),
      '0'.repeat(64), '0'.repeat(32), 'v1:dummy', 'learner',
      keys[i % keys.length], i % 20 === 0 ? 'disabled' : 'active', false,
      '2026-01-01T00:00:00.000Z', '', new Date(Date.now() - (i % 5) * 60000).toISOString()
    ]);
  }
  usersSheet.getRange(usersSheet.getLastRow() + 1, 1, urows.length, 13).setValues(urows);
  const items = ['acctFile0001', 'mlmFile00001', 'bnplFile00001'];
  const arows = [];
  for (let i = 1; i <= 2500; i++) {
    const idx = i % 500 + 1;
    const itemId = items[i % items.length];
    const passed = i % 3 !== 0;
    arows.push([new Date(Date.now() - (i % 30) * 86400000), 'user.rep.' + String(idx).padStart(3, '0'), itemId, 'آزمون ' + itemId, passed ? 100 : 0, passed, '[]']);
  }
  const as = env.sheet('Attempts');
  as.getRange(as.getLastRow() + 1, 1, arows.length, 7).setValues(arows);
  env.clearCache();
  env.setEmail(ADMIN);
  const t0 = performance.now();
  const rep = env.ctx.getReports('all', 'all');
  const t1 = performance.now();
  const ms = Math.round((t1 - t0) * 10) / 10;
  assert.equal(rep.overview.experts, 503); // ۵۰۰ کاربر مصنوعی + sara، reza، inactive
  assert.equal(rep.totalAttempts, 2500);
  assert.equal(rep.experts.length, 503);
  assert.ok(rep.teams.length === 4);
  console.log('# perf reports 500+ users 2500 attempts cold=' + ms + 'ms');
  assert.ok(ms < 1500, 'getReports took ' + ms + 'ms');
});


test('مرحله ۸: درخواست‌های تکراری از کش می‌آیند و شیت/درایو دوباره خوانده نمی‌شود', function () {
  const env = world();
  env.setEmail(ADMIN);
  const bootA1 = env.ctx.getBootstrap();
  assert.ok(bootA1.home && bootA1.home.dashboard, 'bootstrap مدیر داده خانه را همراه دارد');
  env.ctx.getReports('all', 'all');
  env.ctx.getLessonGapsAdmin({ teamKey: 'all', status: 'all' });
  env.ctx.getAdminData();
  env.ctx.getTeamContent('account');

  env.state.metrics = { sheetReads: 0, sheetWrites: 0, driveList: 0 };
  const t0 = performance.now();
  env.ctx.getBootstrap();
  env.ctx.getReports('all', 'all');
  env.ctx.getLessonGapsAdmin({ teamKey: 'all', status: 'all' });
  env.ctx.getAdminData();
  env.ctx.getTeamContent('account');
  const adminMs = Math.round((performance.now() - t0) * 10) / 10;
  assert.equal(env.state.metrics.sheetReads, 0, 'درخواست تکراری مدیر نباید شیت بخواند');
  assert.equal(env.state.metrics.driveList, 0, 'درخواست تکراری مدیر نباید درایو را پیمایش کند');

  env.setEmail(SARA);
  env.ctx.getBootstrap();
  env.ctx.getMyProgress();
  env.ctx.getQuiz('acctFile0001');
  env.ctx.getLibraryPage('', '', '', 'all', 'account');

  env.state.metrics = { sheetReads: 0, sheetWrites: 0, driveList: 0 };
  const t1 = performance.now();
  env.ctx.getBootstrap();
  env.ctx.getMyProgress();
  env.ctx.getQuiz('acctFile0001');
  env.ctx.getLibraryPage('', '', '', 'all', 'account');
  const learnerMs = Math.round((performance.now() - t1) * 10) / 10;
  assert.equal(env.state.metrics.sheetReads, 0, 'درخواست تکراری کارشناس نباید شیت بخواند');
  assert.equal(env.state.metrics.driveList, 0, 'درخواست تکراری کارشناس نباید درایو را پیمایش کند');
  console.log('# perf cached admin round=' + adminMs + 'ms learner round=' + learnerMs + 'ms; sheetReads=0 driveList=0');
  assert.ok(adminMs < 100 && learnerMs < 100, 'cached round too slow: ' + adminMs + '/' + learnerMs);
});

test('مرحله ۸: تغییر داده کش را باطل می‌کند و نتیجه تازه دیده می‌شود', function () {
  const env = world();
  env.setEmail(ADMIN);
  const before = env.ctx.getAdminData();
  assert.equal(before.quizzes.some(function (q) { return q.itemId === 'acctFile0001' && q.itemName === 'آزمون تازه'; }), false);
  env.ctx.saveQuiz({ itemId: 'acctFile0001', itemName: 'آزمون تازه', questions: QUESTIONS });
  const after = env.ctx.getAdminData();
  assert.equal(after.quizzes.some(function (q) { return q.itemId === 'acctFile0001' && q.itemName === 'آزمون تازه'; }), true, 'بعد از ذخیره آزمون فهرست مدیریت تازه است');
  env.setEmail(SARA);
  const q = env.ctx.getQuiz('acctFile0001');
  assert.equal(q.questions.length, QUESTIONS.length);
  env.setEmail(ADMIN);
  env.ctx.deleteQuiz('acctFile0001');
  assert.equal(env.ctx.getAdminData().quizzes.some(function (q2) { return q2.itemId === 'acctFile0001'; }), false, 'بعد از حذف آزمون فهرست مدیریت تازه است');
});
