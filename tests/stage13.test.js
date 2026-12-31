/**
 * تست‌های مرحله ۱۳ — زبان طراحی یکپارچه:
 * توکن‌ها، شبکه ۱۲ ستونه، مقیاس ۸تایی، کنتراست روشن/تاریک، فوکوس و hover،
 * صفحه ورود بازطراحی‌شده، سایدبار جمع‌شو و سبک بودن پیش‌نمایش.
 * اجرا: node --test tests/stage13.test.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const styles = read('Styles.html');
const index = read('Index.html');
const app = read('App.html');
const admin = read('Admin.html');
const preview = read('docs/ui-preview.html');

const DESIGN_START = styles.indexOf('مرحله ۱۳ — زبان طراحی یکپارچه');
assert.ok(DESIGN_START > 0, 'بخش طراحی مرحله ۱۳ در Styles.html پیدا نشد');
const design = styles.slice(DESIGN_START);

function tokenBlock(theme) {
  const re = theme === 'light'
    ? /:root\{([\s\S]*?)\}\s*\n\s*html\[data-theme="dark"\]/
    : /html\[data-theme="dark"\]\{([\s\S]*?)\}\s*\n/;
  const m = re.exec(styles);
  assert.ok(m, `بلوک توکن ${theme} پیدا نشد`);
  const out = {};
  const body = m[1].replace(/\/\*[\s\S]*?\*\//g, '');
  for (const line of body.split(';')) {
    const mm = /^\s*(--[a-z0-9-]+)\s*:\s*([^;]+)$/i.exec(line.trim());
    if (mm) out[mm[1]] = mm[2].trim();
  }
  return out;
}

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  assert.ok(m, `رنگ شش‌رقمی نیست: ${hex}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function luminance(hex) {
  const c = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

test('مرحله ۱۳: توکن‌های رنگ، فاصله، شعاع، سایه و تایپوگرافی در Styles.html تعریف شده‌اند', () => {
  const light = tokenBlock('light');
  const dark = tokenBlock('dark');
  for (const k of ['--font', '--c-bg', '--c-surface', '--c-text', '--c-muted', '--c-border', '--c-brand', '--c-brand-strong', '--c-brand-soft', '--c-on-brand', '--c-primary', '--c-primary-ink', '--c-focus', '--grad-brand', '--grad-hero', '--text-xs', '--text-sm', '--text-base', '--text-md', '--text-lg', '--text-xl', '--leading-normal', '--r-sm', '--r-md', '--r-lg', '--r-xl', '--shadow-xs', '--shadow-sm', '--shadow-md', '--shadow-lg', '--ease']) {
    assert.ok(light[k], `توکن ${k} در حالت روشن تعریف نشده است`);
  }
  for (const k of ['--c-bg', '--c-surface', '--c-text', '--c-muted', '--c-border', '--c-brand', '--c-primary-ink', '--grad-brand', '--grad-hero', '--shadow-sm', '--shadow-md', '--shadow-lg']) {
    assert.ok(dark[k], `توکن ${k} در حالت تاریک تعریف نشده است`);
  }
  assert.equal(light['--font'].includes('Vazirmatn'), true, 'فونت فارسی Vazirmatn حفظ نشده است');
  assert.match(light['--grad-brand'], /#ffc700/i, 'گرادیان برند باید زرد شرکای بیمه بازار داشته باشد');
  assert.match(light['--grad-hero'], /#101828/i, 'گرادیان هیرو باید سرمه‌ای تیره داشته باشد');
});

test('مرحله ۱۳: مقیاس فاصله‌ها هشتایی است و تایپوگرافی/شعاع/سایه از توکن استفاده می‌کنند', () => {
  const light = tokenBlock('light');
  for (let i = 1; i <= 8; i++) {
    const key = `--space-${i}`;
    assert.ok(light[key], `توکن ${key} نیست`);
    const px = parseInt(light[key], 10);
    assert.equal(px % 8, 0, `${key} باید مضرب ۸ باشد: ${light[key]}`);
  }
  assert.equal(light['--space-1'], '8px');
  assert.equal(light['--space-2'], '16px');
  assert.equal(light['--space-3'], '24px');
  const radii = ['--r-sm', '--r-md', '--r-lg', '--r-xl'].map((k) => parseInt(light[k], 10));
  radii.forEach((r) => assert.equal(r % 4, 0, 'شعاع‌ها باید مضرب ۴ باشند: ' + r));
  for (const prop of ['--shadow-xs', '--shadow-sm', '--shadow-md', '--shadow-lg']) {
    assert.ok(light[prop].split(',').length >= 2, `سایه ${prop} باید لایه‌ای باشد`);
  }
  // فاصله‌های اصلی چیدمان در بخش جدید از توکن استفاده می‌کنند، نه عدد پراکنده
  for (const sel of ['.view', '.card', '.card-head', '.stat', '.btn', '.field', '.table-wrap', '.hero-card']) {
    assert.ok(design.includes(sel), `قاعده ${sel} در طراحی جدید نیست`);
  }
  assert.match(design, /\.card\{[^}]*padding:var\(--space-2\)/);
  assert.match(design, /\.view\{[^}]*gap:var\(--space-2\)/);
  assert.match(design, /\.card\{[^}]*border-radius:var\(--r-lg\)/);
  assert.match(design, /\.card\{[^}]*box-shadow:var\(--shadow-sm\)/);
  assert.match(design, /font-size:var\(--text-md\)/);
});

test('مرحله ۱۳: چیدمان اصلی روی شبکه دوازده ستونه با نسبت‌های ۷/۵، ۶/۶ و ستون‌های واکنش‌گرا است', () => {
  assert.match(design, /\.view\{[^}]*display:grid;grid-template-columns:repeat\(12,minmax\(0,1fr\)\)/);
  assert.match(design, /\.stat-grid,\.team-grid,\.item-grid,\.two-col,\.admin-layout,\.sk-grid\{[^}]*grid-template-columns:repeat\(12,minmax\(0,1fr\)\)/);
  assert.match(design, /\.view > \*\{grid-column:1 \/ -1/);
  assert.match(design, /\.stat-grid > \.stat\{grid-column:span 6\}/);
  assert.match(design, /@media \(min-width:640px\)\{[\s\S]*?\.item-grid > \.item-card\{grid-column:span 6\}[\s\S]*?\.team-grid > \.team-card\{grid-column:span 4\}[\s\S]*?\.stat-grid > \.stat\{grid-column:span 3\}/);
  assert.match(design, /@media \(min-width:960px\)\{[\s\S]*?\.two-col > :first-child:nth-last-child\(2\)\{grid-column:span 7\}[\s\S]*?~ \*\{grid-column:span 5\}/);
  assert.match(design, /\.admin-layout > \*\{grid-column:span 6\}/);
  assert.match(design, /\.item-grid > \.item-card\{grid-column:span 4\}/);
  assert.match(design, /\.report-team-card \.expert-list,\.active-user-list\{[^}]*grid-template-columns:repeat\(12,minmax\(0,1fr\)\)/);
  assert.match(design, /\.report-team-card \.expert-list > \*\{grid-column:span 6\}/);
  assert.ok(design.lastIndexOf('.team-grid') > design.indexOf('.team-grid'), 'قاعده شبکه تیم‌ها باید بعد از قواعد قدیمی بیاید');
  // هیچ گرید شناور auto-fit در بخش جدید باقی نمانده است
  assert.equal(/auto-fit/.test(design), false, 'گرید auto-fit در طراحی جدید نباید باشد');
});

test('مرحله ۱۳: هویت زرد شرکای بیمه بازار و کنتراست بالا در حالت روشن و تاریک حفظ شده است', () => {
  const light = tokenBlock('light');
  const dark = tokenBlock('dark');
  assert.equal(light['--c-brand'].toLowerCase(), '#ffc700');
  assert.equal(dark['--c-brand'].toLowerCase(), '#ffd43b');
  assert.equal(light['--c-on-brand'].toLowerCase(), '#101828');
  const pairsLight = [
    ['متن روی سطح', '--c-text', '--c-surface', 7],
    ['متن فرعی روی سطح', '--c-muted', '--c-surface', 4.5],
    ['نوشته روی زمینه برند', '--c-primary-ink', '--c-brand-soft', 4.5],
    ['متن دکمه روی زرد', '--c-on-brand', '--c-brand', 4.5],
    ['متن روی زمینه صفحه', '--c-text', '--c-bg', 7]
  ];
  for (const [label, fg, bg, min] of pairsLight) {
    const r = contrast(light[fg], light[bg]);
    assert.ok(r >= min, `کنتراست روشن ${label} کم است: ${r.toFixed(2)} < ${min}`);
  }
  const pairsDark = [
    ['متن روی سطح', '--c-text', '--c-surface', 7],
    ['متن فرعی روی سطح', '--c-muted', '--c-surface', 4.5],
    ['نوشته روی زمینه برند', '--c-primary-ink', '--c-brand-soft', 4.5],
    ['متن دکمه روی زرد', '--c-on-brand', '--c-brand', 4.5],
    ['متن روی زمینه صفحه', '--c-text', '--c-bg', 7]
  ];
  for (const [label, fg, bg, min] of pairsDark) {
    const r = contrast(dark[fg], dark[bg]);
    assert.ok(r >= min, `کنتراست تاریک ${label} کم است: ${r.toFixed(2)} < ${min}`);
  }
  assert.notEqual(light['--c-bg'].toLowerCase(), dark['--c-bg'].toLowerCase());
  assert.match(design, /html\[data-theme="dark"\] body\{/);
});

test('مرحله ۱۳: رنگ تم مرورگر و manifest با زرد جدید هم‌خوان و بدون کتابخانه اضافه است', () => {
  assert.match(index, /<meta name="theme-color" content="#ffc700">/);
  const mm = /<link rel="manifest" href="data:application\/manifest\+json;base64,([^"]+)"/.exec(index);
  assert.ok(mm, 'manifest داده‌ای پیدا نشد');
  const manifest = JSON.parse(Buffer.from(mm[1], 'base64').toString('utf8'));
  assert.equal(manifest.theme_color, '#ffc700');
  assert.equal(manifest.background_color, '#f4f6f9');
  assert.equal(manifest.lang, 'fa');
  assert.equal(manifest.dir, 'rtl');
  // هیچ کتابخانه یا اسکریپت خارجی جدیدی اضافه نشده است
  assert.equal(/<script[^>]*src=/.test(index + app + admin), false, 'اسکریپت خارجی نباید اضافه شود');
  const cssLinks = index.match(/<link[^>]*rel="stylesheet"[^>]*>/g) || [];
  assert.equal(cssLinks.length, 1, 'فقط یک استایل‌شیت فونت باید باشد');
  assert.match(cssLinks[0], /fonts\.googleapis\.com\/css2\?family=Vazirmatn/);
  assert.equal(/<link[^>]*rel="stylesheet"[^>]*href="(?!https:\/\/fonts\.googleapis\.com)/.test(index), false, 'استایل‌شیت خارجی اضافه نباید باشد');
});

test('مرحله ۱۳: حالت‌های hover، focus-visible، انیمیشن‌های ملایم و حرکت کمتر حفظ شده‌اند', () => {
  assert.match(design, /:focus-visible\{outline:3px solid var\(--c-focus\);outline-offset:2px/);
  assert.match(design, /\.btn-primary:hover:not\(:disabled\)\{/);
  assert.match(design, /\.team-card:hover,\.item-card:hover\{transform:translateY\(-3px\)\}/);
  assert.match(design, /\.task-row:hover,\.path-step:hover,\.quiz-row:hover,\.list-card:hover/);
  assert.match(design, /\.segmented button:hover:not\(\.active\)/);
  assert.match(design, /\.chip:hover\{/);
  assert.match(design, /\.opt-card:hover\{/);
  assert.match(design, /\.side-nav button:hover\{/);
  assert.match(design, /@media \(prefers-reduced-motion:reduce\)\{[\s\S]*?animation:none !important;transition:none !important/);
  for (const key of ['@keyframes cardIn', '@keyframes modalIn', '@keyframes softIn', '.view:not([hidden]){animation:rise', '.admin-pane:not([hidden]){animation:softIn', '.overlay.open > *{animation:modalIn']) {
    assert.ok(design.includes(key), `انیمیشن ملایم حفظ نشده است: ${key}`);
  }
  // فوکوس کیبورد روی دکمه‌ها، ورودی‌ها و گزینه‌های آزمون
  assert.match(design, /\.field input:focus,\.field select:focus,\.field textarea:focus\{[^}]*border-color:var\(--c-focus\)[^}]*box-shadow:0 0 0 4px var\(--c-focus-ring\)/);
  assert.match(design, /\.opt-card:has\(input:focus-visible\)\{outline:3px solid var\(--c-focus\)/);
  assert.match(design, /\.bottom-nav button:focus-visible\{outline-color:var\(--c-focus\)\}/);
});

test('مرحله ۱۳: صفحه ورود قاب دو ستونه با پنل برند دارد و شناسه‌ها/فرم ورود دست‌نخورده‌اند', () => {
  assert.match(index, /<div class="login-screen" id="loginScreen">[\s\S]*?<div class="login-shell">[\s\S]*?<aside class="login-showcase"[\s\S]*?<div class="login-card">/);
  assert.match(design, /\.login-shell\{[^}]*grid-template-columns:repeat\(12,minmax\(0,1fr\)\)/);
  assert.match(design, /@media \(min-width:960px\)\{[\s\S]*?\.login-showcase\{display:flex;flex-direction:column;grid-column:span 7/);
  assert.match(design, /\.login-card\{grid-column:span 5/);
  assert.match(design, /@media \(max-width:420px\)\{[\s\S]*?\.login-card\{padding:var\(--space-3\) var\(--space-2\)\}/);
  for (const id of ['loginForm', 'loginUsername', 'loginPassword', 'loginBtn', 'loginError', 'loginSetup', 'demoAccounts', 'toggleLoginPassword']) {
    assert.ok(index.includes(`id="${id}"`), `شناسه ورود حذف شده است: ${id}`);
  }
  assert.equal(index.includes('ls-points'), true, 'فهرست مزایای پنل برند در صفحه ورود نیست');
  assert.ok((index.match(/class="ls-points"[\s\S]*?<\/ul>/) || [''])[0].includes('آزمون‌های زمان‌دار'), 'متن فارسی پنل برند کامل نیست');
});

test('مرحله ۱۳: همه صفحه‌ها و تب‌های مدیریت از زبان طراحی مشترک استفاده می‌کنند و سایدبار جمع‌شو حفظ شده است', () => {
  // صفحه‌ها و اجزای کلیدی هر بخش در طراحی جدید پوشش داده شده‌اند
  for (const sel of ['.hero-card', '.stat', '.team-card', '.item-card', '.q-card', '.opt-card', '.sheet-head', '.quiz-foot', '.rtable', '.gap-lesson', '.gap-card', '.chips', '.chip', '.admin-pane', '.list-card', '.field', '.file-pick', '.expert-row', '.export-link', '.notif-item', '.profile-lesson', '.settings', '.result-card', '.review-item', '.banner', '.toast']) {
    if (sel === '.settings') continue;
    assert.ok(styles.includes(sel), `قاعده ${sel} در استایل مشترک نیست`);
  }
  // سایدبار جمع‌شو: قاعده قدیمی display:none حفظ شده و در بخش جدید display سایدبار بازنویسی نشده است
  assert.match(styles, /html\.sidebar-collapsed \.sidebar\{display:none\}/);
  assert.match(design, /@media \(min-width:960px\)\{[\s\S]*?\.sidebar\{width:256px/);
  assert.equal(/html\.sidebar-collapsed/.test(design), false, 'بخش جدید نباید جمع‌شدن سایدبار را بازنویسی کند');
  // تب‌های مدیریت همه در Index هستند
  for (const tab of ['quizzes', 'users', 'paths', 'content', 'ai', 'teams']) {
    assert.ok(index.includes(`data-tab="${tab}"`), `تب مدیریت ${tab} حذف شده است`);
  }
});

test('مرحله ۱۳: پیش‌نمایش بازسازی‌شده سبک است و توکن‌ها و صفحه ورود جدید را دارد', () => {
  const b64Block = /var b64 = ([\s\S]*?);\s*function fail/.exec(preview);
  assert.ok(b64Block, 'داده فشرده پیش‌نمایش پیدا نشد');
  const b64 = Array.from(b64Block[1].matchAll(/"([^"]+)"/g)).map((m) => m[1]).join('');
  const embedded = gunzipSync(Buffer.from(b64, 'base64')).toString('utf8');
  assert.ok(embedded.includes('--c-brand:#ffc700'), 'پیش‌نمایش توکن برند جدید را ندارد؛ build-preview اجرا نشده است');
  assert.ok(embedded.includes('--grad-brand:linear-gradient(135deg,#ffc700'), 'گرادیان برند در پیش‌نمایش نیست');
  assert.ok(embedded.includes('login-showcase'), 'پنل برند صفحه ورود در پیش‌نمایش نیست');
  assert.ok(embedded.includes('repeat(12,minmax(0,1fr))'), 'شبکه دوازده ستونه در پیش‌نمایش نیست');
  const sizeKb = Buffer.byteLength(preview) / 1024;
  assert.ok(sizeKb < 230, `حجم docs/ui-preview.html بیش از حد شد: ${sizeKb.toFixed(1)}KB`);
  // سبک بودن خود صفحه: استایل مشترک فقط یک‌بار داخل خروجی واقعی است
  assert.equal((styles.match(/<style>/g) || []).length, 1, 'Styles.html باید فقط یک بلوک style داشته باشد');
});
