/*******************************************************
 * آکادمی یادگیری شرکا | هسته سرور
 *
 * فایل‌های سرور: Code.gs (هسته و راه‌اندازی) ، Auth.gs (احراز هویت) ، Learning.gs (آزمون، مسیر، پیشرفت) ،
 * AdminServer.gs (مدیریت و گزارش) ، Users.gs (پنل کاربران) ، Ai.gs (Gemini) ، Questions.gs (صف و تأیید سوال‌ها)
 * راه‌اندازی ساده:
 *  ۱) پروژه Apps Script را بسازید و فایل‌ها را با clasp push (یا دستی) بریزید.
 *  ۲) تابع setupAcademy را یک بار اجرا کنید؛ پوشه‌های درایو، شیت داده‌ها، برگ‌ها و کاربر مدیر را خودکار می‌سازد.
 *  ۳) وب‌اپ را با Execute as: User deploying the web app و Access: Anyone منتشر کنید.
 *  ۴) Advanced Drive API اختیاری است؛ در نبود آن از DriveApp استفاده می‌شود.
 * ورود فقط با یوزر و پسورد شیت Users است؛ لایه احراز هویت در Auth.gs است.
 *
 * اگر برنامه راه‌اندازی نشده باشد یا خطایی رخ دهد، doGet به‌جای صفحه سفید یک صفحه فارسی
 * با راهنمای اجرای setupAcademy و دکمه «تلاش دوباره» نشان می‌دهد.
 *******************************************************/

const CONFIG = {
  ROOT_FOLDER_ID: '',
  SPREADSHEET_ID: '',
  PAGE_SIZE: 12,
  QUIZ_SHEET: 'Quizzes',
  ATTEMPTS_SHEET: 'Attempts',
  ATTEMPTS_ARCHIVE_SHEET: 'AttemptsArchive',
  USERS_SHEET: 'Users',
  PATHS_SHEET: 'Paths',
  VIEWS_SHEET: 'Views',
  AI_QUEUE_SHEET: 'AIQueue',
  QUESTIONS_SHEET: 'Questions',
  LESSON_GAPS_SHEET: 'LessonGaps',
  GLOBAL_EXAMS_SHEET: 'GlobalExams',
  NOTIFICATIONS_SHEET: 'Notifications',
  TEAM_REVIEWS_SHEET: 'TeamReviews',
  EXAM_HISTORY_SHEET: 'ExamHistory',
  TEAMS_SHEET: 'Teams',
  CACHE_SECONDS: 300,
  USERS_CACHE_SECONDS: 120,
  MAX_UPLOAD_BYTES: 5 * 1024 * 1024,
  MAX_PATH_ITEMS: 100
};

/* تیم‌های پیش‌فرض فقط برای مهاجرت خودکار به برگ Teams هستند؛ پس از آن منبع حقیقت برگ Teams است. */
const TEAM_CONFIG = [
  { key: 'account', name: 'Account', aliases: ['Account', 'اکانت'], color: 'blue', icon: '◈' },
  { key: 'mlm', name: 'MLM', aliases: ['MLM'], color: 'orange', icon: '◇' },
  { key: 'bnpl', name: 'BNPL', aliases: ['BNPL'], color: 'green', icon: '▣' },
  { key: 'telesales', name: 'Tele Sales', aliases: ['Tele Sales', 'Telesales', 'تله‌سلز'], color: 'purple', icon: '◉' }
];
const TEAMS_HEADERS = ['TeamKey', 'TeamName', 'Aliases', 'Color', 'Icon', 'FolderId', 'Order', 'CreatedAt', 'UpdatedAt'];
const TEAM_KEY_RE = /^[a-z][a-z0-9_-]{1,39}$/;
let _teamsMemo = null;
const ALLOWED_ROLES = ['admin', 'team_manager', 'learner'];
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const QUIZ_HEADERS = ['ItemId', 'ItemName', 'QuestionsJSON', 'PassScore', 'Active'];
const ATTEMPTS_HEADERS = ['Timestamp', 'Email', 'ItemId', 'ItemName', 'Score', 'Passed', 'AnswersJSON'];
const USER_HEADERS = ['userId', 'fullName', 'username', 'passwordHash', 'passwordSalt', 'passwordEnc', 'role', 'teams', 'status', 'mustChangePassword', 'createdAt', 'lastLoginAt', 'lastSeenAt'];
const PATH_HEADERS = ['TeamKey', 'ItemId', 'Order', 'Title', 'Required'];
const VIEW_HEADERS = ['Email', 'ItemId', 'ViewedAt'];
const AI_QUEUE_HEADERS = ['JobId', 'ItemId', 'ItemName', 'Status', 'QuestionCount', 'ResultCount', 'Attempts', 'RequestedBy', 'RequestedAt', 'StartedAt', 'FinishedAt', 'NextAttemptAt', 'Model', 'Error'];
const QUESTION_HEADERS = ['QuestionId', 'ItemId', 'ItemName', 'Question', 'OptionsJSON', 'AnswerIndex', 'Explanation', 'Source', 'Status', 'JobId', 'Model', 'CreatedAt', 'UpdatedAt', 'ApprovedBy', 'ApprovedAt'];
const LESSON_GAPS_HEADERS = ['GapId', 'Email', 'UserId', 'FullName', 'TeamKey', 'ItemId', 'ItemName', 'QuestionIndex', 'QuestionText', 'Source', 'Status', 'CreatedAt', 'OpenedAt', 'ViewedAt', 'ResolvedBy', 'ResolvedByName', 'ResolvedAt'];
const GLOBAL_EXAM_HEADERS = ['ExamId', 'Title', 'QuestionsJSON', 'PassScore', 'StartAt', 'EndAt', 'TeamKeys', 'Active', 'CreatedBy', 'CreatedAt', 'UpdatedAt'];
const NOTIFICATION_HEADERS = ['NotificationId', 'UserId', 'Email', 'FullName', 'Title', 'Body', 'Type', 'RefId', 'CreatedBy', 'CreatedAt', 'ReadAt'];
const TEAM_REVIEW_HEADERS = ['ReviewId', 'TeamKey', 'Status', 'ResultJSON', 'Summary', 'Error', 'RequestedBy', 'RequestedAt', 'StartedAt', 'FinishedAt', 'Model', 'DataVersion'];
const EXAM_HISTORY_HEADERS = ['AttemptId', 'Timestamp', 'Email', 'UserId', 'FullName', 'TeamKeys', 'ExamType', 'ExamId', 'ExamTitle', 'Period', 'Score', 'Passed', 'PassScore', 'Total', 'Correct'];

const SETUP_NEEDED_PREFIX = 'SETUP_NEEDED:';
const ACADEMY_ROOT_NAME = 'آکادمی شوراکا';
const ACADEMY_SPREADSHEET_NAME = 'داده‌های آکادمی شوراکا';
const REPORTS_FOLDER_NAME = 'گزارش‌ها';
const DEFAULT_ADMIN_USERNAME = 'admin';

const ALLOWED_UPLOAD_MIMES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/msword',
  'application/vnd.ms-excel',
  'application/zip'
];

let _cfgMemo = null;
let _dataVerMemo = null;
let _usersVerMemo = null;
let _attemptVerMemo = null;
let _notifVerMemo = null;

/* ---------------- پیکربندی و ابزار ---------------- */

function getConfig_() {
  if (_cfgMemo) return _cfgMemo;
  const p = PropertiesService.getScriptProperties();
  const pageSize = Number(p.getProperty('PAGE_SIZE'));
  _cfgMemo = {
    ROOT_FOLDER_ID: String(p.getProperty('ROOT_FOLDER_ID') || CONFIG.ROOT_FOLDER_ID || '').trim(),
    SPREADSHEET_ID: String(p.getProperty('ACADEMY_SPREADSHEET_ID') || CONFIG.SPREADSHEET_ID || '').trim(),
    PAGE_SIZE: pageSize > 0 ? Math.min(Math.floor(pageSize), 50) : CONFIG.PAGE_SIZE,
    QUIZ_SHEET: CONFIG.QUIZ_SHEET,
    ATTEMPTS_SHEET: CONFIG.ATTEMPTS_SHEET,
    ATTEMPTS_ARCHIVE_SHEET: CONFIG.ATTEMPTS_ARCHIVE_SHEET,
    USERS_SHEET: CONFIG.USERS_SHEET,
    PATHS_SHEET: CONFIG.PATHS_SHEET,
    VIEWS_SHEET: CONFIG.VIEWS_SHEET,
    AI_QUEUE_SHEET: CONFIG.AI_QUEUE_SHEET,
    QUESTIONS_SHEET: CONFIG.QUESTIONS_SHEET,
    LESSON_GAPS_SHEET: CONFIG.LESSON_GAPS_SHEET,
    GLOBAL_EXAMS_SHEET: CONFIG.GLOBAL_EXAMS_SHEET,
    NOTIFICATIONS_SHEET: CONFIG.NOTIFICATIONS_SHEET,
    TEAM_REVIEWS_SHEET: CONFIG.TEAM_REVIEWS_SHEET,
    EXAM_HISTORY_SHEET: CONFIG.EXAM_HISTORY_SHEET,
    TEAMS_SHEET: CONFIG.TEAMS_SHEET,
    CACHE_SECONDS: CONFIG.CACHE_SECONDS,
    USERS_CACHE_SECONDS: CONFIG.USERS_CACHE_SECONDS,
    MAX_UPLOAD_BYTES: CONFIG.MAX_UPLOAD_BYTES,
    MAX_PATH_ITEMS: CONFIG.MAX_PATH_ITEMS
  };
  return _cfgMemo;
}

function parseBool_(value, fallback) {
  if (value === null || value === undefined || value === '') return !!fallback;
  const s = String(value).trim().toLowerCase();
  return ['true', '1', 'yes', 'on', 'بله', 'فعال'].indexOf(s) !== -1;
}

function toBoolCell_(value, fallback) {
  if (typeof value === 'boolean') return value;
  if (value === null || value === undefined || value === '') return !!fallback;
  const s = String(value).trim().toLowerCase();
  return ['false', '0', 'no', 'off', 'خیر', 'غیرفعال'].indexOf(s) === -1;
}

function normalizeTeamToken_(value) {
  return String(value === null || value === undefined ? '' : value).trim().toLowerCase()
    .replace(/ي/g, 'ی').replace(/ك/g, 'ک');
}

function parseTeams_(value) {
  const list = Array.isArray(value) ? value : String(value || '').split(/[,\s،|]+/);
  const teams = loadTeams_();
  const out = [];
  list.forEach(function (v) {
    const k = normalizeTeamToken_(v);
    if (!k || out.indexOf(k) !== -1) return;
    const hit = teams.some(function (t) {
      if (t.key === k) return true;
      if (normalizeTeamToken_(t.name) === k) return true;
      return (t.aliases || []).some(function (a) { return normalizeTeamToken_(a) === k; });
    });
    if (!hit) return;
    const exact = teams.filter(function (t) { return t.key === k; })[0];
    const key = exact ? exact.key : teams.filter(function (t) {
      return normalizeTeamToken_(t.name) === k || (t.aliases || []).some(function (a) { return normalizeTeamToken_(a) === k; });
    })[0].key;
    if (out.indexOf(key) === -1) out.push(key);
  });
  return out;
}


/* ---------------- تیم‌ها (منبع حقیقت: برگ Teams) ---------------- */

function teamRowToObj_(row, rowIndex) {
  const rawAliases = String(row[2] || '');
  const aliases = rawAliases.split(/[|,]/).map(function (x) { return cleanText_(x, 80); }).filter(Boolean);
  return {
    key: String(row[0] || '').trim().toLowerCase(),
    name: cleanText_(row[1] || row[0], 80),
    aliases: aliases,
    color: cleanText_(row[3], 20) || 'blue',
    icon: cleanText_(row[4], 8) || '◈',
    folderId: String(row[5] || '').trim(),
    order: Number(row[6]) || 0,
    createdAt: toIso_(row[7]),
    updatedAt: toIso_(row[8]),
    rowIndex: rowIndex
  };
}

function teamObjToRow_(team) {
  return [
    team.key, team.name, (team.aliases || []).join('|'), team.color || 'blue', team.icon || '◈',
    team.folderId || '', Number(team.order) || 0, team.createdAt || '', team.updatedAt || ''
  ];
}

function seedDefaultTeams_() {
  const sheet = ensureSheet_(getConfig_().TEAMS_SHEET, TEAMS_HEADERS);
  if (sheet.getLastRow() > 1) return;
  const now = new Date().toISOString();
  const rows = TEAM_CONFIG.map(function (t, i) {
    return [t.key, t.name, (t.aliases || [t.name]).join('|'), t.color || 'blue', t.icon || '◈', '', i + 1, now, now];
  });
  if (rows.length) sheet.getRange(2, 1, rows.length, TEAMS_HEADERS.length).setValues(rows);
}

function loadTeams_() {
  if (_teamsMemo) return _teamsMemo;
  const cached = cacheGet_('teams_v1');
  if (cached && Array.isArray(cached) && cached.length) { _teamsMemo = cached; return cached; }
  seedDefaultTeams_();
  const sheet = ensureSheet_(getConfig_().TEAMS_SHEET, TEAMS_HEADERS);
  const out = [];
  if (sheet && sheet.getLastRow() > 1) {
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      const t = teamRowToObj_(rows[i], i + 1);
      if (!t.key) continue;
      if (!t.aliases.length) t.aliases = [t.name];
      out.push(t);
    }
  }
  out.sort(function (a, b) { return (a.order - b.order) || a.name.localeCompare(b.name, 'fa'); });
  _teamsMemo = out;
  cachePut_('teams_v1', out, CONFIG.CACHE_SECONDS);
  return out;
}

function findTeamByKey_(key) {
  const k = String(key || '').trim().toLowerCase();
  return loadTeams_().filter(function (t) { return t.key === k; })[0] || null;
}

function teamKeys_() {
  return loadTeams_().map(function (t) { return t.key; });
}

function teamNamesByKey_() {
  const map = {};
  loadTeams_().forEach(function (t) { map[t.key] = t.name; });
  return map;
}

function invalidateTeamsCache_() {
  _teamsMemo = null;
  cacheRemove_(['teams_v1', 'teamfolders_v' + dataVersion_(), 'paths_v1', 'quizmeta_v1']);
  bumpDataVersion_();
}

function teamFolderCandidates_(team) {
  const list = [team.folderId, team.name, team.key].concat(team.aliases || []);
  const seen = {};
  const out = [];
  list.forEach(function (v) {
    const s = String(v || '').trim().toLowerCase();
    if (!s || seen[s]) return;
    seen[s] = true;
    out.push(s);
  });
  return out;
}

function createTeamFolder_(root, team) {
  let folder = null;
  const names = teamFolderCandidates_(team).filter(function (x) { return x !== String(team.folderId || '').toLowerCase(); });
  for (let i = 0; i < names.length; i++) {
    try {
      if (root) {
        const it = root.getFoldersByName ? root.getFoldersByName(team.name) : null;
        if (it && it.hasNext && it.hasNext()) { folder = it.next(); break; }
      }
    } catch (e) { folder = null; }
  }
  if (!folder) folder = root.createFolder(team.name);
  return folder;
}

function syncTeamFolders_() {
  const root = ensureRootFolder_();
  const teams = loadTeams_();
  const sheet = ensureSheet_(getConfig_().TEAMS_SHEET, TEAMS_HEADERS);
  const existing = {};
  try {
    const it = root.getFolders();
    while (it.hasNext()) { const f = it.next(); existing[String(f.getName()).trim().toLowerCase()] = f; }
  } catch (e) { /* بی‌اثر */ }
  let changed = false;
  const rows = sheet.getLastRow() > 1 ? sheet.getDataRange().getValues() : [];
  const rowByKey = {};
  for (let i = 1; i < rows.length; i++) {
    const k = String(rows[i][0] || '').trim().toLowerCase();
    if (k) rowByKey[k] = i + 1;
  }
  teams.forEach(function (team) {
    let folder = null;
    const cands = teamFolderCandidates_(team);
    for (let i = 0; i < cands.length && !folder; i++) {
      const hit = existing[cands[i]];
      if (hit) folder = hit;
    }
    if (!folder) {
      try { folder = root.createFolder(team.name); existing[String(team.name).toLowerCase()] = folder; } catch (e) { folder = null; }
    }
    if (folder && team.folderId !== folder.getId() && rowByKey[team.key]) {
      sheet.getRange(rowByKey[team.key], 6).setValue(folder.getId());
      team.folderId = folder.getId();
      changed = true;
    }
  });
  if (changed) {
    _teamsMemo = null;
    cacheRemove_(['teams_v1', 'teamfolders_v' + dataVersion_()]);
  }
}

/* مشخصات شیت واقعی داده برای نمایش در پنل مدیر و تشخیص مشکل. */
function getSpreadsheetInfo_() {
  const cfg = getConfig_();
  const info = { id: cfg.SPREADSHEET_ID || '', url: '', name: '', source: '', ready: false };
  if (!cfg.SPREADSHEET_ID) return info;
  try {
    const ss = SpreadsheetApp.openById(cfg.SPREADSHEET_ID);
    info.id = ss.getId();
    info.url = ss.getUrl();
    info.name = ss.getName ? ss.getName() : '';
    info.ready = true;
    let source = '';
    try { source = String(PropertiesService.getScriptProperties().getProperty('ACADEMY_SPREADSHEET_SOURCE') || ''); } catch (e) { source = ''; }
    info.source = source || 'configured';
  } catch (e) { info.ready = false; }
  return info;
}

function clampPass_(value) {
  const n = Number(value);
  if (!isFinite(n)) return 70;
  return Math.min(100, Math.max(1, Math.round(n)));
}

function cleanText_(value, max) {
  const s = String(value === null || value === undefined ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return s.slice(0, max || 300);
}

function isDriveId_(value) {
  return /^[A-Za-z0-9_-]{5,100}$/.test(String(value || ''));
}

function requireId_(value, label) {
  const id = String(value || '').trim();
  if (!isDriveId_(id)) throw new Error((label || 'شناسه') + ' معتبر نیست.');
  return id;
}

function isValidEmail_(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

function toIso_(value) {
  if (value instanceof Date && !isNaN(value.getTime())) return value.toISOString();
  return String(value || '');
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('سامانه مشغول است. کمی بعد دوباره تلاش کنید.');
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/* ---------------- نقطه ورود ---------------- */

function doGet() {
  const title = 'آکادمی یادگیری شرکا | شرکای بیمه بازار';
  let state = null;
  try {
    state = diagnoseSetup_();
  } catch (e) {
    logServerError_('doGet setup check', e);
    return renderAcademyPage_(renderErrorPage_(e), title);
  }
  if (!state.ready) return renderAcademyPage_(renderSetupPage_(state), title);
  try {
    return HtmlService.createTemplateFromFile('Index')
      .evaluate()
      .setTitle(title)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
  } catch (e) {
    logServerError_('doGet render', e);
    return renderAcademyPage_(renderErrorPage_(e), title);
  }
}

function renderAcademyPage_(html, title) {
  return HtmlService.createHtmlOutput(html)
    .setTitle(title)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}

function logServerError_(where, error) {
  try { console.error(where + ': ' + ((error && error.stack) || error)); } catch (e) { /* بی‌اثر */ }
}

function include(filename) {
  const name = String(filename || '');
  if (!/^[A-Za-z0-9_]+$/.test(name)) throw new Error('نام فایل نامعتبر است.');
  try {
    return HtmlService.createHtmlOutputFromFile(name).getContent();
  } catch (e) {
    throw new Error('فایل ' + name + '.html در پروژه Apps Script پیدا نشد یا خوانده نشد. وجود فایل‌های Index، Styles، App و Admin را بررسی کنید.');
  }
}

/* ---------------- راه‌اندازی، خودترمیمی و صفحه راهنما ---------------- */

function setupNeeded_(detail) {
  return new Error(SETUP_NEEDED_PREFIX + ' ' + (detail || 'راه‌اندازی اولیه انجام نشده است. تابع setupAcademy را یک بار در ویرایشگر Apps Script اجرا کنید و صفحه را دوباره باز کنید.'));
}

function isSetupNeededMessage_(msg) {
  return String(msg || '').indexOf(SETUP_NEEDED_PREFIX) === 0;
}

function escapeHtml_(value) {
  return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function academyPageShell_(title, bodyHtml) {
  return '<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">' +
    '<meta name="theme-color" content="#5b4bff"><title>' + escapeHtml_(title) + '</title><style>' +
    '*{box-sizing:border-box}html,body{margin:0;min-height:100%;font-family:Tahoma,"Segoe UI",system-ui,sans-serif;background:#f3f5fb;color:#141a2e;line-height:1.9}' +
    'body{background-image:radial-gradient(900px 420px at 100% -10%,rgba(91,75,255,.14),transparent 60%),radial-gradient(700px 380px at -10% 20%,rgba(124,107,255,.12),transparent 60%);padding:24px 16px}' +
    '.wrap{max-width:720px;margin:0 auto}' +
    '.card{background:#fff;border:1px solid #e2e7f2;border-radius:22px;box-shadow:0 18px 44px rgba(31,42,80,.14);padding:26px 22px}' +
    '.brand{display:flex;align-items:center;gap:12px;margin-bottom:18px}' +
    '.mark{width:46px;height:46px;border-radius:14px;background:linear-gradient(135deg,#4b3fe4,#5b4bff 55%,#7c6bff);display:grid;place-items:center;color:#fff;font-size:22px;flex:none}' +
    '.brand strong{display:block;font-size:16px}.brand small{display:block;color:#6b7590;font-size:12px}' +
    'h1{font-size:21px;margin:0 0 8px;line-height:1.6}p{margin:0 0 12px;color:#3b4561;font-size:14px}' +
    '.steps{margin:14px 0 18px;padding:0 20px 0 0;font-size:14px}.steps li{margin-bottom:8px}' +
    '.check{list-style:none;margin:14px 0;padding:0;display:grid;gap:8px}' +
    '.check li{display:flex;gap:10px;align-items:flex-start;background:#f7f8fd;border:1px solid #e2e7f2;border-radius:12px;padding:9px 12px;font-size:13px}' +
    '.badge{flex:none;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;font-size:12px;font-weight:700;margin-top:3px}' +
    '.badge.ok{background:#dcf5e7;color:#0f8a4f}.badge.no{background:#fde7ea;color:#c62a3a}' +
    '.check b{display:block;color:#141a2e;font-size:13px}.check span.check-text{display:block;color:#6b7590;font-size:12px;line-height:1.7}' +
    '.actions{display:flex;flex-wrap:wrap;gap:10px;margin-top:18px}' +
    'button,a.btn{font:inherit;font-weight:700;font-size:14px;min-height:46px;padding:0 20px;border-radius:13px;border:0;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;text-decoration:none}' +
    '.primary{background:#5b4bff;color:#fff}.primary:hover{background:#4b3fe4}' +
    '.soft{background:#eef1fa;color:#141a2e;border:1px solid #cfd6e8}' +
    '.note{font-size:12px;color:#6b7590;margin-top:14px}' +
    'code{font-family:Consolas,monospace;direction:ltr;display:inline-block;background:#eef1fa;border-radius:6px;padding:1px 6px;font-size:12.5px}' +
    'details{margin-top:14px;font-size:12px;color:#6b7590}summary{cursor:pointer}' +
    'pre{white-space:pre-wrap;word-break:break-word;background:#f7f8fd;border:1px solid #e2e7f2;border-radius:10px;padding:10px;direction:ltr;text-align:left;font-size:12px}' +
    '</style></head><body><div class="wrap"><div class="card">' +
    '<div class="brand"><span class="mark">✦</span><div><strong>آکادمی یادگیری شرکا</strong><small>شرکای بیمه بازار</small></div></div>' +
    bodyHtml + '<noscript><p class="note">برای تلاش دوباره، صفحه را در مرورگر خود باز کنید.</p></noscript>' +
    '</div></div><script>(function(){var b=document.getElementById("retryBtn");if(b)b.addEventListener("click",function(){location.reload();});})();</script></body></html>';
}

function renderSetupPage_(state) {
  const items = (state.items || []).map(function (it) {
    return '<li><span class="badge ' + (it.ok ? 'ok' : 'no') + '">' + (it.ok ? '✓' : '✗') + '</span><span><b>' + escapeHtml_(it.title) + '</b><span class="check-text">' + escapeHtml_(it.text) + '</span></span></li>';
  }).join('');
  const body =
    '<h1>برنامه هنوز راه‌اندازی نشده است</h1>' +
    '<p>برای استفاده از آکادمی فقط یک بار تابع <code>setupAcademy</code> را در Apps Script اجرا کنید. این تابع شیت داده‌ها، برگ‌های لازم، پوشه‌های تیم و کاربر مدیر را خودکار می‌سازد.</p>' +
    '<ul class="check">' + items + '</ul>' +
    '<ol class="steps">' +
    '<li>صفحه پروژه Apps Script را باز کنید (script.google.com).</li>' +
    '<li>بالای صفحه، در لیست توابع، <code>setupAcademy</code> را انتخاب کنید و دکمه Run را بزنید.</li>' +
    '<li>اگر پنجره اجازه گوگل باز شد، Allow را بزنید و صبر کنید تا پیام پایان کار را ببینید.</li>' +
    '<li>به این صفحه برگردید و دکمه «تلاش دوباره» را بزنید.</li>' +
    '</ol>' +
    '<div class="actions"><button type="button" class="primary" id="retryBtn">تلاش دوباره</button>' +
    (state.spreadsheetUrl ? '<a class="btn soft" href="' + escapeHtml_(state.spreadsheetUrl) + '" target="_blank" rel="noopener">باز کردن شیت داده‌ها</a>' : '') + '</div>' +
    '<p class="note">پس از راه‌اندازی، ورود با مقدار ADMIN_USERNAME و ADMIN_PASSWORD انجام می‌شود. اگر این دو مقدار در Script Properties نبوده باشند، setupAcademy کاربر <code>admin</code> و یک پسورد موقت می‌سازد و در خروجی اجرا نشان می‌دهد.</p>';
  return academyPageShell_('راه‌اندازی آکادمی یادگیری شرکا', body);
}

function renderErrorPage_(error) {
  const detail = (error && error.message) ? error.message : String(error || '');
  const body =
    '<h1>باز کردن برنامه ممکن نشد</h1>' +
    '<p>صفحه برنامه ساخته نشد. این مشکل معمولاً با بررسی فایل‌ها و اجرای دوباره <code>setupAcademy</code> برطرف می‌شود.</p>' +
    '<ol class="steps">' +
    '<li>در Apps Script بررسی کنید این فایل‌ها وجود داشته باشند: <code>Code.gs</code>، <code>Auth.gs</code>، <code>Learning.gs</code>، <code>AdminServer.gs</code>، <code>Users.gs</code>، <code>Index.html</code>، <code>Styles.html</code>، <code>App.html</code>، <code>Admin.html</code>.</li>' +
    '<li>تابع <code>setupAcademy</code> را یک بار اجرا کنید.</li>' +
    '<li>دوباره دکمه «تلاش دوباره» را بزنید.</li>' +
    '</ol>' +
    '<div class="actions"><button type="button" class="primary" id="retryBtn">تلاش دوباره</button></div>' +
    (detail ? '<details><summary>جزئیات فنی خطا</summary><pre>' + escapeHtml_(detail) + '</pre></details>' : '');
  return academyPageShell_('خطا در باز کردن آکادمی یادگیری شرکا', body);
}

function diagnoseSetup_() {
  const cfg = getConfig_();
  const items = [];
  const state = { ready: false, items: items, spreadsheetId: '', spreadsheetUrl: '' };

  let ss = null;
  if (!cfg.SPREADSHEET_ID) {
    items.push({ key: 'spreadsheet', ok: false, title: 'شیت داده‌ها', text: 'ساخته نشده است. setupAcademy آن را خودکار می‌سازد.' });
  } else {
    try {
      ss = SpreadsheetApp.openById(cfg.SPREADSHEET_ID);
      state.spreadsheetId = ss.getId();
      try { state.spreadsheetUrl = ss.getUrl(); } catch (e) { state.spreadsheetUrl = ''; }
      items.push({ key: 'spreadsheet', ok: true, title: 'شیت داده‌ها', text: 'وجود دارد.' });
    } catch (e) {
      items.push({ key: 'spreadsheet', ok: false, title: 'شیت داده‌ها', text: 'پیدا نشد یا باز نشد. setupAcademy دوباره آن را می‌سازد.' });
    }
  }

  let usersOk = false;
  let adminOk = false;
  if (ss) {
    try {
      const users = ss.getSheetByName(cfg.USERS_SHEET);
      if (!users || users.getLastRow() === 0) {
        items.push({ key: 'users', ok: false, title: 'برگ کاربران', text: 'برگ Users وجود ندارد. setupAcademy آن را می‌سازد.' });
      } else {
        const rows = users.getDataRange().getValues();
        const header = rows[0].map(function (h) { return String(h || '').trim(); });
        usersOk = header[2] === 'username';
        if (!usersOk) {
          items.push({ key: 'users', ok: false, title: 'برگ کاربران', text: 'ستون‌های برگ Users با نسخه جدید هم‌خوان نیست. اگر داده مهمی ندارد، این برگ را پاک کنید و setupAcademy را دوباره اجرا کنید.' });
        } else {
          for (let i = 1; i < rows.length; i++) {
            const role = String(rows[i][6] || '').trim();
            const status = String(rows[i][8] || 'active').trim().toLowerCase();
            if (role === 'admin' && status !== 'disabled') { adminOk = true; break; }
          }
          items.push({ key: 'admin', ok: adminOk, title: 'کاربر مدیر', text: adminOk ? 'ساخته شده است.' : 'هنوز ساخته نشده است. setupAcademy آن را از ADMIN_USERNAME و ADMIN_PASSWORD می‌سازد.' });
        }
      }
    } catch (e) {
      items.push({ key: 'users', ok: false, title: 'برگ کاربران', text: 'خواندن برگ Users ممکن نشد.' });
    }
  }

  let folderOk = false;
  if (!cfg.ROOT_FOLDER_ID) {
    items.push({ key: 'folder', ok: false, title: 'پوشه تیم‌ها', text: 'ساخته نشده است. setupAcademy آن را در گوگل‌درایو می‌سازد.' });
  } else {
    try {
      const root = DriveApp.getFolderById(cfg.ROOT_FOLDER_ID);
      const names = [];
      const it = root.getFolders();
      while (it.hasNext()) names.push(String(it.next().getName()).toLowerCase());
      let checkTeams = TEAM_CONFIG;
      try {
        const ts = ss ? ss.getSheetByName(cfg.TEAMS_SHEET) : null;
        if (ts && ts.getLastRow() > 1) {
          const trows = ts.getDataRange().getValues();
          const list = [];
          for (let i = 1; i < trows.length; i++) {
            const key = String(trows[i][0] || '').trim();
            if (!key) continue;
            const aliases = String(trows[i][2] || '').split(/\|/).map(function (x) { return x.trim(); }).filter(Boolean);
            list.push({ key: key, name: String(trows[i][1] || key), aliases: aliases });
          }
          if (list.length) checkTeams = list;
        }
      } catch (e) { checkTeams = TEAM_CONFIG; }
      const missing = checkTeams.filter(function (team) {
        return !(team.aliases || []).concat([team.name]).some(function (a) { return names.indexOf(String(a).toLowerCase()) !== -1; });
      });
      folderOk = missing.length === 0;
      items.push({ key: 'folder', ok: folderOk, title: 'پوشه تیم‌ها', text: folderOk ? 'پوشه همه تیم‌ها وجود دارند (' + checkTeams.length + ' تیم).' : 'بعضی پوشه‌های تیم وجود ندارند. setupAcademy آن‌ها را خودکار می‌سازد.' });
    } catch (e) {
      items.push({ key: 'folder', ok: false, title: 'پوشه تیم‌ها', text: 'پوشه اصلی درایو پیدا نشد یا قابل دسترسی نیست. setupAcademy دوباره آن را می‌سازد.' });
    }
  }

  // اگر شیت و برگ کاربران سالم است، برگ‌های دیگر را همین حالا بساز (خودترمیمی بدون خطا).
  if (ss && usersOk) {
    try {
      academySheetSpecs_().forEach(function (spec) { ensureSheetOn_(ss, spec.name, spec.headers); });
    } catch (e) { /* setupAcademy دوباره درست می‌کند */ }
  }

  state.ready = !!(ss && usersOk && adminOk && folderOk);
  return state;
}

function assertAcademyReady_() {
  const cfg = getConfig_();
  if (!cfg.SPREADSHEET_ID) throw setupNeeded_('شیت داده‌ها هنوز ساخته نشده است. تابع setupAcademy را یک بار اجرا کنید.');
  const readyKey = 'ready_v1';
  if (cacheGet_(readyKey)) return true;
  let ss;
  try { ss = SpreadsheetApp.openById(cfg.SPREADSHEET_ID); }
  catch (e) { throw setupNeeded_('شیت داده‌ها پیدا نشد. تابع setupAcademy را یک بار اجرا کنید.'); }
  const users = ss.getSheetByName(cfg.USERS_SHEET);
  if (!users || users.getLastRow() < 2) throw setupNeeded_('هنوز کاربر مدیری ساخته نشده است. تابع setupAcademy را یک بار اجرا کنید.');
  const header = users.getRange(1, 1, 1, USER_HEADERS.length).getValues()[0].map(function (h) { return String(h || '').trim(); });
  if (header[2] !== 'username') throw setupNeeded_('برگ Users با نسخه جدید هم‌خوان نیست. اگر داده مهمی ندارد، آن را پاک کنید و setupAcademy را دوباره اجرا کنید.');
  cachePut_(readyKey, { ok: true }, CONFIG.CACHE_SECONDS);
  return true;
}

/* ---------------- کش ---------------- */

function cacheGet_(key) {
  try {
    const raw = CacheService.getScriptCache().get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}

function cachePut_(key, value, ttl) {
  try {
    CacheService.getScriptCache().put(key, JSON.stringify(value), ttl || CONFIG.CACHE_SECONDS);
  } catch (e) { /* مقدار بزرگ‌تر از حد کش؛ نادیده گرفته می‌شود */ }
}

function cacheRemove_(keys) {
  try {
    const cache = CacheService.getScriptCache();
    const all = [];
    (keys || []).forEach(function (k) {
      all.push(k);
      const metaRaw = cache.get(k + '__meta');
      if (metaRaw) {
        all.push(k + '__meta');
        try {
          const meta = JSON.parse(metaRaw);
          for (let i = 0; i < (meta.chunks || 0); i++) all.push(k + '__c' + i);
        } catch (e) { /* بی‌اثر */ }
      }
    });
    cache.removeAll(all);
  } catch (e) { /* بی‌اثر */ }
}

function presenceVersion_() {
  let v = '0';
  try { v = String(PropertiesService.getScriptProperties().getProperty('ACADEMY_PRESENCE_VERSION') || '0'); } catch (e) { v = '0'; }
  return v;
}

function bumpPresenceVersion_() {
  try {
    let cur = Number(PropertiesService.getScriptProperties().getProperty('ACADEMY_PRESENCE_VERSION') || 0) || 0;
    cur++;
    PropertiesService.getScriptProperties().setProperty('ACADEMY_PRESENCE_VERSION', String(cur));
  } catch (e) { /* بی‌اثر */ }
}

/* نسخه داده: هر نوشتن مهم آن را بالا می‌برد تا کش‌های وابسته خودکار کهنه نشوند. */
function dataVersion_() {
  if (_dataVerMemo !== null) return _dataVerMemo;
  let v = '0';
  try { v = String(PropertiesService.getScriptProperties().getProperty('ACADEMY_DATA_VERSION') || '0'); } catch (e) { v = '0'; }
  _dataVerMemo = v;
  return v;
}

function bumpDataVersion_() {
  _dataVerMemo = null;
  try {
    const id = PropertiesService.getScriptProperties().getId ? PropertiesService.getScriptProperties().getId() : '';
    const lock = LockService.getScriptLock();
    const key = 'datav_' + id;
    if (lock.tryLock(10000)) {
      try {
        let cur = Number(PropertiesService.getScriptProperties().getProperty('ACADEMY_DATA_VERSION') || 0) || 0;
        cur++;
        PropertiesService.getScriptProperties().setProperty('ACADEMY_DATA_VERSION', String(cur));
      } finally { lock.releaseLock(); }
    }
  } catch (e) { /* بی‌اثر؛ حداکثر کش کوتاه قدیمی می‌ماند */ }
  return dataVersion_();
}

function usersVersion_() {
  if (_usersVerMemo !== null) return _usersVerMemo;
  let v = '0';
  try { v = String(PropertiesService.getScriptProperties().getProperty('ACADEMY_USERS_VERSION') || '0'); } catch (e) { v = '0'; }
  _usersVerMemo = v;
  return v;
}

function bumpUsersVersion_() {
  _usersVerMemo = null;
  try {
    let cur = Number(PropertiesService.getScriptProperties().getProperty('ACADEMY_USERS_VERSION') || 0) || 0;
    cur++;
    PropertiesService.getScriptProperties().setProperty('ACADEMY_USERS_VERSION', String(cur));
  } catch (e) { /* بی‌اثر */ }
  return usersVersion_();
}

/* نسخه پیشرفت/آزمون جدا از نسخه محتواست تا ثبت هم‌زمان ۵۰ آزمون، کش آزمون‌ها و محتوا را باطل نکند. */
function attemptVersion_() {
  if (_attemptVerMemo !== null) return _attemptVerMemo;
  let v = '0';
  try { v = String(PropertiesService.getScriptProperties().getProperty('ACADEMY_ATTEMPT_VERSION') || '0'); } catch (e) { v = '0'; }
  _attemptVerMemo = v;
  return v;
}

function bumpAttemptVersion_() {
  _attemptVerMemo = null;
  try {
    // بدون قفل: زمان + مقدار تصادفی تا حتی دو درخواست در یک میلی‌ثانیه هم نسخه یکتا بگیرند.
    PropertiesService.getScriptProperties().setProperty('ACADEMY_ATTEMPT_VERSION', String(Date.now()) + '_' + String(Math.random()).slice(2, 8));
  } catch (e) { /* بی‌اثر */ }
  return attemptVersion_();
}

function progressVersion_() {
  return dataVersion_() + '_' + attemptVersion_();
}

function notificationVersion_() {
  if (_notifVerMemo !== null) return _notifVerMemo;
  let v = '0';
  try { v = String(PropertiesService.getScriptProperties().getProperty('ACADEMY_NOTIFICATION_VERSION') || '0'); } catch (e) { v = '0'; }
  _notifVerMemo = v;
  return v;
}

function bumpNotificationVersion_() {
  _notifVerMemo = null;
  try {
    let cur = Number(PropertiesService.getScriptProperties().getProperty('ACADEMY_NOTIFICATION_VERSION') || 0) || 0;
    cur++;
    PropertiesService.getScriptProperties().setProperty('ACADEMY_NOTIFICATION_VERSION', String(cur));
  } catch (e) { /* بی‌اثر */ }
  return notificationVersion_();
}

/* کش ارزش‌های بزرگ: شکستن به تکه‌های امن (زیر سقف ۱۰۰ کیلوبایت هر کلید CacheService). */
const CACHE_BIG_CHUNK = 45000;
function cacheGetBig_(key) {
  let meta = null;
  let s = '';
  try {
    const cache = CacheService.getScriptCache();
    const metaRaw = cache.get(key + '__meta');
    if (!metaRaw) return null;
    meta = JSON.parse(metaRaw);
    if (!meta || !meta.chunks) return null;
    for (let i = 0; i < meta.chunks; i++) {
      const part = cache.get(key + '__c' + i);
      if (part === null || part === undefined) return null;
      s += part;
    }
  } catch (e) { return null; }
  try { return JSON.parse(s); } catch (e) { return null; }
}

function cachePutBig_(key, value, ttl) {
  try {
    const s = JSON.stringify(value);
    const chunks = Math.max(1, Math.ceil(s.length / CACHE_BIG_CHUNK));
    if (chunks > 20) return false;
    const oldMeta = cacheGet_(key + '__meta');
    const oldCount = oldMeta && oldMeta.chunks ? oldMeta.chunks : 0;
    for (let i = 0; i < chunks; i++) {
      CacheService.getScriptCache().put(key + '__c' + i, s.slice(i * CACHE_BIG_CHUNK, (i + 1) * CACHE_BIG_CHUNK), ttl || CONFIG.CACHE_SECONDS);
    }
    for (let i = chunks; i < oldCount; i++) cacheRemove_([key + '__c' + i]);
    cachePut_(key + '__meta', { chunks: chunks }, ttl);
    return true;
  } catch (e) { return false; }
}

/* ---------------- شیت‌ها ---------------- */

function academySheetSpecs_() {
  const cfg = getConfig_();
  return [
    { name: cfg.QUIZ_SHEET, headers: QUIZ_HEADERS },
    { name: cfg.ATTEMPTS_SHEET, headers: ATTEMPTS_HEADERS },
    { name: cfg.PATHS_SHEET, headers: PATH_HEADERS },
    { name: cfg.VIEWS_SHEET, headers: VIEW_HEADERS },
    { name: cfg.ATTEMPTS_ARCHIVE_SHEET, headers: ATTEMPTS_HEADERS },
    { name: cfg.AI_QUEUE_SHEET, headers: AI_QUEUE_HEADERS },
    { name: cfg.QUESTIONS_SHEET, headers: QUESTION_HEADERS },
    { name: cfg.LESSON_GAPS_SHEET, headers: LESSON_GAPS_HEADERS },
    { name: cfg.GLOBAL_EXAMS_SHEET, headers: GLOBAL_EXAM_HEADERS },
    { name: cfg.NOTIFICATIONS_SHEET, headers: NOTIFICATION_HEADERS },
    { name: cfg.TEAM_REVIEWS_SHEET, headers: TEAM_REVIEW_HEADERS },
    { name: cfg.EXAM_HISTORY_SHEET, headers: EXAM_HISTORY_HEADERS },
    { name: cfg.USERS_SHEET, headers: USER_HEADERS },
    { name: cfg.TEAMS_SHEET, headers: TEAMS_HEADERS }
  ];
}

function sheetHeadersFor_(name) {
  const found = academySheetSpecs_().filter(function (spec) { return spec.name === name; })[0];
  return found ? found.headers : [];
}

function findFolderByName_(name) {
  try {
    const it = DriveApp.getFoldersByName(name);
    if (it && it.hasNext()) return it.next();
  } catch (e) { /* بی‌اثر */ }
  return null;
}

function findSpreadsheetByName_(name, root) {
  const target = String(name || '').trim();
  if (!target) return null;
  function matches(file) {
    try {
      if (file.getMimeType && file.getMimeType() !== 'application/vnd.google-apps.spreadsheet') return false;
      if (String(file.getName()).trim() !== target) return false;
      return true;
    } catch (e) { return false; }
  }
  if (root) {
    try {
      const it = root.getFiles();
      while (it && it.hasNext()) {
        const f = it.next();
        if (matches(f)) return SpreadsheetApp.openById(f.getId());
      }
    } catch (e) { /* ادامه با جست‌وجوی کلی */ }
  }
  try {
    const all = DriveApp.getFilesByName(target);
    while (all && all.hasNext()) {
      const f = all.next();
      if (matches(f)) return SpreadsheetApp.openById(f.getId());
    }
  } catch (e) { /* بی‌اثر */ }
  return null;
}

function ensureRootFolder_() {
  const props = PropertiesService.getScriptProperties();
  const cfg = getConfig_();
  let root = null;
  if (cfg.ROOT_FOLDER_ID) {
    try { root = DriveApp.getFolderById(cfg.ROOT_FOLDER_ID); } catch (e) { root = null; }
  }
  if (!root) root = findFolderByName_(ACADEMY_ROOT_NAME);
  if (!root) root = DriveApp.createFolder(ACADEMY_ROOT_NAME);
  if (props.getProperty('ROOT_FOLDER_ID') !== root.getId()) {
    props.setProperty('ROOT_FOLDER_ID', root.getId());
    _cfgMemo = null;
  }
  return root;
}

function ensureAcademySpreadsheet_(root) {
  const props = PropertiesService.getScriptProperties();
  const cfg = getConfig_();
  let ss = null;
  let created = false;
  let source = 'configured';
  if (cfg.SPREADSHEET_ID) {
    try { ss = SpreadsheetApp.openById(cfg.SPREADSHEET_ID); } catch (e) { ss = null; }
  }
  if (!ss) {
    // اگر شناسه تنظیم‌شده نبود یا باز نشد، پیش از ساختن شیت جدید، شیت موجود با همان نام را پیدا کن
    // تا setupAcademy داده‌ها را به شیت تازه و جدا منتقل نکند.
    ss = findSpreadsheetByName_(ACADEMY_SPREADSHEET_NAME, root);
    if (ss) {
      source = 'found-by-name';
    } else {
      ss = SpreadsheetApp.create(ACADEMY_SPREADSHEET_NAME);
      created = true;
      source = 'created';
    }
    props.setProperty('ACADEMY_SPREADSHEET_ID', ss.getId());
    props.setProperty('ACADEMY_SPREADSHEET_SOURCE', source);
    _cfgMemo = null;
  } else if (!props.getProperty('ACADEMY_SPREADSHEET_SOURCE')) {
    props.setProperty('ACADEMY_SPREADSHEET_SOURCE', 'configured');
  }
  if (created && root) {
    try { DriveApp.getFileById(ss.getId()).moveTo(root); } catch (e) { /* در ریشه درایو می‌ماند */ }
  }
  return { ss: ss, created: created, source: source };
}

function removeEmptyDefaultSheets_(ss) {
  try {
    const keep = academySheetSpecs_().map(function (spec) { return spec.name; });
    ss.getSheets().forEach(function (sh) {
      if (keep.indexOf(sh.getName()) === -1 && sh.getLastRow() === 0) {
        try { ss.deleteSheet(sh); } catch (e) { /* بی‌اثر */ }
      }
    });
  } catch (e) { /* بی‌اثر */ }
}

function ensureAcademySheets_(ss) {
  academySheetSpecs_().forEach(function (spec) {
    ensureSheetOn_(ss, spec.name, spec.headers);
  });
}

function setupAcademy() {
  const root = ensureRootFolder_();
  const made = ensureAcademySpreadsheet_(root);
  const ss = made.ss;
  ensureAcademySheets_(ss);
  if (made.created) removeEmptyDefaultSheets_(ss);
  _teamsMemo = null;
  cacheRemove_(['teams_v1', 'academy_sheets_ready_v1']);
  seedDefaultTeams_();
  loadTeams_();
  syncTeamFolders_();
  cachePut_('academy_sheets_ready_v1', { ok: true }, CONFIG.CACHE_SECONDS);
  ensurePasswordKey_();
  invalidateUsersCache_();
  cacheRemove_(['quizmeta_v1', 'paths_v1', 'ready_v1']);
  bumpDataVersion_();
  const admin = setupInitialAdmin_();
  let aiTrigger = false;
  try { aiTrigger = ensureAiTrigger_(); } catch (e) { aiTrigger = false; }
  let reminderTrigger = false;
  try { reminderTrigger = ensureReminderTrigger_(); } catch (e) { reminderTrigger = false; }
  const adminNote = admin.created
    ? (admin.generatedPassword
      ? ' کاربر مدیر ' + admin.username + ' ساخته شد. پسورد موقت: ' + admin.password + ' (در اولین ورود باید عوض شود).'
      : ' کاربر مدیر ' + admin.username + ' ساخته شد و باید پسورد اولیه را در اولین ورود عوض کند.')
    : ' کاربر مدیر ' + admin.username + ' از قبل وجود دارد.';
  const triggerNote = (aiTrigger
    ? ' زمان‌بند صف هوش مصنوعی فعال است (هر ۵ دقیقه).'
    : ' ساخت زمان‌بند خودکار صف ممکن نشد؛ در پنل مدیریت تب هوش مصنوعی دکمه «ساخت زمان‌بند خودکار» را بزنید یا دسترسی‌ها را یک بار تأیید کنید.') +
    (reminderTrigger
      ? ' زمان‌بند یادآوری درس‌ها فعال است (روزانه ساعت ۹ صبح).'
      : ' ساخت زمان‌بند یادآوری درس‌ها ممکن نشد؛ در پنل مدیریت تب هوش مصنوعی دکمه «ساخت زمان‌بند یادآوری» را بزنید یا دسترسی‌ها را یک بار تأیید کنید.');
  const message = 'ساختار داده‌های آکادمی آماده شد.' + adminNote + triggerNote + ' شیت داده فعال: ' + ACADEMY_SPREADSHEET_NAME + ' — شناسه: ' + ss.getId() + ' — نشانی: ' + ss.getUrl();
  try { console.log(message); } catch (e) { /* بی‌اثر */ }
  return {
    ok: true,
    spreadsheetUrl: ss.getUrl(),
    spreadsheetId: ss.getId(),
    spreadsheetName: ACADEMY_SPREADSHEET_NAME,
    spreadsheetSource: made.source,
    spreadsheetCreated: !!made.created,
    rootFolderId: root.getId(),
    adminUsername: admin.username,
    adminCreated: admin.created,
    adminPassword: (admin.created && admin.generatedPassword) ? admin.password : '',
    aiTrigger: aiTrigger,
    reminderTrigger: reminderTrigger,
    teamsCount: loadTeams_().length,
    message: message
  };
}

function ensureSheetOn_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  const list = headers || [];
  if (!list.length) return sheet;
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, list.length).setValues([list]);
    return sheet;
  }
  // سرستون‌ها و داده‌های موجود هرگز بازنویسی نمی‌شوند؛ فقط خانه‌های خالی سرستون پر می‌شود.
  const current = sheet.getRange(1, 1, 1, list.length).getValues()[0].map(function (h) {
    return String(h === null || h === undefined ? '' : h).trim();
  });
  let changed = false;
  for (let i = 0; i < list.length; i++) {
    if (!current[i]) { current[i] = list[i]; changed = true; }
  }
  if (changed) sheet.getRange(1, 1, 1, list.length).setValues([current]);
  return sheet;
}

function getSpreadsheet_() {
  const cfg = getConfig_();
  let ss = null;
  if (cfg.SPREADSHEET_ID) {
    try { ss = SpreadsheetApp.openById(cfg.SPREADSHEET_ID); } catch (e) { ss = null; /* شیت حذف شده؛ از نو ساخته می‌شود */ }
  }
  if (ss) {
    // یک بار برگ‌های جامانده (از جمله Teams) را می‌سازد تا شیت از ابتدا کامل دیده شود.
    if (!cacheGet_('academy_sheets_ready_v1')) {
      try {
        ensureAcademySheets_(ss);
        cachePut_('academy_sheets_ready_v1', { ok: true }, CONFIG.CACHE_SECONDS);
      } catch (e) { /* برگ‌ها هنگام نیاز ساخته می‌شوند */ }
    }
    return ss;
  }
  const root = ensureRootFolder_();
  const made = ensureAcademySpreadsheet_(root);
  ensureAcademySheets_(made.ss);
  if (made.created) removeEmptyDefaultSheets_(made.ss);
  cachePut_('academy_sheets_ready_v1', { ok: true }, CONFIG.CACHE_SECONDS);
  return made.ss;
}

/* فقط برگ لازم بررسی/ساخته می‌شود؛ نه هر ۹ برگ در هر درخواست. */
function ensureSheet_(name, headers) {
  const ss = getSpreadsheet_();
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ensureSheetOn_(ss, name, headers || sheetHeadersFor_(name));
  return sheet;
}

function getSheetOrNull_(name) {
  return getSpreadsheet_().getSheetByName(name);
}

/* ---------------- کاربران و نقش‌ها (منبع: Auth.gs) ---------------- */

function requireRole_(user, roles) {
  if (roles.indexOf(user.role) === -1) throw new Error('شما دسترسی لازم برای این عملیات را ندارید.');
}

function requireAdmin_(user) {
  requireRole_(user, ['admin']);
}

function publicUser_(user) {
  return {
    userId: user.userId,
    username: user.username,
    fullName: user.fullName || user.name || '',
    name: user.name || user.fullName || '',
    role: user.role,
    teams: user.teams,
    status: user.status || 'active',
    mustChangePassword: !!user.mustChangePassword
  };
}

/* ---------------- Drive ---------------- */

function hasAdvancedDrive_() {
  return typeof Drive !== 'undefined' && Drive && Drive.Files && typeof Drive.Files.list === 'function';
}

function escapeQuery_(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function driveGetMeta_(id) {
  const safeId = requireId_(id, 'شناسه درایو');
  const key = 'meta_' + safeId;
  const cached = cacheGet_(key);
  if (cached) return cached;

  let meta;
  if (hasAdvancedDrive_()) {
    const m = Drive.Files.get(safeId, { fields: 'id,name,mimeType,parents', supportsAllDrives: true });
    meta = { id: m.id, name: m.name || '', mimeType: m.mimeType || '', parents: m.parents || [] };
  } else {
    const f = DriveApp.getFileById(safeId);
    const parents = [];
    const it = f.getParents();
    while (it.hasNext()) parents.push(it.next().getId());
    meta = { id: f.getId(), name: f.getName(), mimeType: f.getMimeType(), parents: parents };
  }
  cachePut_(key, meta, CONFIG.CACHE_SECONDS);
  return meta;
}

/* نام واقعی فایل درایو برای نمایش در فهرست‌ها؛ عنوان دستی خالی یا عمومی جای آن را نمی‌گیرد. */
function realItemName_(itemId, fallback) {
  try {
    const m = driveGetMeta_(itemId);
    const n = cleanText_(m && m.name, 200);
    if (n) return n;
  } catch (e) { /* فایل حذف شده یا دسترسی ندارد */ }
  const f = cleanText_(fallback, 200);
  return (f && f !== 'محتوای آموزشی') ? f : 'محتوای آموزشی';
}

function listChildFolders_(parentId) {
  const safeParent = requireId_(parentId, 'شناسه پوشه');
  const key = 'childfolders_v' + dataVersion_() + '_' + safeParent;
  const cached = cacheGet_(key);
  if (cached) return cached;

  const out = [];
  if (hasAdvancedDrive_()) {
    let pageToken = '';
    do {
      const res = Drive.Files.list({
        q: "'" + escapeQuery_(safeParent) + "' in parents and trashed = false and mimeType = '" + FOLDER_MIME + "'",
        pageSize: 1000,
        pageToken: pageToken || undefined,
        fields: 'nextPageToken,files(id,name)',
        supportsAllDrives: true,
        includeItemsFromAllDrives: true
      });
      (res.files || []).forEach(function (f) { out.push({ id: f.id, name: f.name }); });
      pageToken = res.nextPageToken || '';
    } while (pageToken);
  } else {
    const it = DriveApp.getFolderById(safeParent).getFolders();
    while (it.hasNext()) {
      const f = it.next();
      out.push({ id: f.getId(), name: f.getName() });
    }
  }
  cachePut_(key, out, CONFIG.CACHE_SECONDS);
  return out;
}

/* فهرست فرزندان پوشه: یک بار از درایو خوانده و در کش نگه داشته می‌شود؛ بعد از تغییر کتابخانه نسخه داده عوض می‌شود. */
function listAllChildren_(folderId) {
  const safeFolder = requireId_(folderId, 'شناسه پوشه');
  const key = 'children_v' + dataVersion_() + '_' + safeFolder;
  const cached = cacheGet_(key);
  if (cached) return cached;
  const out = [];
  if (hasAdvancedDrive_()) {
    let pageToken = '';
    do {
      const res = Drive.Files.list({
        q: "'" + escapeQuery_(safeFolder) + "' in parents and trashed = false",
        pageSize: 1000,
        pageToken: pageToken || undefined,
        fields: 'nextPageToken,files(id,name,mimeType,modifiedTime,size,webViewLink,thumbnailLink)',
        supportsAllDrives: true,
        includeItemsFromAllDrives: true
      });
      (res.files || []).forEach(function (f) { out.push(mapDriveResult_(f)); });
      pageToken = res.nextPageToken || '';
    } while (pageToken && out.length < 2000);
  } else {
    const folder = DriveApp.getFolderById(safeFolder);
    const fit = folder.getFolders();
    while (fit.hasNext()) out.push(driveAppEntry_(fit.next(), true, FOLDER_MIME, '', ''));
    const it = folder.getFiles();
    while (it.hasNext()) {
      const f = it.next();
      const mime = f.getMimeType();
      let size = '';
      try { size = formatSize_(f.getSize()); } catch (e) { size = ''; }
      out.push(driveAppEntry_(f, false, mime, size, ''));
    }
  }
  out.sort(function (a, b) {
    if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
    return a.name.localeCompare(b.name, 'fa');
  });
  cachePut_(key, out, CONFIG.CACHE_SECONDS);
  return out;
}

function driveAppListAll_(folderId, typeFilter, searchText) {
  const needle = String(searchText || '').toLowerCase();
  return listAllChildren_(folderId).filter(function (it) {
    if (typeFilter === 'folder' && it.kind !== 'folder') return false;
    if (typeFilter === 'file' && it.kind === 'folder') return false;
    if (needle && String(it.name || '').toLowerCase().indexOf(needle) === -1) return false;
    return true;
  });
}

function driveAppEntry_(f, isFolder, mime, size, thumbnail) {
  let modified = '';
  try { modified = f.getLastUpdated().toISOString(); } catch (e) { modified = ''; }
  return {
    id: f.getId(),
    name: f.getName(),
    mimeType: isFolder ? FOLDER_MIME : mime,
    kind: isFolder ? 'folder' : 'file',
    modified: modified,
    size: isFolder ? '' : size,
    url: f.getUrl(),
    thumbnail: isFolder ? '' : thumbnail,
    icon: isFolder ? 'FOLDER' : fileIcon_(mime)
  };
}

function mapDriveResult_(f) {
  const kind = f.mimeType === FOLDER_MIME ? 'folder' : 'file';
  return {
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    kind: kind,
    modified: f.modifiedTime || '',
    size: formatSize_(f.size),
    url: f.webViewLink || ('https://drive.google.com/open?id=' + encodeURIComponent(f.id)),
    thumbnail: f.thumbnailLink || '',
    icon: fileIcon_(f.mimeType)
  };
}

function getRootFolderMeta_() {
  const cfg = getConfig_();
  if (cfg.ROOT_FOLDER_ID) {
    try { return driveGetMeta_(cfg.ROOT_FOLDER_ID); } catch (e) { /* پوشه حذف شده؛ دوباره ساخته می‌شود */ }
  }
  const root = ensureRootFolder_();
  return { id: root.getId(), name: root.getName(), mimeType: FOLDER_MIME, parents: [] };
}

function allTeamFolders_() {
  const key = 'teamfolders_v' + dataVersion_();
  const cached = cacheGet_(key);
  if (cached) return cached;
  const root = getRootFolderMeta_();
  const folders = listChildFolders_(root.id);
  const out = loadTeams_().map(function (team) {
    let folder = team.folderId ? folders.find(function (f) { return f.id === team.folderId; }) : null;
    if (!folder) {
      const cands = teamFolderCandidates_(team);
      folder = folders.find(function (f) { return cands.indexOf(String(f.name).trim().toLowerCase()) !== -1; });
    }
    if (!folder) return null;
    if (team.folderId !== folder.id) team.folderId = folder.id;
    return {
      id: folder.id, key: team.key, name: team.name, color: team.color || 'blue',
      icon: team.icon || '◈', aliases: (team.aliases || []).slice()
    };
  }).filter(Boolean);
  cachePut_(key, out, CONFIG.CACHE_SECONDS);
  return out;
}

function findTeamFolders_(user) {
  const userKeys = user.teams || [];
  return allTeamFolders_()
    .filter(function (t) { return userKeys.indexOf(t.key) !== -1; })
    .map(function (t) {
      return { id: t.id, key: t.key, name: t.name, color: t.color || 'blue', icon: t.icon || '◈', mimeType: FOLDER_MIME };
    });
}

function isWithinTeam_(targetId, teamRootId) {
  if (!isDriveId_(targetId) || !isDriveId_(teamRootId)) return false;
  if (targetId === teamRootId) return true;
  let current = targetId;
  for (let i = 0; i < 30; i++) {
    let meta;
    try { meta = driveGetMeta_(current); } catch (e) { return false; }
    const parents = meta.parents || [];
    if (parents.indexOf(teamRootId) !== -1) return true;
    if (!parents.length) return false;
    current = parents[0];
    if (current === teamRootId) return true;
  }
  return false;
}

function findTeamOfItem_(itemId, teamFolders) {
  if (!isDriveId_(itemId)) return null;
  for (let i = 0; i < teamFolders.length; i++) {
    if (isWithinTeam_(itemId, teamFolders[i].id)) return teamFolders[i];
  }
  return null;
}

function assertItemInTeam_(itemId, teamFolders) {
  const team = findTeamOfItem_(itemId, teamFolders);
  if (!team) throw new Error('به این محتوا دسترسی ندارید.');
  return team;
}

/* ---------------- کمکی‌ها ---------------- */

function fileIcon_(mime) {
  if (mime === 'application/pdf') return 'PDF';
  if (mime && mime.indexOf('video/') === 0) return 'VIDEO';
  if (mime && mime.indexOf('image/') === 0) return 'IMAGE';
  if (mime && mime.indexOf('spreadsheet') !== -1) return 'SHEET';
  if (mime && mime.indexOf('presentation') !== -1) return 'SLIDE';
  if (mime && mime.indexOf('document') !== -1) return 'DOC';
  if (mime === FOLDER_MIME) return 'FOLDER';
  return 'FILE';
}

function formatSize_(bytes) {
  if (!bytes) return '';
  const n = Number(bytes);
  if (!isFinite(n) || n <= 0) return '';
  if (n > 1048576) return (n / 1048576).toFixed(1) + ' MB';
  return Math.max(1, Math.round(n / 1024)) + ' KB';
}
