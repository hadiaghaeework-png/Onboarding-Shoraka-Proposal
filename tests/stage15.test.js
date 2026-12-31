/**
 * تست‌های مرحله ۱۵ — دکمه‌های جدا «شروع/مرور درس» و «آزمون» در مسیر یادگیری:
 * درس با آزمون دو دکمه هم‌زمان دارد؛ درس بدون آزمون فقط دکمه درس؛ درس تمام‌شده
 * «مرور درس» و آزمون قابل تکرار دارد؛ وضعیت آزمون کنار دکمه آزمون می‌ماند و در
 * موبایل دکمه‌ها زیر هم و تمام‌عرض می‌شوند.
 * اجرا: node --test tests/stage15.test.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { gunzipSync } = require('node:zlib');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const app = read('App.html');
const styles = read('Styles.html');
const index = read('Index.html');
const readme = read('README.md');
const requirements = read('docs/requirements.md');
const preview = read('docs/ui-preview.html');

function faDigits(value) {
  return String(value).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[d]);
}

/* تابع واقعی lessonActionsHtml را از App.html جدا و در محیط ساده Node اجرا می‌کند. */
function loadLessonActionsHtml() {
  const start = app.indexOf('function lessonActionsHtml(');
  assert.ok(start !== -1, 'تابع lessonActionsHtml در App.html پیدا نشد');
  const end = app.indexOf('\n}', start);
  assert.ok(end !== -1, 'پایان تابع lessonActionsHtml پیدا نشد');
  const source = app.slice(start, end + 2);
  const sandbox = {
    esc: (s) => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    ico: (name, cls) => '<svg class="ico' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#i-' + name + '"></use></svg>',
    faNum: (n) => faDigits(Number(n) || 0),
    faPct: (n) => faDigits(Number(n) || 0) + '٪'
  };
  vm.createContext(sandbox);
  vm.runInContext(source + '\nthis.__lessonActionsHtml = lessonActionsHtml;', sandbox);
  return sandbox.__lessonActionsHtml;
}

const lessonActionsHtml = loadLessonActionsHtml();
const countButtons = (html) => (html.match(/<button\b/g) || []).length;

test('مرحله ۱۵: درس با آزمونِ شروع‌نشده دو دکمه جدا و وضعیت آزمون دارد', () => {
  const html = lessonActionsHtml('i-lesson-1', 'درس نمونه با آزمون', true, false, { attempts: 0, bestScore: 0, passed: false, maxAttempts: 0 });
  assert.equal(countButtons(html), 2, 'درس با آزمون باید دقیقاً دو دکمه داشته باشد');
  assert.ok(html.includes('data-action="open-item" data-id="i-lesson-1"'), 'دکمه درس لینک باز کردن درس را ندارد');
  assert.ok(html.includes('data-action="start-quiz" data-id="i-lesson-1"'), 'دکمه آزمون جریان آزمون را باز نمی‌کند');
  assert.ok(html.includes('شروع درس'), 'برچسب دکمه درس «شروع درس» نیست');
  assert.ok(html.includes('شروع آزمون'), 'برچسب دکمه آزمون شروع‌نشده «شروع آزمون» نیست');
  assert.ok(html.includes('aria-label="شروع درس درس نمونه با آزمون"'), 'aria دکمه درس کامل نیست');
  assert.ok(html.includes('aria-label="شروع آزمون درس نمونه با آزمون"'), 'aria دکمه آزمون کامل نیست');
  assert.ok(html.includes('role="group"'), 'گروه دکمه‌ها نقش دسترس‌پذیر ندارد');
  assert.ok(html.includes('شروع‌نشده'), 'وضعیت شروع‌نشده آزمون نمایش داده نمی‌شود');
  assert.ok(html.includes('نمره: —'), 'نمره آزمون شروع‌نشده نمایش داده نمی‌شود');
  assert.ok(html.includes('تلاش‌های باقی‌مانده: نامحدود'), 'تعداد تلاش باقی‌مانده نمایش داده نمی‌شود');
});

test('مرحله ۱۵: درس با آزمونِ تلاش‌شده دکمه آزمون دوباره و نمره/تلاش باقی‌مانده دارد', () => {
  const html = lessonActionsHtml('i-lesson-2', 'درس نمونه دوم', true, false, { attempts: 2, bestScore: 55, passed: false, maxAttempts: 5 });
  assert.equal(countButtons(html), 2);
  assert.ok(html.includes('شروع درس'));
  assert.ok(html.includes('آزمون دوباره'), 'برای آزمون تلاش‌شده دکمه «آزمون دوباره» نیست');
  assert.ok(html.includes('aria-label="آزمون دوباره درس نمونه دوم"'));
  assert.ok(html.includes('در انتظار قبولی'), 'وضعیت در انتظار قبولی نمایش داده نمی‌شود');
  assert.ok(html.includes('نمره: ۵۵٪'), 'بهترین نمره نمایش داده نمی‌شود');
  assert.ok(html.includes('تلاش‌های باقی‌مانده: ۳'), 'تعداد تلاش باقی‌مانده از سقف کم نمی‌شود');
});

test('مرحله ۱۵: درس تمام‌شده «مرور درس» دارد و آزمون قابل تکرار است', () => {
  const passed = lessonActionsHtml('i-lesson-3', 'درس تمام‌شده', true, true, { attempts: 3, bestScore: 100, passed: true, maxAttempts: 0 });
  assert.equal(countButtons(passed), 2);
  assert.ok(passed.includes('مرور درس'), 'درس تمام‌شده دکمه «مرور درس» ندارد');
  assert.ok(!passed.includes('شروع درس'));
  assert.ok(passed.includes('آزمون دوباره'), 'آزمون درس تمام‌شده قابل تکرار نیست');
  assert.ok(passed.includes('class="pill ok">قبول</span>'), 'وضعیت قبولی نمایش داده نمی‌شود');
  assert.ok(passed.includes('نمره: ۱۰۰٪'));
  assert.ok(passed.includes('تلاش‌های باقی‌مانده: نامحدود'));
});

test('مرحله ۱۵: درس بدون آزمون فقط دکمه درس دارد؛ برای درس تمام‌شده «مرور درس»', () => {
  const todo = lessonActionsHtml('i-lesson-4', 'درس بدون آزمون', false, false, null);
  assert.equal(countButtons(todo), 1, 'درس بدون آزمون باید فقط یک دکمه داشته باشد');
  assert.ok(todo.includes('data-action="open-item" data-id="i-lesson-4"'));
  assert.ok(todo.includes('شروع درس'));
  assert.ok(!todo.includes('data-action="start-quiz"'), 'درس بدون آزمون نباید دکمه آزمون داشته باشد');
  assert.ok(!todo.includes('path-quiz-status'), 'درس بدون آزمون نباید وضعیت آزمون داشته باشد');

  const done = lessonActionsHtml('i-lesson-5', 'درس بدون آزمون تمام‌شده', false, true, null);
  assert.equal(countButtons(done), 1);
  assert.ok(done.includes('مرور درس'));
  assert.ok(!done.includes('شروع درس'));
  assert.ok(!done.includes('data-action="start-quiz"'));
});

test('مرحله ۱۵: مسیر یادگیری از رندر جدید استفاده می‌کند و دکمه‌ها در موبایل تمام‌عرض و زیر هم‌اند', () => {
  assert.match(app, /function lessonActionsHtml\(itemId, title, hasQuiz, done, quiz\)/);
  assert.match(app, /function pathStepHtml\(p, quiz, index\)/);
  const pathStart = app.indexOf("$('pathList').innerHTML = data.path.length");
  const pathBlock = app.slice(pathStart, pathStart + 650);
  assert.ok(pathBlock.includes('pathStepHtml(p, quiz, i)'), 'فهرست مسیر یادگیری از pathStepHtml استفاده نمی‌کند');
  assert.ok(pathBlock.includes('data.quizzes'), 'وضعیت آزمون از داده آزمون‌ها خوانده نمی‌شود');
  assert.ok(!/مشاهده ' \+ ico\('play'/.test(pathBlock), 'دکمه قدیمی «مشاهده» در مسیر مانده است');

  assert.match(styles, /\.path-step \.path-actions\{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap/);
  assert.match(styles, /@media \(max-width:560px\)\{[\s\S]*?\.path-step \.path-actions,\.learner-lesson \.path-actions\{width:100%;display:grid;grid-template-columns:1fr;gap:8px\}/);
  assert.match(styles, /\.path-step \.path-actions \.btn,\.learner-lesson \.path-actions \.btn\{width:100%;justify-content:center;white-space:normal\}/);
  assert.match(index, /id="pathList"/);
  assert.match(index, /<h3>مسیر یادگیری<\/h3>/);
});

test('مرحله ۱۵: README، مستندات و پیش‌نمایش به‌روزند و دکمه‌های جدید را دارند', () => {
  assert.ok(readme.includes('مرحله ۱۵'), 'بخش مرحله ۱۵ در README نیست');
  assert.ok(readme.includes('شروع درس') && readme.includes('مرور درس') && readme.includes('آزمون دوباره'), 'برچسب‌های جدید در README نیست');
  assert.ok(requirements.includes('مرحله ۱۵'), 'بخش مرحله ۱۵ در سند نیازمندی‌ها نیست');
  assert.ok(requirements.includes('شروع درس') && requirements.includes('آزمون'), 'توضیح دکمه‌های جدید در سند نیازمندی‌ها نیست');

  const b64Block = /var b64 = ([\s\S]*?);\s*function fail/.exec(preview);
  assert.ok(b64Block, 'داده فشرده پیش‌نمایش پیدا نشد');
  const b64 = Array.from(b64Block[1].matchAll(/"([^"]+)"/g)).map((m) => m[1]).join('');
  const embedded = gunzipSync(Buffer.from(b64, 'base64')).toString('utf8');
  assert.ok(embedded.includes('function lessonActionsHtml('), 'پیش‌نمایش تابع دکمه‌های جدید را ندارد؛ build-preview را اجرا کنید');
  assert.ok(embedded.includes('function pathStepHtml('), 'پیش‌نمایش رندر جدید مسیر یادگیری را ندارد');
  assert.ok(embedded.includes('شروع درس') && embedded.includes('مرور درس') && embedded.includes('آزمون دوباره'), 'برچسب‌های جدید در پیش‌نمایش نیست');
  assert.ok(embedded.includes('.path-step .path-actions{display:flex'), 'CSS جدید دکمه‌ها در پیش‌نمایش نیست');
  assert.ok(embedded.includes('تلاش‌های باقی‌مانده:'), 'وضعیت تلاش باقی‌مانده در پیش‌نمایش نیست');
});
