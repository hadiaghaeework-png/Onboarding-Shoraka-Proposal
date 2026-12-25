/*******************************************************
 * آکادمی یادگیری بیمه‌بازار | هسته سرور
 *
 * فایل‌های سرور: Code.gs (هسته) ، Learning.gs (آزمون، مسیر، پیشرفت) ، Admin.gs (مدیریت و گزارش)
 * پیش از استقرار:
 *  ۱) در Project Settings > Script properties مقدار ROOT_FOLDER_ID را بگذارید.
 *  ۲) تابع setupAcademy را یک بار اجرا کنید.
 *  ۳) وب‌اپ را با Execute as: User accessing the web app منتشر کنید.
 *  ۴) Advanced Drive API اختیاری است؛ در نبود آن از DriveApp استفاده می‌شود.
 *******************************************************/

const CONFIG = {
  ROOT_FOLDER_ID: '',
  SPREADSHEET_ID: '',
  PAGE_SIZE: 12,
  DEMO_MODE: false,
  QUIZ_SHEET: 'Quizzes',
  ATTEMPTS_SHEET: 'Attempts',
  ATTEMPTS_ARCHIVE_SHEET: 'AttemptsArchive',
  USERS_SHEET: 'Users',
  PATHS_SHEET: 'Paths',
  VIEWS_SHEET: 'Views',
  CACHE_SECONDS: 300,
  USERS_CACHE_SECONDS: 120,
  MAX_UPLOAD_BYTES: 5 * 1024 * 1024,
  MAX_PATH_ITEMS: 100
};

const TEAM_CONFIG = [
  { key: 'account', name: 'Account', aliases: ['Account', 'اکانت'], color: 'blue', icon: '◈' },
  { key: 'mlm', name: 'MLM', aliases: ['MLM'], color: 'orange', icon: '◇' },
  { key: 'bnpl', name: 'BNPL', aliases: ['BNPL'], color: 'green', icon: '▣' },
  { key: 'telesales', name: 'Tele Sales', aliases: ['Tele Sales', 'Telesales', 'تله‌سلز'], color: 'purple', icon: '◉' }
];

const TEAM_KEYS = TEAM_CONFIG.map(function (t) { return t.key; });
const ALLOWED_ROLES = ['admin', 'team_manager', 'learner'];
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const QUIZ_HEADERS = ['ItemId', 'ItemName', 'QuestionsJSON', 'PassScore', 'Active'];
const ATTEMPTS_HEADERS = ['Timestamp', 'Email', 'ItemId', 'ItemName', 'Score', 'Passed', 'AnswersJSON'];
const USER_HEADERS = ['Email', 'Name', 'Role', 'Teams', 'Active'];
const PATH_HEADERS = ['TeamKey', 'ItemId', 'Order', 'Title', 'Required'];
const VIEW_HEADERS = ['Email', 'ItemId', 'ViewedAt'];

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

/* ---------------- پیکربندی و ابزار ---------------- */

function getConfig_() {
  if (_cfgMemo) return _cfgMemo;
  const p = PropertiesService.getScriptProperties();
  const pageSize = Number(p.getProperty('PAGE_SIZE'));
  _cfgMemo = {
    ROOT_FOLDER_ID: String(p.getProperty('ROOT_FOLDER_ID') || CONFIG.ROOT_FOLDER_ID || '').trim(),
    SPREADSHEET_ID: String(p.getProperty('ACADEMY_SPREADSHEET_ID') || CONFIG.SPREADSHEET_ID || '').trim(),
    PAGE_SIZE: pageSize > 0 ? Math.min(Math.floor(pageSize), 50) : CONFIG.PAGE_SIZE,
    DEMO_MODE: parseBool_(p.getProperty('DEMO_MODE'), CONFIG.DEMO_MODE),
    QUIZ_SHEET: CONFIG.QUIZ_SHEET,
    ATTEMPTS_SHEET: CONFIG.ATTEMPTS_SHEET,
    ATTEMPTS_ARCHIVE_SHEET: CONFIG.ATTEMPTS_ARCHIVE_SHEET,
    USERS_SHEET: CONFIG.USERS_SHEET,
    PATHS_SHEET: CONFIG.PATHS_SHEET,
    VIEWS_SHEET: CONFIG.VIEWS_SHEET,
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

function parseTeams_(value) {
  const list = Array.isArray(value) ? value : String(value || '').split(/[,\s،]+/);
  const out = [];
  list.forEach(function (v) {
    const k = String(v || '').trim().toLowerCase();
    if (k && TEAM_KEYS.indexOf(k) !== -1 && out.indexOf(k) === -1) out.push(k);
  });
  return out;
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
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle('آکادمی یادگیری | بیمه‌بازار')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}

function include(filename) {
  if (!/^[A-Za-z0-9_]+$/.test(String(filename || ''))) throw new Error('نام فایل نامعتبر است.');
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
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
  try { CacheService.getScriptCache().removeAll(keys); } catch (e) { /* بی‌اثر */ }
}

/* ---------------- شیت‌ها ---------------- */

function setupAcademy() {
  const cfg = getConfig_();
  let ss;
  if (cfg.SPREADSHEET_ID) {
    ss = SpreadsheetApp.openById(cfg.SPREADSHEET_ID);
  } else {
    ss = SpreadsheetApp.create('داده‌های آکادمی یادگیری');
    PropertiesService.getScriptProperties().setProperty('ACADEMY_SPREADSHEET_ID', ss.getId());
    _cfgMemo = null;
  }

  ensureSheetOn_(ss, cfg.QUIZ_SHEET, QUIZ_HEADERS);
  ensureSheetOn_(ss, cfg.ATTEMPTS_SHEET, ATTEMPTS_HEADERS);
  ensureSheetOn_(ss, cfg.PATHS_SHEET, PATH_HEADERS);
  ensureSheetOn_(ss, cfg.VIEWS_SHEET, VIEW_HEADERS);
  ensureSheetOn_(ss, cfg.ATTEMPTS_ARCHIVE_SHEET, ATTEMPTS_HEADERS);

  const users = ensureSheetOn_(ss, cfg.USERS_SHEET, USER_HEADERS);
  let addedAdmin = '';
  if (users.getLastRow() === 1) {
    const email = (Session.getActiveUser().getEmail() || '').trim().toLowerCase();
    if (email) {
      users.appendRow([email, '', 'admin', TEAM_KEYS.join(','), true]);
      addedAdmin = email;
    }
  }

  cacheRemove_(['quizmeta_v1', 'users_v1', 'paths_v1']);
  return {
    ok: true,
    spreadsheetUrl: ss.getUrl(),
    adminEmail: addedAdmin,
    message: 'ساختار داده‌های آکادمی آماده شد.' + (addedAdmin
      ? ' ایمیل ' + addedAdmin + ' به‌عنوان مدیر ثبت شد.'
      : ' یک ردیف admin دستی در شیت Users بسازید.')
  };
}

function ensureSheetOn_(ss, name, headers) {
  const sheet = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sheet.getLastRow() === 0) sheet.appendRow(headers);
  return sheet;
}

function getSpreadsheet_() {
  const id = getConfig_().SPREADSHEET_ID;
  if (!id) throw new Error('ابتدا تابع setupAcademy را اجرا کنید.');
  return SpreadsheetApp.openById(id);
}

function ensureSheet_(name, headers) {
  return ensureSheetOn_(getSpreadsheet_(), name, headers);
}

function getSheetOrNull_(name) {
  return getSpreadsheet_().getSheetByName(name);
}

/* ---------------- کاربران و نقش‌ها ---------------- */

function loadUsers_() {
  const cfg = getConfig_();
  const cached = cacheGet_('users_v1');
  if (cached) return cached;

  const sheet = getSpreadsheet_().getSheetByName(cfg.USERS_SHEET);
  const map = {};
  if (sheet && sheet.getLastRow() > 1) {
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      const email = String(rows[i][0] || '').trim().toLowerCase();
      if (!email) continue;
      map[email] = {
        email: email,
        name: cleanText_(rows[i][1], 100),
        role: String(rows[i][2] || 'learner').trim(),
        teams: parseTeams_(rows[i][3]),
        active: toBoolCell_(rows[i][4], true)
      };
    }
  }
  cachePut_('users_v1', map, cfg.USERS_CACHE_SECONDS);
  return map;
}

function getUserContext_() {
  const cfg = getConfig_();
  const email = (Session.getActiveUser().getEmail() || '').trim().toLowerCase();
  const users = loadUsers_();
  const rec = email ? users[email] : null;

  if (rec && rec.active !== false) {
    if (ALLOWED_ROLES.indexOf(rec.role) === -1) throw new Error('نقش کاربر در شیت Users معتبر نیست.');
    const teams = rec.role === 'admin'
      ? TEAM_KEYS.slice()
      : rec.teams.filter(function (k) { return TEAM_KEYS.indexOf(k) !== -1; });
    return { email: email, name: rec.name || '', role: rec.role, teams: teams, demo: false };
  }

  // حالت نمایشی: فقط دیدن محتوا با نقش learner؛ هیچ اختیار مدیریتی ندارد.
  if (cfg.DEMO_MODE) {
    return {
      email: email || 'demo-viewer@demo.local',
      name: 'مهمان نمایشی',
      role: 'learner',
      teams: TEAM_KEYS.slice(),
      demo: true
    };
  }

  if (!email) throw new Error('ایمیل حساب گوگل قابل شناسایی نیست. تنظیمات انتشار وب‌اپ را بررسی کنید.');
  throw new Error('برای این حساب در آکادمی دسترسی تعریف نشده است.');
}

function requireRole_(user, roles) {
  if (roles.indexOf(user.role) === -1) throw new Error('شما دسترسی لازم برای این عملیات را ندارید.');
}

function requireAdmin_(user) {
  requireRole_(user, ['admin']);
}

function publicUser_(user) {
  return { email: user.email, name: user.name, role: user.role, teams: user.teams, demo: !!user.demo };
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

function listChildFolders_(parentId) {
  const safeParent = requireId_(parentId, 'شناسه پوشه');
  const key = 'childfolders_' + safeParent;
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

function listAllChildren_(folderId) {
  const safeFolder = requireId_(folderId, 'شناسه پوشه');
  const out = [];
  if (hasAdvancedDrive_()) {
    let pageToken = '';
    do {
      const res = Drive.Files.list({
        q: "'" + escapeQuery_(safeFolder) + "' in parents and trashed = false",
        pageSize: 1000,
        pageToken: pageToken || undefined,
        fields: 'nextPageToken,files(id,name,mimeType)',
        supportsAllDrives: true,
        includeItemsFromAllDrives: true
      });
      (res.files || []).forEach(function (f) { out.push({ id: f.id, name: f.name, mimeType: f.mimeType }); });
      pageToken = res.nextPageToken || '';
    } while (pageToken && out.length < 2000);
  } else {
    const folder = DriveApp.getFolderById(safeFolder);
    const fit = folder.getFolders();
    while (fit.hasNext()) {
      const f = fit.next();
      out.push({ id: f.getId(), name: f.getName(), mimeType: FOLDER_MIME });
    }
    const it = folder.getFiles();
    while (it.hasNext()) {
      const f = it.next();
      out.push({ id: f.getId(), name: f.getName(), mimeType: f.getMimeType() });
    }
  }
  return out;
}

function driveAppListAll_(folderId, typeFilter, searchText) {
  const folder = DriveApp.getFolderById(folderId);
  const needle = String(searchText || '').toLowerCase();
  const out = [];

  if (typeFilter !== 'file') {
    const it = folder.getFolders();
    while (it.hasNext()) {
      const f = it.next();
      if (needle && f.getName().toLowerCase().indexOf(needle) === -1) continue;
      out.push(driveAppEntry_(f, true, '', '', ''));
    }
  }
  if (typeFilter !== 'folder') {
    const it = folder.getFiles();
    while (it.hasNext()) {
      const f = it.next();
      if (needle && f.getName().toLowerCase().indexOf(needle) === -1) continue;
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
  return out;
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

function allTeamFolders_() {
  const cfg = getConfig_();
  if (!cfg.ROOT_FOLDER_ID) throw new Error('شناسه پوشه اصلی تنظیم نشده است. آن را در تنظیمات پروژه بگذارید.');
  const folders = listChildFolders_(cfg.ROOT_FOLDER_ID);
  return TEAM_CONFIG.map(function (team) {
    const folder = folders.find(function (f) {
      return team.aliases.some(function (alias) { return String(f.name).toLowerCase() === alias.toLowerCase(); });
    });
    return folder ? { id: folder.id, key: team.key, name: team.name } : null;
  }).filter(Boolean);
}

function findTeamFolders_(user) {
  return allTeamFolders_()
    .filter(function (t) { return user.teams.indexOf(t.key) !== -1; })
    .map(function (t) {
      const cfg = TEAM_CONFIG.find(function (x) { return x.key === t.key; });
      return { id: t.id, key: t.key, name: t.name, color: cfg.color, icon: cfg.icon, mimeType: FOLDER_MIME };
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
