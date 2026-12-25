/*******************************************************
 * آکادمی یادگیری بیمه‌بازار | نسخه پیشنهادی (Proposal)
 * Google Apps Script + Google Drive + Google Sheets
 *
 * پیش از استقرار:
 * ۱) در Project Settings > Script properties مقدار ROOT_FOLDER_ID را بگذارید.
 * ۲) تابع setupAcademy را یک بار اجرا و مجوزها را تأیید کنید.
 * ۳) وب‌اپ را با Execute as: User accessing the web app منتشر کنید.
 * ۴) Advanced Google Services > Drive API v3 اختیاری است؛ اگر نباشد از DriveApp استفاده می‌شود.
 *
 * فایل‌های شیت: Users, Quizzes, Attempts
 * *******************************************************/

const CONFIG = {
  ROOT_FOLDER_ID: '',        // ترجیحاً از Script Properties خوانده شود
  SPREADSHEET_ID: '',        // خالی باشد؛ setupAcademy می‌سازد و در Script Properties ذخیره می‌کند
  PAGE_SIZE: 12,
  DEMO_MODE: false,          // پیش‌فرض خاموش؛ در حالت روشن مهمان فقط learner است
  QUIZ_SHEET: 'Quizzes',
  ATTEMPTS_SHEET: 'Attempts',
  USERS_SHEET: 'Users',
  CACHE_SECONDS: 300,
  USERS_CACHE_SECONDS: 120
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

let _cfgMemo = null;

/* ------------------------- پیکربندی ------------------------- */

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
    USERS_SHEET: CONFIG.USERS_SHEET,
    CACHE_SECONDS: CONFIG.CACHE_SECONDS,
    USERS_CACHE_SECONDS: CONFIG.USERS_CACHE_SECONDS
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
  let list = [];
  if (Array.isArray(value)) list = value;
  else list = String(value || '').split(/[,\s،]+/);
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

function isDriveId_(value) {
  return /^[A-Za-z0-9_-]{5,100}$/.test(String(value || ''));
}

function requireId_(value, label) {
  const id = String(value || '').trim();
  if (!isDriveId_(id)) throw new Error((label || 'شناسه') + ' معتبر نیست.');
  return id;
}

/* ------------------------- نقطه ورود ------------------------- */

function doGet() {
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle('آکادمی یادگیری | بیمه‌بازار')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function include(filename) {
  if (!/^[A-Za-z0-9_]+$/.test(String(filename || ''))) throw new Error('نام فایل نامعتبر است.');
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/* ------------------------- کش ------------------------- */

function cacheGet_(key) {
  try {
    const raw = CacheService.getScriptCache().get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}

function cachePut_(key, value, ttl) {
  try {
    CacheService.getScriptCache().put(key, JSON.stringify(value), ttl || CONFIG.CACHE_SECONDS);
  } catch (e) { /* کش بزرگ‌تر از حد مجاز؛ نادیده گرفته می‌شود */ }
}

function cacheRemove_(keys) {
  try { CacheService.getScriptCache().removeAll(keys); } catch (e) { }
}

/* ------------------------- شیت‌ها ------------------------- */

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

  const quiz = ss.getSheetByName(cfg.QUIZ_SHEET) || ss.insertSheet(cfg.QUIZ_SHEET);
  if (quiz.getLastRow() === 0) quiz.appendRow(QUIZ_HEADERS);

  const attempts = ss.getSheetByName(cfg.ATTEMPTS_SHEET) || ss.insertSheet(cfg.ATTEMPTS_SHEET);
  if (attempts.getLastRow() === 0) attempts.appendRow(ATTEMPTS_HEADERS);

  const users = ss.getSheetByName(cfg.USERS_SHEET) || ss.insertSheet(cfg.USERS_SHEET);
  let addedAdmin = '';
  if (users.getLastRow() === 0) {
    users.appendRow(USER_HEADERS);
    const email = (Session.getActiveUser().getEmail() || '').trim().toLowerCase();
    if (email) {
      users.appendRow([email, '', 'admin', TEAM_KEYS.join(','), true]);
      addedAdmin = email;
    }
  }

  cacheRemove_(['quizmeta_v1', 'users_v1']);
  return {
    ok: true,
    spreadsheetUrl: ss.getUrl(),
    adminEmail: addedAdmin,
    message: 'ساختار داده‌های آکادمی آماده شد.' + (addedAdmin ? ' ایمیل ' + addedAdmin + ' به‌عنوان مدیر ثبت شد.' : ' ایمیل اجراکننده پیدا نشد؛ یک ردیف admin دستی در شیت Users بسازید.')
  };
}

function getSpreadsheet_() {
  const id = getConfig_().SPREADSHEET_ID;
  if (!id) throw new Error('ابتدا تابع setupAcademy را اجرا کنید.');
  return SpreadsheetApp.openById(id);
}

function ensureSheet_(name, headers) {
  const ss = getSpreadsheet_();
  const sheet = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sheet.getLastRow() === 0) sheet.appendRow(headers);
  return sheet;
}

/* ------------------------- کاربران و نقش‌ها ------------------------- */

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
        name: String(rows[i][1] || ''),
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
    const teams = rec.role === 'admin' ? TEAM_KEYS.slice() : rec.teams.filter(function (k) { return TEAM_KEYS.indexOf(k) !== -1; });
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

  if (!email) throw new Error('ایمیل حساب Google قابل شناسایی نیست. تنظیمات انتشار وب‌اپ را بررسی کنید.');
  throw new Error('برای این حساب در آکادمی دسترسی تعریف نشده است.');
}

function requireRole_(user, roles) {
  if (roles.indexOf(user.role) === -1) throw new Error('شما دسترسی لازم برای این عملیات را ندارید.');
}

function requireAdmin_(user) {
  requireRole_(user, ['admin']);
}

/* ------------------------- Drive ------------------------- */

function hasAdvancedDrive_() {
  return typeof Drive !== 'undefined' && Drive && Drive.Files && typeof Drive.Files.list === 'function';
}

function escapeQuery_(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function driveGetMeta_(id) {
  const safeId = requireId_(id, 'شناسه Drive');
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
      let modified = '';
      try { modified = f.getLastUpdated().toISOString(); } catch (e) { }
      out.push({
        id: f.getId(), name: f.getName(), mimeType: FOLDER_MIME, kind: 'folder',
        modified: modified, size: '', url: f.getUrl(), thumbnail: '', icon: 'FOLDER'
      });
    }
  }
  if (typeFilter !== 'folder') {
    const it = folder.getFiles();
    while (it.hasNext()) {
      const f = it.next();
      if (needle && f.getName().toLowerCase().indexOf(needle) === -1) continue;
      const mime = f.getMimeType();
      let modified = '';
      try { modified = f.getLastUpdated().toISOString(); } catch (e) { }
      let size = '';
      try { size = formatSize_(f.getSize()); } catch (e) { }
      out.push({
        id: f.getId(), name: f.getName(), mimeType: mime, kind: 'file',
        modified: modified, size: size, url: f.getUrl(), thumbnail: '', icon: fileIcon_(mime)
      });
    }
  }
  out.sort(function (a, b) {
    if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
    return a.name.localeCompare(b.name, 'fa');
  });
  return out;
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
  if (!cfg.ROOT_FOLDER_ID) throw new Error('ROOT_FOLDER_ID تنظیم نشده است. آن را در Project Settings > Script properties بگذارید.');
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
      return {
        id: t.id, key: t.key, name: t.name,
        color: cfg.color, icon: cfg.icon, mimeType: FOLDER_MIME
      };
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

/* ------------------------- آزمون‌ها ------------------------- */

function parseQuestions_(raw) {
  let parsed;
  try { parsed = JSON.parse(raw); } catch (e) { throw new Error('ساختار سوالات آزمون (QuestionsJSON) معتبر نیست.'); }
  return normalizeQuestions_(parsed);
}

function normalizeQuestions_(list) {
  if (!Array.isArray(list) || !list.length) throw new Error('آزمون باید حداقل یک سوال داشته باشد.');
  if (list.length > 100) throw new Error('تعداد سوالات آزمون حداکثر ۱۰۰ است.');
  return list.map(function (q, idx) {
    const num = idx + 1;
    if (!q || typeof q !== 'object') throw new Error('سوال ' + num + ' معتبر نیست.');
    const text = String(q.q || '').trim();
    if (!text) throw new Error('متن سوال ' + num + ' خالی است.');
    if (!Array.isArray(q.options) || q.options.length < 2 || q.options.length > 8) {
      throw new Error('سوال ' + num + ' باید بین ۲ تا ۸ گزینه داشته باشد.');
    }
    const options = q.options.map(function (o) { return String(o === null || o === undefined ? '' : o).trim(); });
    if (options.some(function (o) { return !o; })) throw new Error('گزینه خالی در سوال ' + num + ' وجود دارد.');
    const answer = Number(q.answer);
    if (!isFinite(answer) || Math.floor(answer) !== answer || answer < 0 || answer >= options.length) {
      throw new Error('پاسخ درست سوال ' + num + ' معتبر نیست.');
    }
    return { q: text.slice(0, 1000), options: options.map(function (o) { return o.slice(0, 500); }), answer: answer };
  });
}

function loadQuizMeta_() {
  const cached = cacheGet_('quizmeta_v1');
  if (cached) return cached;

  const cfg = getConfig_();
  const map = {};
  const sheet = getSpreadsheet_().getSheetByName(cfg.QUIZ_SHEET);
  if (sheet && sheet.getLastRow() > 1) {
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      const id = String(rows[i][0] || '').trim();
      if (!id) continue;
      if (!toBoolCell_(rows[i][4], true)) continue;
      map[id] = { passScore: clampPass_(rows[i][3]), itemName: String(rows[i][1] || '') };
    }
  }
  cachePut_('quizmeta_v1', map, cfg.CACHE_SECONDS);
  return map;
}

function findQuiz_(itemId, includeInactive) {
  const cfg = getConfig_();
  const sheet = getSpreadsheet_().getSheetByName(cfg.QUIZ_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return null;
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() !== itemId) continue;
    const active = toBoolCell_(rows[i][4], true);
    if (!active && !includeInactive) continue;
    return {
      rowIndex: i + 1,
      itemId: itemId,
      itemName: String(rows[i][1] || ''),
      questions: parseQuestions_(rows[i][2]),
      passScore: clampPass_(rows[i][3]),
      active: active
    };
  }
  return null;
}

function listQuizzesRaw_() {
  const cfg = getConfig_();
  const sheet = getSpreadsheet_().getSheetByName(cfg.QUIZ_SHEET);
  const out = [];
  if (sheet && sheet.getLastRow() > 1) {
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      const id = String(rows[i][0] || '').trim();
      if (!id) continue;
      let count = 0;
      let error = '';
      try { count = parseQuestions_(rows[i][2]).length; } catch (e) { error = e.message; }
      out.push({
        itemId: id,
        itemName: String(rows[i][1] || ''),
        passScore: clampPass_(rows[i][3]),
        active: toBoolCell_(rows[i][4], true),
        questionCount: count,
        error: error
      });
    }
  }
  return out;
}

/* ------------------------- API عمومی ------------------------- */

function publicUser_(user) {
  return { email: user.email, name: user.name, role: user.role, teams: user.teams, demo: !!user.demo };
}

function getBootstrap() {
  const user = getUserContext_();
  const cfg = getConfig_();
  if (!cfg.ROOT_FOLDER_ID) throw new Error('ROOT_FOLDER_ID تنظیم نشده است. آن را در Project Settings > Script properties بگذارید.');

  let root;
  try { root = driveGetMeta_(cfg.ROOT_FOLDER_ID); }
  catch (e) { throw new Error('پوشه اصلی Drive پیدا نشد یا به آن دسترسی ندارید. مقدار ROOT_FOLDER_ID را بررسی کنید.'); }

  const teams = findTeamFolders_(user);
  return {
    user: publicUser_(user),
    rootName: root.name,
    teams: teams,
    pageSize: cfg.PAGE_SIZE,
    isAdmin: user.role === 'admin',
    demo: !!user.demo
  };
}

function getLibraryPage(folderId, pageToken, searchText, typeFilter, teamKey) {
  const user = getUserContext_();
  const cfg = getConfig_();
  const safeTeamKey = String(teamKey || '').trim();
  if (TEAM_KEYS.indexOf(safeTeamKey) === -1) throw new Error('تیم معتبر نیست.');

  const teams = findTeamFolders_(user);
  const team = teams.find(function (t) { return t.key === safeTeamKey; });
  if (!team) throw new Error('به این تیم دسترسی ندارید.');

  let targetId = team.id;
  if (folderId) {
    targetId = requireId_(folderId, 'شناسه پوشه');
    if (!isWithinTeam_(targetId, team.id)) throw new Error('دسترسی به این پوشه مجاز نیست.');
  }

  const safeType = ['all', 'folder', 'file'].indexOf(typeFilter) !== -1 ? typeFilter : 'all';
  const safeSearch = String(searchText || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 100);
  const safeToken = (typeof pageToken === 'string' && pageToken.length <= 4000 && !/['"\\]/.test(pageToken)) ? pageToken : '';

  let rawItems = [];
  let nextPageToken = '';

  if (hasAdvancedDrive_()) {
    const q = ["'" + escapeQuery_(targetId) + "' in parents", 'trashed = false'];
    if (safeSearch) q.push("name contains '" + escapeQuery_(safeSearch) + "'");
    if (safeType === 'folder') q.push("mimeType = '" + FOLDER_MIME + "'");
    if (safeType === 'file') q.push("mimeType != '" + FOLDER_MIME + "'");

    const response = Drive.Files.list({
      q: q.join(' and '),
      pageSize: cfg.PAGE_SIZE,
      pageToken: safeToken || undefined,
      orderBy: 'folder,name',
      fields: 'nextPageToken,files(id,name,mimeType,modifiedTime,size,webViewLink,thumbnailLink)',
      supportsAllDrives: true,
      includeItemsFromAllDrives: true
    });
    rawItems = (response.files || []).map(mapDriveResult_);
    nextPageToken = response.nextPageToken || '';
  } else {
    const all = driveAppListAll_(targetId, safeType, safeSearch);
    let offset = 0;
    if (safeToken.indexOf('o:') === 0) {
      offset = Math.max(0, parseInt(safeToken.slice(2), 10) || 0);
    }
    rawItems = all.slice(offset, offset + cfg.PAGE_SIZE);
    nextPageToken = (offset + cfg.PAGE_SIZE < all.length) ? ('o:' + (offset + cfg.PAGE_SIZE)) : '';
  }

  const quizMap = loadQuizMeta_();
  const items = rawItems.map(function (it) {
    const meta = quizMap[it.id];
    it.quiz = meta ? { available: true, passScore: meta.passScore } : { available: false };
    return it;
  });

  let folderName = '';
  try { folderName = driveGetMeta_(targetId).name; } catch (e) { folderName = ''; }

  return {
    items: items,
    nextPageToken: nextPageToken,
    hasMore: !!nextPageToken,
    folderId: targetId,
    folderName: folderName
  };
}

function getQuiz(itemId) {
  const user = getUserContext_();
  const id = requireId_(itemId, 'شناسه محتوا');
  const teams = findTeamFolders_(user);
  assertItemInTeam_(id, teams);

  const quiz = findQuiz_(id, false);
  if (!quiz) throw new Error('برای این محتوا آزمونی تعریف نشده است.');
  return {
    itemId: quiz.itemId,
    itemName: quiz.itemName,
    passScore: quiz.passScore,
    questions: quiz.questions.map(function (q) { return { q: q.q, options: q.options }; })
  };
}

function submitQuiz(itemId, answers) {
  const user = getUserContext_();
  const id = requireId_(itemId, 'شناسه محتوا');
  if (!Array.isArray(answers) || answers.length > 200) throw new Error('پاسخ‌ها معتبر نیستند.');

  const teams = findTeamFolders_(user);
  assertItemInTeam_(id, teams);

  const quiz = findQuiz_(id, false);
  if (!quiz) throw new Error('آزمون پیدا نشد.');
  if (answers.length !== quiz.questions.length) throw new Error('تعداد پاسخ‌ها با تعداد سوالات برابر نیست.');

  let correct = 0;
  const cleanAnswers = quiz.questions.map(function (q, i) {
    const a = Number(answers[i]);
    const ok = isFinite(a) && Math.floor(a) === a && a >= 0 && a < q.options.length;
    if (ok && a === Number(q.answer)) correct++;
    return ok ? a : -1;
  });

  const score = Math.round((correct / quiz.questions.length) * 100);
  const passed = score >= quiz.passScore;
  const cfg = getConfig_();

  const lock = LockService.getScriptLock();
  const locked = lock.tryLock(10000);
  if (!locked) throw new Error('سامانه مشغول است. کمی بعد دوباره تلاش کنید.');
  try {
    ensureSheet_(cfg.ATTEMPTS_SHEET, ATTEMPTS_HEADERS)
      .appendRow([new Date(), user.email, quiz.itemId, quiz.itemName, score, passed, JSON.stringify(cleanAnswers)]);
  } finally {
    lock.releaseLock();
  }

  return { score: score, passed: passed, correct: correct, total: quiz.questions.length, passScore: quiz.passScore };
}

function getMyProgress() {
  const user = getUserContext_();
  const cfg = getConfig_();
  const byQuiz = {};
  const sheet = getSpreadsheet_().getSheetByName(cfg.ATTEMPTS_SHEET);

  if (sheet && sheet.getLastRow() > 1) {
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][1] || '').trim().toLowerCase() !== user.email) continue;
      const itemId = String(rows[i][2] || '');
      if (!itemId) continue;
      const score = Number(rows[i][4]) || 0;
      const passed = toBoolCell_(rows[i][5], false);
      const at = rows[i][0] instanceof Date ? rows[i][0].toISOString() : String(rows[i][0] || '');
      let cur = byQuiz[itemId];
      if (!cur) {
        cur = byQuiz[itemId] = {
          itemId: itemId, itemName: String(rows[i][3] || ''),
          attempts: 0, bestScore: 0, passed: false, lastScore: 0, lastAt: ''
        };
      }
      cur.attempts++;
      if (score > cur.bestScore) cur.bestScore = score;
      cur.passed = cur.passed || passed;
      cur.lastScore = score;
      if (!cur.lastAt || String(at) > cur.lastAt) cur.lastAt = String(at);
    }
  }

  const items = Object.keys(byQuiz).map(function (k) { return byQuiz[k]; });
  items.sort(function (a, b) { return String(b.lastAt).localeCompare(String(a.lastAt)); });
  let passedCount = 0;
  items.forEach(function (x) { if (x.passed) passedCount++; });

  return { items: items, attempted: items.length, passed: passedCount, email: user.email };
}

/* ------------------------- API مدیریت (admin) ------------------------- */

function getAdminData() {
  const user = getUserContext_();
  requireAdmin_(user);

  const users = loadUsers_();
  const userList = Object.keys(users).map(function (email) {
    return {
      email: email,
      name: users[email].name,
      role: users[email].role,
      teams: users[email].teams,
      active: users[email].active !== false
    };
  }).sort(function (a, b) { return a.email.localeCompare(b.email); });

  return {
    users: userList,
    quizzes: listQuizzesRaw_(),
    teams: TEAM_CONFIG.map(function (t) { return { key: t.key, name: t.name, icon: t.icon }; }),
    roles: ALLOWED_ROLES.slice(),
    me: user.email
  };
}

function getTeamContent(teamKey) {
  const user = getUserContext_();
  requireRole_(user, ['admin', 'team_manager']);
  const key = String(teamKey || '').trim();
  if (TEAM_KEYS.indexOf(key) === -1) throw new Error('تیم معتبر نیست.');

  const teams = findTeamFolders_(user);
  const team = teams.find(function (t) { return t.key === key; });
  if (!team) throw new Error('به این تیم دسترسی ندارید.');

  const out = [];
  collectFiles_(team.id, '', out, 0);
  return { teamKey: team.key, teamName: team.name, items: out };
}

function collectFiles_(folderId, prefix, out, depth) {
  if (out.length >= 500 || depth > 6) return;
  let children = [];
  try { children = listAllChildren_(folderId); } catch (e) { return; }
  children.forEach(function (c) {
    if (out.length >= 500) return;
    if (c.mimeType === FOLDER_MIME) collectFiles_(c.id, prefix + c.name + ' / ', out, depth + 1);
    else out.push({ id: c.id, name: c.name, path: prefix + c.name });
  });
}

function getQuizAdmin(itemId) {
  const user = getUserContext_();
  requireAdmin_(user);
  const id = requireId_(itemId, 'شناسه محتوا');
  const quiz = findQuiz_(id, true);
  if (!quiz) throw new Error('آزمون پیدا نشد.');
  return {
    itemId: quiz.itemId,
    itemName: quiz.itemName,
    passScore: quiz.passScore,
    active: quiz.active,
    questions: quiz.questions
  };
}

function saveQuiz(payload) {
  const user = getUserContext_();
  requireAdmin_(user);
  if (!payload || typeof payload !== 'object') throw new Error('داده آزمون معتبر نیست.');

  const itemId = requireId_(payload.itemId, 'محتوای آزمون');
  const itemName = String(payload.itemName || '').trim().slice(0, 200);
  if (!itemName) throw new Error('نام آزمون لازم است.');
  const passScore = clampPass_(payload.passScore);
  const active = toBoolCell_(payload.active, true);
  const questions = normalizeQuestions_(payload.questions);

  const team = findTeamOfItem_(itemId, allTeamFolders_());
  if (!team) throw new Error('محتوای انتخاب‌شده در پوشه‌های تیم‌ها پیدا نشد. ابتدا محتوا را در Drive قرار دهید.');

  const cfg = getConfig_();
  const sheet = ensureSheet_(cfg.QUIZ_SHEET, QUIZ_HEADERS);

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('سامانه مشغول است. کمی بعد دوباره تلاش کنید.');
  try {
    const rows = sheet.getDataRange().getValues();
    let rowIndex = -1;
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0] || '').trim() === itemId) { rowIndex = i + 1; break; }
    }
    const values = [itemId, itemName, JSON.stringify(questions), passScore, active];
    if (rowIndex > 0) sheet.getRange(rowIndex, 1, 1, values.length).setValues([values]);
    else sheet.appendRow(values);
  } finally {
    lock.releaseLock();
  }

  cacheRemove_(['quizmeta_v1']);
  return { ok: true, itemId: itemId };
}

function deleteQuiz(itemId) {
  const user = getUserContext_();
  requireAdmin_(user);
  const id = requireId_(itemId, 'شناسه محتوا');

  const sheet = getSpreadsheet_().getSheetByName(getConfig_().QUIZ_SHEET);
  if (!sheet) throw new Error('شیت آزمون‌ها پیدا نشد.');

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('سامانه مشغول است. کمی بعد دوباره تلاش کنید.');
  try {
    const rows = sheet.getDataRange().getValues();
    let rowIndex = -1;
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0] || '').trim() === id) { rowIndex = i + 1; break; }
    }
    if (rowIndex === -1) throw new Error('آزمون پیدا نشد.');
    sheet.deleteRow(rowIndex);
  } finally {
    lock.releaseLock();
  }

  cacheRemove_(['quizmeta_v1']);
  return { ok: true };
}

function saveUser(payload) {
  const user = getUserContext_();
  requireAdmin_(user);
  if (!payload || typeof payload !== 'object') throw new Error('داده کاربر معتبر نیست.');

  const email = String(payload.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('ایمیل معتبر نیست.');
  const role = String(payload.role || '').trim();
  if (ALLOWED_ROLES.indexOf(role) === -1) throw new Error('نقش معتبر نیست.');
  const name = String(payload.name || '').trim().slice(0, 100);
  const active = toBoolCell_(payload.active, true);
  let teams = parseTeams_(payload.teams);
  if (role === 'admin') teams = TEAM_KEYS.slice();
  if (role !== 'admin' && !teams.length) throw new Error('برای این نقش حداقل یک تیم انتخاب کنید.');

  const cfg = getConfig_();
  const sheet = ensureSheet_(cfg.USERS_SHEET, USER_HEADERS);

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('سامانه مشغول است. کمی بعد دوباره تلاش کنید.');
  try {
    const rows = sheet.getDataRange().getValues();
    let rowIndex = -1;
    let activeAdmins = 0;
    let currentIsAdmin = false;
    for (let i = 1; i < rows.length; i++) {
      const em = String(rows[i][0] || '').trim().toLowerCase();
      if (!em) continue;
      const isAdmin = String(rows[i][2] || '').trim() === 'admin' && toBoolCell_(rows[i][4], true);
      if (isAdmin) activeAdmins++;
      if (em === email) { rowIndex = i + 1; currentIsAdmin = isAdmin; }
    }
    if (currentIsAdmin && (role !== 'admin' || !active) && activeAdmins <= 1) {
      throw new Error('حداقل یک مدیر فعال باید در سامانه باقی بماند.');
    }
    const values = [email, name, role, teams.join(','), active];
    if (rowIndex > 0) sheet.getRange(rowIndex, 1, 1, values.length).setValues([values]);
    else sheet.appendRow(values);
  } finally {
    lock.releaseLock();
  }

  cacheRemove_(['users_v1']);
  return { ok: true, email: email };
}

function deleteUser(email) {
  const user = getUserContext_();
  requireAdmin_(user);
  const target = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)) throw new Error('ایمیل معتبر نیست.');
  if (target === user.email) throw new Error('نمی‌توانید حساب خودتان را حذف کنید.');

  const sheet = getSpreadsheet_().getSheetByName(getConfig_().USERS_SHEET);
  if (!sheet) throw new Error('شیت کاربران پیدا نشد.');

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('سامانه مشغول است. کمی بعد دوباره تلاش کنید.');
  try {
    const rows = sheet.getDataRange().getValues();
    let rowIndex = -1;
    let activeAdmins = 0;
    let targetIsAdmin = false;
    for (let i = 1; i < rows.length; i++) {
      const em = String(rows[i][0] || '').trim().toLowerCase();
      if (!em) continue;
      const isAdmin = String(rows[i][2] || '').trim() === 'admin' && toBoolCell_(rows[i][4], true);
      if (isAdmin) activeAdmins++;
      if (em === target) { rowIndex = i + 1; targetIsAdmin = isAdmin; }
    }
    if (rowIndex === -1) throw new Error('کاربر پیدا نشد.');
    if (targetIsAdmin && activeAdmins <= 1) throw new Error('حداقل یک مدیر فعال باید در سامانه باقی بماند.');
    sheet.deleteRow(rowIndex);
  } finally {
    lock.releaseLock();
  }

  cacheRemove_(['users_v1']);
  return { ok: true };
}

/* ------------------------- گزارش‌ها ------------------------- */

function getReports(teamKey) {
  const user = getUserContext_();
  requireRole_(user, ['admin', 'team_manager']);
  const cfg = getConfig_();

  const allTeams = allTeamFolders_();
  const allowed = allTeams.filter(function (t) { return user.teams.indexOf(t.key) !== -1; });
  if (!allowed.length) throw new Error('به هیچ تیمی دسترسی ندارید.');

  const key = String(teamKey || '').trim();
  let selected = null;
  if (key && key !== 'all') {
    selected = allowed.find(function (t) { return t.key === key; });
    if (!selected) throw new Error('به این تیم دسترسی ندارید.');
  }
  const teamKeys = selected ? [selected.key] : allowed.map(function (t) { return t.key; });

  const users = loadUsers_();
  const teamByItem = {};
  const attempts = [];
  const summaryMap = {};
  const quizMap = {};

  const sheet = getSpreadsheet_().getSheetByName(cfg.ATTEMPTS_SHEET);
  if (sheet && sheet.getLastRow() > 1) {
    const rows = sheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      const itemId = String(rows[i][2] || '').trim();
      if (!itemId) continue;

      let tk = teamByItem[itemId];
      if (tk === undefined) {
        const t = findTeamOfItem_(itemId, allTeams);
        tk = t ? t.key : '';
        teamByItem[itemId] = tk;
      }
      if (teamKeys.indexOf(tk) === -1) continue;

      const email = String(rows[i][1] || '').trim().toLowerCase();
      const score = Number(rows[i][4]) || 0;
      const passed = toBoolCell_(rows[i][5], false);
      const at = rows[i][0] instanceof Date ? rows[i][0].toISOString() : String(rows[i][0] || '');
      const itemName = String(rows[i][3] || '');

      attempts.push({ at: at, email: email, name: (users[email] && users[email].name) || '', itemId: itemId, itemName: itemName, score: score, passed: passed, team: tk });

      let s = summaryMap[email];
      if (!s) s = summaryMap[email] = { email: email, name: (users[email] && users[email].name) || '', attempts: 0, passedItems: {}, lastAt: '' };
      s.attempts++;
      if (passed) s.passedItems[itemId] = true;
      if (!s.lastAt || String(at) > s.lastAt) s.lastAt = String(at);

      let q = quizMap[itemId];
      if (!q) q = quizMap[itemId] = { itemId: itemId, itemName: itemName, team: tk, attempts: 0, passed: 0 };
      q.attempts++;
      if (passed) q.passed++;
    }
  }

  attempts.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });

  const summary = Object.keys(summaryMap).map(function (k) {
    const s = summaryMap[k];
    return { email: s.email, name: s.name, attempts: s.attempts, passedCount: Object.keys(s.passedItems).length, lastAt: s.lastAt };
  }).sort(function (a, b) { return (b.passedCount - a.passedCount) || a.email.localeCompare(b.email); });

  const byQuiz = Object.keys(quizMap).map(function (k) {
    const q = quizMap[k];
    return {
      itemId: q.itemId, itemName: q.itemName, team: q.team,
      attempts: q.attempts, passed: q.passed,
      passRate: q.attempts ? Math.round((q.passed / q.attempts) * 100) : 0
    };
  }).sort(function (a, b) { return a.team.localeCompare(b.team) || (b.attempts - a.attempts); });

  return {
    selectedTeam: selected ? selected.key : 'all',
    teams: allowed.map(function (t) { return { key: t.key, name: t.name }; }),
    generatedAt: new Date().toISOString(),
    totalAttempts: attempts.length,
    attempts: attempts.slice(0, 1000),
    summary: summary.slice(0, 500),
    byQuiz: byQuiz.slice(0, 300)
  };
}

/* ------------------------- کمکی‌ها ------------------------- */

function fileIcon_(mime) {
  if (mime === 'application/pdf') return 'PDF';
  if (mime && mime.indexOf('video/') === 0) return 'VIDEO';
  if (mime && mime.indexOf('image/') === 0) return 'IMAGE';
  if (mime && mime.indexOf('spreadsheet') !== -1) return 'SHEET';
  if (mime && mime.indexOf('document') !== -1) return 'DOC';
  if (mime === FOLDER_MIME) return 'FOLDER';
  return 'FILE';
}

function formatSize_(bytes) {
  if (!bytes) return '';
  const n = Number(bytes);
  if (!isFinite(n) || n <= 0) return '';
  return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
}
