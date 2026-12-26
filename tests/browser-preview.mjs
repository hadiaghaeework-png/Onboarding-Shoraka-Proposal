/**
 * تست مرورگر واقعی پیش‌نمایش (docs/ui-preview.html) با Playwright.
 * در عرض ۳۶۰ و ۱۲۸۰ پیکسل، هر سه نقش، صفحه‌ها را باز می‌کند و بررسی می‌کند:
 *   - خطای کنسول، خطای اجرای اسکریپت و درخواست ناموفق
 *   - اسکرول افقی و بیرون‌زدن عناصر از صفحه
 *   - بریده‌شدن متن، شکستن کلمه و شکستن نام تیم / «مشاهده محتوا» در کارت تیم
 * از هر صفحه عکس تمام‌صفحه در artifacts/screenshots ذخیره می‌کند.
 * اجرا: node tests/browser-preview.mjs
 */
import { chromium } from 'playwright';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PREVIEW_URL = pathToFileURL(join(root, 'docs', 'ui-preview.html')).href;
const OUT_DIR = join(root, 'artifacts', 'screenshots');
const REPORT_FILE = join(root, 'artifacts', 'report.txt');

const VIEWPORTS = [
  { name: '360', width: 360, height: 740 },
  { name: '1280', width: 1280, height: 900 }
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

    // آزمون: باز کردن اولین آزمون، عکس، بستن
    const quizBtn = page.locator('[data-action="start-quiz"]:visible').first();
    if (await quizBtn.count()) {
      await quizBtn.click();
      await page.waitForFunction(() => {
        const o = document.querySelector('#quizOverlay');
        return o && o.classList.contains('open') && document.querySelector('#quizBody .q-card') && !document.querySelector('#quizBody .sk');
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
        return v && !v.hidden && !v.querySelector('.sk') && document.querySelector('#reportsBody').children.length > 0;
      });
      await snap(page, role, vp, 'reports');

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
          return b && !b.querySelector('.sk') && !!b.querySelector('.report-stats');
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

      for (const tab of ['users', 'paths', 'content']) {
        await page.locator(`#adminTabs [data-tab="${tab}"]`).click();
        await waitIdle(page);
        if (tab === 'paths') {
          await page.waitForFunction(() => {
            const pane = document.querySelector('#admin-paths');
            return pane && !pane.hidden && !pane.querySelector('.sk') && document.querySelector('#pathSteps').children.length > 0;
          });
        } else if (tab === 'content') {
          await page.waitForFunction(() => document.querySelectorAll('#uploadTeam option').length > 0);
        } else {
          await page.waitForFunction(() => document.querySelector('#adminUserList').children.length > 0);
        }
        await page.waitForTimeout(100);
        await snap(page, role, vp, 'admin-' + tab);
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
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push('خطای کنسول: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('خطای اسکریپت: ' + e.message));
  const issues = [];
  try {
    await page.goto(PREVIEW_URL + '?mockUsers=500', { waitUntil: 'load' });
    await page.waitForSelector('#loginForm', { state: 'visible' });
    await page.fill('#loginUsername', 'hadi');
    await page.fill('#loginPassword', 'Admin@123');
    await page.click('#loginBtn');
    await page.waitForFunction(() => {
      const s = document.querySelector('#loginScreen');
      const a = document.querySelector('#appShell');
      return s && s.hidden && a && !a.hidden;
    });
    await page.waitForFunction(() => {
      const g = document.querySelector('#homeGreet');
      return g && /سلام،/.test(g.textContent || '') && !document.querySelector('#nextTasks .sk');
    });
    const t0 = performance.now();
    await page.locator('[data-view="admin"]:visible').first().click();
    await page.waitForFunction(() => {
      const v = document.querySelector('#view-admin');
      return v && !v.hidden && !document.querySelector('#admin-quizzes .sk');
    });
    await page.locator('#adminTabs [data-tab="users"]').click();
    await page.waitForFunction(() => {
      const rows = document.querySelectorAll('#adminUserList [data-user-row]');
      const count = document.querySelector('#userCount');
      return rows.length > 0 && count && /کاربر یافت شد/.test(count.textContent || '');
    });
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

const browser = await chromium.launch();
try {
  for (const vp of VIEWPORTS) {
    for (const role of ROLES) {
      await runRole(browser, role, vp);
    }
  }
  await measurePanelWith500Users(browser);
  await measureReportsWith500Users(browser);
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
