/**
 * تست شبیه‌ساز سرور پیش‌نمایش (docs/ui-preview.html).
 * اجرا: node --test tests/preview-mock.test.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');

const root = path.join(__dirname, '..');

function unpackPreview() {
  const html = fs.readFileSync(path.join(root, 'docs/ui-preview.html'), 'utf8');
  const m = html.match(/var b64 = ([\s\S]*?);\n/);
  assert.ok(m, 'payload پیش‌نمایش پیدا نشد');
  const b64 = [...m[1].matchAll(/"([A-Za-z0-9+/=]+)"/g)].map((x) => x[1]).join('');
  assert.ok(b64.length > 1000, 'payload پیش‌نمایش خالی است');
  return zlib.gunzipSync(Buffer.from(b64, 'base64')).toString('utf8');
}

const CREDS = {
  admin: ['hadi', 'Admin@123'],
  team_manager: ['maryam', 'Manager@123'],
  learner: ['sara', 'Learner@123']
};

function loadMock(role) {
  const unpacked = unpackPreview();
  const scripts = [...unpacked.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/gi)].map((x) => x[1]);
  const mockSrc = scripts.find((s) => s.includes('AcademyMock = API'));
  assert.ok(mockSrc, 'شبیه‌ساز در پیش‌نمایش نیست');
  const store = {};
  const ctx = {
    localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } },
    document: { getElementById: () => null },
    Date, Math, JSON, Number, String, Array, Object, isFinite, parseInt, setTimeout, console
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(mockSrc, ctx);
  const raw = ctx.AcademyMock;
  const creds = CREDS[role] || CREDS.admin;
  const login = raw.doLogin(creds[0], creds[1]);
  assert.ok(login.token, 'ورود نمونه پیش‌نمایش توکن نداد');
  const AUTH = ['doLogin'];
  const api = new Proxy({}, {
    get(_, prop) {
      if (AUTH.includes(prop)) return raw[prop];
      if (typeof raw[prop] !== 'function') return raw[prop];
      return (...args) => raw[prop](login.token, ...args);
    }
  });
  return { api, raw, token: login.token, login, store, scripts, unpacked };
}

test('پیش‌نمایش: اسکریپت‌های جاسازی‌شده نحو درست دارند', () => {
  const { scripts } = loadMock('admin');
  assert.ok(scripts.length >= 4);
  for (const s of scripts) new vm.Script(s);
});

test('پیش‌نمایش: همه فراخوانی‌های سرور کلاینت در شبیه‌ساز پیاده شده‌اند', () => {
  const { api, scripts } = loadMock('admin');
  const client = scripts.filter((s) => !s.includes('AcademyMock = API')).join('\n');
  const calls = new Set([...client.matchAll(/callServer\('([A-Za-z]+)'/g)].map((m) => m[1]));
  assert.ok(calls.size >= 15);
  for (const c of calls) assert.equal(typeof api[c], 'function', `API.${c} در شبیه‌ساز نیست`);
});

test('پیش‌نمایش: خانه، کتابخانه با صفحه‌بندی و پوشه‌ها', () => {
  const { api } = loadMock('admin');
  const boot = api.getBootstrap();
  assert.equal(boot.user.role, 'admin');
  assert.equal(boot.teams.length, 4);
  const home = api.getHome();
  assert.equal(home.path, undefined);
  assert.ok(home.dashboard);
  assert.equal(home.dashboard.scope, 'admin');
  assert.equal(home.dashboard.teams.length, 4);
  assert.ok(home.dashboard.teams.some((t) => t.experts > 0));
  assert.ok(home.dashboard.totals.experts >= 5);
  assert.ok(home.dashboard.totals.activePercent >= 0 && home.dashboard.totals.activePercent <= 100);
  assert.ok(home.dashboard.lagging.length >= 1);
  assert.ok(home.dashboard.recent.length >= 1);
  const manager = loadMock('team_manager').api.getHome();
  assert.equal(manager.dashboard.scope, 'team_manager');
  assert.equal(manager.dashboard.teams.every((t) => ['account', 'mlm'].includes(t.key)), true);
  assert.equal(manager.dashboard.teams.length, 2);
  assert.equal(manager.path, undefined);
  const learner = loadMock('learner').api.getHome();
  assert.ok(learner.path.length >= 6);
  assert.ok(learner.stats.pathPercent >= 0 && learner.stats.pathPercent <= 100);
  assert.ok(learner.nextTasks.length >= 1);
  assert.equal(learner.dashboard, undefined);
  const p1 = api.getLibraryPage('', '', '', 'all', 'account');
  assert.equal(p1.items.length, 6);
  const root = api.getLibraryPage('t-account', '', '', 'all', 'account');
  assert.equal(root.items.length, 6);
  assert.equal(root.folderName, 'Account');
  assert.throws(() => api.getLibraryPage('t-mlm', '', '', 'all', 'account'), /مجاز نیست/);
  assert.equal(p1.hasMore, true);
  assert.equal(p1.items[0].kind, 'folder');
  const p2 = api.getLibraryPage('', p1.nextPageToken, '', 'all', 'account');
  assert.equal(p2.items.length, 1);
  assert.equal(p2.hasMore, false);
  const f = api.getLibraryPage('f-acc-guide', '', '', '', 'account');
  assert.equal(f.items.length, 3);
  assert.equal(f.folderName, 'راهنمای شروع کار');
  const s = api.getLibraryPage('', '', 'مالیات', '', 'account');
  assert.equal(s.items.length, 0);
  const onlyFolders = api.getLibraryPage('', '', '', 'folder', 'account');
  assert.equal(onlyFolders.items.every((x) => x.kind === 'folder'), true);
});

test('پیش‌نمایش: آزمون، امتیازدهی، مرور پاسخ و پیشرفت', () => {
  const { api } = loadMock('admin');
  const quiz = api.getQuiz('i-acc-welcome');
  assert.equal(quiz.questions.length, 4);
  assert.equal('answer' in quiz.questions[0], false);
  const fail = api.submitQuiz('i-acc-welcome', [1, 1, 0, 0]);
  assert.equal(fail.passed, false);
  assert.equal(fail.score, 0);
  assert.equal(fail.review.length, 4);
  assert.equal(fail.review[0].chosen, 1);
  assert.equal(fail.review[0].correct, 0);
  assert.equal(fail.gaps.length, 4, 'هر پاسخ غلط یک مورد دیده‌نشده می‌سازد');
  assert.equal(fail.review[0].hasSource, true);
  assert.equal(fail.review[1].hasSource, false);
  assert.match(fail.gaps[0].guide.link, /\/view$/);
  assert.match(fail.gaps[0].guide.section, /بخش/);
  // تا دیدن بخش‌ها آزمون همین درس بسته است
  assert.throws(() => api.getQuiz('i-acc-welcome'), /بخش/);
  fail.gaps.forEach((g) => { const o = api.openLessonGap(g.gapId); if (o.needsConfirm) api.markLessonGapViewed(g.gapId); });
  const pass = api.submitQuiz('i-acc-welcome', [0, 0, 1, 1]);
  assert.equal(pass.score, 100);
  assert.equal(pass.passed, true);
  api.markViewed('i-acc-video');
  const pr = api.getMyProgress();
  assert.ok(pr.pathDone >= 1);
  assert.ok(pr.quizzes.some((q) => q.itemId === 'i-acc-welcome' && q.passed));
  assert.throws(() => api.submitQuiz('i-acc-welcome', [0, 0]), /تعداد پاسخ/);
  assert.throws(() => api.getQuiz('i-missing'), /شناسه|دسترسی/);
});

test('پیش‌نمایش: کاربر عادی به مدیریت و گزارش و تیم دیگر دسترسی ندارد', () => {
  const { api } = loadMock('learner');
  assert.throws(() => api.getAdminData(), /دسترسی/);
  assert.throws(() => api.getReports('all'), /دسترسی/);
  assert.throws(() => api.getLibraryPage('', '', '', 'all', 'bnpl'), /تیم/);
  assert.throws(() => api.getTeamPath('account'), /دسترسی/);
  assert.throws(() => api.getTeamContent('account'), /دسترسی/);
  assert.deepEqual([...api.getBootstrap().teams.map((t) => t.key)], ['account', 'mlm']);
  assert.ok(api.getHome().path.every((p) => ['account', 'mlm'].includes(p.teamKey)));
});

test('پیش‌نمایش: مدیر تیم گزارش تیم‌های خودش را می‌بیند و به مدیریت دسترسی ندارد', () => {
  const { api } = loadMock('team_manager');
  const rep = api.getReports('all');
  assert.deepEqual([...rep.teams.map((t) => t.key)], ['account', 'mlm']);
  assert.equal(rep.selectedTeam, 'all');
  assert.throws(() => api.getReports('bnpl'), /تیم/);
  assert.throws(() => api.getAdminData(), /دسترسی/);
  assert.ok(api.getReports('account').attempts.every((a) => a.team === 'account'));
});

test('پیش‌نمایش: مدیریت آزمون، کاربر، مسیر، بارگذاری و گزارش', () => {
  const { api } = loadMock('admin');
  const adm = api.getAdminData();
  assert.equal(adm.teams.length, 4);
  assert.ok(adm.users.length >= 7);
  assert.ok(adm.quizzes.length >= 5);

  api.saveQuiz({
    itemId: 'i-acc-policy', itemName: 'آزمون شیوه‌نامه', passScore: 80, active: true,
    questions: [{ q: 'سوال یک', options: ['الف', 'ب'], answer: 1 }]
  });
  const qa = api.getQuizAdmin('i-acc-policy');
  assert.equal(qa.passScore, 80);
  assert.equal(qa.questions[0].answer, 1);
  assert.throws(() => api.saveQuiz({ itemId: 'i-acc-policy', itemName: 'x', questions: [] }), /حداقل یک سوال|ساختار/);

  api.savePath({ teamKey: 'account', items: [{ itemId: 'i-acc-welcome', required: true }, { itemId: 'i-acc-policy', required: false }] });
  const tp = api.getTeamPath('account');
  assert.equal(tp.items.length, 2);
  assert.equal(tp.items[1].required, false);
  assert.throws(() => api.savePath({ teamKey: 'account', items: [{ itemId: 'i-acc-welcome' }, { itemId: 'i-acc-welcome' }] }), /دوبار/);
  assert.throws(() => api.savePath({ teamKey: 'account', items: [{ itemId: 'i-mlm-intro' }] }), /خارج از پوشه/);

  const up = api.uploadContent({ teamKey: 'mlm', name: 'راهنمای تازه.pdf', mimeType: 'application/pdf', dataBase64: 'AAAA' });
  assert.equal(up.ok, true);
  assert.throws(() => api.uploadContent({ teamKey: 'mlm', name: 'برنامه.exe', dataBase64: 'AAAA' }), /مجاز/);

  const created = api.saveUser({ username: 'new.user', fullName: 'کاربر جدید', password: 'NewUser@123', role: 'learner', teams: ['account'], status: 'active' });
  assert.equal(created.ok, true);
  assert.equal(api.getUserPassword(created.userId).password, 'NewUser@123');
  assert.throws(() => api.saveUser({ username: 'bad name', fullName: 'x', password: 'NewUser@123', role: 'learner', teams: ['account'] }), /یوزرنیم/);
  assert.throws(() => api.saveUser({ username: 'x.y', fullName: 'x', password: 'NewUser@123', role: 'learner', teams: [] }), /تیم/);
  assert.throws(() => api.saveUser({ username: 'x.y', fullName: 'x', password: 'weak', role: 'learner', teams: ['account'] }), /پسورد/);
  assert.equal(api.deleteUser(created.userId).ok, true);
  assert.throws(() => api.deleteUser('u-hadi'), /خودتان|مدیر/);

  assert.equal(api.deleteQuiz('i-acc-policy').ok, true);
  const rep = api.getReports('all');
  assert.ok(rep.totalAttempts >= 9);
  assert.ok(rep.summary.length >= 5);
  assert.ok(rep.attempts[0].at >= rep.attempts[rep.attempts.length - 1].at);
  assert.throws(() => api.sendReminderEmails('account'), /غیرفعال/);
  assert.equal(api.archiveAttempts(12).ok, true);
});

test('پیش‌نمایش: پنل کاربران، فیلتر، ورود گروهی و پسورد ساخته‌شده', () => {
  const { api, raw } = loadMock('admin');
  const page = api.listUsers({ page: 1 });
  assert.equal(page.pageSize, 50);
  assert.ok(page.total >= 7);
  assert.ok(page.users.length <= 50);
  assert.equal('passwordHash' in page.users[0], false);
  assert.ok(page.summary.total >= 7);
  const s = api.listUsers({ search: 'sara' });
  assert.ok(s.total >= 1);
  const learnerOnly = api.listUsers({ role: 'learner' });
  assert.ok(learnerOnly.users.every((u) => u.role === 'learner'));
  assert.equal(api.listUsers({ team: 'bnpl', role: 'admin' }).total, 1);
  assert.match(api.generatePassword().password, /^[a-z]{6}-[0-9]{4}$/);

  const csv = 'نام کامل,یوزرنیم,پسورد,نقش,تیم‌ها\nمونا تست,mock.new,,کارشناس,"account, mlm"\nتکراری,sara,Learner@123,کارشناس,account\n';
  const pv = api.previewUserImport({ csvText: csv });
  assert.equal(pv.validCount, 1);
  assert.equal(pv.errorCount, 1);
  assert.equal(pv.rows[0].passwordAuto, true);
  const res = api.importUsers({ csvText: csv });
  assert.equal(res.createdCount, 1);
  assert.equal(res.skippedCount, 1);
  const login = raw.doLogin('mock.new', res.created[0].password);
  assert.equal(raw.getSession(login.token).role, 'learner');
  assert.equal(api.listUsers({ search: 'مونا' }).total, 1);
  assert.equal(api.listUsers({ search: 'mock.new' }).total, 1);

  const learner = loadMock('learner');
  assert.throws(() => learner.api.listUsers({}), /دسترسی/);
  assert.throws(() => learner.api.previewUserImport({ csvText: csv }), /دسترسی/);
  assert.throws(() => learner.api.importUsers({ csvText: csv }), /دسترسی/);
});

test('پیش‌نمایش: گزارش کلی، فیلتر بازه و تیم، پروفایل، حضور و خروجی اکسل', () => {
  const { api } = loadMock('admin');
  const rep = api.getReports('all', 'all');
  assert.equal(rep.overview.teams, 4);
  assert.ok(rep.overview.experts >= 9);
  assert.ok(rep.overview.online >= 1, 'حداقل یک کارشناس آنلاین در داده نمونه')
  assert.ok(rep.weakestTeams.length >= 1);
  assert.ok(rep.weakestLessons.length >= 1);
  assert.ok(rep.weakestLessons[0].failed >= 1);
  assert.equal(rep.rangeLabel, 'کل دوره');

  const rep7 = api.getReports('all', '7');
  const rep30 = api.getReports('all', '30');
  assert.equal(rep7.range, '7');
  assert.equal(rep7.rangeLabel, '۷ روز اخیر');
  assert.ok(rep7.totalAttempts <= rep30.totalAttempts);
  assert.ok(rep30.totalAttempts <= rep.totalAttempts);
  assert.ok(rep7.totalAttempts < rep.totalAttempts, 'فیلتر ۷ روز باید تلاش‌های قدیمی‌تر را حذف کند');

  const mlm = api.getReports('mlm', 'all');
  assert.equal(mlm.selectedTeam, 'mlm');
  assert.equal(mlm.teams.length, 1);
  assert.equal(mlm.teams[0].key, 'mlm');
  assert.ok(mlm.teams[0].experts.every((e) => e.teams.includes('mlm')));
  assert.ok(mlm.experts.every((e) => e.teams.includes('mlm')));

  const sara = rep.experts.find((e) => e.username === 'sara');
  assert.ok(sara);
  assert.equal(sara.online, true);
  assert.ok(sara.progress > 0);
  const offline = rep.experts.find((e) => e.username === 'ali');
  assert.ok(offline);
  assert.equal(offline.online, false);
  assert.ok(offline.lastActivity);

  const profile = api.getExpertProfile(sara.userId);
  assert.equal(profile.summary.username, 'sara');
  assert.ok(profile.lessons.length >= 3);
  assert.ok(profile.lessons.some((l) => l.status === 'passed' && l.bestScore > 0 && l.attempts.length >= 1));
  assert.ok(profile.lessons.some((l) => l.status === 'viewed' && l.lastViewedAt));
  assert.ok(profile.lessons.some((l) => l.itemId === 'i-acc-product' && l.status === 'taken'));
  assert.ok(profile.lessons.some((l) => l.status === 'unseen'));
  assert.equal(profile.summary.totalLessons, profile.lessons.length);
  assert.ok(profile.summary.teams.length >= 1);

  const learner = loadMock('learner');
  const my = learner.api.getMyProgress();
  assert.ok(my.profile);
  assert.equal(my.profile.summary.username, 'sara');
  assert.equal(my.profile.lessons.length, profile.lessons.length);
  assert.equal(learner.api.heartbeat().ok, true);
  assert.throws(() => learner.api.getExpertProfile(sara.userId), /دسترسی لازم/);
  assert.throws(() => learner.api.exportReports({ teamKey: 'all' }), /دسترسی لازم/);

  const mgr = loadMock('team_manager').api;
  const mrep = mgr.getReports('all', 'all');
  assert.deepEqual([...mrep.teams.map((t) => t.key)], ['account', 'mlm']);
  assert.ok(mgr.getExpertProfile(sara.userId).summary.username === 'sara');
  assert.throws(() => mgr.getExpertProfile('u-mina'), /دسترسی ندارید/);
  assert.throws(() => mgr.exportReports({ teamKey: 'bnpl' }), /تیم/);
  assert.throws(() => mgr.exportReports({ userId: 'u-mina' }), /دسترسی ندارید/);
  assert.equal(mgr.exportReports({ teamKey: 'all', range: '7' }).sheets.length, 5);

  const wb = api.exportReports({ teamKey: 'all', range: 'all' });
  assert.equal(wb.name, 'گزارش آکادمی');
  assert.match(wb.url, /^https:\/\/docs\.google\.com\/spreadsheets\/d\//);
  assert.equal(wb.sheets.map((s) => s.name).join('|'), 'خلاصه|تیم‌ها|کارشناسان|وضعیت درس‌ها|آخرین فعالیت‌ها');
  assert.ok(wb.sheets.every((s) => s.csvUrl.startsWith('data:text/csv')));
  assert.match(wb.sheets[2].csv, /سارا/);
  const pw = api.exportReports({ userId: sara.userId });
  assert.equal(pw.scope, 'expert');
  assert.equal(pw.sheets.map((s) => s.name).join('|'), 'خلاصه|وضعیت درس‌ها|تلاش‌ها');
  assert.equal(pw.name, 'گزارش کارشناس sara');

  // باگ نام کاربران فعال: پس از حذف کاربر، نام جای خالی نیست
  assert.equal(api.deleteUser('u-ali').ok, true);
  const afterDel = api.getReports('all', 'all');
  const aliRow = afterDel.summary.find((s) => s.email === 'ali');
  assert.ok(aliRow);
  assert.equal(aliRow.name, 'کاربر حذف‌شده');
  assert.equal(afterDel.attempts.find((a) => a.email === 'ali').name, 'کاربر حذف‌شده');
});

test('پیش‌نمایش: ورود با یوزر و پسورد، توکن نامعتبر و کاربر غیرفعال', () => {
  const { raw } = loadMock('admin');
  assert.throws(() => raw.getBootstrap('bad-token'), /AUTH_EXPIRED/);
  assert.throws(() => raw.doLogin('hadi', 'wrong-pass'), /یوزر یا پسورد اشتباه/);
  assert.throws(() => raw.doLogin('parisa', 'Learner@123'), /غیرفعال/);
  const login = raw.doLogin('sara', 'Learner@123');
  assert.equal(raw.getSession(login.token).username, 'sara');
  assert.throws(() => raw.saveQuiz(login.token, {}), /دسترسی لازم/);
  assert.equal(raw.doLogout(login.token).ok, true);
  assert.throws(() => raw.getBootstrap(login.token), /AUTH_EXPIRED/);
});

test('پیش‌نمایش: هوش مصنوعی، صف، تأیید سوال، ویرایش و نمایش فقط سوال تأییدشده در آزمون', () => {
  const { api, raw } = loadMock('admin');
  const data = api.getAiData();
  assert.equal(data.settings.hasKey, true);
  assert.equal(data.settings.keyHint, '••••7Qm2');
  assert.equal(data.settings.models.length, 4);
  assert.equal(data.settings.triggerInstalled, true);
  assert.match(data.settings.keyHint, /^••••/);
  assert.equal(JSON.stringify(data.queue).indexOf('AIza'), -1);
  assert.deepEqual({ ...data.queue.summary }, { pending: 2, running: 0, ready: 1, error: 1 });
  assert.deepEqual({ ...data.questions.summary }, { pending: 1, approved: 2, rejected: 1, total: 4 });
  const seededError = data.queue.items.find((j) => j.jobId === 'j-vid-0004');
  assert.match(seededError.error, /زیرنویس پیدا نشد/);

  // فقط سوال‌های تأییدشده در آزمون‌اند؛ در انتظار و ردشده نه
  const quiz0 = api.getQuiz('i-mlm-script');
  assert.equal(quiz0.questions.length, 2);
  assert.equal(quiz0.passScore, 70);
  const quiz0Text = JSON.stringify(quiz0);
  assert.equal(quiz0Text.indexOf('کدام جمله در معرفی مدل شبکه بازاریابی'), -1, 'سوال در انتظار در آزمون نیست');
  assert.equal(quiz0Text.indexOf('در پایان هر تماس چه چیزی'), -1, 'سوال ردشده در آزمون نیست');
  assert.equal('answer' in quiz0.questions[0], false);

  // پردازش دو کار در انتظار صف نمونه: هر بار فقط یک کار
  const r1 = api.runAiQueueNow();
  assert.equal(r1.processed, true);
  assert.equal(r1.status, 'ready');
  assert.equal(r1.jobId, 'j-acc-0002');
  assert.equal(r1.count, 3);
  const r2 = api.runAiQueueNow();
  assert.equal(r2.status, 'ready');
  assert.equal(r2.jobId, 'j-acc-0003');
  assert.equal(r2.count, 4);
  const qAfter = api.getAiData().questions;
  assert.equal(qAfter.summary.pending, 1 + 3 + 4);
  assert.equal(api.runAiQueueNow().reason, 'empty');

  // کار خطا: ویدیو بدون زیرنویس پیام روشن می‌دهد و سوالی اضافه نمی‌شود
  api.enqueueQuestionJob({ itemId: 'i-mlm-video', count: 2 });
  const beforeBad = api.getAiData().questions.summary.total;
  const rBad = api.runAiQueueNow();
  assert.equal(rBad.processed, true);
  assert.equal(rBad.status, 'error');
  assert.match(rBad.error, /زیرنویس پیدا نشد/);
  assert.equal(api.getAiData().questions.summary.total, beforeBad);

  // کار جدید برای درس دارای آزمون هوش مصنوعی + جلوگیری از کار تکراری + تلاش دوباره
  const queued = api.enqueueQuestionJob({ itemId: 'i-mlm-script', count: 2 });
  assert.equal(queued.job.status, 'pending');
  assert.throws(() => api.enqueueQuestionJob({ itemId: 'i-mlm-script', count: 2 }), /از قبل یک کار/);
  assert.throws(() => api.enqueueQuestionJob({ itemId: 'i-mlm-script', count: 0 }), /تعداد سوال/);
  const failedJob = api.getAiData().queue.items.find((j) => j.status === 'error' && j.itemId === 'i-mlm-video');
  assert.equal(api.retryQuestionJob(failedJob.jobId).job.status, 'pending');
  assert.throws(() => api.retryQuestionJob('j-missing'), /پیدا نشد/);
  // پردازش به ترتیب زمان درخواست: ابتدا کار تلاش‌دوباره‌شده ویدیو (خطا)، بعد کار درس
  assert.equal(api.runAiQueueNow().status, 'error');
  const rGood = api.runAiQueueNow();
  assert.equal(rGood.status, 'ready');
  assert.equal(rGood.count, 2);
  const pendingNew = api.getAiData().questions.items.filter((q) => q.jobId === queued.job.jobId);
  assert.equal(pendingNew.length, 2);
  assert.equal(pendingNew.every((q) => q.status === 'pending_review'), true);
  assert.match(pendingNew[0].source, /^دفترچه سناریو تماس\.pdf — بخش /);

  // قبل از تأیید: هنوز همان ۲ سوال قبلی در آزمون است
  assert.equal(api.getQuiz('i-mlm-script').questions.length, 2);

  // تأیید یکی از سوال‌های جدید: در آزمون می‌آید
  const oneId = pendingNew[0].questionId;
  const oldText = pendingNew[0].question;
  const ap = api.reviewQuestions({ ids: [oneId], action: 'approve' });
  assert.equal(ap.updated, 1);
  assert.equal(ap.status, 'approved');
  const quiz1 = api.getQuiz('i-mlm-script');
  assert.equal(quiz1.questions.length, 3);
  assert.ok(quiz1.questions.some((q) => q.q === pendingNew[0].question));
  const approvedRow = api.getAiData().questions.items.find((q) => q.questionId === oneId);
  assert.equal(approvedRow.approvedBy, 'hadi');
  assert.ok(approvedRow.approvedAt);

  // رد سوال دیگر: در آزمون نمی‌آید
  assert.equal(api.reviewQuestions({ ids: [pendingNew[1].questionId], action: 'reject' }).updated, 1);
  assert.equal(api.getQuiz('i-mlm-script').questions.length, 3);
  assert.equal(JSON.stringify(api.getQuiz('i-mlm-script')).indexOf(pendingNew[1].question), -1);

  // ویرایش سوال تأییدشده: اعتبارسنجی و اعمال فوری در آزمون
  const edit = {
    questionId: oneId, question: 'سوال ویرایش‌شده در پیش‌نمایش؟',
    options: ['گزینه یک', 'گزینه دو', 'گزینه سه', 'گزینه چهار'], answerIndex: 2,
    explanation: 'توضیح ویرایش‌شده', source: 'دفترچه سناریو تماس.pdf — بخش ۹'
  };
  assert.throws(() => api.saveQuestionEdit({ ...edit, options: ['یک', 'دو', 'سه'] }), /دقیقاً ۴ گزینه/);
  assert.throws(() => api.saveQuestionEdit({ ...edit, answerIndex: 7 }), /گزینه درست/);
  assert.throws(() => api.saveQuestionEdit({ ...edit, source: '' }), /منبع سوال/);
  assert.throws(() => api.saveQuestionEdit({ ...edit, options: ['یک', 'یک', 'سه', 'چهار'] }), /تکراری/);
  assert.equal(api.saveQuestionEdit(edit).ok, true);
  const quiz2 = api.getQuiz('i-mlm-script');
  const editedQ = quiz2.questions.find((q) => q.q === edit.question);
  assert.ok(editedQ);
  assert.deepEqual([...editedQ.options].sort(), edit.options.slice().sort());
  assert.equal(JSON.stringify(api.getQuiz('i-mlm-script')).indexOf(oldText), -1);
  const correctByQ = {
    'در تماس اول با مشتری جدید، بهترین شروع چیست؟': 'معرفی کوتاه خود و گفتن دلیل تماس',
    'وقتی مشتری می‌گوید فعلاً وقت ندارد، چه کاری درست است؟': 'تعیین زمان تماس بعدی',
    [edit.question]: 'گزینه سه'
  };
  const subAnswers = quiz2.questions.map((q) => q.options.indexOf(correctByQ[q.q]));
  const sub = api.submitQuiz('i-mlm-script', subAnswers, quiz2.sessionId);
  assert.equal(sub.total, 3);
  assert.equal(sub.correct, 3);
  assert.equal(sub.passed, true);

  // لغو تأیید: سوال از آزمون می‌رود
  assert.equal(api.reviewQuestions({ ids: [oneId], action: 'pending' }).updated, 1);
  assert.equal(api.getQuiz('i-mlm-script').questions.length, 2);

  // تأیید گروهی چند سوال
  const bulkIds = api.getAiData().questions.items.filter((q) => q.status === 'pending_review').slice(0, 3).map((q) => q.questionId);
  assert.equal(bulkIds.length, 3);
  assert.equal(api.reviewQuestions({ ids: bulkIds, action: 'approve' }).updated, 3);
  assert.equal(api.reviewQuestions({ ids: bulkIds, action: 'approve' }).updated, 3);
  assert.throws(() => api.reviewQuestions({ ids: ['q-none'], action: 'approve' }), /پیدا نشد/);
  assert.throws(() => api.reviewQuestions({ ids: [], action: 'approve' }), /حداقل یک سوال/);

  // تنظیمات: کلید نامعتبر، مدل نامعتبر، ذخیره کلید و حذف کلید
  assert.throws(() => api.saveAiSettings({ apiKey: 'short' }), /کلید Gemini معتبر نیست/);
  assert.throws(() => api.saveAiSettings({ model: 'bad-model' }), /مدل انتخاب‌شده/);
  const saved = api.saveAiSettings({ apiKey: 'AIzaSyPreviewOnlyKey_1234567890', model: 'gemini-3.8-flash' });
  assert.equal(saved.settings.hasKey, true);
  assert.equal(saved.settings.keyHint.endsWith('7890'), true);
  assert.equal(saved.settings.model, 'gemini-3.8-flash');
  assert.equal(JSON.stringify(saved).indexOf('AIzaSyPreviewOnlyKey'), -1);
  const cleared = api.saveAiSettings({ clearKey: true });
  assert.equal(cleared.settings.hasKey, false);
  assert.equal(cleared.settings.keyHint, '');
  assert.throws(() => api.enqueueQuestionJob({ itemId: 'i-mlm-script', count: 1 }), /کلید Gemini ثبت نشده/);
  assert.throws(() => api.runAiQueueNow(), /کلید Gemini ثبت نشده/);
  assert.equal(api.installAiTrigger().settings.triggerInstalled, true);
});

test('پیش‌نمایش: هوش مصنوعی فقط برای مدیر است و سوال تأییدنشده در آزمون کارشناس نمی‌آید', () => {
  const { api } = loadMock('learner');
  assert.throws(() => api.getAiData(), /دسترسی/);
  assert.throws(() => api.saveAiSettings({ apiKey: 'x' }), /دسترسی/);
  assert.throws(() => api.enqueueQuestionJob({ itemId: 'i-mlm-script', count: 1 }), /دسترسی/);
  assert.throws(() => api.runAiQueueNow(), /دسترسی/);
  assert.throws(() => api.reviewQuestions({ ids: ['q-mlm-0003'], action: 'approve' }), /دسترسی/);
  assert.throws(() => api.saveQuestionEdit({ questionId: 'q-mlm-0003' }), /دسترسی/);
  assert.throws(() => api.installAiTrigger(), /دسترسی/);
  const quiz = api.getQuiz('i-mlm-script');
  assert.equal(quiz.questions.length, 2, 'فقط دو سوال تأییدشده');
  assert.equal(JSON.stringify(quiz).indexOf('کدام جمله در معرفی مدل شبکه بازاریابی'), -1);
  assert.equal(JSON.stringify(quiz).indexOf('در پایان هر تماس چه چیزی'), -1);
  // آزمون هوش مصنوعی در فهرست آزمون‌های کارشناس می‌آید
  const prog = api.getMyProgress();
  assert.ok(prog.quizzes.some((q) => q.itemId === 'i-mlm-script' && q.passScore === 70));
  // مدیر تیم هم دسترسی به هوش مصنوعی ندارد
  const mgr = loadMock('team_manager').api;
  assert.throws(() => mgr.getAiData(), /دسترسی/);
});

test('پیش‌نمایش: بخش دیده‌نشده، قفل آزمون، باز کردن بخش، سوال بدون منبع و نمای مدیر', () => {
  // کارشناس سارا: یک مورد در انتظار روی i-acc-product دارد
  const sara = loadMock('learner').api;
  const home = sara.getHome();
  assert.equal(home.gaps.pendingCount, 1);
  assert.equal(home.gaps.pending[0].gapId, 'gap-sara-0001');
  assert.match(home.gaps.pending[0].section, /بخش/);
  assert.match(home.gaps.pending[0].source, /معرفی محصولات/);
  assert.ok(sara.getMyProgress().gaps.viewed.some((g) => g.gapId === 'gap-sara-0002'));
  assert.throws(() => sara.getQuiz('i-acc-product'), /بخش/);
  assert.throws(() => sara.submitQuiz('i-acc-product', [0, 0, 0]), /بخش/);
  assert.equal(sara.getQuiz('i-acc-welcome').questions.length, 4, 'آزمون درس دیگر آزاد است');

  // باز کردن بخش دارای منبع: قفل باز می‌شود
  const opened = sara.openLessonGap('gap-sara-0001');
  assert.equal(opened.unlocked, true);
  assert.equal(opened.needsConfirm, false);
  assert.equal(opened.gap.status, 'viewed');
  assert.equal(sara.getQuiz('i-acc-product').questions.length, 3);

  // پاسخ غلط به سوال بدون منبع
  const wrong = sara.submitQuiz('i-acc-product', [0, 0, 1]);
  assert.equal(wrong.gaps.length, 1);
  const noSrc = wrong.gaps[0];
  assert.equal(noSrc.hasSource, false);
  assert.match(noSrc.guide.note, /راهنمای بخش موجود نیست/);
  assert.throws(() => sara.getQuiz('i-acc-product'), /دیده‌شده/);
  assert.throws(() => sara.markLessonGapViewed(noSrc.gapId), /ابتدا فایل درس را باز کنید/);
  const o2 = sara.openLessonGap(noSrc.gapId);
  assert.equal(o2.needsConfirm, true);
  assert.equal(o2.unlocked, false);
  assert.throws(() => sara.getQuiz('i-acc-product'), /دیده‌شده/);
  assert.equal(sara.markLessonGapViewed(noSrc.gapId).gap.status, 'viewed');
  assert.equal(sara.getQuiz('i-acc-product').questions.length, 3);
  assert.throws(() => sara.getLessonGapsAdmin(), /دسترسی/);
  assert.throws(() => sara.resolveLessonGap('gap-ali-0001'), /دسترسی/);

  // مدیر: شمارش به تفکیک تیم و کارشناس و علامت دستی با ثبت نام مدیر
  const admin = loadMock('admin').api;
  const gv = admin.getLessonGapsAdmin();
  assert.equal(gv.canResolve, true);
  assert.equal(gv.byTeam.length, 4);
  assert.ok(gv.totals.pending >= 4);
  assert.ok(gv.byUser.some((u) => u.email === 'ali@bimebazar.com' && u.pending >= 1));
  assert.ok(gv.items[0].status === 'pending');
  const target = gv.items.find((g) => g.gapId === 'gap-ali-0001');
  assert.ok(target);
  const resolved = admin.resolveLessonGap('gap-ali-0001');
  assert.equal(resolved.gap.status, 'viewed');
  assert.equal(resolved.gap.resolvedBy, 'hadi');
  assert.equal(resolved.gap.resolvedByName, 'هادی آقایی');
  assert.ok(admin.getLessonGapsAdmin({ status: 'viewed' }).items.some((g) => g.gapId === 'gap-ali-0001'));
  assert.equal(admin.getLessonGapsAdmin({ status: 'pending' }).items.some((g) => g.gapId === 'gap-ali-0001'), false);

  // مدیر تیم فقط تیم‌های خودش را می‌بیند و نمی‌تواند دستی دیده‌شده کند
  const mgr = loadMock('team_manager').api;
  const mv = mgr.getLessonGapsAdmin();
  assert.equal(mv.canResolve, false);
  assert.ok(mv.byTeam.every((t) => ['account', 'mlm'].includes(t.key)));
  assert.ok(mv.items.every((g) => ['account', 'mlm'].includes(g.teamKey)));
  assert.throws(() => mgr.getLessonGapsAdmin({ teamKey: 'bnpl' }), /دسترسی/);
  assert.throws(() => mgr.resolveLessonGap('gap-reza-0001'), /دسترسی/);
});

test('پیش‌نمایش مرحله ۹: آزمون کلی، سقف ۱۰، نوتیفیکیشن، تاریخچه و بررسی تیم', () => {
  const saraWorld = loadMock('learner');
  const raw = saraWorld.raw;
  const sara = saraWorld.api;
  const tokenOf = (u, p) => raw.doLogin(u, p).token;
  const adminToken = tokenOf('hadi', 'Admin@123');
  const mgrToken = tokenOf('maryam', 'Manager@123');
  const as = (token) => new Proxy({}, { get(_, prop) { if (typeof raw[prop] !== 'function') return raw[prop]; return (...args) => raw[prop](token, ...args); } });
  const admin = as(adminToken);
  const mgr = as(mgrToken);
  const ad = admin.getAdminData();
  assert.ok(ad.approvedQuestions.length >= 2);
  assert.ok(ad.globalExams.length >= 1);
  const eleven = Array.from({ length: 11 }, (_, i) => ({ q: 's' + i, options: ['a', 'b'], answer: 0 }));
  assert.throws(() => admin.saveQuiz({ itemId: 'i-acc-welcome', itemName: 'x', questions: eleven }), /حداکثر ۱۰ سوال/);
  assert.throws(() => admin.saveGlobalExam({ title: 'x', questionIds: Array.from({ length: 11 }, (_, i) => 'q' + i), startAt: new Date().toISOString(), endAt: new Date(Date.now() + 3600000).toISOString() }), /حداکثر ۱۰ سوال/);
  const now = Date.now();
  const saved = admin.saveGlobalExam({
    title: 'آزمون کلی تست', questionIds: [ad.approvedQuestions[0].questionId, ad.approvedQuestions[1].questionId],
    passScore: 70, startAt: new Date(now - 3600000).toISOString(), endAt: new Date(now + 86400000).toISOString(),
    teamKeys: ['account', 'mlm'], active: true
  });
  assert.equal(saved.ok, true);
  assert.ok(saved.notified >= 2);
  const home = sara.getHome();
  assert.ok(home.globalExams.some((e) => e.examId === saved.examId && e.status === 'active'));
  assert.ok(home.notifications.unread >= 1);
  const gq = sara.getGlobalExam(saved.examId);
  assert.equal(gq.questions.length, 2);
  assert.equal(gq.questions[0].answer, undefined);
  const res = sara.submitGlobalExam(saved.examId, [0, 1]);
  assert.equal(res.score, 100);
  assert.ok(sara.getMyProgress().history.some((h) => h.examType === 'global' && h.examId === saved.examId));
  const notes = sara.getNotifications();
  assert.ok(notes.items.some((n) => n.type === 'global_exam' && n.refId === saved.examId));
  const unread = notes.unread;
  assert.equal(sara.markNotificationRead(notes.items[0].id).unread, unread - 1);
  assert.equal(sara.markAllNotificationsRead().unread, 0);
  const sent = admin.sendNotification({ title: 'پیام مدیر', body: 'متن تست', teamKeys: ['mlm'] });
  assert.ok(sent.sent >= 2);
  const docs = admin.getExamHistory({});
  assert.ok(docs.rows.some((r) => r.examType === 'lesson'));
  assert.ok(docs.rows.some((r) => r.examType === 'global'));
  assert.ok(docs.periods.length >= 1);
  assert.ok(docs.experts.length >= 1);
  const exp = admin.exportExamHistory({ teamKey: 'mlm' });
  assert.ok(exp.sheets.length >= 4);
  assert.throws(() => sara.getExamHistory({}), /دسترسی/);
  const first = mgr.getTeamReview('account');
  assert.equal(first.job === null || first.job.teamKey === 'account', true);
  const enq = mgr.enqueueTeamReview('account');
  assert.equal(enq.job.teamKey, 'account');
  assert.equal(mgr.enqueueTeamReview('account').job.reviewId, enq.job.reviewId);
  let run = null;
  for (let i = 0; i < 12; i++) {
    run = admin.runAiQueueNow();
    if (run && run.type === 'team_review') break;
  }
  assert.equal(run.type, 'team_review');
  assert.equal(run.status, 'ready');
  assert.equal(mgr.enqueueTeamReview('account').cached, true);
  assert.throws(() => mgr.enqueueTeamReview('bnpl'), /اجازه/);
});


test('پیش‌نمایش: بسته مدیریت فقط برای مدیر در bootstrap می‌آید و getAdminBundle برای مدیر تیم و مدیر باز است', () => {
  const admin = loadMock('admin');
  const bootA = admin.api.getBootstrap();
  assert.match(bootA.adminHtml, /function loadAdmin/);
  assert.match(bootA.adminHtml, /function bindAdminEvents/);
  assert.doesNotMatch(bootA.adminHtml, /function bootAuth/);
  assert.match(admin.api.getAdminBundle().html, /function loadReports/);
  assert.equal(loadMock('learner').api.getBootstrap().adminHtml, undefined);
  assert.equal(loadMock('team_manager').api.getBootstrap().adminHtml, undefined);
  assert.match(loadMock('team_manager').api.getAdminBundle().html, /function loadReports/);
  assert.throws(() => loadMock('learner').api.getAdminBundle(), /دسترسی/);
});

test('پیش‌نمایش مرحله ۱۰: تیم‌های پویا، شیت فعال و درس‌های بی‌آزمون', () => {
  const { api } = loadMock('admin');
  const admin = api.getAdminData();
  assert.equal(admin.teams.length, 4);
  assert.equal(admin.sheetInfo.ready, true);
  assert.equal(admin.sheetInfo.id, 'mock-sheet-001');
  assert.match(admin.sheetInfo.url, /docs\.google\.com\/spreadsheets/);

  const made = api.saveTeam({ name: 'لایف', key: 'life', aliases: 'Life، لایف', color: 'green', icon: '♥' });
  assert.equal(made.ok, true);
  assert.equal(made.team.key, 'life');
  assert.ok(made.team.folderId);
  assert.throws(() => api.saveTeam({ name: 'بد', key: 'Bad!' }), /کلید تیم/);
  assert.throws(() => api.saveTeam({ name: 'تکراری', key: 'account' }), /قبلاً استفاده/);

  const u = api.saveUser({ username: 'leila', fullName: 'لیلا', role: 'learner', teams: ['life'], password: 'Pass@1234' });
  assert.equal(u.user.teams.includes('life'), true);
  const csv = 'نام کامل,یوزرنیم,پسورد,نقش,تیم‌ها\nعلی,ali1,,کارشناس,لایف\nمحمد,mo1,,کارشناس,life\nزهرا,z1,,کارشناس,ناموجود\n';
  const preview = api.previewUserImport({ csvText: csv });
  assert.equal(preview.validCount, 2);
  assert.equal(preview.errorCount, 1);
  const imported = api.importUsers({ csvText: csv });
  assert.equal(imported.createdCount, 2);
  assert.equal(api.listUsers({ team: 'life' }).users.some((x) => x.username === 'leila'), true);
  const lib = api.getLibraryPage('', '', '', 'all', 'life');
  assert.equal(lib.items.length, 0);
  const up = api.uploadContent({ teamKey: 'life', name: 'راهنمای لایف.pdf', mimeType: 'application/pdf', dataBase64: 'aGVsbG8=' });
  assert.equal(api.getTeamContent('life').items.length, 1);
  assert.equal(api.savePath({ teamKey: 'life', items: [{ itemId: up.id, title: 'راهنما', required: true }] }).ok, true);
  assert.equal(api.getTeamPath('life').items.length, 1);

  const renamed = api.saveTeam({ originalKey: 'life', key: 'life', name: 'لایف پلاس', icon: '★' });
  assert.equal(renamed.team.name, 'لایف پلاس');
  assert.equal(renamed.team.folderId, made.team.folderId);
  const changed = api.saveTeam({ originalKey: 'life', key: 'lifeplus', name: 'لایف پلاس' });
  assert.equal(changed.team.key, 'lifeplus');
  assert.equal(changed.team.folderId, made.team.folderId);
  assert.equal(api.getTeamContent('lifeplus').items.length, 1);
  assert.equal(api.listUsers({ team: 'lifeplus' }).users.some((x) => x.username === 'leila'), true);
  assert.equal(api.getTeamPath('lifeplus').items.length, 1);
  assert.equal(api.deleteTeam('lifeplus').ok, true);
  assert.equal(api.getAdminData().teams.some((t) => t.key === 'lifeplus'), false);

  // درس‌های بی‌آزمون و صف گروهی
  const ai = api.getAiData();
  assert.ok(ai.missing.items.length >= 1);
  assert.equal(ai.missing.summary.missing, ai.missing.items.length);
  const missingApi = api.getMissingQuizLessons();
  assert.equal(missingApi.missing.summary.missing, ai.missing.items.length);
  const first = ai.missing.items.find((x) => !x.jobStatus);
  assert.ok(first, 'حداقل یک درس بدون کار فعال');
  const sel = api.enqueueMissingQuizJobs({ itemIds: [first.itemId], count: 2 });
  assert.equal(sel.queued, 1);
  const afterSel = api.getAiData().missing.items.find((x) => x.itemId === first.itemId);
  assert.equal(afterSel.jobStatus, 'pending');
  const all = api.enqueueMissingQuizJobs({ all: true, count: 2 });
  assert.ok(all.queued >= 1);
  assert.ok(all.skipped.length >= 1);
  assert.throws(() => api.enqueueMissingQuizJobs({ itemIds: [], count: 2 }), /هیچ درسی/);
  assert.throws(() => api.enqueueMissingQuizJobs({ all: true, count: 0 }), /تعداد سوال/);
  api.saveAiSettings({ clearKey: true });
  assert.throws(() => api.enqueueMissingQuizJobs({ all: true, count: 2 }), /کلید Gemini ثبت نشده/);
  const learner = loadMock('learner').api;
  assert.throws(() => learner.getMissingQuizLessons(), /دسترسی/);
  assert.throws(() => learner.enqueueMissingQuizJobs({ all: true, count: 2 }), /دسترسی/);
});

test('پیش‌نمایش مرحله ۱۱: نام واقعی درس‌ها، وضعیت درس‌های کارشناس، گزارش ثابت و اشتراک‌دار', () => {
  const learner = loadMock('learner');
  const prog = learner.api.getMyProgress();
  assert.ok(prog.lessons.length >= 1);
  assert.ok(prog.path.every((p) => p.title && p.title !== 'محتوای آموزشی'));
  assert.ok(prog.lessons.every((l) => l.title && l.title !== 'محتوای آموزشی'));
  const welcome = prog.lessons.find((l) => l.itemId === 'i-acc-welcome');
  assert.equal(welcome.title, 'خوش‌آمدگویی و آشنایی با شرکای بیمه بازار.pdf');
  assert.equal(welcome.attemptsCount, 3);
  assert.equal(welcome.bestScore, 100);
  assert.equal(welcome.lastScore, 100);
  assert.equal(welcome.lastPassed, true);
  assert.equal(welcome.lastStatus, 'passed');
  assert.ok(welcome.lastAttemptAt);
  const product = prog.lessons.find((l) => l.itemId === 'i-acc-product');
  assert.equal(product.title, 'معرفی محصولات شرکای بیمه بازار.pdf');
  assert.equal(product.attemptsCount, 1);
  assert.equal(product.lastPassed, false);
  assert.equal(product.lastStatus, 'failed');
  const home = learner.api.getHome();
  assert.ok(home.nextTasks.every((t) => t.title && t.title !== 'محتوای آموزشی'));
  assert.ok(home.path.some((t) => t.title === 'ویدیو معرفی سامانه.mp4'));

  const admin = loadMock('admin');
  const adminPath = admin.api.getTeamPath('account');
  assert.equal(adminPath.items[0].itemName, 'خوش‌آمدگویی و آشنایی با شرکای بیمه بازار.pdf');
  assert.ok(adminPath.items.every((x) => x.itemName !== 'محتوای آموزشی'));

  const wb1 = admin.api.exportReports({ teamKey: 'all', range: 'all' });
  const wb2 = admin.api.exportReports({ teamKey: 'all', range: 'all' });
  assert.equal(wb1.name, 'گزارش آکادمی');
  assert.equal(wb1.shared, true);
  assert.equal(wb1.shareWarning, '');
  assert.equal(wb1.reused, false);
  assert.equal(wb2.reused, true);
  assert.equal(wb1.id, wb2.id);
  assert.equal(wb1.url, wb2.url);
  const exp1 = admin.api.exportReports({ userId: 'u-sara' });
  const exp2 = admin.api.exportReports({ userId: 'u-sara' });
  assert.equal(exp1.name, 'گزارش کارشناس sara');
  assert.equal(exp1.id, exp2.id);
  assert.equal(exp2.reused, true);
  const hist1 = admin.api.exportExamHistory({ period: 'all' });
  const hist2 = admin.api.exportExamHistory({ period: 'all' });
  assert.equal(hist1.name, 'تاریخچه آزمون‌ها');
  assert.equal(hist1.id, hist2.id);
  assert.notEqual(hist1.id, wb1.id);

  const ai = admin.api.getAiData();
  assert.equal(ai.settings.triggerInstalled, true);
  assert.equal(ai.settings.triggerError, '');
  const installed = admin.api.installAiTrigger();
  assert.equal(installed.ok, true);
  assert.equal(installed.settings.triggerInstalled, true);
});

/* ---------------- مرحله ۱۲: آزمون منصفانه، رتبه‌بندی، ضعف‌های تیمی و یادآوری ---------------- */

function apiWithToken(raw, token) {
  return new Proxy({}, {
    get(_, prop) {
      const fn = raw[prop];
      if (typeof fn !== 'function') return fn;
      return (...args) => fn(token, ...args);
    }
  });
}

test('پیش‌نمایش: آزمون درس زمان‌دار و تصادفی با نشست، ثبت خودکار و نمره‌دهی درست', () => {
  const admin = loadMock('admin');
  const saved = admin.api.saveExamSettings({ timeLimitMinutes: 5, shuffleQuestions: true, shuffleOptions: true, allowBack: false });
  assert.equal(saved.settings.timeLimitMinutes, 5);
  assert.equal(saved.settings.allowBack, false);
  assert.match(codeOfText(() => admin.api.saveExamSettings({ timeLimitMinutes: 999 })), /بین ۰ تا ۱۸۰/);
  assert.equal(admin.api.getAdminData().examSettings.allowBack, false);

  const sara = apiWithToken(admin.raw, admin.raw.doLogin('sara', 'Learner@123').token);
  const correctText = {
    'هدف اصلی آکادمی یادگیری چیست؟': 'ثبت و پیگیری مسیر یادگیری',
    'برای ثبت نتیجه آزمون چه چیزی لازم است؟': 'ارسال پاسخ‌ها',
    'اگر در آزمون قبول نشوید چه می‌توانید بکنید؟': 'دوباره تلاش کنید',
    'پیشرفت شما در بخش «پیشرفت من» بر اساس چه چیزی است؟': 'تلاش‌های ثبت‌شده آزمون'
  };
  const orders = {};
  let qz = null;
  for (let i = 0; i < 10; i++) {
    const one = sara.getQuiz('i-acc-welcome');
    assert.ok(one.sessionId, 'نشست آزمون ساخته نشد');
    assert.equal(one.allowBack, false);
    assert.equal(one.untimed, false);
    assert.equal(one.timeLimitMinutes, 5);
    assert.ok(Date.parse(one.deadline) > Date.now() + 4 * 60000);
    one.questions.forEach((q) => {
      assert.equal(Object.prototype.hasOwnProperty.call(q, 'answer'), false, 'پاسخ درست لو رفت');
      assert.ok(correctText[q.q], 'سوال ناشناخته: ' + q.q);
      assert.ok(q.options.indexOf(correctText[q.q]) !== -1, 'گزینه درست در گزینه‌ها نیست');
    });
    orders[one.questions.map((q) => q.q).join('|')] = true;
    qz = one;
  }
  assert.ok(Object.keys(orders).length > 1, 'ترتیب سوال‌ها در پیش‌نمایش تصادفی نیست');
  const answers = qz.questions.map((q) => q.options.indexOf(correctText[q.q]));
  const res = sara.submitQuiz('i-acc-welcome', answers, qz.sessionId);
  assert.equal(res.score, 100);
  assert.equal(res.passed, true);
  assert.equal(res.review.length, 4);
  res.review.forEach((r, i) => {
    assert.equal(r.q, qz.questions[i].q);
    assert.equal(r.chosen, answers[i]);
  });
  assert.match(codeOfText(() => sara.submitQuiz('i-acc-welcome', answers, qz.sessionId)), /منقضی/);

  // همه پاسخ‌ها غلط: نمره صفر، کارت Gaps برای هر سوال و قفل شدن آزمون
  const qz2 = sara.getQuiz('i-acc-welcome');
  const wrong = qz2.questions.map((q) => (q.options.indexOf(correctText[q.q]) + 1) % q.options.length);
  const failed = sara.submitQuiz('i-acc-welcome', wrong, qz2.sessionId);
  assert.equal(failed.score, 0);
  assert.equal(failed.passed, false);
  assert.equal(failed.gaps.length, 4);
  failed.review.forEach((r, i) => {
    const orig = res.review.find((x) => x.q === r.q);
    assert.equal(r.options[r.correct], orig.options[orig.chosen], 'متن پاسخ درست در ترتیب تصادفی جابه‌جا شده');
    assert.notEqual(r.chosen, r.correct);
    assert.ok(r.gapId, 'کارت Gap برای پاسخ غلط نیست');
  });
  assert.match(codeOfText(() => sara.getQuiz('i-acc-welcome')), /بخش|قبلی|Gaps|ضعف|بازبینی|پاسخ/);

  // آزمون کلی هم با نشست و قوانین زمان‌دار کار می‌کند (آزمون آماده پیش‌نمایش)
  const admin2 = loadMock('admin');
  admin2.api.saveExamSettings({ timeLimitMinutes: 3, shuffleQuestions: true, shuffleOptions: true, allowBack: false });
  const sara2 = apiWithToken(admin2.raw, admin2.raw.doLogin('sara', 'Learner@123').token);
  const exams = admin2.api.getGlobalExamAdmin().exams;
  const active = exams.find((e) => e.active) || exams[0];
  assert.ok(active, 'آزمون کلی نمونه در پیش‌نمایش نیست');
  const g = sara2.getGlobalExam(active.examId);
  assert.ok(g.sessionId);
  assert.equal(g.timeLimitMinutes, 3);
  assert.equal(g.allowBack, false);
  assert.ok(g.questions.length > 0);
  g.questions.forEach((q) => assert.equal(Object.prototype.hasOwnProperty.call(q, 'answer'), false));
  const gAns = g.questions.map(() => 0);
  const gRes = sara2.submitGlobalExam(active.examId, gAns, g.sessionId);
  assert.equal(gRes.review.length, g.questions.length);
  assert.equal(typeof gRes.score, 'number');
  assert.match(codeOfText(() => sara2.submitGlobalExam(active.examId, gAns, g.sessionId)), /منقضی/);
});

function codeOfText(fn) {
  try { fn(); return null; } catch (e) { return e.message; }
}

test('پیش‌نمایش: رتبه‌بندی و ضعف‌های تیمی با نقش‌ها، فیلتر تیم و جزئیات کامل', () => {
  const admin = loadMock('admin');
  const board = admin.api.getLeaderboard();
  assert.equal(board.mode, 'table');
  assert.ok(board.rows.length >= 3);
  assert.ok(board.teams.length >= 2);
  assert.ok(board.rows[0].progress >= 0 && board.rows[0].avgScore >= 0);
  for (let i = 1; i < board.rows.length; i++) assert.ok(board.rows[i - 1].score >= board.rows[i].score);
  assert.ok(board.teamOptions.length >= 2);
  const teamKey = board.teamOptions[0].key;
  const filtered = admin.api.getLeaderboard({ teamKey });
  assert.equal(filtered.selectedTeam, teamKey);
  assert.ok(filtered.rows.length > 0 && filtered.rows.every((r) => r.teamKeys.indexOf(teamKey) !== -1));
  assert.equal(filtered.teams.length, 1);
  assert.match(codeOfText(() => admin.api.getLeaderboard({ teamKey: 'nope' })), /دسترسی/);

  const gaps = admin.api.getTeamGaps();
  assert.ok(gaps.summary.experts >= 3);
  assert.ok(gaps.summary.teams >= 2);
  assert.ok(gaps.teams.length >= 2);
  assert.ok(gaps.lessons.length > 0, 'فهرست درس‌های ضعیف خالی است');
  assert.ok(gaps.experts.length > 0, 'فهرست کارشناسان ضعیف خالی است');
  const sara = gaps.experts.find((e) => e.username === 'sara');
  if (sara) {
    assert.ok(sara.lessons.length > 0);
    assert.ok(sara.lessons.every((l) => typeof l.status === 'string' && typeof l.title === 'string'));
  }
  const weak = gaps.lessons[0];
  assert.ok(Array.isArray(weak.weakExperts));
  const gapsFiltered = admin.api.getTeamGaps({ teamKey });
  assert.equal(gapsFiltered.selectedTeam, teamKey);
  assert.ok(gapsFiltered.teams.length === 1 && gapsFiltered.teams[0].key === teamKey);
  assert.ok(gapsFiltered.lessons.every((l) => l.teamKey === teamKey));
  assert.ok(gapsFiltered.experts.every((e) => e.teamKeys.indexOf(teamKey) !== -1));
  assert.match(codeOfText(() => admin.api.getTeamGaps({ teamKey: 'nope' })), /دسترسی/);

  // مدیر تیم: فقط تیم‌های مجاز
  const mgr = loadMock('team_manager');
  const mBoard = mgr.api.getLeaderboard();
  assert.equal(mBoard.mode, 'table');
  assert.ok(mBoard.teamOptions.length >= 1);
  const badTeam = mBoard.teamOptions.some((t) => t.key === 'telesales') ? 'nope' : 'telesales';
  assert.match(codeOfText(() => mgr.api.getLeaderboard({ teamKey: badTeam })), /دسترسی/);
  const mGaps = mgr.api.getTeamGaps();
  assert.ok(mGaps.teams.length >= 1);
  assert.match(codeOfText(() => mgr.api.getTeamGaps({ teamKey: badTeam })), /دسترسی/);

  // کارشناس: پنجره رتبه خودش و بدون فیلتر تیم
  const learner = loadMock('learner');
  const lBoard = learner.api.getLeaderboard();
  assert.equal(lBoard.mode, 'window');
  assert.ok(lBoard.me, 'رتبه کارشناس برنگشت');
  assert.ok(lBoard.rows.length <= 5, 'برای کارشناس بیش از ۵ ردیف برگشت');
  assert.ok(lBoard.rows.some((r) => r.isMe && r.username === lBoard.me.username));
  assert.match(codeOfText(() => learner.api.getLeaderboard({ teamKey: teamKey })), /فقط رتبه خود/);
  assert.match(codeOfText(() => learner.api.getTeamGaps()), /دسترسی/);
});

test('پیش‌نمایش: یادآوری خودکار درس‌ها، ضدتکرار، خوانده‌شدن و روشن/خاموش', () => {
  const admin = loadMock('admin');
  const before = admin.api.getAiData().reminders;
  assert.ok(before.settings);
  assert.equal(before.settings.maxPerRun, 100);
  assert.match(codeOfText(() => admin.api.saveReminderSettings({ intervalDays: 0 })), /بین ۱ تا ۳۰/);

  const off = admin.api.saveReminderSettings({ enabled: false });
  assert.equal(off.settings.enabled, false);
  const runOff = admin.api.runLessonRemindersNow();
  assert.equal(runOff.sent, 0);
  assert.equal(runOff.reason, 'disabled');

  const on = admin.api.saveReminderSettings({ enabled: true, intervalDays: 2, useGemini: false });
  assert.equal(on.settings.enabled, true);
  assert.equal(on.settings.intervalDays, 2);
  const run1 = admin.api.runLessonRemindersNow();
  assert.equal(run1.ok, true);
  assert.ok(run1.sent > 0, 'یادآوری‌ای ساخته نشد');
  assert.equal(run1.geminiUsed, 0);
  const countAfter = admin.api.getAiData().reminders.totalHistory;
  assert.ok(countAfter >= run1.sent);
  const hist = admin.api.getAiData().reminders.history.filter((h) => h.createdBy === 'system' || String(h.type).indexOf('reminder_') === 0);
  assert.ok(hist.length >= run1.sent);
  assert.ok(hist.every((h) => h.reasonLabel && h.title.indexOf('یادآوری درس: ') === 0 && h.body.indexOf('تمامش کن') !== -1));

  const run2 = admin.api.runLessonRemindersNow();
  assert.equal(run2.sent, 0);
  assert.equal(run2.skippedRepeat, run1.candidates);
  assert.equal(admin.api.getAiData().reminders.totalHistory, countAfter);
  assert.match(run2.message, /ضدتکرار|قبلاً/);

  const install = admin.api.installReminderTrigger();
  assert.equal(install.ok, true);
  assert.equal(install.reminders.triggerInstalled, true);
  assert.equal(admin.api.getAiData().reminders.triggerInstalled, true);

  // کارشناس یادآوری‌ها را در نوتیفیکیشن می‌بیند و خواندن ثبت می‌شود
  const saraToken = admin.raw.doLogin('sara', 'Learner@123').token;
  const saraApi = apiWithToken(admin.raw, saraToken);
  const list = saraApi.getNotifications();
  const remItems = list.items.filter((n) => String(n.type).indexOf('reminder_') === 0);
  assert.ok(remItems.length > 0, 'یادآوری در نوتیفیکیشن کارشناس نیست');
  assert.ok(remItems.every((n) => n.title.indexOf('یادآوری درس: ') === 0 && /^سلام /.test(n.body)));
  const target = remItems.find((n) => !n.read);
  if (target) {
    const unreadBefore = saraApi.getNotifications().unread;
    saraApi.markNotificationRead(target.id);
    const afterList = saraApi.getNotifications();
    assert.equal(afterList.items.find((n) => n.id === target.id).read, true);
    assert.equal(afterList.unread, unreadBefore - 1);
    const adminToken = admin.raw.doLogin('hadi', 'Admin@123').token;
    const adminApi = apiWithToken(admin.raw, adminToken);
    const h = adminApi.getAiData().reminders.history.find((x) => x.id === target.id);
    if (h) assert.equal(h.read, true);
  }
});
