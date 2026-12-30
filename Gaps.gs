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
  const t = findTeamByKey_(key);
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
  const allowedKeys = user.role === 'admin' ? teamKeys_() : (user.teams || []).slice();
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

/* ---------------- عکس وضعیت یادگیری کارشناسان (مشترک رتبه‌بندی، ضعف‌ها و یادآوری) ---------------- */

function leaderScore_(progress, avgScore, attempts) {
  const p = Math.max(0, Math.min(100, Number(progress) || 0));
  const a = Math.max(0, Math.min(100, Number(avgScore) || 0));
  const t = Math.min(100, Math.max(0, Number(attempts) || 0) * 10);
  return Math.round(p * 0.45 + a * 0.45 + t * 0.10);
}

function snapLessonState_(lesson, attempt, viewedAt) {
  const attemptsCount = attempt ? attempt.attempts : 0;
  const passed = !!(attempt && attempt.passed);
  const viewed = !!viewedAt;
  const hasQuiz = !!lesson.hasQuiz;
  let done = false;
  let status = 'todo';
  if (hasQuiz) {
    done = passed;
    if (passed) status = 'done';
    else if (attemptsCount > 0) status = 'failed';
    else if (viewed) status = 'in_progress';
  } else {
    done = viewed;
    status = viewed ? 'done' : 'todo';
  }
  const bestScore = attempt ? Number(attempt.best) || 0 : 0;
  const lastScore = attempt ? Number(attempt.last) || 0 : 0;
  return {
    itemId: lesson.itemId,
    title: lesson.title,
    teamKey: lesson.teamKey,
    teamName: lesson.teamName,
    hasQuiz: hasQuiz,
    passScore: Number(lesson.passScore) || 0,
    viewed: viewed,
    lastViewedAt: viewedAt || '',
    attemptsCount: attemptsCount,
    passed: passed,
    bestScore: bestScore,
    lastScore: lastScore,
    lastPassed: !!(attempt && attempt.lastPassed),
    lastAt: attempt ? (attempt.lastAt || '') : '',
    failedAttempts: attempt ? (attempt.failed || 0) : 0,
    lowScore: hasQuiz && attemptsCount > 0 && !passed && bestScore < (Number(lesson.passScore) || 0),
    status: status,
    done: done
  };
}

function statusReasonLabel_(status, hasQuiz) {
  if (status === 'todo') return 'شروع‌نشده';
  if (status === 'in_progress') return 'نصفه (بدون آزمون)';
  if (status === 'failed') return 'قبول‌نشده / نمره پایین';
  if (status === 'done') return hasQuiz ? 'قبول‌شده' : 'دیده‌شده';
  return status;
}

/*
 * همه کارشناسان فعال تیم‌های scopeKeys را با درس‌ها، تلاش‌ها و وضعیت هر درس برمی‌گرداند.
 * منبع داده: Users، Attempts، Views، QuizMeta، Paths — بدون داده ساختگی.
 */
function buildTeamLearningSnapshot_(scopeKeys) {
  const allTeams = allTeamFolders_();
  const teamByKey = {};
  allTeams.forEach(function (t) { teamByKey[t.key] = t; });
  const users = loadUsers_();
  const meta = loadQuizMeta_();
  const paths = loadPathRows_();
  const built = lessonsForTeams_(scopeKeys, allTeams, meta, paths);
  const cfg = getConfig_();

  const attemptsByUser = {};
  const attemptRows = readSheetRows_(cfg.ATTEMPTS_SHEET);
  for (let i = 1; i < attemptRows.length; i++) {
    const uk = userKey_(attemptRows[i][1]);
    const itemId = String(attemptRows[i][2] || '').trim();
    if (!uk || !itemId) continue;
    if (!attemptsByUser[uk]) attemptsByUser[uk] = {};
    const at = toIso_(attemptRows[i][0]);
    const score = Math.max(0, Math.min(100, Number(attemptRows[i][4]) || 0));
    const passed = toBoolCell_(attemptRows[i][5], false);
    const prev = attemptsByUser[uk][itemId] || { attempts: 0, passed: false, best: 0, last: 0, lastAt: '', lastPassed: false, failed: 0 };
    prev.attempts++;
    if (score > prev.best) prev.best = score;
    if (!prev.lastAt || at > prev.lastAt) { prev.lastAt = at; prev.last = score; prev.lastPassed = passed; }
    if (passed) prev.passed = true; else prev.failed++;
    attemptsByUser[uk][itemId] = prev;
  }

  const viewsByUser = {};
  const viewRows = readSheetRows_(cfg.VIEWS_SHEET);
  for (let i = 1; i < viewRows.length; i++) {
    const uk = userKey_(viewRows[i][0]);
    const itemId = String(viewRows[i][1] || '').trim();
    if (!uk || !itemId) continue;
    const at = toIso_(viewRows[i][2]);
    if (!viewsByUser[uk]) viewsByUser[uk] = {};
    if (!viewsByUser[uk][itemId] || at > viewsByUser[uk][itemId]) viewsByUser[uk][itemId] = at;
  }

  const scopeSet = {};
  scopeKeys.forEach(function (k) { scopeSet[k] = true; });
  const learners = [];
  Object.keys(users).forEach(function (k) {
    const u = users[k];
    if (!u || u.role !== 'learner' || !u.active) return;
    const mine = (u.teams || []).filter(function (tk) { return scopeSet[tk]; });
    if (!mine.length) return;
    const uk = userKey_(u.username || u.email);
    const userAttempts = attemptsByUser[uk] || {};
    const userViews = viewsByUser[uk] || {};
    const lessons = [];
    const byTeam = {};
    mine.forEach(function (tk) {
      const bt = byTeam[tk] || { teamKey: tk, teamName: (teamByKey[tk] && teamByKey[tk].name) || tk, lessons: [], total: 0, done: 0, attempts: 0, passedLessons: 0, attempted: 0, sumBest: 0, failedAttempts: 0, lowScoreCount: 0, undoneCount: 0 };
      (built.byTeam[tk] || []).forEach(function (l) {
        const st = snapLessonState_(l, userAttempts[l.itemId], userViews[l.itemId]);
        lessons.push(st);
        bt.lessons.push(st);
        bt.total++;
        if (st.done) bt.done++; else bt.undoneCount++;
        if (st.passed) bt.passedLessons++;
        bt.attempts += st.attemptsCount;
        if (st.attemptsCount > 0) { bt.attempted++; bt.sumBest += st.bestScore; }
        bt.failedAttempts += st.failedAttempts;
        if (st.lowScore) bt.lowScoreCount++;
      });
      byTeam[tk] = bt;
    });
    const total = lessons.length;
    const done = lessons.filter(function (l) { return l.done; }).length;
    const attempted = lessons.filter(function (l) { return l.attemptsCount > 0; });
    const sumBest = attempted.reduce(function (s, l) { return s + l.bestScore; }, 0);
    const avgScore = attempted.length ? Math.round(sumBest / attempted.length) : 0;
    const progress = total ? Math.round((done / total) * 100) : 0;
    const attemptsTotal = lessons.reduce(function (s, l) { return s + l.attemptsCount; }, 0);
    const failedAttempts = lessons.reduce(function (s, l) { return s + l.failedAttempts; }, 0);
    const lowScoreCount = lessons.filter(function (l) { return l.lowScore; }).length;
    let lastActivity = '';
    lessons.forEach(function (l) {
      if (l.lastViewedAt > lastActivity) lastActivity = l.lastViewedAt;
      if (l.lastAt > lastActivity) lastActivity = l.lastAt;
    });
    learners.push({
      userId: u.userId,
      username: u.username,
      email: u.email || u.username,
      fullName: u.fullName || u.name || DELETED_USER_NAME,
      active: !!u.active,
      teamKeys: mine,
      teamNames: mine.map(function (tk) { return (teamByKey[tk] && teamByKey[tk].name) || tk; }),
      lessons: lessons,
      byTeam: byTeam,
      total: total,
      doneCount: done,
      undoneCount: total - done,
      progress: progress,
      avgScore: avgScore,
      attempts: attemptsTotal,
      passedLessons: lessons.filter(function (l) { return l.passed; }).length,
      failedAttempts: failedAttempts,
      lowScoreCount: lowScoreCount,
      weakCount: lessons.filter(function (l) { return !l.done; }).length,
      lastActivity: lastActivity
    });
  });
  return { learners: learners, allTeams: allTeams, teamByKey: teamByKey };
}

function nameCompare_(a, b) {
  return String(a.fullName || '').localeCompare(String(b.fullName || ''), 'fa');
}

/* ---------------- رتبه‌بندی ---------------- */

function getLeaderboard(token, options) {
  const user = getUserContext_(token);
  const opts = options || {};
  const allTeams = allTeamFolders_();
  const allowedKeys = user.role === 'admin'
    ? allTeams.map(function (t) { return t.key; })
    : (user.teams || []).filter(function (k) { return allTeams.some(function (t) { return t.key === k; }); });
  if (!allowedKeys.length) throw new Error('به هیچ تیمی دسترسی ندارید.');
  const rawKey = String(opts.teamKey || 'all').trim() || 'all';
  let selected = 'all';
  if (rawKey !== 'all') {
    if (allowedKeys.indexOf(rawKey) === -1) throw new Error('به این تیم دسترسی ندارید.');
    selected = rawKey;
  }
  if (user.role === 'learner' && selected !== 'all') throw new Error('کارشناس فقط رتبه خود و هم‌تیمی‌هایش را می‌بیند.');

  const teamOptions = allowedKeys.map(function (k) { return { key: k, name: gapTeamName_(k) }; });
  const cacheKey = 'leader_v' + progressVersion_() + '_' + user.role + '_' + userKey_(user.email) + '_' + selected + '_' + allowedKeys.join(',');
  const cachedBoard = cacheGetBig_(cacheKey);
  if (cachedBoard) return cachedBoard;

  const snap = buildTeamLearningSnapshot_(allowedKeys);
  const everyone = snap.learners.map(function (l) {
    return {
      userId: l.userId, username: l.username, fullName: l.fullName,
      teamKeys: l.teamKeys.slice(), teamNames: l.teamNames.slice(),
      progress: l.progress, avgScore: l.avgScore, attempts: l.attempts,
      doneCount: l.doneCount, total: l.total, passedLessons: l.passedLessons,
      score: leaderScore_(l.progress, l.avgScore, l.attempts),
      lastActivity: l.lastActivity
    };
  });
  everyone.sort(function (a, b) {
    return (b.score - a.score) || (b.avgScore - a.avgScore) || (b.attempts - a.attempts) || (b.progress - a.progress) || nameCompare_(a, b);
  });
  everyone.forEach(function (r, i) { r.rank = i + 1; });

  const scoreNote = 'امتیاز = ۴۵٪ درصد پیشرفت + ۴۵٪ میانگین بهترین نمره آزمون‌ها + ۱۰٪ تلاش (تا ۱۰ آزمون).';
  const generatedAt = new Date().toISOString();

  if (user.role === 'learner') {
    const meKey = userKey_(user.email);
    const idx = everyone.findIndex(function (r) { return userKey_(r.username) === meKey; });
    let me = null;
    let rows = [];
    if (idx >= 0) {
      me = everyone[idx];
      const total = everyone.length;
      const windowSize = Math.min(5, total);
      let start = Math.max(0, idx - 2);
      if (start + windowSize > total) start = Math.max(0, total - windowSize);
      rows = everyone.slice(start, start + windowSize).map(function (r) {
        const copy = JSON.parse(JSON.stringify(r));
        copy.isMe = r.userId === me.userId;
        return copy;
      });
    }
    const out = {
      mode: 'window', me: me, rows: rows, total: everyone.length,
      teamOptions: teamOptions, selectedTeam: 'all', scoreNote: scoreNote,
      formula: { progressWeight: 45, scoreWeight: 45, attemptWeight: 10, attemptCap: 10 },
      generatedAt: generatedAt
    };
    cachePutBig_(cacheKey, out, CONFIG.CACHE_SECONDS);
    return out;
  }

  const filtered = selected === 'all' ? everyone.slice() : everyone.filter(function (r) { return r.teamKeys.indexOf(selected) !== -1; });
  filtered.forEach(function (r, i) { r.rank = i + 1; });

  const teamList = selected === 'all' ? allowedKeys : [selected];
  const teamRows = teamList.map(function (tk) {
    const members = snap.learners.filter(function (l) { return l.teamKeys.indexOf(tk) !== -1; });
    let sumProgress = 0;
    let sumAvg = 0;
    let attempts = 0;
    members.forEach(function (l) {
      const bt = l.byTeam[tk] || { total: 0, done: 0, attempted: 0, sumBest: 0, attempts: 0 };
      const p = bt.total ? Math.round((bt.done / bt.total) * 100) : 0;
      const a = bt.attempted ? Math.round(bt.sumBest / bt.attempted) : 0;
      sumProgress += p;
      sumAvg += a;
      attempts += bt.attempts;
    });
    const n = members.length;
    const progress = n ? Math.round(sumProgress / n) : 0;
    const avgScore = n ? Math.round(sumAvg / n) : 0;
    const attemptScore = n ? Math.min(100, Math.round((attempts / n) * 10)) : 0;
    return {
      key: tk,
      name: (snap.teamByKey[tk] && snap.teamByKey[tk].name) || gapTeamName_(tk),
      members: n,
      progress: progress,
      avgScore: avgScore,
      attempts: attempts,
      score: Math.round(progress * 0.45 + avgScore * 0.45 + attemptScore * 0.10)
    };
  });
  teamRows.sort(function (a, b) {
    return (b.score - a.score) || (b.avgScore - a.avgScore) || (b.progress - a.progress) || String(a.name).localeCompare(String(b.name), 'fa');
  });
  teamRows.forEach(function (t, i) { t.rank = i + 1; });

  const summary = {
    experts: filtered.length,
    teams: teamRows.length,
    avgProgress: filtered.length ? Math.round(filtered.reduce(function (s, r) { return s + r.progress; }, 0) / filtered.length) : 0,
    avgScore: filtered.length ? Math.round(filtered.reduce(function (s, r) { return s + r.avgScore; }, 0) / filtered.length) : 0,
    topExpert: filtered[0] ? filtered[0].fullName : '',
    topTeam: teamRows[0] ? teamRows[0].name : ''
  };
  const out = {
    mode: 'table', rows: filtered, teams: teamRows, summary: summary,
    total: everyone.length, teamOptions: teamOptions, selectedTeam: selected,
    scoreNote: scoreNote, formula: { progressWeight: 45, scoreWeight: 45, attemptWeight: 10, attemptCap: 10 },
    generatedAt: generatedAt
  };
  cachePutBig_(cacheKey, out, CONFIG.CACHE_SECONDS);
  return out;
}

/* ---------------- صفحه ضعف‌های تیمی (Gaps) — نسخه کامل ---------------- */

function getTeamGaps(token, options) {
  const user = getUserContext_(token);
  requireRole_(user, ['admin', 'team_manager']);
  const opts = options || {};
  const allTeams = allTeamFolders_();
  const allowedKeys = user.role === 'admin'
    ? allTeams.map(function (t) { return t.key; })
    : (user.teams || []).filter(function (k) { return allTeams.some(function (t) { return t.key === k; }); });
  if (!allowedKeys.length) throw new Error('به هیچ تیمی دسترسی ندارید.');
  const rawKey = String(opts.teamKey || 'all').trim() || 'all';
  let selected = 'all';
  if (rawKey !== 'all') {
    if (allowedKeys.indexOf(rawKey) === -1) throw new Error('به این تیم دسترسی ندارید.');
    selected = rawKey;
  }

  const cacheKey = 'teamgaps_v' + progressVersion_() + '_' + user.role + '_' + userKey_(user.email) + '_' + selected + '_' + allowedKeys.join(',');
  const cachedGaps = cacheGetBig_(cacheKey);
  if (cachedGaps) return cachedGaps;

  const scopeTeams = selected === 'all' ? allowedKeys : [selected];
  const snap = buildTeamLearningSnapshot_(scopeTeams);
  const teamName = function (tk) { return (snap.teamByKey[tk] && snap.teamByKey[tk].name) || gapTeamName_(tk); };

  const lessonMap = {};
  const expertRows = [];
  snap.learners.forEach(function (l) {
    const myLessons = [];
    l.lessons.forEach(function (st) {
      if (scopeTeams.indexOf(st.teamKey) === -1) return;
      const key = st.teamKey + '|' + st.itemId;
      let agg = lessonMap[key];
      if (!agg) {
        agg = lessonMap[key] = {
          key: key, itemId: st.itemId, title: st.title,
          teamKey: st.teamKey, teamName: st.teamName || teamName(st.teamKey),
          hasQuiz: st.hasQuiz, passScore: st.passScore,
          assignedCount: 0, doneCount: 0, undoneCount: 0,
          failedAttempts: 0, lowScoreCount: 0, attemptedCount: 0, sumBest: 0,
          weakExperts: []
        };
      }
      agg.assignedCount++;
      if (st.done) agg.doneCount++; else agg.undoneCount++;
      agg.failedAttempts += st.failedAttempts;
      if (st.lowScore) agg.lowScoreCount++;
      if (st.attemptsCount > 0) { agg.attemptedCount++; agg.sumBest += st.bestScore; }
      if (st.status !== 'done') {
        agg.weakExperts.push({
          userId: l.userId, fullName: l.fullName, username: l.username,
          status: st.status, reason: statusReasonLabel_(st.status, st.hasQuiz),
          attemptsCount: st.attemptsCount, bestScore: st.bestScore, passScore: st.passScore,
          lastAt: st.lastAt || st.lastViewedAt || ''
        });
      }
      myLessons.push({
        itemId: st.itemId, title: st.title, teamKey: st.teamKey, teamName: st.teamName || teamName(st.teamKey),
        hasQuiz: st.hasQuiz, passScore: st.passScore, viewed: st.viewed, status: st.status,
        reason: statusReasonLabel_(st.status, st.hasQuiz),
        done: st.done, attemptsCount: st.attemptsCount, passed: st.passed, bestScore: st.bestScore,
        lastScore: st.lastScore, failedAttempts: st.failedAttempts, lowScore: st.lowScore,
        lastAt: st.lastAt || st.lastViewedAt || ''
      });
    });
    myLessons.sort(function (a, b) {
      const order = { todo: 0, in_progress: 1, failed: 2, done: 3 };
      return ((order[a.status] === undefined ? 9 : order[a.status]) - (order[b.status] === undefined ? 9 : order[b.status])) ||
        (b.failedAttempts - a.failedAttempts) || (a.bestScore - b.bestScore) || String(a.title).localeCompare(String(b.title), 'fa');
    });
    const weakLessons = myLessons.filter(function (x) { return x.status !== 'done'; });
    const undoneCount = weakLessons.filter(function (x) { return x.status === 'todo' || x.status === 'in_progress'; }).length;
    const issueScore = undoneCount * 3 + l.failedAttempts + l.lowScoreCount * 2;
    expertRows.push({
      userId: l.userId, username: l.username, fullName: l.fullName,
      teamKeys: l.teamKeys.slice(), teamNames: l.teamNames.slice(),
      progress: l.progress, avgScore: l.avgScore, attempts: l.attempts,
      doneCount: l.doneCount, total: l.total,
      undoneCount: undoneCount, lowScoreCount: l.lowScoreCount, failedAttempts: l.failedAttempts,
      weakCount: weakLessons.length, issueScore: issueScore,
      lastActivity: l.lastActivity,
      lessons: myLessons.slice(0, 100)
    });
  });
  expertRows.sort(function (a, b) {
    return (b.issueScore - a.issueScore) || (a.progress - b.progress) || (a.avgScore - b.avgScore) || nameCompare_(a, b);
  });

  const weakLessonList = Object.keys(lessonMap).map(function (k) {
    const agg = lessonMap[k];
    agg.avgScore = agg.attemptedCount ? Math.round(agg.sumBest / agg.attemptedCount) : 0;
    agg.weakCount = agg.weakExperts.length;
    agg.issueScore = agg.undoneCount * 3 + agg.failedAttempts + agg.lowScoreCount * 2;
    agg.weakExperts.sort(function (a, b) {
      const order = { todo: 0, in_progress: 1, failed: 2, done: 3 };
      return ((order[a.status] === undefined ? 9 : order[a.status]) - (order[b.status] === undefined ? 9 : order[b.status])) || (a.bestScore - b.bestScore) || String(a.fullName).localeCompare(String(b.fullName), 'fa');
    });
    agg.weakExperts = agg.weakExperts.slice(0, 30);
    delete agg.sumBest;
    delete agg.attemptedCount;
    return agg;
  }).filter(function (l) { return l.issueScore > 0; }).sort(function (a, b) {
    return (b.issueScore - a.issueScore) || (a.avgScore - b.avgScore) || (b.undoneCount - a.undoneCount) || String(a.title).localeCompare(String(b.title), 'fa');
  });

  const teamRows = scopeTeams.map(function (tk) {
    const members = snap.learners.filter(function (l) { return l.teamKeys.indexOf(tk) !== -1; });
    let sumProgress = 0;
    let sumAvg = 0;
    let attempts = 0;
    let undone = 0;
    let failed = 0;
    let low = 0;
    let lessonsCount = 0;
    members.forEach(function (l) {
      const bt = l.byTeam[tk] || { total: 0, done: 0, attempted: 0, sumBest: 0, attempts: 0, failedAttempts: 0, lowScoreCount: 0, undoneCount: 0 };
      sumProgress += bt.total ? Math.round((bt.done / bt.total) * 100) : 0;
      sumAvg += bt.attempted ? Math.round(bt.sumBest / bt.attempted) : 0;
      attempts += bt.attempts;
      undone += bt.undoneCount;
      failed += bt.failedAttempts;
      low += bt.lowScoreCount;
      if (bt.total > lessonsCount) lessonsCount = bt.total;
    });
    const n = members.length;
    let teamWeak = 0;
    weakLessonList.forEach(function (l) { if (l.teamKey === tk) teamWeak++; });
    return {
      key: tk, name: teamName(tk), members: n, lessonsCount: lessonsCount,
      progress: n ? Math.round(sumProgress / n) : 0,
      avgScore: n ? Math.round(sumAvg / n) : 0,
      attempts: attempts, undoneCount: undone, failedAttempts: failed, lowScoreCount: low,
      weakLessonsCount: teamWeak,
      issueScore: undone * 3 + failed + low * 2
    };
  });
  teamRows.sort(function (a, b) {
    return (b.issueScore - a.issueScore) || (a.progress - b.progress) || String(a.name).localeCompare(String(b.name), 'fa');
  });

  const totalUndone = expertRows.reduce(function (s, e) { return s + e.undoneCount; }, 0);
  const totalFailed = expertRows.reduce(function (s, e) { return s + e.failedAttempts; }, 0);
  const totalLow = expertRows.reduce(function (s, e) { return s + e.lowScoreCount; }, 0);
  const cappedExperts = expertRows.slice(0, 400);
  const out = {
    selectedTeam: selected,
    teamOptions: allowedKeys.map(function (k) { return { key: k, name: teamName(k) }; }),
    summary: {
      teams: teamRows.length,
      experts: expertRows.length,
      weakLessons: weakLessonList.length,
      undoneLessons: totalUndone,
      lowScores: totalLow,
      failedAttempts: totalFailed,
      needsAttention: expertRows.filter(function (e) { return e.issueScore > 0; }).length
    },
    teams: teamRows,
    lessons: weakLessonList.slice(0, 150),
    totalWeakLessons: weakLessonList.length,
    experts: cappedExperts,
    totalExperts: expertRows.length,
    truncatedExperts: expertRows.length > cappedExperts.length,
    generatedAt: new Date().toISOString()
  };
  cachePutBig_(cacheKey, out, CONFIG.CACHE_SECONDS);
  return out;
}
