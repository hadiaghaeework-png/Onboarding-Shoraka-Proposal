/*******************************************************
 * آکادمی یادگیری بیمه‌بازار | بخش‌های دیده‌نشده درس (LessonGaps)
 *
 * وقتی کارشناس در آزمون به سوالی پاسخ غلط می‌دهد، از روی «منبع» همان سوال
 * یک مورد در برگ LessonGaps ساخته می‌شود: بخشی از فایل درس که باید دیده شود.
 * تا وقتی این مورد «دیده شد» نشود، آزمون همان درس برای همان کارشناس بسته است.
 * بقیه آزمون‌ها آزاد هستند.
 *
 * خواندن LessonGaps همیشه با یک بار getDataRange انجام می‌شود و هیچ حلقه
 * سنگینی روی کاربران یا درایو در مسیر خانه/آزمون/گزارش نیست.
 *******************************************************/

const GAP_PENDING = 'pending';
const GAP_VIEWED = 'viewed';
const GAP_HEADERS = [
  'GapId', 'Email', 'UserId', 'FullName', 'TeamKey', 'ItemId', 'ItemName',
  'QuestionIndex', 'QuestionText', 'Source', 'Status', 'CreatedAt',
  'OpenedAt', 'ViewedAt', 'ResolvedBy', 'ResolvedByName', 'ResolvedAt'
];

function gapSheet_() {
  return ensureSheet_(getConfig_().LESSON_GAPS_SHEET, GAP_HEADERS);
}

function faDigitsToEn_(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(/[۰-۹]/g, function (d) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)); })
    .replace(/[٠-٩]/g, function (d) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)); });
}

function gapTimeLabel_(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return mm + ':' + ss;
}

/* منبع مثل «نام فایل — بخش ۲» یا «نام فایل — صفحه ۵» را جدا می‌کند. */
function parseGapSource_(source) {
  const raw = cleanText_(source, 300);
  const out = { raw: raw, fileLabel: raw, section: '', sectionNum: 0, pageNum: 0, hasSection: false };
  if (!raw) return out;
  let body = raw;
  const sep = raw.lastIndexOf(' — ');
  if (sep > 0) {
    out.fileLabel = raw.slice(0, sep).trim();
    body = raw.slice(sep + 3).trim();
  } else {
    // اگر جداساز نبود، نام فایل را از خود متن منبع حدس نمی‌زنیم؛ فقط بخش/صفحه را می‌خوانیم.
    out.fileLabel = '';
  }
  const normalized = faDigitsToEn_(body);
  const sec = /بخش\s*(\d+)/.exec(normalized);
  if (sec) {
    const n = Number(sec[1]);
    if (n > 0) { out.sectionNum = n; out.section = 'بخش ' + n; out.hasSection = true; }
  }
  const page = /صفحه\s*(\d+)/.exec(normalized);
  if (page) {
    const p = Number(page[1]);
    if (p > 0) { out.pageNum = p; out.section = 'صفحه ' + p; out.hasSection = true; }
  }
  if (!out.section) out.section = body || raw;
  return out;
}

function gapFileLink_(itemId, meta) {
  const m = meta || {};
  if (m.webViewLink) return String(m.webViewLink);
  return 'https://drive.google.com/file/d/' + encodeURIComponent(itemId) + '/view';
}

function gapKindFromMime_(mime, name) {
  const m = String(mime || '');
  const ext = lessonExt_(name);
  if (m === AI_GOOGLE_DOC_MIME) return 'doc';
  if (m === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (AI_TEXT_MIMES.indexOf(m) !== -1 || ['txt', 'md', 'vtt', 'srt'].indexOf(ext) !== -1) return 'text';
  if (m.indexOf('video/') === 0) return 'video';
  return 'other';
}

/* لینک پایه برای نمایش در فهرست‌ها؛ بدون خواندن محتوای فایل. */
function gapQuickLink_(itemId, source) {
  const src = parseGapSource_(source);
  try {
    const meta = driveGetMeta_(itemId) || {};
    const kind = gapKindFromMime_(meta.mimeType, meta.name || '');
    let link = gapFileLink_(itemId, meta);
    if (kind === 'pdf' && src.pageNum) link += '#page=' + src.pageNum;
    return { link: link, kind: kind, fileName: cleanText_(meta.name, 200) };
  } catch (e) {
    return { link: 'https://drive.google.com/file/d/' + encodeURIComponent(itemId) + '/view', kind: 'other', fileName: '' };
  }
}

/* ---------------- خواندن و نوشتن LessonGaps ---------------- */

function loadGapRows_() {
  const sheet = gapSheet_();
  const out = [];
  if (!sheet || sheet.getLastRow() < 2) return out;
  const rows = sheet.getDataRange().getValues();
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const gapId = String(r[0] || '').trim();
    if (!gapId) continue;
    out.push({
      rowIndex: i + 1,
      gapId: gapId,
      email: userKey_(r[1]),
      userId: String(r[2] || '').trim(),
      fullName: cleanText_(r[3], 120),
      teamKey: String(r[4] || '').trim(),
      itemId: String(r[5] || '').trim(),
      itemName: cleanText_(r[6], 200),
      questionIndex: Number(r[7]) || 0,
      questionText: cleanText_(r[8], 1000),
      source: cleanText_(r[9], 300),
      status: String(r[10] || '').trim() === GAP_VIEWED ? GAP_VIEWED : GAP_PENDING,
      createdAt: toIso_(r[11]),
      openedAt: toIso_(r[12]),
      viewedAt: toIso_(r[13]),
      resolvedBy: String(r[14] || '').trim(),
      resolvedByName: cleanText_(r[15], 120),
      resolvedAt: toIso_(r[16])
    });
  }
  return out;
}

/* خواندن فقط-خواندنی LessonGaps با کش نسخه‌دار؛ نوشتن‌ها همیشه مستقیم از شیت می‌خوانند. */
function loadGapRowsCached_() {
  const key = 'gaps_all_v' + progressVersion_();
  const cached = cacheGetBig_(key);
  if (cached) return cached;
  const rows = loadGapRows_();
  cachePutBig_(key, rows, CONFIG.CACHE_SECONDS);
  return rows;
}

function pubGap_(g, extra) {
  const src = parseGapSource_(g.source);
  const out = {
    gapId: g.gapId,
    email: g.email,
    fullName: g.fullName,
    teamKey: g.teamKey,
    teamName: gapTeamName_(g.teamKey),
    itemId: g.itemId,
    itemName: g.itemName || 'درس',
    questionIndex: g.questionIndex,
    questionText: g.questionText,
    source: g.source,
    hasSource: !!g.source,
    section: src.section,
    sectionNum: src.sectionNum,
    pageNum: src.pageNum,
    status: g.status,
    createdAt: g.createdAt,
    openedAt: g.openedAt,
    viewedAt: g.viewedAt,
    resolvedBy: g.resolvedBy,
    resolvedByName: g.resolvedByName,
    resolvedAt: g.resolvedAt
  };
  Object.keys(extra || {}).forEach(function (k) { out[k] = extra[k]; });
  return out;
}

function gapTeamName_(key) {
  const t = TEAM_CONFIG.find(function (x) { return x.key === key; });
  return t ? t.name : (key || '');
}

function gapFindById_(gapId) {
  const id = String(gapId || '').trim();
  if (!/^[A-Za-z0-9_-]{5,80}$/.test(id)) throw new Error('شناسه مورد دیده‌نشده معتبر نیست.');
  const rows = loadGapRows_();
  for (let i = 0; i < rows.length; i++) if (rows[i].gapId === id) return rows[i];
  return null;
}

/* نوشتن یک ردیف کامل با یک setValues (به جای چند setValue جدا). */
function gapUpdateRow_(g, patch) {
  const map = {
    Status: 'status', OpenedAt: 'openedAt', ViewedAt: 'viewedAt',
    ResolvedBy: 'resolvedBy', ResolvedByName: 'resolvedByName', ResolvedAt: 'resolvedAt'
  };
  Object.keys(patch || {}).forEach(function (name) {
    if (map[name]) g[map[name]] = patch[name];
  });
  const row = [g.gapId, g.email, g.userId, g.fullName, g.teamKey, g.itemId, g.itemName,
    g.questionIndex, g.questionText, g.source, g.status, g.createdAt, g.openedAt || '', g.viewedAt || '',
    g.resolvedBy || '', g.resolvedByName || '', g.resolvedAt || ''];
  gapSheet_().getRange(g.rowIndex, 1, 1, GAP_HEADERS.length).setValues([row]);
}

function gapSetViewed_(g, actorUsername, actorName, atIso) {
  const now = atIso || new Date().toISOString();
  gapUpdateRow_(g, {
    Status: GAP_VIEWED,
    ViewedAt: now,
    ResolvedBy: actorUsername || '',
    ResolvedByName: actorName || '',
    ResolvedAt: now
  });
}

/* ---------------- ساخت مورد برای پاسخ غلط ---------------- */

function gapKeyOf_(email, itemId, questionIndex) {
  return userKey_(email) + '|' + String(itemId || '') + '|' + String(Number(questionIndex) || 0);
}

/*
 * از سوال‌های غلط یک آزمون، موردهای LessonGaps را می‌سازد (بدون تکرار مورد در انتظار).
 * همه ردیف‌های موجود در یک بار خوانده می‌شوند و ردیف‌های جدید با یک setValues نوشته می‌شوند.
 */
function createGapsForWrongAnswers_(user, teamKey, quiz, cleanAnswers) {
  const wrong = [];
  quiz.questions.forEach(function (q, i) {
    if (cleanAnswers[i] === Number(q.answer)) return;
    wrong.push({ index: i, q: q });
  });
  if (!wrong.length) return [];

  const existing = loadGapRows_();
  const pendingKeys = {};
  const ownPending = [];
  existing.forEach(function (g) {
    if (g.email !== userKey_(user.email)) return;
    if (g.status !== GAP_PENDING) return;
    pendingKeys[gapKeyOf_(g.email, g.itemId, g.questionIndex)] = g;
    ownPending.push(g);
  });

  const now = new Date().toISOString();
  const created = [];
  const newRows = [];
  wrong.forEach(function (w) {
    const key = gapKeyOf_(user.email, quiz.itemId, w.index);
    if (pendingKeys[key]) { created.push(pendingKeys[key]); return; }
    const gapId = 'gap_' + Utilities.getUuid().replace(/-/g, '');
    const g = {
      gapId: gapId, email: userKey_(user.email), userId: user.userId || '', fullName: user.fullName || user.name || '',
      teamKey: teamKey || '', itemId: quiz.itemId, itemName: quiz.itemName || '',
      questionIndex: w.index, questionText: w.q.q, source: w.q.source || '',
      status: GAP_PENDING, createdAt: now, openedAt: '', viewedAt: '',
      resolvedBy: '', resolvedByName: '', resolvedAt: ''
    };
    newRows.push([g.gapId, g.email, g.userId, g.fullName, g.teamKey, g.itemId, g.itemName,
      g.questionIndex, g.questionText, g.source, g.status, g.createdAt, '', '', '', '', '']);
    created.push(g);
  });

  if (newRows.length) {
    withLock_(function () {
      const sheet = gapSheet_();
      const start = sheet.getLastRow() + 1;
      sheet.getRange(start, 1, newRows.length, GAP_HEADERS.length).setValues(newRows);
    });
  }
  return created;
}

/* ---------------- قفل آزمون ---------------- */

function gapPendingForItem_(email, itemId) {
  const rows = loadGapRowsCached_();
  const e = userKey_(email);
  for (let i = 0; i < rows.length; i++) {
    const g = rows[i];
    if (g.email === e && g.itemId === itemId && g.status === GAP_PENDING) return g;
  }
  return null;
}

function gapLockMessage_(g) {
  const lesson = g.itemName || 'این درس';
  const src = parseGapSource_(g.source);
  if (g.source) {
    const part = src.hasSection ? src.section : '';
    const file = src.fileLabel || lesson;
    return 'برای شرکت در آزمون «' + lesson + '» ابتدا ' + (part ? ('«' + part + '» از ') : 'بخش مربوط به پاسخ غلط را از ') +
      'فایل «' + file + '» ببینید. در صفحه خانه یا پیشرفت من روی «رفتن به بخش» بزنید.';
  }
  return 'برای شرکت در آزمون «' + lesson + '» ابتدا فایل درس را باز کنید و مورد دیده‌نشده را «دیده‌شده» علامت بزنید. در صفحه خانه یا پیشرفت من روی «رفتن به بخش» بزنید.';
}

/* اگر برای این درس موردی در انتظار دیدن باشد، آزمون را با پیام روشن می‌بندد. */
function assertNoPendingGap_(user, itemId) {
  const g = gapPendingForItem_(user.email, itemId);
  if (g) throw new Error(gapLockMessage_(g));
}

/* ---------------- راهنمای بخش درس ---------------- */

function subtitleCues_(raw) {
  const lines = String(raw === null || raw === undefined ? '' : raw).replace(/^\uFEFF/, '').split(/\r?\n/);
  const cues = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    const m = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[.,]\d{1,3}\s+-->\s+/.exec(line);
    if (!m) { i++; continue; }
    const start = (Number(m[1]) || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
    i++;
    const parts = [];
    while (i < lines.length) {
      const t = lines[i].trim();
      if (!t) { i++; break; }
      if (/^-->\s|\d{1,2}:\d{2}[.,]\d{1,3}\s+-->/.test(t)) break;
      parts.push(t.replace(/<[^>]+>/g, '').replace(/\{\\[^}]+\}/g, '').replace(/\s+/g, ' ').trim());
      i++;
    }
    const text = parts.filter(Boolean).join(' ');
    if (text) cues.push({ start: start, text: text });
  }
  return cues;
}

/*
 * اطلاعات لازم برای نمایش بخش یک درس را یک بار آماده می‌کند:
 * متن/سند: بخش‌های متنی؛ ویدیو: زمان شروع هر بخش از روی زیرنویس؛ PDF: فقط لینک/صفحه.
 */
function buildLessonGuideContext_(itemId, itemName) {
  const key = 'guidectx_v1_' + itemId;
  const cached = cacheGetBig_(key);
  if (cached) return cached;
  const out = computeLessonGuideContext_(itemId, itemName);
  cachePutBig_(key, out, 900);
  return out;
}

function computeLessonGuideContext_(itemId, itemName) {
  const ctx = {
    itemId: itemId, itemName: cleanText_(itemName, 200), kind: 'other', sourceKind: '',
    link: 'https://drive.google.com/file/d/' + encodeURIComponent(itemId) + '/view',
    chunks: [], seconds: [], extractError: ''
  };
  let meta = null;
  try { meta = driveGetMeta_(itemId) || null; } catch (e) { meta = null; }
  if (meta) {
    ctx.itemName = cleanText_(meta.name, 200) || ctx.itemName || 'فایل درس';
    ctx.kind = gapKindFromMime_(meta.mimeType, meta.name || '');
    ctx.link = gapFileLink_(itemId, meta);
  }
  if (ctx.kind !== 'doc' && ctx.kind !== 'text' && ctx.kind !== 'video') return ctx;

  try {
    if (ctx.kind === 'video') {
      const file = DriveApp.getFileById(itemId);
      const name = String(file.getName() || ctx.itemName);
      const sub = findVideoSubtitle_(file, name);
      if (!sub) return ctx;
      const raw = readLessonBlobText_(sub.file, sub.name);
      const fullText = cleanLessonText_(stripSubtitleText_(raw));
      ctx.chunks = lessonSectionChunks_(fullText);
      const cues = subtitleCues_(raw);
      // نگاشت مرکز هر بخش به زمان شروع همان بخش در زیرنویس
      let cursor = 0;
      let cueIdx = 0;
      let cueEnd = cues.length ? cues[0].text.length : 0;
      ctx.chunks.forEach(function (chunk) {
        let pos = fullText.indexOf(chunk, cursor);
        if (pos === -1) pos = cursor;
        cursor = pos + chunk.length;
        const mid = pos + Math.floor(chunk.length / 2);
        while (cueIdx < cues.length - 1 && mid > cueEnd) {
          cueIdx++;
          cueEnd += 1 + cues[cueIdx].text.length;
        }
        ctx.seconds.push(cues.length ? cues[Math.min(cueIdx, cues.length - 1)].start : 0);
      });
      ctx.sourceKind = 'subtitle';
    } else {
      const ex = extractLessonContent_(itemId);
      ctx.chunks = lessonSectionChunks_(ex.text);
      ctx.sourceKind = ex.kind;
    }
  } catch (e) {
    ctx.extractError = (e && e.message) || 'محتوای درس خوانده نشد.';
  }
  return ctx;
}

function guideFromContext_(ctx, source) {
  const src = parseGapSource_(source);
  const hasSource = !!src.raw;
  const guide = {
    hasSource: hasSource,
    kind: ctx.kind,
    itemId: ctx.itemId,
    fileName: ctx.itemName || 'فایل درس',
    section: hasSource ? src.section : '',
    sectionText: '',
    link: ctx.link,
    seconds: 0,
    timeLabel: '',
    note: ''
  };
  if (!hasSource) {
    guide.note = 'برای این سوال راهنمای بخش موجود نیست. فایل درس را باز کنید و بعد آن را «دیده‌شده» علامت بزنید.';
    return guide;
  }
  if (ctx.kind === 'pdf') {
    if (src.pageNum) guide.link = ctx.link + '#page=' + src.pageNum;
    return guide;
  }
  if (ctx.kind === 'video') {
    const seconds = (src.sectionNum && ctx.seconds[src.sectionNum - 1]) || 0;
    if (seconds > 0) {
      guide.seconds = seconds;
      guide.link = ctx.link + '#t=' + seconds;
      guide.timeLabel = gapTimeLabel_(seconds);
    }
    if (src.sectionNum && ctx.chunks[src.sectionNum - 1]) guide.sectionText = ctx.chunks[src.sectionNum - 1];
  } else if (ctx.kind === 'doc' || ctx.kind === 'text') {
    if (src.sectionNum && ctx.chunks[src.sectionNum - 1]) guide.sectionText = ctx.chunks[src.sectionNum - 1];
  }
  if (!guide.sectionText && ctx.extractError) guide.note = 'متن این بخش خوانده نشد؛ فایل درس را مستقیم باز کنید.';
  return guide;
}

/* ---------------- توابع عمومی کارشناس ---------------- */

function pubGapWithQuickLink_(g) {
  const q = gapQuickLink_(g.itemId, g.source);
  return pubGap_(g, { link: q.link, kind: q.kind, fileName: q.fileName || g.itemName, guideLink: q.link, fullGuide: false });
}

/*
 * باز کردن بخش: راهنمای بخش را برمی‌گرداند.
 * - اگر سوال منبع داشته باشد، همین باز کردن یعنی «دیده شد» و قفل آزمون باز می‌شود.
 * - اگر سوال منبع نداشته باشد، فقط زمان باز کردن فایل ثبت می‌شود و کارشناس باید
 *   دکمه «دیده‌شده» را بزند (markLessonGapViewed).
 */
function openLessonGap(token, gapId) {
  const user = getUserContext_(token);
  const g = gapFindById_(gapId);
  if (!g) throw new Error('مورد دیده‌نشده پیدا نشد.');
  if (g.email !== userKey_(user.email)) throw new Error('این مورد برای شما ثبت نشده است.');
  const ctx = buildLessonGuideContext_(g.itemId, g.itemName);
  const guide = guideFromContext_(ctx, g.source);
  if (g.status === GAP_PENDING) {
    const now = new Date().toISOString();
    withLock_(function () {
      if (g.source) {
        gapSetViewed_(g, user.username, user.fullName || user.name || user.username, now);
      } else if (!g.openedAt) {
        gapUpdateRow_(g, { OpenedAt: now });
        g.openedAt = now;
      }
    });
    bumpAttemptVersion_();
  }
  return {
    ok: true,
    gap: pubGap_(g),
    guide: guide,
    needsConfirm: !g.source && g.status === GAP_PENDING,
    unlocked: g.status === GAP_VIEWED
  };
}

/* علامت زدن به عنوان دیده‌شده (برای سوال بدون منبع، بعد از باز کردن فایل درس). */
function markLessonGapViewed(token, gapId) {
  const user = getUserContext_(token);
  const g = gapFindById_(gapId);
  if (!g) throw new Error('مورد دیده‌نشده پیدا نشد.');
  if (g.email !== userKey_(user.email)) throw new Error('این مورد برای شما ثبت نشده است.');
  if (g.status === GAP_VIEWED) return { ok: true, gap: pubGap_(g), alreadyViewed: true };
  if (!g.source && !g.openedAt) throw new Error('ابتدا فایل درس را باز کنید، بعد آن را «دیده‌شده» علامت بزنید.');
  withLock_(function () {
    gapSetViewed_(g, user.username, user.fullName || user.name || user.username, new Date().toISOString());
  });
  bumpAttemptVersion_();
  return { ok: true, gap: pubGap_(g), alreadyViewed: false };
}

/* ---------------- نمای مدیر و مدیر تیم ---------------- */

function getLessonGapsAdmin(token, options) {
  const user = getUserContext_(token);
  return buildLessonGapsAdmin_(user, options);
}

function buildLessonGapsAdmin_(user, options) {
  requireRole_(user, ['admin', 'team_manager']);
  const opts = options && typeof options === 'object' ? options : {};
  const allowedKeys = user.role === 'admin' ? TEAM_KEYS.slice() : (user.teams || []).slice();
  const wantedTeamCache = String(opts.teamKey || '').trim();
  const wantedStatusCache = String(opts.status || '').trim();
  const cacheKey = 'gapsadmin_v' + progressVersion_() + '_' + allowedKeys.slice().sort().join('_') + '_' + wantedTeamCache + '_' + wantedStatusCache;
  const cachedAdmin = cacheGetBig_(cacheKey);
  if (cachedAdmin) return cachedAdmin;
  if (!allowedKeys.length) throw new Error('به هیچ تیمی دسترسی ندارید.');
  const wantedTeam = String(opts.teamKey || '').trim();
  if (wantedTeam && wantedTeam !== 'all' && allowedKeys.indexOf(wantedTeam) === -1) throw new Error('به این تیم دسترسی ندارید.');
  const wantedStatus = String(opts.status || '').trim();
  const filterStatus = wantedStatus === GAP_PENDING || wantedStatus === GAP_VIEWED ? wantedStatus : '';

  const rows = loadGapRowsCached_();
  const scopeTeam = wantedTeam && wantedTeam !== 'all' ? wantedTeam : '';
  const items = [];
  const byTeamMap = {};
  const byUserMap = {};
  allowedKeys.forEach(function (k) {
    byTeamMap[k] = { key: k, name: gapTeamName_(k), pending: 0, viewed: 0, total: 0 };
  });
  const totals = { pending: 0, viewed: 0, total: 0 };

  rows.forEach(function (g) {
    if (allowedKeys.indexOf(g.teamKey) === -1) return;
    if (scopeTeam && g.teamKey !== scopeTeam) return;
    const b = byTeamMap[g.teamKey];
    if (b) { b.total++; if (g.status === GAP_VIEWED) b.viewed++; else b.pending++; }
    totals.total++;
    if (g.status === GAP_VIEWED) totals.viewed++; else totals.pending++;
    if (filterStatus && g.status !== filterStatus) return;
    const pub = pubGap_(g);
    items.push(pub);
    const uk = g.email + '|' + g.teamKey;
    let u = byUserMap[uk];
    if (!u) {
      u = byUserMap[uk] = {
        email: g.email, fullName: g.fullName || g.email, teamKey: g.teamKey, teamName: gapTeamName_(g.teamKey),
        pending: 0, viewed: 0, total: 0
      };
    }
    u.total++;
    if (g.status === GAP_VIEWED) u.viewed++; else u.pending++;
  });

  items.sort(function (a, b) {
    if (a.status !== b.status) return a.status === GAP_PENDING ? -1 : 1;
    return String(b.createdAt).localeCompare(String(a.createdAt));
  });
  const byUser = Object.keys(byUserMap).map(function (k) { return byUserMap[k]; })
    .sort(function (a, b) { return (b.pending - a.pending) || (b.total - a.total) || String(a.fullName).localeCompare(String(b.fullName)); });
  const byTeam = allowedKeys.map(function (k) { return byTeamMap[k]; })
    .filter(function (t) { return !scopeTeam || t.key === scopeTeam; });
  const capped = items.slice(0, 500);
  const out = {
    items: capped,
    totalItems: items.length,
    truncated: items.length > capped.length,
    totals: totals,
    byTeam: byTeam,
    byUser: byUser,
    teamOptions: allowedKeys.map(function (k) { return { key: k, name: gapTeamName_(k) }; }),
    selectedTeam: scopeTeam || 'all',
    status: filterStatus || 'all',
    canResolve: user.role === 'admin',
    generatedAt: new Date().toISOString()
  };
  cachePutBig_(cacheKey, out, CONFIG.CACHE_SECONDS);
  return out;
}

/* مدیر موردی را دستی «دیده‌شده» می‌کند و نام خودش ثبت می‌شود. */
function resolveLessonGap(token, gapId) {
  const user = getUserContext_(token);
  requireAdmin_(user);
  const g = gapFindById_(gapId);
  if (!g) throw new Error('مورد دیده‌نشده پیدا نشد.');
  if (g.status === GAP_VIEWED) return { ok: true, gap: pubGap_(g), alreadyViewed: true };
  const actorName = user.fullName || user.name || user.username;
  withLock_(function () {
    gapSetViewed_(g, user.username, actorName, new Date().toISOString());
  });
  bumpAttemptVersion_();
  return { ok: true, gap: pubGap_(g), alreadyViewed: false };
}

/* ---------------- خلاصه برای خانه و پیشرفت کارشناس ---------------- */

function gapSummaryForUser_(user) {
  const email = userKey_(user.email);
  const cacheKey = 'gapsum_v' + progressVersion_() + '_' + email;
  const cachedSummary = cacheGetBig_(cacheKey);
  if (cachedSummary) return cachedSummary;
  const rows = loadGapRowsCached_();
  const pending = [];
  const viewed = [];
  rows.forEach(function (g) {
    if (g.email !== email) return;
    if (g.status === GAP_PENDING) pending.push(g);
    else viewed.push(g);
  });
  pending.sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); });
  viewed.sort(function (a, b) { return String(b.viewedAt || b.createdAt).localeCompare(String(a.viewedAt || a.createdAt)); });
  const out = {
    pending: pending.map(pubGapWithQuickLink_),
    viewed: viewed.slice(0, 5).map(pubGapWithQuickLink_),
    pendingCount: pending.length,
    viewedCount: viewed.length
  };
  cachePutBig_(cacheKey, out, CONFIG.CACHE_SECONDS);
  return out;
}
