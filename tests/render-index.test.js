/**
 * تست خروجی واقعی Index بعد از جای‌گذاری includeها (مثل HtmlService در Apps Script).
 * اگر include داخل تگ script جای‌گذاری شود، اسکریپت تودرتو می‌شود و مرورگر
 * با «Unexpected token '<'» رابط را سفید نشان می‌دهد؛ این تست همان خطا را می‌گیرد.
 * اجرا: node --test tests/render-index.test.js
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const readHtml = (name) => fs.readFileSync(path.join(root, name + '.html'), 'utf8');

function renderIndexLikeAppsScript() {
  const files = {
    Index: readHtml('Index'),
    Styles: readHtml('Styles'),
    App: readHtml('App'),
    Admin: readHtml('Admin')
  };
  const html = files.Index.replace(/<\?!?=\s*include\(['"]([A-Za-z0-9_]+)['"]\);?\s*\?>/g, (_, name) => {
    assert.ok(name in files, `include ناشناخته: ${name}`);
    return files[name];
  });
  return html;
}

test('Index بعد از include ها: اسکریپت‌ها جفت، غیرتودرتو و قابل اجرا هستند', () => {
  const html = renderIndexLikeAppsScript();
  assert.equal(/<\?/.test(html), false, 'scriptlet در خروجی نهایی باقی مانده است');

  const openCount = (html.match(/<script\b[^>]*>/gi) || []).length;
  const closeCount = (html.match(/<\/script\s*>/gi) || []).length;
  assert.equal(openCount, closeCount, 'تعداد تگ‌های باز و بسته script برابر نیست');
  assert.ok(openCount >= 3, 'اسکریپت‌های صفحه در خروجی نیست');

  const blocks = [];
  const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script\s*>/gi;
  let m;
  while ((m = re.exec(html))) blocks.push(m[1]);

  assert.equal(blocks.length, openCount, 'تعداد بلوک‌های اسکریپت با تگ‌های باز برابر نیست (script تودرتو)');
  blocks.forEach((code, i) => {
    assert.equal(/<script\b/i.test(code), false, `داخل اسکریپت ${i + 1} دوباره <script آمده است`);
    assert.equal(/<\/script\s*>/i.test(code), false, `داخل اسکریپت ${i + 1} تگ بسته </script> اضافه آمده است`);
    assert.doesNotThrow(
      () => new vm.Script(code, { filename: `final-index-${i + 1}.js` }),
      `اسکریپت ${i + 1} خروجی نهایی Index قابل اجرا نیست`
    );
  });
});

test('مرحله ۴: متاهای iOS/اندروید، آیکون‌های لمسی و manifest معتبر هستند', () => {
  const html = readHtml('Index');
  const meta = (name) => {
    const m = new RegExp(`<meta name="${name}" content="([^"]*)"`).exec(html);
    return m ? m[1] : null;
  };
  assert.equal(meta('apple-mobile-web-app-capable'), 'yes');
  assert.equal(meta('mobile-web-app-capable'), 'yes');
  assert.ok(meta('apple-mobile-web-app-status-bar-style'), 'apple-mobile-web-app-status-bar-style تنظیم نشده است');
  assert.equal(meta('apple-mobile-web-app-title'), 'آکادمی شوراکا');
  assert.equal(meta('application-name'), 'آکادمی شوراکا');
  assert.equal(meta('theme-color'), '#5b4bff');
  assert.match(html, /<title>[^<]*آکادمی شوراکا[^<]*<\/title>/);

  const pngSize = (b64) => {
    const buf = Buffer.from(b64, 'base64');
    assert.equal(buf.slice(1, 4).toString('ascii'), 'PNG', 'داده آیکون PNG معتبر نیست');
    return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  };
  const fav = /<link rel="icon"[^>]*sizes="64x64"[^>]*href="data:image\/png;base64,([^"]+)"/.exec(html);
  assert.ok(fav, 'favicon ۶۴×۶۴ نیست');
  assert.deepEqual(pngSize(fav[1]), [64, 64]);
  for (const s of [120, 152, 167, 180]) {
    const m = new RegExp(`<link rel="apple-touch-icon" sizes="${s}x${s}" href="data:image/png;base64,([^"]+)"`).exec(html);
    assert.ok(m, `آیکون لمسی ${s}×${s} وجود ندارد`);
    assert.deepEqual(pngSize(m[1]), [s, s], `اندازه واقعی آیکون لمسی ${s}×${s} درست نیست`);
  }

  const mm = /<link rel="manifest" href="data:application\/manifest\+json;base64,([^"]+)"/.exec(html);
  assert.ok(mm, 'لینک manifest داده‌ای وجود ندارد');
  const manifest = JSON.parse(Buffer.from(mm[1], 'base64').toString('utf8'));
  assert.equal(manifest.name, 'آکادمی شوراکا');
  assert.equal(manifest.short_name, 'آکادمی شوراکا');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.theme_color, '#5b4bff');
  assert.equal(manifest.lang, 'fa');
  assert.equal(manifest.dir, 'rtl');
  assert.ok(manifest.start_url && manifest.scope, 'start_url/scope در manifest نیست');
  for (const s of [192, 512]) {
    const icon = manifest.icons.find((i) => i.sizes === `${s}x${s}`);
    assert.ok(icon, `آیکون ${s}×${s} در manifest نیست`);
    assert.equal(icon.type, 'image/png');
    const dm = /^data:image\/png;base64,(.+)$/.exec(icon.src);
    assert.ok(dm, `آیکون ${s}×${s} داده PNG نیست`);
    assert.deepEqual(pngSize(dm[1]), [s, s], `اندازه واقعی آیکون manifest ${s}×${s} درست نیست`);
  }
  assert.match(manifest.icons.find((i) => i.sizes === '512x512').purpose, /maskable/);
  assert.equal(/serviceWorker\.register/.test(readHtml('Index') + readHtml('App') + readHtml('Admin')), false,
    'service worker ثبت نشده است و نباید ثبت جعلی وجود داشته باشد');
});

test('App.html و Admin.html خودشان تگ script دارند و Index آن‌ها را داخل script نمی‌گذارد', () => {
  assert.match(readHtml('App').trimStart(), /^<script>/);
  assert.match(readHtml('Admin').trimStart(), /^<script>/);
  assert.equal(/<script[^>]*>\s*<\?[!=]\s*include\(/.test(readHtml('Index')), false,
    'include داخل تگ script در Index نباید باشد');
});
