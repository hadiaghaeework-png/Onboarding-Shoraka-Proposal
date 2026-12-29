/**
 * تست بار شبیه‌سازی‌شده روی دموی محلی (شبیه‌ساز پیش‌نمایش، بدون شبکه و بدون Google).
 * ۳۰۰ کاربر هم‌زمان وارد می‌شوند و bootstrap+home می‌گیرند؛ ۵۰ کاربر هم‌زمان آزمون ثبت می‌کنند.
 * اجرا: node --test tests/load.test.js
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');

const root = path.join(__dirname, '..');

function unpackPreview() {
  const html = fs.readFileSync(path.join(root, 'docs/ui-preview.html'), 'utf8');
  const m = html.match(/var b64 = ([\s\S]*?);\n/);
  assert.ok(m, 'payload پیش‌نمایش پیدا نشد');
  const b64 = [...m[1].matchAll(/"([A-Za-z0-9+/=]+)"/g)].map((x) => x[1]).join('');
  return zlib.gunzipSync(Buffer.from(b64, 'base64')).toString('utf8');
}

function loadBulkMock(userCount) {
  const unpacked = unpackPreview();
  const scripts = [...unpacked.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/gi)].map((x) => x[1]);
  const mockSrc = scripts.find((s) => s.includes('AcademyMock = API'));
  assert.ok(mockSrc, 'شبیه‌ساز پیدا نشد');
  const store = {};
  const session = {};
  const ctx = {
    localStorage: { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } },
    sessionStorage: { getItem: (k) => session[k] || null, setItem: (k, v) => { session[k] = v; } },
    location: { search: '?mockUsers=' + userCount },
    document: { getElementById: () => null, querySelector: () => null, addEventListener: () => {} },
    Date, Math, JSON, Number, String, Array, Object, isFinite, parseInt, setTimeout, clearTimeout, console
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(mockSrc, ctx);
  return ctx.AcademyMock;
}

function immediate(fn) {
  return new Promise((resolve, reject) => {
    setImmediate(() => {
      try { resolve(fn()); } catch (e) { reject(e); }
    });
  });
}

test('تست بار: ۳۰۰ کاربر هم‌زمان وارد و bootstrap+home می‌گیرند', async (t) => {
  const raw = loadBulkMock(340);
  // کاربران فعال و غیرمدیر؛ بعضی کاربران آزمایشی هر ۲۵ نفر غیرفعال‌اند.
  const accounts = [];
  for (let n = 14; n <= 340 && accounts.length < 300; n++) {
    if (n % 25 === 0) continue;
    if (n % 40 === 0) continue; // مدیر تیم
    accounts.push('user.' + String(n).padStart(3, '0'));
  }
  assert.equal(accounts.length, 300);
  const started = Date.now();
  const results = await Promise.all(accounts.map((username) => immediate(() => {
    const login = raw.doLogin(username, 'Learner@123');
    const boot = raw.getBootstrap(login.token);
    return { token: login.token, role: boot.user.role, hasHome: !!boot.home, path: (boot.home.path || []).length };
  })));
  const ms = Date.now() - started;
  assert.equal(results.length, 300);
  assert.ok(results.every((r) => r.hasHome && r.role === 'learner' && r.path >= 0));
  const rps = Math.round((300 / Math.max(ms, 1)) * 1000);
  t.diagnostic(`۳۰۰ کاربر هم‌زمان: ${ms} میلی‌ثانیه (${rps} کاربر بر ثانیه) — ورود + bootstrap + خانه در یک تماس`);
  console.log(`[load] 300 concurrent users: ${ms}ms (${rps} users/sec)`);
});

test('تست بار: ۵۰ ثبت آزمون هم‌زمان بدون خطا و بدون گم‌شدن نتیجه', async (t) => {
  const raw = loadBulkMock(340);
  const rawUsers = [];
  // کاربران فعالی که در تیم account هستند (ساختار کاربران آزمایشی شبیه‌ساز).
  for (let n = 14; n <= 340 && rawUsers.length < 50; n++) {
    if (n % 25 === 0 || n % 40 === 0) continue;
    // تیم account در شبیه‌ساز برای __n که مضرب ۳ نباشد فعال است (ti=0).
    if (n % 3 === 0) continue;
    const login = raw.doLogin('user.' + String(n).padStart(3, '0'), 'Learner@123');
    rawUsers.push({ username: 'user.' + String(n).padStart(3, '0'), token: login.token });
  }
  assert.equal(rawUsers.length, 50);
  const adminLogin = raw.doLogin('hadi', 'Admin@123');
  const before = raw.getExamHistory(adminLogin.token, {}).totalRows;
  const started = Date.now();
  const results = await Promise.all(rawUsers.map((u) => immediate(() => (
    raw.submitQuiz(u.token, 'i-acc-welcome', [0, 0, 1, 1])
  ))));
  const ms = Date.now() - started;
  assert.equal(results.length, 50);
  assert.ok(results.every((r) => r.score === 100 && r.passed === true));
  const after = raw.getExamHistory(adminLogin.token, { examType: 'lesson' });
  assert.equal(after.totalRows, before + 50, 'همه ۵۰ نتیجه در تاریخچه ثبت شد');
  assert.ok(after.rows.some((r) => r.score === 100));
  const avgMs = Math.round((ms / 50) * 100) / 10;
  t.diagnostic(`۵۰ ثبت هم‌زمان: ${ms} میلی‌ثانیه (میانگین ${avgMs} میلی‌ثانیه برای هر ثبت، ۵۰ نتیجه ثبت‌شده)`);
  console.log(`[load] 50 concurrent submissions: ${ms}ms total (${avgMs}ms average), 50 saved`);
});
