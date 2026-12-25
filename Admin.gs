/*******************************************************
 * آکادمی یادگیری بیمه‌بازار | مدیریت، مسیرها، محتوا و گزارش
 *******************************************************/

/* ---------------- داده‌های پنل مدیریت ---------------- */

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
    paths: loadPathRows_(),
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

/* ---------------- آزمون‌ها ---------------- */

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
  const itemName = cleanText_(payload.itemName, 200);
  if (!itemName) throw new Error('نام آزمون لازم است.');
  const passScore = clampPass_(payload.passScore);
  const active = toBoolCell_(payload.active, true);
  const questions = normalizeQuestions_(payload.questions);

  const team = findTeamOfItem_(itemId, allTeamFolders_());
  if (!team) throw new Error('محتوای انتخاب‌شده در پوشه‌های تیم‌ها پیدا نشد. ابتدا محتوا را در درایو قرار دهید.');

  const cfg = getConfig_();
  const sheet = ensureSheet_(cfg.QUIZ_SHEET, QUIZ_HEADERS);

  withLock_(function () {
    const rows = sheet.getDataRange().getValues();
    let rowIndex = -1;
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0] || '').trim() === itemId) { rowIndex = i + 1; break; }
    }
    const values = [itemId, itemName, JSON.stringify(questions), passScore, active];
    if (rowIndex > 0) sheet.getRange(rowIndex, 1, 1, values.length).setValues([values]);
    else sheet.appendRow(values);
  });

  cacheRemove_(['quizmeta_v1', 'paths_v1']);
  return { ok: true, itemId: itemId };
}

function deleteQuiz(itemId) {
  const user = getUserContext_();
  requireAdmin_(user);
  const id = requireId_(itemId, 'شناسه محتوا');
  const sheet = getSpreadsheet_().getSheetByName(getConfig_().QUIZ_SHEET);
  if (!sheet) throw new Error('شیت آزمون‌ها پیدا نشد.');

  withLock_(function () {
    const rows = sheet.getDataRange().getValues();
    let rowIndex = -1;
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0] || '').trim() === id) { rowIndex = i + 1; break; }
    }
    if (rowIndex === -1) throw new Error('آزمون پیدا نشد.');
    sheet.deleteRow(rowIndex);
  });

  cacheRemove_(['quizmeta_v1', 'paths_v1']);
  return { ok: true };
}

/* ---------------- کاربران ---------------- */

function saveUser(payload) {
  const user = getUserContext_();
  requireAdmin_(user);
  if (!payload || typeof payload !== 'object') throw new Error('داده کاربر معتبر نیست.');

  const email = String(payload.email || '').trim().toLowerCase();
  if (!isValidEmail_(email)) throw new Error('ایمیل معتبر نیست.');
  const role = String(payload.role || '').trim();
  if (ALLOWED_ROLES.indexOf(role) === -1) throw new Error('نقش معتبر نیست.');
  const name = cleanText_(payload.name, 100);
  const active = toBoolCell_(payload.active, true);
  let teams = parseTeams_(payload.teams);
  if (role === 'admin') teams = TEAM_KEYS.slice();
  if (role !== 'admin' && !teams.length) throw new Error('برای این نقش حداقل یک تیم انتخاب کنید.');

  const cfg = getConfig_();
  const sheet = ensureSheet_(cfg.USERS_SHEET, USER_HEADERS);

  withLock_(function () {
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
  });

  cacheRemove_(['users_v1']);
  return { ok: true, email: email };
}

function deleteUser(email) {
  const user = getUserContext_();
  requireAdmin_(user);
  const target = String(email || '').trim().toLowerCase();
  if (!isValidEmail_(target)) throw new Error('ایمیل معتبر نیست.');
  if (target === user.email) throw new Error('نمی‌توانید حساب خودتان را حذف کنید.');
  const sheet = getSpreadsheet_().getSheetByName(getConfig_().USERS_SHEET);
  if (!sheet) throw new Error('شیت کاربران پیدا نشد.');

  withLock_(function () {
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
  });

  cacheRemove_(['users_v1']);
  return { ok: true };
}

/* ---------------- مسیر یادگیری ---------------- */

function getTeamPath(teamKey) {
  const user = getUserContext_();
  requireRole_(user, ['admin', 'team_manager']);
  const key = String(teamKey || '').trim();
  if (TEAM_KEYS.indexOf(key) === -1) throw new Error('تیم معتبر نیست.');
  const teams = findTeamFolders_(user);
  const team = teams.find(function (t) { return t.key === key; });
  if (!team) throw new Error('به این تیم دسترسی ندارید.');

  const meta = loadQuizMeta_();
  const rows = loadPathRows_()
    .filter(function (r) { return r.teamKey === key; })
    .sort(function (a, b) { return a.order - b.order; })
    .map(function (r) {
      let name = meta[r.itemId] ? meta[r.itemId].itemName : '';
      if (!name) {
        try { name = driveGetMeta_(r.itemId).name; } catch (e) { name = ''; }
      }
      return {
        itemId: r.itemId,
        title: r.title,
        itemName: name || 'محتوای آموزشی',
        required: r.required,
        hasQuiz: !!meta[r.itemId]
      };
    });
  return { teamKey: key, teamName: team.name, items: rows };
}

function savePath(payload) {
  const user = getUserContext_();
  requireAdmin_(user);
  if (!payload || typeof payload !== 'object') throw new Error('داده مسیر معتبر نیست.');
  const teamKey = String(payload.teamKey || '').trim();
  if (TEAM_KEYS.indexOf(teamKey) === -1) throw new Error('تیم معتبر نیست.');
  if (!Array.isArray(payload.items)) throw new Error('فهرست مراحل مسیر معتبر نیست.');
  if (payload.items.length > getConfig_().MAX_PATH_ITEMS) throw new Error('تعداد مراحل مسیر حداکثر ۱۰۰ است.');

  const team = allTeamFolders_().find(function (t) { return t.key === teamKey; });
  if (!team) throw new Error('پوشه این تیم در درایو پیدا نشد.');

  const seen = {};
  const clean = [];
  payload.items.forEach(function (it, i) {
    if (!it || typeof it !== 'object') throw new Error('مرحله ' + (i + 1) + ' معتبر نیست.');
    const itemId = requireId_(it.itemId, 'شناسه مرحله ' + (i + 1));
    if (seen[itemId]) throw new Error('یک محتوا دوبار در مسیر آمده است.');
    seen[itemId] = true;
    if (!isWithinTeam_(itemId, team.id)) throw new Error('مرحله ' + (i + 1) + ' خارج از پوشه این تیم است.');
    clean.push({
      itemId: itemId,
      title: cleanText_(it.title, 150),
      required: toBoolCell_(it.required, true)
    });
  });

  const cfg = getConfig_();
  const sheet = ensureSheet_(cfg.PATHS_SHEET, PATH_HEADERS);

  withLock_(function () {
    const rows = sheet.getDataRange().getValues();
    const keep = rows.slice(1).filter(function (r) {
      const k = String(r[0] || '').trim().toLowerCase();
      return k && k !== teamKey;
    });
    const fresh = clean.map(function (it, i) { return [teamKey, it.itemId, i + 1, it.title, it.required]; });
    const all = [PATH_HEADERS].concat(keep, fresh);
    sheet.clearContents();
    sheet.getRange(1, 1, all.length, PATH_HEADERS.length).setValues(all);
  });

  cacheRemove_(['paths_v1']);
  return { ok: true, count: clean.length };
}

/* ---------------- محتوا ---------------- */

function uploadContent(payload) {
  const user = getUserContext_();
  requireAdmin_(user);
  if (!payload || typeof payload !== 'object') throw new Error('داده فایل معتبر نیست.');

  const teamKey = String(payload.teamKey || '').trim();
  if (TEAM_KEYS.indexOf(teamKey) === -1) throw new Error('تیم معتبر نیست.');
  const team = allTeamFolders_().find(function (t) { return t.key === teamKey; });
  if (!team) throw new Error('پوشه این تیم در درایو پیدا نشد.');

  const name = cleanText_(payload.name, 160).replace(/[\\/:*?"<>|]/g, '-');
  const ext = (name.split('.').pop() || '').toLowerCase();
  if (!name || name.indexOf('.') === -1 || !ext) throw new Error('نام فایل باید پسوند داشته باشد.');
  const allowedExt = ['pdf', 'ppt', 'pptx', 'doc', 'docx', 'xls', 'xlsx', 'mp4', 'webm', 'mp3', 'wav', 'png', 'jpg', 'jpeg', 'gif', 'webp', 'zip'];
  if (allowedExt.indexOf(ext) === -1) throw new Error('این نوع فایل مجاز نیست.');

  const mime = String(payload.mimeType || '').trim().toLowerCase();
  const mimeOk = mime.indexOf('video/') === 0 || mime.indexOf('audio/') === 0 ||
    (mime.indexOf('image/') === 0 && mime !== 'image/svg+xml') || ALLOWED_UPLOAD_MIMES.indexOf(mime) !== -1;
  if (!mimeOk) throw new Error('نوع محتوای فایل مجاز نیست.');

  const b64 = String(payload.dataBase64 || '').replace(/\s+/g, '');
  if (!b64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) throw new Error('محتوای فایل معتبر نیست.');
  const maxB64 = Math.ceil(getConfig_().MAX_UPLOAD_BYTES / 3) * 4;
  if (b64.length > maxB64) throw new Error('حجم فایل حداکثر ۵ مگابایت است.');

  let bytes;
  try { bytes = Utilities.base64Decode(b64); } catch (e) { throw new Error('محتوای فایل قابل خواندن نیست.'); }
  if (!bytes.length || bytes.length > getConfig_().MAX_UPLOAD_BYTES) throw new Error('حجم فایل حداکثر ۵ مگابایت است.');

  const blob = Utilities.newBlob(bytes, mime, name);
  const file = DriveApp.getFolderById(team.id).createFile(blob);
  return { ok: true, id: file.getId(), name: file.getName() };
}

/* ---------------- بایگانی و یادآور ---------------- */

function archiveAttempts(months) {
  const user = getUserContext_();
  requireAdmin_(user);
  let m = Number(months);
  if (!isFinite(m)) m = 12;
  m = Math.min(60, Math.max(1, Math.floor(m)));
  const cutoff = Date.now() - m * 30 * 24 * 3600 * 1000;
  const cfg = getConfig_();
  const sheet = ensureSheet_(cfg.ATTEMPTS_SHEET, ATTEMPTS_HEADERS);

  let archived = 0;
  let remaining = 0;
  withLock_(function () {
    const rows = sheet.getDataRange().getValues();
    const keep = [];
    const old = [];
    for (let i = 1; i < rows.length; i++) {
      const ts = rows[i][0];
      const time = ts instanceof Date ? ts.getTime() : Date.parse(String(ts || ''));
      if (isFinite(time) && time < cutoff) old.push(rows[i]);
      else keep.push(rows[i]);
    }
    if (old.length) {
      const archive = ensureSheet_(cfg.ATTEMPTS_ARCHIVE_SHEET, ATTEMPTS_HEADERS);
      archive.getRange(archive.getLastRow() + 1, 1, old.length, ATTEMPTS_HEADERS.length).setValues(old);
      const all = [ATTEMPTS_HEADERS].concat(keep);
      sheet.clearContents();
      sheet.getRange(1, 1, all.length, ATTEMPTS_HEADERS.length).setValues(all);
    }
    archived = old.length;
    remaining = keep.length;
  });

  return { ok: true, archived: archived, remaining: remaining, months: m };
}

function sendReminderEmails(teamKey) {
  const user = getUserContext_();
  requireAdmin_(user);
  const key = String(teamKey || '').trim();
  if (TEAM_KEYS.indexOf(key) === -1) throw new Error('تیم معتبر نیست.');

  const props = PropertiesService.getScriptProperties();
  const now = new Date();
  let today;
  try { today = Utilities.formatDate(now, Session.getScriptTimeZone(), 'yyyy-MM-dd'); }
  catch (e) { today = now.toISOString().slice(0, 10); }
  const flag = 'REMINDER_' + key;
  if (props.getProperty(flag) === today) throw new Error('امروز قبلاً برای این تیم یادآور ارسال شده است.');

  const allTeams = allTeamFolders_();
  const team = allTeams.find(function (t) { return t.key === key; });
  if (!team) throw new Error('پوشه این تیم در درایو پیدا نشد.');
  const teamConfig = TEAM_CONFIG.find(function (t) { return t.key === key; });

  let url = '';
  try { url = ScriptApp.getService().getUrl() || ''; } catch (e) { url = ''; }

  const meta = loadQuizMeta_();
  const users = loadUsers_();
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  Object.keys(users).forEach(function (email) {
    const rec = users[email];
    if (rec.active === false || rec.role === 'admin') return;
    if (rec.teams.indexOf(key) === -1) { skipped++; return; }
    const personTeams = allTeams.filter(function (t) { return rec.teams.indexOf(t.key) !== -1; });
    const rows = loadUserAttempts_(email);
    const agg = aggregateAttempts_(rows);
    const views = loadUserViews_(email);
    const learning = buildLearningState_({ email: email }, personTeams, meta, agg.byQuiz, views);
    const pending = learning.items.filter(function (x) { return x.teamKey === key && x.required && x.status !== 'done'; });
    if (!pending.length) { skipped++; return; }
    const lines = pending.map(function (x, i) { return (i + 1) + '. ' + x.title; }).join('\n');
    const body = (rec.name ? rec.name + ' عزیز،' : 'سلام،') + '\n\n' +
      'برای تکمیل مسیر یادگیری تیم ' + (teamConfig ? teamConfig.name : key) + ' این موارد باقی مانده است:\n\n' +
      lines + '\n\n' + (url ? 'ورود به آکادمی: ' + url + '\n\n' : '') +
      'با تشکر\nآکادمی یادگیری بیمه‌بازار';
    try {
      MailApp.sendEmail({ to: email, subject: 'یادآور مسیر یادگیری — ' + (teamConfig ? teamConfig.name : key), body: body, name: 'آکادمی یادگیری بیمه‌بازار' });
      sent++;
    } catch (e) { failed++; }
  });

  props.setProperty(flag, today);
  return { ok: true, sent: sent, skipped: skipped, failed: failed };
}

/* ---------------- گزارش‌ها ---------------- */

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
      const at = toIso_(rows[i][0]);
      const itemName = cleanText_(rows[i][3], 200);

      attempts.push({ at: at, email: email, name: (users[email] && users[email].name) || '', itemId: itemId, itemName: itemName, score: score, passed: passed, team: tk });

      let s = summaryMap[email];
      if (!s) s = summaryMap[email] = { email: email, name: (users[email] && users[email].name) || '', attempts: 0, passedItems: {}, lastAt: '' };
      s.attempts++;
      if (passed) s.passedItems[itemId] = true;
      if (!s.lastAt || at > s.lastAt) s.lastAt = at;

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
