/*******************************************************
 * آکادمی یادگیری بیمه‌بازار | مدیریت، مسیرها، محتوا و گزارش
 *******************************************************/

/* ---------------- داده‌های پنل مدیریت ---------------- */

function getAdminData(token) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  const cacheKey = 'admindata_v' + dataVersion_();
  const cachedAdminData = cacheGetBig_(cacheKey);
  if (cachedAdminData) return cachedAdminData;
  // پنل مدیریت نقطه ترمیم ساختار است: برگ‌های جامانده را همین‌جا می‌سازد (فقط برای مدیر و یک بار).
  ensureAcademySheets_(getSpreadsheet_());

  const page = queryUsersPage_({});
  const allTeams = loadTeams_();

  // فهرست محتوای تیم اول هم در همان پاسخ می‌آید تا تب مدیریت آزمون‌ها یک تماس اضافه نگیرد.
  let initialContent = null;
  try { initialContent = allTeams.length ? getTeamContent(token, allTeams[0].key) : null; } catch (e) { initialContent = null; }

  const out = {
    users: page.users,
    userSummary: page.summary,
    usersPage: { page: page.page, pageSize: page.pageSize, total: page.total, totalPages: page.totalPages },
    quizzes: listQuizzesRaw_(),
    paths: loadPathRows_(),
    teams: allTeams.map(publicTeam_),
    sheetInfo: getSpreadsheetInfo_(),
    roles: ALLOWED_ROLES.slice(),
    me: user.userId,
    teamContent: initialContent,
    globalExams: loadGlobalExams_().map(function (e) {
      return { examId: e.examId, title: e.title, passScore: e.passScore, startAt: e.startAt, endAt: e.endAt, teamKeys: e.teamKeys, active: e.active, questionCount: (e.questions || []).length, status: globalExamStatus_(e, Date.now()) };
    }),
    approvedQuestions: approvedQuestionsForAdmin_(),
    examSettings: pubExamSettings_(getExamSettings_())
  };
  cachePutBig_(cacheKey, out, CONFIG.CACHE_SECONDS);
  return out;
}

function getTeamContent(token, teamKey) {
  const user = getUserContext_(token);
  requireRole_(user, ['admin', 'team_manager']);
  const key = String(teamKey || '').trim();
  if (teamKeys_().indexOf(key) === -1) throw new Error('تیم معتبر نیست.');

  const teams = findTeamFolders_(user);
  const team = teams.find(function (t) { return t.key === key; });
  if (!team) throw new Error('به این تیم دسترسی ندارید.');

  const cacheKey = 'teamcontent_v' + dataVersion_() + '_' + team.key;
  const cachedContent = cacheGetBig_(cacheKey);
  if (cachedContent) return cachedContent;
  const out = [];
  collectFiles_(team.id, '', out, 0);
  const result = { teamKey: team.key, teamName: team.name, items: out };
  cachePutBig_(cacheKey, result, CONFIG.CACHE_SECONDS);
  return result;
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

function getQuizAdmin(token, itemId) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  const id = requireId_(itemId, 'شناسه محتوا');
  const row = findBaseQuizRow_(id);
  if (!row) throw new Error('آزمون پیدا نشد.');
  const approved = approvedAiQuestionsByItem_();
  return {
    itemId: row.itemId,
    itemName: row.itemName,
    passScore: row.passScore,
    active: row.active,
    questions: baseQuestionsFromRow_(row.rawQuestions),
    aiApprovedCount: approved[id] ? approved[id].questions.length : 0
  };
}

function saveQuiz(token, payload) {
  const user = getUserContext_(token);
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
  bumpDataVersion_();
  return { ok: true, itemId: itemId };
}

function deleteQuiz(token, itemId) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  const id = requireId_(itemId, 'شناسه محتوا');
  const sheet = ensureSheet_(getConfig_().QUIZ_SHEET, QUIZ_HEADERS);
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
  bumpDataVersion_();
  return { ok: true };
}

/* ---------------- آزمون کلی، پیام‌ها و تاریخچه ---------------- */

function newId_(prefix) {
  try { return prefix + String(Utilities.getUuid()).replace(/-/g, '').slice(0, 12); }
  catch (e) { return prefix + String(Date.now()) + String(Math.floor(Math.random() * 10000)); }
}

function approvedQuestionsForAdmin_() {
  const approved = approvedAiQuestionsByItem_();
  const out = [];
  Object.keys(approved).forEach(function (itemId) {
    (approved[itemId].questions || []).forEach(function (q) {
      out.push({
        questionId: q.questionId || '', itemId: itemId, itemName: approved[itemId].itemName || '',
        q: q.q, options: (q.options || []).slice(), answer: Number(q.answer), source: q.source || ''
      });
    });
  });
  return out;
}

function getGlobalExamAdmin(token) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  return {
    exams: loadGlobalExams_().map(function (e) {
      return { examId: e.examId, title: e.title, passScore: e.passScore, startAt: e.startAt, endAt: e.endAt, teamKeys: e.teamKeys, active: e.active, questionCount: (e.questions || []).length, questions: e.questions || [], status: globalExamStatus_(e, Date.now()) };
    }),
    approvedQuestions: approvedQuestionsForAdmin_()
  };
}

function saveGlobalExam(token, payload) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  if (!payload || typeof payload !== 'object') throw new Error('داده آزمون کلی معتبر نیست.');
  const title = cleanText_(payload.title || payload.name, 200);
  if (!title) throw new Error('عنوان آزمون کلی لازم است.');
  const passScore = clampPass_(payload.passScore);
  const start = parseDateInput_(payload.startAt);
  const end = parseDateInput_(payload.endAt);
  if (!start) throw new Error('تاریخ و زمان شروع آزمون کلی معتبر نیست.');
  if (!end) throw new Error('تاریخ و زمان پایان آزمون کلی معتبر نیست.');
  if (end.getTime() <= start.getTime()) throw new Error('زمان پایان آزمون کلی باید بعد از زمان شروع باشد.');
  const teamKeys = parseTeams_(payload.teamKeys);
  const active = toBoolCell_(payload.active, true);
  const wantedIds = [];
  if (Array.isArray(payload.questionIds)) {
    payload.questionIds.forEach(function (id) { const s = String(id || '').trim(); if (s && wantedIds.indexOf(s) === -1) wantedIds.push(s); });
  } else if (Array.isArray(payload.questions)) {
    payload.questions.forEach(function (q) { const s = String((q && q.questionId) || '').trim(); if (s && wantedIds.indexOf(s) === -1) wantedIds.push(s); });
  }
  if (!wantedIds.length) throw new Error('حداقل یک سوال تاییدشده برای آزمون کلی انتخاب کنید.');
  if (wantedIds.length > 10) throw new Error('تعداد سوالات هر آزمون حداکثر ۱۰ سوال است.');
  const approved = approvedQuestionsForAdmin_();
  const byId = {};
  approved.forEach(function (q) { if (q.questionId) byId[q.questionId] = q; });
  const questions = wantedIds.map(function (id) {
    const q = byId[id];
    if (!q) throw new Error('همه سوال‌های آزمون کلی باید از سوال‌های تاییدشده انتخاب شوند. سوال «' + id + '» تایید نشده یا پیدا نشد.');
    return { q: q.q, options: q.options.slice(), answer: q.answer, source: q.source || '', questionId: q.questionId, itemId: q.itemId };
  });
  const cfg = getConfig_();
  const sheet = ensureSheet_(cfg.GLOBAL_EXAMS_SHEET, GLOBAL_EXAM_HEADERS);
  let examId = String(payload.examId || '').trim();
  if (examId && !/^[A-Za-z0-9_-]{3,60}$/.test(examId)) throw new Error('شناسه آزمون کلی معتبر نیست.');
  if (!examId) examId = newId_('ge-');
  const nowIso = new Date().toISOString();
  let created = false;
  let wasNotifiedActive = false;
  withLock_(function () {
    const rows = sheet.getLastRow() > 1 ? sheet.getDataRange().getValues() : [];
    let rowIndex = -1;
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0] || '').trim() === examId) {
        rowIndex = i + 1;
        wasNotifiedActive = toBoolCell_(rows[i][7], true);
        break;
      }
    }
    const values = [examId, title, JSON.stringify(questions), passScore, start.toISOString(), end.toISOString(), teamKeys.join(','), active, user.username, rowIndex > 0 ? toIso_(rows[rowIndex - 1][9]) : nowIso, nowIso];
    if (rowIndex > 0) sheet.getRange(rowIndex, 1, 1, values.length).setValues([values]);
    else { sheet.appendRow(values); created = true; }
  });
  cacheRemove_(['globalexams_v' + dataVersion_()]);
  bumpDataVersion_();
  let notified = 0;
  if (payload.notify !== false && active && (created || !wasNotifiedActive)) {
    try {
      const res = sendNotifications_(user, {
        title: 'آزمون کلی: ' + title,
        body: 'آزمون کلی «' + title + '» از ' + start.toLocaleDateString('fa-IR') + ' تا ' + end.toLocaleDateString('fa-IR') + ' فعال است. از خانه وارد آزمون شوید.',
        type: 'global_exam', refId: examId, teamKeys: teamKeys, all: !teamKeys.length
      });
      notified = res.sent;
    } catch (e) { logServerError_('saveGlobalExam notify', e); }
  }
  return { ok: true, examId: examId, notified: notified };
}

function deleteGlobalExam(token, examId) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  const id = String(examId || '').trim();
  if (!/^[A-Za-z0-9_-]{3,60}$/.test(id)) throw new Error('شناسه آزمون کلی معتبر نیست.');
  const sheet = ensureSheet_(getConfig_().GLOBAL_EXAMS_SHEET, GLOBAL_EXAM_HEADERS);
  withLock_(function () {
    const rows = sheet.getLastRow() > 1 ? sheet.getDataRange().getValues() : [];
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0] || '').trim() === id) { sheet.deleteRow(i + 1); return; }
    }
    throw new Error('آزمون کلی پیدا نشد.');
  });
  bumpDataVersion_();
  return { ok: true };
}

function sendNotifications_(actor, payload) {
  if (!payload || typeof payload !== 'object') throw new Error('داده پیام معتبر نیست.');
  const title = cleanText_(payload.title, 200);
  const body = cleanText_(payload.body, 2000);
  if (!title) throw new Error('عنوان پیام لازم است.');
  if (!body) throw new Error('متن پیام لازم است.');
  const users = loadUsers_();
  const wantedTeamKeys = parseTeams_(payload.teamKeys);
  const rawList = Array.isArray(payload.userIds) ? payload.userIds : (Array.isArray(payload.emails) ? payload.emails : (Array.isArray(payload.usernames) ? payload.usernames : String(payload.recipients || '').split(/[,\n،]+/)));
  const explicit = rawList.map(function (x) { return String(x || '').trim().toLowerCase(); }).filter(function (x) { return !!x; });
  const all = payload.all === true || payload.target === 'all' || (!wantedTeamKeys.length && !explicit.length);
  const recipients = [];
  const seen = {};
  Object.keys(users).forEach(function (k) {
    const u = users[k];
    if (!u || u.status === 'disabled' || u.active === false) return;
    let hit = false;
    if (explicit.length) {
      const uname = String(u.username || '').toLowerCase();
      hit = explicit.indexOf(userKey_(u.email)) !== -1 || explicit.indexOf(String(u.userId || '').toLowerCase()) !== -1 || explicit.indexOf(uname) !== -1;
      if (!hit) hit = explicit.some(function (x) { return x.split('@')[0] === uname; });
    } else if (wantedTeamKeys.length) {
      hit = (u.teams || []).some(function (tk) { return wantedTeamKeys.indexOf(String(tk).toLowerCase()) !== -1; });
      if (hit && u.role === 'admin' && explicit.length === 0) hit = false;
    } else if (all) {
      hit = u.role !== 'admin';
    }
    if (!hit) return;
    const dedup = userKey_(u.email);
    if (seen[dedup]) return;
    seen[dedup] = true;
    recipients.push(u);
  });
  if (!recipients.length) throw new Error('گیرنده‌ای برای ارسال پیام پیدا نشد.');
  const type = cleanText_(payload.type || 'message', 40) || 'message';
  const refId = cleanText_(payload.refId || '', 80);
  const now = new Date();
  const rows = recipients.map(function (u) {
    return [newId_('ntf-'), u.userId, u.email, u.name || u.fullName || '', title, body, type, refId, actor ? actor.username : 'system', now, ''];
  });
  const cfg = getConfig_();
  withLock_(function () {
    const sheet = ensureSheet_(cfg.NOTIFICATIONS_SHEET, NOTIFICATION_HEADERS);
    const startRow = Math.max(sheet.getLastRow(), 1) + 1;
    sheet.getRange(startRow, 1, rows.length, NOTIFICATION_HEADERS.length).setValues(rows);
  });
  bumpNotificationVersion_();
  return { ok: true, sent: recipients.length, recipientCount: recipients.length };
}

function sendNotification(token, payload) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  return sendNotifications_(user, payload);
}

/* ---------------- کاربران ---------------- */

function saveUser(token, payload) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  if (!payload || typeof payload !== 'object') throw new Error('داده کاربر معتبر نیست.');

  const username = validateUsername_(payload.username);
  const role = String(payload.role || '').trim();
  if (ALLOWED_ROLES.indexOf(role) === -1) throw new Error('نقش معتبر نیست.');
  const fullName = cleanText_(payload.fullName || payload.name, 120);
  if (!fullName) throw new Error('نام کامل لازم است.');
  const status = String(payload.status || 'active').trim().toLowerCase() === 'disabled' ? 'disabled' : 'active';
  let teams = parseTeams_(payload.teams);
  if (role === 'admin') teams = teamKeys_();
  if (role !== 'admin' && !teams.length) throw new Error('برای این نقش حداقل یک تیم انتخاب کنید.');
  const password = payload.password ? validatePassword_(payload.password) : '';
  const editingId = payload.userId ? validateUserId_(payload.userId) : '';

  let saved = null;
  withLock_(function () {
    const index = loadUsersIndex_();
    let rec = editingId ? index.byId[editingId] : null;
    if (editingId && !rec) throw new Error('کاربر پیدا نشود.');
    if (!rec) {
      if (getUserByUsername_(username)) throw new Error('این یوزرنیم قبلاً ثبت شده است.');
      if (!password) throw new Error('برای کاربر جدید تعیین پسورد لازم است.');
      rec = newUserRecord_({
        username: username, fullName: fullName, password: password, role: role,
        teams: teams, status: status, mustChangePassword: payload.mustChangePassword !== false
      });
    } else {
      const other = getUserByUsername_(username);
      if (other && other.userId !== rec.userId) throw new Error('این یوزرنیم قبلاً ثبت شده است.');
      let activeAdmins = 0;
      index.records.forEach(function (r) {
        if (r.role === 'admin' && r.status === 'active') activeAdmins++;
      });
      if (rec.role === 'admin' && rec.status === 'active' && (role !== 'admin' || status !== 'active') && activeAdmins <= 1) {
        throw new Error('حداقل یک مدیر فعال باید در سامانه باقی بماند.');
      }
      rec.username = username;
      rec.fullName = fullName;
      rec.role = role;
      rec.teams = teams;
      rec.status = status;
      if (password) {
        const salt = generateSalt_();
        rec.passwordSalt = salt;
        rec.passwordHash = hashPassword_(password, salt);
        rec.passwordEnc = encryptPassword_(password);
        rec.mustChangePassword = true;
      }
    }
    saved = saveUserRecord_(rec);
  });

  return { ok: true, userId: saved.userId, username: saved.username, user: publicUserRecord_(saved) };
}

function deleteUser(token, userId) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  const targetId = validateUserId_(userId);
  if (targetId === user.userId) throw new Error('نمی‌توانید حساب خودتان را حذف کنید.');
  let targetUsername = '';

  withLock_(function () {
    const index = loadUsersIndex_();
    const rec = index.byId[targetId];
    if (!rec) throw new Error('کاربر پیدا نشد.');
    if (rec.role === 'admin' && rec.status === 'active') {
      let activeAdmins = 0;
      index.records.forEach(function (r) { if (r.role === 'admin' && r.status === 'active') activeAdmins++; });
      if (activeAdmins <= 1) throw new Error('حداقل یک مدیر فعال باید در سامانه باقی بماند.');
    }
    const sheet = usersSheet_();
    sheet.deleteRow(rec.rowIndex);
    invalidateUsersCache_();
    targetUsername = rec.username;
  });

  return { ok: true, username: targetUsername };
}

/* ---------------- مسیر یادگیری ---------------- */

function getTeamPath(token, teamKey) {
  const user = getUserContext_(token);
  requireRole_(user, ['admin', 'team_manager']);
  const key = String(teamKey || '').trim();
  if (teamKeys_().indexOf(key) === -1) throw new Error('تیم معتبر نیست.');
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
      const realName = realItemName_(r.itemId, r.title || name);
      return {
        itemId: r.itemId,
        title: realName,
        itemName: realName,
        required: r.required,
        hasQuiz: !!meta[r.itemId]
      };
    });
  return { teamKey: key, teamName: team.name, items: rows };
}

function savePath(token, payload) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  if (!payload || typeof payload !== 'object') throw new Error('داده مسیر معتبر نیست.');
  const teamKey = String(payload.teamKey || '').trim();
  if (teamKeys_().indexOf(teamKey) === -1) throw new Error('تیم معتبر نیست.');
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
  bumpDataVersion_();
  return { ok: true, count: clean.length };
}

/* ---------------- محتوا ---------------- */

function uploadContent(token, payload) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  if (!payload || typeof payload !== 'object') throw new Error('داده فایل معتبر نیست.');

  const teamKey = String(payload.teamKey || '').trim();
  if (teamKeys_().indexOf(teamKey) === -1) throw new Error('تیم معتبر نیست.');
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
  bumpDataVersion_();
  return { ok: true, id: file.getId(), name: file.getName() };
}

/* ---------------- بایگانی و یادآور ---------------- */

function archiveAttempts(token, months) {
  const user = getUserContext_(token);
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

  bumpDataVersion_();
  return { ok: true, archived: archived, remaining: remaining, months: m };
}

function sendReminderEmails(token, teamKey) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  const key = String(teamKey || '').trim();
  if (teamKeys_().indexOf(key) === -1) throw new Error('تیم معتبر نیست.');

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

  let url = '';
  try { url = ScriptApp.getService().getUrl() || ''; } catch (e) { url = ''; }

  throw new Error('ارسال یادآور ایمیلی با ورود یوزر و پسورد غیرفعال است؛ شیت Users ستون ایمیل ندارد. این قابلیت در مرحله بعد بازطراحی می‌شود.');
}

/* ---------------- گزارش‌ها ---------------- */

const REPORT_RANGE_DAYS = { '7': 7, '30': 30, 'all': 0 };
const DELETED_USER_NAME = 'کاربر حذف‌شده';

function normalizeReportRange_(value) {
  const v = String(value === undefined || value === null ? '' : value).trim().toLowerCase();
  return REPORT_RANGE_DAYS[v] !== undefined ? v : 'all';
}

function reportRangeInfo_(range) {
  const days = REPORT_RANGE_DAYS[range] || 0;
  const now = Date.now();
  return {
    key: range,
    days: days,
    label: range === '7' ? '۷ روز اخیر' : (range === '30' ? '۳۰ روز اخیر' : 'کل دوره'),
    from: days ? new Date(now - days * 86400000).toISOString() : '',
    to: new Date(now).toISOString()
  };
}

function userKey_(value) {
  return String(value === null || value === undefined ? '' : value).trim().toLowerCase().split('@')[0];
}

function resolveUserName_(users, value) {
  const raw = String(value === null || value === undefined ? '' : value).trim().toLowerCase();
  const rec = users[userKey_(raw)] || users[raw];
  const name = rec && (rec.fullName || rec.name);
  return name || DELETED_USER_NAME;
}

function readSheetRows_(name) {
  const sheet = ensureSheet_(name, sheetHeadersFor_(name));
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getDataRange().getValues();
}

function lessonsForTeams_(teamKeys, allTeams, meta, paths) {
  const teamByKey = {};
  allTeams.forEach(function (t) { teamByKey[t.key] = t; });
  const teamByItem = {};
  const teamOf = function (itemId) {
    if (teamByItem[itemId] !== undefined) return teamByItem[itemId];
    const t = findTeamOfItem_(itemId, allTeams);
    teamByItem[itemId] = t ? t.key : '';
    return teamByItem[itemId];
  };
  const byTeam = {};
  const seen = {};
  teamKeys.forEach(function (tk) { byTeam[tk] = []; });
  const add = function (teamKey, itemId, title, order) {
    if (!teamKey || teamKeys.indexOf(teamKey) === -1) return;
    const key = teamKey + '|' + itemId;
    if (seen[key]) return;
    seen[key] = true;
    const m = meta[itemId];
    let name = cleanText_(title, 200);
    if (!name && m) name = m.itemName;
    const realName = realItemName_(itemId, name);
    byTeam[teamKey].push({
      teamKey: teamKey,
      teamName: (teamByKey[teamKey] && teamByKey[teamKey].name) || teamKey,
      itemId: itemId,
      title: realName,
      hasQuiz: !!m,
      passScore: m ? m.passScore : 0,
      order: order
    });
  };

  const pathRows = paths.filter(function (r) { return teamKeys.indexOf(r.teamKey) !== -1; })
    .sort(function (a, b) {
      return (teamKeys.indexOf(a.teamKey) - teamKeys.indexOf(b.teamKey)) || (a.order - b.order);
    });
  const hasPath = {};
  pathRows.forEach(function (r) { hasPath[r.teamKey] = true; add(r.teamKey, r.itemId, r.title, r.order); });
  teamKeys.forEach(function (tk) {
    let idx = 1000;
    Object.keys(meta).forEach(function (itemId) {
      if (teamOf(itemId) !== tk) return;
      idx++;
      add(tk, itemId, '', idx);
    });
  });

  const all = [];
  teamKeys.forEach(function (tk) {
    byTeam[tk].sort(function (a, b) { return a.order - b.order; });
    byTeam[tk].forEach(function (l) { all.push(l); });
  });
  return { byTeam: byTeam, all: all, teamOf: teamOf };
}

function buildReportsData_(user, teamKey, rangeInput) {
  const range = normalizeReportRange_(rangeInput);
  const rangeInfo = reportRangeInfo_(range);
  const cutoff = REPORT_RANGE_DAYS[range] ? Date.now() - REPORT_RANGE_DAYS[range] * 86400000 : 0;
  const allTeams = allTeamFolders_();
  const allowed = allTeams.filter(function (t) { return user.teams.indexOf(t.key) !== -1; });
  if (!allowed.length) throw new Error('به هیچ تیمی دسترسی ندارید.');

  const key = String(teamKey || '').trim();
  let selected = null;
  if (key && key !== 'all') {
    selected = allowed.find(function (t) { return t.key === key; });
    if (!selected) throw new Error('به این تیم دسترسی ندارید.');
  }
  const scopeTeams = selected ? [selected] : allowed;
  const scopeKeys = scopeTeams.map(function (t) { return t.key; });
  const teamNames = {};
  allowed.forEach(function (t) { teamNames[t.key] = t.name; });

  const users = loadUsers_();
  const meta = loadQuizMeta_();
  const paths = loadPathRows_();
  const built = lessonsForTeams_(scopeKeys, allTeams, meta, paths);
  const teamOf = built.teamOf;
  const lessonKeys = {};
  built.all.forEach(function (l) { lessonKeys[l.teamKey + '|' + l.itemId] = true; });

  const attemptRows = readSheetRows_(getConfig_().ATTEMPTS_SHEET);
  const allAttempts = [];
  const summaryMap = {};
  const attemptsByUser = {};
  const teamAgg = {};
  scopeKeys.forEach(function (tk) { teamAgg[tk] = { attempts: 0, passed: 0, failed: 0 }; });

  for (let i = 1; i < attemptRows.length; i++) {
    const itemId = String(attemptRows[i][2] || '').trim();
    if (!itemId) continue;
    const tk = teamOf(itemId);
    if (scopeKeys.indexOf(tk) === -1) continue;
    const at = toIso_(attemptRows[i][0]);
    const time = Date.parse(at);
    if (cutoff && (!isFinite(time) || time < cutoff)) continue;
    const email = userKey_(attemptRows[i][1]);
    const score = Number(attemptRows[i][4]) || 0;
    const passed = toBoolCell_(attemptRows[i][5], false);
    const itemName = cleanText_(attemptRows[i][3], 200);
    const name = resolveUserName_(users, attemptRows[i][1]);

    allAttempts.push({ at: at, email: email, name: name, itemId: itemId, itemName: itemName, score: score, passed: passed, team: tk, teamName: teamNames[tk] || tk });

    let s = summaryMap[email];
    if (!s) s = summaryMap[email] = { email: email, attempts: 0, passedItems: {}, failed: 0, lastAt: '' };
    s.attempts++;
    if (passed) s.passedItems[itemId] = true;
    else s.failed++;
    if (!s.lastAt || at > s.lastAt) s.lastAt = at;

    if (!attemptsByUser[email]) attemptsByUser[email] = {};
    let au = attemptsByUser[email][itemId];
    if (!au) au = attemptsByUser[email][itemId] = { attempts: 0, passed: false, best: 0, lastAt: '' };
    au.attempts++;
    if (passed) au.passed = true;
    if (score > au.best) au.best = score;
    if (!au.lastAt || at > au.lastAt) au.lastAt = at;

    teamAgg[tk].attempts++;
    if (passed) teamAgg[tk].passed++;
    else teamAgg[tk].failed++;
  }
  allAttempts.sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });

  const viewsByUser = {};
  const viewRows = readSheetRows_(getConfig_().VIEWS_SHEET);
  for (let i = 1; i < viewRows.length; i++) {
    const itemId = String(viewRows[i][1] || '').trim();
    if (!itemId) continue;
    const tk = teamOf(itemId);
    if (scopeKeys.indexOf(tk) === -1) continue;
    const at = toIso_(viewRows[i][2]);
    const time = Date.parse(at);
    if (cutoff && (!isFinite(time) || time < cutoff)) continue;
    const email = userKey_(viewRows[i][0]);
    if (!viewsByUser[email]) viewsByUser[email] = {};
    const prev = viewsByUser[email][itemId];
    if (!prev || String(at) > String(prev)) viewsByUser[email][itemId] = at;
  }

  const metricsFor = function (rec, tKeys) {
    const ls = [];
    tKeys.forEach(function (tk) { (built.byTeam[tk] || []).forEach(function (l) { ls.push(l); }); });
    let done = 0;
    let passedLessons = 0;
    let attemptsCount = 0;
    let last = '';
    const userAttempts = attemptsByUser[rec.username] || {};
    const userViews = viewsByUser[rec.username] || {};
    ls.forEach(function (l) {
      const au = userAttempts[l.itemId];
      const viewedAt = userViews[l.itemId] || '';
      if (l.hasQuiz) {
        if (au && au.passed) { done++; passedLessons++; }
      } else if (viewedAt) {
        done++;
      }
      if (au) {
        attemptsCount += au.attempts;
        if (au.lastAt > last) last = au.lastAt;
      }
      if (viewedAt > last) last = viewedAt;
    });
    if (!last && rec.lastSeenAt) last = rec.lastSeenAt;
    return {
      progress: ls.length ? Math.round((done / ls.length) * 100) : 0,
      passedLessons: passedLessons,
      done: done,
      attempts: attemptsCount,
      lastActivity: last
    };
  };

  const scopeSet = {};
  scopeKeys.forEach(function (k) { scopeSet[k] = true; });
  const learnerList = Object.keys(users).map(function (k) { return users[k]; }).filter(function (u) { return u.role === 'learner'; });
  const uniqueExperts = [];
  const expertByUser = {};
  learnerList.forEach(function (u) {
    const mine = (u.teams || []).filter(function (k) { return scopeSet[k]; });
    if (!mine.length) return;
    const m = metricsFor(u, mine);
    const e = {
      userId: u.userId, fullName: u.fullName || u.name || DELETED_USER_NAME, username: u.username,
      teams: mine, teamNames: mine.map(function (k) { return teamNames[k] || k; }),
      active: !!u.active, online: !!u.online, lastSeenAt: u.lastSeenAt || '',
      progress: m.progress, passedLessons: m.passedLessons, doneLessons: m.done, attempts: m.attempts,
      lastActivity: m.lastActivity || u.lastSeenAt || ''
    };
    uniqueExperts.push(e);
    expertByUser[u.userId] = u;
  });
  uniqueExperts.sort(function (a, b) { return (a.progress - b.progress) || String(a.fullName).localeCompare(String(b.fullName), 'fa'); });

  const teams = scopeTeams.map(function (t) {
    const tk = t.key;
    const members = Object.keys(users).map(function (k) { return users[k]; }).filter(function (u) { return u.role !== 'admin' && (u.teams || []).indexOf(tk) !== -1; });
    const learners = members.filter(function (u) { return u.role === 'learner'; });
    const experts = learners.map(function (u) {
      const m = metricsFor(u, [tk]);
      return {
        userId: u.userId, fullName: u.fullName || u.name || DELETED_USER_NAME, username: u.username,
        teams: (u.teams || []).filter(function (k) { return scopeSet[k]; }),
        active: !!u.active, online: !!u.online, lastSeenAt: u.lastSeenAt || '',
        progress: m.progress, passedLessons: m.passedLessons, doneLessons: m.done, attempts: m.attempts,
        lastActivity: m.lastActivity || u.lastSeenAt || ''
      };
    }).sort(function (a, b) { return (a.progress - b.progress) || String(a.fullName).localeCompare(String(b.fullName), 'fa'); });
    const active = learners.filter(function (u) { return u.active; }).length;
    const online = learners.filter(function (u) { return u.online; }).length;
    let sumProgress = 0;
    let passedQuizzes = 0;
    experts.forEach(function (e) { sumProgress += e.progress; passedQuizzes += e.passedLessons; });
    const agg = teamAgg[tk] || { attempts: 0, passed: 0, failed: 0 };
    return {
      key: tk, name: t.name, members: members.length, expertsCount: learners.length, experts: experts,
      active: active, activePercent: learners.length ? Math.round((active / learners.length) * 100) : 0,
      online: online, progress: learners.length ? Math.round(sumProgress / learners.length) : 0,
      passedQuizzes: passedQuizzes, attempts: agg.attempts, passedAttempts: agg.passed, failedAttempts: agg.failed,
      passRate: agg.attempts ? Math.round((agg.passed / agg.attempts) * 100) : 0
    };
  });

  const lessonStatsMap = {};
  built.all.forEach(function (l) {
    lessonStatsMap[l.teamKey + '|' + l.itemId] = {
      itemId: l.itemId, title: l.title, team: l.teamKey, teamName: l.teamName, hasQuiz: l.hasQuiz,
      passScore: l.passScore, attempts: 0, passed: 0, failed: 0, passedLearners: {}
    };
  });
  allAttempts.forEach(function (a) {
    const st = lessonStatsMap[a.team + '|' + a.itemId];
    if (!st) return;
    st.attempts++;
    if (a.passed) { st.passed++; st.passedLearners[a.email] = true; }
    else st.failed++;
  });
  const lessons = Object.keys(lessonStatsMap).map(function (k) {
    const st = lessonStatsMap[k];
    return {
      itemId: st.itemId, title: st.title, team: st.team, teamName: st.teamName, hasQuiz: st.hasQuiz, passScore: st.passScore,
      attempts: st.attempts, passed: st.passed, failed: st.failed,
      passedLearners: Object.keys(st.passedLearners).length,
      passRate: st.attempts ? Math.round((st.passed / st.attempts) * 100) : 0
    };
  });

  const summary = Object.keys(summaryMap).map(function (k) {
    const s = summaryMap[k];
    const u = users[k];
    return {
      userId: u ? u.userId : '', email: s.email, username: s.email, name: resolveUserName_(users, k),
      teams: u ? (u.teams || []).filter(function (t) { return scopeSet[t]; }) : [],
      active: u ? !!u.active : false, online: u ? !!u.online : false, lastSeenAt: u ? (u.lastSeenAt || '') : '',
      attempts: s.attempts, passedCount: Object.keys(s.passedItems).length, failedCount: s.failed, lastAt: s.lastAt
    };
  }).sort(function (a, b) { return (b.passedCount - a.passedCount) || a.email.localeCompare(b.email); });

  const byQuiz = lessons.filter(function (l) { return l.hasQuiz && l.attempts > 0; }).map(function (l) {
    return { itemId: l.itemId, itemName: l.title, team: l.team, attempts: l.attempts, passed: l.passed, passRate: l.passRate };
  }).sort(function (a, b) { return a.team.localeCompare(b.team) || (b.attempts - a.attempts); });

  const weakestTeams = teams.filter(function (t) { return t.expertsCount > 0; }).slice()
    .sort(function (a, b) { return (a.progress - b.progress) || (b.attempts - a.attempts); }).slice(0, 3);
  const weakestLessons = lessons.filter(function (l) { return l.hasQuiz && l.attempts > 0; }).slice()
    .sort(function (a, b) { return (b.failed - a.failed) || (a.passRate - b.passRate) || (b.attempts - a.attempts); }).slice(0, 5);

  const activeExperts = uniqueExperts.filter(function (e) { return e.active; }).length;
  const onlineExperts = uniqueExperts.filter(function (e) { return e.online; }).length;
  let sumProgress = 0;
  let passedQuizzes = 0;
  uniqueExperts.forEach(function (e) { sumProgress += e.progress; passedQuizzes += e.passedLessons; });
  const totalPassedAttempts = scopeKeys.reduce(function (n, k) { return n + ((teamAgg[k] && teamAgg[k].passed) || 0); }, 0);
  const totalFailedAttempts = scopeKeys.reduce(function (n, k) { return n + ((teamAgg[k] && teamAgg[k].failed) || 0); }, 0);

  return {
    selectedTeam: selected ? selected.key : 'all',
    selectedTeamName: selected ? selected.name : 'همه تیم‌ها',
    range: range,
    rangeLabel: rangeInfo.label,
    from: rangeInfo.from,
    to: rangeInfo.to,
    teamOptions: allowed.map(function (t) { return { key: t.key, name: t.name }; }),
    teams: teams,
    generatedAt: new Date().toISOString(),
    totalAttempts: allAttempts.length,
    attempts: allAttempts,
    summary: summary,
    byQuiz: byQuiz,
    experts: uniqueExperts,
    lessons: lessons,
    weakestTeams: weakestTeams,
    weakestLessons: weakestLessons,
    overview: {
      teams: scopeTeams.length, experts: uniqueExperts.length, active: activeExperts,
      activePercent: uniqueExperts.length ? Math.round((activeExperts / uniqueExperts.length) * 100) : 0,
      online: onlineExperts, progress: uniqueExperts.length ? Math.round(sumProgress / uniqueExperts.length) : 0,
      attempts: allAttempts.length, passedQuizzes: passedQuizzes, passedAttempts: totalPassedAttempts,
      failedAttempts: totalFailedAttempts,
      passRate: allAttempts.length ? Math.round((totalPassedAttempts / allAttempts.length) * 100) : 0
    }
  };
}

function getReports(token, teamKey, rangeKey) {
  const user = getUserContext_(token);
  requireRole_(user, ['admin', 'team_manager']);
  const scope = user.role === 'admin' ? 'admin' : ('mgr_' + (user.teams || []).slice().sort().join('_'));
  const safeTeam = String(teamKey || 'all').trim() || 'all';
  const safeRange = normalizeReportRange_(rangeKey);
  const cacheKey = 'reports_v' + progressVersion_() + '_p' + presenceVersion_() + '_' + scope + '_' + safeTeam + '_' + safeRange;
  const cachedReports = cacheGetBig_(cacheKey);
  if (cachedReports) return cachedReports;
  const data = buildReportsData_(user, teamKey, rangeKey);
  data.attempts = data.attempts.slice(0, 1000);
  data.summary = data.summary.slice(0, 500);
  data.byQuiz = data.byQuiz.slice(0, 300);
  data.weakestLessons = data.weakestLessons.slice(0, 5);
  // فهرست بخش‌های دیده‌نشده در همان پاسخ گزارش می‌آید تا صفحه گزارش‌ها با یک تماس باز شود.
  data.gaps = buildLessonGapsAdmin_(user, { teamKey: safeTeam, status: 'all' });
  cachePutBig_(cacheKey, data, CONFIG.CACHE_SECONDS);
  return data;
}

function buildExpertProfile_(rec, teamKeys, allTeams, meta, paths, attemptRows, viewRows, users) {
  const built = lessonsForTeams_(teamKeys, allTeams, meta, paths);
  const teamOf = built.teamOf;
  const teamNames = {};
  allTeams.forEach(function (t) { teamNames[t.key] = t.name; });
  const uname = rec.username;
  const attemptsByItem = {};
  const lastAttemptAt = {};
  for (let i = 1; i < attemptRows.length; i++) {
    if (userKey_(attemptRows[i][1]) !== uname) continue;
    const itemId = String(attemptRows[i][2] || '').trim();
    if (!itemId) continue;
    const tk = teamOf(itemId);
    if (teamKeys.indexOf(tk) === -1) continue;
    const at = toIso_(attemptRows[i][0]);
    if (!attemptsByItem[itemId]) attemptsByItem[itemId] = [];
    attemptsByItem[itemId].push({ at: at, score: Number(attemptRows[i][4]) || 0, passed: toBoolCell_(attemptRows[i][5], false) });
    if (!lastAttemptAt[itemId] || at > lastAttemptAt[itemId]) lastAttemptAt[itemId] = at;
  }
  const views = {};
  for (let i = 1; i < viewRows.length; i++) {
    if (userKey_(viewRows[i][0]) !== uname) continue;
    const itemId = String(viewRows[i][1] || '').trim();
    if (!itemId) continue;
    const tk = teamOf(itemId);
    if (teamKeys.indexOf(tk) === -1) continue;
    const at = toIso_(viewRows[i][2]);
    if (!views[itemId] || at > views[itemId]) views[itemId] = at;
  }

  let lastActivity = rec.lastSeenAt || '';
  let passedLessons = 0;
  let doneLessons = 0;
  let attemptsTotal = 0;
  const lessons = built.all.map(function (l) {
    const ats = (attemptsByItem[l.itemId] || []).slice().sort(function (a, b) { return String(b.at).localeCompare(String(a.at)); });
    const viewedAt = views[l.itemId] || '';
    const passed = ats.some(function (x) { return x.passed; });
    let bestScore = 0;
    ats.forEach(function (x) { if (x.score > bestScore) bestScore = x.score; });
    let status;
    if (l.hasQuiz) status = passed ? 'passed' : (ats.length ? 'taken' : (viewedAt ? 'viewed' : 'unseen'));
    else status = viewedAt ? 'viewed' : 'unseen';
    const done = l.hasQuiz ? passed : !!viewedAt;
    if (done) doneLessons++;
    if (l.hasQuiz && passed) passedLessons++;
    attemptsTotal += ats.length;
    if (lastAttemptAt[l.itemId] > lastActivity) lastActivity = lastAttemptAt[l.itemId];
    if (viewedAt > lastActivity) lastActivity = viewedAt;
    const lastAttempt = ats[0] || null;
    return {
      itemId: l.itemId, team: l.teamKey, teamName: l.teamName, title: l.title, hasQuiz: l.hasQuiz, passScore: l.passScore,
      status: status, viewed: !!viewedAt, lastViewedAt: viewedAt, passed: passed, bestScore: bestScore,
      attemptsCount: ats.length, attempts: ats,
      lastScore: lastAttempt ? lastAttempt.score : 0,
      lastPassed: !!(lastAttempt && lastAttempt.passed),
      lastAttemptAt: lastAttempt ? lastAttempt.at : '',
      lastStatus: lastAttempt ? (lastAttempt.passed ? 'passed' : 'failed') : status
    };
  });
  const total = lessons.length;
  const presence = presenceForUser_(rec.userId, rec.lastSeenAt);
  const countStatus = function (s) { return lessons.filter(function (l) { return l.status === s; }).length; };
  return {
    summary: {
      userId: rec.userId, fullName: rec.fullName || rec.name || DELETED_USER_NAME, username: rec.username,
      role: rec.role, active: rec.status === 'active', online: presence.online,
      lastSeenAt: presence.lastSeenAt || rec.lastSeenAt || '',
      teams: teamKeys.map(function (k) { return { key: k, name: teamNames[k] || k }; }),
      progress: total ? Math.round((doneLessons / total) * 100) : 0,
      passedLessons: passedLessons, doneLessons: doneLessons, totalLessons: total,
      passedCount: countStatus('passed'), takenCount: countStatus('taken'), viewedCount: countStatus('viewed'), unseenCount: countStatus('unseen'),
      attempts: attemptsTotal, lastActivity: lastActivity
    },
    lessons: lessons
  };
}

function getExpertProfile(token, userId) {
  const caller = getUserContext_(token);
  return getExpertProfileForCaller_(caller, userId);
}

function getExpertProfileForCaller_(caller, userId) {
  requireRole_(caller, ['admin', 'team_manager']);
  const targetId = validateUserId_(userId);
  const profileScope = caller.role === 'admin' ? 'admin' : ('mgr_' + (caller.teams || []).slice().sort().join('_'));
  const profileCacheKey = 'expertprofile_v' + progressVersion_() + '_p' + presenceVersion_() + '_' + profileScope + '_' + targetId;
  const cachedProfile = cacheGetBig_(profileCacheKey);
  if (cachedProfile) return cachedProfile;
  const rec = getUserById_(targetId);
  if (!rec || rec.role !== 'learner') throw new Error('کارشناس پیدا نشد.');
  const allTeams = allTeamFolders_();
  const allowed = caller.role === 'admin' ? allTeams : allTeams.filter(function (t) { return caller.teams.indexOf(t.key) !== -1; });
  const allowedKeys = allowed.map(function (t) { return t.key; });
  const targetTeams = (rec.role === 'admin' ? allowedKeys : (rec.teams || [])).filter(function (k) { return allowedKeys.indexOf(k) !== -1; });
  if (caller.role !== 'admin' && !targetTeams.length) throw new Error('به این کارشناس دسترسی ندارید.');
  if (!targetTeams.length) throw new Error('این کارشناس به تیمی متصل نیست.');

  const users = loadUsers_();
  const meta = loadQuizMeta_();
  const paths = loadPathRows_();
  const attemptRows = readSheetRows_(getConfig_().ATTEMPTS_SHEET);
  const viewRows = readSheetRows_(getConfig_().VIEWS_SHEET);
  const profile = buildExpertProfile_(rec, targetTeams, allTeams, meta, paths, attemptRows, viewRows, users);
  cachePutBig_(profileCacheKey, profile, CONFIG.CACHE_SECONDS);
  return profile;
}

/* ---------------- خروجی اکسل (Google Sheet + CSV هر برگ) ---------------- */

function csvCell_(v) {
  const s = String(v === null || v === undefined ? '' : v);
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function csvText_(rows) {
  return '\uFEFF' + rows.map(function (r) { return r.map(csvCell_).join(','); }).join('\r\n');
}

function persianDigits_(value) {
  return String(value === null || value === undefined ? '' : value).replace(/\d/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[d]; });
}

function gregorianToJalali_(gy, gm, gd) {
  const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days = 355666 + (365 * gy) + Math.floor((gy2 + 3) / 4) - Math.floor((gy2 + 99) / 100) + Math.floor((gy2 + 399) / 400) + gd + gdm[gm - 1];
  let jy = -1595 + (33 * Math.floor(days / 12053));
  days %= 12053;
  jy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) { jy += Math.floor((days - 1) / 365); days = (days - 1) % 365; }
  const jm = days < 186 ? 1 + Math.floor(days / 31) : 7 + Math.floor((days - 186) / 30);
  const jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);
  return { jy: jy, jm: jm, jd: jd };
}

function jalaliDateLabel_(date) {
  const d = date || new Date();
  // تاریخ تهران (UTC+3:30)
  const tehran = new Date(d.getTime() + (3.5 * 3600 * 1000));
  const j = gregorianToJalali_(tehran.getUTCFullYear(), tehran.getUTCMonth() + 1, tehran.getUTCDate());
  const mm = j.jm < 10 ? '0' + j.jm : String(j.jm);
  const dd = j.jd < 10 ? '0' + j.jd : String(j.jd);
  return persianDigits_(j.jy + '-' + mm + '-' + dd);
}

function exportDateText_(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  try {
    return Utilities.formatDate(d, 'Asia/Tehran', 'yyyy-MM-dd HH:mm');
  } catch (e) {
    return String(iso).replace('T', ' ').slice(0, 16);
  }
}

function statusLabel_(status) {
  return { unseen: 'دیده نشده', viewed: 'دیده شده', taken: 'آزمون داده', passed: 'پاس شده' }[status] || 'دیده نشده';
}

function reportsFolder_() {
  const root = ensureRootFolder_();
  let folder = null;
  try {
    const it = root.getFoldersByName(REPORTS_FOLDER_NAME);
    if (it && it.hasNext()) folder = it.next();
  } catch (e) { folder = null; }
  if (!folder) {
    try {
      const it2 = DriveApp.getFoldersByName(REPORTS_FOLDER_NAME);
      while (it2 && it2.hasNext()) { folder = it2.next(); break; }
    } catch (e) { folder = null; }
  }
  if (!folder) folder = root.createFolder(REPORTS_FOLDER_NAME);
  return folder;
}

function storeReportFileId_(key, id) {
  try {
    const props = PropertiesService.getScriptProperties();
    if (id) props.setProperty('REPORT_FILE_ID_' + key, String(id));
    else props.deleteProperty('REPORT_FILE_ID_' + key);
  } catch (e) { /* بی‌اثر */ }
}

function findReportSpreadsheet_(key, fixedName, folder) {
  const props = PropertiesService.getScriptProperties();
  let ss = null;
  let id = '';
  try { id = String(props.getProperty('REPORT_FILE_ID_' + key) || '').trim(); } catch (e) { id = ''; }
  if (id) {
    try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; }
    if (!ss) storeReportFileId_(key, '');
  }
  if (!ss) {
    try {
      const files = folder.getFilesByName(fixedName);
      while (files && files.hasNext()) {
        const f = files.next();
        if (f.getMimeType && f.getMimeType() !== 'application/vnd.google-apps.spreadsheet') continue;
        try { ss = SpreadsheetApp.openById(f.getId()); } catch (e) { ss = null; }
        if (ss) break;
      }
    } catch (e) { ss = null; }
  }
  return ss;
}

function shareReportFile_(file) {
  try {
    if (!file || typeof file.setSharing !== 'function') throw new Error('امکان تنظیم اشتراک فایل در این محیط وجود ندارد.');
    const access = (typeof DriveApp !== 'undefined' && DriveApp.Access) ? DriveApp.Access.ANYONE_WITH_LINK : 'ANYONE_WITH_LINK';
    const permission = (typeof DriveApp !== 'undefined' && DriveApp.Permission) ? DriveApp.Permission.VIEW : 'VIEW';
    file.setSharing(access, permission);
    return { shared: true, shareWarning: '' };
  } catch (e) {
    logServerError_('shareReportFile_', e);
    const detail = (e && e.message) ? (' (' + e.message + ')') : '';
    return {
      shared: false,
      shareWarning: 'اشتراک‌گذاری خودکار فایل گزارش با «هر کسی که لینک را دارد» ممکن نشد' + detail + '. این محدودیت معمولاً از تنظیمات سازمانی گوگل‌درایو می‌آید؛ مدیر سازمان باید اشتراک‌گذاری با لینک را مجاز کند یا فایل را دستی برای بیننده هم‌رسانی کند.'
    };
  }
}

function writeWorkbook_(name, sheets, options) {
  const opts = options && typeof options === 'object' ? options : {};
  const key = String(opts.key || 'system').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 60) || 'system';
  const fixedName = String(opts.fixedName || name || 'گزارش آکادمی');
  const folder = reportsFolder_();
  let ss = findReportSpreadsheet_(key, fixedName, folder);
  let reused = !!ss;
  if (!ss) {
    ss = SpreadsheetApp.create(fixedName);
    reused = false;
    try { DriveApp.getFileById(ss.getId()).moveTo(folder); } catch (e) { /* در ریشه درایو می‌ماند */ }
  }
  storeReportFileId_(key, ss.getId());

  const created = [];
  const keep = {};
  sheets.forEach(function (sh, idx) {
    keep[sh.name] = true;
    let sheet = ss.getSheetByName(sh.name);
    if (!sheet) {
      if (!reused && idx === 0) {
        const first = ss.getSheets()[0];
        if (first && first.getName() === 'Sheet1' && first.getLastRow() === 0) { first.setName(sh.name); sheet = first; }
      }
      if (!sheet) sheet = ss.insertSheet(sh.name);
    }
    try { sheet.clearContents(); } catch (e) { /* بی‌اثر */ }
    const rows = sh.rows || [];
    const width = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
    if (rows.length && width) {
      const norm = rows.map(function (r) {
        const copy = r.slice();
        while (copy.length < width) copy.push('');
        return copy;
      });
      sheet.getRange(1, 1, norm.length, width).setValues(norm);
      try { sheet.getRange(1, 1, 1, width).setFontWeight('bold'); } catch (e) { /* بی‌اثر */ }
      try { sheet.setFrozenRows(1); } catch (e) { /* بی‌اثر */ }
    }
    let gid = idx;
    try { gid = sheet.getSheetId(); } catch (e) { gid = idx; }
    created.push({
      name: sh.name,
      rowCount: Math.max(0, rows.length - 1),
      csvUrl: 'https://docs.google.com/spreadsheets/d/' + ss.getId() + '/export?format=csv&gid=' + gid,
      csv: csvText_(rows)
    });
  });
  try {
    ss.getSheets().forEach(function (sh) {
      if (!keep[sh.getName()]) ss.deleteSheet(sh);
    });
  } catch (e) { /* بی‌اثر */ }

  let file = null;
  try { file = DriveApp.getFileById(ss.getId()); } catch (e) { file = null; }
  if (file) {
    try { if (file.getParents && !file.getParents().hasNext()) file.moveTo(folder); } catch (e) { /* بی‌اثر */ }
  }
  const share = shareReportFile_(file);
  return {
    ok: true, name: fixedName, id: ss.getId(), url: ss.getUrl(),
    generatedAt: new Date().toISOString(), sheets: created,
    reused: reused, shared: !!share.shared, shareWarning: share.shareWarning || ''
  };
}

function reportWorkbookSheets_(data, name) {
  const o = data.overview;
  const summaryRows = [
    ['گزارش آکادمی یادگیری بیمه‌بازار'],
    ['نام گزارش', name],
    ['تاریخ گزارش', jalaliDateLabel_(new Date())],
    ['بازه زمانی', data.rangeLabel],
    ['تیم', data.selectedTeamName],
    [],
    ['شاخص', 'مقدار'],
    ['تعداد تیم‌ها', o.teams],
    ['تعداد کارشناسان', o.experts],
    ['کارشناسان فعال', o.active],
    ['درصد کارشناسان فعال', o.activePercent + '٪'],
    ['کارشناسان آنلاین', o.online],
    ['میانگین پیشرفت', o.progress + '٪'],
    ['کل تلاش‌ها', o.attempts],
    ['آزمون‌های پاس‌شده', o.passedQuizzes],
    ['نرخ قبولی', o.passRate + '٪'],
    ['ضعیف‌ترین تیم‌ها', data.weakestTeams.map(function (t) { return t.name + ' (' + t.progress + '٪)'; }).join('، ')],
    ['ضعیف‌ترین درس‌ها', data.weakestLessons.map(function (l) { return l.title + ' (' + l.failed + ' رد)'; }).join('، ')]
  ];
  const teamRows = [['تیم', 'اعضا', 'کارشناسان', 'فعال', 'درصد فعال', 'آنلاین', 'پیشرفت', 'آزمون‌های پاس‌شده', 'تلاش‌ها', 'رد شدن', 'نرخ قبولی']];
  data.teams.forEach(function (t) {
    teamRows.push([t.name, t.members, t.expertsCount, t.active, t.activePercent + '٪', t.online, t.progress + '٪', t.passedQuizzes, t.attempts, t.failedAttempts, t.passRate + '٪']);
  });
  const expertRows = [['نام', 'یوزرنیم', 'تیم‌ها', 'وضعیت حساب', 'آنلاین', 'آخرین حضور', 'پیشرفت', 'درس‌های پاس‌شده', 'تلاش‌ها', 'آخرین فعالیت']];
  data.experts.forEach(function (e) {
    expertRows.push([e.fullName, e.username, e.teamNames.join('، '), e.active ? 'فعال' : 'غیرفعال', e.online ? 'آنلاین' : 'آفلاین', exportDateText_(e.lastSeenAt), e.progress + '٪', e.passedLessons, e.attempts, exportDateText_(e.lastActivity)]);
  });
  const lessonRows = [['تیم', 'درس', 'آزمون دارد', 'تلاش‌ها', 'قبولی', 'رد شدن', 'نرخ قبولی', 'کارشناسان پاس‌شده']];
  data.lessons.forEach(function (l) {
    lessonRows.push([l.teamName, l.title, l.hasQuiz ? 'بله' : 'خیر', l.attempts, l.passed, l.failed, l.passRate + '٪', l.passedLearners]);
  });
  const activityRows = [['زمان', 'کاربر', 'یوزرنیم', 'تیم', 'آزمون', 'نمره', 'نتیجه']];
  data.attempts.slice(0, 5000).forEach(function (a) {
    activityRows.push([exportDateText_(a.at), a.name, a.email, a.teamName, a.itemName, a.score + '٪', a.passed ? 'قبول' : 'رد']);
  });
  return [
    { name: 'خلاصه', rows: summaryRows },
    { name: 'تیم‌ها', rows: teamRows },
    { name: 'کارشناسان', rows: expertRows },
    { name: 'وضعیت درس‌ها', rows: lessonRows },
    { name: 'آخرین فعالیت‌ها', rows: activityRows }
  ];
}

function exportReports(token, options) {
  const user = getUserContext_(token);
  requireRole_(user, ['admin', 'team_manager']);
  const opts = options && typeof options === 'object' ? options : {};
  if (opts.userId) {
    const profile = getExpertProfileForCaller_(user, opts.userId);
    const s = profile.summary;
    const cleanBase = ('گزارش کارشناس ' + s.username).replace(/[\\/:*?"<>|]/g, '-').slice(0, 180);
    const summaryRows = [
      ['گزارش کارشناس آکادمی بیمه‌بازار'],
      ['نام', s.fullName], ['یوزرنیم', s.username], ['تیم‌ها', s.teams.map(function (t) { return t.name; }).join('، ')],
      ['وضعیت حساب', s.active ? 'فعال' : 'غیرفعال'], ['آنلاین', s.online ? 'آنلاین' : 'آفلاین'],
      ['آخرین حضور', exportDateText_(s.lastSeenAt)], ['پیشرفت', s.progress + '٪'],
      ['درس‌های پاس‌شده', s.passedLessons], ['درس‌های انجام‌شده', s.doneLessons + ' از ' + s.totalLessons],
      ['تعداد تلاش‌ها', s.attempts], ['آخرین فعالیت', exportDateText_(s.lastActivity)]
    ];
    const lessonRows = [['تیم', 'درس', 'وضعیت', 'آخرین مشاهده', 'بهترین نمره', 'تعداد تلاش', 'آخرین تلاش']];
    const attemptRows = [['تیم', 'درس', 'زمان', 'نمره', 'نتیجه']];
    profile.lessons.forEach(function (l) {
      lessonRows.push([l.teamName, l.title, statusLabel_(l.status), exportDateText_(l.lastViewedAt), l.attemptsCount ? l.bestScore + '٪' : '—', l.attemptsCount, l.attempts.length ? exportDateText_(l.attempts[0].at) : '']);
      l.attempts.slice().reverse().forEach(function (a) {
        attemptRows.push([l.teamName, l.title, exportDateText_(a.at), a.score + '٪', a.passed ? 'قبول' : 'رد']);
      });
    });
    const wb = writeWorkbook_(cleanBase, [
      { name: 'خلاصه', rows: summaryRows },
      { name: 'وضعیت درس‌ها', rows: lessonRows },
      { name: 'تلاش‌ها', rows: attemptRows }
    ], { key: 'expert_' + s.userId, fixedName: cleanBase });
    wb.scope = 'expert';
    wb.userId = s.userId;
    return wb;
  }

  const data = buildReportsData_(user, opts.teamKey || 'all', opts.range);
  const fileName = 'گزارش آکادمی';
  const wb = writeWorkbook_(fileName, reportWorkbookSheets_(data, fileName), { key: 'system', fixedName: fileName });
  wb.scope = 'system';
  wb.teamKey = data.selectedTeam;
  wb.range = data.range;
  wb.summary = data.overview;
  wb.attemptsCount = data.attempts.length;
  return wb;
}

/* ---------------- مدیریت تیم‌ها (افزودن/ویرایش/حذف) ---------------- */

function publicTeam_(t) {
  return {
    key: t.key, name: t.name, aliases: (t.aliases || []).slice(),
    color: t.color || 'blue', icon: t.icon || '◈',
    folderId: t.folderId || '', order: Number(t.order) || 0,
    createdAt: t.createdAt || '', updatedAt: t.updatedAt || ''
  };
}

function listTeams(token) {
  const user = getUserContext_(token);
  requireRole_(user, ['admin', 'team_manager']);
  return { ok: true, teams: loadTeams_().map(publicTeam_), sheetInfo: getSpreadsheetInfo_() };
}

function rewriteSheetRows_(sheet, headers, rows) {
  if (!sheet) return;
  const last = sheet.getLastRow();
  if (last > 1) sheet.getRange(2, 1, last - 1, headers.length).clearContent();
  if (rows.length) sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
}

/* تغییر کلید تیم: همه ارجاع‌های شیت‌ها را یک‌جا منتقل می‌کند تا داده‌های قبلی دست‌نخورده بمانند. */
function migrateTeamKeyReferences_(oldKey, newKey) {
  if (!oldKey || !newKey || oldKey === newKey) return;
  let set = {};

  const users = usersSheet_();
  if (users && users.getLastRow() > 1) {
    const rows = users.getDataRange().getValues();
    let changed = false;
    for (let i = 1; i < rows.length; i++) {
      const raw = String(rows[i][7] || '');
      const toks = raw.split(/[|,،]/).map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
      const mapped = [];
      toks.forEach(function (k) { const v = (k === oldKey) ? newKey : k; if (mapped.indexOf(v) === -1) mapped.push(v); });
      if (mapped.join('|') !== toks.join('|')) { rows[i][7] = mapped.join('|'); changed = true; }
    }
    if (changed) users.getRange(2, 1, rows.length - 1, USER_HEADERS.length).setValues(rows.slice(1));
  }

  const paths = ensureSheet_(getConfig_().PATHS_SHEET, PATH_HEADERS);
  if (paths && paths.getLastRow() > 1) {
    const rows = paths.getDataRange().getValues();
    let changed = false;
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0] || '').trim().toLowerCase() === oldKey) { rows[i][0] = newKey; changed = true; }
    }
    if (changed) paths.getRange(2, 1, rows.length - 1, PATH_HEADERS.length).setValues(rows.slice(1));
  }

  const exams = ensureSheet_(getConfig_().GLOBAL_EXAMS_SHEET, GLOBAL_EXAM_HEADERS);
  if (exams && exams.getLastRow() > 1) {
    const rows = exams.getDataRange().getValues();
    let changed = false;
    for (let i = 1; i < rows.length; i++) {
      const raw = String(rows[i][6] || '');
      const toks = raw.split(/[|,،]/).map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
      if (toks.indexOf(oldKey) !== -1) {
        const mapped = toks.map(function (k) { return k === oldKey ? newKey : k; });
        rows[i][6] = mapped.join('|');
        changed = true;
      }
    }
    if (changed) exams.getRange(2, 1, rows.length - 1, GLOBAL_EXAM_HEADERS.length).setValues(rows.slice(1));
  }

  const reviews = ensureSheet_(getConfig_().TEAM_REVIEWS_SHEET, TEAM_REVIEW_HEADERS);
  if (reviews && reviews.getLastRow() > 1) {
    const rows = reviews.getDataRange().getValues();
    let changed = false;
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][1] || '').trim().toLowerCase() === oldKey) { rows[i][1] = newKey; changed = true; }
    }
    if (changed) reviews.getRange(2, 1, rows.length - 1, TEAM_REVIEW_HEADERS.length).setValues(rows.slice(1));
  }

  const gaps = ensureSheet_(getConfig_().LESSON_GAPS_SHEET, LESSON_GAPS_HEADERS);
  if (gaps && gaps.getLastRow() > 1) {
    const rows = gaps.getDataRange().getValues();
    let changed = false;
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][4] || '').trim().toLowerCase() === oldKey) { rows[i][4] = newKey; changed = true; }
    }
    if (changed) gaps.getRange(2, 1, rows.length - 1, LESSON_GAPS_HEADERS.length).setValues(rows.slice(1));
  }

  const history = ensureSheet_(getConfig_().EXAM_HISTORY_SHEET, EXAM_HISTORY_HEADERS);
  if (history && history.getLastRow() > 1) {
    const rows = history.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      const raw = String(rows[i][5] || '').trim();
      if (!raw) continue;
      const toks = raw.split(/[|,،]/).map(function (x) { return x.trim(); }).filter(Boolean);
      if (toks.indexOf(oldKey) !== -1) rows[i][5] = toks.map(function (k) { return k === oldKey ? newKey : k; }).join('|');
    }
    history.getRange(2, 1, rows.length - 1, EXAM_HISTORY_HEADERS.length).setValues(rows.slice(1));
  }
}

function saveTeam(token, payload) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  const p = payload || {};
  const originalKey = String(p.originalKey || '').trim().toLowerCase();
  const key = String(p.key || originalKey || '').trim().toLowerCase();
  const name = cleanText_(p.name, 80);
  if (!name) throw new Error('نام تیم را وارد کنید.');
  if (!TEAM_KEY_RE.test(key)) throw new Error('کلید تیم باید فقط حروف کوچک انگلیسی، عدد و خط تیره باشد (مثل life).');
  const color = cleanText_(p.color, 20) || 'blue';
  const icon = cleanText_(p.icon, 8) || '◈';
  const rawAliases = Array.isArray(p.aliases) ? p.aliases : String(p.aliases || '').split(/[|,،]/);
  const aliasesIn = rawAliases.map(function (x) { return cleanText_(x, 80); }).filter(Boolean);

  let result = null;
  withLock_(function () {
    const sheet = ensureSheet_(getConfig_().TEAMS_SHEET, TEAMS_HEADERS);
    const teams = loadTeams_();
    const existing = originalKey ? teams.filter(function (t) { return t.key === originalKey; })[0] : null;
    if (originalKey && !existing) throw new Error('تیم مورد نظر پیدا نشد.');
    const clash = teams.filter(function (t) { return t.key === key && t.key !== originalKey; })[0];
    if (clash) throw new Error('این کلید تیم قبلاً استفاده شده است.');

    const root = ensureRootFolder_();
    const now = new Date().toISOString();

    if (existing) {
      const rowIndex = existing.rowIndex;
      if (originalKey !== key) migrateTeamKeyReferences_(originalKey, key);
      const aliasSet = [];
      [existing.key, existing.name, key, name].concat(existing.aliases || [], aliasesIn).forEach(function (a) {
        const v = cleanText_(a, 80);
        if (v && aliasSet.indexOf(v) === -1) aliasSet.push(v);
      });
      let folderId = existing.folderId || '';
      if (!folderId) {
        const cands = teamFolderCandidates_({ key: key, name: name, aliases: aliasSet, folderId: '' });
        try {
          const it = root.getFolders();
          while (it.hasNext()) {
            const f = it.next();
            if (cands.indexOf(String(f.getName()).trim().toLowerCase()) !== -1) { folderId = f.getId(); break; }
          }
        } catch (e) { folderId = ''; }
      }
      if (!folderId) {
        try { folderId = root.createFolder(name).getId(); } catch (e) { folderId = ''; }
      }
      const updated = {
        key: key, name: name, aliases: aliasSet, color: color, icon: icon,
        folderId: folderId, order: existing.order, createdAt: existing.createdAt || now, updatedAt: now
      };
      sheet.getRange(rowIndex, 1, 1, TEAMS_HEADERS.length).setValues([teamObjToRow_(updated)]);
      result = updated;
    } else {
      const order = teams.reduce(function (m, t) { return Math.max(m, Number(t.order) || 0); }, 0) + 1;
      const aliasSet = [];
      [key, name].concat(aliasesIn).forEach(function (a) {
        const v = cleanText_(a, 80);
        if (v && aliasSet.indexOf(v) === -1) aliasSet.push(v);
      });
      let folderId = '';
      const cands = teamFolderCandidates_({ key: key, name: name, aliases: aliasSet, folderId: '' });
      try {
        const it = root.getFolders();
        while (it.hasNext()) {
          const f = it.next();
          if (cands.indexOf(String(f.getName()).trim().toLowerCase()) !== -1) { folderId = f.getId(); break; }
        }
      } catch (e) { folderId = ''; }
      if (!folderId) {
        try { folderId = root.createFolder(name).getId(); } catch (e) { folderId = ''; }
      }
      const created = {
        key: key, name: name, aliases: aliasSet, color: color, icon: icon,
        folderId: folderId, order: order, createdAt: now, updatedAt: now
      };
      sheet.appendRow(teamObjToRow_(created));
      result = created;
    }
  });

  invalidateTeamsCache_();
  invalidateUsersCache_();
  cacheRemove_(['ready_v1']);
  return { ok: true, team: publicTeam_(result), teams: loadTeams_().map(publicTeam_), sheetInfo: getSpreadsheetInfo_() };
}

function deleteTeam(token, key) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  const targetKey = String(key || '').trim().toLowerCase();
  const teams = loadTeams_();
  const existing = teams.filter(function (t) { return t.key === targetKey; })[0];
  if (!existing) throw new Error('تیم مورد نظر پیدا نشد.');
  if (teams.length <= 1) throw new Error('حداقل یک تیم باید باقی بماند.');

  withLock_(function () {
    const sheet = ensureSheet_(getConfig_().TEAMS_SHEET, TEAMS_HEADERS);
    const rows = sheet.getLastRow() > 1 ? sheet.getDataRange().getValues() : [];
    const kept = [];
    for (let i = 1; i < rows.length; i++) {
      if (String(rows[i][0] || '').trim().toLowerCase() === targetKey) continue;
      kept.push(rows[i].slice(0, TEAMS_HEADERS.length));
    }
    rewriteSheetRows_(sheet, TEAMS_HEADERS, kept);

    const users = usersSheet_();
    if (users && users.getLastRow() > 1) {
      const urows = users.getDataRange().getValues();
      let changed = false;
      for (let i = 1; i < urows.length; i++) {
        const raw = String(urows[i][7] || '');
        const toks = raw.split(/[|,،]/).map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
        if (toks.indexOf(targetKey) !== -1) {
          urows[i][7] = toks.filter(function (k) { return k !== targetKey; }).join('|');
          changed = true;
        }
      }
      if (changed) users.getRange(2, 1, urows.length - 1, USER_HEADERS.length).setValues(urows.slice(1));
    }

    const paths = ensureSheet_(getConfig_().PATHS_SHEET, PATH_HEADERS);
    if (paths && paths.getLastRow() > 1) {
      const prows = paths.getDataRange().getValues();
      const keptPaths = [];
      for (let i = 1; i < prows.length; i++) {
        if (String(prows[i][0] || '').trim().toLowerCase() === targetKey) continue;
        keptPaths.push(prows[i].slice(0, PATH_HEADERS.length));
      }
      rewriteSheetRows_(paths, PATH_HEADERS, keptPaths);
    }

    const exams = ensureSheet_(getConfig_().GLOBAL_EXAMS_SHEET, GLOBAL_EXAM_HEADERS);
    if (exams && exams.getLastRow() > 1) {
      const erows = exams.getDataRange().getValues();
      let changed = false;
      for (let i = 1; i < erows.length; i++) {
        const raw = String(erows[i][6] || '');
        const toks = raw.split(/[|,،]/).map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
        if (toks.indexOf(targetKey) !== -1) {
          erows[i][6] = toks.filter(function (k) { return k !== targetKey; }).join('|');
          changed = true;
        }
      }
      if (changed) exams.getRange(2, 1, erows.length - 1, GLOBAL_EXAM_HEADERS.length).setValues(erows.slice(1));
    }
  });

  invalidateTeamsCache_();
  invalidateUsersCache_();
  cacheRemove_(['ready_v1']);
  return { ok: true, deletedKey: targetKey, folderKept: true, teams: loadTeams_().map(publicTeam_), sheetInfo: getSpreadsheetInfo_() };
}

