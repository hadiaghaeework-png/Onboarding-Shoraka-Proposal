/**
 * سرور دمو برای تست محلی «آکادمی یادگیری شرکا» (بدون Google).
 * کد واقعی سرور (Code.gs، Learning.gs، AdminServer.gs) و رابط واقعی (Index/Styles/App/Admin)
 * را روی شبیه‌ساز Apps Script اجرا می‌کند. includeها را مثل HtmlService فقط با
 * جای‌گذاری متن فایل انجام می‌دهد (بدون حذف یا اضافه کردن تگ script).
 *
 * اجرا: node tools/dev-server.js  (پورت‌های ۸۰۰۰ و ۳۰۰۰)
 * ورود نمونه: hadi / Admin@12345 (مدیر) | maryam / Manager@123 (مدیر تیم) | sara / Learner@123 (کارشناس)
 */
'use strict';
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { URL } = require('url');

const REPO = path.join(__dirname, '..');
const ACCESS_LOG = path.join(os.tmpdir(), 'academy-dev-access.log');
const { createEnv } = require(path.join(REPO, 'tests', 'apps-script-mock.js'));

/* ---------------- دنیای نمونه ---------------- */
const env = createEnv();
env.setup();
const drive = env.drive;
const A = 'acctFolder01';
const M = 'mlmFolder001';
const B = 'bnplFolder01';
const T = 'teleFolder01';
const AS = 'acctSub00001';

const PDF = 'application/pdf';
const MP4 = 'video/mp4';
const DOC = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLS = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function file(name, mime, parent, id, size) { drive.addFile(name, mime, parent, id, size || 1024); }
function folder(name, parent, id) { drive.addFolder(name, parent, id); }

// Account
file('خوش‌آمدگویی و آشنایی با شرکای بیمه بازار.pdf', PDF, AS, 'i-acc-welcome', 1843200);
file('معرفی محصولات شرکای بیمه بازار.pdf', PDF, A, 'acctFile0001', 3145728);
file('شیوه‌نامه پاسخگویی به مشتری.pdf', PDF, A, 'i-acc-policy', 921600);
file('ابزارهای روزانه کارشناس.xlsx', XLS, A, 'i-acc-tools', 512000);
file('پرسش‌های متداول مشتریان.pdf', PDF, A, 'i-acc-faq', 614400);
file('چک‌لیست شروع به کار.pdf', PDF, A, 'i-acc-check', 307200);
file('نمونه گزارش روزانه.xlsx', XLS, A, 'i-acc-report', 204800);
file('راهنمای ورود به حساب کاربری.docx', DOC, A, 'i-acc-login', 245760);
folder('جلسه اول: آشنایی', A, AS);
folder('محصولات و خدمات', A, 'f-acc-products');
// MLM
file('آشنایی با مدل شبکه بازاریابی.pdf', PDF, M, 'mlmFile00001', 2097152);
file('دفترچه سناریو تماس.pdf', PDF, M, 'i-mlm-script', 819200);
file('قالب گزارش هفتگی.xlsx', XLS, M, 'i-mlm-report', 153600);
file('ویدیو معرفی تیم.mp4', MP4, M, 'i-mlm-video', 20971520);
// BNPL
file('راهنمای خرید اقساطی.pdf', PDF, B, 'bnplFile00001', 1572864);
file('شرایط و ضوابط اعتباری.pdf', PDF, B, 'i-bnpl-terms', 1024000);
file('آموزش ثبت درخواست.mp4', MP4, B, 'i-bnpl-video', 18874368);
// Tele Sales
file('اسکریپت تماس فروش.pdf', PDF, T, 'teleFile00001', 716800);
file('ویدیو نمونه تماس موفق.mp4', MP4, T, 'i-tel-video', 31457280);
file('شاخص‌های عملکرد.xlsx', XLS, T, 'i-tel-kpi', 256000);

const SARA = 'sara';
const MARYAM = 'maryam';
const REZA = 'reza';
const OMID = 'omid';
const MINA = 'mina';
const HADI = 'hadi';

env.addUser(SARA, 'سارا محمدی', 'learner', ['account', 'mlm'], true, 'Learner@123');
env.addUser(REZA, 'رضا کریمی', 'learner', ['account', 'mlm', 'bnpl'], true, 'Learner@123');
env.addUser(MINA, 'مینا احمدی', 'learner', ['bnpl', 'telesales'], true, 'Learner@123');
env.addUser(MARYAM, 'مریم رضایی', 'team_manager', ['account', 'mlm'], true, 'Manager@123');
env.addUser(OMID, 'امید رحیمی', 'team_manager', ['bnpl', 'telesales'], true, 'Manager@123');

const Q = [
  { q: 'اولین قدم در پاسخگویی به مشتری تلفنی چیست؟', options: ['گوش دادن کامل به مشتری', 'قطع کردن تماس', 'فروش فوری محصول', 'ارجاع به همکار'], answer: 0 },
  { q: 'کدام مورد از اطلاعات لازم هنگام ثبت درخواست خرید اقساطی است؟', options: ['رنگ خودرو', 'کد اقتصادی', 'نام و کد ملی مشتری', 'زمان تولد همکار'], answer: 2 },
  { q: 'در مدل شبکه بازاریابی، نقش نماینده چیست؟', options: ['حذف گزارش‌ها', 'معرفی و پشتیبانی مشتریان', 'تعیین قیمت بیمه', 'مدیریت فنی سامانه'], answer: 1 },
  { q: 'پس از پایان تماس موفق چه کاری باید انجام شود؟', options: ['پاک کردن یادداشت‌ها', 'ثبت نتیجه تماس در سامانه', 'خاموش کردن سیستم', 'تغییر شماره مشتری'], answer: 1 }
];
env.addQuiz('acctFile0001', 'آزمون راهنمای شروع', Q, 70, true);
env.addQuiz('mlmFile00001', 'آزمون معرفی محصول', Q, 60, true);
env.addQuiz('bnplFile00001', 'آزمون فروش اقساطی', Q, 70, true);

// چند تلاش نمونه برای گزارش‌ها
env.setEmail(SARA);
try { env.ctx.submitQuiz('acctFile0001', [0, 2, 1, 1]); } catch (e) { console.error('seed quiz 1:', e.message); }
try { env.ctx.submitQuiz('acctFile0001', [0, 0, 1, 1]); } catch (e) { console.error('seed quiz 2:', e.message); }
env.setEmail(REZA);
try { env.ctx.submitQuiz('mlmFile00001', [0, 2, 1, 1]); } catch (e) { console.error('seed quiz 3:', e.message); }
env.setEmail(HADI);

/* ---------------- شبیه‌سازی HtmlService ---------------- */
function includeFile(name) {
  const p = path.join(REPO, name + '.html');
  return fs.readFileSync(p, 'utf8');
}
const SHIM = `<script>
(function () {
  function build(ok, fail) {
    var base = {};
    base.withSuccessHandler = function (s) { return build(s, fail); };
    base.withFailureHandler = function (f) { return build(ok, f); };
    return new Proxy(base, {
      get: function (t, prop) {
        if (prop in t) return t[prop];
        return function () {
          var args = Array.prototype.slice.call(arguments);
          fetch('/api?fn=' + encodeURIComponent(String(prop)), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(args)
          }).then(function (r) { return r.json(); }).then(function (j) {
            if (j && j.ok) { if (ok) ok(j.result); }
            else { if (fail) fail({ message: (j && j.error) || 'خطای نامشخص' }); }
          }).catch(function (e) { if (fail) fail({ message: (e && e.message) || String(e) }); });
        };
      }
    });
  }
  window.google = { script: { run: build(null, null) } };
})();
</script>`;

function renderIndex() {
  let html = includeFile('Index');
  // دقیقاً مثل Apps Script: فقط متن فایل به‌جای scriptlet include می‌نشیند.
  html = html.replace(/<\?!?=\s*include\(['"]([A-Za-z0-9_]+)['"]\);?\s*\?>/g, function (_, name) {
    return includeFile(name);
  });
  if (/<\?/.test(html)) throw new Error('scriptlet حل‌نشده در Index');
  html = html.replace('<head>', '<head>\n' + SHIM);
  return html;
}

/* ---------------- API ---------------- */
const ALLOWED = ['doLogin', 'doLogout', 'getSession', 'changePassword', 'getUserPassword', 'setUserPassword',
  'getBootstrap', 'getHome', 'getLibraryPage', 'getQuiz', 'submitQuiz', 'getMyProgress',
  'markViewed', 'getTeamPath', 'getAdminData', 'getTeamContent', 'getQuizAdmin', 'saveQuiz', 'deleteQuiz',
  'saveUser', 'deleteUser', 'savePath', 'uploadContent', 'archiveAttempts', 'sendReminderEmails', 'getReports',
  'listUsers', 'generatePassword', 'previewUserImport', 'importUsers', 'getAdminBundle',
  'getGlobalExam', 'submitGlobalExam', 'saveGlobalExam', 'deleteGlobalExam', 'getGlobalExamAdmin',
  'getNotifications', 'markNotificationRead', 'markAllNotificationsRead', 'sendNotification',
  'getExamHistory', 'exportExamHistory', 'enqueueTeamReview', 'getTeamReview', 'getAiData', 'saveAiSettings',
  'enqueueQuestionJob', 'runAiQueueNow', 'retryQuestionJob', 'installAiTrigger', 'reviewQuestions', 'saveQuestionEdit',
  'getMissingQuizLessons', 'enqueueMissingQuizJobs', 'listTeams', 'saveTeam', 'deleteTeam',
  'openLessonGap', 'markLessonGapViewed', 'getLessonGapsAdmin', 'resolveLessonGap', 'heartbeat', 'getExpertProfile',
  'getExamSettings', 'saveExamSettings', 'getLeaderboard', 'getTeamGaps', 'saveReminderSettings',
  'runLessonRemindersNow', 'installReminderTrigger'];

function callFn(fn, args) {
  if (ALLOWED.indexOf(fn) === -1) throw new Error('تابع مجاز نیست: ' + fn);
  const target = env.raw[fn] || env.ctx[fn];
  if (typeof target !== 'function') throw new Error('تابع پیدا نشد: ' + fn);
  return target.apply(null, args || []);
}

function handle(req, res) {
  const u = new URL(req.url, 'http://localhost');
  try {
    fs.appendFileSync(ACCESS_LOG, new Date().toISOString() + ' ' + req.method + ' ' + req.url + '\n');
  } catch (e) { /* بی‌اهمیت */ }
  if (req.method === 'GET' && (u.pathname === '/' || u.pathname === '/index.html')) {
    try {
      const html = renderIndex();
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('خطای رندر: ' + e.message);
    }
    return;
  }
  if (req.method === 'POST' && u.pathname === '/api') {
    let body = '';
    req.on('data', function (c) { body += c; });
    req.on('end', function () {
      let args = [];
      try { args = JSON.parse(body || '[]'); } catch (e) { args = []; }
      const fn = u.searchParams.get('fn') || '';
      let out;
      try {
        const result = callFn(fn, args);
        out = JSON.stringify({ ok: true, result: result === undefined ? null : result });
      } catch (e) {
        out = JSON.stringify({ ok: false, error: (e && e.message) || String(e) });
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(out);
    });
    return;
  }
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('404');
}

const PORTS = [8000, 3000];
PORTS.forEach(function (p) {
  const s = http.createServer(handle);
  s.on('error', function (e) { console.log('پورت ' + p + ' باز نشد: ' + e.code); });
  s.listen(p, '0.0.0.0', function () { console.log('دمو روی http://localhost:' + p + ' بالا آمد'); });
});
