/**
 * ساخت docs/ui-preview.html از فایل‌های واقعی رابط (Index + Styles + App + Admin) و شبیه‌ساز سرور.
 * اجرا: node tools/build-preview.mjs
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

/* حذف کامنت‌های بلوکی و خطوط کامنت کامل (بدون دست زدن به رشته‌ها و regex) */
function stripJsComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('//'))
    .join('\n');
}
function minCss(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.trim()).filter(Boolean).join('\n').replace(/\s*([{}:;,>])\s*/g, '$1').replace(/;}/g, '}');
}
function minHtml(html) {
  return html
    .replace(/<style([^>]*)>([\s\S]*?)<\/style>/gi, (_, a, c) => `<style${a}>${minCss(c)}</style>`)
    .replace(/<script([^>]*)>([\s\S]*?)<\/script>/gi, (_, a, c) => `<script${a}>${stripJsComments(c)}</script>`)
    .replace(/\n\s*\n/g, '\n');
}

let index = read('Index.html');
const app = read('App.html');
const admin = read('Admin.html');
const styles = read('Styles.html');
const mock = 'window.__ACADEMY_ADMIN_B64__ = ' + JSON.stringify(Buffer.from(admin, 'utf8').toString('base64')) + ';\n' + read('tools/mock-server.js');

const favLinks = (index.match(/<link rel="icon"[^>]*>/g) || []).join('\n  ');
index = index.replace(/<base[^>]*>\s*/i, '');
// include مثل Apps Script: فقط متن فایل جای scriptlet را می‌گیرد؛ تگ <script> خود App و Admin می‌ماند.
const SCRIPTLET = /<\?!?=\s*include\(['"]([A-Za-z0-9_]+)['"]\);?\s*\?>/g;
const includeFiles = { App: app, Styles: styles.trim() };
index = index.replace(SCRIPTLET, (_, name) => {
  if (!(name in includeFiles)) throw new Error('include ناشناخته در Index: ' + name);
  return includeFiles[name];
});

if (index.includes('<?') || index.includes("include('")) throw new Error('scriptlet include باقی مانده است');
if (/<script\b[^>]*>\s*<script\b/i.test(index)) throw new Error('تگ script تودرتو در خروجی Index ساخته شد');

const pvCss = `
    <style>
      .pv-dock{position:fixed;z-index:90;left:10px;bottom:calc(var(--nav-h) + 10px + env(safe-area-inset-bottom));display:flex;flex-direction:column;align-items:flex-start;gap:6px;max-width:calc(100vw - 20px);font-family:inherit}
      .pv-toggle{min-height:44px;padding:0 14px;border-radius:14px;border:1px solid var(--c-border-strong);background:var(--c-surface);color:var(--c-text);font-family:inherit;font-weight:700;font-size:12px;box-shadow:var(--sh-2);cursor:pointer}
      .pv-panel{display:flex;align-items:center;gap:6px;flex-wrap:wrap;max-width:100%;padding:8px 10px;border-radius:14px;background:var(--c-surface);border:1px solid var(--c-border-strong);box-shadow:var(--sh-3);font-size:11px;color:var(--c-text-2)}
      .pv-panel[hidden]{display:none}
      .pv-panel b{font-size:11px;color:var(--c-text);font-weight:700}
      .pv-panel button{font-family:inherit;font-size:11px;font-weight:600;border:1px solid var(--c-border);background:var(--c-surface-2);color:var(--c-text-2);border-radius:9px;min-height:36px;padding:0 10px;cursor:pointer}
      .pv-panel button.on{background:var(--c-primary);border-color:var(--c-primary-ink);color:var(--c-on-brand,#101828)}
      .pv-note{display:none;font-size:11px;color:var(--c-warn)}
      .pv-note.show{display:inline}
      @media (max-width:959px){main{padding-bottom:calc(var(--nav-h) + 84px + env(safe-area-inset-bottom))}}
      @media (min-width:960px){.pv-dock{bottom:16px;left:16px}main{padding-bottom:96px}}
    </style>`;

const pvBar = `
  <div class="pv-dock" id="pvDock">
    <div class="pv-panel" id="pvPanel" role="group" aria-label="نقش پیش‌نمایش" hidden>
      <b>نقش پیش‌نمایش:</b>
      <button type="button" data-pv-role="learner">کارشناس</button>
      <button type="button" data-pv-role="team_manager">مدیر تیم</button>
      <button type="button" data-pv-role="admin">مدیر سامانه</button>
      <span class="pv-note" id="pvNote"></span>
    </div>
    <button type="button" class="pv-toggle" id="pvToggle" aria-expanded="false" aria-controls="pvPanel">نقش پیش‌نمایش</button>
  </div>
  <script>
  (function () {
    var cur = 'admin';
    try { cur = localStorage.getItem('preview-role') || 'admin'; } catch (e) {}
    var panel = document.getElementById('pvPanel');
    var toggle = document.getElementById('pvToggle');
    if (panel && toggle) {
      toggle.addEventListener('click', function () {
        var open = panel.hidden;
        panel.hidden = !open;
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    }
    var btns = document.querySelectorAll('[data-pv-role]');
    for (var i = 0; i < btns.length; i++) {
      (function (b) {
        b.classList.toggle('on', b.dataset.pvRole === cur);
        b.addEventListener('click', function () {
          try { localStorage.setItem('preview-role', b.dataset.pvRole); } catch (e) {}
          location.reload();
        });
      })(btns[i]);
    }
  })();
  </script>`;

// پیش‌نمایش دیگر نقش را از بیرون عوض نمی‌کند؛ ورود با یوزر و پسورد نمونه انجام می‌شود.
index = index.replace('<body>', () => `<body>\n  <script>\n${mock}\n  </script>`);

if (!index.includes('AcademyMock')) throw new Error('شبیه‌ساز اضافه نشد');
if (index.includes('<?!=')) throw new Error('scriptlet ناشناخته در Index');

const gz = gzipSync(Buffer.from(minHtml(index), 'utf8'), { level: 9 });
const b64 = gz.toString('base64');
const back = gunzipSync(Buffer.from(b64, 'base64')).toString('utf8');
if (!back.includes('AcademyMock') || !back.includes('id="quizOverlay"')) throw new Error('round-trip gzip ناموفق');

const b64Chunks = b64.match(/[A-Za-z0-9+/=]{1,700}/g) || [];
if (b64Chunks.join('') !== b64) throw new Error('chunk base64 ناموفق');
const b64Expr = b64Chunks.map((c) => JSON.stringify(c)).join(' +\n      ');

const loader = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="color-scheme" content="light dark">
  <title>پیش‌نمایش آکادمی یادگیری بیمه‌بازار</title>
  ${favLinks}
  <style>
    html,body{margin:0;min-height:100%;font-family:Vazirmatn,Tahoma,"Segoe UI",sans-serif;background:#f4f6f9;color:#101828}
    @media (prefers-color-scheme:dark){html,body{background:#080d17;color:#f5f7fc}}
    .pv-load{display:grid;place-items:center;min-height:100vh;gap:10px;text-align:center;font-size:14px;padding:24px}
    .pv-load span{font-size:12px;opacity:.7}
  </style>
</head>
<body>
  <div class="pv-load" id="pvLoad">در حال آماده‌سازی پیش‌نمایش…<span>لحظه‌ای صبر کنید</span></div>
  <script>
  (function () {
    var b64 = ${b64Expr};
    function fail() {
      document.getElementById('pvLoad').innerHTML = 'باز کردن پیش‌نمایش در این مرورگر ممکن نشد.<span>لطفاً از نسخه جدید مرورگر استفاده کنید یا فایل را روی یک سرور محلی باز کنید.</span>';
    }
    try {
      var bin = atob(b64);
      var len = bin.length;
      var bytes = new Uint8Array(len);
      for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
      if (typeof DecompressionStream === 'undefined') { fail(); return; }
      var stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      new Response(stream).text().then(function (html) {
        document.open();
        document.write(html);
        document.close();
      }).catch(fail);
    } catch (e) { fail(); }
  })();
  </script>
</body>
</html>
`;

mkdirSync(join(root, 'docs'), { recursive: true });
writeFileSync(join(root, 'docs/ui-preview.html'), loader);
console.log('source html:', (index.length / 1024).toFixed(1) + 'KB');
console.log('gzip+b64:', (b64.length / 1024).toFixed(1) + 'KB');
console.log('docs/ui-preview.html:', (loader.length / 1024).toFixed(1) + 'KB');
