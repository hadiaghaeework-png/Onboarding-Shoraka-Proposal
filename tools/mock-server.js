/**
* شبیه‌ساز سرور برای پیش‌نمایش مرورگری (فقط برای docs/ui-preview.html).
* همه داده‌ها در حافظه مرورگر است و هیچ ارتباطی با Google ندارد.
*/
(function () {
'use strict';

var SESSIONS = {};
var TOKEN_SEQ = 0;
var ME = null;
function AUTH_ERROR() { return new Error('AUTH_EXPIRED: نشست شما معتبر نیست یا منقضی شده است. دوباره وارد شوید.'); }
function userByUsername(username) {
var u = String(username || '').trim().toLowerCase();
return USERS.find(function (x) { return x.username === u; }) || null;
}
function userById(id) {
return USERS.find(function (x) { return x.userId === id; }) || null;
}
function requireToken(token) {
var sess = token && SESSIONS[token];
if (!sess) throw AUTH_ERROR();
var u = userById(sess.userId);
if (!u || u.status !== 'active') throw AUTH_ERROR();
ME = u;
return u;
}

var TEAMS = [
{ key: 'account', name: 'Account', color: 'blue', icon: '◈', id: 't-account' },
{ key: 'mlm', name: 'MLM', color: 'orange', icon: '◇', id: 't-mlm' },
{ key: 'bnpl', name: 'BNPL', color: 'green', icon: '▣', id: 't-bnpl' },
{ key: 'telesales', name: 'Tele Sales', color: 'purple', icon: '◉', id: 't-telesales' }
];
var PAGE = 6;

function q(text, options, answer) { return { q: text, options: options, answer: answer }; }

var ITEMS = [
{ id: 'f-acc-guide', parentId: 't-account', teamKey: 'account', name: 'راهنمای شروع کار', kind: 'folder', mime: 'application/vnd.google-apps.folder' },
{ id: 'i-acc-welcome', parentId: 'f-acc-guide', teamKey: 'account', name: 'خوش‌آمدگویی و آشنایی با بیمه‌بازار.pdf', kind: 'file', mime: 'application/pdf', size: 1843200, modified: '2026-12-18T09:00:00Z' },
{ id: 'i-acc-video', parentId: 'f-acc-guide', teamKey: 'account', name: 'ویدیو معرفی سامانه.mp4', kind: 'file', mime: 'video/mp4', size: 25165824, modified: '2026-12-17T12:00:00Z' },
{ id: 'i-acc-doc', parentId: 'f-acc-guide', teamKey: 'account', name: 'راهنمای ورود به حساب کاربری.docx', kind: 'file', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 245760, modified: '2026-12-16T08:30:00Z' },
{ id: 'f-acc-products', parentId: 't-account', teamKey: 'account', name: 'محصولات و خدمات', kind: 'folder', mime: 'application/vnd.google-apps.folder' },
{ id: 'i-acc-product', parentId: 'f-acc-products', teamKey: 'account', name: 'معرفی محصولات بیمه‌بازار.pdf', kind: 'file', mime: 'application/pdf', size: 3145728, modified: '2026-12-15T10:00:00Z' },
{ id: 'i-acc-calc', parentId: 'f-acc-products', teamKey: 'account', name: 'آموزش محاسبه خسارت.mp4', kind: 'file', mime: 'video/mp4', size: 15728640, modified: '2026-12-14T11:00:00Z' },
{ id: 'i-acc-policy', parentId: 't-account', teamKey: 'account', name: 'شیوه‌نامه پاسخگویی به مشتری.pdf', kind: 'file', mime: 'application/pdf', size: 921600, modified: '2026-12-12T14:00:00Z' },
{ id: 'i-acc-tools', parentId: 't-account', teamKey: 'account', name: 'ابزارهای روزانه کارشناس.xlsx', kind: 'file', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', size: 512000, modified: '2026-12-11T09:00:00Z' },
{ id: 'i-acc-extra1', parentId: 't-account', teamKey: 'account', name: 'پرسش‌های متداول مشتریان.pdf', kind: 'file', mime: 'application/pdf', size: 614400, modified: '2026-12-10T09:00:00Z' },
{ id: 'i-acc-extra2', parentId: 't-account', teamKey: 'account', name: 'چک‌لیست شروع به کار.pdf', kind: 'file', mime: 'application/pdf', size: 307200, modified: '2026-12-09T09:00:00Z' },
{ id: 'i-acc-extra3', parentId: 't-account', teamKey: 'account', name: 'نمونه گزارش روزانه.xlsx', kind: 'file', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', size: 204800, modified: '2026-12-08T09:00:00Z' },

{ id: 'f-mlm-start', parentId: 't-mlm', teamKey: 'mlm', name: 'شروع کار در تیم', kind: 'folder', mime: 'application/vnd.google-apps.folder' },
{ id: 'i-mlm-intro', parentId: 'f-mlm-start', teamKey: 'mlm', name: 'آشنایی با مدل شبکه بازاریابی.pdf', kind: 'file', mime: 'application/pdf', size: 2097152, modified: '2026-12-18T10:00:00Z' },
{ id: 'i-mlm-video', parentId: 'f-mlm-start', teamKey: 'mlm', name: 'ویدیو معرفی تیم.mp4', kind: 'file', mime: 'video/mp4', size: 20971520, modified: '2026-12-17T10:00:00Z' },
{ id: 'i-mlm-script', parentId: 't-mlm', teamKey: 'mlm', name: 'دفترچه سناریو تماس.pdf', kind: 'file', mime: 'application/pdf', size: 819200, modified: '2026-12-13T10:00:00Z' },
{ id: 'i-mlm-report', parentId: 't-mlm', teamKey: 'mlm', name: 'قالب گزارش هفتگی.xlsx', kind: 'file', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', size: 153600, modified: '2026-12-12T10:00:00Z' },

{ id: 'i-bnpl-product', parentId: 't-bnpl', teamKey: 'bnpl', name: 'راهنمای خرید اقساطی.pdf', kind: 'file', mime: 'application/pdf', size: 1572864, modified: '2026-12-18T11:00:00Z' },
{ id: 'i-bnpl-terms', parentId: 't-bnpl', teamKey: 'bnpl', name: 'شرایط و ضوابط اعتباری.pdf', kind: 'file', mime: 'application/pdf', size: 1024000, modified: '2026-12-16T11:00:00Z' },
{ id: 'i-bnpl-video', parentId: 't-bnpl', teamKey: 'bnpl', name: 'آموزش ثبت درخواست.mp4', kind: 'file', mime: 'video/mp4', size: 18874368, modified: '2026-12-15T11:00:00Z' },

{ id: 'i-tel-script', parentId: 't-telesales', teamKey: 'telesales', name: 'اسکریپت تماس فروش.pdf', kind: 'file', mime: 'application/pdf', size: 716800, modified: '2026-12-18T13:00:00Z' },
{ id: 'i-tel-video', parentId: 't-telesales', teamKey: 'telesales', name: 'ویدیو نمونه تماس موفق.mp4', kind: 'file', mime: 'video/mp4', size: 31457280, modified: '2026-12-17T13:00:00Z' },
{ id: 'i-tel-kpi', parentId: 't-telesales', teamKey: 'telesales', name: 'شاخص‌های عملکرد.xlsx', kind: 'file', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', size: 256000, modified: '2026-12-14T13:00:00Z' }
];

var QUIZZES = {};
function addQuiz(itemId, name, passScore, questions) {
QUIZZES[itemId] = { itemId: itemId, itemName: name, passScore: passScore, active: true, questions: questions };
}
addQuiz('i-acc-welcome', 'آزمون آشنایی با بیمه‌بازار', 70, [
q('هدف اصلی آکادمی یادگیری چیست؟', ['ثبت و پیگیری مسیر یادگیری', 'حذف آموزش‌های سازمانی', 'جایگزینی جلسات کاری'], 0),
q('برای ثبت نتیجه آزمون چه چیزی لازم است؟', ['ارسال پاسخ‌ها', 'تغییر نام پوشه', 'دانلود فایل'], 0),
q('اگر در آزمون قبول نشوید چه می‌توانید بکنید؟', ['هیچ کاری نمی‌توانید بکنید', 'دوباره تلاش کنید', 'پوشه را حذف کنید'], 1),
q('پیشرفت شما در بخش «پیشرفت من» بر اساس چه چیزی است؟', ['تعداد فایل‌ها', 'تلاش‌های ثبت‌شده آزمون', 'زمان ورود'], 1)
]);
addQuiz('i-acc-product', 'آزمون معرفی محصولات', 70, [
q('برای معرفی درست محصول، اول باید چه چیزی را بدانید؟', ['شرایط و پوشش هر محصول', 'رنگ صفحه', 'نام همکار'], 0),
q('مناسب‌ترین زمان معرفی بیمه تکمیلی به مشتری تازه چیست؟', ['پس از شناخت نیاز او', 'قبل از سلام و احوال‌پرسی', 'هرگز'], 0),
q('کدام مورد از ارکان یک معرفی خوب است؟', ['استفاده از زبان ساده و مثال', 'صحبت با اصطلاحات پیچیده', 'عجله در بستن قرارداد'], 0)
]);
addQuiz('i-mlm-intro', 'آزمون مدل شبکه بازاریابی', 60, [
q('هدف اصلی شبکه بازاریابی بیمه‌بازار چیست؟', ['توسعه فروش با معرفی افراد', 'کاهش نیروی فروش', 'حذف محصولات'], 0),
q('اولین قدم در جذب همکار جدید چیست؟', ['بیان شفاف مزایا و شرایط', 'وعده درآمد قطعی', 'امضای قرارداد فوری'], 0),
q('گزارش هفتگی چه کمکی می‌کند؟', ['پیدا کردن نقطه‌های ضعف و پیشرفت', 'هیچ کمکی نمی‌کند', 'فقط برای مدیر است'], 0)
]);
addQuiz('i-bnpl-product', 'آزمون خرید اقساطی', 70, [
q('خرید اقساطی برای چه کسانی مناسب است؟', ['مشتریانی که نیاز دارند هزینه را تقسیم کنند', 'فقط مشتریان نقد', 'همه بدون بررسی'], 0),
q('پیش از ثبت درخواست خرید اقساطی چه چیزی باید بررسی شود؟', ['توان بازپرداخت مشتری', 'رنگ لباس مشتری', 'تعداد همکاران دفتر'], 0),
q('کدام مورد از مدارک ضروری است؟', ['کارت ملی', 'کارت کتابخانه', 'گواهی ورزشی'], 0)
]);
addQuiz('i-tel-script', 'آزمون اسکریپت تماس', 70, [
q('در شروع تماس فروش بهتر است چه بگویید؟', ['دلایل تماس و معرفی کوتاه خود', 'قیمت کامل فهرست', 'هیچ سلام و احوالپرسی'], 0),
q('اگر مشتری گفت وقت ندارد، بهترین کار چیست؟', ['تعیین زمان تماس بعدی', 'قطع صحبت و پایان تماس', 'بلندتر صحبت کردن'], 0),
q('در پایان تماس چه چیزی را ثبت می‌کنید؟', ['خلاصه توافق و پیامد تماس', 'فقط نام مشتری', 'چیزی ثبت نمی‌شود'], 0)
]);

var USERS = [
{ userId: 'u-hadi', username: 'hadi', password: 'Admin@123', fullName: 'هادی آقایی', name: 'هادی آقایی', email: 'hadi@bimebazar.com', role: 'admin', teams: ['account', 'mlm', 'bnpl', 'telesales'], status: 'active', active: true, mustChangePassword: false },
{ userId: 'u-maryam', username: 'maryam', password: 'Manager@123', fullName: 'مریم رضایی', name: 'مریم رضایی', email: 'maryam@bimebazar.com', role: 'team_manager', teams: ['account', 'mlm'], status: 'active', active: true, mustChangePassword: false },
{ userId: 'u-omid', username: 'omid', password: 'Manager@123', fullName: 'امید رحیمی', name: 'امید رحیمی', email: 'omid@bimebazar.com', role: 'team_manager', teams: ['bnpl', 'telesales'], status: 'active', active: true, mustChangePassword: false },
{ userId: 'u-sara', username: 'sara', password: 'Learner@123', fullName: 'سارا محمدی', name: 'سارا محمدی', email: 'sara@bimebazar.com', role: 'learner', teams: ['account', 'mlm'], status: 'active', active: true, mustChangePassword: false },
{ userId: 'u-reza', username: 'reza', password: 'Learner@123', fullName: 'رضا کریمی', name: 'رضا کریمی', email: 'reza@bimebazar.com', role: 'learner', teams: ['mlm', 'bnpl'], status: 'active', active: true, mustChangePassword: false },
{ userId: 'u-mina', username: 'mina', password: 'Learner@123', fullName: 'مینا احمدی', name: 'مینا احمدی', email: 'mina@bimebazar.com', role: 'learner', teams: ['bnpl', 'telesales'], status: 'active', active: true, mustChangePassword: false },
{ userId: 'u-ali', username: 'ali', password: 'Learner@123', fullName: 'علی نوری', name: 'علی نوری', email: 'ali@bimebazar.com', role: 'learner', teams: ['account'], status: 'active', active: true, mustChangePassword: false },
{ userId: 'u-nima', username: 'nima', password: 'Learner@123', fullName: 'نیما صادقی', name: 'نیما صادقی', email: 'nima@bimebazar.com', role: 'learner', teams: ['account', 'telesales'], status: 'active', active: true, mustChangePassword: false },
{ userId: 'u-parisa', username: 'parisa', password: 'Learner@123', fullName: 'پریسا رستمی', name: 'پریسا رستمی', email: 'parisa@bimebazar.com', role: 'learner', teams: ['telesales'], status: 'disabled', active: false, mustChangePassword: false }
];

['u-hadi','u-maryam','u-omid','u-sara','u-reza','u-mina'].forEach(function (id, i) {
var u = USERS.find(function (x) { return x.userId === id; });
if (!u) return;
u.lastLoginAt = new Date(Date.UTC(2026, 11, 25 - (i % 3), 8 + i, 10, 0)).toISOString();
u.lastSeenAt = new Date(Date.UTC(2026, 11, 25 - (i % 2), 9 + i, 20, 0)).toISOString();
});
var __bulkMatch = (typeof location !== 'undefined') ? /[?&]mockUsers=(\d+)/.exec(location.search || '') : null;
if (__bulkMatch) {
var __want = Math.min(2000, parseInt(__bulkMatch[1], 10) || 0);
for (var __bi = USERS.length; __bi < __want; __bi++) {
var __n = __bi + 1;
var __role = (__n % 40 === 0) ? 'team_manager' : 'learner';
var __teams = TEAMS.filter(function (t, ti) { return ((__n + ti) % 3) !== 0; }).map(function (t) { return t.key; });
if (!__teams.length) __teams = [TEAMS[__n % TEAMS.length].key];
USERS.push({
userId: 'u-bulk-' + __n, username: 'user.' + String(__n).padStart(3, '0'), password: 'Learner@123',
fullName: 'کاربر آزمایشی ' + __n, name: 'کاربر آزمایشی ' + __n, email: 'user.' + __n + '@bimebazar.com',
role: __role, teams: __role === 'admin' ? TEAMS.map(function (t) { return t.key; }) : __teams,
status: (__n % 25 === 0) ? 'disabled' : 'active', active: (__n % 25 !== 0), mustChangePassword: false,
createdAt: new Date(Date.UTC(2026, 10, 1 + (__n % 25))).toISOString(),
lastLoginAt: (__n % 4 === 0) ? '' : new Date(Date.UTC(2026, 11, 20 - (__n % 10))).toISOString(),
lastSeenAt: (__n % 5 === 0) ? '' : new Date(Date.UTC(2026, 11, 21 - (__n % 8))).toISOString()
});
}
}

var ATTEMPTS = [];
function seedAttempt(email, itemId, score, passed, daysAgo, hour) {
var quiz = QUIZZES[itemId];
var d = new Date(Date.UTC(2026, 11, 25 - daysAgo, hour || 9, 15, 0));
ATTEMPTS.push({ at: d.toISOString(), email: email, itemId: itemId, itemName: quiz.itemName, score: score, passed: passed });
}
seedAttempt('sara@bimebazar.com', 'i-acc-welcome', 75, true, 6, 10);
seedAttempt('sara@bimebazar.com', 'i-acc-welcome', 100, true, 2, 11);
seedAttempt('sara@bimebazar.com', 'i-acc-product', 67, false, 1, 14);
seedAttempt('reza@bimebazar.com', 'i-mlm-intro', 100, true, 4, 9);
seedAttempt('mina@bimebazar.com', 'i-bnpl-product', 100, true, 3, 13);
seedAttempt('ali@bimebazar.com', 'i-acc-welcome', 50, false, 2, 16);
seedAttempt('nima@bimebazar.com', 'i-tel-script', 100, true, 1, 10);
seedAttempt('nima@bimebazar.com', 'i-acc-welcome', 75, true, 5, 12);
seedAttempt('maryam@bimebazar.com', 'i-acc-welcome', 100, true, 7, 8);

var VIEWS = {};
function seedView(email, itemId, daysAgo) {
if (!VIEWS[email]) VIEWS[email] = {};
VIEWS[email][itemId] = new Date(Date.UTC(2026, 11, 25 - daysAgo, 10, 0, 0)).toISOString();
}
seedView('sara@bimebazar.com', 'i-acc-welcome', 6);
seedView('sara@bimebazar.com', 'i-acc-video', 3);
seedView('sara@bimebazar.com', 'i-acc-product', 1);
seedView('ali@bimebazar.com', 'i-acc-welcome', 2);
seedView('reza@bimebazar.com', 'i-mlm-intro', 4);
seedView('reza@bimebazar.com', 'i-mlm-video', 2);
seedView('mina@bimebazar.com', 'i-bnpl-product', 3);
seedView('nima@bimebazar.com', 'i-tel-script', 1);
seedView('nima@bimebazar.com', 'i-acc-welcome', 5);

var PATHS = {
account: [
{ itemId: 'i-acc-welcome', title: '', required: true },
{ itemId: 'i-acc-video', title: '', required: true },
{ itemId: 'i-acc-product', title: '', required: true },
{ itemId: 'i-acc-policy', title: 'شیوه‌نامه پاسخگویی', required: false }
],
mlm: [
{ itemId: 'i-mlm-intro', title: '', required: true },
{ itemId: 'i-mlm-video', title: '', required: true }
]
};

/* ---------------- کمک‌ها ---------------- */
function err(msg) { throw new Error(msg); }
function isAdmin() { if (ME.role !== 'admin') err('شما دسترسی لازم برای این عملیات را ندارید.'); }
function canReport() { if (['admin', 'team_manager'].indexOf(ME.role) === -1) err('شما دسترسی لازم برای این عملیات را ندارید.'); }
function myTeams() {
return TEAMS.filter(function (t) { return ME.role === 'admin' || ME.teams.indexOf(t.key) !== -1; });
}
function pubTeam(t) { return { key: t.key, name: t.name, color: t.color, icon: t.icon, id: t.id }; }
function pubUser() { return { userId: ME.userId, username: ME.username, fullName: ME.fullName || ME.name, name: ME.name, role: ME.role, teams: ME.role === 'admin' ? TEAMS.map(function (t) { return t.key; }) : ME.teams.slice(), status: ME.status || 'active', mustChangePassword: false }; }
function pubUserRecord(u) { return { userId: u.userId, username: u.username, fullName: u.fullName || u.name, name: u.name, role: u.role, teams: u.role === 'admin' ? TEAMS.map(function (t) { return t.key; }) : (u.teams || []).slice(), status: u.status || 'active', active: u.status !== 'disabled', mustChangePassword: !!u.mustChangePassword, createdAt: u.createdAt || '', lastLoginAt: u.lastLoginAt || '', lastSeenAt: u.lastSeenAt || '' }; }
function sessionMenus(role) { var m = ['home', 'library', 'progress']; if (role === 'admin' || role === 'team_manager') m.push('reports'); if (role === 'admin') m.push('admin'); return m; }
function itemById(id) { return ITEMS.find(function (x) { return x.id === id; }) || null; }
function teamByKey(k) { return TEAMS.find(function (t) { return t.key === k; }) || null; }
function activeQuizzes() {
var out = {};
Object.keys(QUIZZES).forEach(function (id) { if (QUIZZES[id].active) out[id] = QUIZZES[id]; });
return out;
}
function toBool(v) { return typeof v === 'string' ? ['false', '0', 'no', 'خیر'].indexOf(v.trim().toLowerCase()) === -1 : !!v; }
function clean(v, max) { return String(v === null || v === undefined ? '' : v).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max || 300); }
function validId(id) { return /^[A-Za-z0-9_-]{5,100}$/.test(String(id || '')); }
function fileIcon(mime) {
if (mime === 'application/pdf') return 'PDF';
if (mime && mime.indexOf('video/') === 0) return 'VIDEO';
if (mime && mime.indexOf('image/') === 0) return 'IMAGE';
if (mime && mime.indexOf('spreadsheet') !== -1) return 'SHEET';
if (mime && mime.indexOf('presentation') !== -1) return 'SLIDE';
if (mime && mime.indexOf('document') !== -1) return 'DOC';
return 'FILE';
}
function fmtSize(n) {
if (!n) return '';
return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
}
function mapItem(it) {
var isFolder = it.kind === 'folder';
return {
id: it.id, name: it.name, mimeType: it.mime, kind: it.kind, modified: it.modified || '', size: isFolder ? '' : fmtSize(it.size),
url: 'https://drive.google.com/open?id=' + it.id, thumbnail: '', icon: isFolder ? 'FOLDER' : fileIcon(it.mime)
};
}
function myAttempts(email) {
var who = email || ME.email;
return ATTEMPTS.filter(function (a) { return a.email === who; });
}
function aggregate(rows) {
var byQuiz = {};
rows.forEach(function (r) {
var cur = byQuiz[r.itemId];
if (!cur) cur = byQuiz[r.itemId] = { itemId: r.itemId, itemName: r.itemName, attempts: 0, bestScore: 0, passed: false, lastScore: 0, lastAt: '' };
cur.attempts++;
if (r.score > cur.bestScore) cur.bestScore = r.score;
cur.passed = cur.passed || r.passed;
cur.lastScore = r.score;
if (!cur.lastAt || r.at > cur.lastAt) cur.lastAt = r.at;
});
var items = Object.keys(byQuiz).map(function (k) { return byQuiz[k]; });
items.sort(function (a, b) { return String(b.lastAt).localeCompare(String(a.lastAt)); });
var passedCount = items.filter(function (x) { return x.passed; }).length;
var recent = rows.slice().sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); }).slice(0, 5);
return { byQuiz: byQuiz, items: items, passedCount: passedCount, recent: recent };
}
function learningState() {
var teams = myTeams();
var allowed = teams.map(function (t) { return t.key; });
var meta = activeQuizzes();
var agg = aggregate(myAttempts());
var views = VIEWS[ME.email] || {};
var teamMap = {};
teams.forEach(function (t) { teamMap[t.key] = t; });

var items = [];
allowed.forEach(function (tk) {
(PATHS[tk] || []).forEach(function (p) {
var m = meta[p.itemId];
var it = itemById(p.itemId);
var passed = !!(agg.byQuiz[p.itemId] && agg.byQuiz[p.itemId].passed);
var viewed = !!views[p.itemId];
var hasQuiz = !!m;
var done = hasQuiz ? passed : viewed;
items.push({
teamKey: tk, teamName: (teamMap[tk] && teamMap[tk].name) || tk, itemId: p.itemId,
title: p.title || (m && m.itemName) || (it && it.name) || 'محتوای آموزشی',
required: p.required, hasQuiz: hasQuiz, passScore: m ? m.passScore : 0, viewed: viewed, passed: passed,
status: done ? 'done' : ((viewed || passed) ? 'progress' : 'todo')
});
});
});

var quizzes = [];
Object.keys(meta).forEach(function (id) {
var it = itemById(id);
if (!it || allowed.indexOf(it.teamKey) === -1) return;
var a = agg.byQuiz[id];
quizzes.push({ itemId: id, itemName: meta[id].itemName, passScore: meta[id].passScore, teamKey: it.teamKey, teamName: (teamMap[it.teamKey] && teamMap[it.teamKey].name) || it.teamKey, passed: !!(a && a.passed), bestScore: a ? a.bestScore : 0, attempts: a ? a.attempts : 0 });
});

if (!items.length && quizzes.length) {
items = quizzes.map(function (z) {
return { teamKey: z.teamKey, teamName: z.teamName, itemId: z.itemId, title: z.itemName, required: true, hasQuiz: true, passScore: z.passScore, viewed: false, passed: z.passed, status: z.passed ? 'done' : 'todo' };
});
}
var done = items.filter(function (x) { return x.status === 'done'; }).length;
var total = items.length;
var percent = total ? Math.round((done / total) * 100) : 0;
var nextTasks = items.filter(function (x) { return x.status !== 'done'; }).sort(function (a, b) { return (a.required === b.required) ? 0 : (a.required ? -1 : 1); }).slice(0, 3);
return { items: items, quizzes: quizzes, total: total, done: done, percent: percent, nextTasks: nextTasks, agg: agg, usingDefault: !PATHS[allowed[0]] && false };
}

function listQuizzesRaw() {
return Object.keys(QUIZZES).map(function (id) {
var z = QUIZZES[id];
return { itemId: id, itemName: z.itemName, passScore: z.passScore, active: z.active, questionCount: z.questions.length, error: '' };
});
}
function flatPaths() {
var out = [];
Object.keys(PATHS).forEach(function (tk) {
PATHS[tk].forEach(function (p, i) { out.push({ teamKey: tk, itemId: p.itemId, order: i + 1, title: p.title, required: p.required }); });
});
return out;
}
function normalizeQuestions(list) {
if (!Array.isArray(list) || !list.length) err('آزمون باید حداقل یک سوال داشته باشد.');
if (list.length > 100) err('تعداد سوالات آزمون حداکثر ۱۰۰ است.');
return list.map(function (x, i) {
var n = i + 1;
var text = clean(x && x.q, 1000);
if (!text) err('متن سوال ' + n + ' خالی است.');
if (!Array.isArray(x.options) || x.options.length < 2 || x.options.length > 8) err('سوال ' + n + ' باید بین ۲ تا ۸ گزینه داشته باشد.');
var opts = x.options.map(function (o) { return clean(o, 500); });
if (opts.some(function (o) { return !o; })) err('گزینه خالی در سوال ' + n + ' وجود دارد.');
var ans = Number(x.answer);
if (!isFinite(ans) || Math.floor(ans) !== ans || ans < 0 || ans >= opts.length) err('پاسخ درست سوال ' + n + ' معتبر نیست.');
return { q: text, options: opts, answer: ans };
});
}

/* ---------------- API ---------------- */
var API = {};

API.getBootstrap = function () {
return {
user: pubUser(), rootName: 'آکادمی یادگیری', teams: myTeams().map(pubTeam), pageSize: PAGE,
isAdmin: ME.role === 'admin', canReport: ME.role === 'admin' || ME.role === 'team_manager', demo: false
};
};

function buildHomeDashboard(user) {
var isAdmin = user.role === 'admin';
var allowed = TEAMS.filter(function (t) { return isAdmin || (user.teams || []).indexOf(t.key) !== -1; });
var allowedKeys = allowed.map(function (t) { return t.key; });
var itemTeam = {};
ITEMS.forEach(function (it) { itemTeam[it.id] = it.teamKey; });
var membersByTeam = {}, passedByTeam = {}, participantsByTeam = {}, attemptsByTeam = {}, teamByKey = {};
allowed.forEach(function (t) { teamByKey[t.key] = t; membersByTeam[t.key] = []; passedByTeam[t.key] = {}; participantsByTeam[t.key] = {}; attemptsByTeam[t.key] = 0; });
var expertsTotal = 0, activeTotal = 0;
USERS.forEach(function (u) {
if (u.role === 'admin') return;
var mine = (u.teams || []).filter(function (tk) { return allowedKeys.indexOf(tk) !== -1; });
mine.forEach(function (tk) { if (membersByTeam[tk]) membersByTeam[tk].push(u); });
if (u.role === 'learner' && mine.length) { expertsTotal++; if (u.status !== 'disabled') activeTotal++; }
});
var recent = [];
var totalAttempts = 0;
ATTEMPTS.forEach(function (a) {
var tk = itemTeam[a.itemId];
if (allowedKeys.indexOf(tk) === -1) return;
var u = userByUsername(String(a.email || '').split('@')[0]);
var uname = u ? u.username : String(a.email || '').split('@')[0];
totalAttempts++;
attemptsByTeam[tk]++;
participantsByTeam[tk][uname] = true;
if (a.passed && u && u.role === 'learner') passedByTeam[tk][uname] = true;
recent.push({ at: a.at, name: u ? (u.fullName || u.name || '') : '', username: uname, team: tk, teamName: teamByKey[tk] ? teamByKey[tk].name : tk, itemName: a.itemName || '', score: a.score || 0, passed: !!a.passed });
});
recent.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
var membersTotal = 0;
var passedTotal = {};
allowed.forEach(function (t) { Object.keys(passedByTeam[t.key] || {}).forEach(function (k) { passedTotal[k] = true; }); });
var teams = allowed.map(function (t) {
var members = membersByTeam[t.key] || [];
var learners = members.filter(function (u) { return u.role === 'learner'; });
var experts = learners.length;
var active = learners.filter(function (u) { return u.status !== 'disabled'; }).length;
var passed = Object.keys(passedByTeam[t.key] || {}).length;
membersTotal += members.length;
return { key: t.key, name: t.name, members: members.length, experts: experts, active: active, activePercent: experts ? Math.round(active / experts * 100) : 0, participants: Object.keys(participantsByTeam[t.key] || {}).length, passed: passed, progress: experts ? Math.round(passed / experts * 100) : 0, attempts: attemptsByTeam[t.key] || 0 };
});
var lagging = teams.filter(function (t) { return t.experts > 0; }).slice().sort(function (a, b) { return (a.progress - b.progress) || (b.attempts - a.attempts); }).slice(0, 3);
return {
scope: user.role, generatedAt: new Date().toISOString(),
totals: { teams: teams.length, members: membersTotal, experts: expertsTotal, active: activeTotal, activePercent: expertsTotal ? Math.round(activeTotal / expertsTotal * 100) : 0, progress: expertsTotal ? Math.round(Object.keys(passedTotal).length / expertsTotal * 100) : 0, attempts: totalAttempts },
teams: teams, lagging: lagging, recent: recent.slice(0, 8)
};
}

API.getHome = function () {
if (ME.role === 'admin' || ME.role === 'team_manager') {
return { user: pubUser(), teams: myTeams().map(pubTeam), dashboard: buildHomeDashboard(ME) };
}
var L = learningState();
return {
user: pubUser(), teams: myTeams().map(pubTeam),
stats: { teams: myTeams().length, attempted: L.agg.items.length, passed: L.agg.passedCount, attempts: myAttempts().length, pathTotal: L.total, pathDone: L.done, pathPercent: L.percent },
path: L.items, nextTasks: L.nextTasks, quizzes: L.quizzes, recent: L.agg.recent
};
};

API.getMyProgress = function () {
var L = learningState();
return { email: ME.email, items: L.agg.items, attempted: L.agg.items.length, passed: L.agg.passedCount, attempts: myAttempts().length, quizzes: L.quizzes, path: L.items, pathTotal: L.total, pathDone: L.done, pathPercent: L.percent, usingDefaultPath: false };
};

API.getLibraryPage = function (folderId, pageToken, searchText, typeFilter, teamKey) {
var team = myTeams().find(function (t) { return t.key === teamKey; });
if (!team) err('به این تیم دسترسی ندارید.');
var targetId = team.id;
if (folderId) {
if (!validId(folderId)) err('شناسه پوشه معتبر نیست.');
if (folderId !== team.id) {
var f = itemById(folderId);
if (!f || f.teamKey !== team.key) err('دسترسی به این پوشه مجاز نیست.');
targetId = folderId;
}
}
var needle = clean(searchText, 100).toLowerCase();
var type = ['all', 'folder', 'file'].indexOf(typeFilter) !== -1 ? typeFilter : 'all';
var list = ITEMS.filter(function (it) {
if (it.parentId !== targetId) return false;
if (type === 'folder' && it.kind !== 'folder') return false;
if (type === 'file' && it.kind !== 'file') return false;
if (needle && it.name.toLowerCase().indexOf(needle) === -1) return false;
return true;
});
list.sort(function (a, b) {
if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
return a.name.localeCompare(b.name, 'fa');
});
var offset = 0;
if (typeof pageToken === 'string' && pageToken.indexOf('o:') === 0) offset = Math.max(0, parseInt(pageToken.slice(2), 10) || 0);
var meta = activeQuizzes();
var items = list.slice(offset, offset + PAGE).map(function (it) {
var m = mapItem(it);
m.quiz = meta[it.id] ? { available: true, passScore: meta[it.id].passScore } : { available: false };
return m;
});
var more = offset + PAGE < list.length;
var parent = itemById(targetId);
return { items: items, nextPageToken: more ? ('o:' + (offset + PAGE)) : '', hasMore: more, folderId: targetId, folderName: parent ? parent.name : team.name };
};

API.markViewed = function (itemId) {
if (!validId(itemId)) err('شناسه محتوا معتبر نیست.');
var it = itemById(itemId);
if (!it || (ME.role !== 'admin' && ME.teams.indexOf(it.teamKey) === -1)) err('به این محتوا دسترسی ندارید.');
if (!VIEWS[ME.email]) VIEWS[ME.email] = {};
if (!VIEWS[ME.email][itemId]) VIEWS[ME.email][itemId] = new Date().toISOString();
return { ok: true };
};

API.getQuiz = function (itemId) {
if (!validId(itemId)) err('شناسه محتوا معتبر نیست.');
var it = itemById(itemId);
if (!it || (ME.role !== 'admin' && ME.teams.indexOf(it.teamKey) === -1)) err('به این محتوا دسترسی ندارید.');
var z = QUIZZES[itemId];
if (!z || !z.active) err('برای این محتوا آزمونی تعریف نشده است.');
return { itemId: itemId, itemName: z.itemName, passScore: z.passScore, questions: z.questions.map(function (x) { return { q: x.q, options: x.options.slice() }; }) };
};

API.submitQuiz = function (itemId, answers) {
if (!Array.isArray(answers)) err('پاسخ‌ها معتبر نیستند.');
var it = itemById(itemId);
if (!it || (ME.role !== 'admin' && ME.teams.indexOf(it.teamKey) === -1)) err('به این محتوا دسترسی ندارید.');
var z = QUIZZES[itemId];
if (!z || !z.active) err('آزمون پیدا نشد.');
if (answers.length !== z.questions.length) err('تعداد پاسخ‌ها با تعداد سوالات برابر نیست.');
var correct = 0;
var cleanAns = z.questions.map(function (x, i) {
var a = Number(answers[i]);
var ok = isFinite(a) && Math.floor(a) === a && a >= 0 && a < x.options.length;
if (ok && a === x.answer) correct++;
return ok ? a : -1;
});
var score = Math.round((correct / z.questions.length) * 100);
var passed = score >= z.passScore;
ATTEMPTS.push({ at: new Date().toISOString(), email: ME.email, itemId: itemId, itemName: z.itemName, score: score, passed: passed });
return {
score: score, passed: passed, correct: correct, total: z.questions.length, passScore: z.passScore,
review: z.questions.map(function (x, i) { return { q: x.q, options: x.options.slice(), correct: x.answer, chosen: cleanAns[i] }; })
};
};

function buildUserPage(options) {
options = options || {};
var summary = { total: USERS.length, admin: 0, team_manager: 0, learner: 0, active: 0, disabled: 0 };
USERS.forEach(function (u) { if (summary[u.role] !== undefined) summary[u.role]++; if (u.status === 'disabled') summary.disabled++; else summary.active++; });
var search = String(options.search || '').trim().toLowerCase();
var role = String(options.role || '').trim();
var team = String(options.team || '').trim();
var status = String(options.status || '').trim();
if (status !== 'active' && status !== 'disabled') status = '';
var allKeys = TEAMS.map(function (t) { return t.key; });
var list = USERS.filter(function (u) {
if (search && u.username.indexOf(search) === -1 && String(u.fullName || u.name || '').toLowerCase().indexOf(search) === -1) return false;
if (role && ['admin', 'team_manager', 'learner'].indexOf(role) !== -1 && u.role !== role) return false;
if (team && allKeys.indexOf(team) !== -1) {
var ut = u.role === 'admin' ? allKeys : (u.teams || []);
if (ut.indexOf(team) === -1) return false;
}
if (status && (u.status === 'disabled' ? 'disabled' : 'active') !== status) return false;
return true;
});
list.sort(function (a, b) { return a.username.localeCompare(b.username); });
var pageSize = 50;
var totalPages = Math.max(1, Math.ceil(list.length / pageSize));
var page = Math.max(1, Math.min(totalPages, parseInt(options.page, 10) || 1));
var start = (page - 1) * pageSize;
return { users: list.slice(start, start + pageSize).map(pubUserRecord), page: page, pageSize: pageSize, total: list.length, totalPages: totalPages, summary: summary };
}

API.getAdminData = function () {
isAdmin();
var page = buildUserPage({});
return {
users: page.users, userSummary: page.summary, usersPage: { page: page.page, pageSize: page.pageSize, total: page.total, totalPages: page.totalPages },
quizzes: listQuizzesRaw(), paths: flatPaths(),
teams: TEAMS.map(function (t) { return { key: t.key, name: t.name, icon: t.icon }; }),
roles: ['admin', 'team_manager', 'learner'], me: ME.userId
};
};

API.listUsers = function (options) {
isAdmin();
return buildUserPage(options);
};

function mockPassword() {
var c = 'bcdfghjkmnpqrstvwxyz', v = 'aeiou', w = '';
for (var i = 0; i < 3; i++) w += c.charAt(Math.floor(Math.random() * c.length)) + v.charAt(Math.floor(Math.random() * v.length));
var d = String(1000 + Math.floor(Math.random() * 9000));
return w + '-' + d;
}
API.generatePassword = function () {
isAdmin();
return { password: mockPassword() };
};

function mockNormalizeToken(v) {
return String(v === null || v === undefined ? '' : v).trim().toLowerCase()
.replace(/[\u200c\u200d\u200e\u200f]/g, '').replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\s_\-]+/g, '');
}
var MOCK_HEADERS = {
fullName: ['نامکامل', 'نام', 'نامونامخانوادگی', 'fullname', 'name'],
username: ['یوزرنیم', 'یوزر', 'نامکاربری', 'username', 'user'],
password: ['پسورد', 'رمز', 'رمزعبور', 'کلمهعبور', 'password', 'pass'],
role: ['نقش', 'نقشکاربر', 'role'],
teams: ['تیمها', 'تیم', 'teams', 'team']
};
function mockParseCsv(text) {
var s = String(text || '').replace(/^\uFEFF/, '');
var first = (s.split(/\r?\n/).find(function (l) { return l.trim(); }) || '');
var sep = (first.split(';').length - 1 > first.split(',').length - 1) ? ';' : ',';
var rows = [], row = [], cell = '', q = false;
for (var i = 0; i < s.length; i++) {
var ch = s.charAt(i);
if (q) {
if (ch === '"') { if (s.charAt(i + 1) === '"') { cell += '"'; i++; } else q = false; }
else cell += ch;
} else if (ch === '"') q = true;
else if (ch === sep) { row.push(cell); cell = ''; }
else if (ch === '\r' || ch === '\n') { if (ch === '\r' && s.charAt(i + 1) === '\n') i++; row.push(cell); cell = ''; rows.push(row); row = []; }
else cell += ch;
}
if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
return rows;
}
function mockResolveTeam(tok) {
var n = String(tok || '').trim().toLowerCase();
var extra = { 'اکانت': 'account', 'تلهسلز': 'telesales' };
if (extra[n] && TEAMS.some(function (t) { return t.key === extra[n]; })) return extra[n];
var t = TEAMS.find(function (x) { return x.key === n || String(x.name).toLowerCase() === n; });
return t ? t.key : '';
}
function mockBuildImport(input) {
input = input || {};
var csv = String(input.csvText || '').trim();
if (!csv) {
if (String(input.driveUrl || input.driveFileId || '').trim()) err('در پیش‌نمایش فقط متن CSV پشتیبانی می‌شود؛ خواندن فایل درایو در Apps Script واقعی انجام می‌شود.');
err('متن CSV یا لینک فایل درایو را وارد کنید.');
}
var rows = mockParseCsv(csv);
var empty = function (r) { return !r.some(function (c) { return String(c === null || c === undefined ? '' : c).trim() !== ''; }); };
var hi = rows.findIndex(function (r) { return !empty(r); });
if (hi === -1) err('فایل خالی است.');
var cols = { fullName: -1, username: -1, password: -1, role: -1, teams: -1 };
rows[hi].forEach(function (cell, i) {
var k = mockNormalizeToken(cell);
if (!k) return;
Object.keys(MOCK_HEADERS).forEach(function (f) { if (cols[f] === -1 && MOCK_HEADERS[f].indexOf(k) !== -1) cols[f] = i; });
});
var labels = { fullName: 'نام کامل', username: 'یوزرنیم', password: 'پسورد', role: 'نقش', teams: 'تیم‌ها' };
var missing = Object.keys(cols).filter(function (f) { return cols[f] === -1; }).map(function (f) { return labels[f]; });
if (missing.length) err('ستون‌های لازم در فایل وجود ندارد: ' + missing.join('، ') + '.');
var seen = {};
var out = [];
for (var ri = hi + 1; ri < rows.length; ri++) {
if (empty(rows[ri])) continue;
var cells = rows[ri];
var cell = function (idx) { var v = cells[idx]; return v === null || v === undefined ? '' : String(v); };
var fullName = clean(cell(cols.fullName), 120);
var username = cell(cols.username).trim().toLowerCase();
var rawPassword = cell(cols.password).trim();
var rawRole = cell(cols.role).trim();
var rawTeams = cell(cols.teams).trim();
var errors = [];
if (!fullName) errors.push('نام کامل خالی است.');
if (!username) errors.push('یوزرنیم خالی است.');
else if (!/^[a-z0-9.]{3,50}$/.test(username)) errors.push('یوزرنیم بد است: یوزرنیم باید ۳ تا ۵۰ کاراکتر و فقط حروف کوچک انگلیسی، عدد و نقطه باشد.');
if (username) {
if (seen[username]) errors.push('یوزرنیم تکراری در فایل است.');
seen[username] = true;
if (userByUsername(username)) errors.push('این یوزرنیم قبلاً در سامانه ثبت شده است.');
}
if (rawPassword && (rawPassword.length < 8 || rawPassword.length > 100 || !/[A-Za-z]/.test(rawPassword) || !/[0-9]/.test(rawPassword))) errors.push('پسورد باید بین ۸ تا ۱۰۰ کاراکتر و شامل حرف و عدد باشد.');
var rtok = mockNormalizeToken(rawRole);
var role2 = !rtok ? 'learner' : (['learner', 'کارشناس', 'کاربر'].indexOf(rtok) !== -1 ? 'learner' : (['team_manager', 'teammanager', 'manager', 'مدیرتیم'].indexOf(rtok) !== -1 ? 'team_manager' : (['admin', 'مدیرسامانه', 'مدیر'].indexOf(rtok) !== -1 ? 'admin' : '')));
if (!role2) errors.push('نقش نامعتبر است: ' + rawRole);
var unknown = [], teams = [];
rawTeams.split(/[,;|،\/\n]+/).map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (tok) {
var k = mockResolveTeam(tok);
if (!k) unknown.push(tok); else if (teams.indexOf(k) === -1) teams.push(k);
});
if (unknown.length) errors.push('تیم ناشناخته: ' + unknown.join('، '));
if (role2 === 'admin' && !unknown.length) teams = TEAMS.map(function (t) { return t.key; });
if (role2 && role2 !== 'admin' && !unknown.length && !teams.length) errors.push('حداقل یک تیم انتخاب کنید.');
out.push({ rowNumber: ri + 1, fullName: fullName, username: username, password: rawPassword, passwordAuto: !rawPassword, role: role2 || rawRole, teams: teams, status: errors.length ? 'error' : 'valid', action: errors.length ? 'skip' : 'create', errors: errors });
}
if (!out.length) err('فایل هیچ ردیف داده‌ای ندارد.');
return out;
}
API.previewUserImport = function (input) {
isAdmin();
var rows = mockBuildImport(input);
return { ok: true, totalRows: rows.length, validCount: rows.filter(function (r) { return r.status === 'valid'; }).length, errorCount: rows.filter(function (r) { return r.status === 'error'; }).length, rows: rows };
};
API.importUsers = function (input) {
isAdmin();
var rows = mockBuildImport(input);
var created = [], skipped = [];
rows.forEach(function (r) {
if (r.status !== 'valid') { skipped.push(r); return; }
var pw = r.password || mockPassword();
var uid = 'u-imp-' + (++TOKEN_SEQ) + '-' + Date.now();
USERS.push({ userId: uid, username: r.username, password: pw, fullName: r.fullName, name: r.fullName, email: r.username + '@bimebazar.com', role: r.role, teams: r.teams.slice(), status: 'active', active: true, mustChangePassword: true, createdAt: new Date().toISOString(), lastLoginAt: '', lastSeenAt: '' });
created.push({ rowNumber: r.rowNumber, userId: uid, fullName: r.fullName, username: r.username, password: pw, role: r.role, teams: r.role === 'admin' ? TEAMS.map(function (t) { return t.key; }) : r.teams.slice(), status: 'active' });
});
return { ok: true, created: created, skipped: skipped, createdCount: created.length, skippedCount: skipped.length, aborted: false, abortError: '' };
};

API.getTeamContent = function (teamKey) {
if (['admin', 'team_manager'].indexOf(ME.role) === -1) err('شما دسترسی لازم برای این عملیات را ندارید.');
var team = myTeams().find(function (t) { return t.key === teamKey; });
if (!team) err('به این تیم دسترسی ندارید.');
var out = [];
function walk(parentId, prefix) {
ITEMS.filter(function (x) { return x.parentId === parentId; }).sort(function (a, b) { return a.kind === b.kind ? a.name.localeCompare(b.name, 'fa') : (a.kind === 'folder' ? -1 : 1); }).forEach(function (x) {
if (out.length >= 500) return;
if (x.kind === 'folder') walk(x.id, prefix + x.name + ' / ');
else out.push({ id: x.id, name: x.name, path: prefix + x.name });
});
}
walk(team.id, '');
return { teamKey: team.key, teamName: team.name, items: out };
};

API.getQuizAdmin = function (itemId) {
isAdmin();
var z = QUIZZES[itemId];
if (!z) err('آزمون پیدا نشد.');
return { itemId: itemId, itemName: z.itemName, passScore: z.passScore, active: z.active, questions: z.questions.map(function (x) { return { q: x.q, options: x.options.slice(), answer: x.answer }; }) };
};

API.saveQuiz = function (payload) {
isAdmin();
payload = payload || {};
if (!validId(payload.itemId)) err('محتوای آزمون معتبر نیست.');
var it = itemById(payload.itemId);
if (!it) err('محتوای انتخاب‌شده در پوشه‌های تیم‌ها پیدا نشد. ابتدا محتوا را در درایو قرار دهید.');
var name = clean(payload.itemName, 200);
if (!name) err('نام آزمون لازم است.');
var pass = Math.min(100, Math.max(1, Math.round(Number(payload.passScore) || 70)));
var questions = normalizeQuestions(payload.questions);
QUIZZES[payload.itemId] = { itemId: payload.itemId, itemName: name, passScore: pass, active: toBool(payload.active), questions: questions };
return { ok: true, itemId: payload.itemId };
};

API.deleteQuiz = function (itemId) {
isAdmin();
if (!QUIZZES[itemId]) err('آزمون پیدا نشد.');
delete QUIZZES[itemId];
return { ok: true };
};

API.saveUser = function (payload) {
isAdmin();
payload = payload || {};
var username = String(payload.username || '').trim().toLowerCase();
if (!/^[a-z0-9.]{3,50}$/.test(username)) err('یوزرنیم باید ۳ تا ۵۰ کاراکتر و فقط شامل حروف کوچک انگلیسی، عدد و نقطه باشد.');
var fullName = clean(payload.fullName || payload.name, 120);
if (!fullName) err('نام کامل لازم است.');
var role2 = String(payload.role || '').trim();
if (['admin', 'team_manager', 'learner'].indexOf(role2) === -1) err('نقش معتبر نیست.');
var teams = TEAMS.map(function (t) { return t.key; }).filter(function (k) { return (payload.teams || []).indexOf(k) !== -1; });
if (role2 === 'admin') teams = TEAMS.map(function (t) { return t.key; });
if (role2 !== 'admin' && !teams.length) err('برای این نقش حداقل یک تیم انتخاب کنید.');
var status = payload.status === 'disabled' ? 'disabled' : 'active';
var active = status === 'active';
var pw = payload.password ? String(payload.password) : '';
if (pw && (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw))) err('پسورد باید بین ۸ تا ۱۰۰ کاراکتر و شامل حرف و عدد باشد.');
var existing = payload.userId ? userById(payload.userId) : null;
if (payload.userId && !existing) err('کاربر پیدا نشود.');
var other = userByUsername(username);
if (other && (!existing || other.userId !== existing.userId)) err('این یوزرنیم قبلاً ثبت شده است.');
var admins = USERS.filter(function (u) { return u.role === 'admin' && u.status === 'active'; }).length;
if (existing && existing.role === 'admin' && existing.status === 'active' && (role2 !== 'admin' || status !== 'active') && admins <= 1) err('حداقل یک مدیر فعال باید در سامانه باقی بماند.');
if (!existing && !pw) err('برای کاربر جدید تعیین پسورد لازم است.');
if (existing) {
existing.username = username; existing.fullName = fullName; existing.name = fullName; existing.role = role2; existing.teams = teams; existing.status = status; existing.active = active;
if (pw) existing.password = pw;
} else {
var uid = 'u-' + (++TOKEN_SEQ) + '-' + Date.now();
USERS.push({ userId: uid, username: username, password: pw, fullName: fullName, name: fullName, email: username, role: role2, teams: teams, status: status, active: active, mustChangePassword: true, createdAt: new Date().toISOString(), lastLoginAt: '', lastSeenAt: '' });
existing = USERS[USERS.length - 1];
}
if (existing.userId === ME.userId) { ME.fullName = fullName; ME.name = fullName; ME.role = role2; ME.teams = teams; }
return { ok: true, userId: existing.userId, username: username, user: pubUserRecord(existing) };
};

API.deleteUser = function (userId) {
isAdmin();
var target = String(userId || '').trim();
if (!target) err('شناسه کاربر معتبر نیست.');
if (target === ME.userId) err('نمی‌توانید حساب خودتان را حذف کنید.');
var idx = USERS.findIndex(function (u) { return u.userId === target; });
if (idx === -1) err('کاربر پیدا نشد.');
var admins = USERS.filter(function (u) { return u.role === 'admin' && u.status === 'active'; }).length;
if (USERS[idx].role === 'admin' && USERS[idx].status === 'active' && admins <= 1) err('حداقل یک مدیر فعال باید در سامانه باقی بماند.');
USERS.splice(idx, 1);
return { ok: true };
};

API.getTeamPath = function (teamKey) {
if (['admin', 'team_manager'].indexOf(ME.role) === -1) err('شما دسترسی لازم برای این عملیات را ندارید.');
var team = myTeams().find(function (t) { return t.key === teamKey; });
if (!team) err('به این تیم دسترسی ندارید.');
var items = (PATHS[teamKey] || []).map(function (p) {
var it = itemById(p.itemId);
return { itemId: p.itemId, title: p.title, itemName: (it && it.name) || 'محتوای آموزشی', required: p.required, hasQuiz: !!QUIZZES[p.itemId] };
});
return { teamKey: teamKey, teamName: team.name, items: items };
};

API.savePath = function (payload) {
isAdmin();
payload = payload || {};
var teamKey = String(payload.teamKey || '');
var team = teamByKey(teamKey);
if (!team) err('تیم معتبر نیست.');
if (!Array.isArray(payload.items)) err('فهرست مراحل مسیر معتبر نیست.');
if (payload.items.length > 100) err('تعداد مراحل مسیر حداکثر ۱۰۰ است.');
var seen = {};
var cleanItems = payload.items.map(function (x, i) {
if (!validId(x && x.itemId)) err('شناسه مرحله ' + (i + 1) + ' معتبر نیست.');
if (seen[x.itemId]) err('یک محتوا دوبار در مسیر آمده است.');
seen[x.itemId] = true;
var it = itemById(x.itemId);
if (!it || it.teamKey !== teamKey) err('مرحله ' + (i + 1) + ' خارج از پوشه این تیم است.');
return { itemId: x.itemId, title: clean(x.title, 150), required: toBool(x.required) };
});
PATHS[teamKey] = cleanItems;
return { ok: true, count: cleanItems.length };
};

API.uploadContent = function (payload) {
isAdmin();
payload = payload || {};
var team = teamByKey(String(payload.teamKey || ''));
if (!team) err('تیم معتبر نیست.');
var name = clean(payload.name, 160).replace(/[\\/:*?"<>|]/g, '-');
var ext = (name.split('.').pop() || '').toLowerCase();
var allowed = ['pdf', 'ppt', 'pptx', 'doc', 'docx', 'xls', 'xlsx', 'mp4', 'webm', 'mp3', 'wav', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'zip'];
if (!name || allowed.indexOf(ext) === -1) err('این نوع فایل مجاز نیست.');
var id = 'up-' + Date.now();
ITEMS.push({ id: id, parentId: team.id, teamKey: team.key, name: name, kind: 'file', mime: payload.mimeType || 'application/octet-stream', size: Math.round(String(payload.dataBase64 || '').length * 0.75), modified: new Date().toISOString() });
return { ok: true, id: id, name: name };
};

API.archiveAttempts = function () {
isAdmin();
return { ok: true, archived: 0, remaining: ATTEMPTS.length, months: 12 };
};

API.sendReminderEmails = function (teamKey) {
isAdmin();
if (!teamByKey(teamKey)) err('تیم معتبر نیست.');
err('ارسال یادآور ایمیلی با ورود یوزر و پسورد غیرفعال است؛ شیت Users ستون ایمیل ندارد. این قابلیت در مرحله بعد بازطراحی می‌شود.');
};

API.getReports = function (teamKey) {
canReport();
var allowed = myTeams();
if (!allowed.length) err('به هیچ تیمی دسترسی ندارید.');
var selected = null;
if (teamKey && teamKey !== 'all') {
selected = allowed.find(function (t) { return t.key === teamKey; });
if (!selected) err('به این تیم دسترسی ندارید.');
}
var keys = selected ? [selected.key] : allowed.map(function (t) { return t.key; });
var nameOf = {};
USERS.forEach(function (u) { nameOf[u.email] = u.name; });
var teamOfItem = {};
ITEMS.forEach(function (it) { teamOfItem[it.id] = it.teamKey; });
var list = ATTEMPTS.filter(function (a) { return keys.indexOf(teamOfItem[a.itemId] || '') !== -1; }).slice();
var summaryMap = {}, quizMap = {};
list.forEach(function (a) {
var s = summaryMap[a.email] || (summaryMap[a.email] = { email: a.email, name: nameOf[a.email] || '', attempts: 0, passedItems: {}, lastAt: '' });
s.attempts++; if (a.passed) s.passedItems[a.itemId] = true; if (!s.lastAt || a.at > s.lastAt) s.lastAt = a.at;
var qm = quizMap[a.itemId] || (quizMap[a.itemId] = { itemId: a.itemId, itemName: a.itemName, team: teamOfItem[a.itemId] || '', attempts: 0, passed: 0 });
qm.attempts++; if (a.passed) qm.passed++;
});
list.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
var summary = Object.keys(summaryMap).map(function (k) {
var s = summaryMap[k];
return { email: s.email, name: s.name, attempts: s.attempts, passedCount: Object.keys(s.passedItems).length, lastAt: s.lastAt };
}).sort(function (a, b) { return (b.passedCount - a.passedCount) || a.email.localeCompare(b.email); });
var byQuiz = Object.keys(quizMap).map(function (k) {
var z = quizMap[k];
return { itemId: z.itemId, itemName: z.itemName, team: z.team, attempts: z.attempts, passed: z.passed, passRate: z.attempts ? Math.round((z.passed / z.attempts) * 100) : 0 };
}).sort(function (a, b) { return a.team.localeCompare(b.team) || (b.attempts - a.attempts); });
return {
selectedTeam: selected ? selected.key : 'all',
teams: allowed.map(function (t) { return { key: t.key, name: t.name }; }),
generatedAt: new Date().toISOString(), totalAttempts: list.length,
attempts: list.map(function (a) { return { at: a.at, email: a.email, name: nameOf[a.email] || '', itemId: a.itemId, itemName: a.itemName, score: a.score, passed: a.passed, team: teamOfItem[a.itemId] || '' }; }),
summary: summary, byQuiz: byQuiz
};
};

/* ---------------- احراز هویت پیش‌نمایش ---------------- */
API.doLogin = function (username, password) {
var uname = String(username || '').trim().toLowerCase();
var u = userByUsername(uname);
if (!u || String(u.password) !== String(password || '')) err('یوزر یا پسورد اشتباه است.');
if (u.status !== 'active') err('حساب شما غیرفعال شده است. با مدیر سامانه تماس بگیرید.');
var token = 'preview-' + (++TOKEN_SEQ) + '-' + Date.now() + '-' + Math.floor(Math.random() * 1e9);
SESSIONS[token] = { userId: u.userId, username: u.username };
var nowIso = new Date().toISOString();
u.lastLoginAt = nowIso; u.lastSeenAt = nowIso;
ME = u;
return { ok: true, token: token, user: pubUser(), mustChangePassword: !!u.mustChangePassword };
};
API.doLogout = function (token) { if (token) delete SESSIONS[token]; return { ok: true }; };
API.getSession = function (token) {
var u = requireToken(token);
return { userId: u.userId, username: u.username, fullName: u.fullName || u.name, name: u.name, role: u.role, teams: u.role === 'admin' ? TEAMS.map(function (t) { return t.key; }) : u.teams.slice(), status: u.status || 'active', menus: sessionMenus(u.role), mustChangePassword: !!u.mustChangePassword };
};
API.changePassword = function (token, current, next) {
var u = requireToken(token);
if (String(u.password) !== String(current || '')) err('پسورد فعلی اشتباه است.');
if (!next || String(next).length < 8 || !/[A-Za-z]/.test(next) || !/[0-9]/.test(next)) err('پسورد باید بین ۸ تا ۱۰۰ کاراکتر و شامل حرف و عدد باشد.');
if (String(next) === String(current)) err('پسورد جدید باید با پسورد فعلی متفاوت باشد.');
u.password = String(next); u.mustChangePassword = false;
return { ok: true };
};
API.getUserPassword = function (token, userId) {
var me = requireToken(token); if (me.role !== 'admin') err('شما دسترسی لازم برای این عملیات را ندارید.');
var u = userById(userId); if (!u) err('کاربر پیدا نشود.');
return { userId: u.userId, username: u.username, password: String(u.password || '') };
};
API.setUserPassword = function (token, userId, newPassword) {
var me = requireToken(token); if (me.role !== 'admin') err('شما دسترسی لازم برای این عملیات را ندارید.');
var u = userById(userId); if (!u) err('کاربر پیدا نشود.');
if (!newPassword || String(newPassword).length < 8 || !/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) err('پسورد باید بین ۸ تا ۱۰۰ کاراکتر و شامل حرف و عدد باشد.');
u.password = String(newPassword); u.mustChangePassword = true;
return { ok: true, user: pubUserRecord(u) };
};

var RAW_API = {};
Object.keys(API).forEach(function (k) { RAW_API[k] = API[k]; });
var AUTH_API = ['doLogin', 'doLogout', 'getSession', 'changePassword', 'getUserPassword', 'setUserPassword'];
Object.keys(RAW_API).forEach(function (name) {
if (AUTH_API.indexOf(name) !== -1) return;
API[name] = function (token) {
requireToken(token);
var args = Array.prototype.slice.call(arguments, 1);
return RAW_API[name].apply(null, args);
};
});
API.DEMO_ACCOUNTS = [
{ username: 'hadi', password: 'Admin@123', label: 'مدیر سامانه' },
{ username: 'maryam', password: 'Manager@123', label: 'مدیر تیم' },
{ username: 'sara', password: 'Learner@123', label: 'کارشناس' }
];

window.AcademyMock = API;

// در پیش‌نمایش، باز کردن لینک درایو فقط پیام نمایش می‌دهد.
window.open = function (url) {
var note = document.getElementById('pvNote');
if (note) { note.textContent = 'در پیش‌نمایش، باز کردن فایل واقعی درایو غیرفعال است.'; note.classList.add('show'); setTimeout(function () { note.classList.remove('show'); }, 2600); }
return null;
};
})();
