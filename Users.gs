/*******************************************************
 * آکادمی یادگیری بیمه‌بازار | پنل کاربران، جست‌وجو/فیلتر و ورود گروهی
 * فقط مدیر سامانه؛ کاربر از توکن تشخیص داده می‌شود.
 *******************************************************/

const USER_PANEL_PAGE_SIZE = 50;
const USER_IMPORT_MAX_ROWS = 1000;
const USER_IMPORT_BATCH_SIZE = 25;

/* ---------------- ساخت پسورد خوانا ---------------- */

function randomInt_(max) {
  const b = randomBytes_(4);
  const n = (((b[0] << 24) >>> 0) + (b[1] << 16) + (b[2] << 8) + b[3]) >>> 0;
  return n % max;
}

function generateReadablePassword_() {
  const consonants = 'bcdfghjkmnpqrstvwxyz';
  const vowels = 'aeiou';
  let word = '';
  for (let i = 0; i < 3; i++) {
    word += consonants.charAt(randomInt_(consonants.length)) + vowels.charAt(randomInt_(vowels.length));
  }
  let digits = '';
  for (let i = 0; i < 4; i++) digits += String(randomInt_(10));
  return word + '-' + digits;
}

function generatePassword(token) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  return { password: generateReadablePassword_() };
}

/* ---------------- فهرست صفحه‌بندی‌شده کاربران ---------------- */

function queryUsersPage_(options) {
  const opts = options || {};
  const all = loadUsersIndex_().records;
  const summary = { total: all.length, admin: 0, team_manager: 0, learner: 0, active: 0, disabled: 0 };
  all.forEach(function (r) {
    if (r.role === 'admin' || r.role === 'team_manager' || r.role === 'learner') summary[r.role]++;
    if (r.status === 'disabled') summary.disabled++; else summary.active++;
  });

  const search = String(opts.search || '').trim().toLowerCase();
  const role = String(opts.role || '').trim();
  const team = String(opts.team || '').trim();
  const rawStatus = String(opts.status || '').trim();
  const status = (rawStatus === 'active' || rawStatus === 'disabled') ? rawStatus : '';

  const filtered = all.filter(function (r) {
    if (search && r.username.indexOf(search) === -1 && String(r.fullName || '').toLowerCase().indexOf(search) === -1) return false;
    if (role && ALLOWED_ROLES.indexOf(role) !== -1 && r.role !== role) return false;
    if (status && r.status !== status) return false;
    if (team && teamKeys_().indexOf(team) !== -1) {
      const teams = r.role === 'admin' ? teamKeys_() : (r.teams || []);
      if (teams.indexOf(team) === -1) return false;
    }
    return true;
  });

  filtered.sort(function (a, b) { return a.username.localeCompare(b.username); });

  const pageSize = USER_PANEL_PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  let page = Math.floor(Number(opts.page) || 1);
  if (!isFinite(page) || page < 1) page = 1;
  if (page > totalPages) page = totalPages;
  const start = (page - 1) * pageSize;

  return {
    users: filtered.slice(start, start + pageSize).map(publicUserRecord_),
    page: page,
    pageSize: pageSize,
    total: filtered.length,
    totalPages: totalPages,
    summary: summary
  };
}

function listUsers(token, options) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  return queryUsersPage_(options || {});
}

/* ---------------- خواندن ورودی ورود گروهی ---------------- */

function extractDriveFileId_(value) {
  const s = String(value || '').trim();
  if (!s) return '';
  if (isDriveId_(s)) return s;
  const m = s.match(/\/d\/([A-Za-z0-9_-]{5,100})/) || s.match(/[?&]id=([A-Za-z0-9_-]{5,100})/);
  return m ? m[1] : '';
}

function detectCsvDelimiter_(text) {
  const firstLine = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).find(function (l) { return l.trim(); }) || '';
  const count = function (ch) { return firstLine.split(ch).length - 1; };
  if (count(';') > count(',')) return ';';
  if (count('\t') > count(',')) return '\t';
  return ',';
}

function parseCsvText_(text) {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  if (!clean.trim()) return [];
  return Utilities.parseCsv(clean, detectCsvDelimiter_(clean));
}

function readDriveImportMatrix_(value) {
  const id = extractDriveFileId_(value);
  if (!id) throw new Error('لینک یا شناسه فایل درایو معتبر نیست.');
  let file;
  try { file = DriveApp.getFileById(id); }
  catch (e) { throw new Error('فایل درایو پیدا نشد یا به آن دسترسی ندارید.'); }

  const mime = String(file.getMimeType() || '');
  const name = String(file.getName() || '');
  const SHEET = 'application/vnd.google-apps.spreadsheet';
  const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const XLS = 'application/vnd.ms-excel';

  if (mime === SHEET) {
    const ss = SpreadsheetApp.openById(id);
    const sheet = ss.getSheets()[0];
    return sheet.getDataRange().getValues();
  }

  if (mime === XLSX || mime === XLS || /\.(xlsx|xls)$/i.test(name)) {
    if (typeof Drive === 'undefined' || !Drive.Files || typeof Drive.Files.insert !== 'function') {
      throw new Error('برای خواندن فایل اکسل، سرویس Advanced Drive را فعال کنید یا فایل را CSV کنید.');
    }
    const blob = typeof file.getBlob === 'function' ? file.getBlob() : null;
    if (!blob) throw new Error('خواندن محتوای فایل اکسل ممکن نشد.');
    const title = 'academy-import-' + new Date().getTime() + '-' + randomInt_(1000000);
    let created = null;
    try {
      created = Drive.Files.insert({ title: title, mimeType: SHEET }, blob, { convert: true });
    } catch (e) {
      throw new Error('تبدیل فایل اکسل ممکن نشد. سرویس Advanced Drive را فعال کنید یا فایل را CSV کنید.');
    }
    try {
      const ss = SpreadsheetApp.openById(created.id);
      return ss.getSheets()[0].getDataRange().getValues();
    } finally {
      try { DriveApp.getFileById(created.id).setTrashed(true); } catch (e) { /* پاک‌سازی موقت */ }
    }
  }

  if (mime.indexOf('text/') === 0 || /\.(csv|txt)$/i.test(name)) {
    const text = file.getBlob().getDataAsString('UTF-8');
    return parseCsvText_(text);
  }

  throw new Error('فرمت فایل پشتیبانی نمی‌شود. فایل xlsx، csv یا Google Sheet انتخاب کنید.');
}

function readImportMatrix_(input) {
  if (!input || typeof input !== 'object') throw new Error('ورودی ورود گروهی معتبر نیست.');
  const csvText = typeof input.csvText === 'string' ? input.csvText.trim() : '';
  if (csvText) return parseCsvText_(input.csvText);
  const driveValue = input.driveUrl || input.driveFileId || '';
  if (String(driveValue || '').trim()) return readDriveImportMatrix_(driveValue);
  throw new Error('متن CSV یا لینک فایل درایو را وارد کنید.');
}

/* ---------------- سرستون‌ها و مقادیر ورود گروهی ---------------- */

function normalizeImportToken_(value) {
  return String(value === null || value === undefined ? '' : value)
    .trim().toLowerCase()
    .replace(/[\u200c\u200d\u200e\u200f]/g, '')
    .replace(/ي/g, 'ی').replace(/ك/g, 'ک')
    .replace(/[\s_\-]+/g, '');
}

const IMPORT_HEADER_ALIASES = {
  fullName: ['نامکامل', 'نام', 'نامونامخانوادگی', 'fullname', 'name'],
  username: ['یوزرنیم', 'یوزر', 'نامکاربری', 'username', 'user'],
  password: ['پسورد', 'رمز', 'رمزعبور', 'کلمهعبور', 'password', 'pass'],
  role: ['نقش', 'نقشکاربر', 'role'],
  teams: ['تیمها', 'تیم', 'teams', 'team']
};

function resolveImportColumns_(headerRow) {
  const cols = { fullName: -1, username: -1, password: -1, role: -1, teams: -1 };
  (headerRow || []).forEach(function (cell, i) {
    const key = normalizeImportToken_(cell);
    if (!key) return;
    Object.keys(IMPORT_HEADER_ALIASES).forEach(function (field) {
      if (cols[field] !== -1) return;
      if (IMPORT_HEADER_ALIASES[field].indexOf(key) !== -1) cols[field] = i;
    });
  });
  const labels = { fullName: 'نام کامل', username: 'یوزرنیم', password: 'پسورد', role: 'نقش', teams: 'تیم‌ها' };
  const missing = Object.keys(cols).filter(function (f) { return cols[f] === -1; }).map(function (f) { return labels[f]; });
  if (missing.length) {
    throw new Error('ستون‌های لازم در فایل وجود ندارد: ' + missing.join('، ') + '. سرستون‌های مجاز: نام کامل، یوزرنیم، پسورد، نقش، تیم‌ها (یا fullName, username, password, role, teams).');
  }
  return cols;
}

function resolveImportRole_(raw) {
  const v = normalizeImportToken_(raw);
  if (!v) return 'learner';
  if (['learner', 'کارشناس', 'کاربر'].indexOf(v) !== -1) return 'learner';
  if (['team_manager', 'teammanager', 'manager', 'مدیرتیم'].indexOf(v) !== -1) return 'team_manager';
  if (['admin', 'مدیرسامانه', 'مدیر'].indexOf(v) !== -1) return 'admin';
  return '';
}

function resolveTeamToken_(token) {
  const norm = String(token || '').trim().toLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک');
  if (!norm) return '';
  const teams = loadTeams_();
  for (let i = 0; i < teams.length; i++) {
    const t = teams[i];
    if (t.key === norm) return t.key;
    if (String(t.name || '').trim().toLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک') === norm) return t.key;
    const aliases = t.aliases || [];
    for (let j = 0; j < aliases.length; j++) {
      if (String(aliases[j] || '').trim().toLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک') === norm) return t.key;
    }
  }
  return '';
}

function parseImportTeams_(raw) {
  const tokens = String(raw === null || raw === undefined ? '' : raw)
    .split(/[,;|،\/\n]+/)
    .map(function (s) { return s.trim(); })
    .filter(Boolean);
  const teams = [];
  const unknown = [];
  tokens.forEach(function (tok) {
    const key = resolveTeamToken_(tok);
    if (!key) unknown.push(tok);
    else if (teams.indexOf(key) === -1) teams.push(key);
  });
  return { teams: teams, unknown: unknown };
}

function parseImportMatrix_(matrix) {
  const rows = (matrix || []).map(function (r) {
    return Array.isArray(r) ? r.slice() : [r];
  });
  const isEmptyRow = function (r) {
    return !r.some(function (c) { return String(c === null || c === undefined ? '' : c).trim() !== ''; });
  };
  const headerIdx = rows.findIndex(function (r) { return !isEmptyRow(r); });
  if (headerIdx === -1) throw new Error('فایل خالی است.');
  const cols = resolveImportColumns_(rows[headerIdx]);

  const dataRows = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    if (isEmptyRow(rows[i])) continue;
    dataRows.push({ rowNumber: i + 1, cells: rows[i] });
  }
  if (!dataRows.length) throw new Error('فایل هیچ ردیف داده‌ای ندارد.');
  if (dataRows.length > USER_IMPORT_MAX_ROWS) {
    throw new Error('حداکثر ' + USER_IMPORT_MAX_ROWS + ' ردیف در هر بار ورود گروهی مجاز است.');
  }

  const existing = loadUsersIndex_();
  const seen = {};
  const out = [];
  const cell = function (cells, idx) {
    const v = cells[idx];
    return v === null || v === undefined ? '' : String(v);
  };

  dataRows.forEach(function (entry) {
    const cells = entry.cells;
    const fullName = cleanText_(cell(cells, cols.fullName), 120);
    const username = normalizeUsername_(cell(cells, cols.username));
    const rawPassword = cell(cells, cols.password).trim();
    const rawRole = cell(cells, cols.role).trim();
    const rawTeams = cell(cells, cols.teams).trim();
    const errors = [];

    if (!fullName) errors.push('نام کامل خالی است.');
    if (!username) errors.push('یوزرنیم خالی است.');
    else if (!isValidUsername_(username)) errors.push('یوزرنیم بد است: یوزرنیم باید ۳ تا ۵۰ کاراکتر و فقط حروف کوچک انگلیسی، عدد و نقطه باشد.');

    if (username) {
      if (seen[username]) errors.push('یوزرنیم تکراری در فایل است.');
      seen[username] = true;
      if (existing.byUsername[username]) errors.push('این یوزرنیم قبلاً در سامانه ثبت شده است.');
    }

    let password = rawPassword;
    if (password) {
      try { validatePassword_(password); }
      catch (e) { errors.push(e.message); }
    }

    const role = resolveImportRole_(rawRole);
    if (!role) errors.push('نقش نامعتبر است: ' + rawRole);

    const teamOut = parseImportTeams_(rawTeams);
    if (teamOut.unknown.length) errors.push('تیم ناشناخته: ' + teamOut.unknown.join('، '));
    let teams = teamOut.teams.slice();
    if (role === 'admin' && !teamOut.unknown.length) teams = teamKeys_();
    if (role && role !== 'admin' && !teamOut.unknown.length && !teams.length) {
      errors.push('حداقل یک تیم انتخاب کنید.');
    }

    out.push({
      rowNumber: entry.rowNumber,
      fullName: fullName,
      username: username,
      password: password,
      passwordAuto: !password,
      role: role || rawRole,
      teams: teams,
      status: errors.length ? 'error' : 'valid',
      action: errors.length ? 'skip' : 'create',
      errors: errors
    });
  });

  return {
    rows: out,
    validCount: out.filter(function (r) { return r.status === 'valid'; }).length,
    errorCount: out.filter(function (r) { return r.status === 'error'; }).length
  };
}

function previewUserImport(token, input) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  const matrix = readImportMatrix_(input);
  const plan = parseImportMatrix_(matrix);
  return {
    ok: true,
    totalRows: plan.rows.length,
    validCount: plan.validCount,
    errorCount: plan.errorCount,
    rows: plan.rows
  };
}

/* ---------------- ساخت گروهی (ناقص رها نمی‌شود) ---------------- */

function importUsers(token, input) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  const matrix = readImportMatrix_(input);
  const plan = parseImportMatrix_(matrix);

  const skipped = [];
  plan.rows.forEach(function (row) {
    if (row.status !== 'valid') skipped.push(row);
  });

  const prepared = [];
  plan.rows.forEach(function (row) {
    if (row.status !== 'valid') return;
    try {
      const password = row.password || generateReadablePassword_();
      const rec = newUserRecord_({
        username: row.username,
        fullName: row.fullName,
        password: password,
        role: row.role,
        teams: row.teams,
        status: 'active',
        mustChangePassword: true
      });
      prepared.push({ row: row, rec: rec, password: password });
    } catch (e) {
      skipped.push({
        rowNumber: row.rowNumber, fullName: row.fullName, username: row.username, role: row.role, teams: row.teams,
        status: 'error', action: 'skip', errors: [e.message || 'ردیف معتبر نیست.']
      });
    }
  });

  const created = [];
  let aborted = false;
  let abortError = '';

  if (prepared.length) {
    withLock_(function () {
      try {
        const index = loadUsersIndex_();
        const seen = {};
        const queue = [];
        prepared.forEach(function (item) {
          if (index.byUsername[item.rec.username] || seen[item.rec.username]) {
            skipped.push({
              rowNumber: item.row.rowNumber, fullName: item.row.fullName, username: item.rec.username,
              role: item.row.role, teams: item.row.teams, status: 'error', action: 'skip',
              errors: ['این یوزرنیم قبلاً ثبت شده است.']
            });
            return;
          }
          seen[item.rec.username] = true;
          queue.push(item);
        });

        const sheet = usersSheet_();
        let nextRow = sheet.getLastRow() + 1;
        for (let i = 0; i < queue.length; i += USER_IMPORT_BATCH_SIZE) {
          const batch = queue.slice(i, i + USER_IMPORT_BATCH_SIZE);
          const values = batch.map(function (x) { return userRowFromRecord_(x.rec); });
          try {
            sheet.getRange(nextRow, 1, values.length, USER_HEADERS.length).setValues(values);
          } catch (e) {
            aborted = true;
            abortError = (e && e.message) ? e.message : 'خطای ذخیره‌سازی';
            const failed = queue.slice(i);
            failed.forEach(function (x) {
              skipped.push({
                rowNumber: x.row.rowNumber, fullName: x.row.fullName, username: x.rec.username,
                role: x.row.role, teams: x.row.teams, status: 'error', action: 'skip',
                errors: ['به دلیل خطای ذخیره‌سازی ساخته نشد: ' + abortError]
              });
            });
            break;
          }
          batch.forEach(function (x, bi) {
            x.rec.rowIndex = nextRow + bi;
            created.push({
              rowNumber: x.row.rowNumber,
              userId: x.rec.userId,
              fullName: x.rec.fullName,
              username: x.rec.username,
              password: x.password,
              role: x.rec.role,
              teams: x.rec.role === 'admin' ? teamKeys_() : x.rec.teams,
              status: x.rec.status
            });
          });
          nextRow += values.length;
        }
      } finally {
        invalidateUsersCache_();
      }
    });
  }

  skipped.sort(function (a, b) { return a.rowNumber - b.rowNumber; });
  return {
    ok: true,
    created: created,
    skipped: skipped,
    createdCount: created.length,
    skippedCount: skipped.length,
    aborted: aborted,
    abortError: abortError
  };
}
