/**
 * تست‌های مرحله ۱۴ — پشتیبانی Word (docx) و تغییر نام‌های نمایشی:
 * نام جدید «آکادمی یادگیری شرکا» و «شرکای بیمه بازار» در رابط، متا، manifest،
 * متن‌های سرور، داده نمونه، README، مستندات و پیش‌نمایش؛ حفظ نام‌های داخلی
 * پوشه/شیت/گزارش برای سازگاری با داده‌های فعلی.
 * تست‌های رفتار خواندن docx واقعی در tests/ai.test.js هستند.
 * اجرا: node --test tests/stage14.test.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');
const { createEnv } = require('./apps-script-mock');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const index = read('Index.html');
const code = read('Code.gs');
const adminServer = read('AdminServer.gs');
const learning = read('Learning.gs');
const mockServer = read('tools/mock-server.js');
const deploy = read('tools/deploy.mjs');
const preview = read('docs/ui-preview.html');

const NEW_ACADEMY = 'آکادمی یادگیری شرکا';
const NEW_ORG = 'شرکای بیمه بازار';
const OLD_ACADEMY = 'آکادمی شوراکا';
const OLD_SHEET = 'داده‌های آکادمی شوراکا';

/* نام‌های جدید «شرکای بیمه بازار» را برمی‌دارد تا وجود «بیمه بازار» قدیمی جدا بررسی شود. */
function withoutNewBrand(text) {
  return String(text || '').split(NEW_ORG).join('');
}
function hasOldOrg(text) {
  const s = withoutNewBrand(text);
  return /بیمه‌بازار/.test(s) || /بیمه بازار/.test(s);
}

test('مرحله ۱۴: نام‌های جدید در عنوان، متا، manifest، صفحه ورود، فوتر و سایدبار Index آمده‌اند', () => {
  const meta = (name) => {
    const m = new RegExp(`<meta name="${name}" content="([^"]*)"`).exec(index);
    return m ? m[1] : null;
  };
  assert.equal(meta('apple-mobile-web-app-title'), NEW_ACADEMY);
  assert.equal(meta('application-name'), NEW_ACADEMY);
  assert.equal(meta('theme-color'), '#ffc700');
  assert.equal(/<title>([^<]*)<\/title>/.exec(index)[1], `${NEW_ACADEMY} | ${NEW_ORG}`);

  // صفحه ورود: پنل برند، فوتر، کارت ورود، سایدبار و زیرعنوان خانه
  assert.match(index, new RegExp(`<p class="ls-foot">${NEW_ACADEMY} · ${NEW_ORG}</p>`));
  assert.ok(index.includes(`<div><strong>${NEW_ACADEMY}</strong><small>${NEW_ORG}</small></div>`), 'برند کارت ورود/پنل صفحه ورود جدید نیست');
  assert.ok(index.includes(`<span><strong>${NEW_ACADEMY}</strong><small>${NEW_ORG}</small></span>`), 'برند سایدبار جدید نیست');
  assert.ok(index.includes(`<p id="pageSub">به ${NEW_ACADEMY} خوش آمدید</p>`), 'زیرعنوان خانه جدید نیست');
  assert.ok(index.includes('accept=".pdf,.ppt,.pptx,.doc,.docx,.xls,.xlsx'), 'پسوند docx از انتخاب فایل حذف شده است');

  // manifest داده‌ای
  const mm = /<link rel="manifest" href="data:application\/manifest\+json;base64,([^"]+)"/.exec(index);
  assert.ok(mm, 'لینک manifest داده‌ای پیدا نشد');
  const manifest = JSON.parse(Buffer.from(mm[1], 'base64').toString('utf8'));
  assert.equal(manifest.name, NEW_ACADEMY);
  assert.equal(manifest.short_name, NEW_ACADEMY);
  assert.match(manifest.description, new RegExp(`${NEW_ACADEMY}.*${NEW_ORG}`));
  assert.equal(manifest.theme_color, '#ffc700');
  assert.equal(manifest.background_color, '#f4f6f9');

  // هیچ نام قدیمی نمایشی در Index نمانده است
  assert.equal(hasOldOrg(index), false, 'نام قدیمی بیمه‌بازار در Index مانده است');
  assert.equal(index.includes(OLD_ACADEMY), false, 'نام قدیمی آکادمی شوراکا در Index مانده است');
  // ایمیل/دامنه نمونه دست‌نخورده است
  assert.ok(index.includes('sara@bimebazar.com'), 'ایمیل/دامنه نمونه نباید عوض شود');
});

test('مرحله ۱۴: متن‌های سرور، صفحه راه‌اندازی/خطا، گزارش‌ها و داده نمونه نام جدید دارند', () => {
  assert.ok(code.includes(`const title = '${NEW_ACADEMY} | ${NEW_ORG}';`), 'عنوان doGet به‌روز نشده است');
  assert.ok(code.includes(`<strong>${NEW_ACADEMY}</strong><small>${NEW_ORG}</small>`), 'برند صفحه راه‌اندازی/خطا به‌روز نشده است');
  assert.ok(code.includes(`'راه‌اندازی ${NEW_ACADEMY}'`), 'عنوان صفحه راه‌اندازی به‌روز نشده است');
  assert.ok(code.includes(`'خطا در باز کردن ${NEW_ACADEMY}'`), 'عنوان صفحه خطا به‌روز نشده است');
  assert.equal(hasOldOrg(code), false, 'نام قدیمی بیمه‌بازار در Code.gs مانده است');
  assert.equal(code.includes(`'${OLD_ACADEMY}'`) && code.split(`'${OLD_ACADEMY}'`).length > 2, false, 'نام قدیمی آکادمی نباید جز ثابت داخلی در Code.gs بماند');

  // عنوان برگ‌های گزارش و تاریخچه (متن دیده‌شده) اما نام فایل ثابت گزارش حفظ شده است
  assert.ok(adminServer.includes(`['گزارش ${NEW_ACADEMY}']`), 'عنوان گزارش سیستمی جدید نیست');
  assert.ok(adminServer.includes(`['گزارش کارشناس ${NEW_ACADEMY}']`), 'عنوان گزارش کارشناس جدید نیست');
  assert.ok(adminServer.includes("const fileName = 'گزارش آکادمی';"), 'نام ثابت فایل گزارش نباید عوض شود');
  assert.equal(hasOldOrg(adminServer), false);
  assert.equal(adminServer.includes(`'${OLD_ACADEMY}'`), false);
  assert.ok(learning.includes(`['تاریخچه آزمون‌های ${NEW_ACADEMY}']`), 'عنوان تاریخچه آزمون‌ها جدید نیست');
  assert.equal(hasOldOrg(learning), false);

  // داده نمونه پیش‌نمایش/دمو
  for (const raw of [mockServer, read('tools/dev-server.js')]) {
    // نام واقعی شیت داخلی در mockSheetInfo مجاز است
    const s = raw.split(`name: '${OLD_SHEET}'`).join('');
    assert.equal(hasOldOrg(s), false, 'نام قدیمی بیمه‌بازار در داده نمونه مانده است');
    assert.equal(s.includes(OLD_ACADEMY), false, 'نام قدیمی آکادمی در داده نمونه مانده است');
  }
  assert.ok(mockServer.includes(`rootName: '${NEW_ACADEMY}'`), 'rootName نمونه جدید نیست');
  assert.ok(mockServer.includes(`خوش‌آمدگویی و آشنایی با ${NEW_ORG}.pdf`));
  assert.ok(mockServer.includes(`معرفی محصولات ${NEW_ORG}.pdf`));
  assert.ok(mockServer.includes(`آزمون آشنایی با ${NEW_ORG}`));
  assert.ok(mockServer.includes(`به ${NEW_ACADEMY} خوش آمدید`), 'پیام خوش‌آمد نمونه جدید نیست');
  assert.ok(mockServer.includes(`گزارش کارشناس ${NEW_ACADEMY}`));
  assert.ok(mockServer.includes(`گزارش ${NEW_ACADEMY}`));
  assert.ok(mockServer.includes(`تاریخچه آزمون‌های ${NEW_ACADEMY}`));
  assert.ok(deploy.includes(`به‌روزرسانی ${NEW_ACADEMY}`), 'توضیح استقرار جدید نیست');
  assert.ok(read('package.json').includes(NEW_ACADEMY), 'توضیح package.json جدید نیست');

  // خروجی واقعی سرور: عنوان صفحه و قالب صفحه راهنما
  const env = createEnv();
  env.setup();
  const out = env.ctx.doGet();
  assert.equal(out.title, `${NEW_ACADEMY} | ${NEW_ORG}`);
  const shell = env.ctx.academyPageShell_('تست', '');
  assert.ok(shell.includes(`<title>تست</title>`));
  assert.ok(shell.includes(`<strong>${NEW_ACADEMY}</strong><small>${NEW_ORG}</small>`));
});

test('مرحله ۱۴: نام‌های داخلی پوشه، شیت و گزارش حفظ شده‌اند تا اتصال به داده فعلی نشکند', () => {
  // ثابت‌های داخلی Code.gs
  assert.ok(code.includes(`const ACADEMY_ROOT_NAME = '${OLD_ACADEMY}';`), 'نام پوشه داخلی نباید عوض شود');
  assert.ok(code.includes(`const ACADEMY_SPREADSHEET_NAME = '${OLD_SHEET}';`), 'نام اسپردشیت داخلی نباید عوض شود');
  assert.ok(code.includes('findFolderByName_(ACADEMY_ROOT_NAME)'));
  assert.ok(code.includes('findSpreadsheetByName_(ACADEMY_SPREADSHEET_NAME, root)'));

  // ابزار نصب: جست‌وجو/ساخت همان نام‌های قدیمی داخلی
  const install = read('tools/install.gs');
  assert.ok(install.includes(`DriveApp.getFoldersByName('${OLD_ACADEMY}')`));
  assert.ok(install.includes(`DriveApp.createFolder('${OLD_ACADEMY}')`));
  assert.ok(install.includes(`DriveApp.getFilesByName('${OLD_SHEET}')`));
  assert.ok(install.includes(`SpreadsheetApp.create('${OLD_SHEET}')`));
  assert.equal(hasOldOrg(install), false, 'توضیحات install.gs باید نام جدید داشته باشد');
  assert.equal(install.includes(`'${OLD_ACADEMY}'`) && install.split(`'${OLD_ACADEMY}'`).length > 3, false, 'آکادمی شوراکا فقط باید در جست‌وجو/ساخت پوشه داخلی بماند');

  // نام نمایشی شیت در داده نمونه همان نام واقعی شیت می‌ماند
  assert.ok(mockServer.includes(`name: '${OLD_SHEET}'`), 'نام واقعی شیت در mockSheetInfo باید حفظ شود');
  assert.ok(adminServer.includes("const fileName = 'گزارش آکادمی';"), 'نام ثابت گزارش باید حفظ شود');

  // پوشش کامل فایل‌های اجرایی/رابط: نام قدیمی نمایشی نمانده است
  const files = ['Index.html', 'App.html', 'Admin.html', 'Styles.html', 'Code.gs', 'Auth.gs', 'Learning.gs', 'AdminServer.gs', 'Users.gs', 'Ai.gs', 'Questions.gs', 'Gaps.gs', 'tools/mock-server.js', 'tools/dev-server.js', 'tools/build-preview.mjs', 'tools/deploy.mjs', 'package.json'];
  for (const f of files) {
    let s = read(f);
    // حذف فقط نام‌های داخلی مجاز
    s = s.split(`const ACADEMY_ROOT_NAME = '${OLD_ACADEMY}';`).join('');
    s = s.split(`const ACADEMY_SPREADSHEET_NAME = '${OLD_SHEET}';`).join('');
    s = s.split(`name: '${OLD_SHEET}'`).join('');
    assert.equal(hasOldOrg(s), false, `نام قدیمی بیمه‌بازار در ${f} مانده است`);
    assert.equal(s.includes(OLD_ACADEMY), false, `نام قدیمی آکادمی در ${f} مانده است`);
    assert.equal(s.includes(OLD_SHEET), false, `نام داخلی شیت خارج از جای مجاز در ${f} آمده است`);
  }
});

test('مرحله ۱۴: README و مستندات نام جدید و انواع فایل پشتیبانی‌شده (از جمله docx) را روشن گفته‌اند', () => {
  const readme = read('README.md');
  assert.ok(readme.startsWith(`# ${NEW_ACADEMY}`), 'عنوان README جدید نیست');
  assert.ok(readme.includes('Word (`.docx`)'), 'README باید docx را در انواع پشتیبانی‌شده نام ببرد');
  assert.ok(readme.includes('انواع فایل پشتیبانی‌شده'), 'بخش انواع فایل پشتیبانی‌شده در README نیست');
  assert.ok(readme.includes('Google Doc') && readme.includes('PDF') && readme.includes('`.txt`/`.md`') && readme.includes('`.vtt`/`.srt`') && readme.includes('ویدیو با زیرنویس'), 'فهرست انواع فایل در README کامل نیست');
  assert.ok(readme.includes('نام‌های داخلی') || readme.includes('نام‌های داخلی قدیمی'), 'توضیح سازگاری نام‌های داخلی در README نیست');
  assert.equal(hasOldOrg(readme), false, 'نام قدیمی بیمه‌بازار در README مانده است');
  assert.equal(readme.includes('آکادمی یادگیری شوراکا'), false);
  // نام پوشه/شیت قدیمی فقط در متن توضیح سازگاری داده‌ها می‌آید
  const legacyLines = readme.split('\n').filter((l) => l.includes(OLD_ACADEMY) || l.includes(OLD_SHEET));
  assert.ok(legacyLines.length > 0, 'README باید نام داخلی پوشه/شیت را برای سازگاری مستند کند');
  assert.ok(legacyLines.every((l) => /داخلی|پوشه|شیت|سازگاری|CO\.gs|install\.gs/.test(l)), 'نام قدیمی در README خارج از توضیح نام‌های داخلی آمده است');

  for (const f of ['docs/requirements.md', 'docs/review.md']) {
    const doc = read(f);
    assert.ok(doc.includes(NEW_ACADEMY), `${f} نام جدید آکادمی را ندارد`);
    assert.ok(doc.includes(NEW_ORG), `${f} نام جدید سازمان را ندارد`);
    assert.equal(hasOldOrg(doc), false, `${f}: نام قدیمی بیمه‌بازار مانده است`);
    const legacy = doc.split('\n').filter((l) => l.includes(OLD_ACADEMY) || l.includes(OLD_SHEET));
    assert.ok(legacy.every((l) => /داخلی|پوشه|شیت|سازگاری|ثابت‌های|install\.gs|ACADEMY_/.test(l)), `${f}: نام قدیمی خارج از توضیح نام داخلی آمده است`);
  }
  const req = read('docs/requirements.md');
  assert.ok(req.includes('مرحله ۱۴'), 'بخش مرحله ۱۴ در سند نیازمندی‌ها نیست');
  assert.ok(req.includes('docx') && req.includes('Utilities.unzip') && req.includes('Drive.Files.copy'), 'جزئیات خواندن docx در سند نیازمندی‌ها نیست');
});

test('مرحله ۱۴: پیش‌نمایش بازسازی‌شده عنوان/برند جدید و docx دارد و سبک مانده است', () => {
  assert.ok(preview.includes(`<title>پیش‌نمایش ${NEW_ACADEMY}</title>`), 'عنوان پیش‌نمایش جدید نیست');
  const b64Block = /var b64 = ([\s\S]*?);\s*function fail/.exec(preview);
  assert.ok(b64Block, 'داده فشرده پیش‌نمایش پیدا نشد');
  const b64 = Array.from(b64Block[1].matchAll(/"([^"]+)"/g)).map((m) => m[1]).join('');
  const embedded = gunzipSync(Buffer.from(b64, 'base64')).toString('utf8');
  assert.ok(embedded.includes(NEW_ACADEMY), 'پیش‌نمایش نام جدید آکادمی را ندارد؛ build-preview را اجرا کنید');
  assert.ok(embedded.includes(NEW_ORG), 'پیش‌نمایش نام جدید سازمان را ندارد');
  assert.ok(embedded.includes(`<p class="ls-foot">${NEW_ACADEMY} · ${NEW_ORG}</p>`), 'فوتر صفحه ورود پیش‌نمایش جدید نیست');
  assert.ok(embedded.includes('Word (docx)'), 'پیام انواع فایل پیش‌نمایش docx را نام نمی‌برد');
  assert.ok(embedded.includes(`name: '${OLD_SHEET}'`), 'نام واقعی شیت داخلی باید در داده نمونه بماند');
  // نام قدیمی نمایشی در پیش‌نمایش نمانده است (نام داخلی شیت و ایمیل‌ها مجازند)
  let cleaned = embedded.split(NEW_ORG).join('');
  cleaned = cleaned.split(`name: '${OLD_SHEET}'`).join('');
  assert.equal(/بیمه‌بازار/.test(cleaned) || /بیمه بازار/.test(cleaned), false, 'نام قدیمی بیمه‌بازار در پیش‌نمایش مانده است');
  assert.equal(cleaned.includes(OLD_ACADEMY), false, 'نام قدیمی آکادمی در پیش‌نمایش مانده است');
  const sizeKb = Buffer.byteLength(preview) / 1024;
  assert.ok(sizeKb < 235, `حجم docs/ui-preview.html بیش از حد شد: ${sizeKb.toFixed(1)}KB`);
});
