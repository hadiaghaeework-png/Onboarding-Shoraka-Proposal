#!/usr/bin/env node
/**
 * استقرار و به‌روزرسانی آکادمی یادگیری شرکا روی Apps Script با clasp.
 *
 * اجرا:
 *   npm run deploy                         ارسال کد + ساخت نسخه و استقرار
 *   npm run deploy -- --deployment-id ID   به‌روزرسانی همان استقرار (نشانی وب‌اپ عوض نمی‌شود)
 *   npm run deploy -- --push-only          فقط ارسال کد بدون ساخت استقرار
 *
 * .clasp.json باید در کنار این فایل باشد (از .clasp.json.example کپی کنید).
 * اولین بار که استقرار ساخته شود، شناسه آن در .clasp.deployment.json ذخیره می‌شود
 * تا اجراهای بعدی خودکار همان نشانی وب‌اپ را به‌روز کنند.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export function parseDeployArgs(argv) {
  const options = {
    help: false,
    pushOnly: false,
    deploymentId: '',
    description: '',
    cwd: process.cwd()
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = String(argv[i]);
    if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg === '--push-only') options.pushOnly = true;
    else if (arg === '--deployment-id' || arg === '--deployment' || arg === '-i') {
      options.deploymentId = String(argv[++i] || '').trim();
      if (!options.deploymentId) throw new Error('بعد از --deployment-id شناسه استقرار را بگذارید.');
    } else if (arg === '--description' || arg === '-d') {
      options.description = String(argv[++i] || '').trim();
      if (!options.description) throw new Error('بعد از --description توضیح را بگذارید.');
    } else if (arg === '--cwd') {
      options.cwd = resolve(String(argv[++i] || process.cwd()));
    } else {
      throw new Error('گزینه ناشناخته: ' + arg);
    }
  }
  return options;
}

export function buildDeployPlan(options, deploymentId, dateLabel) {
  const stamp = String(dateLabel || new Date().toISOString().slice(0, 16).replace('T', ' ')).trim();
  const description = options.description || ('به‌روزرسانی آکادمی یادگیری شرکا — ' + stamp);
  const pushArgs = ['push', '--force'];
  if (options.pushOnly) {
    return { pushArgs, deployArgs: null, deploymentId: deploymentId || '', newDeployment: false, description };
  }
  const deployArgs = ['deploy', '--description', description, '--json'];
  if (deploymentId) deployArgs.push('--deploymentId', deploymentId);
  return { pushArgs, deployArgs, deploymentId: deploymentId || '', newDeployment: !deploymentId, description };
}

export function parseDeployOutput(stdout) {
  const clean = String(stdout || '').replace(/\u001b\[[0-9;]*m/g, '');
  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  if (start !== -1 && end > start) {
    try {
      const parsed = JSON.parse(clean.slice(start, end + 1));
      if (parsed && parsed.deploymentId) {
        return { deploymentId: String(parsed.deploymentId), versionNumber: parsed.versionNumber || '' };
      }
    } catch (e) { /* خروجی JSON نبود؛ الگوی متنی بررسی می‌شود */ }
  }
  const m = /Deployed\s+([A-Za-z0-9_-]+)\s+@(\S+)/.exec(clean);
  if (m) return { deploymentId: m[1], versionNumber: m[2] === '@HEAD' ? '' : m[2] };
  return null;
}

export function resolveClaspBin(cwd, env) {
  if (env && env.CLASP_BIN) return env.CLASP_BIN;
  const local = join(cwd, 'node_modules', '.bin', process.platform === 'win32' ? 'clasp.cmd' : 'clasp');
  return existsSync(local) ? local : 'clasp';
}

export function helpText() {
  return [
    'استقرار آکادمی یادگیری شرکا روی Apps Script',
    '',
    '  npm run deploy                          ارسال کد و ساخت نسخه و استقرار',
    '  npm run deploy -- --deployment-id ID    به‌روزرسانی همان استقرار (نشانی وب‌اپ عوض نمی‌شود)',
    '  npm run deploy -- --push-only           فقط ارسال کد بدون ساخت استقرار',
    '  npm run deploy -- --description "متن"   توضیح نسخه جدید',
    '',
    'پیش‌نیاز (فقط یک بار):',
    '  1) npm install -g @google/clasp',
    '  2) clasp login',
    '  3) کپی .clasp.json.example به .clasp.json و گذاشتن scriptId پروژه',
    '',
    'در هر اجرا، clasp push انجام می‌شود و سپس یک نسخه و استقرار جدید ساخته می‌شود.',
    'شناسه استقرار برای اجراهای بعدی در .clasp.deployment.json ذخیره می‌شود.'
  ].join('\n');
}

export function runDeploy(options, deps) {
  const d = deps || {};
  const cwd = options.cwd || process.cwd();
  const env = d.env || process.env;
  const io = d.io || { out: (s) => console.log(s), err: (s) => console.error(s) };
  const run = d.run || ((bin, args, extra) => spawnSync(bin, args, Object.assign({ cwd, env }, extra || {})));

  const configPath = join(cwd, '.clasp.json');
  if (!configPath || !existsSync(configPath)) {
    io.err('فایل .clasp.json در این پوشه پیدا نشد.');
    io.err('فایل .clasp.json.example را به .clasp.json کپی کنید و مقدار scriptId را از Apps Script (Project Settings > Script ID) بگذارید.');
    return 1;
  }
  let config = null;
  try {
    config = JSON.parse(readFileSync(configPath, 'utf8'));
  } catch (e) {
    io.err('فایل .clasp.json خوانده نشد. ساختار آن باید مثل .clasp.json.example باشد.');
    return 1;
  }
  const scriptId = String((config && config.scriptId) || '').trim();
  if (!scriptId || /اینجا|YOUR|SCRIPT_ID|placeholder/i.test(scriptId)) {
    io.err('مقدار scriptId در .clasp.json هنوز پر نشده است.');
    io.err('از Apps Script > Project Settings > Script ID شناسه را کپی کنید و در .clasp.json بگذارید.');
    return 1;
  }

  const claspBin = resolveClaspBin(cwd, env);
  const version = run(claspBin, ['--version'], { encoding: 'utf8' });
  if ((version && version.error) || !version || version.status !== 0) {
    io.err('دستور clasp پیدا نشد یا اجرا نشد.');
    io.err('یک بار این دو دستور را بزنید: npm install -g @google/clasp و بعد clasp login');
    return 1;
  }

  const statePath = join(cwd, '.clasp.deployment.json');
  let savedId = '';
  if (existsSync(statePath)) {
    try {
      savedId = String(JSON.parse(readFileSync(statePath, 'utf8')).deploymentId || '').trim();
    } catch (e) { savedId = ''; }
  }
  const deploymentId = options.deploymentId || String(env.CLASP_DEPLOYMENT_ID || '').trim() || savedId;
  const plan = buildDeployPlan(options, deploymentId, options.description ? '' : new Date().toISOString().slice(0, 16).replace('T', ' '));

  io.out('در حال ارسال فایل‌ها به Apps Script (clasp push)…');
  const push = run(claspBin, plan.pushArgs, { stdio: 'inherit' });
  if ((push && push.error) || !push || push.status !== 0) {
    io.err('clasp push ناموفق بود. اگر پیام ورود دیدید، یک بار clasp login را بزنید.');
    return (push && push.status) || 1;
  }
  if (!plan.deployArgs) {
    io.out('کدها به Apps Script رسید (بدون ساخت استقرار). برای انتشار در وب‌اپ، npm run deploy را بدون --push-only بزنید.');
    return 0;
  }

  io.out(plan.newDeployment
    ? 'ساخت نسخه و استقرار جدید (clasp deploy)…'
    : 'ساخت نسخه جدید و به‌روزرسانی استقرار فعلی (clasp deploy)…');
  const deployed = run(claspBin, plan.deployArgs, { encoding: 'utf8' });
  if (deployed && deployed.stdout) io.out(String(deployed.stdout).trim());
  if (deployed && deployed.stderr) io.err(String(deployed.stderr).trim());
  if ((deployed && deployed.error) || !deployed || deployed.status !== 0) {
    io.err('clasp deploy ناموفق بود. خروجی بالا را ببینید.');
    return (deployed && deployed.status) || 1;
  }

  const parsed = parseDeployOutput(deployed.stdout || '') || (deploymentId ? { deploymentId: deploymentId, versionNumber: '' } : null);
  if (!parsed || !parsed.deploymentId) {
    io.out('استقرار انجام شد، اما شناسه آن از خروجی خوانده نشد.');
    io.out('شناسه را از خروجی بالا بردارید و یک بار با --deployment-id بدهید تا اجراهای بعدی همان نشانی وب‌اپ را به‌روز کنند.');
    return 0;
  }
  try {
    writeFileSync(statePath, JSON.stringify({ deploymentId: parsed.deploymentId, updatedAt: new Date().toISOString() }, null, 2) + '\n');
  } catch (e) { /* ذخیره نشد؛ شناسه چاپ می‌شود */ }
  io.out('استقرار انجام شد. شناسه استقرار: ' + parsed.deploymentId + (parsed.versionNumber ? ' — نسخه ' + parsed.versionNumber : ''));
  if (plan.newDeployment) {
    io.out('این اولین استقرار است؛ نشانی وب‌اپ را از خروجی بالا یا Apps Script > Deploy > Manage deployments بردارید.');
    io.out('از این به بعد همین دستور، همان نشانی را به‌روز می‌کند.');
  } else {
    io.out('نسخه جدید روی همان نشانی وب‌اپ قبلی منتشر شد.');
  }
  return 0;
}

async function main() {
  let options;
  try {
    options = parseDeployArgs(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    console.error(helpText());
    process.exitCode = 1;
    return;
  }
  if (options.help) {
    console.log(helpText());
    return;
  }
  process.exitCode = runDeploy(options);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main();
}
