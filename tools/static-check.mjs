/**
 * بررسی ایستای رابط: نحو اسکریپت‌ها، توازن تگ‌ها و CSS، شناسه‌ها، آیکون‌ها و رویدادها.
 * اجرا: node tools/static-check.mjs
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const index = read('Index.html');
const stylesHtml = read('Styles.html');
const app = read('App.html');
const admin = read('Admin.html');
const errors = [];
const ok = [];
const fail = (m) => errors.push(m);

/* 1) نحو اسکریپت‌ها */
const scripts = [];
for (const [name, html] of [['Index', index], ['Styles', stylesHtml], ['App', app], ['Admin', admin]]) {
  const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
  let m, n = 0;
  while ((m = re.exec(html))) {
    n++;
    const code = m[1];
    if (!code.trim() || /<\?!?=/.test(code)) continue;
    try { new vm.Script(code, { filename: `${name}-script-${n}.js` }); }
    catch (e) { fail(`نحو ${name} اسکریپت ${n}: ${e.message}`); }
    scripts.push({ name, code });
  }
}
if (!errors.length) ok.push('نحو اسکریپت‌های Index/App/Admin درست است');

/* 1.5) خروجی نهایی Index مثل Apps Script: جای‌گذاری scriptlet های include و بررسی ساختار اسکریپت‌ها */
const includeFiles = { Index: index, Styles: stylesHtml, App: app, Admin: admin };
let finalIndex = '';
try {
  finalIndex = index.replace(/<\?!?=\s*include\(['"]([A-Za-z0-9_]+)['"]\);?\s*\?>/g, (_, name) => {
    if (!(name in includeFiles)) throw new Error(`include ناشناخته در Index: ${name}`);
    return includeFiles[name];
  });
} catch (e) { fail(e.message); }
if (finalIndex) {
  const beforeFinal = errors.length;
  if (/<\?/.test(finalIndex)) fail('scriptlet جاوااسکریپتی (<? ) در خروجی نهایی Index باقی مانده است');
  const openCount = (finalIndex.match(/<script\b[^>]*>/gi) || []).length;
  const closeCount = (finalIndex.match(/<\/script\s*>/gi) || []).length;
  if (openCount !== closeCount) fail(`خروجی نهایی Index: تگ‌های script جفت نیست (${openCount} باز، ${closeCount} بسته)`);
  const finalScriptRe = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script\s*>/gi;
  let fm, fn = 0;
  while ((fm = finalScriptRe.exec(finalIndex))) {
    fn++;
    const code = fm[1];
    if (/<script\b/i.test(code)) {
      fail(`خروجی نهایی Index: داخل متن اسکریپت ${fn} دوباره <script آمده (include داخل تگ script جای‌گذاری شده)`);
      continue;
    }
    if (/<\/script\s*>/i.test(code)) {
      fail(`خروجی نهایی Index: داخل متن اسکریپت ${fn} تگ بسته </script> اضافه آمده`);
      continue;
    }
    try { new vm.Script(code, { filename: `final-index-${fn}.js` }); }
    catch (e) { fail(`خروجی نهایی Index، اسکریپت ${fn}: ${e.message}`); }
  }
  if (openCount !== fn && openCount === closeCount) {
    fail(`خروجی نهایی Index: ${openCount} تگ باز script ولی ${fn} بلوک اسکریپت سالم پیدا شد (ساختار تودرتو یا نامتوازن)`);
  }
  if (errors.length === beforeFinal) ok.push('خروجی نهایی Index مثل Apps Script: اسکریپت‌ها جفت، غیرتودرتو و قابل اجرا هستند');
}

/* 2) CSS */
const styleMatch = stylesHtml.match(/<style[^>]*>([\s\S]*?)<\/style>/gi) || [];
let css = styleMatch.map((s) => s.replace(/^<style[^>]*>|<\/style>$/gi, '')).join('\n');
css = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""');
let depth = 0, minDepth = 0;
for (const ch of css) { if (ch === '{') depth++; else if (ch === '}') { depth--; if (depth < minDepth) minDepth = depth; } }
if (depth !== 0 || minDepth < 0) fail(`توازن آکولاد CSS: depth=${depth} min=${minDepth}`);
else ok.push('توازن آکولاد CSS درست است');

/* 3) توازن تگ‌های HTML در Index (بدون محتوای script/style/svg) */
const voidTags = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'stop', 'use']);
const htmlNoScript = index.replace(/<\?!?=[\s\S]*?\?>/g, '').replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
const tagRe = /<\/?([a-zA-Z][a-zA-Z0-9-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
const stack = [];
let tm, tagErrors = 0;
while ((tm = tagRe.exec(htmlNoScript))) {
  const full = tm[0], tag = tm[1].toLowerCase(), attrs = tm[2] || '';
  if (full.startsWith('</')) {
    const last = stack.pop();
    if (last !== tag) { tagErrors++; if (tagErrors <= 5) fail(`تگ بسته نامنطبق: </${tag}> در حالی که انتظار </${last}> بود`); }
  } else if (voidTags.has(tag) || attrs.trim().endsWith('/')) {
    /* خودبسته یا تهی */
  } else {
    stack.push(tag);
  }
}
if (stack.length) fail(`تگ‌های بازمانده: ${stack.slice(-8).join(', ')}`);
else if (!tagErrors) ok.push('توازن تگ‌های HTML درست است');

/* 4) هیچ رویداد درون‌خطی */
for (const [name, html] of [['Index', index], ['Styles', stylesHtml], ['App', app], ['Admin', admin]]) {
  const bad = html.match(/\son(?:click|change|submit|input|keydown|keyup|load|error|focus|blur|mouse\w+|touch\w+)\s*=/gi);
  if (bad) fail(`رویداد درون‌خطی در ${name}: ${bad.join(', ')}`);
}
if (!errors.length) ok.push('هیچ رویداد درون‌خطی (onclick و مانند آن) وجود ندارد');

/* 5) شناسه‌ها (شامل شناسه‌های ساخته‌شده در رشته‌های JS) */
const staticIds = new Set();
const idRe = /\sid="([^"]+)"/g;
let im;
while ((im = idRe.exec(htmlNoScript))) staticIds.add(im[1]);
const allJs = scripts.map((s) => s.code).join('\n');
for (const m of allJs.matchAll(/id="([A-Za-z][A-Za-z0-9_-]*)"/g)) staticIds.add(m[1]);
const refs = new Set();
const refRe = /\$\('([^']+)'\)/g;
let rm;
while ((rm = refRe.exec(allJs))) refs.add(rm[1]);
const qRe = /querySelector(?:All)?\(['"]#([A-Za-z0-9_-]+)/g;
while ((rm = qRe.exec(allJs))) refs.add(rm[1]);
const missingIds = [...refs].filter((id) => !staticIds.has(id));
if (missingIds.length) fail(`شناسه‌های ناموجود در Index: ${missingIds.join(', ')}`);
else ok.push(`${refs.size} شناسه ارجاع‌شده در DOM موجود است`);

/* 6) آیکون‌ها */
const symbols = new Set();
const symRe = /<symbol id="i-([a-z0-9-]+)"/g;
let sm;
while ((sm = symRe.exec(index))) symbols.add(sm[1]);
const usedIcons = new Set();
const icoRe = /\bico\('([a-z0-9-]+)'/g;
while ((sm = icoRe.exec(allJs))) usedIcons.add(sm[1]);
const useRe = /href="#i-([a-z0-9-]+)"/g;
while ((sm = useRe.exec(index))) usedIcons.add(sm[1]);
const missingIcons = [...usedIcons].filter((x) => !symbols.has(x));
if (missingIcons.length) fail(`آیکون‌های ناموجود: ${missingIcons.join(', ')}`);
else ok.push(`${usedIcons.size} آیکون استفاده‌شده در sprite موجود است`);

/* 7) داده‌ها: اکشن‌ها، نماها، نقش‌ها */
const views = new Set();
const dvRe = /data-view="([^"]+)"/g;
while ((sm = dvRe.exec(htmlNoScript))) views.add(sm[1]);
const missingViews = [...views].filter((v) => !staticIds.has('view-' + v));
if (missingViews.length) fail(`نماهای بدون بخش: ${missingViews.join(', ')}`);
else ok.push(`نماها (${[...views].join('، ')}) بخش متناظر دارند`);

const roles = new Set();
const drRe = /data-roles="([^"]+)"/g;
while ((sm = drRe.exec(htmlNoScript))) sm[1].split(',').forEach((r) => roles.add(r.trim()));
const badRoles = [...roles].filter((r) => !['admin', 'team_manager', 'learner'].includes(r));
if (badRoles.length) fail(`نقش‌های نامعتبر: ${badRoles.join(', ')}`);

const actions = new Set();
const daRe = /data-action="([^"]+)"/g;
while ((sm = daRe.exec(allJs + htmlNoScript))) actions.add(sm[1]);
const missingActions = [...actions].filter((a) => !(allJs.includes(`action === '${a}'`) || allJs.includes(`'${a}'`)));
if (missingActions.length) fail(`اکشن‌های بدون handler: ${missingActions.join(', ')}`);
else ok.push(`${actions.size} اکشن دارای handler است`);

/* 8) کلاس‌های CSS استفاده‌شده در JS که تعریف نشده‌اند (هشدار سبک) */
const cssClasses = new Set();
for (const m of css.matchAll(/\.([a-zA-Z][a-zA-Z0-9_-]*)/g)) cssClasses.add(m[1]);
const jsClasses = new Set();
for (const m of allJs.matchAll(/class="([^"]+)"/g)) {
  if (/['+$()]/.test(m[1])) continue;
  m[1].split(/\s+/).forEach((c) => { if (c) jsClasses.add(c); });
}
const undef = [...jsClasses].filter((c) => !cssClasses.has(c) && !['show', 'error', 'active', 'open', 'scrolled', 'on'].includes(c));
if (undef.length) fail(`کلاس‌های CSS تعریف‌نشده در JS: ${undef.join(', ')}`);
else ok.push('همه کلاس‌های استفاده‌شده در JS در CSS تعریف شده‌اند');

/* 9) رشته‌های انگلیسی قابل نمایش در مارک‌آپ */
const textOnly = htmlNoScript.replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;/g, ' ');
const eng = [...new Set((textOnly.match(/[A-Za-z]{3,}/g) || []))].filter((w) => !['Account', 'MLM', 'BNPL', 'Tele', 'Sales', 'Vazirmatn', 'Tahoma', 'setupAcademy'].includes(w));
if (eng.length) fail(`کلمات انگلیسی در متن صفحه: ${eng.join(', ')}`);
else ok.push('متن صفحه فقط فارسی است (نام تیم‌ها استثناست)');

/* 8.5) همه فراخوانی‌های سرور در شبیه‌ساز پیش‌نمایش وجود دارند */
const mockSrc = read('tools/mock-server.js');
const calls = new Set();
for (const m of allJs.matchAll(/callServer\('([A-Za-z]+)'/g)) calls.add(m[1]);
const mockFns = new Set();
for (const m of mockSrc.matchAll(/API\.([A-Za-z]+)\s*=/g)) mockFns.add(m[1]);
const missingMock = [...calls].filter((c) => !mockFns.has(c));
if (missingMock.length) fail(`توابع سرور بدون شبیه‌ساز در پیش‌نمایش: ${missingMock.join(', ')}`);
else ok.push(`همه ${calls.size} فراخوانی سرور در شبیه‌ساز پیش‌نمایش موجود است`);

for (const line of ok) console.log('✓ ' + line);
if (errors.length) { for (const e of errors) console.error('✗ ' + e); process.exit(1); }
console.log('همه بررسی‌های ایستا موفق بود.');
