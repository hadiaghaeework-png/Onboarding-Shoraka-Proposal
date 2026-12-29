/**
 * تست‌های مرحله ۱۰: تیم‌های پویا، درس‌های بی‌آزمون و صف گروهی، و منبع حقیقت بودن گوگل‌شیت.
 * هیچ تماس واقعی با Gemini یا سرویس گوگل زده نمی‌شود.
 * اجرا: node --test tests/stage10.test.js
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnv } = require('./apps-script-mock');

const ADMIN = 'hadi@bimebazar.com';
const SARA = 'sara@bimebazar.com';
const AI_KEY = 'AIzaSyTestKey_1234567890abcdef';
const BASE_QUESTIONS = [
  { q: 'سوال پایه ۱', options: ['الف', 'ب', 'ج', 'د'], answer: 0 },
  { q: 'سوال پایه ۲', options: ['الف', 'ب', 'ج', 'د'], answer: 1 },
  { q: 'سوال پایه ۳', options: ['الف', 'ب', 'ج', 'د'], answer: 2 },
  { q: 'سوال پایه ۴', options: ['الف', 'ب', 'ج', 'د'], answer: 3 }
];

function codeOf(fn) {
  try { fn(); return null; } catch (e) { return e.message; }
}

function rows(env, name) {
  const sh = env.sheet(name);
  if (!sh) return [];
  return sh.getDataRange().getValues().slice(1).filter(function (r) { return String(r[0] || '').trim() !== ''; });
}

function headers(env, name) {
  return env.sheet(name).getDataRange().getValues()[0];
}

function world() {
  const env = createEnv();
  env.setup();
  env.addUser(SARA, 'سارا', 'learner', ['account', 'mlm']);
  env.addUser('reza@bimebazar.com', 'رضا', 'learner', ['mlm']);
  env.addUser('manager@bimebazar.com', 'مدیر تیم', 'team_manager', ['account']);
  env.setEmail(ADMIN);
  return env;
}

function addApproved(env, itemId, count, prefix) {
  for (let i = 0; i < count; i++) {
    env.sheet('Questions').appendRow([
      (prefix || 'aq') + '-q' + (i + 1), itemId, 'درس نمونه', 'سوال تأییدشده ' + (i + 1) + '؟',
      JSON.stringify(['گزینه درست', 'گزینه دوم', 'گزینه سوم', 'گزینه چهارم']), 0,
      'توضیح پاسخ', 'بخش ' + (i + 1), 'approved', 'job-seed', 'gemini-3.5-flash-lite',
      new Date().toISOString(), new Date().toISOString(), 'hadi', new Date().toISOString()
    ]);
  }
  env.clearCache();
}

function folderIdOf(env, teamKey) {
  const all = env.ctx.allTeamFolders_();
  const hit = all.find(function (t) { return t.key === teamKey; });
  return hit ? hit.id : '';
}

/* ---------------- تیم‌های پویا ---------------- */

test('تیم‌ها: برگ Teams با سرستون‌ها و چهار تیم پیش‌فرض ساخته می‌شود و پوشه‌ها به آن وصل‌اند', function () {
  const env = world();
  const sheet = env.sheet('Teams');
  assert.ok(sheet, 'برگ Teams ساخته شد');
  assert.equal(headers(env, 'Teams').join(','), 'TeamKey,TeamName,Aliases,Color,Icon,FolderId,Order,CreatedAt,UpdatedAt');
  const teamRows = rows(env, 'Teams');
  assert.equal(teamRows.length, 4);
  assert.equal(teamRows.map(function (r) { return r[0]; }).join(','), 'account,mlm,bnpl,telesales');
  teamRows.forEach(function (r) { assert.ok(String(r[5] || '').length > 5, 'FolderId برای ' + r[0]); });
  const data = env.ctx.getAdminData();
  assert.equal(data.teams.length, 4);
  assert.equal(data.teams[0].folderId, 'acctFolder01');
  assert.equal(data.sheetInfo.ready, true);
  assert.equal(data.sheetInfo.id, env.getProp('ACADEMY_SPREADSHEET_ID'));
  assert.match(data.sheetInfo.url, /docs\.google\.com\/spreadsheets/);
  assert.equal(env.ctx.listTeams().teams.map(function (t) { return t.key; }).join(','), 'account,mlm,bnpl,telesales');
  env.ctx.setupAcademy();
  assert.equal(rows(env, 'Teams').length, 4);
});

test('تیم‌ها: ساخت تیم جدید با پوشه درایو، استفاده در کاربر/کتابخانه/محتوا/مسیر/ورود گروهی', function () {
  const env = world();
  const made = env.ctx.saveTeam({ name: 'لایف', key: 'life', aliases: 'Life، لایف', color: 'green', icon: '♥' });
  assert.equal(made.ok, true);
  assert.equal(made.team.key, 'life');
  assert.equal(made.team.name, 'لایف');
  assert.ok(made.team.folderId, 'شناسه پوشه تیم جدید برگشت');
  const folder = env.drive.getFolderById(made.team.folderId);
  assert.equal(folder.getName(), 'لایف');
  assert.equal(folder.getParents().next().getId(), 'rootFolder01');
  const teamRows = rows(env, 'Teams');
  assert.equal(teamRows.length, 5);
  const lifeRow = teamRows.find(function (r) { return r[0] === 'life'; });
  assert.equal(lifeRow[1], 'لایف');
  assert.equal(lifeRow[5], made.team.folderId);
  assert.equal(lifeRow[6], 5);
  assert.match(codeOf(function () { env.ctx.saveTeam({ name: 'بد', key: 'Life!' }); }), /کلید تیم/);
  assert.match(codeOf(function () { env.ctx.saveTeam({ name: 'تکراری', key: 'account' }); }), /قبلاً استفاده/);
  assert.match(codeOf(function () { env.ctx.saveTeam({ name: '', key: 'empty' }); }), /نام تیم/);
  env.setEmail('manager@bimebazar.com');
  assert.match(codeOf(function () { env.ctx.saveTeam({ name: 'مدیر', key: 'mgrteam' }); }), /دسترسی|فقط مدیر/);
  env.setEmail(ADMIN);

  const savedUser = env.ctx.saveUser({ username: 'leila', fullName: 'لیلا', role: 'learner', teams: ['life'], password: 'Pass@1234' });
  assert.equal(savedUser.user.teams.indexOf('life') !== -1, true);
  const userSheetRow = rows(env, 'Users').find(function (r) { return r[2] === 'leila'; });
  assert.match(String(userSheetRow[7]), /life/);

  const lib = env.ctx.getLibraryPage('', '', '', 'all', 'life');
  assert.equal(lib.folderId, made.team.folderId);
  assert.equal(lib.items.length, 0);
  const contents = env.ctx.getTeamContent('life');
  assert.equal(contents.teamName, 'لایف');
  assert.equal(contents.items.length, 0);

  const up = env.ctx.uploadContent({ teamKey: 'life', name: 'راهنمای لایف.pdf', mimeType: 'application/pdf', dataBase64: 'aGVsbG8=' });
  assert.equal(up.ok, true);
  const afterUp = env.ctx.getTeamContent('life');
  assert.equal(afterUp.items.length, 1);
  assert.equal(afterUp.items[0].name, 'راهنمای لایف.pdf');

  const savedPath = env.ctx.savePath({ teamKey: 'life', items: [{ itemId: up.id, title: 'راهنمای لایف', required: true }] });
  assert.equal(savedPath.ok, true);
  assert.equal(rows(env, 'Paths').some(function (r) { return r[0] === 'life' && r[1] === up.id; }), true);
  assert.equal(env.ctx.getTeamPath('life').items.length, 1);

  const csv = 'نام کامل,یوزرنیم,پسورد,نقش,تیم‌ها\nعلی,ali1,,کارشناس,لایف\nمحمد,mo1,,کارشناس,life\nزهرا,z1,,کارشناس,ناموجود\n';
  const preview = env.ctx.previewUserImport({ csvText: csv });
  assert.equal(preview.validCount, 2);
  assert.equal(preview.errorCount, 1);
  assert.equal(Array.from(preview.rows[0].teams).join(','), 'life');
  assert.equal(Array.from(preview.rows[1].teams).join(','), 'life');
  assert.match(preview.rows[2].errors.join(' '), /تیم ناشناخته/);
  const imported = env.ctx.importUsers({ csvText: csv });
  assert.equal(imported.createdCount, 2);
  assert.equal(imported.skippedCount, 1);

  const boot = env.ctx.getBootstrap();
  assert.ok(boot.teams.some(function (t) { return t.key === 'life' && t.id === made.team.folderId; }));
  assert.equal(env.ctx.listUsers({ team: 'life' }).users.length, 4, 'مدیر + لیلا + دو کاربر واردشده');
});

test('تیم‌ها: ویرایش نام و کلید، مهاجرت خودکار ارجاع‌ها و حذف ایمن', function () {
  const env = world();
  env.ctx.saveTeam({ name: 'لایف', key: 'life', aliases: 'Life، لایف' });
  const lifeFolder = folderIdOf(env, 'life');
  env.ctx.saveUser({ username: 'leila', fullName: 'لیلا', role: 'learner', teams: ['life', 'account'], password: 'Pass@1234' });
  const upload = env.ctx.uploadContent({ teamKey: 'life', name: 'درس لایف.pdf', mimeType: 'application/pdf', dataBase64: 'aGVsbG8=' });
  env.ctx.savePath({ teamKey: 'life', items: [{ itemId: upload.id, title: 'درس', required: true }] });
  addApproved(env, 'acctFile0001', 2, 'ge');
  const now = Date.now();
  const exam = env.ctx.saveGlobalExam({ title: 'آزمون لایف', questionIds: ['ge-q1', 'ge-q2'], startAt: new Date(now - 1000).toISOString(), endAt: new Date(now + 3600000).toISOString(), teamKeys: ['life', 'mlm'], notify: false });
  assert.equal(exam.ok, true);
  env.addQuiz(upload.id, 'آزمون لایف', BASE_QUESTIONS, 70, true);
  env.setEmail('leila@bimebazar.com');
  env.ctx.submitQuiz(upload.id, [1, 0, 0, 0]);
  env.sheet('TeamReviews').appendRow(['tr-life-1', 'life', 'ready', '', 'خلاصه', '', 'hadi', new Date().toISOString(), '', '', 'm', 'v']);
  env.setEmail(ADMIN);
  assert.equal(rows(env, 'LessonGaps').some(function (r) { return r[4] === 'life'; }), true);
  assert.equal(rows(env, 'ExamHistory').some(function (r) { return String(r[5]).split(/[|,،]/).indexOf('life') !== -1; }), true);

  const renamed = env.ctx.saveTeam({ originalKey: 'life', key: 'life', name: 'لایف پلاس', icon: '★' });
  assert.equal(renamed.team.name, 'لایف پلاس');
  assert.equal(renamed.team.folderId, lifeFolder, 'پوشه درایو حفظ می‌شود');
  assert.equal(renamed.team.icon, '★');
  assert.ok(renamed.team.aliases.indexOf('لایف') !== -1, 'نام قبلی برای ورود گروهی حفظ شد');

  const changed = env.ctx.saveTeam({ originalKey: 'life', key: 'lifeplus', name: 'لایف پلاس' });
  assert.equal(changed.team.key, 'lifeplus');
  assert.equal(changed.team.folderId, lifeFolder);
  const keys = rows(env, 'Teams').map(function (r) { return r[0]; });
  assert.equal(keys.indexOf('life'), -1);
  assert.equal(keys.indexOf('lifeplus') !== -1, true);
  const urow = rows(env, 'Users').find(function (r) { return r[2] === 'leila'; });
  assert.equal(String(urow[7]).split('|').join(','), 'lifeplus,account');
  assert.equal(rows(env, 'Paths').some(function (r) { return r[0] === 'lifeplus' && r[1] === upload.id; }), true);
  assert.equal(rows(env, 'Paths').some(function (r) { return r[0] === 'life'; }), false);
  const examRow = rows(env, 'GlobalExams').find(function (r) { return r[0] === exam.examId; });
  assert.match(String(examRow[6]), /lifeplus/);
  assert.doesNotMatch(String(examRow[6]), /(^|\|)life(\||$)/);
  assert.equal(rows(env, 'TeamReviews').some(function (r) { return r[1] === 'lifeplus'; }), true);
  assert.equal(rows(env, 'LessonGaps').some(function (r) { return r[4] === 'lifeplus'; }), true);
  assert.equal(rows(env, 'ExamHistory').some(function (r) { return String(r[5]).split(/[|,،]/).indexOf('lifeplus') !== -1; }), true);
  assert.equal(env.ctx.listUsers({ team: 'lifeplus' }).users.length, 2, 'مدیر + لیلا');
  assert.equal(env.ctx.listUsers({ team: 'life' }).users.some(function (u) { return (u.teams || []).indexOf('life') !== -1; }), false);
  assert.equal(env.ctx.getTeamContent('lifeplus').items.length, 1);
  assert.equal(env.ctx.getTeamPath('lifeplus').teamName, 'لایف پلاس');
  assert.match(codeOf(function () { env.ctx.getTeamContent('life'); }), /تیم معتبر نیست/);
  env.clearCache();
  assert.ok(env.ctx.listTeams().teams.some(function (t) { return t.key === 'lifeplus' && t.folderId === lifeFolder; }));

  const beforeFolder = env.drive.getFolderById(lifeFolder);
  const del = env.ctx.deleteTeam('lifeplus');
  assert.equal(del.ok, true);
  assert.equal(del.folderKept, true);
  assert.equal(env.drive.getFolderById(beforeFolder.getId()).getId(), lifeFolder);
  assert.equal(rows(env, 'Teams').some(function (r) { return r[0] === 'lifeplus'; }), false);
  const afterDelUser = rows(env, 'Users').find(function (r) { return r[2] === 'leila'; });
  assert.equal(String(afterDelUser[7]).indexOf('lifeplus'), -1);
  assert.equal(rows(env, 'Paths').some(function (r) { return r[0] === 'lifeplus'; }), false);
  const examAfter = rows(env, 'GlobalExams').find(function (r) { return r[0] === exam.examId; });
  assert.equal(String(examAfter[6]).indexOf('lifeplus'), -1);
  assert.match(String(examAfter[6]), /mlm/);
  env.ctx.deleteTeam('account');
  env.ctx.deleteTeam('mlm');
  env.ctx.deleteTeam('bnpl');
  assert.equal(rows(env, 'Teams').length, 1);
  assert.match(codeOf(function () { env.ctx.deleteTeam('telesales'); }), /حداقل یک تیم/);
  assert.match(codeOf(function () { env.ctx.deleteTeam('nope'); }), /پیدا نشد/);
  env.setEmail('manager@bimebazar.com');
  assert.match(codeOf(function () { env.ctx.deleteTeam('telesales'); }), /دسترسی|فقط مدیر/);
});

/* ---------------- درس‌های بی‌آزمون و صف گروهی ---------------- */

test('درس‌های بی‌آزمون: شمارش، تشخیص آزمون پایه/تأییدشده، انتظار تأیید و کار فعال', function () {
  const env = world();
  env.ctx.saveAiSettings({ apiKey: AI_KEY });
  const initial = env.ctx.getMissingQuizLessons();
  assert.equal(initial.missing.summary.total, 5, 'پنج فایل در چهار تیم');
  assert.equal(initial.missing.summary.missing, 5);
  assert.equal(initial.missing.items.map(function (x) { return x.itemId; }).sort().join(','), 'acctFile0001,acctFile0002,bnplFile00001,mlmFile00001,teleFile00001');
  assert.equal(initial.missing.summary.withQuiz, 0);
  assert.equal(env.ctx.getAiData().missing.summary.missing, 5, 'getAiData هم فهرست بی‌آزمون را برمی‌گرداند');

  env.addQuiz('acctFile0001', 'آزمون راهنما', BASE_QUESTIONS, 70, true);
  env.addQuiz('teleFile00001', 'آزمون غیرفعال', BASE_QUESTIONS, 70, false);
  env.setEmail(ADMIN);
  let list = env.ctx.getMissingQuizLessons().missing;
  assert.equal(list.summary.missing, 4);
  assert.equal(list.items.some(function (x) { return x.itemId === 'acctFile0001'; }), false);
  assert.equal(list.items.some(function (x) { return x.itemId === 'teleFile00001'; }), true, 'آزمون غیرفعال آزمون تأییدشده نیست');

  addApproved(env, 'mlmFile00001', 2, 'ml');
  list = env.ctx.getMissingQuizLessons().missing;
  assert.equal(list.summary.missing, 3);
  assert.equal(list.summary.withQuiz, 2);
  assert.equal(list.items.some(function (x) { return x.itemId === 'mlmFile00001'; }), false);

  env.sheet('Questions').appendRow(['pending-1', 'bnplFile00001', 'راهنمای فروش.pdf', 'سوال در انتظار؟', JSON.stringify(['الف', 'ب', 'ج', 'د']), 0, 'توضیح', 'بخش ۱', 'pending_review', 'j-old', 'gemini-3.5-flash-lite', new Date().toISOString(), new Date().toISOString(), '', '']);
  env.clearCache();
  list = env.ctx.getMissingQuizLessons().missing;
  const bnpl = list.items.find(function (x) { return x.itemId === 'bnplFile00001'; });
  assert.ok(bnpl);
  assert.equal(bnpl.aiPendingCount, 1);
  assert.equal(list.summary.pendingReview, 1);

  const job = env.ctx.enqueueQuestionJob({ itemId: 'teleFile00001', count: 2 });
  list = env.ctx.getMissingQuizLessons().missing;
  const tele = list.items.find(function (x) { return x.itemId === 'teleFile00001'; });
  assert.equal(tele.jobStatus, 'pending');
  assert.equal(tele.jobId, job.job.jobId);
  assert.equal(list.summary.queued, 1);
  assert.equal(list.summary.missing, 3);

  env.setEmail('manager@bimebazar.com');
  assert.match(codeOf(function () { env.ctx.getMissingQuizLessons(); }), /فقط مدیر|دسترسی/);
  assert.match(codeOf(function () { env.ctx.enqueueMissingQuizJobs({ all: true, count: 2 }); }), /فقط مدیر|دسترسی/);
});

test('صف گروهی: ارسال انتخاب‌شده‌ها و همه، پرش از کار فعال، ساخت یک درس در هر اجرا و تأیید مدیر', function () {
  const env = world();
  const TEXT = 'بیمه تکمیلی درمان هزینه بستری و ویزیت پزشک را پوشش می‌دهد و سقف تعهد سالانه دارد. برای استفاده از خدمات، مدارک پزشکی باید به شرکت بیمه ارسال شود و در سامانه ثبت گردد.';
  env.drive.addTextFile('درس bnpl.txt', TEXT, 'text/plain', 'bnplFolder01', 'bnplText0001');
  env.drive.addTextFile('درس account.txt', TEXT, 'text/plain', 'acctFolder01', 'acctText0002');
  env.drive.addTextFile('درس tele.txt', TEXT, 'text/plain', 'teleFolder01', 'teleText0001');
  env.ctx.saveAiSettings({ apiKey: AI_KEY });
  env.addQuiz('acctFile0001', 'آزمون راهنما', BASE_QUESTIONS, 70, true);
  env.addQuiz('acctFile0002', 'آزمون ویدیو', BASE_QUESTIONS, 70, true);
  env.addQuiz('bnplFile00001', 'آزمون bnpl', BASE_QUESTIONS, 70, true);
  env.addQuiz('teleFile00001', 'آزمون tele', BASE_QUESTIONS, 70, true);
  addApproved(env, 'mlmFile00001', 1, 'ml');
  env.setEmail(ADMIN);
  assert.equal(env.ctx.getMissingQuizLessons().missing.summary.missing, 3, 'فقط سه درس متنی تازه بی‌آزمون‌اند');

  const noKey = codeOf(function () {
    env.ctx.saveAiSettings({ clearKey: true });
    env.ctx.enqueueMissingQuizJobs({ all: true, count: 2 });
  });
  assert.match(noKey, /کلید Gemini ثبت نشده/);
  env.ctx.saveAiSettings({ apiKey: AI_KEY });

  assert.match(codeOf(function () { env.ctx.enqueueMissingQuizJobs({ itemIds: [], count: 2 }); }), /هیچ درسی/);
  assert.match(codeOf(function () { env.ctx.enqueueMissingQuizJobs({ itemIds: ['acctFile0001'], count: 2 }); }), /پیدا نشدند|آزمون تأییدشده/);
  assert.match(codeOf(function () { env.ctx.enqueueMissingQuizJobs({ all: true, count: 0 }); }), /تعداد سوال/);
  assert.match(codeOf(function () { env.ctx.enqueueMissingQuizJobs({ all: true, count: 11 }); }), /تعداد سوال/);

  const sel = env.ctx.enqueueMissingQuizJobs({ itemIds: ['bnplText0001', 'acctText0002'], count: 2 });
  assert.equal(sel.ok, true);
  assert.equal(sel.queued, 2);
  assert.equal(sel.jobs.length, 2);
  assert.equal(sel.jobs.every(function (j) { return j.status === 'pending' && j.questionCount === 2; }), true);
  const queueRows = rows(env, 'AIQueue');
  assert.equal(queueRows.filter(function (r) { return r[3] === 'pending'; }).length, 2, 'صف بلافاصله در شیت ثبت شد');
  assert.equal(queueRows.length, 2);

  const all = env.ctx.enqueueMissingQuizJobs({ all: true, count: 3 });
  assert.equal(all.queued, 1);
  assert.equal(all.skipped.length, 2);
  assert.equal(all.jobs[0].itemId, 'teleText0001');
  assert.equal(rows(env, 'AIQueue').length, 3);
  const again = env.ctx.enqueueMissingQuizJobs({ all: true, count: 3 });
  assert.equal(again.queued, 0);
  assert.equal(rows(env, 'AIQueue').length, 3, 'کار تکراری ساخته نشد');

  const firstRun = env.ctx.runAiQueueNow();
  assert.equal(firstRun.processed, true);
  assert.equal(firstRun.status, 'ready');
  assert.equal(firstRun.count, 2);
  const queueAfter1 = rows(env, 'AIQueue');
  assert.equal(queueAfter1.filter(function (r) { return r[3] === 'ready'; }).length, 1);
  assert.equal(queueAfter1.filter(function (r) { return r[3] === 'pending'; }).length, 2, 'دو کار دیگر دست‌نخورده ماندند');
  assert.equal(env.ctx.runAiQueueNow().processed, true);
  const queueAfter2 = rows(env, 'AIQueue');
  assert.equal(queueAfter2.filter(function (r) { return r[3] === 'ready'; }).length, 2);
  assert.equal(queueAfter2.filter(function (r) { return r[3] === 'pending'; }).length, 1);

  const qrows = rows(env, 'Questions').filter(function (r) { return String(r[9] || '').indexOf('j-') === 0; });
  assert.equal(qrows.length, 4);
  assert.equal(qrows.every(function (r) { return r[8] === 'pending_review'; }), true);
  const approvedMap = env.ctx.approvedAiQuestionsByItem_();
  assert.equal(Object.keys(approvedMap).length, 1, 'فقط سوال تأییدشده قبلی mlm');
  assert.equal(env.ctx.findQuiz_('bnplText0001', false), null);
  const bnplQs = qrows.filter(function (r) { return r[1] === 'bnplText0001'; });
  assert.equal(bnplQs.length, 2);
  const rev = env.ctx.reviewQuestions({ ids: bnplQs.map(function (r) { return r[0]; }), action: 'approve' });
  assert.equal(rev.updated, 2);
  assert.equal(rows(env, 'Questions').filter(function (r) { return r[1] === 'bnplText0001' && r[8] === 'approved'; }).length, 2);
  const miss = env.ctx.getMissingQuizLessons().missing;
  assert.equal(miss.items.some(function (x) { return x.itemId === 'bnplText0001'; }), false);
  env.addUser('bnpl@bimebazar.com', 'کارشناس bnpl', 'learner', ['bnpl']);
  env.setEmail('bnpl@bimebazar.com');
  const quiz = env.ctx.getQuiz('bnplText0001');
  assert.equal(quiz.questions.length, 2);
});

/* ---------------- شیت منبع حقیقت ---------------- */

test('شیت منبع حقیقت: setupAcademy شیت موجود را پیدا می‌کند و شیت تازه/جدا نمی‌سازد', function () {
  const env = world();
  const originalId = env.getProp('ACADEMY_SPREADSHEET_ID');
  assert.equal(env.state.sheets.size, 1);
  const info = env.ctx.getSpreadsheetInfo_();
  assert.equal(info.ready, true);
  assert.equal(info.id, originalId);
  assert.equal(info.name, 'داده‌های آکادمی شوراکا');
  assert.equal(info.source, 'created');
  assert.match(info.url, new RegExp(originalId));

  env.setProp('ACADEMY_SPREADSHEET_ID', '');
  env.setProp('ACADEMY_SPREADSHEET_SOURCE', '');
  env.clearCache();
  const res1 = env.ctx.setupAcademy();
  assert.equal(res1.spreadsheetId, originalId, 'همان شیت قبلی استفاده شد');
  assert.equal(res1.spreadsheetCreated, false);
  assert.equal(res1.spreadsheetSource, 'found-by-name');
  assert.equal(env.state.sheets.size, 1, 'شیت دوم ساخته نشد');
  assert.equal(rows(env, 'Users').length >= 3, true, 'کاربران قبلی دست‌نخورده‌اند');

  env.setProp('ACADEMY_SPREADSHEET_ID', 'sheetMissing999');
  env.clearCache();
  const res2 = env.ctx.setupAcademy();
  assert.equal(res2.spreadsheetId, originalId, 'باز هم شیت موجود پیدا شد');
  assert.equal(res2.spreadsheetCreated, false);
  assert.equal(env.state.sheets.size, 1);
  assert.equal(env.getProp('ACADEMY_SPREADSHEET_ID'), originalId);
  const info2 = env.ctx.getSpreadsheetInfo_();
  assert.equal(info2.id, originalId);
  assert.equal(info2.source, 'found-by-name');
  const adminData = env.ctx.getAdminData();
  assert.equal(adminData.sheetInfo.id, originalId);
  assert.equal(adminData.sheetInfo.source, 'found-by-name');

  const expected = ['Quizzes', 'Attempts', 'Paths', 'Views', 'AttemptsArchive', 'AIQueue', 'Questions', 'LessonGaps', 'GlobalExams', 'Notifications', 'TeamReviews', 'ExamHistory', 'Users', 'Teams'];
  expected.forEach(function (n) { assert.ok(env.sheet(n), 'برگ ' + n + ' ساخته شده'); });
  assert.equal(rows(env, 'Teams').length, 4);
});

test('شیت منبع حقیقت: همه نوشتن‌ها بلافاصله روی شیت می‌روند و بعد از پاک شدن کش باقی می‌مانند', function () {
  const env = world();
  env.ctx.saveAiSettings({ apiKey: AI_KEY });
  env.addQuiz('acctFile0001', 'آزمون شروع', BASE_QUESTIONS, 70, true);

  const saraLogin = env.raw.doLogin('sara', 'Pass@1234');
  env.setCurrentToken(saraLogin.token);
  const saraRow = function () { return rows(env, 'Users').find(function (r) { return r[2] === 'sara'; }); };
  assert.ok(saraRow()[11], 'lastLoginAt در شیت ثبت شد');
  assert.ok(saraRow()[12], 'lastSeenAt در شیت ثبت شد');
  const oldSeen = new Date(Date.now() - 3600000).toISOString();
  const saraIdx = rows(env, 'Users').findIndex(function (r) { return r[2] === 'sara'; }) + 2;
  env.sheet('Users').getRange(saraIdx, 13).setValue(oldSeen);
  env.ctx.heartbeat();
  assert.notEqual(saraRow()[12], oldSeen, 'heartbeat بلافاصله lastSeenAt را روی شیت نوشت');
  assert.equal(Date.parse(saraRow()[12]) > Date.now() - 10000, true);

  env.ctx.markViewed('acctFile0001');
  assert.equal(rows(env, 'Views').some(function (r) { return r[0] === 'sara' && r[1] === 'acctFile0001'; }), true);
  const sub = env.ctx.submitQuiz('acctFile0001', [1, 0, 0, 0]);
  assert.equal(sub.passed, false);
  assert.equal(rows(env, 'Attempts').some(function (r) { return r[1] === 'sara' && r[2] === 'acctFile0001'; }), true);
  assert.equal(rows(env, 'ExamHistory').some(function (r) { return r[2] === 'sara' && r[7] === 'acctFile0001'; }), true);
  assert.equal(rows(env, 'LessonGaps').some(function (r) { return r[1] === 'sara' && r[5] === 'acctFile0001'; }), true);

  env.setEmail(ADMIN);
  const madeTeam = env.ctx.saveTeam({ name: 'لایف', key: 'life' });
  assert.ok(rows(env, 'Teams').some(function (r) { return r[0] === 'life' && r[5] === madeTeam.team.folderId; }));
  const madeUser = env.ctx.saveUser({ username: 'newuser', fullName: 'کاربر تازه', role: 'learner', teams: ['life'], password: 'Pass@1234' });
  assert.ok(rows(env, 'Users').some(function (r) { return r[0] === madeUser.userId && r[2] === 'newuser'; }));
  const note = env.ctx.sendNotification({ title: 'پیام تست', body: 'متن پیام', target: 'users', recipients: ['sara'] });
  assert.equal(note.ok, true);
  assert.ok(rows(env, 'Notifications').some(function (r) { return r[4] === 'پیام تست' && r[2] === 'sara'; }));
  const up = env.ctx.uploadContent({ teamKey: 'life', name: 'درس تازه.pdf', mimeType: 'application/pdf', dataBase64: 'aGVsbG8=' });
  const path2 = env.ctx.savePath({ teamKey: 'life', items: [{ itemId: up.id, title: 'درس', required: true }] });
  assert.equal(path2.ok, true);
  assert.ok(rows(env, 'Paths').some(function (r) { return r[0] === 'life' && r[1] === up.id; }));

  const lifeText = env.drive.addTextFile('درس متنی لایف.txt', 'بیمه تکمیلی درمان هزینه بستری و ویزیت پزشک را پوشش می‌دهد و سقف تعهد سالانه دارد. برای استفاده از خدمات، مدارک پزشکی باید به شرکت بیمه ارسال شود و در سامانه ثبت گردد.', 'text/plain', madeTeam.team.folderId, 'lifeText0001');
  const job = env.ctx.enqueueQuestionJob({ itemId: lifeText.id, count: 2 });
  assert.ok(rows(env, 'AIQueue').some(function (r) { return r[0] === job.job.jobId && r[1] === lifeText.id && r[3] === 'pending'; }));
  assert.equal(env.ctx.runAiQueueNow().processed, true);
  const qrows = rows(env, 'Questions').filter(function (r) { return r[1] === lifeText.id; });
  assert.equal(qrows.length, 2);
  assert.equal(qrows.every(function (r) { return r[8] === 'pending_review'; }), true);
  const qid = qrows[0][0];
  env.ctx.reviewQuestions({ ids: [qid], action: 'approve' });
  assert.equal(rows(env, 'Questions').find(function (r) { return r[0] === qid; })[8], 'approved');

  addApproved(env, 'acctFile0001', 2, 'ge');
  const now = Date.now();
  const gexam = env.ctx.saveGlobalExam({ title: 'آزمون کلی تست', questionIds: ['ge-q1', 'ge-q2'], startAt: new Date(now - 1000).toISOString(), endAt: new Date(now + 3600000).toISOString(), teamKeys: ['life'], notify: false });
  assert.equal(gexam.ok, true);
  assert.ok(rows(env, 'GlobalExams').some(function (r) { return r[0] === gexam.examId; }));
  const tr = env.ctx.enqueueTeamReview('life');
  assert.equal(tr.ok, true);
  assert.ok(rows(env, 'TeamReviews').some(function (r) { return r[1] === 'life' && r[2] === 'pending'; }));

  const snapshot = {
    users: rows(env, 'Users').length,
    teams: rows(env, 'Teams').length,
    queue: rows(env, 'AIQueue').length,
    questions: rows(env, 'Questions').length,
    paths: rows(env, 'Paths').length,
    gaps: rows(env, 'LessonGaps').length,
    exams: rows(env, 'GlobalExams').length,
    notifications: rows(env, 'Notifications').length
  };
  env.clearCache();
  const admin = env.ctx.getAdminData();
  assert.equal(admin.users.length, snapshot.users);
  assert.equal(admin.teams.length, snapshot.teams);
  assert.ok(admin.teams.some(function (t) { return t.key === 'life' && t.folderId === madeTeam.team.folderId; }));
  assert.equal(admin.sheetInfo.id, env.getProp('ACADEMY_SPREADSHEET_ID'));
  assert.equal(rows(env, 'AIQueue').length, snapshot.queue);
  assert.equal(rows(env, 'Questions').length, snapshot.questions);
  assert.equal(rows(env, 'Notifications').length, snapshot.notifications);
  assert.equal(rows(env, 'Paths').length, snapshot.paths);
  assert.equal(rows(env, 'LessonGaps').length, snapshot.gaps);
  assert.equal(rows(env, 'GlobalExams').length, snapshot.exams);
  const login = env.raw.doLogin('newuser', 'Pass@1234');
  assert.equal(login.ok, true);
  assert.equal(login.user.teams.indexOf('life') !== -1, true);
});
