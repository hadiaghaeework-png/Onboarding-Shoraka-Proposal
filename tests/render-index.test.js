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

test('App.html و Admin.html خودشان تگ script دارند و Index آن‌ها را داخل script نمی‌گذارد', () => {
  assert.match(readHtml('App').trimStart(), /^<script>/);
  assert.match(readHtml('Admin').trimStart(), /^<script>/);
  assert.equal(/<script[^>]*>\s*<\?[!=]\s*include\(/.test(readHtml('Index')), false,
    'include داخل تگ script در Index نباید باشد');
});
