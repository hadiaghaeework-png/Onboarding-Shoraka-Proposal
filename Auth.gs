/*******************************************************
 * آکادمی یادگیری بیمه‌بازار | احراز هویت با یوزر و پسورد
 * شیت Users، هش نمکی، رمزگذاری AES پسورد، نشست توکنی در CacheService
 *******************************************************/

const AUTH = {
  SESSION_PREFIX: 'sess_v2_',
  LOGIN_FAIL_PREFIX: 'loginfail_v2_',
  USERS_CACHE_PREFIX: 'users_v2',
  SESSION_TTL_SECONDS: 8 * 3600,
  CACHE_MAX_SECONDS: 21600, // سقف CacheService در Apps Script
  LOCK_MINUTES: 15,
  MAX_FAILED_ATTEMPTS: 5,
  FAIL_WINDOW_SECONDS: 15 * 60,
  HASH_ITERATIONS: 200,
  SEEN_TOUCH_MS: 2 * 60 * 1000,
  PRESENCE_PREFIX: 'presence_v1_',
  PRESENCE_ONLINE_MS: 90 * 1000,
  PRESENCE_PERSIST_MS: 2 * 60 * 1000,
  USERNAME_RE: /^[a-z0-9.]{3,50}$/,
  PASSWORD_MIN: 8,
  PASSWORD_MAX: 100
};

/* ---------------- خطاها ---------------- */

function authExpired_() {
  return new Error('AUTH_EXPIRED: نشست شما معتبر نیست یا منقضی شده است. دوباره وارد شوید.');
}

function isAuthError_(msg) {
  return String(msg || '').indexOf('AUTH_EXPIRED:') === 0;
}

/* ---------------- اعتبارسنجی ---------------- */

function normalizeUsername_(value) {
  return String(value === null || value === undefined ? '' : value).trim().toLowerCase();
}

function isValidUsername_(value) {
  return AUTH.USERNAME_RE.test(normalizeUsername_(value));
}

function validateUsername_(value) {
  const username = normalizeUsername_(value);
  if (!isValidUsername_(username)) {
    throw new Error('یوزرنیم باید ۳ تا ۵۰ کاراکتر و فقط شامل حروف کوچک انگلیسی، عدد و نقطه باشد.');
  }
  return username;
}

function validatePassword_(password) {
  const p = String(password === null || password === undefined ? '' : password);
  if (p.length < AUTH.PASSWORD_MIN || p.length > AUTH.PASSWORD_MAX) {
    throw new Error('پسورد باید بین ۸ تا ۱۰۰ کاراکتر باشد.');
  }
  if (!/[A-Za-z]/.test(p) || !/[0-9]/.test(p)) {
    throw new Error('پسورد باید حداقل یک حرف و یک عدد داشته باشد.');
  }
  return p;
}

function validateUserId_(value) {
  const id = String(value || '').trim();
  if (!/^[A-Za-z0-9_-]{3,80}$/.test(id)) throw new Error('شناسه کاربر معتبر نیست.');
  return id;
}

/* ---------------- ابزار بایت و هش ---------------- */

function randomBytes_(count) {
  const out = [];
  while (out.length < count) {
    const hex = String(Utilities.getUuid()).replace(/-/g, '');
    for (let i = 0; i < hex.length && out.length < count; i += 2) {
      out.push(parseInt(hex.slice(i, i + 2), 16) & 0xff);
    }
  }
  return out;
}

function bytesToHex_(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = Number(bytes[i]) & 0xff;
    s += (b < 16 ? '0' : '') + b.toString(16);
  }
  return s;
}

function toSignedBytes_(bytes) {
  return bytes.map(function (b) { return (Number(b) & 0xff) > 127 ? (Number(b) & 0xff) - 256 : (Number(b) & 0xff); });
}

function base64FromBytes_(bytes) {
  return Utilities.base64Encode(toSignedBytes_(bytes));
}

function bytesFromBase64_(b64) {
  const raw = Utilities.base64Decode(String(b64 || ''));
  const out = [];
  for (let i = 0; i < raw.length; i++) out.push(Number(raw[i]) & 0xff);
  return out;
}

function sha256Hex_(text) {
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text));
  return bytesToHex_(digest);
}

function generateSalt_() {
  return bytesToHex_(randomBytes_(16));
}

function hashPassword_(password, salt, iterations) {
  const rounds = iterations || AUTH.HASH_ITERATIONS;
  let h = sha256Hex_(salt + ':' + String(password));
  for (let i = 1; i < rounds; i++) h = sha256Hex_(h + ':' + salt);
  return h;
}

function verifyPassword_(password, salt, expectedHash) {
  const actual = hashPassword_(password, salt);
  const a = String(actual);
  const b = String(expectedHash || '');
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/* ---------------- AES-256-CBC (پیاده‌سازی جاوااسکریپتی برای Apps Script) ---------------- */

let _aesTables = null;

function gfMul_(a, b) {
  let p = 0;
  for (let i = 0; i < 8; i++) {
    if (b & 1) p ^= a;
    const hi = a & 0x80;
    a = (a << 1) & 0xff;
    if (hi) a ^= 0x1b;
    b >>= 1;
  }
  return p & 0xff;
}

function gfPow_(a, n) {
  let r = 1;
  let base = a & 0xff;
  let e = n;
  while (e > 0) {
    if (e & 1) r = gfMul_(r, base);
    base = gfMul_(base, base);
    e >>= 1;
  }
  return r;
}

function rotl8_(x, n) {
  return ((x << n) | (x >> (8 - n))) & 0xff;
}

function aesTables_() {
  if (_aesTables) return _aesTables;
  const sbox = new Array(256);
  const inv = new Array(256);
  for (let x = 0; x < 256; x++) {
    const invx = x === 0 ? 0 : gfPow_(x, 254);
    const s = (invx ^ rotl8_(invx, 1) ^ rotl8_(invx, 2) ^ rotl8_(invx, 3) ^ rotl8_(invx, 4) ^ 0x63) & 0xff;
    sbox[x] = s;
    inv[s] = x;
  }
  _aesTables = { sbox: sbox, inv: inv };
  return _aesTables;
}

function aesExpandKey256_(keyBytes) {
  const t = aesTables_();
  const sbox = t.sbox;
  const w = [];
  for (let i = 0; i < 8; i++) {
    w.push([keyBytes[4 * i], keyBytes[4 * i + 1], keyBytes[4 * i + 2], keyBytes[4 * i + 3]]);
  }
  let rcon = 1;
  for (let i = 8; i < 60; i++) {
    let tmp = w[i - 1].slice();
    if (i % 8 === 0) {
      tmp = [sbox[tmp[1]] ^ rcon, sbox[tmp[2]], sbox[tmp[3]], sbox[tmp[0]]];
      rcon = gfMul_(rcon, 2);
    } else if (i % 8 === 4) {
      tmp = [sbox[tmp[0]], sbox[tmp[1]], sbox[tmp[2]], sbox[tmp[3]]];
    }
    w.push([
      w[i - 8][0] ^ tmp[0], w[i - 8][1] ^ tmp[1],
      w[i - 8][2] ^ tmp[2], w[i - 8][3] ^ tmp[3]
    ]);
  }
  return w;
}

function aesAddRoundKey_(state, w, round) {
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) state[4 * c + r] ^= w[4 * round + c][r];
  }
}

function aesSubBytes_(state, table) {
  for (let i = 0; i < 16; i++) state[i] = table[state[i]];
}

function aesShiftRows_(state, inverse) {
  const copy = state.slice();
  for (let r = 1; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const from = inverse ? (c - r + 4) % 4 : (c + r) % 4;
      state[4 * c + r] = copy[4 * from + r];
    }
  }
}

function aesMixColumns_(state) {
  for (let c = 0; c < 4; c++) {
    const i = 4 * c;
    const a0 = state[i], a1 = state[i + 1], a2 = state[i + 2], a3 = state[i + 3];
    state[i] = gfMul_(a0, 2) ^ gfMul_(a1, 3) ^ a2 ^ a3;
    state[i + 1] = a0 ^ gfMul_(a1, 2) ^ gfMul_(a2, 3) ^ a3;
    state[i + 2] = a0 ^ a1 ^ gfMul_(a2, 2) ^ gfMul_(a3, 3);
    state[i + 3] = gfMul_(a0, 3) ^ a1 ^ a2 ^ gfMul_(a3, 2);
  }
}

function aesInvMixColumns_(state) {
  for (let c = 0; c < 4; c++) {
    const i = 4 * c;
    const a0 = state[i], a1 = state[i + 1], a2 = state[i + 2], a3 = state[i + 3];
    state[i] = gfMul_(a0, 14) ^ gfMul_(a1, 11) ^ gfMul_(a2, 13) ^ gfMul_(a3, 9);
    state[i + 1] = gfMul_(a0, 9) ^ gfMul_(a1, 14) ^ gfMul_(a2, 11) ^ gfMul_(a3, 13);
    state[i + 2] = gfMul_(a0, 13) ^ gfMul_(a1, 9) ^ gfMul_(a2, 14) ^ gfMul_(a3, 11);
    state[i + 3] = gfMul_(a0, 11) ^ gfMul_(a1, 13) ^ gfMul_(a2, 9) ^ gfMul_(a3, 14);
  }
}

function aesEncryptBlock_(block, w) {
  const t = aesTables_();
  const s = block.slice();
  aesAddRoundKey_(s, w, 0);
  for (let round = 1; round <= 14; round++) {
    aesSubBytes_(s, t.sbox);
    aesShiftRows_(s, false);
    if (round !== 14) aesMixColumns_(s);
    aesAddRoundKey_(s, w, round);
  }
  return s;
}

function aesDecryptBlock_(block, w) {
  const t = aesTables_();
  const s = block.slice();
  aesAddRoundKey_(s, w, 14);
  for (let round = 13; round >= 1; round--) {
    aesShiftRows_(s, true);
    aesSubBytes_(s, t.inv);
    aesAddRoundKey_(s, w, round);
    aesInvMixColumns_(s);
  }
  aesShiftRows_(s, true);
  aesSubBytes_(s, t.inv);
  aesAddRoundKey_(s, w, 0);
  return s;
}

function ensurePasswordKey_() {
  const props = PropertiesService.getScriptProperties();
  let b64 = props.getProperty('PASSWORD_ENC_KEY');
  if (!b64) {
    b64 = base64FromBytes_(randomBytes_(32));
    props.setProperty('PASSWORD_ENC_KEY', b64);
  }
  const key = bytesFromBase64_(b64);
  if (key.length !== 32) throw new Error('کلید رمزگذاری پسورد در Script Properties معتبر نیست.');
  return key;
}

function encryptPassword_(plain) {
  const key = ensurePasswordKey_();
  const w = aesExpandKey256_(key);
  const iv = randomBytes_(16);
  const text = String(plain === null || plain === undefined ? '' : plain);
  const bytes = [];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code > 127) throw new Error('رمزگذاری پسورد فقط برای کاراکترهای انگلیسی و عدد پشتیبانی می‌شود.');
    bytes.push(code);
  }
  const pad = 16 - (bytes.length % 16);
  for (let i = 0; i < pad; i++) bytes.push(pad);
  let prev = iv.slice();
  const out = [];
  for (let i = 0; i < bytes.length; i += 16) {
    const block = [];
    for (let j = 0; j < 16; j++) block.push(bytes[i + j] ^ prev[j]);
    const enc = aesEncryptBlock_(block, w);
    for (let j = 0; j < 16; j++) out.push(enc[j]);
    prev = enc;
  }
  return 'v1:' + base64FromBytes_(iv.concat(out));
}

function decryptPassword_(enc) {
  const raw = String(enc || '');
  if (raw.indexOf('v1:') !== 0) throw new Error('نسخه رمزگذاری پسورد پشتیبانی نمی‌شود.');
  const bytes = bytesFromBase64_(raw.slice(3));
  if (bytes.length < 32 || (bytes.length - 16) % 16 !== 0) throw new Error('داده رمزگذاری پسورد معتبر نیست.');
  const key = ensurePasswordKey_();
  const w = aesExpandKey256_(key);
  const iv = bytes.slice(0, 16);
  let prev = iv.slice();
  const out = [];
  for (let i = 16; i < bytes.length; i += 16) {
    const block = bytes.slice(i, i + 16);
    const dec = aesDecryptBlock_(block, w);
    for (let j = 0; j < 16; j++) out.push(dec[j] ^ prev[j]);
    prev = block;
  }
  if (!out.length) throw new Error('داده رمزگذاری پسورد خالی است.');
  const pad = out[out.length - 1];
  if (pad < 1 || pad > 16) throw new Error('رمزگشایی پسورد ناموفق بود.');
  for (let i = out.length - pad; i < out.length; i++) {
    if (out[i] !== pad) throw new Error('رمزگشایی پسورد ناموفق بود.');
  }
  let text = '';
  for (let i = 0; i < out.length - pad; i++) text += String.fromCharCode(out[i]);
  return text;
}

/* ---------------- شیت Users و کش ---------------- */

function usersSheet_() {
  return ensureSheet_(getConfig_().USERS_SHEET, USER_HEADERS);
}

function userRecordFromRow_(row, rowIndex) {
  return {
    userId: String(row[0] || '').trim(),
    fullName: cleanText_(row[1], 120),
    username: normalizeUsername_(row[2]),
    passwordHash: String(row[3] || ''),
    passwordSalt: String(row[4] || ''),
    passwordEnc: String(row[5] || ''),
    role: String(row[6] || 'learner').trim(),
    teams: parseTeams_(row[7]),
    status: String(row[8] || 'active').trim().toLowerCase() === 'disabled' ? 'disabled' : 'active',
    mustChangePassword: toBoolCell_(row[9], false),
    createdAt: toIso_(row[10]),
    lastLoginAt: toIso_(row[11]),
    lastSeenAt: toIso_(row[12]),
    rowIndex: rowIndex
  };
}

function userRowFromRecord_(rec) {
  return [
    rec.userId, rec.fullName, rec.username, rec.passwordHash, rec.passwordSalt,
    rec.passwordEnc, rec.role, (rec.teams || []).join(','), rec.status,
    !!rec.mustChangePassword, rec.createdAt || '', rec.lastLoginAt || '', rec.lastSeenAt || ''
  ];
}

function cacheChunkKeys_(prefix) {
  const meta = cacheGet_(prefix + '__meta');
  const out = [];
  if (meta && meta.chunks) {
    for (let i = 0; i < meta.chunks; i++) out.push(prefix + '_' + i);
  }
  return out;
}

function invalidateUsersCache_() {
  const keys = cacheChunkKeys_(AUTH.USERS_CACHE_PREFIX).concat([AUTH.USERS_CACHE_PREFIX + '__meta', 'users_v1']);
  cacheRemove_(keys);
  bumpUsersVersion_();
  bumpDataVersion_();
}

function loadUsersIndex_() {
  const cfg = getConfig_();
  const cached = cacheGet_(AUTH.USERS_CACHE_PREFIX + '__meta');
  if (cached && cached.chunks) {
    const all = [];
    for (let i = 0; i < cached.chunks; i++) {
      const part = cacheGet_(AUTH.USERS_CACHE_PREFIX + '_' + i);
      if (!part) { all.length = 0; break; }
      for (let j = 0; j < part.length; j++) all.push(part[j]);
    }
    if (all.length === cached.count) return buildUsersIndex_(all);
  }

  const sheet = usersSheet_();
  const records = [];
  if (sheet && sheet.getLastRow() > 1) {
    const rows = sheet.getDataRange().getValues();
    const header = rows[0].map(function (h) { return String(h || '').trim(); });
    if (header[2] !== 'username') throw setupNeeded_('برگ Users با نسخه جدید هم‌خوان نیست. اگر داده مهمی ندارد، این برگ را پاک کنید و setupAcademy را دوباره اجرا کنید.');
    for (let i = 1; i < rows.length; i++) {
      const rec = userRecordFromRow_(rows[i], i + 1);
      if (rec.userId && rec.username) records.push(rec);
    }
  }
  const index = buildUsersIndex_(records);
  // ذخیره تکه‌تکه تا سقف حجم هر کلید CacheService (حدود ۱۰۰ کیلوبایت) رعایت شود.
  const chunkSize = 40;
  const chunks = [];
  for (let i = 0; i < records.length; i += chunkSize) chunks.push(records.slice(i, i + chunkSize));
  if (!chunks.length) chunks.push([]);
  const oldKeys = cacheChunkKeys_(AUTH.USERS_CACHE_PREFIX);
  if (oldKeys.length) cacheRemove_(oldKeys);
  chunks.forEach(function (chunk, i) {
    cachePut_(AUTH.USERS_CACHE_PREFIX + '_' + i, chunk, cfg.USERS_CACHE_SECONDS);
  });
  cachePut_(AUTH.USERS_CACHE_PREFIX + '__meta', { chunks: chunks.length, count: records.length }, cfg.USERS_CACHE_SECONDS);
  return index;
}

function buildUsersIndex_(records) {
  const byId = {};
  const byUsername = {};
  records.forEach(function (rec) { byId[rec.userId] = rec; byUsername[rec.username] = rec.userId; });
  return { records: records, byId: byId, byUsername: byUsername };
}

function getUserById_(userId) {
  const rec = loadUsersIndex_().byId[userId];
  return rec || null;
}

function getUserByUsername_(username) {
  const index = loadUsersIndex_();
  const id = index.byUsername[normalizeUsername_(username)];
  return id ? index.byId[id] : null;
}

function saveUserRecord_(rec) {
  const sheet = usersSheet_();
  const values = userRowFromRecord_(rec);
  if (rec.rowIndex && rec.rowIndex > 1) {
    sheet.getRange(rec.rowIndex, 1, 1, USER_HEADERS.length).setValues([values]);
  } else {
    sheet.appendRow(values);
    rec.rowIndex = sheet.getLastRow();
  }
  invalidateUsersCache_();
  return rec;
}

function newUserRecord_(data) {
  const now = new Date().toISOString();
  const password = validatePassword_(data.password);
  const salt = generateSalt_();
  return {
    userId: data.userId || ('u-' + bytesToHex_(randomBytes_(8))),
    fullName: cleanText_(data.fullName, 120),
    username: validateUsername_(data.username),
    passwordHash: hashPassword_(password, salt),
    passwordSalt: salt,
    passwordEnc: encryptPassword_(password),
    role: ALLOWED_ROLES.indexOf(data.role) !== -1 ? data.role : 'learner',
    teams: parseTeams_(data.teams),
    status: data.status === 'disabled' ? 'disabled' : 'active',
    mustChangePassword: data.mustChangePassword !== false,
    createdAt: now,
    lastLoginAt: '',
    lastSeenAt: ''
  };
}

/* ---------------- نشست‌ها ---------------- */

function cacheSessionPut_(token, session) {
  const remaining = Math.max(60, Math.ceil((session.expiresAt - Date.now()) / 1000));
  cachePut_(AUTH.SESSION_PREFIX + token, session, Math.min(AUTH.CACHE_MAX_SECONDS, remaining));
}

function sessionSnapshot_(rec) {
  return {
    userId: rec.userId, username: rec.username, fullName: rec.fullName || '', role: rec.role,
    teams: (rec.teams || []).slice(), status: rec.status || 'active',
    mustChangePassword: !!rec.mustChangePassword, lastSeenAt: rec.lastSeenAt || '',
    ver: usersVersion_()
  };
}

function issueSession_(rec) {
  const token = bytesToHex_(randomBytes_(32));
  const now = Date.now();
  const session = sessionSnapshot_(rec);
  session.createdAt = now;
  session.expiresAt = now + AUTH.SESSION_TTL_SECONDS * 1000;
  cacheSessionPut_(token, session);
  return token;
}

function touchUserSeen_(rec) {
  const now = Date.now();
  const last = rec.lastSeenAt ? Date.parse(rec.lastSeenAt) : 0;
  if (last && now - last < AUTH.PRESENCE_PERSIST_MS) return;
  rec.lastSeenAt = new Date(now).toISOString();
  try {
    const col = USER_HEADERS.indexOf('lastSeenAt') + 1;
    if (rec.rowIndex > 1) usersSheet_().getRange(rec.rowIndex, col).setValue(rec.lastSeenAt);
  } catch (e) { /* ثبت آخرین بازدید نباید ورود را خراب کند */ }
}

function presenceForUser_(userId, lastSeenAt) {
  const now = Date.now();
  const sheetTs = lastSeenAt ? Date.parse(lastSeenAt) : 0;
  const base = isFinite(sheetTs) ? sheetTs : 0;
  let cacheTs = 0;
  // فقط وقتی آخرین ثبت در شیت تازه است، کش حضور را می‌خوانیم تا برای ۵۰۰ کاربر هزینه نشود.
  if (!base || now - base <= AUTH.PRESENCE_PERSIST_MS + 45000) {
    const cached = cacheGet_(AUTH.PRESENCE_PREFIX + userId);
    if (cached && cached.at) cacheTs = Number(cached.at) || 0;
  }
  const latest = Math.max(base, cacheTs);
  return {
    online: !!latest && (now - latest) <= AUTH.PRESENCE_ONLINE_MS,
    lastSeenAt: latest ? new Date(latest).toISOString() : ''
  };
}

/* ضربان حضور: هر ۶۰ ثانیه از تب فعال؛ نگه‌داری در کش و ذخیره دوره‌ای در شیت */
function heartbeat(token) {
  const user = getUserContext_(token);
  const now = Date.now();
  cachePut_(AUTH.PRESENCE_PREFIX + user.userId, { at: now }, 180);
  bumpPresenceVersion_();
  // ثبت دوره‌ای آخرین بازدید در شیت فقط وقتی از کش قدیمی‌تر از ۲ دقیقه باشد (نه در هر تماس).
  const last = user.lastSeenAt ? Date.parse(user.lastSeenAt) : 0;
  if (!last || now - last >= AUTH.PRESENCE_PERSIST_MS) {
    try {
      const rec = getUserById_(user.userId);
      if (rec) {
        touchUserSeen_(rec);
        const t = String(token || '').trim();
        const sess = cacheGet_(AUTH.SESSION_PREFIX + t);
        if (sess) { sess.lastSeenAt = rec.lastSeenAt; cacheSessionPut_(t, sess); }
      }
    } catch (e) { /* بی‌اثر */ }
  }
  return { ok: true, at: new Date(now).toISOString(), serverTime: now };
}

/* خواندن سریع نشست: snapshot کاربر در خود نشست کش شده و فقط با عوض شدن نسخه کاربران تازه می‌شود. */
function requireAuthRecord_(token) {
  const t = String(token || '').trim();
  if (!t || t.length > 200) throw authExpired_();
  const key = AUTH.SESSION_PREFIX + t;
  const session = cacheGet_(key);
  if (!session || !session.userId) throw authExpired_();
  if (!session.expiresAt || Date.now() > session.expiresAt) {
    cacheRemove_([key]);
    throw authExpired_();
  }
  if (session.ver === usersVersion_() && session.role) {
    if (session.status !== 'active') {
      cacheRemove_([key]);
      throw new Error('AUTH_EXPIRED: حساب شما غیرفعال شده است. با مدیر سامانه تماس بگیرید.');
    }
    // تمدید عمر کلید کش تا سقف مجاز پلتفرم؛ انقضای مطلق همان ۸ ساعت است.
    cacheSessionPut_(t, session);
    return session;
  }
  const rec = getUserById_(session.userId);
  if (!rec || rec.username !== session.username) {
    cacheRemove_([key]);
    throw authExpired_();
  }
  if (rec.status !== 'active') {
    cacheRemove_([key]);
    throw new Error('AUTH_EXPIRED: حساب شما غیرفعال شده است. با مدیر سامانه تماس بگیرید.');
  }
  const snap = sessionSnapshot_(rec);
  snap.createdAt = session.createdAt;
  snap.expiresAt = session.expiresAt;
  cacheSessionPut_(t, snap);
  return snap;
}

function getAuthContext_(token) {
  const rec = requireAuthRecord_(token);
  if (ALLOWED_ROLES.indexOf(rec.role) === -1) throw new Error('نقش کاربر در شیت Users معتبر نیست.');
  return {
    token: String(token || '').trim(),
    userId: rec.userId,
    username: rec.username,
    email: rec.username, // سازگاری داخلی با ستون Email در شیت‌های تلاش و بازدید
    name: rec.fullName,
    fullName: rec.fullName,
    role: rec.role,
    teams: rec.role === 'admin' ? TEAM_KEYS.slice() : (rec.teams || []).filter(function (k) { return TEAM_KEYS.indexOf(k) !== -1; }),
    status: rec.status,
    mustChangePassword: !!rec.mustChangePassword,
    lastSeenAt: rec.lastSeenAt || ''
  };
}

function getUserContext_(token) {
  return getAuthContext_(token);
}

function menusForRole_(role) {
  const menus = ['home', 'library', 'progress'];
  if (role === 'admin' || role === 'team_manager') menus.push('reports');
  if (role === 'admin') menus.push('admin');
  return menus;
}

function sessionInfo_(rec) {
  return {
    userId: rec.userId,
    username: rec.username,
    fullName: rec.fullName,
    name: rec.fullName,
    role: rec.role,
    teams: rec.role === 'admin' ? TEAM_KEYS.slice() : rec.teams,
    status: rec.status,
    menus: menusForRole_(rec.role),
    mustChangePassword: !!rec.mustChangePassword
  };
}

/* ---------------- API احراز هویت ---------------- */

function doLogin(username, password) {
  assertAcademyReady_();
  const cfg = getConfig_();
  const uname = normalizeUsername_(username);
  if (!uname || !password) throw new Error('یوزر یا پسورد اشتباه است.');

  const failKey = AUTH.LOGIN_FAIL_PREFIX + uname;
  const now = Date.now();
  const fail = cacheGet_(failKey);
  if (fail && fail.lockedUntil && fail.lockedUntil > now) {
    const mins = Math.max(1, Math.ceil((fail.lockedUntil - now) / 60000));
    throw new Error('حساب شما به دلیل ۵ تلاش ناموفق موقتاً قفل شده است. ' + mins + ' دقیقه دیگر دوباره تلاش کنید.');
  }

  const rec = getUserByUsername_(uname);
  const ok = rec && rec.status !== undefined && verifyPassword_(String(password), rec.passwordSalt, rec.passwordHash);
  if (!ok) {
    let count = (fail && fail.firstAt && now - fail.firstAt < AUTH.FAIL_WINDOW_SECONDS * 1000) ? (fail.count || 0) : 0;
    count++;
    const next = { count: count, firstAt: (fail && fail.firstAt && now - fail.firstAt < AUTH.FAIL_WINDOW_SECONDS * 1000) ? fail.firstAt : now, lockedUntil: 0 };
    if (count >= AUTH.MAX_FAILED_ATTEMPTS) {
      next.lockedUntil = now + AUTH.LOCK_MINUTES * 60000;
      next.count = 0;
      next.firstAt = now;
      cachePut_(failKey, next, AUTH.LOCK_MINUTES * 60 + 30);
      throw new Error('حساب شما به دلیل ۵ تلاش ناموفق موقتاً قفل شده است. ' + AUTH.LOCK_MINUTES + ' دقیقه دیگر دوباره تلاش کنید.');
    }
    cachePut_(failKey, next, AUTH.FAIL_WINDOW_SECONDS + 30);
    throw new Error('یوزر یا پسورد اشتباه است.');
  }

  if (rec.status !== 'active') {
    throw new Error('حساب شما غیرفعال شده است. با مدیر سامانه تماس بگیرید.');
  }

  cacheRemove_([failKey]);
  const token = issueSession_(rec);
  const iso = new Date(now).toISOString();
  rec.lastLoginAt = iso;
  rec.lastSeenAt = iso;
  try {
    const sheet = usersSheet_();
    sheet.getRange(rec.rowIndex, USER_HEADERS.indexOf('lastLoginAt') + 1).setValue(iso);
    sheet.getRange(rec.rowIndex, USER_HEADERS.indexOf('lastSeenAt') + 1).setValue(iso);
  } catch (e) { /* ثبت زمان ورود نباید مانع ورود شود */ }
  invalidateUsersCache_();

  const out = { ok: true, token: token, user: publicUser_(getAuthContext_(token)), mustChangePassword: !!rec.mustChangePassword };
  // پاسخ ورود شامل bootstrap و داده خانه است تا صفحه اول با یک رفت‌وبرگشت باز شود.
  if (!rec.mustChangePassword) {
    const authUser = getAuthContext_(token);
    out.boot = bootstrapForUser_(authUser);
    out.home = homeForUser_(authUser);
  }
  return out;
}

function doLogout(token) {
  const t = String(token || '').trim();
  if (t) cacheRemove_([AUTH.SESSION_PREFIX + t]);
  return { ok: true };
}

function getSession(token) {
  const rec = requireAuthRecord_(token);
  return sessionInfo_(rec);
}

function changePassword(token, currentPassword, newPassword) {
  const session = requireAuthRecord_(token);
  const rec = getUserById_(session.userId);
  if (!rec) throw authExpired_();
  if (!verifyPassword_(String(currentPassword || ''), rec.passwordSalt, rec.passwordHash)) {
    throw new Error('پسورد فعلی اشتباه است.');
  }
  const next = validatePassword_(newPassword);
  if (next === String(currentPassword)) throw new Error('پسورد جدید باید با پسورد فعلی متفاوت باشد.');
  const salt = generateSalt_();
  rec.passwordSalt = salt;
  rec.passwordHash = hashPassword_(next, salt);
  rec.passwordEnc = encryptPassword_(next);
  rec.mustChangePassword = false;
  saveUserRecord_(rec);
  const out = { ok: true };
  try {
    const authUser = getAuthContext_(token);
    out.boot = bootstrapForUser_(authUser);
    out.home = homeForUser_(authUser);
  } catch (e) { /* کلاینت با getBootstrap ادامه می‌دهد */ }
  return out;
}

function getUserPassword(token, userId) {
  const user = getAuthContext_(token);
  requireAdmin_(user);
  const rec = getUserById_(validateUserId_(userId));
  if (!rec) throw new Error('کاربر پیدا نشد.');
  let password = '';
  try { password = decryptPassword_(rec.passwordEnc); }
  catch (e) { throw new Error('نمایش پسورد این کاربر ممکن نشد. پسورد را دوباره تنظیم کنید.'); }
  return { userId: rec.userId, username: rec.username, password: password };
}

function setUserPassword(token, userId, newPassword) {
  const user = getAuthContext_(token);
  requireAdmin_(user);
  const rec = getUserById_(validateUserId_(userId));
  if (!rec) throw new Error('کاربر پیدا نشد.');
  const next = validatePassword_(newPassword);
  const salt = generateSalt_();
  rec.passwordSalt = salt;
  rec.passwordHash = hashPassword_(next, salt);
  rec.passwordEnc = encryptPassword_(next);
  rec.mustChangePassword = true;
  saveUserRecord_(rec);
  return { ok: true, user: publicUserRecord_(rec) };
}

/* ---------------- کاربران (برای پنل مدیریت و گزارش) ---------------- */

function listUserRecords_() {
  return loadUsersIndex_().records.slice().sort(function (a, b) {
    return a.username.localeCompare(b.username);
  });
}

function publicUserRecord_(rec) {
  return {
    userId: rec.userId,
    username: rec.username,
    fullName: rec.fullName,
    name: rec.fullName,
    role: rec.role,
    teams: rec.role === 'admin' ? TEAM_KEYS.slice() : rec.teams,
    status: rec.status,
    active: rec.status === 'active',
    mustChangePassword: !!rec.mustChangePassword,
    createdAt: rec.createdAt,
    lastLoginAt: rec.lastLoginAt,
    lastSeenAt: rec.lastSeenAt
  };
}

function loadUsers_() {
  const map = {};
  listUserRecords_().forEach(function (rec) {
    const p = presenceForUser_(rec.userId, rec.lastSeenAt);
    map[rec.username] = {
      userId: rec.userId,
      username: rec.username,
      email: rec.username,
      name: rec.fullName,
      fullName: rec.fullName,
      role: rec.role,
      teams: rec.teams,
      active: rec.status === 'active',
      status: rec.status,
      lastLoginAt: rec.lastLoginAt,
      lastSeenAt: p.lastSeenAt || rec.lastSeenAt || '',
      online: p.online
    };
  });
  return map;
}

/* ---------------- راه‌اندازی مدیر اول ---------------- */

function generateAdminPassword_() {
  const letters = 'abcdefghjkmnpqrstuvwxyz';
  const digits = '23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += letters.charAt(Math.floor(Math.random() * letters.length));
  s += '-';
  for (let i = 0; i < 4; i++) s += digits.charAt(Math.floor(Math.random() * digits.length));
  return s;
}

function setupInitialAdmin_() {
  const props = PropertiesService.getScriptProperties();
  let username = normalizeUsername_(props.getProperty('ADMIN_USERNAME'));
  if (!username) {
    username = DEFAULT_ADMIN_USERNAME;
    props.setProperty('ADMIN_USERNAME', username);
  }
  validateUsername_(username);
  const existing = getUserByUsername_(username);
  if (existing) {
    return { created: false, username: username, password: '', generatedPassword: false };
  }
  let password = String(props.getProperty('ADMIN_PASSWORD') || '');
  let generated = false;
  if (!password) {
    password = generateAdminPassword_();
    props.setProperty('ADMIN_PASSWORD', password);
    generated = true;
  }
  validatePassword_(password);
  const rec = newUserRecord_({
    username: username,
    fullName: 'مدیر سامانه',
    password: password,
    role: 'admin',
    teams: TEAM_KEYS,
    status: 'active',
    mustChangePassword: true
  });
  saveUserRecord_(rec);
  return { created: true, username: username, password: password, generatedPassword: generated };
}

function updateOwnAdminPasswordIfLegacy_() {
  // اگر شیت قدیمی کاربری با ایمیل داشت، مهاجرت خودکار انجام نمی‌شود؛ setupAcademy ستون‌ها را به‌روز می‌کند.
}
