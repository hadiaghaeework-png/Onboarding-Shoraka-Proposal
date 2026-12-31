/**
 * تست مرورگر واقعی پیش‌نمایش (docs/ui-preview.html) با Playwright.
 * در عرض‌های ۳۶۰، ۷۶۸، ۱۲۸۰ و ۱۹۲۰ پیکسل، هر سه نقش، صفحه‌ها را باز می‌کند و بررسی می‌کند:
 *   - خطای کنسول، خطای اجرای اسکریپت و درخواست ناموفق
 *   - اسکرول افقی و بیرون‌زدن عناصر از صفحه
 *   - بریده‌شدن متن، شکستن کلمه و شکستن نام تیم / «مشاهده محتوا» در کارت تیم
 *   - یکدستی پالت هدر/کارت‌های بالا، عرض و تراز ستون محتوا و ستون‌بندی پنل‌ها در دسکتاپ/تبلت
 *   - باز/بسته شدن منوی کناری، باز شدن فضای محتوا و ماندگاری انتخاب پس از رفرش
 *   - متاهای iOS، آیکون‌های لمسی و manifest (اعتبارسنجی روی سرور محلی HTTP)
 * از هر صفحه عکس تمام‌صفحه در artifacts/screenshots ذخیره می‌کند.
 * اجرا: node tests/browser-preview.mjs
 */
import { chromium } from 'playwright';
import { mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PREVIEW_URL = pathToFileURL(join(root, 'docs', 'ui-preview.html')).href;
const OUT_DIR = join(root, 'artifacts', 'screenshots');
const REPORT_FILE = join(root, 'artifacts', 'report.txt');

const VIEWPORTS = [
  { name: '360', width: 360, height: 740 },
  { name: '768', width: 768, height: 1024 },
  { name: '1280', width: 1280, height: 900 },
  { name: '1920', width: 1920, height: 1080 }
];
const ROLES = ['learner', 'team_manager', 'admin'];
const CREDS = {
  learner: ['sara', 'Learner@123'],
  team_manager: ['maryam', 'Manager@123'],
  admin: ['hadi', 'Admin@123']
};

rmSync(OUT_DIR, { recursive: true, force: true });
mkdirSync(OUT_DIR, { recursive: true });

const failures = [];
const report = [];
let checks = 0;

function say(line) {
  console.log(line);
  report.push(line);
}

function record(role, vp, label, issues) {
  checks++;
  if (!issues.length) {
    say(`✓ ${vp.width}px | ${role} | ${label}`);
    return;
  }
  failures.push({ role, width: vp.width, label, issues });
  say(`✗ ${vp.width}px | ${role} | ${label}`);
  issues.forEach((msg) => say(`    - ${msg}`));
}

/* بررسی داخل صفحه: اسکرول افقی، عناصر بیرون از کادر، متن بریده/شکسته */
function auditPage() {
  const issues = [];
  const doc = document.documentElement;
  const vw = doc.clientWidth;
  const describe = (el) => {
    const cls = typeof el.className === 'string' && el.className.trim()
      ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.')
      : '';
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + cls;
  };
  const visible = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const inHScroller = (el) => {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.overflowX === 'auto' || cs.overflowX === 'scroll') return true;
    }
    return false;
  };

  if (doc.scrollWidth > doc.clientWidth + 1) {
    issues.push(`اسکرول افقی صفحه: ${doc.scrollWidth}px محتوا در ${doc.clientWidth}px`);
  }

  const all = Array.from(document.querySelectorAll('body *'));
  for (const el of all) {
    if (!visible(el) || el.closest('.skip')) continue;
    const r = el.getBoundingClientRect();
    if (r.right > vw + 1 || r.left < -1) {
      if (!inHScroller(el)) {
        issues.push(`بیرون از صفحه: ${describe(el)} (${Math.round(r.left)} تا ${Math.round(r.right)} از ${vw})`);
      }
    }
  }

  for (const el of all) {
    if (!visible(el)) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'inline') continue;
    const direct = Array.from(el.childNodes)
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent.trim())
      .filter(Boolean)
      .join(' ');
    if (!direct) continue;
    const short = direct.slice(0, 32);
    if (cs.wordBreak === 'break-all') {
      issues.push(`شکستن کلمه (word-break: break-all): ${describe(el)} «${short}»`);
    }
    if ((cs.overflowX === 'hidden' || cs.overflowX === 'clip') && el.scrollWidth > el.clientWidth + 1) {
      issues.push(`متن بریده‌شده: ${describe(el)} (${el.scrollWidth}px در ${el.clientWidth}px) «${short}»`);
    }
  }

  document.querySelectorAll('.team-card').forEach((card) => {
    if (!visible(card)) return;
    const strong = card.querySelector('strong');
    if (strong && visible(strong)) {
      const cs = getComputedStyle(strong);
      const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5;
      const name = (strong.textContent || '').trim();
      if (strong.scrollWidth > strong.clientWidth + 1) {
        issues.push(`نام تیم از کارت بیرون زده: «${name}» (${strong.scrollWidth}px در ${strong.clientWidth}px)`);
      } else if (strong.getBoundingClientRect().height > lh * 1.6) {
        issues.push(`نام تیم در کارت شکسته شده: «${name}»`);
      }
    }
    const go = card.querySelector('.t-go');
    if (go && visible(go)) {
      const cs = getComputedStyle(go);
      const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.5;
      if (go.scrollWidth > go.clientWidth + 1) {
        issues.push(`متن «مشاهده محتوا» از کارت بیرون زده (${go.scrollWidth}px در ${go.clientWidth}px)`);
      } else if (go.getBoundingClientRect().height > lh * 1.8) {
        issues.push('متن «مشاهده محتوا» شکسته شده');
      }
    }
  });

  // دایره درصد: اندازه ثابت در هر دو عرض و ماندن عدد و برچسب داخل کادر دایره
  document.querySelectorAll('.ring, .ring-score').forEach((ring) => {
    if (!visible(ring)) return;
    const isScore = ring.classList.contains('ring-score');
    const expected = isScore ? 118 : 92;
    const r = ring.getBoundingClientRect();
    if (Math.abs(r.width - expected) > 0.6 || Math.abs(r.height - expected) > 0.6) {
      issues.push(`اندازه دایره درصد یکدست نیست: ${describe(ring)} (${r.width.toFixed(1)}×${r.height.toFixed(1)} به‌جای ${expected}×${expected})`);
    }
    const inset = isScore ? 12 : 10;
    const inner = { left: r.left + inset, right: r.right - inset, top: r.top + inset, bottom: r.bottom - inset };
    ring.querySelectorAll('.ring-text span, .ring-text small, .val').forEach((txt) => {
      if (!visible(txt)) return;
      const t = txt.getBoundingClientRect();
      if (t.left < inner.left - 0.6 || t.right > inner.right + 0.6 || t.top < inner.top - 0.6 || t.bottom > inner.bottom + 0.6) {
        issues.push(`متن «${(txt.textContent || '').trim()}» از کادر دایره بیرون زده: ${describe(txt)} (${Math.round(t.left)}..${Math.round(t.right)} × ${Math.round(t.top)}..${Math.round(t.bottom)} داخل ${Math.round(inner.left)}..${Math.round(inner.right)} × ${Math.round(inner.top)}..${Math.round(inner.bottom)})`);
      }
      if (txt.scrollWidth > txt.clientWidth + 1) {
        issues.push(`متن دایره بریده شده: ${describe(txt)} «${(txt.textContent || '').trim()}»`);
      }
    });
  });

  // هیچ متن برگ‌ای نباید از کادر والد خودش بیرون بزند
  for (const el of all) {
    if (!visible(el)) continue;
    if (el.children.length > 0) continue;
    if (!(el.textContent || '').trim()) continue;
    const parent = el.parentElement;
    if (!parent || !visible(parent)) continue;
    const cs = getComputedStyle(el);
    if (cs.position === 'absolute' || cs.position === 'fixed') continue;
    const pcs = getComputedStyle(parent);
    if (pcs.position === 'absolute' || pcs.position === 'fixed') continue;
    if (pcs.display === 'inline') continue;
    const r = el.getBoundingClientRect();
    const p = parent.getBoundingClientRect();
    // عنصری که داخل یک ناحیه اسکرول‌شونده از دید بیرون رفته، بیرون‌زدگی چیدمان نیست.
    let clippedY = false;
    let clippedX = false;
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const acs = getComputedStyle(a);
      const scrollY = acs.overflowY === 'auto' || acs.overflowY === 'scroll' || acs.overflowY === 'hidden';
      const scrollX = acs.overflowX === 'auto' || acs.overflowX === 'scroll' || acs.overflowX === 'hidden';
      if (!scrollY && !scrollX) continue;
      const ar = a.getBoundingClientRect();
      if (scrollY && (r.top < ar.top - 1.5 || r.bottom > ar.bottom + 1.5)) clippedY = true;
      if (scrollX && (r.left < ar.left - 1.5 || r.right > ar.right + 1.5)) clippedX = true;
    }
    const outX = !clippedX && (r.left < p.left - 1.5 || r.right > p.right + 1.5);
    const outY = !clippedY && (r.top < p.top - 1.5 || r.bottom > p.bottom + 1.5);
    if (outX || outY) {
      issues.push(`متن از کادر والد بیرون زده: ${describe(el)} «${(el.textContent || '').trim().slice(0, 32)}» در ${describe(parent)}`);
    }
  }

  // یکدستی پالت هدر و کارت بالای صفحه با رنگ اصلی تم (بدون فیروزه‌ای/سبزآبی قبلی)
  const oldPaletteRe = /rgb\((?:20,\s*184,\s*212|15,\s*169,\s*201|11,\s*111,\s*140|15,\s*181,\s*166)\)/;
  const brandPrimary = 'rgb(255, 199, 0)';
  document.querySelectorAll('.hero-card, .brand-mark, .me-card .avatar, .tu-avatar').forEach((el) => {
    if (!visible(el)) return;
    const bg = getComputedStyle(el).backgroundImage;
    if (oldPaletteRe.test(bg)) issues.push(`رنگ فیروزه‌ای/غیرهم‌پالت در ${describe(el)}`);
    if (!bg.includes(brandPrimary)) issues.push(`گرادیان ${describe(el)} از رنگ اصلی تم استفاده نمی‌کند`);
  });
  const statIconColors = new Set();
  document.querySelectorAll('.stat .stat-ico').forEach((el) => {
    if (visible(el)) statIconColors.add(getComputedStyle(el).color);
  });
  if (statIconColors.size > 1) issues.push('آیکون کارت‌های آماری رنگ‌های ناهمگون دارند: ' + Array.from(statIconColors).join(' | '));

  // چیدمان: عرض محدود و وسط‌چین، هم‌ترازی هدر با محتوا و ستون‌بندی پنل‌ها روی شبکه ۱۲ ستونه
  const gridCols = (sel) => {
    const el = document.querySelector(sel);
    if (!el || !visible(el)) return 0;
    const gt = getComputedStyle(el).gridTemplateColumns;
    if (!gt || gt === 'none') return 0;
    return gt.trim().split(/\s+/).length;
  };
  const visibleCols = (el) => {
    const gt = getComputedStyle(el).gridTemplateColumns;
    if (!gt || gt === 'none') return 0;
    return gt.trim().split(/\s+/).length;
  };
  const firstRowCount = (sel) => {
    const el = document.querySelector(sel);
    if (!el || !visible(el)) return 0;
    const kids = Array.from(el.children).filter(visible);
    if (!kids.length) return 0;
    const top = Math.round(kids[0].getBoundingClientRect().top);
    return kids.filter((k) => Math.abs(k.getBoundingClientRect().top - top) < 2).length;
  };
  if (vw >= 960) {
    document.querySelectorAll('.two-col, .admin-layout').forEach((el) => {
      if (!visible(el)) return;
      const n = visibleCols(el);
      if (n !== 12) issues.push(`چیدمان ${describe(el)} در دسکتاپ دوازده‌ستونه نیست (${n} ستون)`);
      const kids = Array.from(el.children).filter(visible);
      if (kids.length === 2) {
        const w1 = kids[0].getBoundingClientRect().width;
        const w2 = kids[1].getBoundingClientRect().width;
        if (el.classList.contains('two-col') && !(w1 > w2 + 20)) issues.push(`دو ستون ${describe(el)} نسبت ۷ به ۵ ندارد (${Math.round(w1)} / ${Math.round(w2)})`);
        if (el.classList.contains('admin-layout') && Math.abs(w1 - w2) > 3) issues.push(`دو ستون ${describe(el)} هم‌عرض نیستند (${Math.round(w1)} / ${Math.round(w2)})`);
      }
    });
    const itemN = gridCols('#items');
    if (itemN && itemN !== 12) issues.push(`شبکه محتوا در دسکتاپ دوازده‌ستونه نیست (${itemN} ستون)`);
    if (itemN && firstRowCount('#items') !== 3) issues.push(`شبکه محتوا در دسکتاپ سه کارت در ردیف اول ندارد (${firstRowCount('#items')})`);
    const teamN = gridCols('#homeTeams') || gridCols('#libraryTeams');
    if (teamN && teamN !== 12) issues.push(`شبکه تیم‌ها در دسکتاپ دوازده‌ستونه نیست (${teamN} ستون)`);
    const teamSel = (() => { const el = document.querySelector('#homeTeams'); return el && visible(el) && el.children.length ? '#homeTeams' : '#libraryTeams'; })();
    const teamCount = (() => { const el = document.querySelector(teamSel); return el && visible(el) ? Array.from(el.children).filter(visible).length : 0; })();
    if (teamCount && firstRowCount(teamSel) !== Math.min(3, teamCount)) issues.push(`شبکه تیم‌ها در دسکتاپ سه کارت در ردیف اول ندارد (${firstRowCount(teamSel)} از ${teamCount})`);
    const statN = gridCols('#homeStats') || gridCols('#progressSummary') || gridCols('.report-stats');
    if (statN && statN !== 12) issues.push(`کارت‌های آماری در دسکتاپ دوازده‌ستونه نیستند (${statN} ستون)`);
    const expN = gridCols('.report-team-card .expert-list');
    if (expN && expN !== 12) issues.push(`فهرست کارشناسان گزارش در دسکتاپ دوازده‌ستونه نیست (${expN} ستون)`);
    if (expN && firstRowCount('.report-team-card .expert-list') !== 2) issues.push(`فهرست کارشناسان گزارش در دسکتاپ دو کارت در ردیف اول ندارد (${firstRowCount('.report-team-card .expert-list')})`);
    const main = document.querySelector('main');
    if (main && visible(main)) {
      const mr = main.getBoundingClientRect();
      const hero = document.querySelector('#homeHero');
      if (hero && visible(hero) && hero.getBoundingClientRect().width > 1080.5) {
        issues.push(`عرض کارت بالای صفحه از ستون محتوا بیشتر است (${Math.round(hero.getBoundingClientRect().width)}px)`);
      }
      if (mr.width > 1136.5) issues.push(`عرض ستون محتوا در دسکتاپ محدود نشده (${Math.round(mr.width)}px)`);
      const mcs = getComputedStyle(main);
      const contentRight = mr.right - (parseFloat(mcs.paddingRight) || 0);
      const contentLeft = mr.left + (parseFloat(mcs.paddingLeft) || 0);
      const start = document.querySelector('.topbar-start');
      const actions = document.querySelector('.topbar-actions');
      if (start && visible(start) && Math.abs(start.getBoundingClientRect().right - contentRight) > 2.5) {
        issues.push(`لبه راست هدر با محتوا هم‌تراز نیست (${Math.round(start.getBoundingClientRect().right)} در برابر ${Math.round(contentRight)})`);
      }
      if (actions && visible(actions) && Math.abs(actions.getBoundingClientRect().left - contentLeft) > 2.5) {
        issues.push(`لبه چپ هدر با محتوا هم‌تراز نیست (${Math.round(actions.getBoundingClientRect().left)} در برابر ${Math.round(contentLeft)})`);
      }
    }
  } else if (vw >= 640) {
    const itemN = gridCols('#items');
    if (itemN && itemN !== 12) issues.push(`شبکه محتوا در تبلت دوازده‌ستونه نیست (${itemN} ستون)`);
    if (itemN && firstRowCount('#items') !== 2) issues.push(`شبکه محتوا در تبلت دو کارت در ردیف اول ندارد (${firstRowCount('#items')})`);
    const teamN = gridCols('#homeTeams') || gridCols('#libraryTeams');
    if (teamN && teamN !== 12) issues.push(`شبکه تیم‌ها در تبلت دوازده‌ستونه نیست (${teamN} ستون)`);
    const teamSelT = (() => { const el = document.querySelector('#homeTeams'); return el && visible(el) && el.children.length ? '#homeTeams' : '#libraryTeams'; })();
    const teamCountT = (() => { const el = document.querySelector(teamSelT); return el && visible(el) ? Array.from(el.children).filter(visible).length : 0; })();
    if (teamCountT && firstRowCount(teamSelT) !== Math.min(3, teamCountT)) issues.push(`شبکه تیم‌ها در تبلت سه کارت در ردیف اول ندارد (${firstRowCount(teamSelT)} از ${teamCountT})`);
    const statN = gridCols('#homeStats') || gridCols('#progressSummary') || gridCols('.report-stats');
    if (statN && statN !== 12) issues.push(`کارت‌های آماری در تبلت دوازده‌ستونه نیستند (${statN} ستون)`);
    const statSelT = (() => { const el = document.querySelector('#homeStats'); return el && visible(el) && el.children.length ? '#homeStats' : (visible(document.querySelector('#progressSummary')) ? '#progressSummary' : '.report-stats'); })();
    if (firstRowCount(statSelT) && firstRowCount(statSelT) !== 4) issues.push(`کارت‌های آماری در تبلت چهار کارت در ردیف اول ندارند (${firstRowCount(statSelT)})`);
  } else {
    const viewEl = Array.from(document.querySelectorAll('.view')).find(visible);
    if (viewEl && visibleCols(viewEl) !== 12) issues.push(`نمای اصلی در موبایل دوازده‌ستونه نیست (${visibleCols(viewEl)} ستون)`);
    const statGrid = document.querySelector('.stat-grid');
    if (statGrid && visible(statGrid) && visibleCols(statGrid) !== 12) issues.push(`کارت‌های آماری در موبایل دوازده‌ستونه نیستند (${visibleCols(statGrid)} ستون)`);
  }

  return issues;
}

async function waitIdle(page) {
  await page.waitForFunction(() => {
    const views = Array.from(document.querySelectorAll('.view')).filter((v) => !v.hidden);
    if (views.length !== 1) return false;
    return !views[0].querySelector('.sk');
  }, null, { timeout: 20000 });
  await page.waitForTimeout(120);
}

async function snap(page, role, vp, label) {
  const issues = await page.evaluate(auditPage);
  record(role, vp, label, issues);
  await page.screenshot({
    path: join(OUT_DIR, `${vp.width}-${role}-${label}.png`),
    fullPage: true
  });
}

async function waitLibraryItems(page) {
  await page.waitForFunction(() =>
    document.querySelector('#items .item-card') || document.querySelector('#items .state-error'),
  null, { timeout: 20000 });
  const err = page.locator('#items .state-error');
  if (await err.count()) {
    const txt = ((await err.innerText()) || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    throw new Error('کتابخانه به‌جای محتوا خطا نشان داد: ' + txt);
  }
}

async function goView(page, view) {
  await page.locator(`[data-view="${view}"]:visible`).first().click();
  await waitIdle(page);
}

async function runRole(browser, role, vp) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    locale: 'fa-IR'
  });
  await context.addInitScript(() => {
    try { localStorage.setItem('academy-theme', 'light'); } catch (e) { /* بی‌اهمیت */ }
  });
  // پیش‌نمایش باید بدون اینترنت کار کند؛ فونت خارجی مسدود می‌شود.
  await context.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await context.route('https://fonts.gstatic.com/**', (route) => route.abort());

  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('dialog', (dialog) => dialog.accept());
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('خطای کنسول: ' + m.text());
  });
  page.on('pageerror', (e) => errors.push('خطای اسکریپت: ' + e.message));
  page.on('requestfailed', (r) => errors.push('درخواست ناموفق: ' + r.url()));

  try {
    await page.goto(PREVIEW_URL, { waitUntil: 'load' });
    // همه نقش‌ها اول از صفحه ورود با یوزر و پسورد وارد می‌شوند.
    await page.waitForSelector('#loginForm', { state: 'visible', timeout: 20000 });
    await page.waitForTimeout(120);
    await snap(page, role, vp, 'login');
    const creds = CREDS[role];
    await page.fill('#loginUsername', creds[0]);
    await page.fill('#loginPassword', creds[1]);
    await page.click('#loginBtn');
    await page.waitForFunction(() => {
      const screen = document.querySelector('#loginScreen');
      return screen && screen.hidden && document.querySelector('#appShell') && !document.querySelector('#appShell').hidden;
    }, null, { timeout: 20000 });
    await page.waitForFunction(() => {
      const g = document.querySelector('#homeGreet');
      return g && /سلام،/.test(g.textContent || '') && !document.querySelector('#nextTasks .sk');
    }, null, { timeout: 20000 });
    await page.waitForTimeout(150);
    await snap(page, role, vp, 'home');

    // کتابخانه: فهرست تیم‌ها، باز کردن تیم Account، باز کردن اولین پوشه
    await goView(page, 'library');
    await page.waitForFunction(() => document.querySelectorAll('#libraryTeams .team-card').length > 0);
    await page.waitForTimeout(100);
    await snap(page, role, vp, 'library-teams');

    const accountCard = page.locator('#libraryTeams .team-card[data-team="account"]');
    if (await accountCard.count()) await accountCard.click();
    else await page.locator('#libraryTeams .team-card').first().click();
    await waitIdle(page);
    await waitLibraryItems(page);
    await snap(page, role, vp, 'library-team');

    const folder = page.locator('[data-action="open-folder"]:visible').first();
    if (!(await folder.count())) throw new Error('در صفحه تیم Account هیچ پوشه‌ای برای باز کردن نبود');
    await folder.click();
    await waitIdle(page);
    await waitLibraryItems(page);
    await snap(page, role, vp, 'library-folder');

    // پیشرفت من
    await goView(page, 'progress');
    await page.waitForFunction(() => {
      const v = document.querySelector('#view-progress');
      return v && !v.hidden && !v.querySelector('.sk') && document.querySelector('#progressSummary').children.length > 0;
    });
    await snap(page, role, vp, 'progress');

    // آزمون: باز کردن اولین آزمون (یا پیام قفل بخش دیده‌نشده)، عکس، بستن
    const quizBtn = page.locator('[data-action="start-quiz"]:visible').first();
    if (await quizBtn.count()) {
      await quizBtn.click();
      await page.waitForFunction(() => {
        const o = document.querySelector('#quizOverlay');
        if (!o || !o.classList.contains('open') || document.querySelector('#quizBody .sk')) return false;
        return !!(document.querySelector('#quizBody .q-card') || document.querySelector('#quizBody .state-error'));
      });
      await page.waitForTimeout(100);
      await snap(page, role, vp, 'quiz');
      await page.locator('#quizCloseBtn').click();
      await page.waitForFunction(() => !document.querySelector('#quizOverlay').classList.contains('open'));
    }

    // گزارش‌ها
    if (role === 'admin' || role === 'team_manager') {
      await goView(page, 'reports');
      await page.waitForFunction(() => {
        const v = document.querySelector('#view-reports');
        const c = document.querySelector('#reportsGapsCard');
        const g = document.querySelector('#reportsGaps');
        return v && !v.hidden && !v.querySelector('.sk') && document.querySelector('#reportsBody').children.length > 0 &&
          c && !c.hidden && g && !g.querySelector('.sk') && g.children.length > 0;
      });
      await snap(page, role, vp, 'reports');

      /* ---------- مرحله ۷: نمای بخش‌های دیده‌نشده برای مدیر و مدیر تیم ---------- */
      const gapAdminIssues = [];
      const repGap = await page.evaluate(() => {
        const card = document.querySelector('#reportsGapsCard');
        const txt = (document.querySelector('#reportsGaps') || {}).textContent || '';
        return {
          visible: !!(card && !card.hidden),
          hasTeamTable: /شمارش به تفکیک تیم/.test(txt),
          hasUserTable: /شمارش به تفکیک کارشناس/.test(txt),
          hasFilter: document.querySelectorAll('#reportsGaps [data-action="gap-filter"]').length,
          resolveBtns: document.querySelectorAll('#reportsGaps [data-action="gap-resolve"]').length,
          count: (document.querySelector('#reportsGapsCount') || {}).textContent || ''
        };
      });
      if (!repGap.visible) gapAdminIssues.push('کارت بخش‌های دیده‌نشده در گزارش‌ها دیده نشد');
      if (!repGap.hasTeamTable) gapAdminIssues.push('شمارش به تفکیک تیم در گزارش نیست');
      if (!repGap.hasUserTable) gapAdminIssues.push('شمارش به تفکیک کارشناس در گزارش نیست');
      if (repGap.hasFilter < 3) gapAdminIssues.push('فیلتر وضعیت موارد دیده‌نشده کامل نیست');
      if (!/در انتظار/.test(repGap.count)) gapAdminIssues.push('شمارش موارد در انتظار نمایش داده نشد');
      if (role === 'admin' && repGap.resolveBtns < 1) gapAdminIssues.push('دکمه دیده‌شده کردن دستی برای مدیر نیست');
      if (role === 'team_manager' && repGap.resolveBtns !== 0) gapAdminIssues.push('مدیر تیم نباید دکمه دیده‌شده کردن دستی داشته باشد');
      record(role, vp, 'reports-lesson-gaps', gapAdminIssues);

      /* ---------- مرحله ۳: حضور، فیلتر بازه/تیم، پروفایل کارشناس، کاربران فعال و خروجی ---------- */
      const pres = await page.evaluate(() => {
        const rows = Array.from(document.querySelectorAll('.expert-row'));
        const labels = rows.map((r) => (r.querySelector('.presence') || {}).textContent || '');
        return {
          rows: rows.length,
          onlineDots: document.querySelectorAll('.expert-row .presence-dot.online').length,
          hasOnline: labels.some((t) => /آنلاین/.test(t)),
          hasOffline: labels.some((t) => /آخرین فعالیت:/.test(t))
        };
      });
      const presIssues = [];
      if (!pres.rows) presIssues.push('فهرست کارشناسان در گزارش خالی است');
      if (!pres.onlineDots || !pres.hasOnline) presIssues.push('نقطه سبز و برچسب «آنلاین» برای کارشناس آنلاین دیده نشد');
      if (!pres.hasOffline) presIssues.push('برچسب «آخرین فعالیت: …» برای کارشناس آفلاین دیده نشد');
      record(role, vp, 'reports-presence', presIssues);

      const filterIssues = [];
      const waitReports = async () => {
        await page.waitForFunction(() => {
          const b = document.querySelector('#reportsBody');
          const g = document.querySelector('#reportsGaps');
          return b && !b.querySelector('.sk') && !!b.querySelector('.report-stats') && g && !g.querySelector('.sk') && g.children.length > 0;
        });
      };
      await page.locator('#reportRanges [data-range="7"]').click();
      await waitReports();
      if (!/۷ روز اخیر/.test(await page.locator('#reportsBody').innerText())) filterIssues.push('فیلتر ۷ روز در گزارش اعمال نشد');
      await page.locator('#reportRanges [data-range="30"]').click();
      await waitReports();
      if (!/۳۰ روز اخیر/.test(await page.locator('#reportsBody').innerText())) filterIssues.push('فیلتر ۳۰ روز در گزارش اعمال نشد');
      await page.locator('#reportRanges [data-range="all"]').click();
      await waitReports();
      if (!/کل دوره/.test(await page.locator('#reportsBody').innerText())) filterIssues.push('بازگشت به بازه کل دوره اعمال نشد');
      await snap(page, role, vp, 'reports-range-all');

      const firstTeamChip = page.locator('#reportTeams [data-action="report-team"]:not([data-team="all"])').first();
      const teamKey = await firstTeamChip.getAttribute('data-team');
      await firstTeamChip.click();
      await waitReports();
      const teamFilter = await page.evaluate((key) => {
        const cards = Array.from(document.querySelectorAll('.report-team-card h3')).map((h) => (h.textContent || '').trim());
        return { cards, active: !!document.querySelector('#reportTeams .chip.active[data-team="' + key + '"]') };
      }, teamKey);
      if (!teamFilter.active) filterIssues.push('دکمه فیلتر تیم فعال نشد');
      if (teamFilter.cards.length !== 1) filterIssues.push('با فیلتر تیم باید فقط یک بخش کارشناسان بماند: ' + teamFilter.cards.length);
      record(role, vp, 'reports-filters', filterIssues);

      await page.locator('#reportTeams [data-team="all"]').click();
      await waitReports();

      // پروفایل کارشناس با کلیک روی کارشناس نمونه (سارا)
      const saraRow = page.locator('.expert-row[data-user-id="u-sara"]').first();
      if (!(await saraRow.count())) throw new Error('ردیف کارشناس سارا در گزارش‌ها پیدا نشد');
      await saraRow.click();
      await page.waitForFunction(() => {
        const m = document.querySelector('#expertModal');
        return m && m.classList.contains('open') && document.querySelectorAll('#expertModal .profile-lesson').length > 0;
      });
      await page.waitForTimeout(120);
      const prof = await page.evaluate(() => {
        const m = document.querySelector('#expertModal');
        const statuses = Array.from(m.querySelectorAll('.profile-lesson .pill')).map((p) => (p.textContent || '').trim());
        return {
          name: (m.querySelector('.profile-who strong') || {}).textContent || '',
          lessons: m.querySelectorAll('.profile-lesson').length,
          statuses: Array.from(new Set(statuses)),
          attemptChips: m.querySelectorAll('.attempt-chip').length,
          hasExport: !!m.querySelector('[data-action="export-expert"]'),
          title: (document.querySelector('#expertModalTitle') || {}).textContent || ''
        };
      });
      const profIssues = [];
      if (!/سارا/.test(prof.name) || !/سارا/.test(prof.title)) profIssues.push('نام کارشناس در پروفایل درست نیست: ' + prof.name);
      if (prof.lessons < 3) profIssues.push('درس‌های پروفایل کم است: ' + prof.lessons);
      if (!prof.statuses.includes('پاس شده')) profIssues.push('وضعیت «پاس شده» در پروفایل نیست: ' + prof.statuses.join('، '));
      if (!prof.statuses.includes('آزمون داده')) profIssues.push('وضعیت «آزمون داده» در پروفایل نیست: ' + prof.statuses.join('، '));
      if (!prof.attemptChips) profIssues.push('نمره تلاش‌ها در پروفایل نمایش داده نشد');
      if (!prof.hasExport) profIssues.push('دکمه دریافت اکسل در پروفایل نیست');
      record(role, vp, 'reports-expert-profile', profIssues);
      await snap(page, role, vp, 'reports-expert-profile');

      // خروجی اکسل از پروفایل
      const expIssues = [];
      await page.locator('#expertModal [data-action="export-expert"]').click();
      await page.waitForFunction(() => {
        const m = document.querySelector('#exportModal');
        return m && m.classList.contains('open') && document.querySelectorAll('#exportModalBody .export-link').length >= 2;
      });
      const pexp = await page.evaluate(() => ({
        links: document.querySelectorAll('#exportModalBody .export-link').length,
        csvLinks: document.querySelectorAll('#exportModalBody .export-csv-link').length,
        body: document.querySelector('#exportModalBody').textContent || ''
      }));
      if (pexp.csvLinks < 3) expIssues.push('لینک CSV برگ‌های خروجی کارشناس کم است: ' + pexp.csvLinks);
      if (!/خلاصه|وضعیت درس‌ها|تلاش‌ها/.test(pexp.body)) expIssues.push('نام برگ‌های خروجی کارشناس در پنجره نیست');
      record(role, vp, 'reports-expert-export', expIssues);
      await snap(page, role, vp, 'reports-expert-export');
      await page.click('#exportModalCloseBtn');
      await page.waitForFunction(() => !document.querySelector('#exportModal').classList.contains('open'));
      await page.click('#expertModalCloseBtn');
      await page.waitForFunction(() => !document.querySelector('#expertModal').classList.contains('open'));

      // کاربران فعال: نام‌ها نباید خالی باشند
      await page.locator('[data-action="show-active-users"]').click();
      await page.waitForFunction(() => document.querySelector('#activeUsersModal').classList.contains('open'));
      const activeNames = await page.evaluate(() => Array.from(document.querySelectorAll('#activeUsersBody .active-user-name')).map((el) => (el.textContent || '').trim()));
      const auIssues = [];
      if (!activeNames.length) auIssues.push('فهرست کاربران فعال خالی است');
      if (activeNames.some((n) => !n)) auIssues.push('نام یکی از کاربران فعال خالی است');
      if (activeNames.some((n) => n === '—')) auIssues.push('نام کاربر فعال با خط تیره نمایش داده شد');
      record(role, vp, 'reports-active-users-names', auIssues);
      await snap(page, role, vp, 'reports-active-users');
      await page.click('#activeUsersCloseBtn');
      await page.waitForFunction(() => !document.querySelector('#activeUsersModal').classList.contains('open'));

      // خروجی اکسل کل سیستم از دکمه صفحه گزارش‌ها
      const sysIssues = [];
      await page.click('#exportBtn');
      await page.waitForFunction(() => {
        const m = document.querySelector('#exportModal');
        return m && m.classList.contains('open') && document.querySelectorAll('#exportModalBody .export-csv-link').length >= 5;
      });
      const sexp = await page.evaluate(() => ({
        csvLinks: document.querySelectorAll('#exportModalBody .export-csv-link').length,
        sheetLink: !!document.querySelector('#exportModalBody .export-sheet-link'),
        body: document.querySelector('#exportModalBody').textContent || '',
        title: document.querySelector('#exportModalTitle').textContent || ''
      }));
      if (sexp.csvLinks < 5) sysIssues.push('لینک CSV پنج برگ خروجی سیستم کم است: ' + sexp.csvLinks);
      if (!sexp.sheetLink) sysIssues.push('لینک گوگل‌شیت در خروجی نیست');
      if (!/گزارش آکادمی/.test(sexp.body + ' ' + sexp.title)) sysIssues.push('نام و تاریخ گزارش در خروجی نیست');
      if (!/خلاصه/.test(sexp.body) || !/کارشناسان/.test(sexp.body) || !/آخرین فعالیت‌ها/.test(sexp.body)) sysIssues.push('نام برگ‌های خروجی سیستم کامل نیست');
      record(role, vp, 'reports-system-export', sysIssues);
      await snap(page, role, vp, 'reports-system-export');
      await page.click('#exportModalCloseBtn');
      await page.waitForFunction(() => !document.querySelector('#exportModal').classList.contains('open'));
    }

    // مدیریت و چهار تب
    if (role === 'admin') {
      await goView(page, 'admin');
      await page.waitForFunction(() => {
        const v = document.querySelector('#view-admin');
        return v && !v.hidden && !document.querySelector('#admin-quizzes .sk') &&
          document.querySelector('#adminQuizList').children.length > 0;
      });
      await snap(page, role, vp, 'admin-quizzes');

      for (const tab of ['users', 'paths', 'content', 'ai']) {
        await page.locator(`#adminTabs [data-tab="${tab}"]`).click();
        await waitIdle(page);
        if (tab === 'paths') {
          await page.waitForFunction(() => {
            const pane = document.querySelector('#admin-paths');
            return pane && !pane.hidden && !pane.querySelector('.sk') && document.querySelector('#pathSteps').children.length > 0;
          });
        } else if (tab === 'content') {
          await page.waitForFunction(() => document.querySelectorAll('#uploadTeam option').length > 0);
        } else if (tab === 'ai') {
          await page.waitForFunction(() => {
            const pane = document.querySelector('#admin-ai');
            return pane && !pane.hidden && document.querySelectorAll('#aiQueueList .list-card').length >= 4 &&
              document.querySelectorAll('#aiModel option').length === 4 &&
              document.querySelectorAll('#aiQList .q-block').length === 1 &&
              String(document.querySelector('#aiQSummary').textContent || '').length > 0;
          });
        } else {
          await page.waitForFunction(() => document.querySelector('#adminUserList').children.length > 0);
        }
        await page.waitForTimeout(100);
        await snap(page, role, vp, 'admin-' + tab);
      }

      /* ---------- مرحله ۶: هوش مصنوعی (فقط دسکتاپ ۱۲۸۰ برای جریان کامل) ---------- */
      if (vp.width === 1280) {
        const waitAiSummary = (re) => page.waitForFunction((src) => new RegExp(src).test(document.querySelector('#aiQSummary').textContent || ''), re.source);
        const aiIssues = [];
        if (!/کلید ثبت شده/.test(await page.locator('#aiKeyStatus').innerText())) aiIssues.push('وضعیت کلید ثبت‌شده نمایش داده نشد');
        if (await page.locator('#aiGenerateBtn').isDisabled()) aiIssues.push('با وجود کلید، دکمه ساخت سوال غیرفعال است');
        if ((await page.locator('#aiModel option').count()) !== 4) aiIssues.push('گزینه‌های مدل کامل نیست');
        if ((await page.locator('#aiQueueList .list-card').count()) < 4) aiIssues.push('کارهای نمونه صف نمایش داده نشدند');
        if ((await page.locator('#aiQList .q-block').count()) !== 1) aiIssues.push('سوال در انتظار تأیید نمونه نمایش داده نشد');
        const errCard = await page.locator('#aiQueueList .list-card').filter({ hasText: 'آموزش محاسبه خسارت' }).innerText();
        if (!/زیرنویس پیدا نشد/.test(errCard)) aiIssues.push('پیام خطای کار ناموفق نمایش داده نشد');
        if ((await page.locator('#aiQueueList [data-action="ai-job-retry"]').count()) < 1) aiIssues.push('دکمه تلاش دوباره برای کار خطا نیست');
        record(role, vp, 'admin-ai-panel', aiIssues);

        // فیلتر تأییدشده‌ها: فقط سوال تأییدشده
        await page.locator('#aiQFilter [data-filter="approved"]').click();
        await page.waitForFunction(() => document.querySelectorAll('#aiQList .q-block').length === 2);
        const fIssues = [];
        const approvedText = await page.locator('#aiQList').innerText();
        if (/کدام جمله در معرفی مدل/.test(approvedText)) fIssues.push('سوال در انتظار در فیلتر تأییدشده دیده شد');
        if (/در پایان هر تماس چه چیزی/.test(approvedText)) fIssues.push('سوال ردشده در فیلتر تأییدشده دیده شد');
        record(role, vp, 'admin-ai-filter-approved', fIssues);
        await page.locator('#aiQFilter [data-filter="pending_review"]').click();
        await page.waitForFunction(() => document.querySelectorAll('#aiQList .q-block').length === 1);

        // پردازش یک کار مثل تریگر زمان‌بند (شبیه‌سازی Gemini، بدون شبکه): ۳ سوال از کار اول و ۴ سوال از کار دوم
        await page.evaluate(() => callServer('runAiQueueNow').then(() => refreshAi()));
        await waitAiSummary(/در انتظار تأیید: ۴/);
        await page.waitForFunction(() => {
          const c = [...document.querySelectorAll('#aiQueueList .list-card')].find((x) => /پرسش‌های متداول مشتریان/.test(x.textContent));
          return c && /آماده/.test(c.textContent);
        });
        await page.evaluate(() => callServer('runAiQueueNow').then(() => refreshAi()));
        await waitAiSummary(/در انتظار تأیید: ۸/);
        const qAfterRun = await page.locator('#aiQList .q-block').count();
        record(role, vp, 'admin-ai-queue-process', qAfterRun === 8 ? [] : ['تعداد سوال در انتظار بعد از پردازش دو کار: ' + qAfterRun]);
        await snap(page, role, vp, 'admin-ai-queue-ready');

        // تأیید یک سوال
        await page.locator('#aiQList [data-action="ai-q-approve"]').first().click();
        await waitAiSummary(/تأییدشده: ۳/);
        const approveIssues = [];
        if (!/در انتظار تأیید: ۷/.test(await page.locator('#aiQSummary').innerText())) approveIssues.push('شمارش در انتظار بعد از تأیید یکی کم نشد');
        record(role, vp, 'admin-ai-approve-one', approveIssues);

        // تأیید گروهی انتخاب‌شده‌ها
        await page.locator('#aiQList [data-ai-pick]').first().check();
        await page.locator('#aiApproveSelectedBtn').click();
        await waitAiSummary(/تأییدشده: ۴/);
        // رد گروهی انتخاب‌شده‌ها
        await page.locator('#aiQList [data-ai-pick]').first().check();
        await page.locator('#aiRejectSelectedBtn').click();
        await waitAiSummary(/ردشده: ۲/);
        const bulkIssues = [];
        if (!/در انتظار تأیید: ۵/.test(await page.locator('#aiQSummary').innerText())) bulkIssues.push('شمارش در انتظار بعد از تأیید/رد گروهی درست نیست');
        record(role, vp, 'admin-ai-bulk-review', bulkIssues);

        // ویرایش سوال در مودال
        await page.locator('#aiQList [data-action="ai-q-edit"]').first().click();
        await page.waitForFunction(() => document.querySelector('#questionModal').classList.contains('open'));
        const modalInfo = await page.evaluate(() => {
          const modal = document.querySelector('#questionModal');
          const sheet = modal.querySelector('.user-sheet');
          const r = sheet.getBoundingClientRect();
          return { overflow: document.body.style.overflow, focusIn: modal.contains(document.activeElement), left: r.left, right: r.right, vw: document.documentElement.clientWidth };
        });
        const editIssues = [];
        if (modalInfo.overflow !== 'hidden') editIssues.push('اسکرول صفحه پشت مودال قفل نشد');
        if (!modalInfo.focusIn) editIssues.push('فوکوس اولیه داخل مودال ویرایش سوال نیست');
        if (modalInfo.left < -1 || modalInfo.right > modalInfo.vw + 1) editIssues.push('مودال ویرایش سوال بیرون از کادر صفحه است');
        await page.fill('#qfQuestion', 'سوال ویرایش‌شده در تست مرورگر؟');
        await page.fill('#qfExplanation', 'توضیح ویرایش‌شده در تست مرورگر');
        await page.locator('#qfSaveBtn').click();
        await page.waitForFunction(() => !document.querySelector('#questionModal').classList.contains('open'));
        await page.waitForFunction(() => /سوال ویرایش‌شده در تست مرورگر؟/.test(document.querySelector('#aiQList').textContent || ''));
        record(role, vp, 'admin-ai-edit-modal', editIssues);
        // بستن مودال با Escape
        await page.locator('#aiQList [data-action="ai-q-edit"]').first().click();
        await page.waitForFunction(() => document.querySelector('#questionModal').classList.contains('open'));
        await page.keyboard.press('Escape');
        await page.waitForFunction(() => !document.querySelector('#questionModal').classList.contains('open'));
        record(role, vp, 'admin-ai-edit-escape', []);

        // تأیید همه در انتظار
        await page.locator('#aiApproveAllBtn').click();
        await waitAiSummary(/در انتظار تأیید: ۰/);
        const allIssues = [];
        if (!/سوالی در انتظار تأیید نیست/.test(await page.locator('#aiQList').innerText())) allIssues.push('پیام خالی بودن صف تأیید دیده نشد');
        record(role, vp, 'admin-ai-approve-all', allIssues);

        // ساخت سوال جدید از فرم: انتخاب تیم و درس و افزودن به صف
        await page.selectOption('#aiTeamSelect', 'mlm');
        await page.waitForFunction(() => !!document.querySelector('#aiItemSelect option[value="i-mlm-script"]'));
        await page.selectOption('#aiItemSelect', 'i-mlm-script');
        await page.fill('#aiCount', '2');
        await page.locator('#aiGenerateBtn').click();
        await page.waitForFunction(() => [...document.querySelectorAll('#aiQueueList .list-card')].some((c) => /دفترچه سناریو تماس\.pdf/.test(c.textContent) && /در انتظار/.test(c.textContent)));
        await page.evaluate(() => callServer('runAiQueueNow').then(() => refreshAi()));
        await waitAiSummary(/در انتظار تأیید: ۲/);
        const genIssues = [];
        const newCardText = await page.locator('#aiQueueList .list-card').filter({ hasText: 'دفترچه سناریو تماس.pdf' }).first().innerText();
        if (!/آماده/.test(newCardText)) genIssues.push('کار ساخته‌شده از فرم آماده نشد');
        if (!/ساخته‌شده: ۲/.test(newCardText)) genIssues.push('تعداد سوال ساخته‌شده در صف دیده نشد');
        record(role, vp, 'admin-ai-generate', genIssues);
        await snap(page, role, vp, 'admin-ai-reviewed');

        // تلاش دوباره برای کار خطا
        await page.locator('#aiQueueList [data-action="ai-job-retry"]').first().click();
        await page.waitForFunction(() => {
          const c = [...document.querySelectorAll('#aiQueueList .list-card')].find((x) => /آموزش محاسبه خسارت/.test(x.textContent));
          return c && /در انتظار/.test(c.textContent) && !/تلاش دوباره/.test(c.textContent);
        });
        record(role, vp, 'admin-ai-job-retry', []);

        // حذف کلید: دکمه ساخت سوال غیرفعال و پیام روشن
        await page.locator('#aiClearKeyBtn').click();
        await page.waitForFunction(() => document.querySelector('#aiGenerateBtn').disabled && !document.querySelector('#aiNoKeyHint').hidden && /کلید ثبت نشده/.test(document.querySelector('#aiKeyStatus').textContent));
        const noKeyIssues = [];
        if (await page.locator('#aiRunNowBtn').count()) noKeyIssues.push('دکمه پردازش آنی از صفحه حذف نشده است');
        if (!/هنوز کلیدی ثبت نشده/.test(await page.locator('#aiKeyHint').innerText())) noKeyIssues.push('پیام روشن نبودن کلید نمایش داده نشد');
        record(role, vp, 'admin-ai-no-key', noKeyIssues);
        await snap(page, role, vp, 'admin-ai-no-key');

        // ثبت کلید جدید: کلید کامل هیچ‌جا در صفحه دیده نمی‌شود
        const newKey = 'AIzaSyBrowserTestKey_1234567890';
        await page.fill('#aiApiKey', newKey);
        await page.locator('#aiSaveBtn').click();
        await page.waitForFunction(() => !document.querySelector('#aiGenerateBtn').disabled && /کلید ثبت شده/.test(document.querySelector('#aiKeyStatus').textContent));
        const keyIssues = [];
        const aiText = await page.locator('#admin-ai').innerText();
        if (aiText.includes(newKey)) keyIssues.push('کلید کامل در صفحه دیده شد');
        if (!/••••7890/.test(await page.locator('#aiKeyHint').innerText())) keyIssues.push('راهنمای کلید ماسک‌شده به‌روز نشد');
        if ((await page.inputValue('#aiApiKey')) !== '') keyIssues.push('مقدار کلید بعد از ذخیره در فرم ماند');
        record(role, vp, 'admin-ai-key-save', keyIssues);
        await snap(page, role, vp, 'admin-ai-default-2');

        /* ---------- مرحله ۱۰: شیت فعال، تیم‌های پویا و درس‌های بی‌آزمون ---------- */
        const sheetIssues = [];
        const sheetText = await page.locator('#adminSheetCard').innerText();
        if (!/mock-sheet-001/.test(sheetText)) sheetIssues.push('شناسه شیت فعال در پنل مدیریت دیده نشد');
        if (!/متصل/.test(await page.locator('#adminSheetStatus').innerText())) sheetIssues.push('وضعیت اتصال شیت دیده نشد');
        const sheetHref = await page.locator('#adminSheetLink').getAttribute('href');
        if (!/docs\.google\.com\/spreadsheets/.test(String(sheetHref || ''))) sheetIssues.push('لینک شیت فعال درست نیست');
        record(role, vp, 'admin-sheet-info', sheetIssues);

        await page.locator('#aiMissingRefreshBtn').click();
        await page.waitForFunction(() => document.querySelectorAll('#aiMissingList [data-missing-row]').length > 0);
        const missingIssues = [];
        if (await page.locator('#aiQueueMissingSelectedBtn').isDisabled()) missingIssues.push('دکمه صف انتخاب‌شده‌ها غیرفعال است');
        const pickEl = page.locator('#aiMissingList [data-missing-pick]').first();
        const pickId = await pickEl.getAttribute('value');
        await pickEl.check();
        await page.locator('#aiQueueMissingSelectedBtn').click();
        await page.waitForFunction((id) => {
          const row = document.querySelector('#aiMissingList [data-missing-row="' + id + '"]');
          return row && /در صف ساخت|در حال ساخت/.test(row.textContent || '');
        }, pickId);
        record(role, vp, 'admin-ai-missing-selected', missingIssues);

        const allMissingIssues = [];
        await page.locator('#aiQueueMissingAllBtn').click();
        await page.waitForFunction(() => {
          const rows = [...document.querySelectorAll('#aiMissingList [data-missing-row]')];
          return rows.length > 0 && rows.every((r) => /در صف ساخت|در حال ساخت/.test(r.textContent || ''));
        });
        if (!/در صف ساخت/.test(await page.locator('#aiMissingSummary').innerText())) allMissingIssues.push('شمارش کارهای در صف در خلاصه دیده نشد');
        record(role, vp, 'admin-ai-missing-all', allMissingIssues);
        await snap(page, role, vp, 'admin-ai-missing-queued');

        await page.locator('#adminTabs [data-tab="teams"]').click();
        await page.waitForFunction(() => document.querySelectorAll('#adminTeamList [data-team-row]').length === 4);
        const teamIssues = [];
        await page.fill('#teamName', 'لایف');
        await page.fill('#teamKey', 'life');
        await page.fill('#teamAliases', 'Life، لایف');
        await page.locator('#teamSaveBtn').click();
        await page.waitForFunction(() => !!document.querySelector('#adminTeamList [data-team-row="life"]'));
        const lifeText = await page.locator('#adminTeamList [data-team-row="life"]').innerText();
        if (!/لایف/.test(lifeText)) teamIssues.push('نام تیم تازه در فهرست دیده نشد');
        if (!/در اولین استفاده|FolderId|folder/i.test(lifeText) && !/[A-Za-z0-9_-]{8,}/.test(lifeText)) teamIssues.push('شناسه پوشه تیم تازه دیده نشد');
        if ((await page.locator('#adminTeamList [data-team-row]').count()) !== 5) teamIssues.push('تعداد تیم‌ها بعد از افزودن ۵ نشد');
        await page.locator('#adminTeamList [data-team-row="life"] [data-action="team-edit"]').click();
        await page.fill('#teamName', 'لایف پلاس');
        await page.locator('#teamSaveBtn').click();
        await page.waitForFunction(() => {
          const row = document.querySelector('#adminTeamList [data-team-row="life"]');
          return row && /لایف پلاس/.test(row.textContent || '');
        });
        record(role, vp, 'admin-teams-create-edit', teamIssues);
        await snap(page, role, vp, 'admin-teams');

        await page.locator('#adminTeamList [data-team-row="life"] [data-action="team-delete"]').click();
        await page.waitForFunction(() => !document.querySelector('#adminTeamList [data-team-row="life"]') && document.querySelectorAll('#adminTeamList [data-team-row]').length === 4);
        record(role, vp, 'admin-teams-delete', []);
      }

      /* ---------- مرحله ۲: مودال ویرایش، جست‌وجو، فیلتر تیم و پیش‌نمایش ورود گروهی ---------- */
      await page.locator('#adminTabs [data-tab="users"]').click();
      await page.waitForFunction(() => document.querySelectorAll('#adminUserList [data-user-row]').length > 0);
      await page.waitForTimeout(100);
      const initialRows = await page.evaluate(() => document.querySelectorAll('#adminUserList [data-user-row]').length);
      const editBtn = page.locator('#adminUserList [data-action="user-edit"]').first();
      // ابتدا دکمه را در دید قرار می‌دهیم تا خود کلیک آزمایشی صفحه را جابه‌جا نکند؛ سپس اثر باز شدن مودال را می‌سنجیم.
      await editBtn.scrollIntoViewIfNeeded();
      await page.waitForTimeout(80);
      const beforeScroll = await page.evaluate(() => window.scrollY);
      await editBtn.click();
      await page.waitForFunction(() => document.querySelector('#userModal').classList.contains('open'));
      await page.waitForTimeout(160);
      const m = await page.evaluate(() => {
        const modal = document.querySelector('#userModal');
        const sheet = modal.querySelector('.user-sheet');
        const body = sheet.querySelector('.user-modal-body');
        const r = sheet.getBoundingClientRect();
        return {
          overflow: document.body.style.overflow,
          scrollY: window.scrollY,
          top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height,
          vw: document.documentElement.clientWidth, vh: window.innerHeight,
          focusIn: modal.contains(document.activeElement),
          bodyScrollable: body.scrollHeight > body.clientHeight
        };
      });
      const mIssues = [];
      if (m.overflow !== 'hidden') mIssues.push('اسکرول صفحه پشت مودال قفل نشد (body.overflow=' + m.overflow + ')');
      if (Math.abs(m.scrollY - beforeScroll) > 2) mIssues.push('باز شدن مودال صفحه را جابه‌جا کرد: ' + beforeScroll + ' → ' + m.scrollY);
      if (!m.focusIn) mIssues.push('فوکوس اولیه داخل مودال نیست');
      if (m.top < -1 || m.bottom > m.vh + 1 || m.left < -1 || m.right > m.vw + 1) {
        mIssues.push('مودال بیرون از کادر صفحه است');
      }
      if (vp.width <= 480) {
        if (m.left > 1 || m.right < m.vw - 1) mIssues.push('مودال در موبایل تمام‌صفحه نیست (' + Math.round(m.w) + ' از ' + m.vw + ')');
      } else {
        if (m.w > 580) mIssues.push('عرض مودال در دسکتاپ محدود نیست (' + Math.round(m.w) + ')');
        if (m.top < 8 || m.bottom > m.vh - 8) mIssues.push('مودال در دسکتاپ وسط صفحه با فاصله نیست');
      }
      record(role, vp, 'admin-user-modal-open', mIssues);
      await snap(page, role, vp, 'admin-user-modal');

      let escaped = false;
      for (let i = 0; i < 24; i++) {
        await page.keyboard.press('Tab');
        const inside = await page.evaluate(() => document.querySelector('#userModal').contains(document.activeElement));
        if (!inside) { escaped = true; break; }
      }
      record(role, vp, 'admin-user-modal-focus-trap', escaped ? ['فوکوس با Tab از مودال بیرون رفت'] : []);

      const genIssues = [];
      await page.click('#umGenPassBtn');
      await page.waitForFunction(() => document.querySelector('#umPassword').value.length > 0);
      const genPass = await page.inputValue('#umPassword');
      if (!/^[a-z]{6}-[0-9]{4}$/.test(genPass)) genIssues.push('پسورد ساخته‌شده قابل خواندن نیست: ' + genPass);
      if ((await page.getAttribute('#umPassword', 'type')) !== 'text') genIssues.push('پسورد ساخته‌شده نمایش داده نشد');
      record(role, vp, 'admin-user-modal-generate-password', genIssues);

      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('#userModal').classList.contains('open'));
      const closed = await page.evaluate(() => ({ overflow: document.body.style.overflow, scrollY: window.scrollY }));
      const closeIssues = [];
      if (closed.overflow !== '') closeIssues.push('قفل اسکرول بعد از بستن مودال برداشته نشد');
      record(role, vp, 'admin-user-modal-escape-close', closeIssues);

      await page.evaluate(() => window.scrollTo(0, 0));
      await page.fill('#userSearch', 'sara');
      await page.waitForFunction(() => {
        const rows = document.querySelectorAll('#adminUserList [data-user-row]');
        return rows.length === 1 && /sara/.test(rows[0].textContent || '');
      });
      const searchInfo = await page.evaluate(() => ({
        count: document.querySelector('#userCount').textContent || '',
        rows: document.querySelectorAll('#adminUserList [data-user-row]').length
      }));
      const searchIssues = [];
      if (!/کاربر یافت شد/.test(searchInfo.count)) searchIssues.push('شمارش نتیجه جست‌وجو نمایش داده نشد');
      record(role, vp, 'admin-user-search', searchIssues);
      await page.fill('#userSearch', '');
      await page.waitForFunction((n) => document.querySelectorAll('#adminUserList [data-user-row]').length >= n, initialRows);

      await page.selectOption('#userFilterTeam', 'mlm');
      await page.waitForFunction((n) => {
        const rows = Array.from(document.querySelectorAll('#adminUserList [data-user-row]'));
        if (!rows.length || rows.length >= n) return false;
        return rows.every((r) => {
          const meta = (r.querySelector('.user-meta') || {}).textContent || '';
          return /MLM|همه تیم‌ها/.test(meta);
        });
      }, initialRows);
      const filterInfo = await page.evaluate(() => ({
        rows: document.querySelectorAll('#adminUserList [data-user-row]').length,
        count: document.querySelector('#userCount').textContent || ''
      }));
      record(role, vp, 'admin-user-filter-team', filterInfo.rows < initialRows ? [] : ['فیلتر تیم تعداد ردیف‌ها را کم نکرد']);
      await page.selectOption('#userFilterTeam', '');
      await page.waitForFunction((n) => document.querySelectorAll('#adminUserList [data-user-row]').length >= n, initialRows);

      await page.click('#importUsersBtn');
      await page.waitForFunction(() => document.querySelector('#importModal').classList.contains('open'));
      await page.fill('#importCsvText', 'نام کامل,یوزرنیم,پسورد,نقش,تیم‌ها\nنرگس تست,narges.pw,,کارشناس,account\nتکراری,sara,Learner@123,کارشناس,account');
      await page.click('#importPreviewBtn');
      await page.waitForFunction(() => {
        const a = document.querySelector('#importPreviewArea');
        return a && !a.hidden && document.querySelectorAll('#importPreviewTable tbody tr').length >= 2;
      });
      const imp = await page.evaluate(() => ({
        summary: document.querySelector('#importSummary').textContent || '',
        table: document.querySelector('#importPreviewTable').textContent || '',
        commitDisabled: document.querySelector('#importCommitBtn').disabled,
        overflow: document.body.style.overflow
      }));
      const impIssues = [];
      if (!/۱ ردیف معتبر/.test(imp.summary) || !/۱ ردیف خطادار/.test(imp.summary)) impIssues.push('شمارش پیش‌نمایش درست نیست: ' + imp.summary.trim());
      if (!/معتبر/.test(imp.table) || !/قبلاً در سامانه/.test(imp.table)) impIssues.push('وضعیت ردیف‌ها در جدول پیش‌نمایش نیست');
      if (!/خودکار ساخته می‌شود/.test(imp.table)) impIssues.push('پسورد خودکار در پیش‌نمایش نشان داده نشد');
      if (imp.commitDisabled) impIssues.push('دکمه ساخت با وجود ردیف معتبر غیرفعال است');
      if (imp.overflow !== 'hidden') impIssues.push('اسکرول پشت مودال ورود گروهی قفل نشد');
      record(role, vp, 'admin-import-preview', impIssues);
      await snap(page, role, vp, 'admin-import-preview');
      await page.focus('#importCloseBtn');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('#importModal').classList.contains('open'));
    }
  } catch (e) {
    record(role, vp, 'اجرای سناریو', ['سناریو کامل نشد: ' + e.message.split('\n')[0]]);
    try {
      await page.screenshot({ path: join(OUT_DIR, `${vp.width}-${role}-error.png`), fullPage: true });
    } catch (e2) { /* بی‌اهمیت */ }
  }

  if (errors.length) {
    const unique = Array.from(new Set(errors));
    record(role, vp, 'کنسول مرورگر', unique);
  }
  await context.close();
}

async function measurePanelWith500Users(browser) {
  const vp = { width: 1280, height: 900 };
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    locale: 'fa-IR'
  });
  await context.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await context.route('https://fonts.gstatic.com/**', (route) => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push('خطای کنسول: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('خطای اسکریپت: ' + e.message));
  const issues = [];
  try {
    await page.goto(PREVIEW_URL + '?mockUsers=500', { waitUntil: 'load' });
    await page.waitForSelector('#loginForm', { state: 'visible' });
    await page.waitForFunction(() => typeof window.onLoginSubmit === 'function' && document.readyState !== 'loading', null, { timeout: 30000 });
    await page.fill('#loginUsername', 'hadi');
    await page.fill('#loginPassword', 'Admin@123');
    await page.click('#loginBtn');
    const waitStep = async (label, fn, timeout) => {
      try {
        await page.waitForFunction(fn, null, { timeout: timeout || 60000 });
      } catch (e) {
        throw new Error('مرحله «' + label + '»: ' + e.message.split('\n')[0]);
      }
    };
    await waitStep('ورود با ۵۰۰ کاربر', () => {
      const s = document.querySelector('#loginScreen');
      const a = document.querySelector('#appShell');
      return s && s.hidden && a && !a.hidden;
    });
    await waitStep('بارگذاری خانه با ۵۰۰ کاربر', () => {
      const g = document.querySelector('#homeGreet');
      return g && /سلام،/.test(g.textContent || '') && !document.querySelector('#nextTasks .sk');
    });
    const t0 = performance.now();
    await page.locator('[data-view="admin"]:visible').first().click();
    await waitStep('باز شدن پنل مدیریت', () => {
      const v = document.querySelector('#view-admin');
      return v && !v.hidden && !document.querySelector('#admin-quizzes .sk');
    });
    await page.locator('#adminTabs [data-tab="users"]').click();
    await waitStep('بارگذاری فهرست ۵۰۰ کاربر', () => {
      const rows = document.querySelectorAll('#adminUserList [data-user-row]');
      const count = document.querySelector('#userCount');
      return rows.length > 0 && count && /کاربر یافت شد/.test(count.textContent || '');
    }, 40000);
    const elapsed = Math.round(performance.now() - t0);
    const info = await page.evaluate(() => ({
      rows: document.querySelectorAll('#adminUserList [data-user-row]').length,
      total: document.querySelector('#userCount').textContent || '',
      summary: document.querySelector('#userSummary').textContent || '',
      pager: document.querySelector('#userPageInfo').textContent || ''
    }));
    if (info.rows !== 50) issues.push('به‌جای ۵۰ ردیف صفحه، ' + info.rows + ' ردیف رندر شد');
    if (!/۵۰۰/.test(info.summary) || !/۵۰۰/.test(info.total)) issues.push('شمارش ۵۰۰ کاربر در خلاصه/نتایج نیست: ' + info.summary.trim() + ' | ' + info.total.trim());
    if (!/صفحه ۱ از ۱۰/.test(info.pager)) issues.push('صفحه‌بندی ۵۰۰ کاربر درست نیست: ' + info.pager.trim());
    if (elapsed > 5000) issues.push('باز شدن پنل با ۵۰۰ کاربر بیش از ۵ ثانیه طول کشید: ' + elapsed + 'ms');
    say('⏱ زمان باز شدن پنل کاربران با ۵۰۰ کاربر (رندر ۵۰ ردیف): ' + elapsed + 'ms؛ ' + info.rows + ' ردیف؛ ' + info.total.trim() + '؛ ' + info.pager.trim());
  } catch (e) {
    issues.push('سناریوی ۵۰۰ کاربر کامل نشد: ' + e.message.split('\n')[0]);
    try {
      await page.screenshot({ path: join(OUT_DIR, '1280-admin-panel-500-error.png'), fullPage: true });
    } catch (e2) { /* بی‌اهمیت */ }
  }
  if (errors.length) issues.push(...Array.from(new Set(errors)));
  record('admin', vp, 'admin-panel-500-users', issues);
  await context.close();
}

async function measureReportsWith500Users(browser) {
  const vp = { width: 1280, height: 900 };
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    locale: 'fa-IR'
  });
  await context.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await context.route('https://fonts.gstatic.com/**', (route) => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push('خطای کنسول: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('خطای اسکریپت: ' + e.message));
  const issues = [];
  try {
    await page.goto(PREVIEW_URL + '?mockUsers=500&mockRecords=3000', { waitUntil: 'load' });
    await page.waitForSelector('#loginForm', { state: 'visible' });
    await page.waitForFunction(() => typeof window.onLoginSubmit === 'function' && document.readyState !== 'loading', null, { timeout: 30000 });
    await page.fill('#loginUsername', 'hadi');
    await page.fill('#loginPassword', 'Admin@123');
    await page.click('#loginBtn');
    await page.waitForFunction(() => {
      const g = document.querySelector('#homeGreet');
      return g && /سلام،/.test(g.textContent || '') && !document.querySelector('#nextTasks .sk');
    });
    // یک بار رفتن به گزارش‌ها برای اینکه اول راه‌اندازی قالب انجام شود، سپس اندازه‌گیری بازگشت به گزارش‌ها
    await page.locator('[data-view="reports"]:visible').first().click();
    await page.waitForFunction(() => {
      const b = document.querySelector('#reportsBody');
      return b && !b.querySelector('.sk') && !!b.querySelector('.report-stats') && document.querySelectorAll('.expert-row').length > 0;
    });
    await page.locator('[data-view="home"]:visible').first().click();
    await page.waitForFunction(() => {
      const v = document.querySelector('#view-home');
      return v && !v.hidden && !document.querySelector('#nextTasks .sk');
    });
    const t0 = performance.now();
    await page.locator('[data-view="reports"]:visible').first().click();
    await page.waitForFunction(() => {
      const b = document.querySelector('#reportsBody');
      return b && !b.querySelector('.sk') && !!b.querySelector('.report-stats') && document.querySelectorAll('.expert-row').length > 0;
    });
    const elapsed = Math.round(performance.now() - t0);
    const info = await page.evaluate(() => ({
      experts: document.querySelectorAll('.expert-row').length,
      teams: document.querySelectorAll('.report-team-card').length,
      cards: document.querySelectorAll('#reportsBody .report-stats .stat').length,
      online: document.querySelectorAll('.expert-row .presence-dot.online').length
    }));
    if (elapsed > 5000) issues.push('باز شدن صفحه گزارش‌ها با ۵۰۰ کاربر و ۳۰۰۰ تلاش بیش از ۵ ثانیه طول کشید: ' + elapsed + 'ms');
    if (info.teams !== 4) issues.push('بخش کارشناسان هر چهار تیم در گزارش نیست: ' + info.teams);
    if (!info.experts) issues.push('ردیف کارشناسی در گزارش رندر نشد');
    if (!info.online) issues.push('نقطه آنلاین در گزارش با ۵۰۰ کاربر دیده نشد');
    say('⏱ زمان باز شدن صفحه گزارش‌ها با ۵۰۰ کاربر و ۳۰۰۰ تلاش (رندر ' + info.experts + ' ردیف کارشناس): ' + elapsed + 'ms؛ ' + info.teams + ' تیم؛ ' + info.cards + ' کارت خلاصه');
  } catch (e) {
    issues.push('سناریوی گزارش با ۵۰۰ کاربر کامل نشد: ' + e.message.split('\n')[0]);
  }
  if (errors.length) issues.push(...Array.from(new Set(errors)));
  record('admin', vp, 'reports-500-users-3000-attempts', issues);
  await context.close();
}

async function loginAs(page, username, password) {
  await page.waitForSelector('#loginForm', { state: 'visible', timeout: 20000 });
  await page.waitForFunction(() => typeof window.onLoginSubmit === 'function' && document.readyState !== 'loading', null, { timeout: 30000 });
  let loggedIn = false;
  for (let attempt = 1; attempt <= 2 && !loggedIn; attempt++) {
    await page.fill('#loginUsername', username);
    await page.fill('#loginPassword', password);
    await page.click('#loginBtn');
    try {
      await page.waitForFunction(() => {
        const s = document.querySelector('#loginScreen');
        const a = document.querySelector('#appShell');
        return s && s.hidden && a && !a.hidden;
      }, null, { timeout: 12000 });
      loggedIn = true;
    } catch (e) {
      if (attempt === 2) throw new Error('ورود انجام نشد: ' + e.message.split('\n')[0]);
      await page.waitForTimeout(300);
    }
  }
  try {
    await page.waitForFunction(() => {
      const g = document.querySelector('#homeGreet');
      return g && /سلام،/.test(g.textContent || '') && !document.querySelector('#nextTasks .sk');
    }, null, { timeout: 20000 });
  } catch (e) {
    throw new Error('بارگذاری خانه بعد از ورود کامل نشد: ' + e.message.split('\n')[0]);
  }
  await page.waitForTimeout(130);
}

async function newAuditContext(browser, vp) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    locale: 'fa-IR'
  });
  await context.addInitScript(() => {
    try { if (!localStorage.getItem('academy-theme')) localStorage.setItem('academy-theme', 'light'); } catch (e) { /* بی‌اهمیت */ }
  });
  await context.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await context.route('https://fonts.gstatic.com/**', (route) => route.abort());
  return context;
}

/* مرحله ۴: باز و بسته شدن منوی کناری در دسکتاپ، گرفتن فضای آزادشده و ماندگاری پس از رفرش */
async function clickSidebarAndWait(page, selector, wantCollapsed, label) {
  let lastErr = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    await page.click(selector);
    try {
      await page.waitForFunction(
        (want) => document.documentElement.classList.contains('sidebar-collapsed') === want,
        wantCollapsed,
        { timeout: 5000 }
      );
      return;
    } catch (e) {
      lastErr = e;
      await page.waitForTimeout(300);
    }
  }
  throw new Error(label + ': ' + lastErr.message.split('\n')[0]);
}

async function runSidebarTest(browser, vp) {
  // localStorage روی file:// در Chromium پایدار نیست؛ این سناریو روی سرور محلی HTTP اجرا می‌شود.
  const html = readFileSync(join(root, 'docs', 'ui-preview.html'));
  const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const sidebarUrl = `http://127.0.0.1:${server.address().port}/ui-preview.html`;
  const context = await newAuditContext(browser, vp);
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push('خطای کنسول: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('خطای اسکریپت: ' + e.message));
  const issues = [];
  let persistIssues = [];
  let reopenIssues = [];
  let s0 = null;
  try {
    await page.goto(sidebarUrl, { waitUntil: 'load' });
    await loginAs(page, 'hadi', 'Admin@123');
    const readState = () => page.evaluate(() => {
      const sb = document.querySelector('#appSidebar');
      const toggle = document.querySelector('#sideToggleBtn');
      const mc = document.querySelector('.main-col');
      const main = document.querySelector('main');
      return {
        collapsed: document.documentElement.classList.contains('sidebar-collapsed'),
        sidebarVisible: !!(sb && getComputedStyle(sb).display !== 'none' && sb.getBoundingClientRect().width > 0),
        toggleVisible: !!(toggle && toggle.getBoundingClientRect().width > 0),
        expanded: toggle ? toggle.getAttribute('aria-expanded') : null,
        label: toggle ? (toggle.getAttribute('aria-label') || '') : '',
        mainColWidth: mc ? Math.round(mc.getBoundingClientRect().width) : 0,
        stored: localStorage.getItem('academy-sidebar'),
        overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
      };
    });
    s0 = await readState();
    if (!s0.sidebarVisible) issues.push('منوی کناری در ابتدای دسکتاپ باز نیست');
    if (!s0.toggleVisible) issues.push('دکمه باز/بسته منوی کناری در دسکتاپ دیده نمی‌شود');
    if (s0.expanded !== 'true') issues.push('aria-expanded اولیه دکمه منو true نیست: ' + s0.expanded);
    if (s0.label !== 'بستن منوی کناری') issues.push('برچسب دکمه منو در حالت باز درست نیست: ' + s0.label);
    if (s0.stored === 'collapsed') issues.push('وضعیت اولیه localStorage باید باز باشد');

    await clickSidebarAndWait(page, '#sideToggleBtn', true, 'بستن با دکمه نوار بالا');
    await page.waitForTimeout(80);
    const s1 = await readState();
    if (s1.sidebarVisible) issues.push('بعد از زدن دکمه، منوی کناری بسته نشد');
    if (s1.expanded !== 'false') issues.push('aria-expanded بعد از بستن false نیست: ' + s1.expanded);
    if (s1.label !== 'باز کردن منوی کناری') issues.push('برچسب دکمه منو در حالت بسته درست نیست: ' + s1.label);
    if (s1.stored !== 'collapsed') issues.push('وضعیت بسته در localStorage ذخیره نشد: ' + s1.stored);
    if (s1.mainColWidth < s0.mainColWidth + 220) {
      issues.push('محتوا فضای آزادشده سایدبار را نگرفت: ' + s0.mainColWidth + ' → ' + s1.mainColWidth);
    }
    if (s1.overflowX) issues.push('بعد از بستن سایدبار اسکرول افقی ایجاد شد');
    const collapsedAudit = await page.evaluate(auditPage);
    if (collapsedAudit.length) issues.push(...collapsedAudit.map((x) => 'در حالت بسته سایدبار: ' + x));

    await clickSidebarAndWait(page, '#sideToggleBtn', false, 'باز کردن دوباره با دکمه نوار بالا');
    await page.waitForTimeout(80);
    const s2 = await readState();
    if (!s2.sidebarVisible || s2.stored !== 'open' || s2.expanded !== 'true') {
      issues.push('باز کردن دوباره منو یا ذخیره آن درست نیست (stored=' + s2.stored + ', expanded=' + s2.expanded + ')');
    }
    if (s2.mainColWidth > s1.mainColWidth - 220) {
      issues.push('بعد از باز کردن سایدبار عرض ستون اصلی کم نشد: ' + s1.mainColWidth + ' → ' + s2.mainColWidth);
    }

    await clickSidebarAndWait(page, '#sideCloseBtn', true, 'بستن با دکمه داخل سایدبار');
    await page.waitForTimeout(80);
    const s3 = await readState();
    if (s3.sidebarVisible || s3.stored !== 'collapsed') issues.push('دکمه بستن داخل سایدبار منو را نبست یا در localStorage ذخیره نکرد');

    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => {
      const shell = document.querySelector('#appShell');
      const login = document.querySelector('#loginScreen');
      return (shell && !shell.hidden) || (login && !login.hidden);
    }, null, { timeout: 20000 });
    await page.waitForTimeout(150);
    const beforeLogin = await page.evaluate(() => ({
      collapsed: document.documentElement.classList.contains('sidebar-collapsed'),
      stored: localStorage.getItem('academy-sidebar'),
      appOpen: !document.querySelector('#appShell').hidden
    }));
    if (!beforeLogin.collapsed) persistIssues.push('بعد از رفرش، حالت بسته روی html برنگشت');
    if (beforeLogin.stored !== 'collapsed') persistIssues.push('localStorage بعد از رفرش عوض شد: ' + beforeLogin.stored);
    if (!beforeLogin.appOpen) await loginAs(page, 'hadi', 'Admin@123');
    else await page.waitForFunction(() => {
      const a = document.querySelector('#appShell');
      const g = document.querySelector('#homeGreet');
      return a && !a.hidden && g && /سلام،/.test(g.textContent || '') && !document.querySelector('#nextTasks .sk');
    }, null, { timeout: 20000 });
    const s4 = await readState();
    if (s4.sidebarVisible) persistIssues.push('بعد از رفرش و ورود دوباره، منوی کناری بسته نماند');
    if (s4.expanded !== 'false') persistIssues.push('aria-expanded بعد از رفرش false نیست: ' + s4.expanded);
    if (s4.stored !== 'collapsed') persistIssues.push('localStorage بعد از رفرش عوض شد: ' + s4.stored);
    if (s4.mainColWidth < s0.mainColWidth + 220) persistIssues.push('بعد از رفرش محتوا فضای سایدبار بسته را نگرفت');

    await clickSidebarAndWait(page, '#sideToggleBtn', false, 'باز کردن منو بعد از رفرش');
    await page.waitForTimeout(80);
    const s5 = await readState();
    if (!s5.sidebarVisible || s5.stored !== 'open' || s5.expanded !== 'true') {
      reopenIssues.push('باز کردن منو بعد از رفرش درست نشد');
    }
  } catch (e) {
    issues.push('سناریوی سایدبار کامل نشد: ' + e.message.split('\n')[0]);
    try {
      await page.screenshot({ path: join(OUT_DIR, `${vp.width}-admin-sidebar-error.png`), fullPage: true });
    } catch (e2) { /* بی‌اهمیت */ }
  }
  record('admin', vp, 'sidebar-toggle-close-expand', issues);
  record('admin', vp, 'sidebar-state-persists-refresh', persistIssues);
  record('admin', vp, 'sidebar-reopen-after-refresh', reopenIssues);
  if (errors.length) record('admin', vp, 'sidebar-console', Array.from(new Set(errors)));
  await context.close();
  await new Promise((resolve) => server.close(resolve));
}

/* مرحله ۴: بررسی چیدمان دسکتاپ در ۱۲۸۰، ۱۴۴۰ و 1920 (از جمله ۱۴۴۰ که سناریوی کامل نقش‌ها آن را ندارد) */
async function runDesktopLayoutAudit(browser, width) {
  const vp = { width, height: width >= 1920 ? 1080 : 900 };
  const context = await newAuditContext(browser, vp);
  await context.addInitScript(() => {
    try { localStorage.removeItem('academy-sidebar'); } catch (e) { /* بی‌اهمیت */ }
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push('خطای کنسول: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('خطای اسکریپت: ' + e.message));
  try {
    await page.goto(PREVIEW_URL, { waitUntil: 'load' });
    await loginAs(page, 'hadi', 'Admin@123');
    await snap(page, 'admin', vp, 'layout-home');

    await goView(page, 'library');
    await page.waitForFunction(() => document.querySelectorAll('#libraryTeams .team-card').length > 0);
    await page.waitForTimeout(100);
    await snap(page, 'admin', vp, 'layout-library');
    const card = page.locator('#libraryTeams .team-card[data-team="account"]');
    if (await card.count()) await card.click(); else await page.locator('#libraryTeams .team-card').first().click();
    await waitIdle(page);
    await waitLibraryItems(page);
    await snap(page, 'admin', vp, 'layout-library-team');

    await goView(page, 'reports');
    await page.waitForFunction(() => {
      const v = document.querySelector('#view-reports');
      return v && !v.hidden && !v.querySelector('.sk') && document.querySelector('#reportsBody').children.length > 0;
    });
    await snap(page, 'admin', vp, 'layout-reports');

    await goView(page, 'admin');
    await page.waitForFunction(() => {
      const v = document.querySelector('#view-admin');
      return v && !v.hidden && !document.querySelector('#admin-quizzes .sk') && document.querySelector('#adminQuizList').children.length > 0;
    });
    await snap(page, 'admin', vp, 'layout-admin-quizzes');
    await page.locator('#adminTabs [data-tab="users"]').click();
    await waitIdle(page);
    await page.waitForFunction(() => document.querySelector('#adminUserList').children.length > 0);
    await page.waitForTimeout(100);
    await snap(page, 'admin', vp, 'layout-admin-users');
  } catch (e) {
    record('admin', vp, 'layout-audit', ['سناریوی بررسی چیدمان کامل نشد: ' + e.message.split('\n')[0]]);
  }
  if (errors.length) record('admin', vp, 'layout-console', Array.from(new Set(errors)));
  await context.close();
}

/* مرحله ۴: متاهای iOS، آیکون‌ها و manifest — روی سرور محلی HTTP تا manifest با start_url مطلق بررسی شود */
async function runPwaCheck(browser) {
  const vp = { width: 390, height: 844 };
  const html = readFileSync(join(root, 'docs', 'ui-preview.html'));
  const server = createServer((req, res) => {
    if (req.url === '/' || req.url.startsWith('/ui-preview.html')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
    locale: 'fa-IR'
  });
  await context.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await context.route('https://fonts.gstatic.com/**', (route) => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push('خطای کنسول: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('خطای اسکریپت: ' + e.message));
  const issues = [];
  const parseIssues = [];
  const pngSize = (href) => {
    const m = /^data:image\/png;base64,(.+)$/.exec(href || '');
    if (!m) return null;
    const buf = Buffer.from(m[1], 'base64');
    if (buf.length < 24 || buf.slice(1, 4).toString('ascii') !== 'PNG') return null;
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  };
  try {
    await page.goto(`http://127.0.0.1:${port}/ui-preview.html`, { waitUntil: 'load' });
    await page.waitForSelector('#loginForm', { state: 'visible', timeout: 20000 });
    await page.waitForTimeout(150);
    const data = await page.evaluate(() => {
      const metas = {};
      document.querySelectorAll('meta[name]').forEach((el) => { metas[el.name] = el.content; });
      return {
        metas,
        title: document.title,
        lang: document.documentElement.lang,
        dir: document.documentElement.dir,
        icons: Array.from(document.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]')).map((l) => ({
          rel: l.getAttribute('rel'), sizes: l.getAttribute('sizes'), href: l.getAttribute('href')
        })),
        manifestHref: (document.querySelector('link[rel="manifest"]') || {}).href || ''
      };
    });
    if (data.metas['apple-mobile-web-app-capable'] !== 'yes') issues.push('متای apple-mobile-web-app-capable روی yes نیست');
    if (data.metas['mobile-web-app-capable'] !== 'yes') issues.push('متای mobile-web-app-capable روی yes نیست');
    if (!data.metas['apple-mobile-web-app-status-bar-style']) issues.push('متای apple-mobile-web-app-status-bar-style خالی است');
    if (data.metas['apple-mobile-web-app-title'] !== 'آکادمی یادگیری شرکا') issues.push('عنوان کوتاه iOS درست نیست: ' + data.metas['apple-mobile-web-app-title']);
    if (data.metas['application-name'] !== 'آکادمی یادگیری شرکا') issues.push('application-name درست نیست');
    if (data.metas['theme-color'] !== '#ffc700') issues.push('theme-color با رنگ تم اصلی یکی نیست: ' + data.metas['theme-color']);
    if (!/آکادمی یادگیری شرکا/.test(data.title) || !/شرکای بیمه بازار/.test(data.title)) issues.push('عنوان صفحه نام «آکادمی یادگیری شرکا | شرکای بیمه بازار» را ندارد: ' + data.title);
    if ((data.metas['apple-mobile-web-app-title'] || '').indexOf('آکادمی یادگیری شرکا') === -1) issues.push('عنوان کوتاه iOS با نام جدید یکسان نیست');
    if (data.lang !== 'fa' || data.dir !== 'rtl') issues.push('زبان/جهت صفحه فارسی راست‌به‌چپ نیست');

    const fav = data.icons.find((i) => i.rel === 'icon');
    if (!fav) issues.push('favicon وجود ندارد');
    else {
      const sz = pngSize(fav.href);
      if (!sz || sz.w !== 64 || sz.h !== 64 || fav.sizes !== '64x64') issues.push('favicon 64×64 معتبر نیست');
    }
    for (const s of [120, 152, 167, 180]) {
      const icon = data.icons.find((i) => i.rel === 'apple-touch-icon' && i.sizes === `${s}x${s}`);
      if (!icon) { issues.push(`آیکون لمسی ${s}×${s} وجود ندارد`); continue; }
      const sz = pngSize(icon.href);
      if (!sz || sz.w !== s || sz.h !== s) issues.push(`اندازه واقعی آیکون لمسی ${s}×${s} با اندازه اعلام‌شده یکی نیست`);
    }

    if (!/^blob:/.test(data.manifestHref) && !/^data:application\/manifest\+json/.test(data.manifestHref)) {
      issues.push('لینک manifest به داده معتبر اشاره نمی‌کند: ' + data.manifestHref.slice(0, 40));
    }
    const cdp = await context.newCDPSession(page);
    let parsed = null;
    try {
      parsed = await cdp.send('Page.getAppManifest');
    } catch (e) {
      parseIssues.push('خواندن manifest از Chrome ممکن نشد: ' + e.message.split('\n')[0]);
    }
    if (parsed) {
      const errs = (parsed.errors || []).map((x) => (x.message || '').trim()).filter(Boolean);
      if (errs.length) parseIssues.push('خطاهای manifest در Chrome: ' + errs.join(' | '));
      let m = null;
      try { m = JSON.parse(parsed.data || '{}'); } catch (e) { parseIssues.push('JSON مانیفست قابل خواندن نیست'); }
      if (m) {
        if (m.name !== 'آکادمی یادگیری شرکا' || m.short_name !== 'آکادمی یادگیری شرکا') parseIssues.push('نام/نام کوتاه manifest درست نیست');
        if (!/آکادمی یادگیری شرکا/.test(m.description || '') || !/شرکای بیمه بازار/.test(m.description || '')) parseIssues.push('توضیح manifest نام جدید را ندارد');
        if (m.display !== 'standalone') parseIssues.push('display در manifest برابر standalone نیست: ' + m.display);
        if (m.theme_color !== '#ffc700') parseIssues.push('theme_color در manifest درست نیست: ' + m.theme_color);
        if (m.dir !== 'rtl' || m.lang !== 'fa') parseIssues.push('زبان/جهت manifest درست نیست');
        if (!/^http:\/\/127\.0\.0\.1:\d+\/ui-preview\.html$/.test(m.start_url || '')) parseIssues.push('start_url مطلق/هم‌مبدأ نیست: ' + m.start_url);
        if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(m.scope || '')) parseIssues.push('scope هم‌مبدأ نیست: ' + m.scope);
        const icons = Array.isArray(m.icons) ? m.icons : [];
        for (const s of [192, 512]) {
          const icon = icons.find((i) => i.sizes === `${s}x${s}`);
          if (!icon) { parseIssues.push(`آیکون manifest با اندازه ${s}×${s} نیست`); continue; }
          const sz = pngSize(icon.src);
          if (!sz || sz.w !== s || sz.h !== s) parseIssues.push(`اندازه واقعی آیکون manifest ${s}×${s} درست نیست`);
          if (icon.type !== 'image/png') parseIssues.push(`نوع آیکون ${s}×${s} image/png نیست`);
        }
        const icon512 = icons.find((i) => i.sizes === '512x512');
        if (!icon512 || !/maskable/.test(icon512.purpose || '')) parseIssues.push('آیکون ۵۱۲×۵۱۲ قابلیت maskable ندارد');
      }
    }
  } catch (e) {
    issues.push('سناریوی PWA کامل نشد: ' + e.message.split('\n')[0]);
  }
  record('mobile', vp, 'pwa-ios-meta-icons', issues);
  record('mobile', vp, 'pwa-manifest-standalone', parseIssues);
  if (errors.length) record('mobile', vp, 'pwa-console', Array.from(new Set(errors)));
  await context.close();
  await new Promise((resolve) => server.close(resolve));
}

/* ---------- مرحله ۷: جریان کامل بخش دیده‌نشده درس برای کارشناس ---------- */
async function runGapLearnerFlow(browser) {
  const vp = { name: '1280', width: 1280, height: 900 };
  const context = await newAuditContext(browser, vp);
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('dialog', (dialog) => dialog.accept());
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push('خطای کنسول: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('خطای اسکریپت: ' + e.message));
  const lockIssues = [];
  const reviewIssues = [];
  const openIssues = [];
  const unlockIssues = [];
  try {
    await page.goto(PREVIEW_URL, { waitUntil: 'load' });
    await loginAs(page, 'sara', 'Learner@123');

    // کارت بخش‌های دیده‌نشده در خانه
    await page.waitForFunction(() => {
      const c = document.querySelector('#homeGapsCard');
      return c && !c.hidden && document.querySelectorAll('#homeGaps .gap-card').length === 1;
    });
    const homeGap = await page.evaluate(() => {
      const c = document.querySelector('#homeGaps .gap-card');
      return { text: c.textContent || '', btn: (c.querySelector('[data-action="gap-open"]') || {}).textContent || '' };
    });
    if (!/معرفی محصولات شرکای بیمه بازار\.pdf/.test(homeGap.text) || !/بخش/.test(homeGap.text)) lockIssues.push('نام فایل و بخش در کارت خانه نیست');
    if (!/این بخش را ببین|رفتن به بخش/.test(homeGap.btn)) lockIssues.push('دکمه رفتن به بخش در کارت خانه نیست');
    await snap(page, 'learner', vp, 'gaps-home');

    // قفل آزمون همان درس در صفحه آزمون
    await goView(page, 'progress');
    await page.waitForFunction(() => !!document.querySelector('#quizList [data-action="start-quiz"][data-id="i-acc-product"]'));
    const progressGapIssues = [];
    if (!(await page.locator('#progressGapsCard').isVisible())) progressGapIssues.push('کارت بخش دیده‌نشده در پیشرفت من دیده نشد');
    if ((await page.locator('#progressGaps [data-action="gap-open"]').count()) < 1) progressGapIssues.push('دکمه رفتن به بخش در پیشرفت من نیست');
    record('learner', vp, 'gaps-progress', progressGapIssues);
    await snap(page, 'learner', vp, 'gaps-progress');

    await page.locator('#quizList [data-action="start-quiz"][data-id="i-acc-product"]').click();
    await page.waitForFunction(() => {
      const o = document.querySelector('#quizOverlay');
      return o && o.classList.contains('open') && !!document.querySelector('#quizBody .state-error');
    });
    const lockText = await page.locator('#quizBody .state-error').innerText();
    if (!/آزمون معرفی محصولات/.test(lockText)) lockIssues.push('پیام قفل نام درس را نمی‌گوید');
    if (!/بخش/.test(lockText) || !/رفتن به بخش/.test(lockText)) lockIssues.push('پیام قفل بخش یا کار لازم را روشن نمی‌گوید');
    await snap(page, 'learner', vp, 'gaps-quiz-locked');
    await page.locator('#quizCloseBtn').click();
    await page.waitForFunction(() => !document.querySelector('#quizOverlay').classList.contains('open'));
    record('learner', vp, 'gaps-quiz-lock-message', lockIssues);

    // باز کردن بخش دارای منبع از کارت پیشرفت: قفل باز می‌شود
    await page.locator('#progressGaps [data-action="gap-open"]').first().click();
    await page.waitForFunction(() => document.querySelector('#gapModal').classList.contains('open'));
    const modalSeedText = await page.locator('#gapModalBody').innerText();
    if (/معرفی محصولات شرکای بیمه بازار\.pdf/.test(modalSeedText) === false || /بخش/.test(modalSeedText) === false) openIssues.push('راهنمای بخش نام فایل/بخش را نشان نمی‌دهد');
    if (!/دیده شد/.test(modalSeedText)) openIssues.push('بعد از باز کردن بخش، وضعیت دیده‌شده در راهنما نیست');
    await snap(page, 'learner', vp, 'gaps-open-modal');
    await page.locator('#gapModalCloseBtn').click();
    await page.waitForFunction(() => !document.querySelector('#gapModal').classList.contains('open'));
    await page.waitForFunction(() => document.querySelectorAll('#progressGaps .gap-card').length === 0);
    await goView(page, 'home');
    await page.waitForFunction(() => document.querySelector('#homeGapsCard').hidden);

    // پاسخ غلط به همه سوال‌های آزمون: دو سوال بدون منبع و یک سوال با منبع
    await goView(page, 'progress');
    await page.waitForFunction(() => !!document.querySelector('#quizList [data-action="start-quiz"][data-id="i-acc-product"]'));
    await page.locator('#quizList [data-action="start-quiz"][data-id="i-acc-product"]').click();
    await page.waitForFunction(() => {
      const o = document.querySelector('#quizOverlay');
      return o && o.classList.contains('open') && !!document.querySelector('#quizBody .q-card');
    });
    // ترتیب سوال‌ها و گزینه‌ها تصادفی است؛ برای پاسخ غلط، گزینه‌ای را می‌زنیم که متن پاسخ درست درس نیست.
    const accProductCorrect = {
      'برای معرفی درست محصول، اول باید چه چیزی را بدانید؟': 'شرایط و پوشش هر محصول',
      'مناسب‌ترین زمان معرفی بیمه تکمیلی به مشتری تازه چیست؟': 'پس از شناخت نیاز او',
      'کدام مورد از ارکان یک معرفی خوب است؟': 'استفاده از زبان ساده و مثال'
    };
    for (let i = 0; i < 3; i++) {
      const qt = (await page.locator('#quizBody .q-card h4').innerText()).trim();
      const correct = accProductCorrect[qt];
      const wrongIdx = await page.evaluate((want) => {
        const opts = Array.from(document.querySelectorAll('#quizBody .opt-card'));
        return opts.findIndex((o) => ((o.querySelector('.opt-text') || {}).textContent || '').trim() !== want);
      }, correct || '');
      if (wrongIdx < 0) throw new Error('گزینه غلط برای سوال پیدا نشد: ' + qt);
      await page.locator('#quizBody .opt-card').nth(wrongIdx).click();
      if (i < 2) await page.locator('#quizFoot [data-qact="next"]').click();
      else await page.locator('#quizFoot [data-qact="submit"]').click();
    }
    await page.waitForFunction(() => document.querySelectorAll('#quizBody .review-item.bad').length === 3 && document.querySelectorAll('#quizBody .gap-card').length === 3);
    const review = await page.evaluate(() => ({
      gaps: document.querySelectorAll('#quizBody .gap-card').length,
      pending: document.querySelectorAll('#quizBody .gap-card .pill.warn').length,
      sourceCards: Array.from(document.querySelectorAll('#quizBody .gap-card')).filter((c) => /این بخش را ببین/.test(c.textContent || '')).length,
      noSourceCards: Array.from(document.querySelectorAll('#quizBody .gap-card')).filter((c) => /راهنمای بخش موجود نیست/.test(c.textContent || '')).length,
      retry: document.querySelectorAll('#quizBody [data-qact="retry"]').length,
      body: document.querySelector('#quizBody').textContent || ''
    }));
    if (review.gaps !== 3 || review.pending !== 3) reviewIssues.push('برای هر پاسخ غلط کارت «این بخش را ببین» ساخته نشد: ' + review.gaps);
    if (review.sourceCards < 1) reviewIssues.push('کارت سوال دارای منبع با دکمه «این بخش را ببین» نیست');
    if (review.noSourceCards !== 2) reviewIssues.push('پیام روشن «راهنمای بخش موجود نیست» برای سوال بدون منبع کامل نیست: ' + review.noSourceCards);
    if (!/معرفی محصولات شرکای بیمه بازار\.pdf/.test(review.body) || !/بخش/.test(review.body)) reviewIssues.push('نام فایل و بخش روی کارت مرور پاسخ نیست');
    if (review.retry !== 0) reviewIssues.push('دکمه تلاش دوباره با وجود بخش دیده‌نشده فعال است');
    if (!/برای تلاش دوباره در این درس/.test(review.body)) reviewIssues.push('پیام بسته بودن تلاش دوباره دیده نشد');
    await snap(page, 'learner', vp, 'gaps-quiz-review');
    record('learner', vp, 'gaps-quiz-wrong-answer', reviewIssues);

    // باز کردن کارت دارای منبع: وضعیت همان کارت «دیده شد» می‌شود و بخش نمایش داده می‌شود
    const sourceCard = page.locator('#quizBody .gap-card').filter({ hasText: 'معرفی محصولات شرکای بیمه بازار.pdf' }).first();
    await sourceCard.locator('[data-action="gap-open"]').click();
    await page.waitForFunction(() => document.querySelector('#gapModal').classList.contains('open'));
    const sourceModalText = await page.locator('#gapModalBody').innerText();
    if (!/معرفی محصولات شرکای بیمه بازار\.pdf/.test(sourceModalText) || !/بخش/.test(sourceModalText)) openIssues.push('راهنمای بخش دارای منبع نام فایل/بخش را نشان نمی‌دهد');
    if (!/دیده شد/.test(sourceModalText)) openIssues.push('باز کردن بخش دارای منبع وضعیت را دیده‌شده نکرد');
    await snap(page, 'learner', vp, 'gaps-quiz-open-source');
    await page.locator('#gapModalCloseBtn').click();
    await page.waitForFunction(() => !document.querySelector('#gapModal').classList.contains('open'));
    await page.waitForFunction(() => document.querySelectorAll('#quizBody .gap-card .pill.warn').length === 2);
    if ((await page.locator('#quizBody [data-qact="retry"]').count()) !== 0) unlockIssues.push('با وجود دو بخش دیده‌نشده، تلاش دوباره فعال شد');

    // سوال‌های بدون منبع: باز کردن فایل، سپس «دیدم؛ علامت زدن به عنوان دیده‌شده»
    let sawNoSourceModal = false;
    for (let k = 0; k < 3; k++) {
      const pendingBtn = page.locator('#quizBody .gap-card:has(.pill.warn) [data-action="gap-open"]');
      if (!(await pendingBtn.count())) break;
      await pendingBtn.first().click();
      await page.waitForFunction(() => document.querySelector('#gapModal').classList.contains('open'));
      const mark = page.locator('#gapModalBody [data-action="gap-mark"]');
      if (await mark.count()) {
        if (!sawNoSourceModal) {
          const t = await page.locator('#gapModalBody').innerText();
          if (!/راهنمای بخش موجود نیست/.test(t)) openIssues.push('پیام نبود راهنمای بخش در پنجره سوال بدون منبع نیست');
          if (!/دیدم؛ علامت زدن به عنوان دیده‌شده/.test(t)) openIssues.push('دکمه علامت دیده‌شده برای سوال بدون منبع نیست');
          sawNoSourceModal = true;
          await snap(page, 'learner', vp, 'gaps-no-source-modal');
        }
        await mark.click();
        await page.waitForFunction(() => !document.querySelector('#gapModal').classList.contains('open'));
      } else {
        await page.locator('#gapModalCloseBtn').click();
        await page.waitForFunction(() => !document.querySelector('#gapModal').classList.contains('open'));
      }
    }
    if (!sawNoSourceModal) openIssues.push('جریان سوال بدون منبع اجرا نشد');
    row: {
      await page.waitForFunction(() => document.querySelectorAll('#quizBody .gap-card .pill.warn').length === 0 && !!document.querySelector('#quizBody [data-qact="retry"]'));
      if (!/دیده شد/.test(await page.locator('#quizBody').innerText())) unlockIssues.push('وضعیت دیده‌شده روی کارت‌های مرور پاسخ نیامد');
      await snap(page, 'learner', vp, 'gaps-quiz-unlocked');
    }
    record('learner', vp, 'gaps-open-section', openIssues);

    // بستن آزمون و شروع دوباره همان آزمون: حالا باز است
    await page.locator('#quizCloseBtn').click();
    await page.waitForFunction(() => !document.querySelector('#quizOverlay').classList.contains('open'));
    await waitIdle(page);
    await page.waitForFunction(() => {
      const g = document.querySelector('#progressGaps');
      return !!g && /اخیراً دیده‌شده/.test(g.textContent || '') && document.querySelectorAll('#progressGaps .list-card').length >= 1;
    });
    await goView(page, 'progress');
    await page.waitForFunction(() => !!document.querySelector('#quizList [data-action="start-quiz"][data-id="i-acc-product"]'));
    await page.locator('#quizList [data-action="start-quiz"][data-id="i-acc-product"]').click();
    await page.waitForFunction(() => {
      const o = document.querySelector('#quizOverlay');
      return o && o.classList.contains('open') && !!document.querySelector('#quizBody .q-card');
    });
    await snap(page, 'learner', vp, 'gaps-quiz-reopened');
    await page.locator('#quizCloseBtn').click();
    await page.waitForFunction(() => !document.querySelector('#quizOverlay').classList.contains('open'));
    record('learner', vp, 'gaps-quiz-unlocked', unlockIssues);
  } catch (e) {
    record('learner', vp, 'gaps-learner-flow', ['سناریوی بخش دیده‌نشده کامل نشد: ' + e.message.split('\n').slice(0, 5).join(' | ')]);
    try { await page.screenshot({ path: join(OUT_DIR, '1280-learner-gaps-error.png'), fullPage: true }); } catch (e2) { /* بی‌اهمیت */ }
  }
  if (errors.length) record('learner', vp, 'gaps-console', Array.from(new Set(errors)));
  await context.close();
}

/* ---------- مرحله ۷: نمای مدیر و مدیر تیم برای بخش‌های دیده‌نشده ---------- */
async function runGapAdminFlow(browser) {
  const vp = { name: '1280', width: 1280, height: 900 };
  const context = await newAuditContext(browser, vp);
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('dialog', (dialog) => dialog.accept());
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push('خطای کنسول: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('خطای اسکریپت: ' + e.message));
  const filterIssues = [];
  const resolveIssues = [];
  try {
    await page.goto(PREVIEW_URL, { waitUntil: 'load' });
    await loginAs(page, 'hadi', 'Admin@123');
    await goView(page, 'reports');
    await page.waitForFunction(() => {
      const c = document.querySelector('#reportsGapsCard');
      const g = document.querySelector('#reportsGaps');
      return c && !c.hidden && g && !g.querySelector('.sk') && document.querySelectorAll('#reportsGaps .gap-list .list-card').length > 0;
    });
    const pendingBefore = await page.locator('#reportsGapsCount').innerText();
    await snap(page, 'admin', vp, 'gaps-admin-reports');

    // فیلتر در انتظار دیدن: فقط موارد در انتظار
    await page.locator('#reportsGaps [data-action="gap-filter"][data-status="pending"]').click();
    await page.waitForFunction(() => {
      const g = document.querySelector('#reportsGaps');
      return g && !g.querySelector('.sk') && document.querySelectorAll('#reportsGaps .gap-list .list-card').length > 0 && !document.querySelector('#reportsGaps .gap-list .pill.ok');
    });
    await snap(page, 'admin', vp, 'gaps-admin-pending');
    const firstResolve = page.locator('#reportsGaps [data-action="gap-resolve"]').first();
    const gapId = await firstResolve.getAttribute('data-id');
    if (!gapId) filterIssues.push('شناسه مورد برای دیده‌شده کردن دستی نیست');
    await firstResolve.click();
    await page.waitForFunction((id) => !document.querySelector('#reportsGaps [data-gap-row="' + id + '"]'), gapId);
    await page.waitForFunction(() => { const g = document.querySelector('#reportsGaps'); return g && !g.querySelector('.sk'); });
    const pendingAfter = await page.locator('#reportsGapsCount').innerText();
    if (pendingAfter === pendingBefore) resolveIssues.push('شمارش موارد در انتظار بعد از دیده‌شده کردن دستی کم نشد');

    // فیلتر دیده‌شده: مورد با نام مدیر ثبت شده است
    await page.locator('#reportsGaps [data-action="gap-filter"][data-status="viewed"]').click();
    await page.waitForFunction((id) => {
      const g = document.querySelector('#reportsGaps');
      return g && !g.querySelector('.sk') && !!document.querySelector('#reportsGaps [data-gap-row="' + id + '"]');
    }, gapId);
    const rowText = await page.locator(`#reportsGaps [data-gap-row="${gapId}"]`).innerText();
    if (!/هادی آقایی/.test(rowText)) resolveIssues.push('نام مدیر ثبت‌کننده روی مورد دیده‌شده نیست');
    if (!/دیده شد/.test(rowText)) resolveIssues.push('وضعیت دیده‌شده روی مورد نیست');
    await snap(page, 'admin', vp, 'gaps-admin-resolved');
    record('admin', vp, 'gaps-admin-filter', filterIssues);
    record('admin', vp, 'gaps-admin-resolve', resolveIssues);
  } catch (e) {
    record('admin', vp, 'gaps-admin-flow', ['سناریوی نمای مدیر کامل نشد: ' + e.message.split('\n')[0]]);
    try { await page.screenshot({ path: join(OUT_DIR, '1280-admin-gaps-error.png'), fullPage: true }); } catch (e2) { /* بی‌اهمیت */ }
  }
  if (errors.length) record('admin', vp, 'gaps-admin-console', Array.from(new Set(errors)));
  await context.close();

  // مدیر تیم: فقط تیم‌های خودش، بدون دکمه دیده‌شده کردن دستی
  const contextM = await newAuditContext(browser, vp);
  const pageM = await contextM.newPage();
  pageM.setDefaultTimeout(20000);
  const managerIssues = [];
  try {
    await pageM.goto(PREVIEW_URL, { waitUntil: 'load' });
    await loginAs(pageM, 'maryam', 'Manager@123');
    await goView(pageM, 'reports');
    await pageM.waitForFunction(() => {
      const c = document.querySelector('#reportsGapsCard');
      const g = document.querySelector('#reportsGaps');
      return c && !c.hidden && g && !g.querySelector('.sk') && document.querySelectorAll('#reportsGaps .gap-list .list-card').length > 0;
    });
    const mgr = await pageM.evaluate(() => {
      const txt = (document.querySelector('#reportsGaps') || {}).textContent || '';
      return {
        resolveBtns: document.querySelectorAll('#reportsGaps [data-action="gap-resolve"]').length,
        hasAccount: /Account/.test(txt), hasMlm: /MLM/.test(txt),
        hasBnpl: /BNPL/.test(txt), hasTele: /Tele Sales/.test(txt)
      };
    });
    if (mgr.resolveBtns !== 0) managerIssues.push('مدیر تیم دکمه دیده‌شده کردن دستی دارد');
    if (!mgr.hasAccount || !mgr.hasMlm) managerIssues.push('تیم‌های مدیر تیم در نمای موارد نیست');
    if (mgr.hasBnpl || mgr.hasTele) managerIssues.push('موارد تیم‌های دیگر برای مدیر تیم دیده شد');
    await pageM.locator('#reportsGaps [data-action="gap-filter"][data-status="pending"]').click();
    await pageM.waitForFunction(() => { const g = document.querySelector('#reportsGaps'); return g && !g.querySelector('.sk') && document.querySelectorAll('#reportsGaps .gap-list .list-card').length > 0; });
    await snap(pageM, 'team_manager', vp, 'gaps-manager-reports');
    record('team_manager', vp, 'gaps-manager-view', managerIssues);
  } catch (e) {
    record('team_manager', vp, 'gaps-manager-view', ['سناریوی نمای مدیر تیم کامل نشد: ' + e.message.split('\n')[0]]);
  }
  await contextM.close();
}

/* ---------- بودجه عملکرد: تعداد رفت‌وبرگشت‌های سرور در هر صفحه (مرحله ۸) ---------- */
async function resetPerf(page) {
  await page.evaluate(() => { window.__academyPerf = { calls: 0, log: [] }; });
}
async function perfSnapshot(page) {
  return page.evaluate(() => ({ calls: window.__academyPerf ? window.__academyPerf.calls : -1, log: (window.__academyPerf && window.__academyPerf.log) ? window.__academyPerf.log.slice() : [] }));
}

async function runStage9Checks(browser) {
  const vp = { name: '1280', width: 1280, height: 900 };
  /* ---------- کارشناس: زنگ پیام، خواندن پیام و آزمون کلی ---------- */
  const ctx = await newAuditContext(browser, vp);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('dialog', (d) => d.accept());
  const errors = [];
  page.on('pageerror', (e) => errors.push('خطای اسکریپت: ' + e.message));
  const issues = [];
  try {
    await page.goto(PREVIEW_URL, { waitUntil: 'load' });
    await page.waitForFunction(() => typeof window.onLoginSubmit === 'function');
    await loginAs(page, 'sara', 'Learner@123');
    await page.waitForFunction(() => !!document.querySelector('#homeGlobalExams .list-card'));
    if (!(await page.locator('#homeGlobalExamsCard').isVisible())) issues.push('کارت آزمون‌های کلی در خانه دیده نمی‌شود');
    if (!(await page.locator('#notifBadge').isVisible())) issues.push('نشان پیام نخوانده در زنگ دیده نمی‌شود');
    const chunkForLearner = await page.evaluate(() => ({ loaded: !!window.__adminChunkLoaded, loadAdmin: typeof window.loadAdmin }));
    if (chunkForLearner.loaded || chunkForLearner.loadAdmin !== 'undefined') issues.push('بسته مدیریت برای کارشناس بارگذاری شد');
    await page.locator('#notifBtn').click();
    await page.waitForFunction(() => document.querySelector('#notifModal.open') && document.querySelectorAll('#notifList .notif-item').length >= 1);
    const beforeUnread = await page.locator('#notifList .notif-item.unread').count();
    if (!beforeUnread) issues.push('پیام نمونه به عنوان نخوانده نمایش داده نشد');
    await page.locator('#notifList [data-action="notif-read"]').first().click();
    await page.waitForFunction(() => !document.querySelector('#notifList .notif-item.unread') || document.querySelectorAll('#notifList .notif-item.unread').length < 1);
    await page.locator('#notifMarkAllBtn').click();
    await page.waitForFunction(() => !document.querySelector('#notifBadge').offsetParent || document.querySelector('#notifBadge').hidden);
    await page.locator('#notifCloseBtn').click();
    await page.waitForFunction(() => !document.querySelector('#notifModal').classList.contains('open'));

    // شروع آزمون کلی از خانه و ثبت پاسخ درست (ترتیب سوال و گزینه تصادفی است؛ پاسخ درست را از متن سوال پیدا می‌کنیم)
    const globalCorrect = {
      'در تماس اول با مشتری جدید، بهترین شروع چیست؟': 'معرفی کوتاه خود و گفتن دلیل تماس',
      'وقتی مشتری می‌گوید فعلاً وقت ندارد، چه کاری درست است؟': 'تعیین زمان تماس بعدی'
    };
    await page.locator('#homeGlobalExams [data-action="start-global-exam"]').first().click();
    await page.waitForFunction(() => document.querySelector('#quizOverlay.open') && document.querySelectorAll('#quizBody .opt-card').length >= 2);
    for (let qi = 0; qi < 2; qi++) {
      const qt = (await page.locator('#quizBody .q-card h4').innerText()).trim();
      const want = globalCorrect[qt];
      const idx = await page.evaluate((w) => Array.from(document.querySelectorAll('#quizBody .opt-card')).findIndex((o) => ((o.querySelector('.opt-text') || {}).textContent || '').trim() === w), want || '');
      if (idx < 0) throw new Error('گزینه درست برای سوال آزمون کلی پیدا نشد: ' + qt);
      await page.locator('#quizBody .opt-card').nth(idx).click();
      await page.waitForFunction((v) => { const i = document.querySelector('#quizBody .opt-card input[value="' + v + '"]'); return i && i.checked; }, idx);
      if (qi === 0) {
        await page.locator('#quizFoot [data-qact="next"]').click();
        await page.waitForFunction(() => document.querySelectorAll('#quizBody .opt-card').length >= 2);
      } else {
        await page.locator('#quizFoot [data-qact="submit"]').click();
      }
    }
    await page.waitForFunction(() => document.querySelector('.result-card') && /۱۰۰/.test(document.querySelector('.result-card .val').textContent || ''));
    await page.locator('#quizBody [data-qact="close"]').click();
    await page.waitForFunction(() => !document.querySelector('#quizOverlay').classList.contains('open'));
    await snap(page, 'learner', vp, 'stage9-global-exam');
  } catch (e) {
    issues.push('سناریوی مرحله ۹ کارشناس کامل نشد: ' + e.message.split('\n')[0]);
  }
  if (errors.length) issues.push(...errors);
  record('learner', vp, 'stage9-notifications-global-exam', issues);
  await ctx.close();

  /* ---------- مدیر: آزمون کلی، تاریخچه، پیام‌ها و بررسی تیم ---------- */
  const ctxA = await newAuditContext(browser, vp);
  const pageA = await ctxA.newPage();
  pageA.setDefaultTimeout(20000);
  pageA.on('dialog', (d) => d.accept());
  const aIssues = [];
  try {
    await pageA.goto(PREVIEW_URL, { waitUntil: 'load' });
    await pageA.waitForFunction(() => typeof window.onLoginSubmit === 'function');
    await loginAs(pageA, 'hadi', 'Admin@123');
    await goView(pageA, 'admin');
    await pageA.waitForFunction(() => !!document.querySelector('#adminQuizList .list-card, #adminQuizList .state'));
    const chunkForAdmin = await pageA.evaluate(() => ({ loaded: !!window.__adminChunkLoaded, loadAdmin: typeof window.loadAdmin }));
    if (!chunkForAdmin.loaded || chunkForAdmin.loadAdmin !== 'function') aIssues.push('بسته مدیریت برای مدیر بارگذاری نشد');
    if (!(await pageA.locator('#globalExamList .list-card').count())) aIssues.push('فهرست آزمون‌های کلی در پنل مدیریت خالی است');
    if (!(await pageA.locator('#geQuestions input').count())) aIssues.push('سوال‌های تأییدشده در فرم آزمون کلی نیامده‌اند');

    // ساخت آزمون کلی جدید از دو سؤال تأییدشده
    const beforeExams = await pageA.locator('#globalExamList .list-card').count();
    await pageA.fill('#geTitle', 'آزمون کلی تست مرورگر');
    await pageA.fill('#gePass', '70');
    await pageA.fill('#geStart', '2026-12-28T10:00');
    await pageA.fill('#geEnd', '2027-01-05T10:00');
    const qInputs = pageA.locator('#geQuestions input');
    await qInputs.nth(0).check();
    await qInputs.nth(1).check();
    await pageA.locator('#geSaveBtn').click();
    await pageA.waitForFunction((n) => document.querySelectorAll('#globalExamList .list-card').length > n, beforeExams);
    await pageA.waitForFunction(() => /آزمون کلی/.test(document.querySelector('#toast').textContent || ''));

    // تاریخچه آزمون‌ها و خروجی
    await pageA.locator('#histFilterBtn').click();
    await pageA.waitForFunction(() => document.querySelectorAll('#histSummary .stat').length >= 4);
    if (!(await pageA.locator('#histList .list-card').count())) aIssues.push('فهرست تاریخچه آزمون‌ها خالی است');
    await pageA.locator('#histExportBtn').click();
    await pageA.waitForFunction(() => document.querySelector('#exportModal.open') && document.querySelectorAll('#exportModalBody .export-link').length >= 2);
    await pageA.locator('#exportModalCloseBtn').click();
    await pageA.waitForFunction(() => !document.querySelector('#exportModal').classList.contains('open'));

    // ارسال پیام به کاربر مشخص
    await pageA.locator('#adminTabs [data-tab="users"]').click();
    await pageA.waitForFunction(() => document.querySelector('#adminUserList').children.length > 0);
    await pageA.fill('#notifTitle', 'پیام تست مرورگر');
    await pageA.fill('#notifBody', 'متن پیام آزمایشی برای کارشناس');
    await pageA.selectOption('#notifTarget', 'users');
    await pageA.fill('#notifRecipients', 'sara');
    await pageA.locator('#notifSendBtn').click();
    await pageA.waitForFunction(() => /پیام برای/.test(document.querySelector('#toast').textContent || ''));

    // بررسی تیم با هوش مصنوعی: درخواست در صف، پردازش شبیه‌سازی‌شده و نمایش نتیجه
    await pageA.locator('#adminTabs [data-tab="ai"]').click();
    await pageA.waitForFunction(() => !!document.querySelector('#aiReviewTeam option') && !!document.querySelector('#aiReviewResult'));
    await pageA.locator('#aiReviewStartBtn').click();
    await pageA.waitForFunction(() => /در صف|آماده|در حال بررسی/.test(document.querySelector('#aiReviewResult').textContent || ''));
    await pageA.evaluate(async () => {
      for (let i = 0; i < 12; i++) {
        const r = await callServer('runAiQueueNow');
        if (r && r.type === 'team_review') break;
      }
    });
    await pageA.locator('#aiReviewRefreshBtn').click();
    await pageA.waitForFunction(() => /نمره تیم/.test(document.querySelector('#aiReviewResult').textContent || ''));
    await snap(pageA, 'admin', vp, 'stage9-admin');
  } catch (e) {
    aIssues.push('سناریوی مرحله ۹ مدیر کامل نشد: ' + e.message.split('\n')[0]);
  }
  record('admin', vp, 'stage9-admin-global-history-notify-ai', aIssues);
  await ctxA.close();
}

async function runPerfBudget(browser) {
  const vp = { name: '1280', width: 1280, height: 900 };
  const issues = [];
  const timings = {};
  const limits = [];
  const checkStep = async (page, name, limit, fn) => {
    await resetPerf(page);
    const t0 = performance.now();
    await fn();
    timings[name] = Math.round(performance.now() - t0);
    const perf = await perfSnapshot(page);
    limits.push(name + '=' + perf.calls + ' (بودجه ≤ ' + limit + ')' + (perf.calls ? ' [' + perf.log.join(',') + ']' : ''));
    if (perf.calls > limit) issues.push(name + ': ' + perf.calls + ' تماس سرور، بودجه ' + limit + ' [' + perf.log.join(',') + ']');
  };

  // کارشناس: ورود، تب‌ها، کتابخانه و بازشدن دوباره صفحه
  const ctx = await newAuditContext(browser, vp);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('dialog', (d) => d.accept());
  try {
    await page.goto(PREVIEW_URL, { waitUntil: 'load' });
    await page.waitForFunction(() => typeof window.onLoginSubmit === 'function');
    await checkStep(page, 'learner-login-first-home', 1, async () => { await loginAs(page, 'sara', 'Learner@123'); });
    await checkStep(page, 'learner-progress-first', 1, async () => {
      await goView(page, 'progress');
      await page.waitForFunction(() => !!document.querySelector('#quizList .quiz-row'));
    });
    await checkStep(page, 'learner-home-cached', 0, async () => { await goView(page, 'home'); });
    await checkStep(page, 'learner-progress-cached', 0, async () => {
      await goView(page, 'progress');
      await page.waitForFunction(() => !!document.querySelector('#quizList .quiz-row'));
    });
    await checkStep(page, 'learner-library-open-team', 1, async () => {
      await goView(page, 'library');
      await page.locator('#libraryTeams [data-action="open-team"][data-team="account"]').click();
      await waitLibraryItems(page);
    });
    await checkStep(page, 'learner-library-reopen-cached', 0, async () => {
      await goView(page, 'home');
      await goView(page, 'library');
      await page.locator('#libraryTeams [data-action="open-team"][data-team="account"]').click();
      await waitLibraryItems(page);
    });
    await checkStep(page, 'learner-reload-boot-home', 1, async () => {
      await page.reload({ waitUntil: 'load' });
      await page.waitForFunction(() => {
        const a = document.querySelector('#appShell');
        const g = document.querySelector('#homeGreet');
        return a && !a.hidden && g && /سلام،/.test(g.textContent || '') && !document.querySelector('#nextTasks .sk');
      }, null, { timeout: 20000 });
      await page.waitForTimeout(140);
    });
  } catch (e) {
    issues.push('سناریوی بودجه کارشناس کامل نشد: ' + e.message.split('\n')[0]);
  }
  await ctx.close();

  // مدیر: گزارش‌ها و مدیریت با یک تماس در اولین بار و صفر در برگشت به تب
  const ctxA = await newAuditContext(browser, vp);
  const pageA = await ctxA.newPage();
  pageA.setDefaultTimeout(20000);
  pageA.on('dialog', (d) => d.accept());
  try {
    await pageA.goto(PREVIEW_URL, { waitUntil: 'load' });
    await pageA.waitForFunction(() => typeof window.onLoginSubmit === 'function');
    await loginAs(pageA, 'hadi', 'Admin@123');
    await checkStep(pageA, 'admin-reports-first', 1, async () => {
      await goView(pageA, 'reports');
      await pageA.waitForFunction(() => {
        const g = document.querySelector('#reportsGaps');
        return g && !g.querySelector('.sk') && !!document.querySelector('#reportsBody .rtable, #reportsBody .stat-grid');
      });
    });
    await checkStep(pageA, 'admin-reports-cached', 0, async () => {
      await goView(pageA, 'home');
      await goView(pageA, 'reports');
      await pageA.waitForFunction(() => !!document.querySelector('#reportsBody .rtable, #reportsBody .stat-grid'));
    });
    await checkStep(pageA, 'admin-panel-first', 1, async () => {
      await goView(pageA, 'admin');
      await pageA.waitForFunction(() => !!document.querySelector('#adminQuizList .list-card, #adminQuizList .state'));
    const chunkForAdmin = await pageA.evaluate(() => ({ loaded: !!window.__adminChunkLoaded, loadAdmin: typeof window.loadAdmin }));
    if (!chunkForAdmin.loaded || chunkForAdmin.loadAdmin !== 'function') aIssues.push('بسته مدیریت برای مدیر بارگذاری نشد');
    });
    await checkStep(pageA, 'admin-panel-cached', 0, async () => {
      await goView(pageA, 'home');
      await goView(pageA, 'admin');
      await pageA.waitForFunction(() => !!document.querySelector('#adminQuizList .list-card, #adminQuizList .state'));
    const chunkForAdmin = await pageA.evaluate(() => ({ loaded: !!window.__adminChunkLoaded, loadAdmin: typeof window.loadAdmin }));
    if (!chunkForAdmin.loaded || chunkForAdmin.loadAdmin !== 'function') aIssues.push('بسته مدیریت برای مدیر بارگذاری نشد');
    });
  } catch (e) {
    issues.push('سناریوی بودجه مدیر کامل نشد: ' + e.message.split('\n')[0]);
  }
  await ctxA.close();

  say('⏱ بودجه تماس سرور: ' + limits.join(' | '));
  say('⏱ زمان محلی گام‌های بودجه: ' + Object.keys(timings).map((k) => k + '=' + timings[k] + 'ms').join(' | '));
  record('admin', vp, 'perf-server-budget', issues);
}


/* ---------- مرحله ۱۱: فرم ورود، ادامه یادگیری، نام واقعی درس‌ها، وضعیت کارشناس، گزارش ثابت ---------- */
async function runStage11Checks(browser) {
  const vp = { name: '1280', width: 1280, height: 900 };
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    locale: 'fa-IR'
  });
  await context.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await context.route('https://fonts.gstatic.com/**', (route) => route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('dialog', (d) => d.accept());
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push('خطای کنسول: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('خطای اسکریپت: ' + e.message));

  try {
    await page.goto(PREVIEW_URL, { waitUntil: 'load' });
    await page.waitForSelector('#loginForm', { state: 'visible', timeout: 20000 });

    /* ۷) فرم ورود برای مدیر پسورد */
    const loginInfo = await page.evaluate(() => {
      const f = document.querySelector('#loginForm');
      const u = document.querySelector('#loginUsername');
      const p = document.querySelector('#loginPassword');
      const b = document.querySelector('#loginBtn');
      return {
        form: f ? f.tagName : '', name: f ? f.getAttribute('name') : '', method: f ? (f.getAttribute('method') || '').toLowerCase() : '',
        auto: f ? f.getAttribute('autocomplete') : '',
        uName: u ? u.getAttribute('name') : '', uAuto: u ? u.getAttribute('autocomplete') : '',
        pName: p ? p.getAttribute('name') : '', pAuto: p ? p.getAttribute('autocomplete') : '',
        bType: b ? b.getAttribute('type') : '', inForm: !!(b && f && f.contains(b))
      };
    });
    const loginIssues = [];
    if (loginInfo.form !== 'FORM' || loginInfo.name !== 'loginForm') loginIssues.push('تگ form واقعی با name="loginForm" نیست');
    if (loginInfo.method !== 'post') loginIssues.push('method فرم post نیست');
    if (loginInfo.uName !== 'username' || loginInfo.uAuto !== 'username') loginIssues.push('ورودی نام کاربری name/autocomplete درست ندارد');
    if (loginInfo.pName !== 'password' || loginInfo.pAuto !== 'current-password') loginIssues.push('ورودی پسورد name/autocomplete درست ندارد');
    if (loginInfo.bType !== 'submit' || !loginInfo.inForm) loginIssues.push('دکمه submit داخل فرم نیست');
    record('stage11', vp, 'login-form-password-manager', loginIssues);

    /* مدیر: نام واقعی در مسیر، ساخت مسیر با درس بی‌آزمون برای آزمون ادامه یادگیری */
    await loginAs(page, 'hadi', 'Admin@123');
    await page.evaluate(() => callServer('savePath', {
      teamKey: 'account',
      items: [
        { itemId: 'i-acc-extra1', title: '', required: true },
        { itemId: 'i-acc-welcome', title: '', required: true },
        { itemId: 'i-acc-product', title: '', required: true }
      ]
    }));
    await goView(page, 'admin');
    await page.waitForFunction(() => !!document.querySelector('#adminTabs [data-tab="paths"]'));
    await page.locator('#adminTabs [data-tab="paths"]').click();
    await page.waitForFunction(() => {
      const steps = document.querySelector('#pathSteps');
      return steps && /پرسش‌های متداول مشتریان\.pdf/.test(steps.textContent || '');
    });
    const adminPathText = await page.locator('#pathSteps').innerText();
    const adminPathIssues = [];
    if (!/پرسش‌های متداول مشتریان\.pdf/.test(adminPathText)) adminPathIssues.push('نام واقعی فایل در مسیر مدیر دیده نشد');
    if (/محتوای آموزشی/.test(adminPathText)) adminPathIssues.push('عبارت جایگزین «محتوای آموزشی» در مسیر مدیر مانده است');
    record('stage11', vp, 'admin-path-real-names', adminPathIssues);
    await snap(page, 'stage11', vp, 'admin-path-real-names');

    /* کارشناس: ادامه یادگیری باید openItem را اجرا کند و خطای openItem ندهد */
    await page.evaluate(() => logout());
    await page.waitForSelector('#loginForm', { state: 'visible' });
    await loginAs(page, 'sara', 'Learner@123');
    const nextText = await page.locator('#nextTasks').innerText();
    const homeIssues = [];
    if (!/پرسش‌های متداول مشتریان\.pdf/.test(nextText)) homeIssues.push('نام واقعی فایل در کارهای بعدی خانه نیست');
    if (/محتوای آموزشی/.test(nextText)) homeIssues.push('عبارت «محتوای آموزشی» در کارهای بعدی مانده است');
    record('stage11', vp, 'learner-real-lesson-names', homeIssues);

    const errBefore = errors.length;
    await page.evaluate(() => {
      window.__opened = [];
      window.open = function (u) { window.__opened.push(String(u)); return null; };
    });
    await page.locator('#continueBtn').click();
    await page.waitForFunction(() => Array.isArray(window.__opened) && window.__opened.length > 0, null, { timeout: 8000 });
    const opened = await page.evaluate(() => window.__opened.slice());
    const contIssues = [];
    if (!opened.some((u) => /^https:\/\/drive\.google\.com\/open\?id=i-acc-extra1/.test(u))) {
      contIssues.push('دکمه ادامه یادگیری لینک درایو درس را باز نکرد: ' + opened.join(', '));
    }
    if (errors.length > errBefore) contIssues.push('خطای اسکریپت در ادامه یادگیری: ' + errors.slice(errBefore).join(' | '));
    const toastErr = await page.evaluate(() => {
      const t = document.querySelector('#toast');
      return t && !t.hidden ? (t.textContent || '') : '';
    });
    if (/بارگذاری نشد|openItem/.test(toastErr)) contIssues.push('پیام خطای بارگذاری در ادامه یادگیری دیده شد: ' + toastErr);
    record('stage11', vp, 'learner-continue-open-item', contIssues);
    await snap(page, 'stage11', vp, 'learner-continue');

    /* کارشناس: وضعیت درس‌ها و تلاش‌ها در پیشرفت من */
    await goView(page, 'progress');
    await page.waitForFunction(() => document.querySelectorAll('#myProfileBody .learner-lesson').length > 0);
    const profileInfo = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('#myProfileBody .learner-lesson')];
      const map = {};
      rows.forEach((r) => { map[r.getAttribute('data-lesson-id')] = r.textContent || ''; });
      const welcome = document.querySelector('#myProfileBody .learner-lesson[data-lesson-id="i-acc-welcome"]');
      return { count: rows.length, map, welcomeText: welcome ? welcome.textContent : '', pill: welcome ? (welcome.querySelector('.pill') || {}).textContent || '' : '', chips: welcome ? welcome.querySelectorAll('.attempt-chip').length : 0 };
    });
    const profileIssues = [];
    if (profileInfo.count < 2) profileIssues.push('فهرست درس‌های کارشناس کامل نیست: ' + profileInfo.count);
    if (!/خوش‌آمدگویی و آشنایی با شرکای بیمه بازار\.pdf/.test(profileInfo.welcomeText)) profileIssues.push('نام واقعی درس در پیشرفت من نیست');
    if (!/تعداد تلاش: ۳/.test(profileInfo.welcomeText)) profileIssues.push('تعداد تلاش درس در پیشرفت من نیست');
    if (!/آخرین وضعیت: قبول/.test(profileInfo.welcomeText)) profileIssues.push('آخرین وضعیت درس در پیشرفت من نیست');
    if (!/بهترین نمره: ۱۰۰٪/.test(profileInfo.welcomeText)) profileIssues.push('بهترین نمره درس در پیشرفت من نیست');
    if (profileInfo.chips !== 3) profileIssues.push('نشان تلاش‌ها کامل نیست: ' + profileInfo.chips);
    if (!/قبول‌شده/.test(profileInfo.pill)) profileIssues.push('وضعیت درس قبول‌شده در پیشرفت من نیست');
    if (!/آخرین مشاهده:/.test(profileInfo.welcomeText)) profileIssues.push('آخرین مشاهده درس در پیشرفت من نیست');
    record('stage11', vp, 'learner-profile-lessons-attempts', profileIssues);
    await snap(page, 'stage11', vp, 'learner-profile-lessons');

    /* مدیر: گزارش ثابت با همان لینک و پیام اشتراک‌گذاری */
    await page.evaluate(() => logout());
    await page.waitForSelector('#loginForm', { state: 'visible' });
    await loginAs(page, 'hadi', 'Admin@123');
    await goView(page, 'reports');
    await page.waitForFunction(() => {
      const b = document.querySelector('#reportsBody');
      return b && !b.querySelector('.sk') && document.querySelectorAll('.expert-row').length > 0;
    });
    await page.locator('#exportBtn').click();
    await page.waitForFunction(() => document.querySelector('#exportModal').classList.contains('open') && !!document.querySelector('#exportModalBody .export-sheet-link'));
    const exp1 = await page.evaluate(() => ({
      href: (document.querySelector('#exportModalBody .export-sheet-link') || {}).getAttribute('href') || '',
      body: document.querySelector('#exportModalBody').textContent || '',
      shareOk: !!document.querySelector('#exportModalBody .export-share-ok')
    }));
    await page.locator('#exportModalCloseBtn').click();
    await page.waitForFunction(() => !document.querySelector('#exportModal').classList.contains('open'));
    await page.locator('#exportBtn').click();
    await page.waitForFunction(() => document.querySelector('#exportModal').classList.contains('open') && !!document.querySelector('#exportModalBody .export-sheet-link'));
    const exp2 = await page.evaluate(() => ({
      href: (document.querySelector('#exportModalBody .export-sheet-link') || {}).getAttribute('href') || '',
      body: document.querySelector('#exportModalBody').textContent || ''
    }));
    const expIssues = [];
    if (!/گزارش آکادمی/.test(exp1.body)) expIssues.push('نام گزارش ثابت در پنجره خروجی نیست');
    if (!/فایل ثابت/.test(exp1.body) || !/هر بار همین فایل/.test(exp1.body)) expIssues.push('پیام به‌روزرسانی فایل ثابت در پنجره خروجی نیست');
    if (!/هر کسی که لینک را دارد/.test(exp1.body)) expIssues.push('پیام اشتراک‌گذاری با لینک در پنجره خروجی نیست');
    if (!exp1.shareOk) expIssues.push('نشانه موفقیت اشتراک‌گذاری دیده نشد');
    if (!exp1.href || exp1.href !== exp2.href) expIssues.push('لینک گزارش در دو خروجی پشت‌سرهم یکسان نیست: ' + exp1.href + ' !== ' + exp2.href);
    record('stage11', vp, 'admin-export-fixed-shared', expIssues);
    await snap(page, 'stage11', vp, 'admin-export-fixed');
    await page.locator('#exportModalCloseBtn').click();
    await page.waitForFunction(() => !document.querySelector('#exportModal').classList.contains('open'));

    record('stage11', vp, 'no-console-script-errors', Array.from(new Set(errors)));
  } catch (e) {
    record('stage11', vp, 'stage11-flow', ['سناریوی مرحله ۱۱ کامل نشد: ' + String(e.message || e).split('\n')[0]]);
  }
  await context.close();
}

/* ---------- مرحله ۱۲: رتبه‌بندی، آزمون منصفانه، ضعف‌های تیمی و یادآوری خودکار ---------- */
async function runStage12Checks(browser) {
  const vp = { name: '1280', width: 1280, height: 900 };

  const ctx = await newAuditContext(browser, vp);
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.on('dialog', (d) => d.accept());
  const errors = [];
  page.on('pageerror', (e) => errors.push('خطای اسکریپت: ' + e.message));
  const leaderIssues = [];
  const gapsIssues = [];
  const settingsIssues = [];
  const reminderIssues = [];
  const learnerLeaderIssues = [];
  const timerIssues = [];
  const allowBackIssues = [];
  try {
    await page.goto(PREVIEW_URL, { waitUntil: 'load' });
    await loginAs(page, 'hadi', 'Admin@123');

    /* مدیر: جدول رتبه کارشناسان و تیم‌ها + فیلتر تیم */
    await goView(page, 'leaderboard');
    await page.waitForFunction(() => document.querySelectorAll('#leaderSummary .stat').length >= 4 && document.querySelectorAll('#leaderBoardBody .rtable').length >= 2);
    const lbA = await page.evaluate(() => ({
      filterVisible: (() => { const w = document.querySelector('#leaderFilterWrap'); return !!w && !w.hidden; })(),
      tables: Array.from(document.querySelectorAll('#leaderBoardBody .rtable')).map((t) => t.querySelectorAll('tbody tr').length),
      body: document.querySelector('#leaderBoardBody').textContent || ''
    }));
    if (!lbA.filterVisible) leaderIssues.push('فیلتر تیم برای مدیر دیده نمی‌شود');
    if (lbA.tables.length < 2) leaderIssues.push('جدول تیم‌ها و کارشناسان کامل نیست');
    if (!lbA.tables[0]) leaderIssues.push('جدول رتبه تیم‌ها خالی است');
    if ((lbA.tables[1] || 0) < 6) leaderIssues.push('جدول رتبه کارشناسان برای مدیر کامل نیست: ' + lbA.tables[1]);
    if (!/پیشرفت/.test(lbA.body) || !/میانگین نمره/.test(lbA.body)) leaderIssues.push('درصد پیشرفت و میانگین نمره در جدول نیست');
    await page.selectOption('#leaderTeam', 'mlm');
    await page.waitForFunction(() => {
      const t = document.querySelectorAll('#leaderBoardBody .rtable');
      if (t.length < 2) return false;
      const rows = Array.from(t[1].querySelectorAll('tbody tr'));
      return rows.length > 0 && rows.every((tr) => /MLM/.test(tr.textContent || ''));
    });
    const lbMlm = await page.evaluate(() => ({
      experts: document.querySelectorAll('#leaderBoardBody .rtable')[1].querySelectorAll('tbody tr').length,
      teams: document.querySelectorAll('#leaderBoardBody .rtable')[0].querySelectorAll('tbody tr').length
    }));
    if (!(lbMlm.experts < lbA.tables[1])) leaderIssues.push('فیلتر تیم تعداد کارشناسان را محدود نکرد');
    if (lbMlm.teams !== 1) leaderIssues.push('با فیلتر تیم، جدول تیم‌ها باید یک تیم نشان دهد: ' + lbMlm.teams);
    await snap(page, 'stage12', vp, 'leaderboard-admin');
    await page.selectOption('#leaderTeam', 'all');
    await page.waitForFunction(() => document.querySelectorAll('#leaderBoardBody .rtable')[1] && document.querySelectorAll('#leaderBoardBody .rtable')[1].querySelectorAll('tbody tr').length > 5);
    leaderIssues.push(...errors.splice(0));
    record('stage12', vp, 'leaderboard-admin-table-filter', leaderIssues);

    /* مدیر: صفحه ضعف‌های تیمی با جزئیات درس و کارشناس */
    await goView(page, 'gaps');
    await page.waitForFunction(() => document.querySelectorAll('#gapsSummary .stat').length >= 6 && document.querySelectorAll('#gapsLessonsCard details').length > 0 && document.querySelectorAll('#gapsExpertsCard details').length > 0);
    const gapsA = await page.evaluate(() => ({
      stats: document.querySelectorAll('#gapsSummary .stat').length,
      lessons: document.querySelectorAll('#gapsLessonsCard details').length,
      experts: document.querySelectorAll('#gapsExpertsCard details').length,
      teamRows: document.querySelectorAll('#gapsBody section.card .rtable tbody tr').length,
      body: document.querySelector('#gapsBody').textContent || ''
    }));
    if (gapsA.lessons < 1) gapsIssues.push('فهرست درس‌های ضعیف خالی است');
    if (gapsA.experts < 1) gapsIssues.push('فهرست کارشناسان نیازمند توجه خالی است');
    if (!/درس انجام‌نشده|نمره پایین|تلاش ناموفق/.test(gapsA.body)) gapsIssues.push('شاخص‌های ضعف (درس انجام‌نشده/نمره پایین/تلاش ناموفق) دیده نشد');
    await page.locator('#gapsLessonsCard details summary').first().click();
    await page.waitForFunction(() => {
      const d = document.querySelector('#gapsLessonsCard details');
      return d && d.open && d.querySelectorAll('.gap-detail .rtable tbody tr').length > 0;
    });
    await page.locator('#gapsExpertsCard details summary').first().click();
    await page.waitForFunction(() => {
      const d = document.querySelector('#gapsExpertsCard details');
      return d && d.open && d.querySelectorAll('.gap-detail .rtable tbody tr').length > 0;
    });
    const detailCounts = await page.evaluate(() => ({
      lessonRows: document.querySelectorAll('#gapsLessonsCard details[open] .gap-detail .rtable tbody tr').length,
      expertRows: document.querySelectorAll('#gapsExpertsCard details[open] .gap-detail .rtable tbody tr').length,
      detailText: (document.querySelector('#gapsLessonsCard details[open] .gap-detail') || {}).textContent || ''
    }));
    if (detailCounts.lessonRows < 1) gapsIssues.push('جزئیات کارشناسان هر درس باز نشد');
    if (detailCounts.expertRows < 1) gapsIssues.push('جزئیات درس‌های هر کارشناس باز نشد');
    if (!/شروع‌نشده|نصفه|قبول‌نشده/.test(detailCounts.detailText)) gapsIssues.push('وضعیت درس در جزئیات دیده نشد');
    await snap(page, 'stage12', vp, 'team-gaps-admin');
    await page.selectOption('#gapsTeamFilter', 'telesales');
    await page.waitForFunction(() => {
      const t = document.querySelector('#gapsBody section.card .rtable');
      const rows = t ? Array.from(t.querySelectorAll('tbody tr')) : [];
      return rows.length === 1 && /Tele Sales/.test(rows[0].textContent || '');
    });
    const gapsTele = await page.evaluate(() => {
      const t = document.querySelector('#gapsBody section.card .rtable');
      return { teamText: t ? t.textContent || '' : '', selected: document.querySelector('#gapsTeamFilter').value };
    });
    if (gapsTele.selected !== 'telesales') gapsIssues.push('فیلتر تیم در ضعف‌های تیمی اعمال نشد');
    if (/Account/.test(gapsTele.teamText)) gapsIssues.push('با فیلتر تیم، تیم دیگری در جدول ماند');
    await page.selectOption('#gapsTeamFilter', 'all');
    await page.waitForFunction(() => {
      const t = document.querySelector('#gapsBody section.card .rtable');
      return t && t.querySelectorAll('tbody tr').length >= 2;
    });
    gapsIssues.push(...errors.splice(0));
    record('stage12', vp, 'team-gaps-admin-details-filter', gapsIssues);

    /* مدیر: تنظیمات آزمون (زمان و قوانین) */
    await goView(page, 'admin');
    await page.locator('#adminTabs [data-tab="quizzes"]').click();
    await page.waitForFunction(() => !!document.querySelector('#examSettingsCard') && !document.querySelector('#examSettingsBadge').textContent.includes('—') && !document.querySelector('#adminQuizList .sk'));
    if (!(await page.locator('#examSettingsCard').isVisible())) settingsIssues.push('کارت تنظیمات آزمون دیده نمی‌شود');
    await page.fill('#examTimeLimit', '1');
    await page.uncheck('#examAllowBack');
    await page.click('#examSettingsSaveBtn');
    await page.waitForFunction(() => {
      const b = (document.querySelector('#examSettingsBadge') || {}).textContent || '';
      return /زمان ۱ دقیقه/.test(b) && /بدون بازگشت/.test(b);
    });
    await page.fill('#examTimeLimit', '10');
    await page.check('#examAllowBack');
    await page.check('#examShuffleQuestions');
    await page.check('#examShuffleOptions');
    await page.click('#examSettingsSaveBtn');
    await page.waitForFunction(() => {
      const b = (document.querySelector('#examSettingsBadge') || {}).textContent || '';
      return /زمان ۱۰ دقیقه/.test(b) && /بازگشت مجاز/.test(b) && /سوال تصادفی/.test(b) && /گزینه تصادفی/.test(b);
    });
    await snap(page, 'stage12', vp, 'exam-settings');
    settingsIssues.push(...errors.splice(0));
    record('stage12', vp, 'exam-settings-save-rules', settingsIssues);

    /* مدیر: یادآوری خودکار، اجرا، ضدتکرار و خاموش/روشن */
    await page.locator('#adminTabs [data-tab="ai"]').click();
    await page.waitForFunction(() => {
      const c = document.querySelector('#reminderCard');
      const b = (document.querySelector('#reminderTriggerBadge') || {}).textContent || '';
      return c && /فعال/.test(b) && document.querySelector('#reminderStatusLine').textContent !== '';
    });
    await page.click('#reminderRunBtn');
    await page.waitForFunction(() => document.querySelectorAll('#reminderHistoryList .list-card').length > 0);
    await page.waitForFunction(() => !document.querySelector('#reminderRunBtn').disabled);
    const hist1 = await page.locator('#reminderHistoryList .list-card').count();
    const histText = await page.locator('#reminderHistoryList').innerText();
    if (!/یادآوری درس/.test(histText)) reminderIssues.push('عنوان یادآوری درس در تاریخچه مدیر نیست');
    if (!/سلام /.test(histText)) reminderIssues.push('متن آماده یادآوری در تاریخچه نیست');
    if (!/شروع نکردی|نصفه|قبول نشدی/.test(histText)) reminderIssues.push('متن یادآوری وضعیت درس را نمی‌گوید');
    if (!/یادآوری درس/.test(histText) || !/درس/.test(histText)) reminderIssues.push('نام درس در متن یادآوری نیست');
    await page.evaluate(() => { const t = document.querySelector('#toast'); if (t) t.textContent = ''; });
    await page.click('#reminderRunBtn');
    await page.waitForFunction(() => /ضدتکرار|قبلاً/.test((document.querySelector('#toast') || {}).textContent || ''));
    await page.waitForTimeout(450);
    const hist2 = await page.locator('#reminderHistoryList .list-card').count();
    if (hist2 !== hist1) reminderIssues.push('اجرای دوم بدون تغییر داده یادآوری تکراری ساخت: ' + hist1 + ' → ' + hist2);
    await snap(page, 'stage12', vp, 'reminders-admin');
    await page.waitForFunction(() => !document.querySelector('#reminderRunBtn').disabled);
    await page.uncheck('#reminderEnabled');
    await page.click('#reminderSaveBtn');
    await page.waitForFunction(() => /خاموش/.test((document.querySelector('#toast') || {}).textContent || ''));
    await page.waitForFunction(() => !document.querySelector('#reminderRunBtn').disabled && !document.querySelector('#reminderEnabled').checked);
    await page.evaluate(() => { const m = document.querySelector('#reminderMsg'); if (m) { m.textContent = ''; m.hidden = true; } });
    await page.click('#reminderRunBtn');
    await page.waitForFunction(() => {
      const m = document.querySelector('#reminderMsg');
      return m && !m.hidden && /خاموش/.test(m.textContent || '');
    });
    await page.waitForFunction(() => !document.querySelector('#reminderSaveBtn').disabled);
    await page.check('#reminderEnabled');
    await page.click('#reminderSaveBtn');
    await page.waitForFunction(() => /روشن/.test((document.querySelector('#toast') || {}).textContent || ''));
    await page.waitForFunction(() => !document.querySelector('#reminderRunBtn').disabled && document.querySelector('#reminderEnabled').checked);
    reminderIssues.push(...errors.splice(0));
    record('stage12', vp, 'reminders-generate-antirepeat-toggle', reminderIssues);

    /* کارشناس: رتبه خودش و اطرافیان + یادآوری در نوتیفیکیشن + تایمر آزمون */
    await page.evaluate(() => logout());
    await page.waitForSelector('#loginForm', { state: 'visible' });
    await loginAs(page, 'sara', 'Learner@123');
    await goView(page, 'leaderboard');
    await page.waitForFunction(() => !!document.querySelector('#leaderMeStats') && document.querySelectorAll('#leaderMeStats .stat').length >= 4);
    const lbL = await page.evaluate(() => ({
      filterHidden: !!document.querySelector('#leaderFilterWrap') && document.querySelector('#leaderFilterWrap').hidden,
      rows: document.querySelectorAll('#leaderBoardBody .rtable tbody tr').length,
      hasMe: !!document.querySelector('#leaderBoardBody [data-me-row="1"]'),
      body: document.querySelector('#leaderBoardBody').textContent || '',
      meText: document.querySelector('#leaderMeStats').textContent || ''
    }));
    if (!lbL.meText || !/رتبه شما/.test(lbL.meText) || !/امتیاز شما/.test(lbL.meText)) learnerLeaderIssues.push('رتبه و امتیاز خود کارشناس دیده نشد');
    if (!lbL.filterHidden) learnerLeaderIssues.push('فیلتر تیم برای کارشناس نباید نمایش داده شود');
    if (!lbL.hasMe) learnerLeaderIssues.push('ردیف خود کارشناس در جدول مشخص نشد');
    if (lbL.rows < 1 || lbL.rows > 5) learnerLeaderIssues.push('کارشناس باید فقط رتبه خود و حداکثر ۴ نفر اطرافش را ببیند: ' + lbL.rows);
    if (!/شما/.test(lbL.body)) learnerLeaderIssues.push('برچسب «شما» در ردیف خود کارشناس نیست');
    await snap(page, 'stage12', vp, 'leaderboard-learner-window');
    learnerLeaderIssues.push(...errors.splice(0));
    record('stage12', vp, 'leaderboard-learner-window', learnerLeaderIssues);

    await page.locator('#notifBtn').click();
    await page.waitForFunction(() => document.querySelector('#notifModal.open') && document.querySelectorAll('#notifList .notif-item').length > 0);
    const notifText = await page.locator('#notifList').innerText();
    const notifIssues = [];
    if (!/یادآوری درس/.test(notifText)) notifIssues.push('یادآوری درس در نوتیفیکیشن کارشناس دیده نشد');
    const remItem = page.locator('#notifList .notif-item').filter({ hasText: 'یادآوری درس' }).first();
    if (!(await remItem.count())) {
      notifIssues.push('کارت یادآوری درس در فهرست پیام‌ها نیست');
    } else {
      const rtxt = await remItem.innerText();
      if (!/سلام /.test(rtxt) || !/درس /.test(rtxt)) notifIssues.push('متن یادآوری نام کارشناس/درس را نشان نمی‌دهد');
      const readBtn = remItem.locator('[data-action="notif-read"]');
      if (await readBtn.count()) {
        await readBtn.first().click();
        await page.waitForFunction(() => Array.from(document.querySelectorAll('#notifList .notif-item')).some((el) => /یادآوری درس/.test(el.textContent || '') && /خوانده‌شده/.test(el.textContent || '')));
      } else {
        notifIssues.push('دکمه خواندم برای یادآوری نیست');
      }
    }
    await snap(page, 'stage12', vp, 'reminders-learner-notification');
    await page.locator('#notifCloseBtn').click();
    await page.waitForFunction(() => !document.querySelector('#notifModal').classList.contains('open'));
    notifIssues.push(...errors.splice(0));
    record('stage12', vp, 'reminders-learner-visible-read', notifIssues);

    await goView(page, 'progress');
    await page.waitForFunction(() => !!document.querySelector('#quizList [data-action="start-quiz"][data-id="i-acc-welcome"]'));
    await page.locator('#quizList [data-action="start-quiz"][data-id="i-acc-welcome"]').click();
    await page.waitForFunction(() => document.querySelector('#quizOverlay.open') && !!document.querySelector('#quizBody .q-card'));
    const t1 = await page.evaluate(() => ({
      text: (document.querySelector('#quizTimerText') || {}).textContent || '',
      aria: (document.querySelector('#quizTimer') || {}).getAttribute ? document.querySelector('#quizTimer').getAttribute('aria-label') : '',
      prev: document.querySelectorAll('#quizFoot [data-qact="prev"]').length,
      prevDisabled: !!document.querySelector('#quizFoot [data-qact="prev"]') && document.querySelector('#quizFoot [data-qact="prev"]').disabled,
      next: document.querySelectorAll('#quizFoot [data-qact="next"]').length
    }));
    if (!/^[۰-۹]{2}:[۰-۹]{2}$/.test(t1.text) || t1.text === '۰۰:۰۰') timerIssues.push('زمان باقی‌مانده در ابتدای آزمون نمایش داده نشد: ' + t1.text);
    if (!/زمان باقی‌مانده/.test(t1.aria || '')) timerIssues.push('برچسب دسترس‌پذیری تایمر زمان باقی‌مانده نیست');
    if (!t1.prev || !t1.prevDisabled) timerIssues.push('دکمه قبلی در سوال اول باید باشد و غیرفعال باشد (بازگشت مجاز است)');
    if (!t1.next) timerIssues.push('ناوبری سوال بعدی دیده نشد');
    await page.waitForTimeout(1300);
    const t2 = await page.evaluate(() => (document.querySelector('#quizTimerText') || {}).textContent || '');
    if (t2 === t1.text) timerIssues.push('زمان باقی‌مانده کاهش نیافت: ' + t1.text + ' → ' + t2);
    await snap(page, 'stage12', vp, 'exam-countdown');
    await page.locator('#quizCloseBtn').click();
    await page.waitForFunction(() => !document.querySelector('#quizOverlay').classList.contains('open'));
    timerIssues.push(...errors.splice(0));
    record('stage12', vp, 'exam-timer-countdown-navigation', timerIssues);

    /* غیرفعال کردن بازگشت: دکمه قبلی نمایش داده نمی‌شود */
    await page.evaluate(() => logout());
    await page.waitForSelector('#loginForm', { state: 'visible' });
    await loginAs(page, 'hadi', 'Admin@123');
    await goView(page, 'admin');
    await page.locator('#adminTabs [data-tab="quizzes"]').click();
    await page.waitForFunction(() => !!document.querySelector('#examSettingsCard') && !document.querySelector('#adminQuizList .sk'));
    await page.uncheck('#examAllowBack');
    await page.click('#examSettingsSaveBtn');
    await page.waitForFunction(() => /بدون بازگشت/.test((document.querySelector('#examSettingsBadge') || {}).textContent || ''));
    await page.evaluate(() => logout());
    await page.waitForSelector('#loginForm', { state: 'visible' });
    await loginAs(page, 'sara', 'Learner@123');
    await goView(page, 'progress');
    await page.waitForFunction(() => !!document.querySelector('#quizList [data-action="start-quiz"][data-id="i-acc-welcome"]'));
    await page.locator('#quizList [data-action="start-quiz"][data-id="i-acc-welcome"]').click();
    await page.waitForFunction(() => document.querySelector('#quizOverlay.open') && !!document.querySelector('#quizBody .q-card'));
    const prevCount = await page.locator('#quizFoot [data-qact="prev"]').count();
    if (prevCount !== 0) allowBackIssues.push('با غیرفعال بودن بازگشت، دکمه قبلی هنوز نمایش داده می‌شود');
    await page.locator('#quizFoot [data-qact="next"]').click();
    await page.waitForFunction(() => document.querySelector('#quizBody .q-progress .meta') && /سوال ۲/.test(document.querySelector('#quizBody .q-progress .meta').textContent || ''));
    if ((await page.locator('#quizFoot [data-qact="prev"]').count()) !== 0) allowBackIssues.push('در سوال دوم هم با غیرفعال بودن بازگشت دکمه قبلی آمد');
    await page.locator('#quizCloseBtn').click();
    await page.waitForFunction(() => !document.querySelector('#quizOverlay').classList.contains('open'));
    await page.evaluate(() => logout());
    await page.waitForSelector('#loginForm', { state: 'visible' });
    await loginAs(page, 'hadi', 'Admin@123');
    await goView(page, 'admin');
    await page.locator('#adminTabs [data-tab="quizzes"]').click();
    await page.waitForFunction(() => !!document.querySelector('#examSettingsCard') && !document.querySelector('#adminQuizList .sk'));
    await page.check('#examAllowBack');
    await page.click('#examSettingsSaveBtn');
    await page.waitForFunction(() => /بازگشت مجاز/.test((document.querySelector('#examSettingsBadge') || {}).textContent || ''));
    allowBackIssues.push(...errors.splice(0));
    record('stage12', vp, 'exam-allowback-disabled', allowBackIssues);
  } catch (e) {
    record('stage12', vp, 'stage12-admin-learner-flow', ['سناریوی مرحله ۱۲ کامل نشد: ' + String(e && e.message || e).split('\n')[0]]);
    try { await page.screenshot({ path: join(OUT_DIR, '1280-stage12-flow-error.png'), fullPage: true }); } catch (e2) { /* بی‌اهمیت */ }
  }
  await ctx.close();

  /* کارشناس: ثبت خودکار پس از پایان زمان (با کوتاه‌سازی زمان در پیش‌نمایش) */
  const ctxT = await newAuditContext(browser, vp);
  const pageT = await ctxT.newPage();
  pageT.setDefaultTimeout(20000);
  pageT.on('dialog', (d) => d.accept());
  const tErrors = [];
  pageT.on('pageerror', (e) => tErrors.push('خطای اسکریپت: ' + e.message));
  const expiryIssues = [];
  try {
    await pageT.goto(PREVIEW_URL + '?mockExamSeconds=3', { waitUntil: 'load' });
    await loginAs(pageT, 'sara', 'Learner@123');
    await goView(pageT, 'progress');
    await pageT.waitForFunction(() => !!document.querySelector('#quizList [data-action="start-quiz"][data-id="i-acc-welcome"]'));
    await pageT.locator('#quizList [data-action="start-quiz"][data-id="i-acc-welcome"]').click();
    await pageT.waitForFunction(() => document.querySelector('#quizOverlay.open') && !!document.querySelector('#quizBody .q-card'));
    const initialTimer = await pageT.evaluate(() => (document.querySelector('#quizTimerText') || {}).textContent || '');
    if (!/^[۰-۹]{2}:[۰-۹]{2}$/.test(initialTimer) || initialTimer === '۰۰:۰۰') expiryIssues.push('زمان کوتاه آزمون نمایش داده نشد: ' + initialTimer);
    // بدون زدن دکمه ثبت، منتظر ثبت خودکار پس از پایان زمان می‌مانیم.
    await pageT.locator('#quizBody .opt-card').first().click();
    await pageT.waitForFunction(() => !!document.querySelector('#quizBody .result-card'), null, { timeout: 12000 });
    const autoRes = await pageT.evaluate(() => ({
      result: (document.querySelector('#quizBody .result-card') || {}).textContent || '',
      review: document.querySelectorAll('#quizBody .review-item').length,
      total: document.querySelectorAll('#quizBody .review-item').length
    }));
    if (!/آفرین|حدنصاب/.test(autoRes.result)) expiryIssues.push('صفحه نتیجه پس از ثبت خودکار نیامد');
    if (autoRes.review < 1) expiryIssues.push('مرور پاسخ‌ها پس از ثبت خودکار خالی است');
    await snap(pageT, 'stage12', vp, 'exam-auto-submit-expired');
  } catch (e) {
    expiryIssues.push('سناریوی ثبت خودکار آزمون کامل نشد: ' + String(e && e.message || e).split('\n')[0]);
    try { await pageT.screenshot({ path: join(OUT_DIR, '1280-stage12-expiry-error.png'), fullPage: true }); } catch (e2) { /* بی‌اهمیت */ }
  }
  expiryIssues.push(...tErrors);
  record('stage12', vp, 'exam-auto-submit-after-time', expiryIssues);
  await ctxT.close();

  /* مدیر تیم: فقط تیم‌های خودش را در رتبه‌بندی و ضعف‌های تیمی می‌بیند */
  const ctxM = await newAuditContext(browser, vp);
  const pageM = await ctxM.newPage();
  pageM.setDefaultTimeout(20000);
  pageM.on('dialog', (d) => d.accept());
  const mErrors = [];
  pageM.on('pageerror', (e) => mErrors.push('خطای اسکریپت: ' + e.message));
  const managerIssues = [];
  try {
    await pageM.goto(PREVIEW_URL, { waitUntil: 'load' });
    await loginAs(pageM, 'maryam', 'Manager@123');
    await goView(pageM, 'leaderboard');
    await pageM.waitForFunction(() => document.querySelectorAll('#leaderSummary .stat').length >= 4 && document.querySelectorAll('#leaderBoardBody .rtable').length >= 2);
    const mLeader = await pageM.evaluate(() => ({
      options: Array.from(document.querySelectorAll('#leaderTeam option')).map((o) => o.value),
      teams: Array.from(document.querySelectorAll('#leaderBoardBody .rtable')[0].querySelectorAll('tbody tr')).map((tr) => tr.textContent || '').join(' | '),
      rows: document.querySelectorAll('#leaderBoardBody .rtable')[1].querySelectorAll('tbody tr').length,
      filterVisible: (() => { const w = document.querySelector('#leaderFilterWrap'); return !!w && !w.hidden; })()
    }));
    if (!mLeader.filterVisible) managerIssues.push('فیلتر تیم برای مدیر تیم دیده نمی‌شود');
    if (mLeader.options.includes('bnpl') || mLeader.options.includes('telesales')) managerIssues.push('مدیر تیم تیم غیرمجاز در فیلتر رتبه‌بندی دید: ' + mLeader.options.join(','));
    if (!mLeader.rows) managerIssues.push('جدول رتبه کارشناسان برای مدیر تیم خالی است');
    if (/BNPL|Tele Sales/.test(mLeader.teams)) managerIssues.push('مدیر تیم تیم غیرمجاز در جدول رتبه دید');
    await goView(pageM, 'gaps');
    await pageM.waitForFunction(() => document.querySelectorAll('#gapsSummary .stat').length >= 6 && document.querySelectorAll('#gapsLessonsCard details').length > 0);
    const mGaps = await pageM.evaluate(() => ({
      options: Array.from(document.querySelectorAll('#gapsTeamFilter option')).map((o) => o.value),
      teams: Array.from(document.querySelectorAll('#gapsBody section.card .rtable')[0].querySelectorAll('tbody tr')).map((tr) => tr.textContent || '').join(' | '),
      teamRows: document.querySelectorAll('#gapsBody section.card .rtable')[0].querySelectorAll('tbody tr').length
    }));
    if (mGaps.options.includes('bnpl') || mGaps.options.includes('telesales')) managerIssues.push('مدیر تیم تیم غیرمجاز در فیلتر ضعف‌ها دید: ' + mGaps.options.join(','));
    if (mGaps.teamRows !== 2) managerIssues.push('مدیر تیم باید فقط ۲ تیم خودش را در ضعف‌ها ببیند: ' + mGaps.teamRows);
    if (/BNPL|Tele Sales/.test(mGaps.teams)) managerIssues.push('مدیر تیم تیم غیرمجاز در جدول ضعف‌ها دید');
    await snap(pageM, 'stage12', vp, 'manager-scope');
  } catch (e) {
    managerIssues.push('سناریوی مدیر تیم مرحله ۱۲ کامل نشد: ' + String(e && e.message || e).split('\n')[0]);
  }
  managerIssues.push(...mErrors);
  record('stage12', vp, 'manager-leaderboard-gaps-scope', managerIssues);
  await ctxM.close();
}

/* مرحله ۱۳: بررسی زبان طراحی — توکن‌ها، شبکه ۱۲ ستونه، مقیاس ۸تایی، کنتراست روشن/تاریک، فوکوس و hover */
function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function luminance(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return NaN;
  const c = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrastRatio(a, b) {
  const la = luminance(a);
  const lb = luminance(b);
  if (Number.isNaN(la) || Number.isNaN(lb)) return 0;
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}
async function runStage13Checks(browser) {
  const designs = [
    { name: '360', width: 360, height: 740 },
    { name: '768', width: 768, height: 1024 },
    { name: '1280', width: 1280, height: 900 }
  ];
  for (const vp of designs) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
      reducedMotion: 'no-preference',
      locale: 'fa-IR'
    });
    await context.addInitScript(() => {
      try { localStorage.setItem('academy-theme', 'light'); localStorage.removeItem('academy-sidebar'); } catch (e) { /* بی‌اهمیت */ }
    });
    await context.route('https://fonts.googleapis.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await context.route('https://fonts.gstatic.com/**', (route) => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push('خطای کنسول: ' + m.text()); });
    page.on('pageerror', (e) => errors.push('خطای اسکریپت: ' + e.message));
    const tokenIssues = [];
    const layoutIssues = [];
    const contrastIssues = [];
    const interactionIssues = [];
    try {
      await page.goto(PREVIEW_URL, { waitUntil: 'load' });
      await page.waitForSelector('#loginForm', { state: 'visible', timeout: 20000 });
      await page.waitForTimeout(150);
      await snap(page, 'stage13', vp, 'login');

      const readTokens = () => page.evaluate(() => {
        const cs = getComputedStyle(document.documentElement);
        const names = ['--c-brand', '--c-surface', '--c-text', '--c-muted', '--c-brand-strong', '--c-brand-soft', '--c-primary-ink', '--c-on-brand', '--c-border', '--space-1', '--space-2', '--space-3', '--r-sm', '--r-md', '--r-lg', '--shadow-sm', '--shadow-md'];
        const out = {};
        names.forEach((n) => { out[n] = cs.getPropertyValue(n).trim(); });
        return out;
      });
      const light = await readTokens();
      const show = await page.evaluate(() => {
        const shell = document.querySelector('.login-shell');
        const card = document.querySelector('.login-card');
        const btn = document.querySelector('#loginBtn');
        const showcase = document.querySelector('.login-showcase');
        const scs = getComputedStyle(shell);
        const ccs = getComputedStyle(card);
        const bcs = getComputedStyle(btn);
        const tracks = (scs.gridTemplateColumns || '').trim().split(/\s+/).filter(Boolean).length;
        return {
          shellTracks: tracks,
          showcaseDisplay: showcase ? getComputedStyle(showcase).display : 'none',
          cardPadTop: parseFloat(ccs.paddingTop),
          cardPadRight: parseFloat(ccs.paddingRight),
          btnBg: bcs.backgroundImage,
          btnColor: bcs.color,
          btnOutline: bcs.outlineStyle + ' ' + parseFloat(bcs.outlineWidth || '0'),
          shellShadow: scs.boxShadow,
          shellRadius: parseFloat(scs.borderTopLeftRadius),
          overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1
        };
      });
      if (light['--c-brand'].toLowerCase() !== '#ffc700') tokenIssues.push('توکن رنگ برند روشن زرد شرکای بیمه بازار نیست: ' + light['--c-brand']);
      if (light['--space-2'] !== '16px' || light['--space-3'] !== '24px' || light['--space-1'] !== '8px') tokenIssues.push('مقیاس فاصله‌ها هشتایی نیست: ' + [light['--space-1'], light['--space-2'], light['--space-3']].join(','));
      if (!light['--shadow-sm'] || !light['--shadow-md'] || !light['--r-lg']) tokenIssues.push('توکن سایه یا شعاع تعریف نشده است');
      if (show.shellTracks !== 12) tokenIssues.push('قاب ورود شبکه دوازده‌ستونه نیست: ' + show.shellTracks);
      if (!show.shellShadow || show.shellShadow === 'none') tokenIssues.push('قاب ورود سایه لایه‌ای ندارد');
      if (show.overflow) layoutIssues.push('صفحه ورود اسکرول افقی دارد');
      if (vp.width >= 960 && show.showcaseDisplay === 'none') layoutIssues.push('پنل برند در دسکتاپ دیده نمی‌شود');
      if (vp.width < 960 && show.showcaseDisplay !== 'none') layoutIssues.push('پنل برند در موبایل/تبلت باید پنهان باشد');
      if (show.cardPadTop % 8 !== 0 || show.cardPadRight % 8 !== 0) layoutIssues.push('فاصله داخلی کارت ورود مضرب ۸ نیست: ' + show.cardPadTop + '/' + show.cardPadRight);
      if (!/rgb\(255, 199, 0\)/.test(show.btnBg)) tokenIssues.push('دکمه اصلی از گرادیان زرد برند استفاده نمی‌کند: ' + show.btnBg);
      if (show.btnColor !== 'rgb(16, 24, 40)') tokenIssues.push('متن دکمه اصلی روی زرد تیره و خوانا نیست: ' + show.btnColor);

      // فوکوس واضح با کیبورد روی دکمه ورود
      for (let i = 0; i < 10; i++) {
        await page.keyboard.press('Tab');
        const id = await page.evaluate(() => document.activeElement && document.activeElement.id);
        if (id === 'loginBtn') break;
      }
      const focus = await page.evaluate(() => {
        const el = document.activeElement;
        const cs = el ? getComputedStyle(el) : null;
        return {
          id: el ? el.id : '',
          visible: el ? el.matches(':focus-visible') : false,
          style: cs ? cs.outlineStyle : '',
          width: cs ? parseFloat(cs.outlineWidth || '0') : 0,
          color: cs ? cs.outlineColor : ''
        };
      });
      if (focus.id !== 'loginBtn' || !focus.visible || focus.style === 'none' || focus.width < 2) {
        interactionIssues.push('حلقه فوکوس کیبورد روی دکمه ورود واضح نیست: ' + JSON.stringify(focus));
      }

      await loginAs(page, 'hadi', 'Admin@123');
      await snap(page, 'stage13', vp, 'home');
      const grid = await page.evaluate(() => {
        const count = (el) => {
          if (!el) return 0;
          const cs = getComputedStyle(el);
          if (cs.display === 'none' || cs.visibility === 'hidden') return 0;
          const gt = (cs.gridTemplateColumns || '').trim();
          return gt && gt !== 'none' ? gt.split(/\s+/).filter(Boolean).length : 0;
        };
        const firstRow = (sel) => {
          const el = document.querySelector(sel);
          if (!el || getComputedStyle(el).display === 'none') return 0;
          const kids = Array.from(el.children).filter((k) => {
            const r = k.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          });
          if (!kids.length) return 0;
          const top = Math.round(kids[0].getBoundingClientRect().top);
          return kids.filter((k) => Math.abs(k.getBoundingClientRect().top - top) < 2).length;
        };
        const view = document.querySelector('#view-home');
        const card = document.querySelector('#view-home .card');
        const stat = document.querySelector('#homeStats .stat');
        const teamEl = document.querySelector('#homeTeams');
        const teamVisible = !!(teamEl && getComputedStyle(teamEl).display !== 'none' && teamEl.getBoundingClientRect().width > 0);
        const statKids = Array.from(document.querySelectorAll('#homeStats .stat')).filter((k) => { const r = k.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
        const teamKids = teamVisible ? Array.from(teamEl.children).filter((k) => { const r = k.getBoundingClientRect(); return r.width > 0 && r.height > 0; }) : [];
        const topbar = document.querySelector('#topbar');
        const sidebar = document.querySelector('#appSidebar');
        const bottomNav = document.querySelector('#bottomNav');
        const vcs = getComputedStyle(view);
        const ccs = card ? getComputedStyle(card) : null;
        const scs = stat ? getComputedStyle(stat) : null;
        const sbcs = sidebar ? getComputedStyle(sidebar) : null;
        const bncs = bottomNav ? getComputedStyle(bottomNav) : null;
        return {
          viewTracks: count(view),
          statTracks: count(document.querySelector('#homeStats')),
          teamTracks: teamVisible ? count(teamEl) : 0,
          teamCount: teamKids.length,
          statCount: statKids.length,
          statRow: firstRow('#homeStats'),
          teamRow: teamVisible ? firstRow('#homeTeams') : 0,
          gap: parseFloat(vcs.gap || vcs.rowGap || '0'),
          cardPad: ccs ? parseFloat(ccs.paddingTop) : 0,
          cardShadow: ccs ? ccs.boxShadow : '',
          cardRadius: ccs ? parseFloat(ccs.borderTopLeftRadius) : 0,
          statPad: scs ? parseFloat(scs.paddingTop) : 0,
          topbarPad: parseFloat(getComputedStyle(topbar).paddingRight),
          viewWidth: Math.round(view.getBoundingClientRect().width),
          overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
          sidebarVisible: !!(sbcs && sbcs.display !== 'none' && sidebar.getBoundingClientRect().width > 0),
          bottomNavVisible: !!(bncs && bncs.display !== 'none' && bottomNav.getBoundingClientRect().height > 0),
          toggleVisible: !!document.querySelector('#sideToggleBtn') && document.querySelector('#sideToggleBtn').getBoundingClientRect().width > 0
        };
      });
      if (grid.viewTracks !== 12) layoutIssues.push('نمای خانه شبکه دوازده‌ستونه نیست: ' + grid.viewTracks);
      if (grid.statTracks !== 12) layoutIssues.push('شبکه کارت‌های آماری دوازده‌ستونه نیست: ' + grid.statTracks);
      if (grid.teamTracks && grid.teamTracks !== 12) layoutIssues.push('شبکه تیم‌ها دوازده‌ستونه نیست: ' + grid.teamTracks);
      if (grid.gap % 8 !== 0) layoutIssues.push('فاصله شبکه نمای خانه مضرب ۸ نیست: ' + grid.gap);
      if (grid.cardPad % 8 !== 0 || grid.statPad % 8 !== 0) layoutIssues.push('فاصله داخلی کارت‌ها مضرب ۸ نیست: ' + grid.cardPad + '/' + grid.statPad);
      if (grid.topbarPad % 8 !== 0) layoutIssues.push('فاصله افقی نوار بالا مضرب ۸ نیست: ' + grid.topbarPad);
      if (!grid.cardShadow || grid.cardShadow === 'none') layoutIssues.push('کارت‌ها سایه نرم ندارند');
      if (grid.overflow) layoutIssues.push('خانه اسکرول افقی دارد');
      if (vp.width >= 960) {
        if (!grid.sidebarVisible || !grid.toggleVisible) layoutIssues.push('سایدبار جمع‌شو در دسکتاپ دیده نمی‌شود');
        if (grid.bottomNavVisible) layoutIssues.push('ناوبری پایین در دسکتاپ نباید دیده شود');
      } else {
        if (grid.sidebarVisible) layoutIssues.push('سایدبار در موبایل/تبلت نباید دیده شود');
        if (!grid.bottomNavVisible) layoutIssues.push('ناوبری پایین در موبایل/تبلت دیده نمی‌شود');
      }
      if (vp.width >= 960) {
        if (grid.statRow !== Math.min(4, grid.statCount)) layoutIssues.push('کارت‌های آماری در دسکتاپ چهارتایی نیستند: ' + grid.statRow + ' از ' + grid.statCount);
        if (grid.teamCount && grid.teamRow !== Math.min(3, grid.teamCount)) layoutIssues.push('تیم‌ها در دسکتاپ سه‌تایی نیستند: ' + grid.teamRow + ' از ' + grid.teamCount);
      } else if (vp.width >= 640) {
        if (grid.statRow !== Math.min(4, grid.statCount)) layoutIssues.push('کارت‌های آماری در تبلت چهارتایی نیستند: ' + grid.statRow + ' از ' + grid.statCount);
        if (grid.teamCount && grid.teamRow !== Math.min(3, grid.teamCount)) layoutIssues.push('تیم‌ها در تبلت سه‌تایی نیستند: ' + grid.teamRow + ' از ' + grid.teamCount);
      } else if (grid.statRow > 2) {
        layoutIssues.push('کارت‌های آماری در موبایل حداکثر دوتایی نیستند: ' + grid.statRow);
      }

      // کنتراست حالت روشن
      const lightPairs = [
        ['متن اصلی روی سطح', light['--c-text'], light['--c-surface'], 7],
        ['متن فرعی روی سطح', light['--c-muted'], light['--c-surface'], 4.5],
        ['نوشته روی برند', light['--c-primary-ink'], light['--c-brand-soft'], 4.5],
        ['متن دکمه روی زرد', light['--c-on-brand'], light['--c-brand'], 4.5]
      ];
      for (const [label, fg, bg, min] of lightPairs) {
        const r = contrastRatio(fg, bg);
        if (r < min) contrastIssues.push(`کنتراست روشن — ${label}: ${r.toFixed(2)} کمتر از ${min}`);
      }

      // حالت تاریک: توکن‌ها عوض می‌شوند و کنتراست حفظ می‌شود
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await page.waitForTimeout(120);
      const dark = await readTokens();
      const darkCheck = await page.evaluate(() => {
        const b = document.querySelector('#view-home .btn-primary') || document.querySelector('#homeHero .btn');
        const cs = b ? getComputedStyle(b) : null;
        const body = getComputedStyle(document.body);
        return {
          bodyBg: body.backgroundColor,
          bodyColor: body.color,
          btnBg: cs ? cs.backgroundImage : '',
          btnColor: cs ? cs.color : '',
          showcaseBg: getComputedStyle(document.querySelector('.login-showcase')).backgroundImage
        };
      });
      if (dark['--c-brand'].toLowerCase() === light['--c-brand'].toLowerCase()) contrastIssues.push('حالت تاریک رنگ برند را عوض نمی‌کند');
      if (darkCheck.bodyBg === 'rgb(244, 246, 249)') contrastIssues.push('پس‌زمینه حالت تاریک عوض نشد');
      const darkPairs = [
        ['متن اصلی روی سطح', dark['--c-text'], dark['--c-surface'], 7],
        ['متن فرعی روی سطح', dark['--c-muted'], dark['--c-surface'], 4.5],
        ['نوشته روی برند', dark['--c-primary-ink'], dark['--c-brand-soft'], 4.5],
        ['متن دکمه روی زرد', dark['--c-on-brand'], dark['--c-brand'], 4.5]
      ];
      for (const [label, fg, bg, min] of darkPairs) {
        const r = contrastRatio(fg, bg);
        if (r < min) contrastIssues.push(`کنتراست تاریک — ${label}: ${r.toFixed(2)} کمتر از ${min}`);
      }
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
      await page.waitForTimeout(100);

      // hover واضح روی کارت تیم
      const card = page.locator('#homeTeams .team-card').first();
      if (await card.count()) {
        const before = await card.evaluate((el) => {
          const cs = getComputedStyle(el);
          return { border: cs.borderTopColor, shadow: cs.boxShadow, transform: cs.transform };
        });
        await card.hover();
        await page.waitForTimeout(320);
        const after = await card.evaluate((el) => {
          const cs = getComputedStyle(el);
          return { border: cs.borderTopColor, shadow: cs.boxShadow, transform: cs.transform };
        });
        if (before.border === after.border && before.shadow === after.shadow && before.transform === after.transform) {
          interactionIssues.push('hover روی کارت تیم هیچ تغییر واضحی ندارد');
        }
        await page.mouse.move(2, 2);
      }
    } catch (e) {
      layoutIssues.push('سناریوی طراحی مرحله ۱۳ کامل نشد: ' + String(e && e.message || e).split('\n')[0]);
    }
    tokenIssues.push(...errors);
    record('stage13', vp, 'design-tokens-brand', tokenIssues);
    record('stage13', vp, 'responsive-grid-spacing', layoutIssues);
    record('stage13', vp, 'contrast-light-dark', contrastIssues);
    record('stage13', vp, 'focus-hover', interactionIssues);
    await context.close();
  }
}

async function runStage14Checks(browser) {
  const designs = [
    { name: '360', width: 360, height: 740 },
    { name: '768', width: 768, height: 1024 },
    { name: '1280', width: 1280, height: 900 }
  ];
  const newAcademy = 'آکادمی یادگیری شرکا';
  const newOrg = 'شرکای بیمه بازار';
  const internalSheet = 'داده‌های آکادمی شوراکا';
  const hasOldOrg = (s) => /بیمه‌بازار/.test(String(s || '').split(newOrg).join('')) || /بیمه بازار/.test(String(s || '').split(newOrg).join(''));
  for (const vp of designs) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
      reducedMotion: 'no-preference',
      locale: 'fa-IR'
    });
    await context.addInitScript(() => {
      try { localStorage.setItem('academy-theme', 'light'); localStorage.removeItem('academy-sidebar'); } catch (e) { /* بی‌اهمیت */ }
    });
    await context.route('https://fonts.googleapis.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await context.route('https://fonts.gstatic.com/**', (route) => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push('خطای کنسول: ' + m.text()); });
    page.on('pageerror', (e) => errors.push('خطای اسکریپت: ' + e.message));
    const brandIssues = [];
    const docxIssues = [];
    try {
      await page.goto(PREVIEW_URL, { waitUntil: 'load' });
      await page.waitForSelector('#loginForm', { state: 'visible', timeout: 20000 });
      await page.waitForTimeout(150);
      await snap(page, 'stage14', vp, 'login');
      const login = await page.evaluate(() => {
        const txt = (sel) => { const el = document.querySelector(sel); return el ? String(el.textContent || '') : ''; };
        return {
          title: document.title,
          showcase: txt('.login-showcase'),
          brand: txt('.login-brand'),
          foot: txt('.ls-foot'),
          screen: txt('#loginScreen')
        };
      });
      if (login.title !== newAcademy + ' | ' + newOrg) brandIssues.push('عنوان صفحه ورود جدید نیست: ' + login.title);
      if (login.showcase.indexOf(newAcademy) === -1 || login.showcase.indexOf(newOrg) === -1) brandIssues.push('پنل برند صفحه ورود نام‌های جدید را ندارد');
      if (login.foot.trim() !== newAcademy + ' · ' + newOrg) brandIssues.push('فوتر صفحه ورود یکدست نیست: ' + login.foot.trim());
      if (login.brand.indexOf(newAcademy) === -1 || login.brand.indexOf(newOrg) === -1) brandIssues.push('برند کارت ورود نام‌های جدید را ندارد');
      if (hasOldOrg(login.screen)) brandIssues.push('نام قدیمی بیمه‌بازار در صفحه ورود دیده می‌شود');
      if (login.screen.indexOf('آکادمی شوراکا') !== -1) brandIssues.push('نام قدیمی آکادمی شوراکا در صفحه ورود دیده می‌شود');

      await loginAs(page, 'hadi', 'Admin@123');
      const home = await page.evaluate((sheetName) => {
        const txt = (sel) => { const el = document.querySelector(sel); return el ? String(el.textContent || '') : ''; };
        const body = String(document.body.innerText || '').split(sheetName).join('');
        const side = txt('#appSidebar .brand');
        const sub = txt('#pageSub');
        const foot = txt('.ls-foot');
        return { title: document.title, side, sub, foot, body };
      }, internalSheet);
      if (home.title !== newAcademy + ' | ' + newOrg) brandIssues.push('عنوان صفحه بعد از ورود جدید نیست: ' + home.title);
      if (home.side.indexOf(newAcademy) === -1 || home.side.indexOf(newOrg) === -1) brandIssues.push('برند سایدبار نام‌های جدید را ندارد: ' + home.side.replace(/\s+/g, ' ').trim());
      if (!home.sub.trim()) brandIssues.push('زیرعنوان خانه خالی است');
      if (home.sub.indexOf('آکادمی شوراکا') !== -1 || hasOldOrg(home.sub)) brandIssues.push('زیرعنوان خانه نام قدیمی دارد: ' + home.sub);
      if (home.foot.trim() !== newAcademy + ' · ' + newOrg) brandIssues.push('فوتر برند صفحه با صفحه ورود یکدست نیست');
      if (hasOldOrg(home.body)) brandIssues.push('نام قدیمی بیمه‌بازار در صفحه خانه دیده می‌شود');
      if (home.body.indexOf('آکادمی شوراکا') !== -1) brandIssues.push('نام قدیمی آکادمی شوراکا در صفحه خانه دیده می‌شود');
      await snap(page, 'stage14', vp, 'home');

      if (vp.width === 1280) {
        // docx در شبیه‌ساز پیش‌نمایش (فایل نمونه راهنمای ورود به حساب کاربری.docx در داده نمونه هست)
        const docx = await page.evaluate(async () => {
          const enq = await callServer('enqueueQuestionJob', { itemId: 'i-acc-doc', count: 1 });
          const jobId = enq && enq.job ? enq.job.jobId : '';
          let last = null;
          for (let i = 0; i < 20; i++) {
            last = await callServer('runAiQueueNow');
            if (last && (last.jobId === jobId || last.processed === false)) break;
          }
          const data = await callServer('getAiData');
          const list = data && data.queue && data.queue.items ? data.queue.items : [];
          const job = list.find((x) => x.jobId === jobId) || null;
          return { jobId, enq: enq && enq.ok !== false, last, job };
        });
        if (!docx.jobId) docxIssues.push('ساخت کار docx در شبیه‌ساز ممکن نشد');
        else if (!docx.job) docxIssues.push('کار docx در صف پیدا نشد');
        else {
          if (docx.job.itemName !== 'راهنمای ورود به حساب کاربری.docx') docxIssues.push('نام فایل docx در کار درست نیست: ' + docx.job.itemName);
          if (docx.job.status !== 'ready') docxIssues.push('کار docx آماده نشد؛ وضعیت: ' + docx.job.status + ' — ' + (docx.job.error || ''));
          if (docx.job.error) docxIssues.push('خطای کار docx: ' + docx.job.error);
          if (!(Number(docx.job.resultCount) >= 1)) docxIssues.push('برای docx سوالی ساخته نشد: ' + docx.job.resultCount);
        }
        await snap(page, 'stage14', vp, 'docx-job');
      }
    } catch (e) {
      brandIssues.push('سناریوی مرحله ۱۴ کامل نشد: ' + String(e && e.message || e).split('\n')[0]);
    }
    brandIssues.push(...errors);
    record('stage14', vp, 'brand-names-login-sidebar-footer', brandIssues);
    if (vp.width === 1280) record('stage14', vp, 'docx-mock-generate', docxIssues);
    await context.close();
  }
}

async function runStage15Checks(browser) {
  const designs = [
    { name: '360', width: 360, height: 740 },
    { name: '1280', width: 1280, height: 900 }
  ];
  for (const vp of designs) {
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 1,
      reducedMotion: 'no-preference',
      locale: 'fa-IR'
    });
    await context.addInitScript(() => {
      try { localStorage.setItem('academy-theme', 'light'); localStorage.removeItem('academy-sidebar'); } catch (e) { /* بی‌اهمیت */ }
    });
    await context.route('https://fonts.googleapis.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await context.route('https://fonts.gstatic.com/**', (route) => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(30000);
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push('خطای کنسول: ' + m.text()); });
    page.on('pageerror', (e) => errors.push('خطای اسکریپت: ' + e.message));
    const issues = [];
    const actionIssues = [];
    try {
      await page.goto(PREVIEW_URL, { waitUntil: 'load' });
      await loginAs(page, 'sara', 'Learner@123');
      await goView(page, 'progress');
      await page.waitForFunction(() => document.querySelectorAll('#pathList .path-step').length >= 4);
      const info = await page.evaluate(() => {
        const detail = (id) => {
          const btn = document.querySelector('#pathList .path-step [data-id="' + id + '"]');
          if (!btn) return null;
          const step = btn.closest('.path-step');
          const actionWrap = step.querySelector('.path-actions');
          const status = step.querySelector('.path-quiz-status');
          const sr = step.getBoundingClientRect();
          const ar = actionWrap ? actionWrap.getBoundingClientRect() : null;
          return {
            buttons: Array.from(step.querySelectorAll('.path-actions button')).map((b) => {
              const r = b.getBoundingClientRect();
              return {
                action: b.dataset.action || '', id: b.dataset.id || '', text: (b.textContent || '').trim(),
                aria: b.getAttribute('aria-label') || '', top: Math.round(r.top), left: Math.round(r.left),
                right: Math.round(r.right), width: Math.round(r.width), height: Math.round(r.height)
              };
            }),
            status: status ? (status.textContent || '').replace(/\s+/g, ' ').trim() : '',
            stepWidth: Math.round(sr.width), stepLeft: Math.round(sr.left), stepRight: Math.round(sr.right),
            actionWidth: ar ? Math.round(ar.width) : 0
          };
        };
        return {
          welcome: detail('i-acc-welcome'), mlm: detail('i-mlm-intro'),
          policy: detail('i-acc-policy'), video: detail('i-acc-video'),
          viewportWidth: document.documentElement.clientWidth,
          overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth
        };
      });
      const hasBtn = (row, action) => !!(row && row.buttons.some((b) => b.action === action));
      const btnText = (row, action) => {
        const b = row && row.buttons.find((x) => x.action === action);
        return b ? b.text : '';
      };
      if (!info.welcome || !info.mlm || !info.policy || !info.video) issues.push('چهار درس نمونه در مسیر یادگیری پیدا نشد');
      if (info.welcome) {
        if (!hasBtn(info.welcome, 'open-item') || btnText(info.welcome, 'open-item') !== 'مرور درس') issues.push('درس تمام‌شده دکمه «مرور درس» ندارد: ' + btnText(info.welcome, 'open-item'));
        if (!hasBtn(info.welcome, 'start-quiz') || btnText(info.welcome, 'start-quiz') !== 'آزمون دوباره') issues.push('درس تمام‌شده دکمه «آزمون دوباره» ندارد: ' + btnText(info.welcome, 'start-quiz'));
        if (!/قبول/.test(info.welcome.status) || !/نمره: ۱۰۰٪/.test(info.welcome.status) || !/تلاش‌های باقی‌مانده: نامحدود/.test(info.welcome.status)) issues.push('وضعیت آزمون کنار دکمه آزمون کامل نیست: ' + info.welcome.status);
      }
      if (info.mlm) {
        if (!hasBtn(info.mlm, 'open-item') || btnText(info.mlm, 'open-item') !== 'شروع درس') issues.push('درس دارای آزمون دکمه «شروع درس» ندارد: ' + btnText(info.mlm, 'open-item'));
        if (!hasBtn(info.mlm, 'start-quiz') || btnText(info.mlm, 'start-quiz') !== 'شروع آزمون') issues.push('درس دارای آزمونِ شروع‌نشده دکمه «شروع آزمون» ندارد: ' + btnText(info.mlm, 'start-quiz'));
        if (!/شروع‌نشده/.test(info.mlm.status) || !/تلاش‌های باقی‌مانده: نامحدود/.test(info.mlm.status)) issues.push('وضعیت آزمون شروع‌نشده نمایش داده نمی‌شود: ' + info.mlm.status);
      }
      if (info.policy) {
        if (info.policy.buttons.length !== 1 || btnText(info.policy, 'open-item') !== 'شروع درس') issues.push('درس بدون آزمون باید فقط دکمه «شروع درس» داشته باشد');
        if (hasBtn(info.policy, 'start-quiz') || info.policy.status) issues.push('درس بدون آزمون نباید دکمه یا وضعیت آزمون داشته باشد');
      }
      if (info.video) {
        if (info.video.buttons.length !== 1 || btnText(info.video, 'open-item') !== 'مرور درس') issues.push('درس بدون آزمونِ تمام‌شده باید فقط دکمه «مرور درس» داشته باشد');
        if (hasBtn(info.video, 'start-quiz') || info.video.status) issues.push('درس بدون آزمونِ تمام‌شده نباید دکمه یا وضعیت آزمون داشته باشد');
      }
      for (const [key, row] of [['welcome', info.welcome], ['mlm', info.mlm], ['policy', info.policy], ['video', info.video]]) {
        if (!row) continue;
        row.buttons.forEach((b) => {
          if (!/شروع درس|مرور درس|شروع آزمون|آزمون دوباره/.test(b.aria) || b.aria.indexOf(b.text) === -1) {
            issues.push('aria دکمه ' + key + '/' + b.action + ' با متن دکمه هم‌خوان نیست: ' + b.aria);
          }
          if (b.left < -1 || b.right > info.viewportWidth + 1) issues.push('دکمه ' + key + '/' + b.action + ' از عرض صفحه بیرون زده است');
        });
        if (row.stepLeft < -1 || row.stepRight > info.viewportWidth + 1) issues.push('کارت درس ' + key + ' از عرض صفحه بیرون زده است');
      }
      if (info.overflow) issues.push('صفحه اسکرول افقی دارد');
      if (vp.width <= 560) {
        for (const [key, row] of [['welcome', info.welcome], ['mlm', info.mlm]]) {
          if (!row || row.buttons.length !== 2) continue;
          if (row.buttons[0].top === row.buttons[1].top) issues.push('در موبایل دکمه‌های درس ' + key + ' زیر هم نیستند');
          row.buttons.forEach((b) => {
            if (b.width < row.actionWidth - 4) issues.push('در موبایل دکمه ' + key + '/' + b.action + ' تمام‌عرض نیست: ' + b.width + '/' + row.actionWidth);
          });
        }
      } else if (info.mlm && info.mlm.buttons.length === 2) {
        if (Math.abs(info.mlm.buttons[0].top - info.mlm.buttons[1].top) > 4) issues.push('در دسکتاپ دکمه‌های درس دارای آزمون کنار هم نیستند');
      }
      await snap(page, 'stage15', vp, 'path-buttons');

      // کلیک دکمه درس لینک درس را باز می‌کند و دکمه آزمون همان جریان آزمون را باز می‌کند
      await page.evaluate(() => {
        window.__stage15Opened = [];
        window.open = function (u) { window.__stage15Opened.push(String(u)); return null; };
      });
      await page.locator('#pathList .path-step [data-action="open-item"][data-id="i-mlm-intro"]').click();
      await page.waitForFunction(() => Array.isArray(window.__stage15Opened) && window.__stage15Opened.length > 0, null, { timeout: 8000 });
      const opened = await page.evaluate(() => window.__stage15Opened.slice());
      if (!opened.some((u) => /^https:\/\/drive\.google\.com\/open\?id=i-mlm-intro/.test(u))) {
        actionIssues.push('دکمه «شروع درس» لینک درایو درس را باز نکرد: ' + opened.join(', '));
      }
      await page.locator('#pathList .path-step [data-action="start-quiz"][data-id="i-acc-welcome"]').click();
      await page.waitForFunction(() => {
        const o = document.querySelector('#quizOverlay');
        return o && o.classList.contains('open') && !!document.querySelector('#quizBody .q-card');
      });
      await page.screenshot({ path: join(OUT_DIR, `${vp.width}-stage15-quiz-opened.png`), fullPage: false });
      await page.locator('#quizCloseBtn').click();
      await page.waitForFunction(() => !document.querySelector('#quizOverlay').classList.contains('open'));
    } catch (e) {
      issues.push('سناریوی مرحله ۱۵ کامل نشد: ' + String(e && e.message || e).split('\n')[0]);
    }
    issues.push(...errors);
    record('stage15', vp, 'lesson-quiz-buttons', issues);
    record('stage15', vp, 'lesson-quiz-actions', actionIssues);
    await context.close();
  }
}

const browser = await chromium.launch();
try {
  for (const vp of VIEWPORTS) {
    for (const role of ROLES) {
      await runRole(browser, role, vp);
    }
  }
  await runDesktopLayoutAudit(browser, 1280);
  await runDesktopLayoutAudit(browser, 1440);
  await runDesktopLayoutAudit(browser, 1920);
  await runSidebarTest(browser, { name: '1280', width: 1280, height: 900 });
  await runSidebarTest(browser, { name: '1440', width: 1440, height: 900 });
  await runSidebarTest(browser, { name: '1920', width: 1920, height: 1080 });
  await runPwaCheck(browser);
  await measurePanelWith500Users(browser);
  await measureReportsWith500Users(browser);
  await runGapLearnerFlow(browser);
  await runGapAdminFlow(browser);
  await runStage9Checks(browser);
  await runStage11Checks(browser);
  await runStage12Checks(browser);
  await runStage13Checks(browser);
  await runStage14Checks(browser);
  await runStage15Checks(browser);
  await runPerfBudget(browser);
} finally {
  await browser.close();
}

say(`\n${checks} بررسی انجام شد؛ ${failures.length} مورد خطا.`);
say('عکس‌ها: artifacts/screenshots');
if (failures.length) {
  process.exitCode = 1;
} else {
  say('همه صفحه‌ها بدون خطای کنسول، اسکرول افقی و شکستن متن بودند.');
}
writeFileSync(REPORT_FILE, report.join('\n') + '\n');
