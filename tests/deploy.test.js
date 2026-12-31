/**
 * تست اسکریپت استقرار (tools/deploy.mjs): ساخت دستورها، ذخیره شناسه استقرار و پیام‌های خطا.
 * اجرا: node --test tests/deploy.test.js
 */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

const ROOT = path.join(__dirname, '..');
const DEPLOY = path.join(ROOT, 'tools', 'deploy.mjs');
const load = () => import(pathToFileURL(DEPLOY).href);

test('deploy: ساخت دستورهای push و deploy برای استقرار نو و به‌روزرسانی', async function () {
  const mod = await load();
  const pushOnly = mod.buildDeployPlan({ pushOnly: true, description: '' }, 'AKfycbOLD', '2026-01-01 10:00');
  assert.deepEqual(Array.from(pushOnly.pushArgs), ['push', '--force']);
  assert.equal(pushOnly.deployArgs, null);
  assert.equal(pushOnly.newDeployment, false);

  const fresh = mod.buildDeployPlan({ pushOnly: false, description: '' }, '', '2026-01-01 10:00');
  assert.deepEqual(Array.from(fresh.pushArgs), ['push', '--force']);
  assert.deepEqual(Array.from(fresh.deployArgs), ['deploy', '--description', 'به‌روزرسانی آکادمی یادگیری شرکا — 2026-01-01 10:00', '--json']);
  assert.equal(fresh.newDeployment, true);

  const update = mod.buildDeployPlan({ pushOnly: false, description: 'رفع خطای ورود' }, 'AKfycbOLD', '');
  assert.deepEqual(Array.from(update.deployArgs), ['deploy', '--description', 'رفع خطای ورود', '--json', '--deploymentId', 'AKfycbOLD']);
  assert.equal(update.newDeployment, false);

  assert.deepEqual(mod.parseDeployOutput('Deployed AKfycbNEW @3'), { deploymentId: 'AKfycbNEW', versionNumber: '3' });
  assert.equal(mod.parseDeployOutput('{"deploymentId":"AKfycbJSON","versionNumber":4}').deploymentId, 'AKfycbJSON');
  assert.equal(mod.parseDeployOutput(''), null);
  assert.equal(mod.parseDeployOutput('\u001b[32mDeployed AKfycbANSI @7\u001b[0m').deploymentId, 'AKfycbANSI');
});

test('deploy: اجرای کامل، ذخیره شناسه استقرار و به‌روزرسانی همان در اجرای بعدی', async function () {
  const mod = await load();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'academy-deploy-'));
  fs.writeFileSync(path.join(dir, '.clasp.json'), JSON.stringify({ scriptId: 'SCRIPT123', rootDir: '.' }));
  const calls = [];
  let deployCount = 0;
  const fakeRun = function (bin, args) {
    calls.push(Array.from(args));
    if (args[0] === '--version') return { status: 0, stdout: '3.4.1\n', stderr: '' };
    if (args[0] === 'push') return { status: 0, stdout: '', stderr: '' };
    if (args[0] === 'deploy') {
      deployCount++;
      const idx = args.indexOf('--deploymentId');
      const id = idx !== -1 ? args[idx + 1] : 'AKfycbTEST';
      return { status: 0, stdout: JSON.stringify({ deploymentId: id, versionNumber: deployCount }) + '\n', stderr: '' };
    }
    return { status: 1 };
  };
  const out = [];
  const io = { out: (s) => out.push(String(s)), err: (s) => out.push('ERR ' + s) };
  const deps = { run: fakeRun, env: {}, io };

  const code1 = mod.runDeploy(mod.parseDeployArgs(['--cwd', dir, '--description', 'نسخه اول']), deps);
  assert.equal(code1, 0);
  assert.deepEqual(calls[0], ['--version']);
  assert.deepEqual(calls[1], ['push', '--force']);
  assert.deepEqual(calls[2], ['deploy', '--description', 'نسخه اول', '--json']);
  const saved = JSON.parse(fs.readFileSync(path.join(dir, '.clasp.deployment.json'), 'utf8'));
  assert.equal(saved.deploymentId, 'AKfycbTEST');
  assert.ok(out.some((l) => l.includes('AKfycbTEST')));

  calls.length = 0;
  const code2 = mod.runDeploy(mod.parseDeployArgs(['--cwd', dir]), deps);
  assert.equal(code2, 0);
  assert.deepEqual(calls[1], ['push', '--force']);
  assert.equal(calls[2][0], 'deploy');
  assert.equal(calls[2][1], '--description');
  assert.ok(calls[2][2].startsWith('به‌روزرسانی آکادمی یادگیری شرکا'));
  assert.deepEqual(calls[2].slice(3), ['--json', '--deploymentId', 'AKfycbTEST']);
  assert.ok(out.some((l) => l.includes('همان نشانی وب‌اپ قبلی')));

  calls.length = 0;
  const code3 = mod.runDeploy(mod.parseDeployArgs(['--cwd', dir, '--push-only']), deps);
  assert.equal(code3, 0);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1], ['push', '--force']);

  // شناسه دستی بر شناسه ذخیره‌شده اولویت دارد
  calls.length = 0;
  const code4 = mod.runDeploy(mod.parseDeployArgs(['--cwd', dir, '--deployment-id', 'AKfycbMANUAL']), deps);
  assert.equal(code4, 0);
  assert.deepEqual(calls[2].slice(3), ['--json', '--deploymentId', 'AKfycbMANUAL']);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, '.clasp.deployment.json'), 'utf8')).deploymentId, 'AKfycbMANUAL');
});

test('deploy: بدون .clasp.json، scriptId خالی یا نبود clasp پیام فارسی روشن می‌دهد', async function () {
  const mod = await load();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'academy-deploy-empty-'));
  const out = [];
  const io = { out: (s) => out.push(String(s)), err: (s) => out.push(String(s)) };
  const deps = { run: () => ({ status: 0, stdout: '3.4.1', stderr: '' }), env: {}, io };

  assert.equal(mod.runDeploy({ cwd: dir, pushOnly: false, description: '', deploymentId: '' }, deps), 1);
  assert.ok(out.some((l) => l.includes('.clasp.json')));

  fs.writeFileSync(path.join(dir, '.clasp.json'), fs.readFileSync(path.join(ROOT, '.clasp.json.example'), 'utf8'));
  out.length = 0;
  assert.equal(mod.runDeploy({ cwd: dir, pushOnly: false, description: '', deploymentId: '' }, deps), 1);
  assert.ok(out.some((l) => l.includes('scriptId')));

  fs.writeFileSync(path.join(dir, '.clasp.json'), JSON.stringify({ scriptId: 'SCRIPT123' }));
  out.length = 0;
  const noClasp = () => ({ error: Object.assign(new Error('not found'), { code: 'ENOENT' }), status: 1, stdout: '', stderr: '' });
  assert.equal(mod.runDeploy({ cwd: dir, pushOnly: false, description: '', deploymentId: '' }, { run: noClasp, env: {}, io }), 1);
  assert.ok(out.some((l) => l.includes('clasp login')));
});

test('deploy: --help راهنما را نشان می‌دهد و گزینه ناشناخته خطا می‌دهد', function () {
  const help = spawnSync(process.execPath, [DEPLOY, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /npm run deploy/);
  assert.match(help.stdout, /--deployment-id/);
  assert.match(help.stdout, /clasp login/);

  const bad = spawnSync(process.execPath, [DEPLOY, '--bad-flag'], { encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /گزینه ناشناخته/);

  const missing = spawnSync(process.execPath, [DEPLOY, '--cwd', fs.mkdtempSync(path.join(os.tmpdir(), 'academy-deploy-none-'))], { encoding: 'utf8' });
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /clasp\.json/);
});
