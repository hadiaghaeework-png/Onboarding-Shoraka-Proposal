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
    }

    // مدیریت و چهار تب
    if (role === 'admin') {
      await goView(page, 'admin');
      await page.waitForFunction(() => {
        const v = document.querySelector('#view-admin');
        return v && !v.hidden && !v.querySelector('.sk') &&
          document.querySelector('#adminQuizList').children.length > 0 &&
          document.querySelector('#adminUserList').children.length > 0;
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

const browser = await chromium.launch();
try {
  for (const vp of VIEWPORTS) {
    for (const role of ROLES) {
      await runRole(browser, role, vp);
    }
  }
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
