/**
* شبیه‌ساز سرور برای پیش‌نمایش مرورگری (فقط برای docs/ui-preview.html).
* همه داده‌ها در حافظه مرورگر است و هیچ ارتباطی با Google ندارد.
*/
(function () {
'use strict';

var SESSIONS = {};
try { SESSIONS = JSON.parse(sessionStorage.getItem('academy-preview-sessions') || '{}') || {}; } catch (e) { SESSIONS = {}; }
function saveSessions() { try { sessionStorage.setItem('academy-preview-sessions', JSON.stringify(SESSIONS)); } catch (e) { /* بی‌اهمیت */ } }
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
{ key: 'account', name: 'Account', aliases: ['Account', 'اکانت'], color: 'blue', icon: '◈', id: 't-account' },
{ key: 'mlm', name: 'MLM', aliases: ['MLM'], color: 'orange', icon: '◇', id: 't-mlm' },
{ key: 'bnpl', name: 'BNPL', aliases: ['BNPL'], color: 'green', icon: '▣', id: 't-bnpl' },
{ key: 'telesales', name: 'Tele Sales', aliases: ['Tele Sales', 'Telesales', 'تله‌سلز'], color: 'purple', icon: '◉', id: 't-telesales' }
];
var PAGE = 6;

function q(text, options, answer, source) { return { q: text, options: options, answer: answer, source: source || '' }; }

var ITEMS = [
{ id: 'f-acc-guide', parentId: 't-account', teamKey: 'account', name: 'راهنمای شروع کار', kind: 'folder', mime: 'application/vnd.google-apps.folder' },
{ id: 'i-acc-welcome', parentId: 'f-acc-guide', teamKey: 'account', name: 'خوش‌آمدگویی و آشنایی با شرکای بیمه بازار.pdf', kind: 'file', mime: 'application/pdf', size: 1843200, modified: '2026-12-18T09:00:00Z' },
{ id: 'i-acc-video', parentId: 'f-acc-guide', teamKey: 'account', name: 'ویدیو معرفی سامانه.mp4', kind: 'file', mime: 'video/mp4', size: 25165824, modified: '2026-12-17T12:00:00Z' },
{ id: 'i-acc-doc', parentId: 'f-acc-guide', teamKey: 'account', name: 'راهنمای ورود به حساب کاربری.docx', kind: 'file', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', size: 245760, modified: '2026-12-16T08:30:00Z' },
{ id: 'f-acc-products', parentId: 't-account', teamKey: 'account', name: 'محصولات و خدمات', kind: 'folder', mime: 'application/vnd.google-apps.folder' },
{ id: 'i-acc-product', parentId: 'f-acc-products', teamKey: 'account', name: 'معرفی محصولات شرکای بیمه بازار.pdf', kind: 'file', mime: 'application/pdf', size: 3145728, modified: '2026-12-15T10:00:00Z' },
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
addQuiz('i-acc-welcome', 'آزمون آشنایی با شرکای بیمه بازار', 70, [
q('هدف اصلی آکادمی یادگیری چیست؟', ['ثبت و پیگیری مسیر یادگیری', 'حذف آموزش‌های سازمانی', 'جایگزینی جلسات کاری'], 0, 'خوش‌آمدگویی و آشنایی با شرکای بیمه بازار.pdf — بخش ۱'),
q('برای ثبت نتیجه آزمون چه چیزی لازم است؟', ['ارسال پاسخ‌ها', 'تغییر نام پوشه', 'دانلود فایل'], 0),
q('اگر در آزمون قبول نشوید چه می‌توانید بکنید؟', ['هیچ کاری نمی‌توانید بکنید', 'دوباره تلاش کنید', 'پوشه را حذف کنید'], 1),
q('پیشرفت شما در بخش «پیشرفت من» بر اساس چه چیزی است؟', ['تعداد فایل‌ها', 'تلاش‌های ثبت‌شده آزمون', 'زمان ورود'], 1)
]);
addQuiz('i-acc-product', 'آزمون معرفی محصولات', 70, [
q('برای معرفی درست محصول، اول باید چه چیزی را بدانید؟', ['شرایط و پوشش هر محصول', 'رنگ صفحه', 'نام همکار'], 0),
q('مناسب‌ترین زمان معرفی بیمه تکمیلی به مشتری تازه چیست؟', ['پس از شناخت نیاز او', 'قبل از سلام و احوال‌پرسی', 'هرگز'], 0, 'معرفی محصولات شرکای بیمه بازار.pdf — بخش ۲'),
q('کدام مورد از ارکان یک معرفی خوب است؟', ['استفاده از زبان ساده و مثال', 'صحبت با اصطلاحات پیچیده', 'عجله در بستن قرارداد'], 0)
]);
addQuiz('i-mlm-intro', 'آزمون مدل شبکه بازاریابی', 60, [
q('هدف اصلی شبکه بازاریابی شرکای بیمه بازار چیست؟', ['توسعه فروش با معرفی افراد', 'کاهش نیروی فروش', 'حذف محصولات'], 0),
q('اولین قدم در جذب همکار جدید چیست؟', ['بیان شفاف مزایا و شرایط', 'وعده درآمد قطعی', 'امضای قرارداد فوری'], 0, 'آشنایی با مدل شبکه بازاریابی.pdf — بخش ۳'),
q('گزارش هفتگی چه کمکی می‌کند؟', ['پیدا کردن نقطه‌های ضعف و پیشرفت', 'هیچ کمکی نمی‌کند', 'فقط برای مدیر است'], 0)
]);
addQuiz('i-bnpl-product', 'آزمون خرید اقساطی', 70, [
q('خرید اقساطی برای چه کسانی مناسب است؟', ['مشتریانی که نیاز دارند هزینه را تقسیم کنند', 'فقط مشتریان نقد', 'همه بدون بررسی'], 0),
q('پیش از ثبت درخواست خرید اقساطی چه چیزی باید بررسی شود؟', ['توان بازپرداخت مشتری', 'رنگ لباس مشتری', 'تعداد همکاران دفتر'], 0, 'راهنمای خرید اقساطی.pdf — بخش ۲'),
q('کدام مورد از مدارک ضروری است؟', ['کارت ملی', 'کارت کتابخانه', 'گواهی ورزشی'], 0)
]);
addQuiz('i-tel-script', 'آزمون اسکریپت تماس', 70, [
q('در شروع تماس فروش بهتر است چه بگویید؟', ['دلایل تماس و معرفی کوتاه خود', 'قیمت کامل فهرست', 'هیچ سلام و احوالپرسی'], 0, 'اسکریپت تماس فروش.pdf — صفحه ۳'),
q('اگر مشتری گفت وقت ندارد، بهترین کار چیست؟', ['تعیین زمان تماس بعدی', 'قطع صحبت و پایان تماس', 'بلندتر صحبت کردن'], 0),
q('در پایان تماس چه چیزی را ثبت می‌کنید؟', ['خلاصه توافق و پیامد تماس', 'فقط نام مشتری', 'چیزی ثبت نمی‌شود'], 0)
]);

/* ---------------- هوش مصنوعی: داده نمونه (کاملاً شبیه‌سازی‌شده، بدون تماس واقعی) ---------------- */
var AI_MODELS = [
{ id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite — پیشنهادی، رایگان و کم‌مصرف' },
{ id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash-Lite — رایگان' },
{ id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash — رایگان با سهمیه کمتر' },
{ id: 'gemini-2.5-flash-lite', label: 'Gemini 2.5 Flash-Lite — نسخه قدیمی‌تر' }
];
var AI_STATE = { hasKey: true, keyHint: '••••7Qm2', model: 'gemini-3.5-flash-lite', triggerInstalled: true, cooldownUntil: '', seq: 5 };
var AI_QUEUE = [
{ jobId: 'j-mlm-0001', itemId: 'i-mlm-script', itemName: 'دفترچه سناریو تماس.pdf', status: 'ready', questionCount: 4, resultCount: 4, attempts: 1, requestedBy: 'hadi', requestedAt: '2026-12-26T08:00:00.000Z', startedAt: '2026-12-26T08:00:10.000Z', finishedAt: '2026-12-26T08:00:40.000Z', nextAttemptAt: '', model: 'gemini-3.5-flash-lite', error: '' },
{ jobId: 'j-acc-0002', itemId: 'i-acc-extra1', itemName: 'پرسش‌های متداول مشتریان.pdf', status: 'pending', questionCount: 3, resultCount: 0, attempts: 0, requestedBy: 'hadi', requestedAt: '2026-12-26T09:10:00.000Z', startedAt: '', finishedAt: '', nextAttemptAt: '', model: 'gemini-3.5-flash-lite', error: '' },
{ jobId: 'j-acc-0003', itemId: 'i-acc-policy', itemName: 'شیوه‌نامه پاسخگویی به مشتری.pdf', status: 'pending', questionCount: 4, resultCount: 0, attempts: 0, requestedBy: 'hadi', requestedAt: '2026-12-26T09:12:00.000Z', startedAt: '', finishedAt: '', nextAttemptAt: '', model: 'gemini-3.5-flash-lite', error: '' },
{ jobId: 'j-vid-0004', itemId: 'i-acc-calc', itemName: 'آموزش محاسبه خسارت.mp4', status: 'error', questionCount: 3, resultCount: 0, attempts: 1, requestedBy: 'hadi', requestedAt: '2026-12-26T07:40:00.000Z', startedAt: '2026-12-26T07:40:05.000Z', finishedAt: '2026-12-26T07:40:06.000Z', nextAttemptAt: '', model: 'gemini-3.5-flash-lite', error: 'برای این ویدیو زیرنویس پیدا نشد. یک فایل .vtt یا .srt با نام هم‌سان کنار ویدیو بگذارید (مثلاً «آموزش محاسبه خسارت.vtt»).' }
];
function aiQ(questionId, question, options, answerIndex, explanation, source, status, approvedAt) {
return { questionId: questionId, itemId: 'i-mlm-script', itemName: 'دفترچه سناریو تماس.pdf', question: question, options: options, answerIndex: answerIndex, explanation: explanation, source: 'دفترچه سناریو تماس.pdf — ' + source, status: status, jobId: 'j-mlm-0001', model: 'gemini-3.5-flash-lite', createdAt: '2026-12-26T08:00:40.000Z', updatedAt: approvedAt || '2026-12-26T08:00:40.000Z', approvedBy: approvedAt ? 'hadi' : '', approvedAt: approvedAt || '' };
}
var AI_QUESTIONS = [
aiQ('q-mlm-0001', 'در تماس اول با مشتری جدید، بهترین شروع چیست؟', ['معرفی کوتاه خود و گفتن دلیل تماس', 'خواندن کامل شرایط قرارداد', 'درخواست شماره کارت بانکی', 'قطع تماس و ارسال پیامک'], 0, 'شروع تماس باید کوتاه باشد و دلیل تماس را روشن بگوید.', 'بخش ۱', 'approved', '2026-12-26T09:00:00.000Z'),
aiQ('q-mlm-0002', 'وقتی مشتری می‌گوید فعلاً وقت ندارد، چه کاری درست است؟', ['بلندتر صحبت کردن', 'تعیین زمان تماس بعدی', 'پایان دادن به تماس', 'تکرار کامل معرفی محصول'], 1, 'احترام به وقت مشتری و تعیین زمان بعدی شانس تماس موفق را بیشتر می‌کند.', 'بخش ۲', 'approved', '2026-12-26T09:01:00.000Z'),
aiQ('q-mlm-0003', 'کدام جمله در معرفی مدل شبکه بازاریابی مناسب‌تر است؟', ['بیان شفاف مزایا و شرایط همکاری', 'وعده درآمد قطعی و بدون ریسک', 'مقایسه منفی با رقبا', 'پنهان کردن شرایط قرارداد'], 0, 'معرفی باید شفاف و بدون وعده قطعی باشد.', 'بخش ۳', 'pending_review', ''),
aiQ('q-mlm-0004', 'در پایان هر تماس چه چیزی باید ثبت شود؟', ['فقط نام مشتری', 'خلاصه توافق و نتیجه تماس', 'هیچ موردی لازم نیست', 'شماره تماس دوستان مشتری'], 1, 'ثبت خلاصه توافق پیگیری تماس بعدی را ساده می‌کند.', 'بخش ۲', 'rejected', '2026-12-26T09:02:00.000Z')
];
function aiApprovedFor(itemId) {
return AI_QUESTIONS.filter(function (q) { return q.itemId === itemId && q.status === 'approved'; }).map(function (q) {
return { q: q.question, options: q.options.slice(), answer: q.answerIndex, explanation: q.explanation, source: q.source, questionId: q.questionId, ai: true };
});
}
function combinedQuiz(itemId, includeInactive) {
var z = QUIZZES[itemId];
if (z && !z.active && !includeInactive) return null;
var ai = aiApprovedFor(itemId);
var base = z ? z.questions : [];
if (!base.length && !ai.length) return null;
var it = itemById(itemId);
return { itemId: itemId, itemName: (z && z.itemName) || (ai[0] && ai[0].itemName) || (it && it.name) || '', passScore: z ? z.passScore : 70, active: z ? z.active : true, questions: base.concat(ai).slice(0, 10) };
}
/* ---------------- آزمون منصفانه: تنظیمات، تصادفی‌سازی و نشست زمان‌دار ---------------- */
var EXAM_STATE = { timeLimitMinutes: 10, shuffleQuestions: true, shuffleOptions: true, allowBack: true };
var EXAM_SESSIONS = {};
var MOCK_EXAM_GRACE_MS = 60000;
function mockExamSettings() {
return { timeLimitMinutes: Number(EXAM_STATE.timeLimitMinutes) || 0, untimed: !Number(EXAM_STATE.timeLimitMinutes), shuffleQuestions: !!EXAM_STATE.shuffleQuestions, shuffleOptions: !!EXAM_STATE.shuffleOptions, allowBack: !!EXAM_STATE.allowBack };
}
function mockShuffle(list) {
var a = list.slice();
for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
return a;
}
function mockBuildExamOrder(questions) {
var idx = questions.map(function (q, i) { return i; });
if (EXAM_STATE.shuffleQuestions) idx = mockShuffle(idx);
return idx.map(function (qi) {
var opts = [];
for (var j = 0; j < questions[qi].options.length; j++) opts.push(j);
if (EXAM_STATE.shuffleOptions) opts = mockShuffle(opts);
return { qi: qi, opts: opts };
});
}
function mockIdentityOrder(questions) {
return questions.map(function (q, i) { var opts = []; for (var j = 0; j < q.options.length; j++) opts.push(j); return { qi: i, opts: opts }; });
}
function mockDisplayQuestions(questions, order) {
return order.map(function (o, di) {
var q = questions[o.qi];
return { displayIndex: di, origIndex: o.qi, q: q.q, options: o.opts.map(function (k) { return q.options[k]; }), correctDisplay: o.opts.indexOf(Number(q.answer)), correctOrig: Number(q.answer), source: q.source || '' };
});
}
function mockCreateExamSession(kind, id, questions) {
var now = Date.now();
var limit = Number(EXAM_STATE.timeLimitMinutes) || 0;
var sid = 'ex-' + now.toString(36) + Math.floor(Math.random() * 1e9).toString(36);
var overrideSec = 0;
try { var mm = /[?&]mockExamSeconds=(\d+)/.exec(location.search || ''); if (mm) overrideSec = Number(mm[1]) || 0; } catch (e) { overrideSec = 0; }
var spanMs = overrideSec ? overrideSec * 1000 : limit * 60000;
EXAM_SESSIONS[sid] = { sessionId: sid, user: ME.email, kind: kind, id: String(id), startedAt: now, deadline: limit ? now + spanMs : 0, timeLimitMinutes: limit, order: mockBuildExamOrder(questions) };
return EXAM_SESSIONS[sid];
}
function mockLoadExamSession(sessionId, kind, id) {
var sid = String(sessionId || '').trim();
var sess = EXAM_SESSIONS[sid];
if (!sess) err('نشست آزمون منقضی شده است. آزمون را دوباره باز کنید.');
if (sess.user !== ME.email || sess.kind !== kind || sess.id !== String(id)) err('نشست آزمون با این آزمون هم‌خوان نیست. آزمون را دوباره باز کنید.');
if (sess.deadline && Date.now() > sess.deadline + MOCK_EXAM_GRACE_MS) err('زمان آزمون تمام شده است و پاسخ‌ها بعد از پایان وقت ثبت نمی‌شوند.');
return sess;
}
function mockExamRules(sess) {
return { sessionId: sess.sessionId, timeLimitMinutes: sess.timeLimitMinutes, untimed: !sess.timeLimitMinutes, allowBack: !!EXAM_STATE.allowBack, shuffleQuestions: !!EXAM_STATE.shuffleQuestions, shuffleOptions: !!EXAM_STATE.shuffleOptions, startedAt: new Date(sess.startedAt).toISOString(), deadline: sess.deadline ? new Date(sess.deadline).toISOString() : '' };
}
function mockGradeExam(questions, order, answers) {
var display = mockDisplayQuestions(questions, order);
var correct = 0;
var orig = questions.map(function () { return -1; });
var chosen = display.map(function (d, i) {
var a = Number(answers[i]);
var ok = isFinite(a) && Math.floor(a) === a && a >= 0 && a < d.options.length;
if (!ok) return -1;
orig[d.origIndex] = order[i].opts[a];
if (a === d.correctDisplay) correct++;
return a;
});
return { display: display, correct: correct, chosenDisplay: chosen, originalClean: orig };
}
var API = {};
API.getExamSettings = function () { return { settings: mockExamSettings() }; };
API.saveExamSettings = function (payload) {
isAdmin();
payload = payload || {};
var cur = mockExamSettings();
var rawM = payload.timeLimitMinutes;
var minutes = (rawM === undefined || rawM === null || rawM === '') ? cur.timeLimitMinutes : Number(rawM);
if (!isFinite(minutes) || Math.floor(minutes) !== minutes || minutes < 0 || minutes > 180) err('زمان آزمون باید عددی بین ۰ تا ۱۸۰ دقیقه باشد (۰ یعنی بدون زمان).');
function b(v, d) { if (v === undefined || v === null) return d; return v === true || v === 1 || v === '1' || v === 'true' || v === 'on'; }
EXAM_STATE = { timeLimitMinutes: minutes, shuffleQuestions: b(payload.shuffleQuestions, cur.shuffleQuestions), shuffleOptions: b(payload.shuffleOptions, cur.shuffleOptions), allowBack: b(payload.allowBack, cur.allowBack) };
return { ok: true, settings: mockExamSettings(), message: 'تنظیمات آزمون ذخیره شد: ' + (minutes ? ('زمان ' + minutes + ' دقیقه، ') : 'بدون زمان، ') + (EXAM_STATE.shuffleQuestions ? 'ترتیب سوال‌ها تصادفی، ' : 'ترتیب سوال‌ها ثابت، ') + (EXAM_STATE.shuffleOptions ? 'ترتیب گزینه‌ها تصادفی' : 'ترتیب گزینه‌ها ثابت') + (EXAM_STATE.allowBack ? '، بازگشت به سوال قبلی مجاز.' : '، بازگشت به سوال قبلی غیرفعال.') };
};

function aiSettingsPayload() {
return { hasKey: AI_STATE.hasKey, keyHint: AI_STATE.hasKey ? AI_STATE.keyHint : '', model: AI_STATE.model, models: AI_MODELS.map(function (m) { return { id: m.id, label: m.label }; }), triggerInstalled: AI_STATE.triggerInstalled, triggerError: AI_STATE.triggerInstalled ? '' : (AI_STATE.triggerError || '') };
}
function aiQueueSummary() {
var s = { pending: 0, running: 0, ready: 0, error: 0 };
AI_QUEUE.forEach(function (j) { if (s[j.status] !== undefined) s[j.status]++; });
return s;
}
function aiQuestionSummary() {
var s = { pending: 0, approved: 0, rejected: 0, total: AI_QUESTIONS.length };
AI_QUESTIONS.forEach(function (q) { if (q.status === 'pending_review') s.pending++; else if (q.status === 'approved') s.approved++; else if (q.status === 'rejected') s.rejected++; });
return s;
}
function requireAiKey() {
if (!AI_STATE.hasKey) err('کلید Gemini ثبت نشده است. ابتدا در بخش هوش مصنوعی کلید را وارد و ذخیره کنید.');
}

var USERS = [
{ userId: 'u-hadi', username: 'hadi', password: 'Admin@123', fullName: 'هادی آقایی', name: 'هادی آقایی', email: 'hadi@bimebazar.com', role: 'admin', teams: ['account', 'mlm', 'bnpl', 'telesales'], status: 'active', active: true, mustChangePassword: false },
{ userId: 'u-maryam', username: 'maryam', password: 'Manager@123', fullName: 'مریم رضایی', name: 'مریم رضایی', email: 'maryam@bimebazar.com', role: 'team_manager', teams: ['account', 'mlm'], status: 'active', active: true, mustChangePassword: false },
{ userId: 'u-omid', username: 'omid', password: 'Manager@123', fullName: 'امید رحیمی', name: 'امید رحیمی', email: 'omid@bimebazar.com', role: 'team_manager', teams: ['bnpl', 'telesales'], status: 'active', active: true, mustChangePassword: false },
{ userId: 'u-sara', username: 'sara', password: 'Learner@123', fullName: 'سارا محمدی', name: 'سارا محمدی', email: 'sara@bimebazar.com', role: 'learner', teams: ['account', 'mlm'], status: 'active', active: true, mustChangePassword: false },
{ userId: 'u-reza', username: 'reza', password: 'Learner@123', fullName: 'رضا کریمی', name: 'رضا کریمی', email: 'reza@bimebazar.com', role: 'learner', teams: ['mlm', 'bnpl'], status: 'active', active: true, mustChangePassword: false },
{ userId: 'u-mina', username: 'mina', password: 'Learner@123', fullName: 'مینا احمدی', name: 'مینا احمدی', email: 'mina@bimebazar.com', role: 'learner', teams: ['bnpl', 'telesales'], status: 'active', active: true, mustChangePassword: false },
{ userId: 'u-ali', username: 'ali', password: 'Learner@123', fullName: 'علی نوری', name: 'علی نوری', email: 'ali@bimebazar.com', role: 'learner', teams: ['account'], status: 'active', active: true, mustChangePassword: false },
{ userId: 'u-nima', username: 'nima', password: 'Learner@123', fullName: 'نیما صادقی', name: 'نیما صادقی', email: 'nima@bimebazar.com', role: 'learner', teams: ['account', 'telesales'], status: 'active', active: true, mustChangePassword: false },
{ userId: 'u-parisa', username: 'parisa', password: 'Learner@123', fullName: 'پریسا رستمی', name: 'پریسا رستمی', email: 'parisa@bimebazar.com', role: 'learner', teams: ['telesales'], status: 'disabled', active: false, mustChangePassword: false },
{ userId: 'u-zahra', username: 'zahra', password: 'Learner@123', fullName: 'زهرا کاظمی', name: 'زهرا کاظمی', email: 'zahra@bimebazar.com', role: 'learner', teams: ['account', 'mlm'], status: 'active', active: true, mustChangePassword: false },
{ userId: 'u-hossein', username: 'hossein', password: 'Learner@123', fullName: 'حسین مرادی', name: 'حسین مرادی', email: 'hossein@bimebazar.com', role: 'learner', teams: ['mlm'], status: 'active', active: true, mustChangePassword: false },
{ userId: 'u-fatemeh', username: 'fatemeh', password: 'Learner@123', fullName: 'فاطمه قاسمی', name: 'فاطمه قاسمی', email: 'fatemeh@bimebazar.com', role: 'learner', teams: ['bnpl'], status: 'active', active: true, mustChangePassword: false },
{ userId: 'u-mahdi', username: 'mahdi', password: 'Learner@123', fullName: 'مهدی توکلی', name: 'مهدی توکلی', email: 'mahdi@bimebazar.com', role: 'learner', teams: ['telesales', 'account'], status: 'active', active: true, mustChangePassword: false }
];

var PRESENCE = {};
function nowIso() { return new Date().toISOString(); }
function presenceFor(u) {
var now = Date.now();
var sheetTs = u && u.lastSeenAt ? Date.parse(u.lastSeenAt) : 0;
var base = isFinite(sheetTs) ? sheetTs : 0;
var cached = u ? (Number(PRESENCE[u.userId]) || 0) : 0;
var latest = Math.max(base, cached);
return { online: !!latest && (now - latest) <= 90000, lastSeenAt: latest ? new Date(latest).toISOString() : '' };
}

['u-hadi','u-maryam','u-omid','u-sara','u-reza','u-mina'].forEach(function (id, i) {
var u = USERS.find(function (x) { return x.userId === id; });
if (!u) return;
u.lastLoginAt = new Date(Date.UTC(2026, 11, 25 - (i % 3), 8 + i, 10, 0)).toISOString();
u.lastSeenAt = new Date(Date.now() - (i % 2 ? 30 : 8) * 3600000).toISOString();
});
['u-sara', 'u-reza'].forEach(function (id) { PRESENCE[id] = Date.now(); });
USERS.forEach(function (u) { if (PRESENCE[u.userId]) u.lastSeenAt = new Date(PRESENCE[u.userId]).toISOString(); });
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
function seedAttempt(email, itemId, score, passed, daysAgo, minute) {
var quiz = QUIZZES[itemId];
var at = new Date(Date.now() - daysAgo * 86400000 - (minute || 9) * 60000).toISOString();
ATTEMPTS.push({ at: at, email: email, itemId: itemId, itemName: quiz.itemName, score: score, passed: passed });
}
seedAttempt('sara@bimebazar.com', 'i-acc-welcome', 50, false, 40, 15);
seedAttempt('sara@bimebazar.com', 'i-acc-welcome', 75, true, 6, 10);
seedAttempt('sara@bimebazar.com', 'i-acc-welcome', 100, true, 2, 11);
seedAttempt('sara@bimebazar.com', 'i-acc-product', 67, false, 1, 14);
seedAttempt('reza@bimebazar.com', 'i-mlm-intro', 33, false, 35, 20);
seedAttempt('reza@bimebazar.com', 'i-mlm-intro', 100, true, 4, 9);
seedAttempt('mina@bimebazar.com', 'i-bnpl-product', 67, false, 8, 30);
seedAttempt('mina@bimebazar.com', 'i-bnpl-product', 100, true, 3, 13);
seedAttempt('ali@bimebazar.com', 'i-acc-welcome', 50, false, 2, 16);
seedAttempt('ali@bimebazar.com', 'i-acc-product', 33, false, 2, 25);
seedAttempt('nima@bimebazar.com', 'i-tel-script', 100, true, 1, 10);
seedAttempt('nima@bimebazar.com', 'i-acc-welcome', 75, true, 5, 12);
seedAttempt('nima@bimebazar.com', 'i-acc-product', 0, false, 3, 18);
seedAttempt('nima@bimebazar.com', 'i-acc-product', 100, true, 12, 22);
seedAttempt('nima@bimebazar.com', 'i-tel-script', 67, false, 18, 35);
seedAttempt('maryam@bimebazar.com', 'i-acc-welcome', 100, true, 7, 8);
seedAttempt('zahra@bimebazar.com', 'i-acc-welcome', 100, true, 1, 20);
seedAttempt('zahra@bimebazar.com', 'i-acc-product', 67, false, 0, 45);
seedAttempt('zahra@bimebazar.com', 'i-mlm-intro', 67, false, 5, 30);
seedAttempt('hossein@bimebazar.com', 'i-mlm-intro', 33, false, 15, 25);
seedAttempt('hossein@bimebazar.com', 'i-mlm-intro', 33, false, 2, 40);
seedAttempt('hossein@bimebazar.com', 'i-mlm-intro', 67, false, 1, 55);
seedAttempt('fatemeh@bimebazar.com', 'i-bnpl-product', 0, false, 1, 50);
seedAttempt('fatemeh@bimebazar.com', 'i-bnpl-product', 100, true, 20, 15);
seedAttempt('mahdi@bimebazar.com', 'i-tel-script', 67, false, 3, 25);
seedAttempt('mahdi@bimebazar.com', 'i-tel-script', 100, true, 16, 30);
seedAttempt('mahdi@bimebazar.com', 'i-acc-welcome', 100, true, 25, 35);

var VIEWS = {};
function seedView(email, itemId, daysAgo) {
if (!VIEWS[email]) VIEWS[email] = {};
VIEWS[email][itemId] = new Date(Date.now() - daysAgo * 86400000).toISOString();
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
seedView('zahra@bimebazar.com', 'i-acc-welcome', 1);
seedView('zahra@bimebazar.com', 'i-acc-product', 0);
seedView('hossein@bimebazar.com', 'i-mlm-intro', 1);
seedView('hossein@bimebazar.com', 'i-mlm-video', 2);
seedView('fatemeh@bimebazar.com', 'i-bnpl-product', 1);
seedView('mahdi@bimebazar.com', 'i-tel-script', 1);
seedView('mahdi@bimebazar.com', 'i-acc-welcome', 2);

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

/* ---------------- بخش‌های دیده‌نشده درس (نمونه شبیه‌سازی‌شده) ---------------- */
var GAPS = [];
function seedGap(gapId, email, itemId, questionIndex, questionText, source, status, daysAgo, actor) {
var u = USERS.find(function (x) { return x.email === email; });
var it = itemById(itemId);
var qz = QUIZZES[itemId];
var created = new Date(Date.now() - daysAgo * 86400000).toISOString();
var viewed = status === 'viewed' ? new Date(Date.now() - (daysAgo - 0.2) * 86400000).toISOString() : '';
GAPS.push({
  gapId: gapId, email: email, userId: u ? u.userId : '', fullName: u ? (u.fullName || u.name || '') : '',
  teamKey: it ? it.teamKey : '', itemId: itemId, itemName: (qz && qz.itemName) || (it ? it.name : ''), questionIndex: questionIndex,
  questionText: questionText, source: source || '', status: status || 'pending', createdAt: created,
  openedAt: status === 'viewed' ? created : '', viewedAt: viewed,
  resolvedBy: viewed ? (actor || (u ? u.username : '')) : '', resolvedByName: viewed ? (actor === 'hadi' ? 'هادی آقایی' : (u ? (u.fullName || u.name || '') : '')) : '', resolvedAt: viewed
});
}
seedGap('gap-sara-0001', 'sara@bimebazar.com', 'i-acc-product', 1, 'مناسب‌ترین زمان معرفی بیمه تکمیلی به مشتری تازه چیست؟', 'معرفی محصولات شرکای بیمه بازار.pdf — بخش ۲', 'pending', 1, '');
seedGap('gap-sara-0002', 'sara@bimebazar.com', 'i-acc-welcome', 0, 'هدف اصلی آکادمی یادگیری چیست؟', 'خوش‌آمدگویی و آشنایی با شرکای بیمه بازار.pdf — بخش ۱', 'viewed', 3, '');
seedGap('gap-ali-0001', 'ali@bimebazar.com', 'i-acc-product', 2, 'کدام مورد از ارکان یک معرفی خوب است؟', '', 'pending', 2, '');
seedGap('gap-zahra-0001', 'zahra@bimebazar.com', 'i-mlm-intro', 0, 'هدف اصلی شبکه بازاریابی شرکای بیمه بازار چیست؟', 'آشنایی با مدل شبکه بازاریابی.pdf — صفحه ۲', 'pending', 1, '');
seedGap('gap-reza-0001', 'reza@bimebazar.com', 'i-mlm-intro', 1, 'اولین قدم در جذب همکار جدید چیست؟', 'آشنایی با مدل شبکه بازاریابی.pdf — بخش ۳', 'pending', 0.5, '');
seedGap('gap-nima-0001', 'nima@bimebazar.com', 'i-acc-product', 0, 'برای معرفی درست محصول، اول باید چه چیزی را بدانید؟', 'معرفی محصولات شرکای بیمه بازار.pdf — بخش ۱', 'viewed', 2, 'hadi');
seedGap('gap-fatemeh-0001', 'fatemeh@bimebazar.com', 'i-bnpl-product', 1, 'پیش از ثبت درخواست خرید اقساطی چه چیزی باید بررسی شود؟', 'راهنمای خرید اقساطی.pdf — بخش ۲', 'pending', 0.3, '');
seedGap('gap-mahdi-0001', 'mahdi@bimebazar.com', 'i-tel-script', 0, 'در شروع تماس فروش بهتر است چه بگویید؟', 'اسکریپت تماس فروش.pdf — صفحه ۳', 'pending', 1.5, '');
seedGap('gap-hossein-0001', 'hossein@bimebazar.com', 'i-mlm-intro', 2, 'گزارش هفتگی چه کمکی می‌کند؟', 'آشنایی با مدل شبکه بازاریابی.pdf — بخش ۱', 'viewed', 4, '');

/* رکوردهای آزمایشی اضافی برای سنجش سرعت گزارش‌ها با چند هزار تلاش */
var __recMatch = (typeof location !== 'undefined') ? /[?&]mockRecords=(\d+)/.exec(location.search || '') : null;
if (__recMatch) {
var __wantRec = Math.min(8000, parseInt(__recMatch[1], 10) || 0);
var __quizIds = Object.keys(QUIZZES);
var __learners = USERS.filter(function (u) { return u.role === 'learner' && u.status !== 'disabled' && u.userId.indexOf('u-bulk-') !== 0; });
for (var __ri = 0; __ri < __wantRec && __learners.length && __quizIds.length; __ri++) {
var __ru = __learners[__ri % __learners.length];
var __qid = __quizIds[(__ri * 7 + __ru.username.length) % __quizIds.length];
var __z = QUIZZES[__qid];
var __score = [0, 33, 50, 67, 75, 100][__ri % 6];
ATTEMPTS.push({ at: new Date(Date.now() - (__ri % 45) * 86400000 - (__ri % 200) * 60000).toISOString(), email: __ru.email, itemId: __qid, itemName: __z.itemName, score: __score, passed: __score >= __z.passScore });
}
}

/* ---------------- کمک‌ها ---------------- */
function err(msg) { throw new Error(msg); }
function isAdmin() { if (ME.role !== 'admin') err('شما دسترسی لازم برای این عملیات را ندارید.'); }
function canReport() { if (['admin', 'team_manager'].indexOf(ME.role) === -1) err('شما دسترسی لازم برای این عملیات را ندارید.'); }
function myTeams() {
return TEAMS.filter(function (t) { return ME.role === 'admin' || ME.teams.indexOf(t.key) !== -1; });
}
function pubTeam(t) { return { key: t.key, name: t.name, aliases: (t.aliases || []).slice(), color: t.color, icon: t.icon, id: t.id }; }
function pubAdminTeam(t) { return { key: t.key, name: t.name, aliases: (t.aliases || []).slice(), color: t.color, icon: t.icon, folderId: t.id, order: 0, createdAt: '', updatedAt: '' }; }
function mockSheetInfo() { return { id: 'mock-sheet-001', url: 'https://docs.google.com/spreadsheets/d/mock-sheet-001/edit', name: 'داده‌های آکادمی شوراکا', source: 'configured', ready: true }; }
function pubUser() { return { userId: ME.userId, username: ME.username, fullName: ME.fullName || ME.name, name: ME.name, role: ME.role, teams: ME.role === 'admin' ? TEAMS.map(function (t) { return t.key; }) : ME.teams.slice(), status: ME.status || 'active', mustChangePassword: false }; }
function pubUserRecord(u) { var pr = presenceFor(u); return { userId: u.userId, username: u.username, fullName: u.fullName || u.name, name: u.name, role: u.role, teams: u.role === 'admin' ? TEAMS.map(function (t) { return t.key; }) : (u.teams || []).slice(), status: u.status || 'active', active: u.status !== 'disabled', online: pr.online, mustChangePassword: !!u.mustChangePassword, createdAt: u.createdAt || '', lastLoginAt: u.lastLoginAt || '', lastSeenAt: pr.lastSeenAt || u.lastSeenAt || '' }; }
function sessionMenus(role) { var m = ['home', 'library', 'progress', 'leaderboard']; if (role === 'admin' || role === 'team_manager') m.push('reports', 'gaps'); if (role === 'admin') m.push('admin'); return m; }
function itemById(id) { return ITEMS.find(function (x) { return x.id === id; }) || null; }
function teamByKey(k) { return TEAMS.find(function (t) { return t.key === k; }) || null; }
function activeQuizzes() {
var out = {};
Object.keys(QUIZZES).forEach(function (id) { if (QUIZZES[id].active) out[id] = combinedQuiz(id, false); });
var ids = {};
AI_QUESTIONS.forEach(function (q) {
if (q.status !== 'approved' || ids[q.itemId]) return;
ids[q.itemId] = true;
if (!QUIZZES[q.itemId]) out[q.itemId] = combinedQuiz(q.itemId, false);
});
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
function realItemName(id, fallback) {
var it = itemById(id);
if (it && it.name) return it.name;
var f = clean(fallback, 200);
return (f && f !== 'محتوای آموزشی') ? f : 'محتوای آموزشی';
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
title: realItemName(p.itemId, p.title || (m && m.itemName) || (it && it.name)),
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
return { itemId: id, itemName: z.itemName, passScore: z.passScore, active: z.active, questionCount: z.questions.length, aiCount: aiApprovedFor(id).length, error: '' };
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
if (list.length > 10) err('تعداد سوالات هر آزمون حداکثر ۱۰ سوال است.');
return list.map(function (x, i) {
var n = i + 1;
var text = clean(x && x.q, 1000);
if (!text) err('متن سوال ' + n + ' خالی است.');
if (!Array.isArray(x.options) || x.options.length < 2 || x.options.length > 8) err('سوال ' + n + ' باید بین ۲ تا ۸ گزینه داشته باشد.');
var opts = x.options.map(function (o) { return clean(o, 500); });
if (opts.some(function (o) { return !o; })) err('گزینه خالی در سوال ' + n + ' وجود دارد.');
var ans = Number(x.answer);
if (!isFinite(ans) || Math.floor(ans) !== ans || ans < 0 || ans >= opts.length) err('پاسخ درست سوال ' + n + ' معتبر نیست.');
var out = { q: text, options: opts, answer: ans };
if (x.questionId) out.questionId = String(x.questionId).slice(0, 80);
if (x.itemId) out.itemId = String(x.itemId).slice(0, 80);
return out;
});
}

/* ---------------- آزمون کلی، پیام‌ها، بررسی تیم و تاریخچه (نمونه) ---------------- */
var GLOBAL_EXAMS = [];
var NOTIFICATIONS = [];
var TEAM_REVIEWS = [];
var EXAM_HISTORY = [];
var MOCK_VER = 1;
function mockNow() { return new Date().toISOString(); }
function mockId(prefix) { return prefix + String(Date.now()) + String(Math.floor(Math.random() * 10000)); }
function mockApprovedQuestions() {
var out = [];
AI_QUESTIONS.forEach(function (q) {
if (q.status !== 'approved') return;
out.push({ questionId: q.questionId, itemId: q.itemId, itemName: q.itemName, q: q.question, options: q.options.slice(), answer: q.answerIndex, source: q.source || '' });
});
return out;
}
function mockGlobalStatus(e, nowMs) {
if (!e.active) return 'inactive';
var s = Date.parse(e.startAt), t = Date.parse(e.endAt);
if (isFinite(s) && nowMs < s) return 'upcoming';
if (isFinite(t) && nowMs > t) return 'closed';
return 'active';
}
function mockGlobalAllowed(e, u) {
if (u.role === 'admin') return true;
if (!e.teamKeys || !e.teamKeys.length) return true;
return (u.teams || []).some(function (k) { return e.teamKeys.indexOf(k) !== -1; });
}
function mockPeriod(iso) { var m = /^(\d{4})-(\d{2})/.exec(String(iso || '')); return m ? m[1] + '-' + m[2] : ''; }
function mockNotifFor(user) {
return NOTIFICATIONS.filter(function (n) { return n.email === user.email; }).sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
}
function mockNotifSummary() {
var unread = mockNotifFor(ME).filter(function (n) { return !n.readAt; }).length;
return { unread: unread };
}
function mockGlobalExamsForUser() {
var now = Date.now();
var list = GLOBAL_EXAMS.filter(function (e) { return e.active && mockGlobalAllowed(e, ME); });
return list.map(function (e) {
var mine = EXAM_HISTORY.filter(function (h) { return h.examType === 'global' && h.examId === e.examId && h.email === ME.email; });
var best = 0, passed = false, last = 0;
mine.forEach(function (h) { if (h.score > best) best = h.score; if (h.passed) passed = true; last = h.score; });
var status = mockGlobalStatus(e, now);
return { examId: e.examId, title: e.title, passScore: e.passScore, startAt: e.startAt, endAt: e.endAt, teamKeys: e.teamKeys.slice(), status: status, available: status === 'active', questionCount: e.questions.length, attempts: mine.length, bestScore: best, lastScore: mine.length ? last : 0, passed: passed };
}).sort(function (a, b) {
var rank = { active: 0, upcoming: 1, closed: 2, inactive: 3 };
return (rank[a.status] - rank[b.status]) || String(a.startAt).localeCompare(String(b.startAt));
});
}
function mockHistoryRows() {
var out = [], seen = {};
function add(r) {
var k = r.email + '|' + r.examType + '|' + r.examId + '|' + r.at + '|' + r.score;
if (seen[k]) return;
seen[k] = true; out.push(r);
}
ATTEMPTS.forEach(function (a) {
var u = USERS.find(function (x) { return x.email === a.email; });
var z = QUIZZES[a.itemId];
add({ attemptId: 'mh-lesson-' + a.email + '-' + a.at, at: a.at, email: a.email, userId: u ? u.userId : '', name: u ? (u.fullName || u.name) : 'کاربر حذف‌شده', teamKeys: u ? (u.teams || []).slice() : [], examType: 'lesson', examId: a.itemId, examTitle: a.itemName, period: mockPeriod(a.at), score: a.score, passed: a.passed, passScore: z ? z.passScore : 70, total: 0, correct: 0 });
});
EXAM_HISTORY.forEach(function (h) { add(h); });
out.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
return out;
}
function mockFilterHistory(rows, filters) {
var f = filters && typeof filters === 'object' ? filters : {};
var allowed = ME.role === 'admin' ? TEAMS.map(function (t) { return t.key; }) : (ME.teams || []);
var teamKey = String(f.teamKey || '').trim().toLowerCase();
var email = String(f.email || f.userId || '').trim().toLowerCase();
var type = String(f.examType || '').trim().toLowerCase();
var from = String(f.from || '').trim(), to = String(f.to || '').trim();
return rows.filter(function (r) {
if (ME.role !== 'admin' && !(r.teamKeys || []).some(function (k) { return allowed.indexOf(k) !== -1; })) return false;
if (teamKey && teamKey !== 'all' && (r.teamKeys || []).indexOf(teamKey) === -1) return false;
if (email && r.email.toLowerCase() !== email && String(r.userId || '').toLowerCase() !== email) return false;
if (type && type !== 'all' && r.examType !== type) return false;
var day = String(r.at || '').slice(0, 10);
if (from && day < from) return false;
if (to && day > to) return false;
return true;
});
}
function mockSummarizeHistory(rows) {
var pm = {}, em = {}, tm = {}, total = 0, passedCount = 0, best = 0;
rows.forEach(function (r) {
var p = r.period || mockPeriod(r.at) || 'نامشخص';
total += r.score; if (r.passed) passedCount++; if (r.score > best) best = r.score;
if (!pm[p]) pm[p] = { period: p, count: 0, sum: 0, best: 0, last: 0, passed: 0, lastAt: '' };
var x = pm[p]; x.count++; x.sum += r.score; if (r.score > x.best) x.best = r.score; if (r.passed) x.passed++; if (!x.lastAt || r.at > x.lastAt) { x.lastAt = r.at; x.last = r.score; }
if (!em[r.email]) em[r.email] = { email: r.email, userId: r.userId, name: r.name, teamKeys: r.teamKeys || [], count: 0, sum: 0, best: 0, last: 0, lastAt: '', passed: 0, periods: {} };
var e = em[r.email]; e.count++; e.sum += r.score; if (r.score > e.best) e.best = r.score; if (r.passed) e.passed++; if (!e.lastAt || r.at > e.lastAt) { e.lastAt = r.at; e.last = r.score; }
if (!e.periods[p]) e.periods[p] = { period: p, count: 0, sum: 0, best: 0 };
e.periods[p].count++; e.periods[p].sum += r.score; if (r.score > e.periods[p].best) e.periods[p].best = r.score;
(r.teamKeys || []).forEach(function (tk) {
if (!tm[tk]) tm[tk] = { teamKey: tk, count: 0, sum: 0, best: 0, last: 0, lastAt: '', passed: 0 };
var t = tm[tk]; t.count++; t.sum += r.score; if (r.score > t.best) t.best = r.score; if (r.passed) t.passed++; if (!t.lastAt || r.at > t.lastAt) { t.lastAt = r.at; t.last = r.score; }
});
});
var periods = Object.keys(pm).map(function (k) { var x = pm[k]; return { period: x.period, count: x.count, avg: Math.round(x.sum / x.count), best: x.best, last: x.last, passRate: Math.round(x.passed / x.count * 100), lastAt: x.lastAt }; }).sort(function (a, b) { return String(b.period).localeCompare(String(a.period)); });
var experts = Object.keys(em).map(function (k) {
var e = em[k];
var pl = Object.keys(e.periods).sort().map(function (pk) { var z = e.periods[pk]; return { period: pk, count: z.count, avg: Math.round(z.sum / z.count), best: z.best }; });
var rec = pl.slice(-2);
var trend = rec.length < 2 ? 'flat' : (rec[1].avg > rec[0].avg ? 'up' : (rec[1].avg < rec[0].avg ? 'down' : 'flat'));
return { email: e.email, userId: e.userId, name: e.name, teamKeys: e.teamKeys, count: e.count, avg: Math.round(e.sum / e.count), best: e.best, last: e.last, lastAt: e.lastAt, passRate: Math.round(e.passed / e.count * 100), trend: trend, periods: pl };
}).sort(function (a, b) { return (b.avg - a.avg) || String(b.lastAt).localeCompare(String(a.lastAt)); });
var teams = Object.keys(tm).map(function (k) { var t = tm[k], tc = teamByKey(k); return { teamKey: k, teamName: tc ? tc.name : k, count: t.count, avg: Math.round(t.sum / t.count), best: t.best, last: t.last, lastAt: t.lastAt, passRate: Math.round(t.passed / t.count * 100) }; });
var sorted = rows.slice().sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
return { summary: { count: rows.length, avg: rows.length ? Math.round(total / rows.length) : 0, best: best, last: sorted[0] ? sorted[0].score : 0, lastAt: sorted[0] ? sorted[0].at : '', passRate: rows.length ? Math.round(passedCount / rows.length * 100) : 0, passed: passedCount }, periods: periods, experts: experts, teams: teams };
}

/* ---------------- API ---------------- */

function adminChunkHtml() {
  if (typeof window === 'undefined' || typeof window.__ACADEMY_ADMIN_B64__ !== 'string') return '';
  var b64 = window.__ACADEMY_ADMIN_B64__;
  var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  var bytes = [];
  var buffer = 0, bits = 0;
  for (var i = 0; i < b64.length; i++) {
    var c = b64.charAt(i);
    if (c === '=') break;
    var v = chars.indexOf(c);
    if (v === -1) continue;
    buffer = (buffer << 6) | v;
    bits += 6;
    if (bits >= 8) { bits -= 8; bytes.push((buffer >> bits) & 0xFF); }
  }
  var out = '';
  for (var j = 0; j < bytes.length;) {
    var b = bytes[j++];
    if (b < 128) out += String.fromCharCode(b);
    else if (b >= 192 && b < 224) out += String.fromCharCode(((b & 31) << 6) | (bytes[j++] & 63));
    else if (b >= 224 && b < 240) out += String.fromCharCode(((b & 15) << 12) | ((bytes[j++] & 63) << 6) | (bytes[j++] & 63));
    else {
      var cp = ((b & 7) << 18) | ((bytes[j++] & 63) << 12) | ((bytes[j++] & 63) << 6) | (bytes[j++] & 63);
      cp -= 0x10000;
      out += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 1023));
    }
  }
  return out;
}
function buildBootPayload() {
var boot = {
user: pubUser(), rootName: 'آکادمی یادگیری شرکا', teams: myTeams().map(pubTeam), pageSize: PAGE,
isAdmin: ME.role === 'admin', canReport: ME.role === 'admin' || ME.role === 'team_manager', demo: false,
mustChangePassword: !!ME.mustChangePassword, home: buildHomePayload()
};
if (ME.role === 'admin') boot.adminHtml = adminChunkHtml();
return boot;
}
API.getBootstrap = function () { return buildBootPayload(); };
API.getAdminBundle = function () {
  if (['admin', 'team_manager'].indexOf(ME.role) === -1) err('شما دسترسی لازم برای این عملیات را ندارید.');
  return { html: adminChunkHtml() };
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

function buildHomePayload() {
if (ME.role === 'admin' || ME.role === 'team_manager') {
return { user: pubUser(), teams: myTeams().map(pubTeam), dashboard: buildHomeDashboard(ME), notifications: mockNotifSummary() };
}
var L = learningState();
return {
user: pubUser(), teams: myTeams().map(pubTeam),
stats: { teams: myTeams().length, attempted: L.agg.items.length, passed: L.agg.passedCount, attempts: myAttempts().length, pathTotal: L.total, pathDone: L.done, pathPercent: L.percent },
path: L.items, nextTasks: L.nextTasks, quizzes: L.quizzes, recent: L.agg.recent, globalExams: mockGlobalExamsForUser(),
history: mockHistoryRows().filter(function (h) { return h.email === ME.email; }).slice(0, 100), gaps: gapSummaryFor(ME), notifications: mockNotifSummary()
};
}
API.getHome = function () { return buildHomePayload(); };

API.getMyProgress = function () {
var L = learningState();
var me = userById(ME.userId) || ME;
var profile = buildMockProfile(me, myTeams().map(function (t) { return t.key; }));
return { email: ME.email, items: L.agg.items, attempted: L.agg.items.length, passed: L.agg.passedCount, attempts: myAttempts().length, lessons: profile.lessons, quizzes: L.quizzes, path: L.items, pathTotal: L.total, pathDone: L.done, pathPercent: L.percent, usingDefaultPath: false, globalExams: mockGlobalExamsForUser(), history: mockHistoryRows().filter(function (h) { return h.email === ME.email; }).slice(0, 100), gaps: gapSummaryFor(ME), notifications: mockNotifSummary(), profile: profile };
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

/* ---------------- بخش‌های دیده‌نشده درس (شبیه‌سازی کامل) ---------------- */
function faToEnDigits(v) { return String(v === null || v === undefined ? '' : v).replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); }); }
function mockParseSource(source) {
var raw = clean(source, 300);
var out = { raw: raw, fileLabel: raw, section: '', sectionNum: 0, pageNum: 0, hasSection: false };
if (!raw) return out;
var body = raw; var sep = raw.lastIndexOf(' — ');
if (sep > 0) { out.fileLabel = raw.slice(0, sep).trim(); body = raw.slice(sep + 3).trim(); } else out.fileLabel = '';
var norm = faToEnDigits(body);
var sec = /بخش\s*(\d+)/.exec(norm);
if (sec) { out.sectionNum = Number(sec[1]); out.section = 'بخش ' + out.sectionNum; out.hasSection = true; }
var page = /صفحه\s*(\d+)/.exec(norm);
if (page) { out.pageNum = Number(page[1]); out.section = 'صفحه ' + out.pageNum; out.hasSection = true; }
if (!out.section) out.section = body || raw;
return out;
}
function mockGapKind(it) {
var mime = it ? String(it.mime || '') : '';
if (mime === 'application/pdf') return 'pdf';
if (mime.indexOf('video/') === 0) return 'video';
if (mime === 'application/vnd.google-apps.document' || mime.indexOf('text/') === 0) return 'text';
return 'other';
}
function mockTimeLabel(seconds) {
var s = Math.max(0, Math.floor(seconds || 0));
return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}
function mockGapGuide(g) {
var it = itemById(g.itemId);
var kind = mockGapKind(it);
var fileName = (it && it.name) || g.itemName || 'فایل درس';
var link = 'https://drive.google.com/file/d/' + g.itemId + '/view';
var src = mockParseSource(g.source);
var guide = { hasSource: !!src.raw, kind: kind, itemId: g.itemId, fileName: fileName, section: src.raw ? src.section : '', sectionText: '', link: link, seconds: 0, timeLabel: '', note: '' };
if (!src.raw) { guide.note = 'برای این سوال راهنمای بخش موجود نیست. فایل درس را باز کنید و بعد آن را «دیده‌شده» علامت بزنید.'; return guide; }
if (kind === 'pdf') { if (src.pageNum) guide.link = link + '#page=' + src.pageNum; return guide; }
var n = src.sectionNum || 1;
if (kind === 'video' && src.sectionNum) { guide.seconds = 40 * n + 5; guide.timeLabel = mockTimeLabel(guide.seconds); guide.link = link + '#t=' + guide.seconds; }
if (kind === 'video' || kind === 'text') {
  guide.sectionText = 'متن بخش ' + n + ' از فایل «' + fileName + '»: این بخش نکات کلیدی درس را توضیح می‌دهد و باید قبل از آزمون دوباره مرور شود.';
}
return guide;
}
function mockGapLockMessage(g) {
var lesson = g.itemName || 'این درس';
var src = mockParseSource(g.source);
if (g.source) return 'برای شرکت در آزمون «' + lesson + '» ابتدا «' + (src.section || g.source) + '» از فایل «' + (src.fileLabel || lesson) + '» را ببینید. در صفحه خانه یا پیشرفت من روی «رفتن به بخش» بزنید.';
return 'برای شرکت در آزمون «' + lesson + '» ابتدا فایل درس را باز کنید و مورد دیده‌نشده را «دیده‌شده» علامت بزنید. در صفحه خانه یا پیشرفت من روی «رفتن به بخش» بزنید.';
}
function mockGapPub(g, withGuide) {
var src = mockParseSource(g.source);
var it = itemById(g.itemId);
var kind = mockGapKind(it);
var fileName = (it && it.name) || g.itemName || 'فایل درس';
var base = 'https://drive.google.com/file/d/' + g.itemId + '/view';
var quickLink = (kind === 'pdf' && src.pageNum) ? base + '#page=' + src.pageNum : base;
var team = teamByKey(g.teamKey);
var pub = {
  gapId: g.gapId, email: g.email, fullName: g.fullName || g.email, teamKey: g.teamKey, teamName: team ? team.name : (g.teamKey || ''),
  itemId: g.itemId, itemName: g.itemName || fileName, questionIndex: g.questionIndex, questionText: g.questionText || '',
  source: g.source || '', hasSource: !!g.source, section: src.section, sectionNum: src.sectionNum, pageNum: src.pageNum,
  status: g.status, createdAt: g.createdAt, openedAt: g.openedAt || '', viewedAt: g.viewedAt || '',
  resolvedBy: g.resolvedBy || '', resolvedByName: g.resolvedByName || '', resolvedAt: g.resolvedAt || '',
  link: quickLink, kind: kind, fileName: fileName
};
if (withGuide) pub.guide = mockGapGuide(g);
return pub;
}
function gapSummaryFor(u) {
var mine = GAPS.filter(function (g) { return g.email === u.email; });
var pending = mine.filter(function (g) { return g.status === 'pending'; }).sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
var viewed = mine.filter(function (g) { return g.status === 'viewed'; }).sort(function (a, b) { return String(b.viewedAt || b.createdAt).localeCompare(String(a.viewedAt || a.createdAt)); });
return {
  pending: pending.map(function (g) { return mockGapPub(g, false); }),
  viewed: viewed.slice(0, 5).map(function (g) { return mockGapPub(g, false); }),
  pendingCount: pending.length, viewedCount: viewed.length
};
}
function pendingGapForItem(email, itemId) {
return GAPS.find(function (g) { return g.email === email && g.itemId === itemId && g.status === 'pending'; }) || null;
}
function createMockGaps(quiz, cleanAns, item) {
var created = [];
quiz.questions.forEach(function (x, i) {
  if (cleanAns[i] === Number(x.answer)) return;
  var existing = GAPS.find(function (g) { return g.email === ME.email && g.itemId === quiz.itemId && g.questionIndex === i && g.status === 'pending'; });
  if (existing) { created.push(existing); return; }
  var g = {
    gapId: 'gap-' + (++TOKEN_SEQ) + '-' + Date.now(), email: ME.email, userId: ME.userId, fullName: ME.fullName || ME.name || '',
    teamKey: item ? item.teamKey : '', itemId: quiz.itemId, itemName: quiz.itemName || '', questionIndex: i,
    questionText: x.q, source: x.source || '', status: 'pending', createdAt: new Date().toISOString(),
    openedAt: '', viewedAt: '', resolvedBy: '', resolvedByName: '', resolvedAt: ''
  };
  GAPS.push(g); created.push(g);
});
return created;
}

API.getQuiz = function (itemId) {
if (!validId(itemId)) err('شناسه محتوا معتبر نیست.');
var it = itemById(itemId);
if (!it || (ME.role !== 'admin' && ME.teams.indexOf(it.teamKey) === -1)) err('به این محتوا دسترسی ندارید.');
var z = combinedQuiz(itemId, false);
if (!z) err('برای این محتوا آزمونی تعریف نشده است.');
var lock = pendingGapForItem(ME.email, itemId);
if (lock) err(mockGapLockMessage(lock));
var sess = mockCreateExamSession('lesson', itemId, z.questions);
var display = mockDisplayQuestions(z.questions, sess.order);
var out = { itemId: itemId, itemName: z.itemName, passScore: z.passScore, kind: 'lesson', questions: display.map(function (x) { return { q: x.q, options: x.options.slice() }; }) };
var rules = mockExamRules(sess);
Object.keys(rules).forEach(function (k) { out[k] = rules[k]; });
return out;
};

API.submitQuiz = function (itemId, answers, sessionId) {
if (!Array.isArray(answers)) err('پاسخ‌ها معتبر نیستند.');
var it = itemById(itemId);
if (!it || (ME.role !== 'admin' && ME.teams.indexOf(it.teamKey) === -1)) err('به این محتوا دسترسی ندارید.');
var z = combinedQuiz(itemId, false);
if (!z) err('آزمون پیدا نشد.');
var lock = pendingGapForItem(ME.email, itemId);
if (lock) err(mockGapLockMessage(lock));
if (answers.length !== z.questions.length) err('تعداد پاسخ‌ها با تعداد سوالات برابر نیست.');
var sid = String(sessionId || '').trim();
var order;
if (sid) { var sess = mockLoadExamSession(sid, 'lesson', itemId); order = sess.order; }
else order = mockIdentityOrder(z.questions);
var graded = mockGradeExam(z.questions, order, answers);
var correct = graded.correct;
var cleanAns = graded.originalClean;
if (sid) delete EXAM_SESSIONS[sid];
var score = Math.round((correct / z.questions.length) * 100);
var passed = score >= z.passScore;
var tsIso = new Date().toISOString();
ATTEMPTS.push({ at: tsIso, email: ME.email, itemId: itemId, itemName: z.itemName, score: score, passed: passed });
EXAM_HISTORY.push({ attemptId: mockId('ah-lesson-'), at: tsIso, email: ME.email, userId: ME.userId, name: ME.fullName || ME.name, teamKeys: (ME.teams || []).slice(), examType: 'lesson', examId: itemId, examTitle: z.itemName, period: mockPeriod(tsIso), score: score, passed: passed, passScore: z.passScore, total: z.questions.length, correct: correct });
var created = createMockGaps(z, cleanAns, it);
var gapByQ = {};
created.forEach(function (g) { gapByQ[g.questionIndex] = g; });
return {
score: score, passed: passed, correct: correct, total: z.questions.length, passScore: z.passScore,
review: graded.display.map(function (d, i) {
  var g = gapByQ[d.origIndex];
  return { q: d.q, options: d.options.slice(), correct: d.correctDisplay, chosen: graded.chosenDisplay[i], source: d.source, hasSource: !!d.source, gapId: g ? g.gapId : '' };
}),
gaps: created.map(function (g) { return mockGapPub(g, true); })
};
};

API.openLessonGap = function (gapId) {
var g = GAPS.find(function (x) { return x.gapId === gapId; });
if (!g) err('مورد دیده‌نشده پیدا نشد.');
if (g.email !== ME.email) err('این مورد برای شما ثبت نشده است.');
if (g.status === 'pending') {
  var now = new Date().toISOString();
  if (g.source) { g.status = 'viewed'; g.viewedAt = now; g.resolvedBy = ME.username; g.resolvedByName = ME.fullName || ME.name || ME.username; g.resolvedAt = now; }
  else if (!g.openedAt) g.openedAt = now;
}
return { ok: true, gap: mockGapPub(g, false), guide: mockGapGuide(g), needsConfirm: !g.source && g.status === 'pending', unlocked: g.status === 'viewed' };
};

API.markLessonGapViewed = function (gapId) {
var g = GAPS.find(function (x) { return x.gapId === gapId; });
if (!g) err('مورد دیده‌نشده پیدا نشد.');
if (g.email !== ME.email) err('این مورد برای شما ثبت نشده است.');
if (g.status === 'viewed') return { ok: true, gap: mockGapPub(g, false), alreadyViewed: true };
if (!g.source && !g.openedAt) err('ابتدا فایل درس را باز کنید، بعد آن را «دیده‌شده» علامت بزنید.');
var now = new Date().toISOString();
g.status = 'viewed'; g.viewedAt = now; g.resolvedBy = ME.username; g.resolvedByName = ME.fullName || ME.name || ME.username; g.resolvedAt = now;
return { ok: true, gap: mockGapPub(g, false), alreadyViewed: false };
};

API.resolveLessonGap = function (gapId) {
isAdmin();
var g = GAPS.find(function (x) { return x.gapId === gapId; });
if (!g) err('مورد دیده‌نشده پیدا نشد.');
if (g.status === 'viewed') return { ok: true, gap: mockGapPub(g, false), alreadyViewed: true };
var now = new Date().toISOString();
g.status = 'viewed'; g.viewedAt = now; g.resolvedBy = ME.username; g.resolvedByName = ME.fullName || ME.name || ME.username; g.resolvedAt = now;
return { ok: true, gap: mockGapPub(g, false), alreadyViewed: false };
};

function buildMockLessonGapsAdmin(options) {
canReport();
options = options && typeof options === 'object' ? options : {};
var allowed = myTeams().map(function (t) { return t.key; });
var wantedTeam = String(options.teamKey || '').trim();
if (wantedTeam && wantedTeam !== 'all' && allowed.indexOf(wantedTeam) === -1) err('به این تیم دسترسی ندارید.');
var scopeTeam = wantedTeam && wantedTeam !== 'all' ? wantedTeam : '';
var wantedStatus = String(options.status || '').trim();
var filterStatus = (wantedStatus === 'pending' || wantedStatus === 'viewed') ? wantedStatus : '';
var totals = { pending: 0, viewed: 0, total: 0 };
var byTeamMap = {}, byUserMap = {}, items = [];
allowed.forEach(function (k) { var t = teamByKey(k); byTeamMap[k] = { key: k, name: t ? t.name : k, pending: 0, viewed: 0, total: 0 }; });
GAPS.forEach(function (g) {
  if (allowed.indexOf(g.teamKey) === -1) return;
  if (scopeTeam && g.teamKey !== scopeTeam) return;
  var b = byTeamMap[g.teamKey];
  if (b) { b.total++; if (g.status === 'viewed') b.viewed++; else b.pending++; }
  totals.total++; if (g.status === 'viewed') totals.viewed++; else totals.pending++;
  if (filterStatus && g.status !== filterStatus) return;
  var pub = mockGapPub(g, false);
  items.push(pub);
  var uk = g.email + '|' + g.teamKey;
  var u = byUserMap[uk];
  if (!u) u = byUserMap[uk] = { email: g.email, fullName: g.fullName || g.email, teamKey: g.teamKey, teamName: pub.teamName, pending: 0, viewed: 0, total: 0 };
  u.total++; if (g.status === 'viewed') u.viewed++; else u.pending++;
});
items.sort(function (a, b) { if (a.status !== b.status) return a.status === 'pending' ? -1 : 1; return String(b.createdAt).localeCompare(String(a.createdAt)); });
var byUser = Object.keys(byUserMap).map(function (k) { return byUserMap[k]; }).sort(function (a, b) { return (b.pending - a.pending) || (b.total - a.total) || String(a.fullName).localeCompare(String(b.fullName)); });
var byTeam = allowed.map(function (k) { return byTeamMap[k]; }).filter(function (t) { return !scopeTeam || t.key === scopeTeam; });
var capped = items.slice(0, 500);
return {
  items: capped, totalItems: items.length, truncated: items.length > capped.length, totals: totals, byTeam: byTeam, byUser: byUser,
  teamOptions: allowed.map(function (k) { var t = teamByKey(k); return { key: k, name: t ? t.name : k }; }),
  selectedTeam: scopeTeam || 'all', status: filterStatus || 'all', canResolve: ME.role === 'admin', generatedAt: new Date().toISOString()
};
}
API.getLessonGapsAdmin = function (options) { return buildMockLessonGapsAdmin(options); };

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
teams: TEAMS.map(pubAdminTeam),
sheetInfo: mockSheetInfo(),
roles: ['admin', 'team_manager', 'learner'], me: ME.userId, teamContent: (TEAMS.length ? buildMockTeamContent(TEAMS[0].key) : null),
globalExams: GLOBAL_EXAMS.map(function (e) { return { examId: e.examId, title: e.title, passScore: e.passScore, startAt: e.startAt, endAt: e.endAt, teamKeys: e.teamKeys.slice(), active: e.active, questionCount: e.questions.length, status: mockGlobalStatus(e, Date.now()) }; }),
approvedQuestions: mockApprovedQuestions(),
examSettings: mockExamSettings()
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
var t = TEAMS.find(function (x) {
if (x.key === n || String(x.name || '').trim().toLowerCase() === n) return true;
return (x.aliases || []).some(function (a) { return String(a || '').trim().toLowerCase() === n; });
});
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

function buildMockTeamContent(teamKey) {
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
}
API.getTeamContent = function (teamKey) { return buildMockTeamContent(teamKey); };

API.getQuizAdmin = function (itemId) {
isAdmin();
var z = QUIZZES[itemId];
if (!z) err('آزمون پیدا نشد.');
return { itemId: itemId, itemName: z.itemName, passScore: z.passScore, active: z.active, questions: z.questions.map(function (x) { return { q: x.q, options: x.options.slice(), answer: x.answer }; }), aiApprovedCount: aiApprovedFor(itemId).length };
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

/* ---------------- هوش مصنوعی: تنظیمات، صف، تأیید و ویرایش (شبیه‌سازی کامل، بدون شبکه) ---------------- */
function mockAiGenerate(job) {
var item = itemById(job.itemId);
var name = job.itemName || (item && item.name) || 'درس';
if (/\.mp4$/i.test(name)) {
throw new Error('برای این ویدیو زیرنویس پیدا نشد. یک فایل .vtt یا .srt با نام هم‌سان کنار ویدیو بگذارید (مثلاً «' + name.replace(/\.mp4$/i, '') + '.vtt»).');
}
if (/\.doc$/i.test(name)) {
throw new Error('فایل Word قدیمی («' + name + '» با پسوند .doc) پشتیبانی نمی‌شود. فایل را در Word با پسوند .docx ذخیره کنید یا آن را به Google Doc تبدیل کنید.');
}
if (/\.(xlsx|pptx|png|jpe?g)$/i.test(name)) {
throw new Error('این نوع فایل برای ساخت سوال پشتیبانی نمی‌شود. فایل PDF، Google Doc، Word (docx)، متن (txt یا md) یا ویدیو با زیرنویس انتخاب کنید.');
}
var topic = name.replace(/\.[A-Za-z0-9]+$/, '');
var count = Math.max(1, Math.min(10, Number(job.questionCount) || 5));
var templates = [
['بر اساس «' + topic + '»، کدام مورد از نکته‌های اصلی درس است؟', ['رعایت مراحل و نکات گفته‌شده در درس', 'نادیده گرفتن شرایط مشتری', 'تغییر خودسرانه قوانین', 'حذف مستندسازی']],
['در «' + topic + '»، اولین قدم درست بعد از شناخت نیاز مشتری چیست؟', ['ارائه راه‌حل متناسب با نیاز', 'فروش فوری بدون سوال', 'پایان دادن به گفتگو', 'ارجاع بدون بررسی']],
['کدام رفتار در «' + topic + '» باعث اعتماد بیشتر مشتری می‌شود؟', ['گوش دادن فعال و پاسخ شفاف', 'وعده قطعی و غیرواقعی', 'صحبت با اصطلاحات پیچیده', 'عجله در بستن قرارداد']],
['در «' + topic + '»، مستندسازی صحیح چه نتیجه‌ای دارد؟', ['پیگیری دقیق‌تر و کاهش خطا', 'افزایش دوباره‌کاری', 'کاهش مسئولیت‌پذیری', 'هیچ تاثیری ندارد']]
];
var nowIso = new Date().toISOString();
for (var i = 0; i < count; i++) {
var t = templates[i % templates.length];
var opts = t[1].slice();
var correct = i % 4;
if (correct) { var moved = opts.splice(0, 1)[0]; opts.splice(correct, 0, moved); }
AI_QUESTIONS.push({
questionId: 'q-ai-' + (++AI_STATE.seq) + '-' + i, itemId: job.itemId, itemName: job.itemName,
question: t[0] + (i >= templates.length ? ' (نمونه ' + (i + 1) + ')' : ''),
options: opts, answerIndex: correct,
explanation: 'پاسخ درست مستقیماً از متن درس «' + job.itemName + '» گرفته شده است.',
source: job.itemName + ' — بخش ' + (i + 1),
status: 'pending_review', jobId: job.jobId, model: AI_STATE.model,
createdAt: nowIso, updatedAt: nowIso, approvedBy: '', approvedAt: ''
});
}
return count;
}

API.getAiData = function () {
isAdmin();
var sortedJobs = AI_QUEUE.slice().sort(function (a, b) { return String(b.requestedAt).localeCompare(String(a.requestedAt)); }).slice(0, 100);
var sortedQs = AI_QUESTIONS.slice().sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); }).slice(0, 300);
return {
settings: aiSettingsPayload(),
queue: { items: sortedJobs, summary: aiQueueSummary(), cooldownUntil: AI_STATE.cooldownUntil, maxAttempts: 5, maxPending: 10, maxBulk: 200 },
questions: { items: sortedQs, summary: aiQuestionSummary() },
missing: buildMockMissing(),
reminders: mockReminderPayload(),
questionCountDefault: 5, questionCountMax: 10
};
};

API.saveAiSettings = function (payload) {
isAdmin();
payload = payload || {};
if (payload.model !== undefined && payload.model !== null && String(payload.model).trim() !== '') {
var model = String(payload.model).trim();
if (!AI_MODELS.some(function (m) { return m.id === model; })) err('مدل انتخاب‌شده معتبر نیست.');
AI_STATE.model = model;
}
var keyInput = String(payload.apiKey === undefined || payload.apiKey === null ? '' : payload.apiKey).trim();
if (keyInput) {
if (keyInput.length < 20 || keyInput.length > 200 || !/^[A-Za-z0-9_\-]+$/.test(keyInput)) err('کلید Gemini معتبر نیست. کلید کامل را از Google AI Studio کپی و بدون فاصله وارد کنید.');
AI_STATE.hasKey = true;
AI_STATE.keyHint = '••••' + keyInput.slice(-4);
} else if (payload.clearKey === true) {
AI_STATE.hasKey = false;
AI_STATE.keyHint = '';
}
return { ok: true, settings: aiSettingsPayload() };
};

API.installAiTrigger = function () {
isAdmin();
AI_STATE.triggerInstalled = true;
return { ok: true, settings: aiSettingsPayload() };
};

API.enqueueQuestionJob = function (payload) {
isAdmin();
requireAiKey();
payload = payload || {};
if (!validId(payload.itemId)) err('محتوای درس معتبر نیست.');
var count = parseInt(payload.count, 10);
if (!isFinite(count)) count = 5;
if (count < 1 || count > 10) err('تعداد سوال باید بین ۱ تا ۱۰ باشد.');
var item = itemById(payload.itemId);
if (!item || item.kind !== 'file') err('محتوای انتخاب‌شده در پوشه‌های تیم‌ها پیدا نشد. ابتدا محتوا را در درایو قرار دهید.');
var active = AI_QUEUE.filter(function (j) { return j.status === 'pending' || j.status === 'running'; });
if (active.some(function (j) { return j.itemId === payload.itemId; })) err('برای این درس از قبل یک کار در صف یا در حال ساخت وجود دارد. تا تمام‌شدن آن صبر کنید.');
if (active.length >= 10) err('صف ساخت سوال پر است (حداکثر ۱۰ کار در انتظار یا در حال ساخت). کمی بعد دوباره تلاش کنید.');
var job = { jobId: 'j-ai-' + (++AI_STATE.seq) + '-' + Date.now(), itemId: item.id, itemName: item.name, status: 'pending', questionCount: count, resultCount: 0, attempts: 0, requestedBy: ME.username, requestedAt: new Date().toISOString(), startedAt: '', finishedAt: '', nextAttemptAt: '', model: AI_STATE.model, error: '' };
AI_QUEUE.push(job);
return { ok: true, job: job };
};

API.retryQuestionJob = function (jobId) {
isAdmin();
var job = AI_QUEUE.find(function (j) { return j.jobId === jobId; });
if (!job) err('کار صف پیدا نشد.');
if (job.status === 'running') err('این کار همین حالا در حال ساخت است.');
requireAiKey();
job.status = 'pending'; job.resultCount = 0; job.attempts = 0; job.startedAt = ''; job.finishedAt = ''; job.nextAttemptAt = ''; job.error = ''; job.model = AI_STATE.model;
return { ok: true, job: job };
};

API.runAiQueueNow = function () {
isAdmin();
requireAiKey();
if (AI_STATE.cooldownUntil && Date.parse(AI_STATE.cooldownUntil) > Date.now()) {
return { ok: true, processed: false, reason: 'cooldown', nextAttemptAt: AI_STATE.cooldownUntil, message: 'محدودیت Gemini فعال است؛ پردازش صف بعد از زمان اعلام‌شده ادامه پیدا می‌کند.' };
}
var now = Date.now();
var pending = AI_QUEUE.filter(function (j) { return j.status === 'pending' && (!j.nextAttemptAt || Date.parse(j.nextAttemptAt) <= now); }).sort(function (a, b) { return String(a.requestedAt).localeCompare(String(b.requestedAt)); });
if (!pending.length) {
var reviewRes = mockProcessTeamReview();
if (reviewRes) return reviewRes;
return { ok: true, processed: false, reason: 'empty', message: 'کاری در صف نیست.' };
}
var job = pending[0];
job.status = 'running'; job.attempts = (job.attempts || 0) + 1; job.startedAt = new Date().toISOString(); job.finishedAt = ''; job.error = ''; job.model = AI_STATE.model;
var before = AI_QUESTIONS.length;
try {
var made = mockAiGenerate(job);
job.status = 'ready'; job.resultCount = made; job.finishedAt = new Date().toISOString();
return { ok: true, processed: true, jobId: job.jobId, status: 'ready', count: made, message: made + ' سوال ساخته شد و در انتظار تأیید مدیر است.' };
} catch (e) {
AI_QUESTIONS.length = before;
var msg = (e && e.message) || 'ساخت سوال ناموفق بود.';
job.status = 'error'; job.finishedAt = new Date().toISOString(); job.error = msg;
return { ok: false, processed: true, jobId: job.jobId, status: 'error', error: msg, message: msg };
}
};

API.reviewQuestions = function (payload) {
isAdmin();
payload = payload || {};
var map = { approve: 'approved', reject: 'rejected', pending: 'pending_review' };
var next = map[String(payload.action || '').trim()];
if (!next) err('عملیات بررسی سوال معتبر نیست.');
var ids = Array.isArray(payload.ids) ? payload.ids.slice() : (payload.id ? [payload.id] : []);
ids = ids.map(function (x) { return String(x || '').trim(); }).filter(Boolean);
if (!ids.length) err('حداقل یک سوال انتخاب کنید.');
if (ids.length > 200) err('حداکثر ۲۰۰ سوال در یک بار مجاز است.');
var nowIso = new Date().toISOString();
var updated = 0;
AI_QUESTIONS.forEach(function (q) {
if (ids.indexOf(q.questionId) === -1) return;
q.status = next;
q.updatedAt = nowIso;
if (next === 'approved' || next === 'rejected') { q.approvedBy = ME.username; q.approvedAt = nowIso; }
else { q.approvedBy = ''; q.approvedAt = ''; }
updated++;
});
if (!updated) err('سوال انتخاب‌شده پیدا نشد.');
return { ok: true, updated: updated, status: next };
};

API.saveQuestionEdit = function (payload) {
isAdmin();
payload = payload || {};
var qid = String(payload.questionId || '').trim();
if (!qid) err('شناسه سوال معتبر نیست.');
var question = clean(payload.question, 1000);
if (!question) err('متن سوال لازم است.');
var opts = Array.isArray(payload.options) ? payload.options.map(function (o) { return clean(o, 500); }) : [];
if (opts.length !== 4) err('سوال باید دقیقاً ۴ گزینه داشته باشد.');
if (opts.some(function (o) { return !o; })) err('گزینه خالی مجاز نیست.');
var seen = {};
opts.forEach(function (o) { var k = o.toLowerCase(); if (seen[k]) err('گزینه‌ها نباید تکراری باشند.'); seen[k] = true; });
var ans = Number(payload.answerIndex !== undefined ? payload.answerIndex : payload.answer);
if (!isFinite(ans) || Math.floor(ans) !== ans || ans < 0 || ans > 3) err('گزینه درست باید یکی از ۴ گزینه باشد.');
var explanation = clean(payload.explanation, 1000);
if (!explanation) err('توضیح کوتاه پاسخ لازم است.');
var source = clean(payload.source, 300);
if (!source) err('منبع سوال (نام فایل و بخش) لازم است.');
var q = AI_QUESTIONS.find(function (x) { return x.questionId === qid; });
if (!q) err('سوال پیدا نشد.');
q.question = question; q.options = opts; q.answerIndex = ans; q.explanation = explanation; q.source = source; q.updatedAt = new Date().toISOString();
return { ok: true, question: q };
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
return { itemId: p.itemId, title: p.title, itemName: realItemName(p.itemId, it && it.name), required: p.required, hasQuiz: !!QUIZZES[p.itemId] };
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

/* ---------------- کمک‌های گزارش، پروفایل و خروجی ---------------- */
var MOCK_DELETED_NAME = 'کاربر حذف‌شده';
function userKey(email) { return String(email || '').trim().toLowerCase().split('@')[0]; }
function resolveUserName(email) {
var u = userByUsername(userKey(email));
return u ? (u.fullName || u.name || MOCK_DELETED_NAME) : MOCK_DELETED_NAME;
}
function itemTeamOf(itemId) { var it = itemById(itemId); return it ? it.teamKey : ''; }
function mockJalaliLabel() {
var d = new Date(Date.now() + 3.5 * 3600000);
var gy = d.getUTCFullYear(), gm = d.getUTCMonth() + 1, gd = d.getUTCDate();
var gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
var gy2 = gm > 2 ? gy + 1 : gy;
var days = 355666 + 365 * gy + Math.floor((gy2 + 3) / 4) - Math.floor((gy2 + 99) / 100) + Math.floor((gy2 + 399) / 400) + gd + gdm[gm - 1];
var jy = -1595 + 33 * Math.floor(days / 12053); days %= 12053;
jy += 4 * Math.floor(days / 1461); days %= 1461;
if (days > 365) { jy += Math.floor((days - 1) / 365); days = (days - 1) % 365; }
var jm = days < 186 ? 1 + Math.floor(days / 31) : 7 + Math.floor((days - 186) / 30);
var jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);
return [jy, jm < 10 ? '0' + jm : jm, jd < 10 ? '0' + jd : jd].join('-').replace(/\d/g, function (x) { return '۰۱۲۳۴۵۶۷۸۹'[x]; });
}
function csvCell(v) {
var s = String(v === null || v === undefined ? '' : v);
return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function csvText(rows) { return '\uFEFF' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n'); }
function mockLessons(teamKeys) {
var out = [];
var seen = {};
teamKeys.forEach(function (tk) {
var team = teamByKey(tk);
var rows = (PATHS[tk] || []);
rows.forEach(function (p, i) {
if (seen[tk + '|' + p.itemId]) return;
seen[tk + '|' + p.itemId] = true;
var z = QUIZZES[p.itemId]; var it = itemById(p.itemId);
out.push({ team: tk, teamName: team ? team.name : tk, itemId: p.itemId, title: realItemName(p.itemId, p.title || (z && z.itemName) || (it && it.name)), hasQuiz: !!(z && z.active), passScore: z ? z.passScore : 0, order: i });
});
Object.keys(QUIZZES).forEach(function (id, i) {
var z = QUIZZES[id]; var it = itemById(id);
if (!z.active || !it || it.teamKey !== tk || seen[tk + '|' + id]) return;
seen[tk + '|' + id] = true;
out.push({ team: tk, teamName: team ? team.name : tk, itemId: id, title: z.itemName, hasQuiz: true, passScore: z.passScore, order: 1000 + i });
});
});
out.sort(function (a, b) { return (teamKeys.indexOf(a.team) - teamKeys.indexOf(b.team)) || (a.order - b.order); });
return out;
}
function mockReportScope(teamKey) {
var allowed = myTeams();
if (!allowed.length) err('به هیچ تیمی دسترسی ندارید.');
var selected = null;
if (teamKey && teamKey !== 'all') {
selected = allowed.find(function (t) { return t.key === teamKey; });
if (!selected) err('به این تیم دسترسی ندارید.');
}
return { allowed: allowed, selected: selected, scope: selected ? [selected] : allowed };
}
function buildMockReport(teamKey, rangeInput) {
var sc = mockReportScope(teamKey);
var allowed = sc.allowed, selected = sc.selected, scope = sc.scope;
var keys = scope.map(function (t) { return t.key; });
var scopeSet = {}; keys.forEach(function (k) { scopeSet[k] = true; });
var teamNames = {}; allowed.forEach(function (t) { teamNames[t.key] = t.name; });
var range = ['7', '30', 'all'].indexOf(rangeInput) !== -1 ? rangeInput : 'all';
var days = range === '7' ? 7 : (range === '30' ? 30 : 0);
var cutoff = days ? Date.now() - days * 86400000 : 0;
var rangeLabel = range === '7' ? '۷ روز اخیر' : (range === '30' ? '۳۰ روز اخیر' : 'کل دوره');
var lessons = mockLessons(keys);
var lessonKeys = {};
lessons.forEach(function (l) { lessonKeys[l.team + '|' + l.itemId] = true; });
var allAttempts = [], summaryMap = {}, attemptsByUser = {}, teamAgg = {};
keys.forEach(function (tk) { teamAgg[tk] = { attempts: 0, passed: 0, failed: 0 }; });
ATTEMPTS.forEach(function (a) {
var tk = itemTeamOf(a.itemId);
if (!scopeSet[tk]) return;
if (cutoff && Date.parse(a.at) < cutoff) return;
var email = userKey(a.email);
var item = { at: a.at, email: email, name: resolveUserName(a.email), itemId: a.itemId, itemName: a.itemName, score: a.score || 0, passed: !!a.passed, team: tk, teamName: teamNames[tk] || tk };
allAttempts.push(item);
var s = summaryMap[email];
if (!s) s = summaryMap[email] = { email: email, attempts: 0, passedItems: {}, failed: 0, lastAt: '' };
s.attempts++; if (item.passed) s.passedItems[item.itemId] = true; else s.failed++;
if (!s.lastAt || item.at > s.lastAt) s.lastAt = item.at;
if (!attemptsByUser[email]) attemptsByUser[email] = {};
var au = attemptsByUser[email][item.itemId];
if (!au) au = attemptsByUser[email][item.itemId] = { attempts: 0, passed: false, best: 0, lastAt: '' };
au.attempts++; if (item.passed) au.passed = true; if (item.score > au.best) au.best = item.score;
if (!au.lastAt || item.at > au.lastAt) au.lastAt = item.at;
teamAgg[tk].attempts++; if (item.passed) teamAgg[tk].passed++; else teamAgg[tk].failed++;
});
allAttempts.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
var viewsByUser = {};
Object.keys(VIEWS).forEach(function (raw) {
var email = userKey(raw);
Object.keys(VIEWS[raw] || {}).forEach(function (itemId) {
if (!scopeSet[itemTeamOf(itemId)]) return;
var at = VIEWS[raw][itemId];
if (cutoff && Date.parse(at) < cutoff) return;
if (!viewsByUser[email]) viewsByUser[email] = {};
if (!viewsByUser[email][itemId] || at > viewsByUser[email][itemId]) viewsByUser[email][itemId] = at;
});
});
function metricsFor(u, tKeys) {
var ls = [];
tKeys.forEach(function (tk) { lessons.forEach(function (l) { if (l.team === tk) ls.push(l); }); });
var done = 0, passedLessons = 0, attemptsCount = 0, last = '';
var ua = attemptsByUser[u.username] || {}; var uv = viewsByUser[u.username] || {};
ls.forEach(function (l) {
var au = ua[l.itemId]; var viewedAt = uv[l.itemId] || '';
if (l.hasQuiz) { if (au && au.passed) { done++; passedLessons++; } } else if (viewedAt) done++;
if (au) { attemptsCount += au.attempts; if (au.lastAt > last) last = au.lastAt; }
if (viewedAt > last) last = viewedAt;
});
if (!last && u.lastSeenAt) last = u.lastSeenAt;
return { progress: ls.length ? Math.round(done / ls.length * 100) : 0, passedLessons: passedLessons, done: done, attempts: attemptsCount, lastActivity: last };
}
var learners = USERS.filter(function (u) { return u.role === 'learner'; });
var uniqueExperts = [];
learners.forEach(function (u) {
var mine = (u.teams || []).filter(function (k) { return scopeSet[k]; });
if (!mine.length) return;
var m = metricsFor(u, mine); var pr = presenceFor(u);
uniqueExperts.push({ userId: u.userId, fullName: u.fullName || u.name || MOCK_DELETED_NAME, username: u.username, teams: mine, teamNames: mine.map(function (k) { return teamNames[k] || k; }), active: u.status !== 'disabled', online: pr.online, lastSeenAt: pr.lastSeenAt || u.lastSeenAt || '', progress: m.progress, passedLessons: m.passedLessons, doneLessons: m.done, attempts: m.attempts, lastActivity: m.lastActivity || u.lastSeenAt || '' });
});
uniqueExperts.sort(function (a, b) { return (a.progress - b.progress) || String(a.fullName).localeCompare(String(b.fullName), 'fa'); });
var teamsOut = scope.map(function (t) {
var tk = t.key;
var members = USERS.filter(function (u) { return u.role !== 'admin' && (u.teams || []).indexOf(tk) !== -1; });
var ls = members.filter(function (u) { return u.role === 'learner'; });
var experts = ls.map(function (u) {
var m = metricsFor(u, [tk]); var pr = presenceFor(u);
return { userId: u.userId, fullName: u.fullName || u.name || MOCK_DELETED_NAME, username: u.username, teams: (u.teams || []).filter(function (k) { return scopeSet[k]; }), active: u.status !== 'disabled', online: pr.online, lastSeenAt: pr.lastSeenAt || u.lastSeenAt || '', progress: m.progress, passedLessons: m.passedLessons, doneLessons: m.done, attempts: m.attempts, lastActivity: m.lastActivity || u.lastSeenAt || '' };
}).sort(function (a, b) { return (a.progress - b.progress) || String(a.fullName).localeCompare(String(b.fullName), 'fa'); });
var active = ls.filter(function (u) { return u.status !== 'disabled'; }).length;
var online = ls.filter(function (u) { return presenceFor(u).online; }).length;
var sumProgress = 0, passedQuizzes = 0;
experts.forEach(function (e) { sumProgress += e.progress; passedQuizzes += e.passedLessons; });
var agg = teamAgg[tk] || { attempts: 0, passed: 0, failed: 0 };
return { key: tk, name: t.name, members: members.length, expertsCount: ls.length, experts: experts, active: active, activePercent: ls.length ? Math.round(active / ls.length * 100) : 0, online: online, progress: ls.length ? Math.round(sumProgress / ls.length) : 0, passedQuizzes: passedQuizzes, attempts: agg.attempts, passedAttempts: agg.passed, failedAttempts: agg.failed, passRate: agg.attempts ? Math.round(agg.passed / agg.attempts * 100) : 0 };
});
var statMap = {};
lessons.forEach(function (l) { statMap[l.team + '|' + l.itemId] = { itemId: l.itemId, title: l.title, team: l.team, teamName: l.teamName, hasQuiz: l.hasQuiz, passScore: l.passScore, attempts: 0, passed: 0, failed: 0, passedLearners: {} }; });
allAttempts.forEach(function (a) {
var st = statMap[a.team + '|' + a.itemId]; if (!st) return;
st.attempts++; if (a.passed) { st.passed++; st.passedLearners[a.email] = true; } else st.failed++;
});
var lessonStats = Object.keys(statMap).map(function (k) {
var st = statMap[k];
return { itemId: st.itemId, title: st.title, team: st.team, teamName: st.teamName, hasQuiz: st.hasQuiz, passScore: st.passScore, attempts: st.attempts, passed: st.passed, failed: st.failed, passedLearners: Object.keys(st.passedLearners).length, passRate: st.attempts ? Math.round(st.passed / st.attempts * 100) : 0 };
});
var summary = Object.keys(summaryMap).map(function (k) {
var s = summaryMap[k]; var u = userByUsername(k); var pr = u ? presenceFor(u) : { online: false, lastSeenAt: '' };
return { userId: u ? u.userId : '', email: k, username: k, name: resolveUserName(k), teams: u ? (u.teams || []).filter(function (t) { return scopeSet[t]; }) : [], active: u ? u.status !== 'disabled' : false, online: pr.online, lastSeenAt: pr.lastSeenAt || (u && u.lastSeenAt) || '', attempts: s.attempts, passedCount: Object.keys(s.passedItems).length, failedCount: s.failed, lastAt: s.lastAt };
}).sort(function (a, b) { return (b.passedCount - a.passedCount) || a.email.localeCompare(b.email); });
var byQuiz = lessonStats.filter(function (l) { return l.hasQuiz && l.attempts > 0; }).map(function (l) { return { itemId: l.itemId, itemName: l.title, team: l.team, attempts: l.attempts, passed: l.passed, passRate: l.passRate }; }).sort(function (a, b) { return a.team.localeCompare(b.team) || (b.attempts - a.attempts); });
var weakestTeams = teamsOut.filter(function (t) { return t.expertsCount > 0; }).slice().sort(function (a, b) { return (a.progress - b.progress) || (b.attempts - a.attempts); }).slice(0, 3);
var weakestLessons = lessonStats.filter(function (l) { return l.hasQuiz && l.attempts > 0; }).slice().sort(function (a, b) { return (b.failed - a.failed) || (a.passRate - b.passRate) || (b.attempts - a.attempts); }).slice(0, 5);
var activeExperts = uniqueExperts.filter(function (e) { return e.active; }).length;
var onlineExperts = uniqueExperts.filter(function (e) { return e.online; }).length;
var sumP = 0, passedQ = 0;
uniqueExperts.forEach(function (e) { sumP += e.progress; passedQ += e.passedLessons; });
var totalPassed = keys.reduce(function (n, k) { return n + ((teamAgg[k] && teamAgg[k].passed) || 0); }, 0);
var totalFailed = keys.reduce(function (n, k) { return n + ((teamAgg[k] && teamAgg[k].failed) || 0); }, 0);
return {
selectedTeam: selected ? selected.key : 'all', selectedTeamName: selected ? selected.name : 'همه تیم‌ها', range: range, rangeLabel: rangeLabel,
from: days ? new Date(Date.now() - days * 86400000).toISOString() : '', to: new Date().toISOString(),
teamOptions: allowed.map(function (t) { return { key: t.key, name: t.name }; }), teams: teamsOut,
generatedAt: new Date().toISOString(), totalAttempts: allAttempts.length, attempts: allAttempts, summary: summary, byQuiz: byQuiz,
experts: uniqueExperts, lessons: lessonStats, weakestTeams: weakestTeams, weakestLessons: weakestLessons,
overview: { teams: scope.length, experts: uniqueExperts.length, active: activeExperts, activePercent: uniqueExperts.length ? Math.round(activeExperts / uniqueExperts.length * 100) : 0, online: onlineExperts, progress: uniqueExperts.length ? Math.round(sumP / uniqueExperts.length) : 0, attempts: allAttempts.length, passedQuizzes: passedQ, passedAttempts: totalPassed, failedAttempts: totalFailed, passRate: allAttempts.length ? Math.round(totalPassed / allAttempts.length * 100) : 0 }
};
}
function buildMockProfile(u, teamKeys) {
var all = mockLessons(teamKeys);
var lessonMap = {}; all.forEach(function (l) { lessonMap[l.itemId] = l; });
var byItem = {}; var lastAt = {};
ATTEMPTS.forEach(function (a) {
if (userKey(a.email) !== u.username) return;
if (!lessonMap[a.itemId]) return;
if (!byItem[a.itemId]) byItem[a.itemId] = [];
byItem[a.itemId].push({ at: a.at, score: a.score || 0, passed: !!a.passed });
if (!lastAt[a.itemId] || a.at > lastAt[a.itemId]) lastAt[a.itemId] = a.at;
});
var views = {};
Object.keys(VIEWS).forEach(function (raw) {
if (userKey(raw) !== u.username) return;
Object.keys(VIEWS[raw] || {}).forEach(function (itemId) { if (!lessonMap[itemId]) return; var at = VIEWS[raw][itemId]; if (!views[itemId] || at > views[itemId]) views[itemId] = at; });
});
var lastActivity = u.lastSeenAt || '', passedLessons = 0, doneLessons = 0, attemptsTotal = 0;
var lessonsOut = all.map(function (l) {
var ats = (byItem[l.itemId] || []).slice().sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
var viewedAt = views[l.itemId] || '';
var passed = ats.some(function (x) { return x.passed; });
var best = 0; ats.forEach(function (x) { if (x.score > best) best = x.score; });
var status = l.hasQuiz ? (passed ? 'passed' : (ats.length ? 'taken' : (viewedAt ? 'viewed' : 'unseen'))) : (viewedAt ? 'viewed' : 'unseen');
var done = l.hasQuiz ? passed : !!viewedAt;
if (done) doneLessons++; if (l.hasQuiz && passed) passedLessons++;
attemptsTotal += ats.length;
if ((lastAt[l.itemId] || '') > lastActivity) lastActivity = lastAt[l.itemId];
if (viewedAt > lastActivity) lastActivity = viewedAt;
var lastAttempt = ats[0] || null;
return { itemId: l.itemId, team: l.team, teamName: l.teamName, title: l.title, hasQuiz: l.hasQuiz, passScore: l.passScore, status: status, viewed: !!viewedAt, lastViewedAt: viewedAt, passed: passed, bestScore: best, attemptsCount: ats.length, attempts: ats, lastScore: lastAttempt ? lastAttempt.score : 0, lastPassed: !!(lastAttempt && lastAttempt.passed), lastAttemptAt: lastAttempt ? lastAttempt.at : '', lastStatus: lastAttempt ? (lastAttempt.passed ? 'passed' : 'failed') : status };
});
var pr = presenceFor(u);
var count = function (s) { return lessonsOut.filter(function (l) { return l.status === s; }).length; };
return { summary: { userId: u.userId, fullName: u.fullName || u.name || MOCK_DELETED_NAME, username: u.username, role: u.role, active: u.status !== 'disabled', online: pr.online, lastSeenAt: pr.lastSeenAt || u.lastSeenAt || '', teams: teamKeys.map(function (k) { var t = teamByKey(k); return { key: k, name: t ? t.name : k }; }), progress: lessonsOut.length ? Math.round(doneLessons / lessonsOut.length * 100) : 0, passedLessons: passedLessons, doneLessons: doneLessons, totalLessons: lessonsOut.length, passedCount: count('passed'), takenCount: count('taken'), viewedCount: count('viewed'), unseenCount: count('unseen'), attempts: attemptsTotal, lastActivity: lastActivity }, lessons: lessonsOut };
}
function expertProfileFor(userId) {
canReport();
var u = userById(userId);
if (!u || u.role !== 'learner') err('کارشناس پیدا نشد.');
var allowed = myTeams(); var keys = allowed.map(function (t) { return t.key; });
var targetTeams = (u.teams || []).filter(function (k) { return keys.indexOf(k) !== -1; });
if (ME.role !== 'admin' && !targetTeams.length) err('به این کارشناس دسترسی ندارید.');
if (!targetTeams.length) err('این کارشناس به تیمی متصل نیست.');
return buildMockProfile(u, targetTeams);
}
function mockStatusLabel(s) { return { unseen: 'دیده نشده', viewed: 'دیده شده', taken: 'آزمون داده', passed: 'پاس شده' }[s] || 'دیده نشده'; }
function mockDateText(iso) { return iso ? String(iso).replace('T', ' ').slice(0, 16) : ''; }
var MOCK_REPORT_FILES = {};
function mockWorkbook(name, sheets, key) {
key = key || 'system';
var f = MOCK_REPORT_FILES[key];
var reused = !!f;
if (!f) { f = { id: 'mock-report-' + key }; MOCK_REPORT_FILES[key] = f; }
return { ok: true, name: name, id: f.id, url: 'https://docs.google.com/spreadsheets/d/' + f.id + '/edit', generatedAt: new Date().toISOString(), reused: reused, shared: true, shareWarning: '', sheets: sheets.map(function (sh) { return { name: sh.name, rowCount: Math.max(0, sh.rows.length - 1), csvUrl: 'data:text/csv;charset=utf-8,' + encodeURIComponent(csvText(sh.rows)), csv: csvText(sh.rows) }; }) };
}
API.heartbeat = function () {
var now = Date.now();
PRESENCE[ME.userId] = now;
if (!ME.lastSeenAt || now - Date.parse(ME.lastSeenAt) > 120000) ME.lastSeenAt = new Date(now).toISOString();
return { ok: true, at: new Date(now).toISOString(), serverTime: now };
};
API.getExpertProfile = function (userId) { return expertProfileFor(userId); };
API.getReports = function (teamKey, rangeKey) {
canReport();
var d = buildMockReport(teamKey, rangeKey);
d.attempts = d.attempts.slice(0, 1000); d.summary = d.summary.slice(0, 500); d.byQuiz = d.byQuiz.slice(0, 300); d.weakestLessons = d.weakestLessons.slice(0, 5);
d.gaps = buildMockLessonGapsAdmin({ teamKey: teamKey || 'all', status: 'all' });
return d;
};
API.exportReports = function (options) {
canReport();
var opts = options && typeof options === 'object' ? options : {};
var dateLabel = mockJalaliLabel();
if (opts.userId) {
var profile = expertProfileFor(opts.userId); var s = profile.summary;
var base = ('گزارش کارشناس ' + s.username).replace(/[\\/:*?"<>|]/g, '-').slice(0, 180);
var summaryRows = [['گزارش کارشناس آکادمی یادگیری شرکا'], ['نام', s.fullName], ['یوزرنیم', s.username], ['تیم‌ها', s.teams.map(function (t) { return t.name; }).join('، ')], ['وضعیت حساب', s.active ? 'فعال' : 'غیرفعال'], ['آنلاین', s.online ? 'آنلاین' : 'آفلاین'], ['آخرین حضور', mockDateText(s.lastSeenAt)], ['پیشرفت', s.progress + '٪'], ['درس‌های پاس‌شده', s.passedLessons], ['درس‌های انجام‌شده', s.doneLessons + ' از ' + s.totalLessons], ['تعداد تلاش‌ها', s.attempts]];
var lessonRows = [['تیم', 'درس', 'وضعیت', 'آخرین مشاهده', 'بهترین نمره', 'تعداد تلاش', 'آخرین تلاش']];
var attemptRows = [['تیم', 'درس', 'زمان', 'نمره', 'نتیجه']];
profile.lessons.forEach(function (l) {
lessonRows.push([l.teamName, l.title, mockStatusLabel(l.status), mockDateText(l.lastViewedAt), l.attemptsCount ? l.bestScore + '٪' : '—', l.attemptsCount, l.attempts.length ? mockDateText(l.attempts[0].at) : '']);
l.attempts.slice().reverse().forEach(function (a) { attemptRows.push([l.teamName, l.title, mockDateText(a.at), a.score + '٪', a.passed ? 'قبول' : 'رد']); });
});
var wb = mockWorkbook(base, [{ name: 'خلاصه', rows: summaryRows }, { name: 'وضعیت درس‌ها', rows: lessonRows }, { name: 'تلاش‌ها', rows: attemptRows }], 'expert_' + s.userId);
wb.scope = 'expert'; wb.userId = s.userId; return wb;
}
var data = buildMockReport(opts.teamKey || 'all', opts.range);
var o = data.overview;
var fileName = 'گزارش آکادمی';
var summaryRows = [['گزارش آکادمی یادگیری شرکا'], ['نام گزارش', fileName], ['تاریخ گزارش', dateLabel], ['بازه زمانی', data.rangeLabel], ['تیم', data.selectedTeamName], [], ['شاخص', 'مقدار'], ['تعداد تیم‌ها', o.teams], ['تعداد کارشناسان', o.experts], ['کارشناسان فعال', o.active], ['درصد کارشناسان فعال', o.activePercent + '٪'], ['کارشناسان آنلاین', o.online], ['میانگین پیشرفت', o.progress + '٪'], ['کل تلاش‌ها', o.attempts], ['آزمون‌های پاس‌شده', o.passedQuizzes], ['نرخ قبولی', o.passRate + '٪'], ['ضعیف‌ترین تیم‌ها', data.weakestTeams.map(function (t) { return t.name + ' (' + t.progress + '٪)'; }).join('، ')], ['ضعیف‌ترین درس‌ها', data.weakestLessons.map(function (l) { return l.title + ' (' + l.failed + ' رد)'; }).join('، ')]];
var teamRows = [['تیم', 'اعضا', 'کارشناسان', 'فعال', 'درصد فعال', 'آنلاین', 'پیشرفت', 'آزمون‌های پاس‌شده', 'تلاش‌ها', 'رد شدن', 'نرخ قبولی']];
data.teams.forEach(function (t) { teamRows.push([t.name, t.members, t.expertsCount, t.active, t.activePercent + '٪', t.online, t.progress + '٪', t.passedQuizzes, t.attempts, t.failedAttempts, t.passRate + '٪']); });
var expertRows = [['نام', 'یوزرنیم', 'تیم‌ها', 'وضعیت حساب', 'آنلاین', 'آخرین حضور', 'پیشرفت', 'درس‌های پاس‌شده', 'تلاش‌ها', 'آخرین فعالیت']];
data.experts.forEach(function (e) { expertRows.push([e.fullName, e.username, e.teamNames.join('، '), e.active ? 'فعال' : 'غیرفعال', e.online ? 'آنلاین' : 'آفلاین', mockDateText(e.lastSeenAt), e.progress + '٪', e.passedLessons, e.attempts, mockDateText(e.lastActivity)]); });
var lessonRows = [['تیم', 'درس', 'آزمون دارد', 'تلاش‌ها', 'قبولی', 'رد شدن', 'نرخ قبولی', 'کارشناسان پاس‌شده']];
data.lessons.forEach(function (l) { lessonRows.push([l.teamName, l.title, l.hasQuiz ? 'بله' : 'خیر', l.attempts, l.passed, l.failed, l.passRate + '٪', l.passedLearners]); });
var activityRows = [['زمان', 'کاربر', 'یوزرنیم', 'تیم', 'آزمون', 'نمره', 'نتیجه']];
data.attempts.slice(0, 5000).forEach(function (a) { activityRows.push([mockDateText(a.at), a.name, a.email, a.teamName, a.itemName, a.score + '٪', a.passed ? 'قبول' : 'رد']); });
var wb = mockWorkbook(fileName, [{ name: 'خلاصه', rows: summaryRows }, { name: 'تیم‌ها', rows: teamRows }, { name: 'کارشناسان', rows: expertRows }, { name: 'وضعیت درس‌ها', rows: lessonRows }, { name: 'آخرین فعالیت‌ها', rows: activityRows }], 'system');
wb.scope = 'system'; wb.teamKey = data.selectedTeam; wb.range = data.range; wb.summary = data.overview; wb.attemptsCount = data.attempts.length; return wb;
};

/* ---------------- آزمون کلی، پیام‌ها، بررسی تیم و تاریخچه ---------------- */
(function seedStage9() {
var aq = mockApprovedQuestions();
if (!GLOBAL_EXAMS.length && aq.length) {
var now = Date.now();
var qs = aq.slice(0, Math.min(10, aq.length)).map(function (q) { return { q: q.q, options: q.options.slice(), answer: q.answer, source: q.source, questionId: q.questionId, itemId: q.itemId }; });
GLOBAL_EXAMS.push({ examId: 'ge-mlm-001', title: 'آزمون کلی ماهانه تیم MLM', questions: qs, passScore: 70, startAt: new Date(now - 86400000).toISOString(), endAt: new Date(now + 7 * 86400000).toISOString(), teamKeys: ['mlm', 'account'], active: true, createdBy: 'hadi', createdAt: new Date(now - 86400000).toISOString(), updatedAt: new Date(now - 86400000).toISOString() });
}
if (!NOTIFICATIONS.length) {
NOTIFICATIONS.push({ id: 'ntf-seed-1', userId: 'u-sara', email: 'sara@bimebazar.com', fullName: 'سارا محمدی', title: 'به آکادمی یادگیری شرکا خوش آمدید', body: 'پیام‌ها و اطلاع‌رسانی آزمون‌های کلی در این بخش نمایش داده می‌شوند.', type: 'message', refId: '', createdBy: 'hadi', createdAt: new Date(Date.now() - 3600000).toISOString(), readAt: '' });
}
})();
function mockPubTeamReview(r) {
if (!r) return null;
return { reviewId: r.reviewId, teamKey: r.teamKey, status: r.status, result: r.result, summary: r.summary, error: r.error, requestedBy: r.requestedBy, requestedAt: r.requestedAt, startedAt: r.startedAt, finishedAt: r.finishedAt, model: r.model, cached: r.status === 'ready' && r.dataVersion === ('v' + MOCK_VER) };
}
API.getGlobalExamAdmin = function () {
isAdmin();
return { exams: GLOBAL_EXAMS.map(function (e) { return { examId: e.examId, title: e.title, passScore: e.passScore, startAt: e.startAt, endAt: e.endAt, teamKeys: e.teamKeys.slice(), active: e.active, questionCount: e.questions.length, questions: e.questions.slice(), status: mockGlobalStatus(e, Date.now()) }; }), approvedQuestions: mockApprovedQuestions() };
};
API.saveGlobalExam = function (payload) {
isAdmin();
payload = payload || {};
var title = clean(payload.title || payload.name, 200);
if (!title) err('عنوان آزمون کلی لازم است.');
var start = Date.parse(payload.startAt), end = Date.parse(payload.endAt);
if (!isFinite(start)) err('تاریخ و زمان شروع آزمون کلی معتبر نیست.');
if (!isFinite(end)) err('تاریخ و زمان پایان آزمون کلی معتبر نیست.');
if (end <= start) err('زمان پایان آزمون کلی باید بعد از زمان شروع باشد.');
var ids = [];
if (Array.isArray(payload.questionIds)) ids = payload.questionIds.slice();
else if (Array.isArray(payload.questions)) ids = payload.questions.map(function (q) { return q && q.questionId; });
ids = ids.map(function (x) { return String(x || '').trim(); }).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
if (!ids.length) err('حداقل یک سوال تاییدشده برای آزمون کلی انتخاب کنید.');
if (ids.length > 10) err('تعداد سوالات هر آزمون حداکثر ۱۰ سوال است.');
var approved = mockApprovedQuestions();
var byId = {};
approved.forEach(function (q) { byId[q.questionId] = q; });
var questions = ids.map(function (id) {
var q = byId[id];
if (!q) err('همه سوال‌های آزمون کلی باید از سوال‌های تاییدشده انتخاب شوند. سوال «' + id + '» تایید نشده یا پیدا نشد.');
return { q: q.q, options: q.options.slice(), answer: q.answer, source: q.source || '', questionId: q.questionId, itemId: q.itemId };
});
var teamKeys = Array.isArray(payload.teamKeys) ? payload.teamKeys.filter(function (k) { return TEAMS.some(function (t) { return t.key === k; }); }) : [];
var active = payload.active !== false;
var examId = String(payload.examId || '').trim();
if (examId && !/^[A-Za-z0-9_-]{3,60}$/.test(examId)) err('شناسه آزمون کلی معتبر نیست.');
var nowIso = mockNow();
var existing = examId ? GLOBAL_EXAMS.find(function (e) { return e.examId === examId; }) : null;
var wasActive = existing ? existing.active : false;
if (!examId) examId = mockId('ge-');
if (existing) {
existing.title = title; existing.questions = questions; existing.passScore = Math.max(1, Math.min(100, Math.round(Number(payload.passScore) || 70))); existing.startAt = new Date(start).toISOString(); existing.endAt = new Date(end).toISOString(); existing.teamKeys = teamKeys; existing.active = active; existing.updatedAt = nowIso;
} else {
GLOBAL_EXAMS.push({ examId: examId, title: title, questions: questions, passScore: Math.max(1, Math.min(100, Math.round(Number(payload.passScore) || 70))), startAt: new Date(start).toISOString(), endAt: new Date(end).toISOString(), teamKeys: teamKeys, active: active, createdBy: ME.username, createdAt: nowIso, updatedAt: nowIso });
}
var notified = 0;
if (payload.notify !== false && active && (!existing || !wasActive)) {
try {
var res = mockSendNotification({ title: 'آزمون کلی: ' + title, body: 'آزمون کلی «' + title + '» فعال شد. از خانه وارد آزمون شوید.', type: 'global_exam', refId: examId, teamKeys: teamKeys, all: !teamKeys.length });
notified = res.sent;
} catch (e) { notified = 0; }
}
return { ok: true, examId: examId, notified: notified };
};
API.deleteGlobalExam = function (examId) {
isAdmin();
var id = String(examId || '').trim();
var idx = GLOBAL_EXAMS.findIndex(function (e) { return e.examId === id; });
if (idx === -1) err('آزمون کلی پیدا نشد.');
GLOBAL_EXAMS.splice(idx, 1);
return { ok: true };
};
API.getGlobalExam = function (examId) {
var e = GLOBAL_EXAMS.find(function (x) { return x.examId === String(examId || '').trim(); });
if (!e) err('آزمون کلی پیدا نشد.');
if (!mockGlobalAllowed(e, ME)) err('این آزمون برای تیم شما تعریف نشده است.');
var status = mockGlobalStatus(e, Date.now());
if (status === 'upcoming') err('زمان شروع این آزمون کلی هنوز نرسیده است.');
if (status === 'closed') err('زمان این آزمون کلی تمام شده است.');
if (status !== 'active') err('این آزمون کلی فعال نیست.');
if (!e.questions.length) err('سوالی برای این آزمون کلی ثبت نشده است.');
var sess = mockCreateExamSession('global', e.examId, e.questions);
var display = mockDisplayQuestions(e.questions, sess.order);
var out = { examId: e.examId, itemName: e.title, title: e.title, passScore: e.passScore, endAt: e.endAt, kind: 'global', questions: display.map(function (x) { return { q: x.q, options: x.options.slice() }; }) };
var rules = mockExamRules(sess);
Object.keys(rules).forEach(function (k) { out[k] = rules[k]; });
return out;
};
API.submitGlobalExam = function (examId, answers, sessionId) {
var e = GLOBAL_EXAMS.find(function (x) { return x.examId === String(examId || '').trim(); });
if (!e) err('آزمون کلی پیدا نشد.');
if (!mockGlobalAllowed(e, ME)) err('این آزمون برای تیم شما تعریف نشده است.');
var status = mockGlobalStatus(e, Date.now());
if (status === 'upcoming') err('زمان شروع این آزمون کلی هنوز نرسیده است.');
if (status === 'closed') err('زمان این آزمون کلی تمام شده است.');
if (status !== 'active') err('این آزمون کلی فعال نیست.');
var qs = e.questions;
if (qs.length > 10) err('تعداد سوالات هر آزمون حداکثر ۱۰ سوال است.');
if (!Array.isArray(answers) || answers.length !== qs.length) err('تعداد پاسخ‌ها با تعداد سوالات برابر نیست.');
var sid = String(sessionId || '').trim();
var order;
if (sid) { var sess = mockLoadExamSession(sid, 'global', e.examId); order = sess.order; }
else order = mockIdentityOrder(qs);
var graded = mockGradeExam(qs, order, answers);
var correct = graded.correct;
if (sid) delete EXAM_SESSIONS[sid];
var score = Math.round(correct / qs.length * 100);
var passed = score >= e.passScore;
var ts = mockNow();
EXAM_HISTORY.push({ attemptId: mockId('ah-global-'), at: ts, email: ME.email, userId: ME.userId, name: ME.fullName || ME.name, teamKeys: (ME.teams || []).slice(), examType: 'global', examId: e.examId, examTitle: e.title, period: mockPeriod(ts), score: score, passed: passed, passScore: e.passScore, total: qs.length, correct: correct });
return { examId: e.examId, itemId: e.examId, itemName: e.title, score: score, passed: passed, correct: correct, total: qs.length, passScore: e.passScore, gaps: [], review: graded.display.map(function (d, i) { return { q: d.q, options: d.options.slice(), correct: d.correctDisplay, chosen: graded.chosenDisplay[i], source: d.source, hasSource: !!d.source, gapId: '' }; }) };
};
API.getNotifications = function () {
var items = mockNotifFor(ME).slice(0, 100).map(function (n) { return { id: n.id, title: n.title, body: n.body, type: n.type, refId: n.refId, createdAt: n.createdAt, readAt: n.readAt, read: !!n.readAt }; });
return { items: items, unread: items.filter(function (n) { return !n.read; }).length };
};
API.markNotificationRead = function (id) {
var n = NOTIFICATIONS.find(function (x) { return x.id === String(id || '') && x.email === ME.email; });
if (!n) err('پیام پیدا نشد.');
if (!n.readAt) n.readAt = mockNow();
return { ok: true, unread: mockNotifSummary().unread };
};
API.markAllNotificationsRead = function () {
var updated = 0, now = mockNow();
mockNotifFor(ME).forEach(function (n) { if (!n.readAt) { n.readAt = now; updated++; } });
return { ok: true, updated: updated, unread: 0 };
};
function mockSendNotification(payload) {
payload = payload || {};
var title = clean(payload.title, 200), body = clean(payload.body, 2000);
if (!title) err('عنوان پیام لازم است.');
if (!body) err('متن پیام لازم است.');
var teamKeys = Array.isArray(payload.teamKeys) ? payload.teamKeys : [];
var rawList = Array.isArray(payload.recipients) ? payload.recipients : String(payload.recipients || '').split(/[,\n،]+/);
var explicit = rawList.map(function (x) { return String(x || '').trim().toLowerCase(); }).filter(Boolean);
var all = payload.all === true || payload.target === 'all' || (!teamKeys.length && !explicit.length);
var rec = [], seen = {};
USERS.forEach(function (u) {
if (u.status === 'disabled') return;
var hit = false;
if (explicit.length) { hit = explicit.indexOf(String(u.email || '').toLowerCase()) !== -1 || explicit.indexOf(String(u.userId || '').toLowerCase()) !== -1 || explicit.indexOf(String(u.username || '').toLowerCase()) !== -1; if (!hit) hit = explicit.some(function (x) { return x.split('@')[0] === String(u.username || '').toLowerCase(); }); }
else if (teamKeys.length) { hit = (u.teams || []).some(function (k) { return teamKeys.indexOf(k) !== -1; }); if (hit && u.role === 'admin') hit = false; }
else if (all) hit = u.role !== 'admin';
if (!hit || seen[u.email]) return;
seen[u.email] = true; rec.push(u);
});
if (!rec.length) err('گیرنده‌ای برای ارسال پیام پیدا نشد.');
var now = mockNow();
rec.forEach(function (u) { NOTIFICATIONS.push({ id: mockId('ntf-'), userId: u.userId, email: u.email, fullName: u.fullName || u.name || '', title: title, body: body, type: clean(payload.type || 'message', 40) || 'message', refId: clean(payload.refId || '', 80), createdBy: ME.username, createdAt: now, readAt: '' }); });
return { ok: true, sent: rec.length, recipientCount: rec.length };
}
API.sendNotification = function (payload) {
isAdmin();
return mockSendNotification(payload);
};
API.getExamHistory = function (filters) {
canReport();
var rows = mockFilterHistory(mockHistoryRows(), filters);
var s = mockSummarizeHistory(rows);
return { rows: rows.slice(0, 400), totalRows: rows.length, summary: s.summary, periods: s.periods, experts: s.experts, teams: s.teams, filters: filters || {}, generatedAt: mockNow() };
};
API.exportExamHistory = function (filters) {
canReport();
var rows = mockFilterHistory(mockHistoryRows(), filters);
var s = mockSummarizeHistory(rows);
var sumRows = [['تاریخچه آزمون‌های آکادمی یادگیری شرکا'], ['تاریخ گزارش', mockJalaliLabel()], ['تعداد نتایج', s.summary.count], ['میانگین', s.summary.avg + '٪'], ['بهترین', s.summary.best + '٪'], ['آخرین', s.summary.last + '٪'], ['نرخ قبولی', s.summary.passRate + '٪'], [], ['دوره', 'تعداد', 'میانگین', 'بهترین', 'آخرین', 'نرخ قبولی']];
s.periods.forEach(function (p) { sumRows.push([p.period, p.count, p.avg + '٪', p.best + '٪', p.last + '٪', p.passRate + '٪']); });
var expRows = [['نام', 'ایمیل', 'تیم‌ها', 'تعداد', 'میانگین', 'بهترین', 'آخرین', 'نرخ قبولی', 'روند']];
s.experts.forEach(function (e) { expRows.push([e.name, e.email, e.teamKeys.join('، '), e.count, e.avg + '٪', e.best + '٪', e.last + '٪', e.passRate + '٪', e.trend === 'up' ? 'صعودی' : (e.trend === 'down' ? 'نزولی' : 'ثابت')]); });
var rowRows = [['زمان', 'نام', 'ایمیل', 'تیم‌ها', 'نوع', 'عنوان آزمون', 'دوره', 'نمره', 'نتیجه', 'حدنصاب']];
rows.forEach(function (r) { rowRows.push([mockDateText(r.at), r.name, r.email, (r.teamKeys || []).join('، '), r.examType === 'global' ? 'آزمون کلی' : 'آزمون درس', r.examTitle, r.period, r.score + '٪', r.passed ? 'قبول' : 'رد', r.passScore + '٪']); });
return mockWorkbook('تاریخچه آزمون‌ها', [{ name: 'خلاصه', rows: sumRows }, { name: 'دوره‌ها', rows: [['دوره', 'میانگین']].concat(s.periods.map(function (p) { return [p.period, p.avg]; })) }, { name: 'کارشناسان', rows: expRows }, { name: 'نتایج', rows: rowRows }], 'history');
};
function mockTeamReviewAccess(teamKey) {
var key = String(teamKey || '').trim().toLowerCase();
if (!TEAMS.some(function (t) { return t.key === key; })) err('تیم معتبر نیست.');
if (ME.role === 'admin') return key;
if (ME.role === 'team_manager' && (ME.teams || []).indexOf(key) !== -1) return key;
err('شما اجازه بررسی این تیم را ندارید.');
}
API.getTeamReview = function (teamKey) {
var key = mockTeamReviewAccess(teamKey);
var list = TEAM_REVIEWS.filter(function (r) { return r.teamKey === key; }).sort(function (a, b) { return String(b.requestedAt).localeCompare(String(a.requestedAt)); });
return { job: mockPubTeamReview(list[0] || null) };
};
API.enqueueTeamReview = function (teamKey) {
var key = mockTeamReviewAccess(teamKey);
requireAiKey();
var list = TEAM_REVIEWS.filter(function (r) { return r.teamKey === key; }).sort(function (a, b) { return String(b.requestedAt).localeCompare(String(a.requestedAt)); });
var latest = list[0] || null;
if (latest && latest.status === 'ready' && latest.dataVersion === ('v' + MOCK_VER)) return { ok: true, cached: true, processed: false, job: mockPubTeamReview(latest) };
if (latest && (latest.status === 'pending' || latest.status === 'running')) return { ok: true, cached: false, processed: false, job: mockPubTeamReview(latest) };
var now = mockNow();
var r = { reviewId: mockId('tr-'), teamKey: key, status: 'pending', result: null, summary: '', error: '', requestedBy: ME.username, requestedAt: now, startedAt: '', finishedAt: '', model: AI_STATE.model, dataVersion: 'v' + MOCK_VER };
TEAM_REVIEWS.push(r);
return { ok: true, cached: false, processed: false, job: mockPubTeamReview(r) };
};
function mockProcessTeamReview() {
var pending = TEAM_REVIEWS.filter(function (r) { return r.status === 'pending'; }).sort(function (a, b) { return String(a.requestedAt).localeCompare(String(b.requestedAt)); });
if (!pending.length) return null;
var r = pending[0];
r.status = 'running'; r.startedAt = mockNow(); r.error = '';
var rows = mockHistoryRows().filter(function (h) { return (h.teamKeys || []).indexOf(r.teamKey) !== -1; });
var pendingGaps = GAPS.filter(function (g) { return g.teamKey === r.teamKey && g.status === 'pending'; }).length;
var avg = rows.length ? Math.round(rows.reduce(function (s, h) { return s + h.score; }, 0) / rows.length) : 0;
var passRate = rows.length ? Math.round(rows.filter(function (h) { return h.passed; }).length / rows.length * 100) : 0;
var score = Math.max(0, Math.min(100, Math.round(avg * 0.7 + passRate * 0.3 - Math.min(15, pendingGaps * 2))));
var tc = teamByKey(r.teamKey);
var result = { score: score, summary: 'میانگین نمرات تیم ' + (tc ? tc.name : r.teamKey) + ' ' + avg + '٪ و نرخ قبولی ' + passRate + '٪ است؛ ' + pendingGaps + ' بخش دیده‌نشده در انتظار است.', strengths: ['شرکت در آزمون‌ها و ثبت نتایج'], risks: pendingGaps ? ['بخش‌های دیده‌نشده درس‌ها باقی مانده است'] : ['تنوع نتایج بین کارشناسان'], recommendations: ['مرور بخش‌های دیده‌نشده و برگزاری آزمون دوره‌ای بعدی'] };
r.result = result; r.summary = result.summary; r.status = 'ready'; r.finishedAt = mockNow(); r.model = AI_STATE.model;
return { ok: true, processed: true, type: 'team_review', jobId: r.reviewId, status: 'ready', review: mockPubTeamReview(r) };
}


/* ---------------- درس‌های بی‌آزمون و مدیریت تیم‌ها (پیش‌نمایش) ---------------- */
function buildMockMissing() {
var quizMap = {};
listQuizzesRaw().forEach(function (q) { quizMap[q.itemId] = q; });
var pendingByItem = {};
AI_QUESTIONS.forEach(function (q) { if (q.status === 'pending_review') pendingByItem[q.itemId] = (pendingByItem[q.itemId] || 0) + 1; });
var activeJobs = {};
AI_QUEUE.forEach(function (j) { if ((j.status === 'pending' || j.status === 'running') && j.itemId) activeJobs[j.itemId] = j; });
var items = [], seen = {}, total = 0, withQuiz = 0;
ITEMS.forEach(function (it) {
if (it.kind !== 'file' || seen[it.id]) return;
seen[it.id] = true; total++;
var base = quizMap[it.id];
var hasBase = !!(base && base.active && base.questionCount > 0);
var approvedN = aiApprovedFor(it.id).length;
if (hasBase || approvedN > 0) { withQuiz++; return; }
var tc = teamByKey(it.teamKey);
var job = activeJobs[it.id] || null;
items.push({
itemId: it.id, itemName: it.name, path: it.name, teamKey: it.teamKey, teamName: tc ? tc.name : it.teamKey,
baseQuestionCount: base ? base.questionCount : 0, baseActive: !!(base && base.active),
aiApprovedCount: approvedN, aiPendingCount: pendingByItem[it.id] || 0,
jobStatus: job ? job.status : '', jobId: job ? job.jobId : '', jobAttempts: job ? job.attempts : 0
});
});
items.sort(function (a, b) { if (a.teamName !== b.teamName) return String(a.teamName).localeCompare(String(b.teamName), 'fa'); return String(a.path).localeCompare(String(b.path), 'fa'); });
return { items: items, summary: { total: total, missing: items.length, withQuiz: withQuiz, pendingReview: items.filter(function (x) { return x.aiPendingCount > 0; }).length, queued: items.filter(function (x) { return !!x.jobStatus; }).length } };
}
API.getMissingQuizLessons = function () { isAdmin(); return { ok: true, missing: buildMockMissing() }; };
API.enqueueMissingQuizJobs = function (payload) {
isAdmin(); requireAiKey();
payload = payload || {};
var count = parseInt(payload.count, 10); if (!isFinite(count)) count = 5;
if (count < 1 || count > 10) err('تعداد سوال باید بین ۱ تا ۱۰ باشد.');
var missing = buildMockMissing();
var candidates = [];
if (payload.all === true || payload.all === 'true' || payload.all === 1) candidates = missing.items.slice();
else {
var wanted = Array.isArray(payload.itemIds) ? payload.itemIds.map(function (x) { return String(x || '').trim(); }).filter(Boolean) : [];
if (!wanted.length) err('هیچ درسی انتخاب نشده است.');
var byId = {}; missing.items.forEach(function (it) { byId[it.itemId] = it; });
if (wanted.some(function (id) { return !byId[id]; })) err('برخی درس‌های انتخاب‌شده پیدا نشدند یا اکنون آزمون تأییدشده دارند. فهرست را تازه کنید.');
var seen = {}; wanted.forEach(function (id) { if (!seen[id]) { seen[id] = true; candidates.push(byId[id]); } });
}
var skipped = [], jobs = [], capped = false;
var activeItems = {}, activeTotal = 0;
AI_QUEUE.forEach(function (j) { if (j.status === 'pending' || j.status === 'running') { activeTotal++; if (j.itemId) activeItems[j.itemId] = true; } });
var nowIso = new Date().toISOString();
candidates.forEach(function (it) {
if (activeItems[it.itemId]) { skipped.push({ itemId: it.itemId, itemName: it.itemName, reason: 'active_job' }); return; }
if (activeTotal >= 200) { capped = true; return; }
activeItems[it.itemId] = true; activeTotal++;
var job = { jobId: 'j-ai-' + (++AI_STATE.seq) + '-' + Date.now(), itemId: it.itemId, itemName: it.itemName, status: 'pending', questionCount: count, resultCount: 0, attempts: 0, requestedBy: ME.username, requestedAt: nowIso, startedAt: '', finishedAt: '', nextAttemptAt: '', model: AI_STATE.model, error: '' };
AI_QUEUE.push(job); jobs.push(job);
});
return { ok: true, queued: jobs.length, jobs: jobs, skipped: skipped, capped: capped, maxBulk: 200, message: jobs.length ? ('برای ' + jobs.length + ' درس کار ساخت سوال در صف ثبت شد. هر اجرا یک درس را به Gemini می‌فرستد.') : 'کاری جدیدی در صف ثبت نشد.' };
};

API.listTeams = function () { if (ME.role !== 'admin' && ME.role !== 'team_manager') err('شما دسترسی لازم برای این عملیات را ندارید.'); return { ok: true, teams: TEAMS.map(pubAdminTeam), sheetInfo: mockSheetInfo() }; };
API.saveTeam = function (payload) {
isAdmin();
payload = payload || {};
var originalKey = String(payload.originalKey || '').trim().toLowerCase();
var key = String(payload.key || originalKey || '').trim().toLowerCase();
var name = clean(payload.name, 80);
if (!name) err('نام تیم را وارد کنید.');
if (!/^[a-z][a-z0-9_-]{1,39}$/.test(key)) err('کلید تیم باید فقط حروف کوچک انگلیسی، عدد و خط تیره باشد (مثل life).');
var existing = originalKey ? teamByKey(originalKey) : null;
if (originalKey && !existing) err('تیم مورد نظر پیدا نشد.');
if (TEAMS.some(function (t) { return t.key === key && t.key !== originalKey; })) err('این کلید تیم قبلاً استفاده شده است.');
var aliasIn = Array.isArray(payload.aliases) ? payload.aliases : String(payload.aliases || '').split(/[|,،]/);
var aliases = [];
[existing ? existing.key : '', existing ? existing.name : '', key, name].concat(existing ? (existing.aliases || []) : [], aliasIn).forEach(function (a) {
var v = clean(a, 80); if (v && aliases.indexOf(v) === -1) aliases.push(v);
});
var color = clean(payload.color, 20) || 'blue';
var icon = clean(payload.icon, 8) || '◈';
var team;
if (existing) {
if (originalKey !== key) {
USERS.forEach(function (u) {
if (u.role === 'admin') return;
if ((u.teams || []).indexOf(originalKey) !== -1) {
u.teams = (u.teams || []).map(function (k) { return k === originalKey ? key : k; }).filter(function (k, i, a) { return a.indexOf(k) === i; });
}
});
ITEMS.forEach(function (it) { if (it.teamKey === originalKey) it.teamKey = key; });
if (PATHS[originalKey]) { PATHS[key] = PATHS[originalKey]; delete PATHS[originalKey]; }
GLOBAL_EXAMS.forEach(function (e) { e.teamKeys = (e.teamKeys || []).map(function (k) { return k === originalKey ? key : k; }); });
TEAM_REVIEWS.forEach(function (r) { if (r.teamKey === originalKey) r.teamKey = key; });
GAPS.forEach(function (g) { if (g.teamKey === originalKey) g.teamKey = key; });
}
team = { key: key, name: name, aliases: aliases, color: color, icon: icon, id: existing.id };
var idx = TEAMS.indexOf(existing); TEAMS[idx] = team;
} else {
team = { key: key, name: name, aliases: aliases, color: color, icon: icon, id: 't-' + key + '-' + Date.now() };
TEAMS.push(team);
}
return { ok: true, team: pubAdminTeam(team), teams: TEAMS.map(pubAdminTeam), sheetInfo: mockSheetInfo() };
};
API.deleteTeam = function (key) {
isAdmin();
var targetKey = String(key || '').trim().toLowerCase();
var existing = teamByKey(targetKey);
if (!existing) err('تیم مورد نظر پیدا نشد.');
if (TEAMS.length <= 1) err('حداقل یک تیم باید باقی بماند.');
TEAMS = TEAMS.filter(function (t) { return t.key !== targetKey; });
USERS.forEach(function (u) { if (u.role !== 'admin') u.teams = (u.teams || []).filter(function (k) { return k !== targetKey; }); });
ITEMS = ITEMS.filter(function (it) { return it.teamKey !== targetKey; });
delete PATHS[targetKey];
GLOBAL_EXAMS.forEach(function (e) { e.teamKeys = (e.teamKeys || []).filter(function (k) { return k !== targetKey; }); });
GAPS = GAPS.filter(function (g) { return g.teamKey !== targetKey; });
TEAM_REVIEWS = TEAM_REVIEWS.filter(function (r) { return r.teamKey !== targetKey; });
return { ok: true, deletedKey: targetKey, folderKept: true, teams: TEAMS.map(pubAdminTeam), sheetInfo: mockSheetInfo() };
};

/* ---------------- رتبه‌بندی، ضعف‌های تیمی و یادآوری درس‌ها (نمونه) ---------------- */
function mockLeaderScore(progress, avgScore, attempts) {
var p = Math.max(0, Math.min(100, Number(progress) || 0));
var a = Math.max(0, Math.min(100, Number(avgScore) || 0));
var t = Math.min(100, Math.max(0, Number(attempts) || 0) * 10);
return Math.round(p * 0.45 + a * 0.45 + t * 0.10);
}
function mockTeamLessons(tk) {
var team = teamByKey(tk);
var teamName = team ? team.name : tk;
var seen = {}, out = [];
(PATHS[tk] || []).forEach(function (p) {
if (seen[p.itemId]) return;
seen[p.itemId] = true;
var it = itemById(p.itemId);
var z = QUIZZES[p.itemId];
var comb = combinedQuiz(p.itemId, false);
out.push({ teamKey: tk, teamName: teamName, itemId: p.itemId, title: clean(p.title, 200) || (it && it.name) || (z && z.itemName) || p.itemId, hasQuiz: !!comb, passScore: comb ? comb.passScore : 0 });
});
Object.keys(QUIZZES).forEach(function (id) {
if (seen[id]) return;
var it = itemById(id);
if (!it || it.teamKey !== tk) return;
var comb = combinedQuiz(id, false);
if (!comb) return;
seen[id] = true;
out.push({ teamKey: tk, teamName: teamName, itemId: id, title: (it && it.name) || comb.itemName || id, hasQuiz: true, passScore: comb.passScore });
});
return out;
}
function mockLearningSnapshot(scopeKeys) {
var scopeSet = {};
scopeKeys.forEach(function (k) { scopeSet[k] = true; });
var attemptsByUser = {};
ATTEMPTS.forEach(function (a) {
var u = USERS.find(function (x) { return x.email === a.email; });
var uk = u ? u.username : String(a.email || '').split('@')[0];
if (!attemptsByUser[uk]) attemptsByUser[uk] = {};
var prev = attemptsByUser[uk][a.itemId] || { attempts: 0, passed: false, best: 0, last: 0, lastAt: '', lastPassed: false, failed: 0 };
prev.attempts++;
var score = Math.max(0, Math.min(100, Number(a.score) || 0));
if (score > prev.best) prev.best = score;
if (!prev.lastAt || a.at > prev.lastAt) { prev.lastAt = a.at; prev.last = score; prev.lastPassed = !!a.passed; }
if (a.passed) prev.passed = true; else prev.failed++;
attemptsByUser[uk][a.itemId] = prev;
});
var learners = [];
USERS.forEach(function (u) {
if (u.role !== 'learner' || u.status === 'disabled') return;
var mine = (u.teams || []).filter(function (tk) { return scopeSet[tk] && teamByKey(tk); });
if (!mine.length) return;
var uAtt = attemptsByUser[u.username] || {};
var uViews = VIEWS[u.email] || {};
var lessons = [], byTeam = {};
mine.forEach(function (tk) {
var bt = byTeam[tk] || { teamKey: tk, teamName: (teamByKey(tk) || {}).name || tk, lessons: [], total: 0, done: 0, attempts: 0, passedLessons: 0, attempted: 0, sumBest: 0, failedAttempts: 0, lowScoreCount: 0, undoneCount: 0 };
mockTeamLessons(tk).forEach(function (l) {
var au = uAtt[l.itemId] || null;
var viewedAt = uViews[l.itemId] || '';
var viewed = !!viewedAt;
var attemptsCount = au ? au.attempts : 0;
var passed = !!(au && au.passed);
var hasQuiz = !!l.hasQuiz;
var done = false, status = 'todo';
if (hasQuiz) { done = passed; if (passed) status = 'done'; else if (attemptsCount > 0) status = 'failed'; else if (viewed) status = 'in_progress'; }
else { done = viewed; status = viewed ? 'done' : 'todo'; }
var bestScore = au ? au.best : 0;
var lastScore = au ? au.last : 0;
var st = { itemId: l.itemId, title: l.title, teamKey: tk, teamName: l.teamName, hasQuiz: hasQuiz, passScore: l.passScore, viewed: viewed, lastViewedAt: viewedAt, attemptsCount: attemptsCount, passed: passed, bestScore: bestScore, lastScore: lastScore, lastPassed: !!(au && au.lastPassed), lastAt: au ? (au.lastAt || '') : '', failedAttempts: au ? au.failed : 0, lowScore: hasQuiz && attemptsCount > 0 && !passed && bestScore < l.passScore, status: status, done: done };
lessons.push(st); bt.lessons.push(st);
bt.total++; if (done) bt.done++; else bt.undoneCount++;
if (passed) bt.passedLessons++;
bt.attempts += attemptsCount;
if (attemptsCount > 0) { bt.attempted++; bt.sumBest += bestScore; }
bt.failedAttempts += st.failedAttempts;
if (st.lowScore) bt.lowScoreCount++;
});
byTeam[tk] = bt;
});
var total = lessons.length, done = lessons.filter(function (l) { return l.done; }).length;
var attempted = lessons.filter(function (l) { return l.attemptsCount > 0; });
var avgScore = attempted.length ? Math.round(attempted.reduce(function (s, l) { return s + l.bestScore; }, 0) / attempted.length) : 0;
var lastActivity = '';
lessons.forEach(function (l) { if (l.lastViewedAt > lastActivity) lastActivity = l.lastViewedAt; if (l.lastAt > lastActivity) lastActivity = l.lastAt; });
learners.push({
userId: u.userId, username: u.username, email: u.email, fullName: u.fullName || u.name || u.username, active: true,
teamKeys: mine.slice(), teamNames: mine.map(function (tk) { return (teamByKey(tk) || {}).name || tk; }),
lessons: lessons, byTeam: byTeam, total: total, doneCount: done, undoneCount: total - done,
progress: total ? Math.round((done / total) * 100) : 0, avgScore: avgScore,
attempts: lessons.reduce(function (s, l) { return s + l.attemptsCount; }, 0),
passedLessons: lessons.filter(function (l) { return l.passed; }).length,
failedAttempts: lessons.reduce(function (s, l) { return s + l.failedAttempts; }, 0),
lowScoreCount: lessons.filter(function (l) { return l.lowScore; }).length, lastActivity: lastActivity
});
});
return { learners: learners };
}
API.getLeaderboard = function (options) {
options = options && typeof options === 'object' ? options : {};
var allowed = myTeams().map(function (t) { return t.key; });
if (!allowed.length) err('به هیچ تیمی دسترسی ندارید.');
var rawKey = String(options.teamKey || 'all').trim() || 'all';
var selected = 'all';
if (rawKey !== 'all') { if (allowed.indexOf(rawKey) === -1) err('به این تیم دسترسی ندارید.'); selected = rawKey; }
if (ME.role === 'learner' && selected !== 'all') err('کارشناس فقط رتبه خود و هم‌تیمی‌هایش را می‌بیند.');
var teamOptions = allowed.map(function (k) { var t = teamByKey(k); return { key: k, name: t ? t.name : k }; });
var everyone = mockLearningSnapshot(allowed).learners.map(function (l) {
return { userId: l.userId, username: l.username, fullName: l.fullName, teamKeys: l.teamKeys.slice(), teamNames: l.teamNames.slice(), progress: l.progress, avgScore: l.avgScore, attempts: l.attempts, doneCount: l.doneCount, total: l.total, passedLessons: l.passedLessons, score: mockLeaderScore(l.progress, l.avgScore, l.attempts), lastActivity: l.lastActivity };
});
everyone.sort(function (a, b) { return (b.score - a.score) || (b.avgScore - a.avgScore) || (b.attempts - a.attempts) || (b.progress - a.progress) || String(a.fullName).localeCompare(String(b.fullName), 'fa'); });
everyone.forEach(function (r, i) { r.rank = i + 1; });
var scoreNote = 'امتیاز = ۴۵٪ درصد پیشرفت + ۴۵٪ میانگین بهترین نمره آزمون‌ها + ۱۰٪ تلاش (تا ۱۰ آزمون).';
if (ME.role === 'learner') {
var idx = everyone.findIndex(function (r) { return r.userId === ME.userId; });
var me = null, rows = [];
if (idx >= 0) {
me = everyone[idx];
var total = everyone.length, win = Math.min(5, total);
var start = Math.max(0, idx - 2);
if (start + win > total) start = Math.max(0, total - win);
rows = everyone.slice(start, start + win).map(function (r) { var c = JSON.parse(JSON.stringify(r)); c.isMe = r.userId === me.userId; return c; });
}
return { mode: 'window', me: me, rows: rows, total: everyone.length, teamOptions: teamOptions, selectedTeam: 'all', scoreNote: scoreNote, formula: { progressWeight: 45, scoreWeight: 45, attemptWeight: 10, attemptCap: 10 }, generatedAt: new Date().toISOString() };
}
var filtered = selected === 'all' ? everyone.slice() : everyone.filter(function (r) { return r.teamKeys.indexOf(selected) !== -1; });
filtered.forEach(function (r, i) { r.rank = i + 1; });
var snap = mockLearningSnapshot(allowed);
var teamList = selected === 'all' ? allowed : [selected];
var teamRows = teamList.map(function (tk) {
var members = snap.learners.filter(function (l) { return l.teamKeys.indexOf(tk) !== -1; });
var sumP = 0, sumA = 0, att = 0;
members.forEach(function (l) {
var bt = l.byTeam[tk] || { total: 0, done: 0, attempted: 0, sumBest: 0, attempts: 0 };
sumP += bt.total ? Math.round((bt.done / bt.total) * 100) : 0;
sumA += bt.attempted ? Math.round(bt.sumBest / bt.attempted) : 0;
att += bt.attempts;
});
var n = members.length;
var progress = n ? Math.round(sumP / n) : 0, avgScore = n ? Math.round(sumA / n) : 0;
var attemptScore = n ? Math.min(100, Math.round((att / n) * 10)) : 0;
var t = teamByKey(tk);
return { key: tk, name: t ? t.name : tk, members: n, progress: progress, avgScore: avgScore, attempts: att, score: Math.round(progress * 0.45 + avgScore * 0.45 + attemptScore * 0.10) };
});
teamRows.sort(function (a, b) { return (b.score - a.score) || (b.avgScore - a.avgScore) || (b.progress - a.progress) || String(a.name).localeCompare(String(b.name), 'fa'); });
teamRows.forEach(function (t, i) { t.rank = i + 1; });
return { mode: 'table', rows: filtered, teams: teamRows, summary: { experts: filtered.length, teams: teamRows.length, avgProgress: filtered.length ? Math.round(filtered.reduce(function (s, r) { return s + r.progress; }, 0) / filtered.length) : 0, avgScore: filtered.length ? Math.round(filtered.reduce(function (s, r) { return s + r.avgScore; }, 0) / filtered.length) : 0, topExpert: filtered[0] ? filtered[0].fullName : '', topTeam: teamRows[0] ? teamRows[0].name : '' }, total: everyone.length, teamOptions: teamOptions, selectedTeam: selected, scoreNote: scoreNote, formula: { progressWeight: 45, scoreWeight: 45, attemptWeight: 10, attemptCap: 10 }, generatedAt: new Date().toISOString() };
};
API.getTeamGaps = function (options) {
canReport();
options = options && typeof options === 'object' ? options : {};
var allowed = myTeams().map(function (t) { return t.key; });
var rawKey = String(options.teamKey || 'all').trim() || 'all';
var selected = 'all';
if (rawKey !== 'all') { if (allowed.indexOf(rawKey) === -1) err('به این تیم دسترسی ندارید.'); selected = rawKey; }
var scopeTeams = selected === 'all' ? allowed : [selected];
var snap = mockLearningSnapshot(scopeTeams);
var label = function (s, hasQuiz) { if (s === 'todo') return 'شروع‌نشده'; if (s === 'in_progress') return 'نصفه (بدون آزمون)'; if (s === 'failed') return 'قبول‌نشده / نمره پایین'; if (s === 'done') return hasQuiz ? 'قبول‌شده' : 'دیده‌شده'; return s; };
var lessonMap = {}, expertRows = [];
snap.learners.forEach(function (l) {
var myLessons = [];
l.lessons.forEach(function (st) {
var key = st.teamKey + '|' + st.itemId;
var agg = lessonMap[key];
if (!agg) agg = lessonMap[key] = { key: key, itemId: st.itemId, title: st.title, teamKey: st.teamKey, teamName: st.teamName, hasQuiz: st.hasQuiz, passScore: st.passScore, assignedCount: 0, doneCount: 0, undoneCount: 0, failedAttempts: 0, lowScoreCount: 0, attemptedCount: 0, sumBest: 0, weakExperts: [] };
agg.assignedCount++; if (st.done) agg.doneCount++; else agg.undoneCount++;
agg.failedAttempts += st.failedAttempts; if (st.lowScore) agg.lowScoreCount++;
if (st.attemptsCount > 0) { agg.attemptedCount++; agg.sumBest += st.bestScore; }
if (st.status !== 'done') agg.weakExperts.push({ userId: l.userId, fullName: l.fullName, username: l.username, status: st.status, reason: label(st.status, st.hasQuiz), attemptsCount: st.attemptsCount, bestScore: st.bestScore, passScore: st.passScore, lastAt: st.lastAt || st.lastViewedAt || '' });
myLessons.push({ itemId: st.itemId, title: st.title, teamKey: st.teamKey, teamName: st.teamName, hasQuiz: st.hasQuiz, passScore: st.passScore, viewed: st.viewed, status: st.status, reason: label(st.status, st.hasQuiz), done: st.done, attemptsCount: st.attemptsCount, passed: st.passed, bestScore: st.bestScore, lastScore: st.lastScore, failedAttempts: st.failedAttempts, lowScore: st.lowScore, lastAt: st.lastAt || st.lastViewedAt || '' });
});
var order = { todo: 0, in_progress: 1, failed: 2, done: 3 };
myLessons.sort(function (a, b) { return (order[a.status] - order[b.status]) || (b.failedAttempts - a.failedAttempts) || (a.bestScore - b.bestScore) || String(a.title).localeCompare(String(b.title), 'fa'); });
var weakLessons = myLessons.filter(function (x) { return x.status !== 'done'; });
var undoneCount = weakLessons.filter(function (x) { return x.status === 'todo' || x.status === 'in_progress'; }).length;
var issueScore = undoneCount * 3 + l.failedAttempts + l.lowScoreCount * 2;
expertRows.push({ userId: l.userId, username: l.username, fullName: l.fullName, teamKeys: l.teamKeys.slice(), teamNames: l.teamNames.slice(), progress: l.progress, avgScore: l.avgScore, attempts: l.attempts, doneCount: l.doneCount, total: l.total, undoneCount: undoneCount, lowScoreCount: l.lowScoreCount, failedAttempts: l.failedAttempts, weakCount: weakLessons.length, issueScore: issueScore, lastActivity: l.lastActivity, lessons: myLessons });
});
expertRows.sort(function (a, b) { return (b.issueScore - a.issueScore) || (a.progress - b.progress) || (a.avgScore - b.avgScore) || String(a.fullName).localeCompare(String(b.fullName), 'fa'); });
var weakLessonList = Object.keys(lessonMap).map(function (k) {
var agg = lessonMap[k];
agg.avgScore = agg.attemptedCount ? Math.round(agg.sumBest / agg.attemptedCount) : 0;
agg.weakCount = agg.weakExperts.length;
agg.issueScore = agg.undoneCount * 3 + agg.failedAttempts + agg.lowScoreCount * 2;
delete agg.sumBest; delete agg.attemptedCount;
return agg;
}).filter(function (l) { return l.issueScore > 0; }).sort(function (a, b) { return (b.issueScore - a.issueScore) || (a.avgScore - b.avgScore) || (b.undoneCount - a.undoneCount) || String(a.title).localeCompare(String(b.title), 'fa'); });
var teamRows = scopeTeams.map(function (tk) {
var members = snap.learners.filter(function (l) { return l.teamKeys.indexOf(tk) !== -1; });
var sumP = 0, sumA = 0, att = 0, undone = 0, failed = 0, low = 0, lessonsCount = 0;
members.forEach(function (l) {
var bt = l.byTeam[tk] || { total: 0, done: 0, attempted: 0, sumBest: 0, attempts: 0, failedAttempts: 0, lowScoreCount: 0, undoneCount: 0 };
sumP += bt.total ? Math.round((bt.done / bt.total) * 100) : 0;
sumA += bt.attempted ? Math.round(bt.sumBest / bt.attempted) : 0;
att += bt.attempts; undone += bt.undoneCount; failed += bt.failedAttempts; low += bt.lowScoreCount;
if (bt.total > lessonsCount) lessonsCount = bt.total;
});
var n = members.length;
var weakCount = weakLessonList.filter(function (l) { return l.teamKey === tk; }).length;
var t = teamByKey(tk);
return { key: tk, name: t ? t.name : tk, members: n, lessonsCount: lessonsCount, progress: n ? Math.round(sumP / n) : 0, avgScore: n ? Math.round(sumA / n) : 0, attempts: att, undoneCount: undone, failedAttempts: failed, lowScoreCount: low, weakLessonsCount: weakCount, issueScore: undone * 3 + failed + low * 2 };
});
teamRows.sort(function (a, b) { return (b.issueScore - a.issueScore) || (a.progress - b.progress) || String(a.name).localeCompare(String(b.name), 'fa'); });
return { selectedTeam: selected, teamOptions: allowed.map(function (k) { var t = teamByKey(k); return { key: k, name: t ? t.name : k }; }), summary: { teams: teamRows.length, experts: expertRows.length, weakLessons: weakLessonList.length, undoneLessons: expertRows.reduce(function (s, e) { return s + e.undoneCount; }, 0), lowScores: expertRows.reduce(function (s, e) { return s + e.lowScoreCount; }, 0), failedAttempts: expertRows.reduce(function (s, e) { return s + e.failedAttempts; }, 0), needsAttention: expertRows.filter(function (e) { return e.issueScore > 0; }).length }, teams: teamRows, lessons: weakLessonList.slice(0, 150), totalWeakLessons: weakLessonList.length, experts: expertRows, totalExperts: expertRows.length, truncatedExperts: false, generatedAt: new Date().toISOString() };
};

var REMINDER_STATE = { enabled: true, intervalDays: 3, useGemini: false, triggerInstalled: true, lastRunAt: '', lastRunSummary: null };
function mockReminderIsType(t) { return t === 'lesson_reminder' || String(t || '').indexOf('reminder_') === 0; }
function mockReminderReasonFromType(t) { if (t === 'reminder_in_progress') return 'in_progress'; if (t === 'reminder_not_passed') return 'not_passed'; return 'not_started'; }
function mockReminderReasonLabel(r) { if (r === 'in_progress') return 'درس نصفه مانده (آزمون نداده)'; if (r === 'not_passed') return 'آزمون را قبول نشده'; return 'درس را شروع نکرده'; }
function mockReminderTypeForReason(r) { if (r === 'in_progress') return 'reminder_in_progress'; if (r === 'not_passed') return 'reminder_not_passed'; return 'reminder_not_started'; }
function mockReminderSettingsPayload() {
return { enabled: !!REMINDER_STATE.enabled, intervalDays: Number(REMINDER_STATE.intervalDays) || 3, useGemini: !!REMINDER_STATE.useGemini, geminiAvailable: !!AI_STATE.hasKey, maxPerRun: 100, triggerSchedule: 'هر روز ساعت ۹ صبح' };
}
function mockReminderPayload() {
var all = NOTIFICATIONS.filter(function (n) { return mockReminderIsType(n.type); }).slice().sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
var now = Date.now();
var history = all.slice(0, 50).map(function (n) {
var reason = mockReminderReasonFromType(n.type);
var parts = String(n.refId || '').split('|');
return { id: n.id, userId: n.userId, username: String(n.email || '').split('@')[0], fullName: n.fullName, title: n.title, body: n.body, type: n.type, reason: reason, reasonLabel: mockReminderReasonLabel(reason), lessonId: parts.length > 1 ? parts.slice(1).join('|') : '', createdAt: n.createdAt, readAt: n.readAt, read: !!n.readAt };
});
return { settings: mockReminderSettingsPayload(), history: history, totalHistory: all.length, summary: { total: all.length, sentLast7Days: all.filter(function (n) { var t = Date.parse(n.createdAt); return isFinite(t) && t >= now - 7 * 86400000; }).length, unread: all.filter(function (n) { return !n.readAt; }).length, lastSentAt: all[0] ? all[0].createdAt : '' }, triggerInstalled: !!REMINDER_STATE.triggerInstalled, triggerError: '', lastRunAt: REMINDER_STATE.lastRunAt || '', lastRunSummary: REMINDER_STATE.lastRunSummary || null };
}
API.saveReminderSettings = function (payload) {
isAdmin();
payload = payload || {};
var rawDays = payload.intervalDays === undefined || payload.intervalDays === null || payload.intervalDays === '' ? (Number(REMINDER_STATE.intervalDays) || 3) : Number(payload.intervalDays);
if (!isFinite(rawDays) || Math.floor(rawDays) !== rawDays || rawDays < 1 || rawDays > 30) err('فاصله یادآوری باید عددی بین ۱ تا ۳۰ روز باشد.');
function b(v, d) { if (v === undefined || v === null) return d; return v === true || v === 1 || v === '1' || v === 'true' || v === 'on'; }
REMINDER_STATE.enabled = b(payload.enabled, REMINDER_STATE.enabled);
REMINDER_STATE.intervalDays = rawDays;
REMINDER_STATE.useGemini = b(payload.useGemini, REMINDER_STATE.useGemini);
return { ok: true, settings: mockReminderSettingsPayload(), message: 'تنظیمات یادآوری ذخیره شد: ' + (REMINDER_STATE.enabled ? 'روشن' : 'خاموش') + '، حداکثر یک یادآوری برای هر کارشناس و درس در هر ' + rawDays + ' روز، متن ' + (REMINDER_STATE.useGemini ? 'با Gemini (در نبود کلید خطا: متن آماده)' : 'آماده') + '.' };
};
API.installReminderTrigger = function () {
isAdmin();
REMINDER_STATE.triggerInstalled = true;
return { ok: true, reminders: mockReminderPayload(), message: 'زمان‌بند یادآوری درس‌ها ساخته شد (هر روز ساعت ۹ صبح).' };
};
API.runLessonRemindersNow = function () {
isAdmin();
if (!REMINDER_STATE.enabled) return { ok: true, processed: false, sent: 0, reason: 'disabled', message: 'یادآوری خودکار خاموش است. مدیر می‌تواند آن را از پنل مدیریت روشن کند.' };
var now = Date.now(), nowIso = new Date(now).toISOString();
var snap = mockLearningSnapshot(TEAMS.map(function (t) { return t.key; }));
var lastByRef = {};
NOTIFICATIONS.forEach(function (n) { if (!mockReminderIsType(n.type)) return; var t = Date.parse(n.createdAt); if (!isFinite(t)) return; var ref = String(n.refId || ''); if (!ref) return; if (!lastByRef[ref] || t > lastByRef[ref]) lastByRef[ref] = t; });
var cutoff = now - (Number(REMINDER_STATE.intervalDays) || 3) * 86400000;
var candidates = [];
snap.learners.forEach(function (l) { l.lessons.forEach(function (st) { if (st.done) return; var reason = st.hasQuiz ? (st.status === 'failed' ? 'not_passed' : (st.status === 'in_progress' ? 'in_progress' : 'not_started')) : (st.viewed ? '' : 'not_started'); if (reason) candidates.push({ learner: l, lesson: st, reason: reason }); }); });
var sent = 0, skippedRepeat = 0, skippedCap = 0, geminiUsed = 0;
var canGemini = REMINDER_STATE.useGemini && AI_STATE.hasKey;
candidates.forEach(function (c) {
var refId = (c.learner.username + '|' + c.lesson.itemId).slice(0, 80);
if (lastByRef[refId] && lastByRef[refId] > cutoff) { skippedRepeat++; return; }
if (sent >= 100) { skippedCap++; return; }
var title = 'یادآوری درس: ' + c.lesson.title;
var body;
if (c.reason === 'in_progress') body = 'سلام ' + c.learner.fullName + '، درس «' + c.lesson.title + '» را نصفه گذاشتی و هنوز آزمونش را ندادی. یک سر بزن و تمامش کن.';
else if (c.reason === 'not_passed') body = 'سلام ' + c.learner.fullName + '، درس «' + c.lesson.title + '» را هنوز قبول نشدی. یک بار دیگر امتحان بده و تمامش کن.';
else body = 'سلام ' + c.learner.fullName + '، درس «' + c.lesson.title + '» را هنوز شروع نکردی. یک سر بزن و تمامش کن.';
if (canGemini) { body = 'سلام ' + c.learner.fullName + '، یادت نره درس «' + c.lesson.title + '» رو کامل کنی؛ منتظرت هستیم.'; geminiUsed++; }
NOTIFICATIONS.push({ id: mockId('ntf-'), userId: c.learner.userId, email: c.learner.email, fullName: c.learner.fullName, title: title, body: body, type: mockReminderTypeForReason(c.reason), refId: refId, createdBy: 'system', createdAt: nowIso, readAt: '' });
lastByRef[refId] = now;
sent++;
});
var summary = { runAt: nowIso, by: 'admin', candidates: candidates.length, sent: sent, skippedRepeat: skippedRepeat, skippedCap: skippedCap, geminiEnabled: !!canGemini, geminiUsed: geminiUsed, geminiFallbacks: 0, intervalDays: REMINDER_STATE.intervalDays };
REMINDER_STATE.lastRunAt = nowIso; REMINDER_STATE.lastRunSummary = summary;
return { ok: true, processed: sent > 0, reason: sent ? 'sent' : 'nothing', sent: sent, skippedRepeat: skippedRepeat, skippedCap: skippedCap, candidates: candidates.length, geminiUsed: geminiUsed, geminiFallbacks: 0, runAt: nowIso, summary: summary, message: sent ? (sent + ' یادآوری برای ' + candidates.length + ' مورد بررسی‌شده ساخته شد' + (skippedRepeat ? ' و ' + skippedRepeat + ' مورد به‌خاطر ضدتکرار رد شد' : '') + '.') : (candidates.length ? 'همه موارد معتبر قبلاً یادآوری شده‌اند (ضدتکرار).' : 'موردی برای یادآوری نیست.') };
};

/* ---------------- احراز هویت پیش‌نمایش ---------------- */
API.doLogin = function (username, password) {
var uname = String(username || '').trim().toLowerCase();
var u = userByUsername(uname);
if (!u || String(u.password) !== String(password || '')) err('یوزر یا پسورد اشتباه است.');
if (u.status !== 'active') err('حساب شما غیرفعال شده است. با مدیر سامانه تماس بگیرید.');
var token = 'preview-' + (++TOKEN_SEQ) + '-' + Date.now() + '-' + Math.floor(Math.random() * 1e9);
SESSIONS[token] = { userId: u.userId, username: u.username };
saveSessions();
var nowIso = new Date().toISOString();
u.lastLoginAt = nowIso; u.lastSeenAt = nowIso; PRESENCE[u.userId] = Date.now();
ME = u;
var out = { ok: true, token: token, user: pubUser(), mustChangePassword: !!u.mustChangePassword };
if (!u.mustChangePassword) { out.boot = buildBootPayload(); out.home = out.boot.home; }
return out;
};
API.doLogout = function (token) { if (token) { delete SESSIONS[token]; saveSessions(); } return { ok: true }; };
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
var out = { ok: true };
try { out.boot = buildBootPayload(); out.home = out.boot.home; } catch (e) {}
return out;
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
