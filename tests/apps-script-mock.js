/**
 * شبیه‌ساز سرویس‌های Google Apps Script برای تست واحد با Node.
 * فقط سرویس‌هایی را پیاده کرده است که کد سرور استفاده می‌کند.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');

function copyRow(row) {
  return row.map(function (v) { return v instanceof Date ? new Date(v.getTime()) : v; });
}

class FakeRange {
  constructor(sheet, row, col, numRows, numCols) {
    this.sheet = sheet; this.row = row; this.col = col; this.numRows = numRows; this.numCols = numCols;
  }
  setValues(values) {
    if (this.sheet.writeFail) {
      if (this.sheet.writeFail.remaining <= 0) throw new Error('simulated write failure');
      this.sheet.writeFail.remaining--;
    }
    for (let r = 0; r < this.numRows; r++) {
      while (this.sheet.data.length < this.row + r) this.sheet.data.push([]);
      const line = this.sheet.data[this.row + r - 1];
      for (let c = 0; c < this.numCols; c++) line[this.col + c - 1] = values[r][c];
    }
    return this;
  }
  setValue(v) {
    return this.setValues([[v]]);
  }
  setFontWeight() { return this; }
  getValues() {
    const out = [];
    for (let r = 0; r < this.numRows; r++) {
      const line = this.sheet.data[this.row + r - 1] || [];
      const row = [];
      for (let c = 0; c < this.numCols; c++) row.push(line[this.col + c - 1]);
      out.push(row);
    }
    return out;
  }
}

class FakeSheet {
  constructor(name) { this.name = name; this.data = []; this.sheetId = 0; }
  getName() { return this.name; }
  setName(name) {
    const old = this.name; this.name = String(name || old);
    if (this._ss) this._ss.sheetNames = this._ss.sheetNames || {};
    return this;
  }
  getSheetId() { return this.sheetId; }
  setFrozenRows() { return this; }
  getLastRow() { return this.data.length; }
  appendRow(row) { this.data.push(copyRow(row)); }
  getDataRange() { return new FakeRange(this, 1, 1, Math.max(1, this.data.length), Math.max(1, this.data.reduce(function (m, r) { return Math.max(m, r.length); }, 0)) || 10); }
  getRange(row, col, numRows, numCols) { return new FakeRange(this, row, col, numRows || 1, numCols || 1); }
  deleteRow(row) { this.data.splice(row - 1, 1); }
  clearContents() { this.data = []; }
}

class FakeSpreadsheet {
  constructor(id, name) { this.id = id; this.name = name || ''; this.sheets = []; this.url = 'https://docs.google.com/spreadsheets/d/' + id; }
  getId() { return this.id; }
  getName() { return this.name; }
  getUrl() { return this.url; }
  getSheets() {
    if (!this.sheets.length) this.sheets.push(new FakeSheet('Sheet1'));
    return this.sheets;
  }
  getSheetByName(name) { return this.sheets.find(function (s) { return s.name === name; }) || null; }
  insertSheet(name) { const s = new FakeSheet(name); s.sheetId = this.sheets.length; this.sheets.push(s); return s; }
  deleteSheet(sheet) {
    const i = this.sheets.indexOf(sheet);
    if (i === -1) throw new Error('Sheet not found');
    this.sheets.splice(i, 1);
  }
}

class FakeIterator {
  constructor(items) { this.items = items.slice(); this.pos = 0; }
  hasNext() { return this.pos < this.items.length; }
  next() { if (!this.hasNext()) throw new Error('iterator exhausted'); return this.items[this.pos++]; }
}

function makeDriveItem(drive, opts) {
  const item = {
    id: opts.id,
    name: opts.name,
    mimeType: opts.mimeType,
    parents: opts.parents || [],
    updated: new Date('2026-12-01T10:00:00Z'),
    size: opts.size || 0,
    content: opts.content || '',
    trashed: false,
    fileCount: 0,
    getId: function () { return this.id; },
    getName: function () { return this.name; },
    getMimeType: function () { return this.mimeType; },
    getParents: function () { return new FakeIterator(this.parents.map(function (p) { return drive.getFileById(p); })); },
    getLastUpdated: function () { return new Date(this.updated.getTime()); },
    getSize: function () { return this.size; },
    getBlob: function () {
      const content = String(item.content || '');
      return {
        name: item.name, mimeType: item.mimeType, bytes: Array.from(Buffer.from(content, 'utf8')),
        getDataAsString: function () { return content; }
      };
    },
    setTrashed: function (v) { this.trashed = !!v; return this; },
    moveTo: function (folder) { item.parents = [folder.id]; return this; },
    getUrl: function () { return 'https://drive.google.com/open?id=' + this.id; }
  };
  if (opts.mimeType === 'application/vnd.google-apps.folder') {
    item.getFolders = function () {
      return new FakeIterator(drive.list().filter(function (x) { return x.mimeType === 'application/vnd.google-apps.folder' && x.parents.indexOf(item.id) !== -1; }));
    };
    item.createFolder = function (name) {
      return drive.addFolder(name, item.id);
    };
    item.getFiles = function () {
      return new FakeIterator(drive.list().filter(function (x) { return x.mimeType !== 'application/vnd.google-apps.folder' && x.parents.indexOf(item.id) !== -1; }));
    };
    item.createFile = function (blob) {
      const id = drive.nextId('uploaded');
      const f = makeDriveItem(drive, { id: id, name: blob.name, mimeType: blob.mimeType, parents: [item.id], size: blob.bytes.length });
      drive.items.set(id, f);
      drive.uploads.push({ id: id, name: blob.name, mimeType: blob.mimeType, parent: item.id, size: blob.bytes.length });
      return f;
    };
  }
  return item;
}

class FakeDrive {
  constructor() {
    this.items = new Map();
    this.counter = 0;
    this.uploads = [];
  }
  nextId(prefix) {
    this.counter++;
    return prefix + String(this.counter).padStart(8, '0');
  }
  addFolder(name, parentId, forcedId) {
    const id = forcedId || this.nextId('fold');
    const item = makeDriveItem(this, { id: id, name: name, mimeType: 'application/vnd.google-apps.folder', parents: parentId ? [parentId] : [] });
    this.items.set(id, item);
    return item;
  }
  getFoldersByName(name) {
    return new FakeIterator(this.list().filter(function (x) {
      return x.mimeType === 'application/vnd.google-apps.folder' && x.name === name;
    }));
  }
  addFile(name, mimeType, parentId, forcedId, size) {
    const id = forcedId || this.nextId('file');
    const item = makeDriveItem(this, { id: id, name: name, mimeType: mimeType, parents: parentId ? [parentId] : [], size: size || 1024 });
    this.items.set(id, item);
    return item;
  }
  addTextFile(name, text, mimeType, parentId, forcedId) {
    const id = forcedId || this.nextId('file');
    const content = String(text || '');
    const item = makeDriveItem(this, { id: id, name: name, mimeType: mimeType || 'text/csv', parents: parentId ? [parentId] : [], size: Buffer.byteLength(content, 'utf8'), content: content });
    this.items.set(id, item);
    return item;
  }
  list() { return Array.from(this.items.values()); }
  getFileById(id) {
    const item = this.items.get(id);
    if (!item) throw new Error('File not found: ' + id);
    return item;
  }
  getFolderById(id) {
    const item = this.items.get(id);
    if (!item || item.mimeType !== 'application/vnd.google-apps.folder') throw new Error('Folder not found: ' + id);
    return item;
  }
}

function createEnv(options) {
  const opts = options || {};
  const state = {
    noApp: !!opts.noApp,
    sheets: new Map(),
    props: new Map(),
    cache: new Map(),
    drive: new FakeDrive(),
    emails: [],
    currentEmail: 'hadi@bimebazar.com',
    lock: { locked: false, count: 0 },
    htmlFail: '',
    spreadsheetSeq: 0
  };

  const cacheService = {
    get: function (k) { return state.cache.has(k) ? state.cache.get(k) : null; },
    put: function (k, v) { state.cache.set(k, String(v)); },
    removeAll: function (keys) { keys.forEach(function (k) { state.cache.delete(k); }); }
  };

  const propsService = {
    getProperty: function (k) { return state.props.has(k) ? state.props.get(k) : null; },
    setProperty: function (k, v) { state.props.set(k, String(v)); }
  };

  const spreadsheetApp = {
    create: function (name) {
      state.spreadsheetSeq++;
      const id = 'sheet' + state.spreadsheetSeq;
      const ss = new FakeSpreadsheet(id, name || '');
      state.sheets.set(id, ss);
      state.lastSpreadsheet = ss;
      state.drive.addFile(name || 'spreadsheet', 'application/vnd.google-apps.spreadsheet', null, id, 0);
      return ss;
    },
    openById: function (id) {
      const ss = state.sheets.get(id);
      if (!ss) throw new Error('Spreadsheet not found: ' + id);
      return ss;
    }
  };

  const driveApp = {
    getFileById: function (id) { return state.drive.getFileById(id); },
    getFolderById: function (id) { return state.drive.getFolderById(id); },
    createFolder: function (name) { return state.drive.addFolder(name, null); },
    getFoldersByName: function (name) { return state.drive.getFoldersByName(name); }
  };

  const session = {
    getActiveUser: function () { return { getEmail: function () { return state.currentEmail; } }; },
    getScriptTimeZone: function () { return 'Asia/Tehran'; }
  };

  const lockService = {
    getScriptLock: function () {
      return {
        tryLock: function () { state.lock.count++; state.lock.locked = true; return true; },
        releaseLock: function () { state.lock.locked = false; }
      };
    }
  };

  const utilities = {
    DigestAlgorithm: { SHA_256: 'SHA_256' },
    computeDigest: function (algo, text) {
      return Array.from(crypto.createHash('sha256').update(String(text), 'utf8').digest());
    },
    getUuid: function () { return crypto.randomUUID(); },
    base64Encode: function (bytes) {
      if (typeof bytes === 'string') return Buffer.from(bytes, 'utf8').toString('base64');
      return Buffer.from(Array.from(bytes, function (b) { return Number(b) & 0xff; })).toString('base64');
    },
    base64Decode: function (s) { return Array.from(Buffer.from(String(s || ''), 'base64')); },
    newBlob: function (bytes, mime, name) { return { bytes: bytes, mimeType: mime, name: name }; },
    formatDate: function (date) { return date.toISOString().slice(0, 10); },
    parseCsv: function (text, delimiter) {
      const sep = delimiter || ',';
      const s = String(text || '');
      const rows = [];
      let row = [], cell = '', inQuotes = false;
      for (let i = 0; i < s.length; i++) {
        const ch = s.charAt(i);
        if (inQuotes) {
          if (ch === '"') {
            if (s.charAt(i + 1) === '"') { cell += '"'; i++; }
            else inQuotes = false;
          } else cell += ch;
        } else if (ch === '"') inQuotes = true;
        else if (ch === sep) { row.push(cell); cell = ''; }
        else if (ch === '\r' || ch === '\n') {
          if (ch === '\r' && s.charAt(i + 1) === '\n') i++;
          row.push(cell); cell = ''; rows.push(row); row = [];
        } else cell += ch;
      }
      if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
      return rows;
    }
  };

  const mailApp = {
    sendEmail: function (opts) { state.emails.push(opts); }
  };

  const scriptApp = { getService: function () { return { getUrl: function () { return 'https://script.google.com/macros/s/test/exec'; } }; } };

  function wrapHtmlOutput(html) {
    return {
      content: String(html === null || html === undefined ? '' : html),
      title: '',
      getContent: function () { return this.content; },
      setTitle: function (t) { this.title = t; return this; },
      addMetaTag: function () { return this; }
    };
  }
  function readHtmlFile(name) {
    const file = path.join(ROOT, String(name) + '.html');
    if (!fs.existsSync(file)) throw new Error('File not found: ' + name + '.html');
    return fs.readFileSync(file, 'utf8');
  }
  const htmlService = {
    createHtmlOutput: function (html) { return wrapHtmlOutput(html); },
    createHtmlOutputFromFile: function (name) {
      if (state.htmlFail === 'include') throw new Error('simulated include failure');
      return wrapHtmlOutput(readHtmlFile(name));
    },
    createTemplateFromFile: function (name) {
      return {
        evaluate: function () {
          if (state.htmlFail === 'evaluate') throw new Error('simulated template failure');
          let html = readHtmlFile(name);
          html = html.replace(/<\?!?=\s*include\(['"]([A-Za-z0-9_]+)['"]\);?\s*\?>/g, function (_, inc) {
            if (state.htmlFail === 'include') throw new Error('simulated include failure');
            return readHtmlFile(inc);
          });
          return wrapHtmlOutput(html);
        }
      };
    }
  };

  const sandbox = {
    console: console,
    CacheService: { getScriptCache: function () { return cacheService; } },
    PropertiesService: { getScriptProperties: function () { return propsService; } },
    SpreadsheetApp: spreadsheetApp,
    DriveApp: driveApp,
    Session: session,
    LockService: lockService,
    Utilities: utilities,
    MailApp: mailApp,
    ScriptApp: scriptApp,
    HtmlService: htmlService
  };

  const ctx = vm.createContext(sandbox);
  const SERVER_FILES = ['Code.gs', 'Auth.gs', 'Learning.gs', 'AdminServer.gs', 'Users.gs'];
  function serverSource() {
    return SERVER_FILES.map(function (f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }).join('\n');
  }

  const raw = {};
  const TOKEN_FUNCS = ['getBootstrap', 'getHome', 'getLibraryPage', 'markViewed', 'getQuiz', 'submitQuiz',
    'getMyProgress', 'getAdminData', 'getTeamContent', 'getQuizAdmin', 'saveQuiz', 'deleteQuiz', 'saveUser',
    'deleteUser', 'getTeamPath', 'savePath', 'uploadContent', 'archiveAttempts', 'sendReminderEmails',
    'getReports', 'getSession', 'doLogout', 'changePassword', 'getUserPassword', 'setUserPassword',
    'listUsers', 'generatePassword', 'previewUserImport', 'importUsers',
    'heartbeat', 'getExpertProfile', 'exportReports'];
  function installWrappers() {
    TOKEN_FUNCS.forEach(function (name) {
      if (typeof ctx[name] !== 'function') return;
      raw[name] = ctx[name];
      ctx[name] = function () {
        const args = Array.prototype.slice.call(arguments);
        return raw[name].apply(null, [state.currentToken || ''].concat(args));
      };
    });
    raw.doLogin = ctx.doLogin;
  }
  function loadAppFiles() {
    vm.runInContext(serverSource(), ctx, { filename: 'server-bundle.js' });
    installWrappers();
  }
  if (!state.noApp) loadAppFiles();

  function usernameFrom(identifier) {
    return String(identifier || '').trim().toLowerCase().split('@')[0];
  }
  function currentUserRecord() {
    return state.currentToken ? ctx.getUserByUsername_(usernameFrom(state.currentEmail)) : null;
  }
  function buildSessionFor(identifier) {
    const rec = ctx.getUserByUsername_(usernameFrom(identifier));
    state.currentEmail = String(identifier || '');
    state.currentToken = rec ? ctx.issueSession_(rec) : '';
    return state.currentToken;
  }

  return {
    ctx: ctx,
    raw: raw,
    state: state,
    loadAppFiles: loadAppFiles,
    drive: state.drive,
    get token() { return state.currentToken || ''; },
    setEmail: function (email) { buildSessionFor(email); },
    login: function (username, password) { return raw.doLogin(username, password); },
    setCurrentToken: function (token) { state.currentToken = String(token || ''); },
    setProp: function (k, v) { state.props.set(k, String(v)); },
    getProp: function (k) { return state.props.get(k); },
    clearCache: function () {
      Array.from(state.cache.keys()).forEach(function (k) {
        if (k.indexOf('sess_v2_') !== 0) state.cache.delete(k);
      });
      try { vm.runInContext('_cfgMemo = null', ctx); } catch (e) { /* بی‌اهمیت */ }
    },
    // دنیای نمونه: پوشه اصلی، چهار تیم و چند فایل
    setup: function setup() {
      const root = state.drive.addFolder('آکادمی', null, 'rootFolder01');
      const account = state.drive.addFolder('اکانت', root.id, 'acctFolder01');
      state.drive.addFolder('MLM', root.id, 'mlmFolder001');
      state.drive.addFolder('BNPL', root.id, 'bnplFolder01');
      state.drive.addFolder('Tele Sales', root.id, 'teleFolder01');
      state.drive.addFile('راهنمای شروع.pdf', 'application/pdf', account.id, 'acctFile0001', 204800);
      const sub = state.drive.addFolder('جلسه اول', account.id, 'acctSub00001');
      state.drive.addFile('ویدیو معرفی', 'video/mp4', sub.id, 'acctFile0002', 5242880);
      state.drive.addFile('معرفی محصول.pdf', 'application/pdf', 'mlmFolder001', 'mlmFile00001', 102400);
      state.drive.addFile('راهنمای فروش.pdf', 'application/pdf', 'bnplFolder01', 'bnplFile00001', 102400);
      state.drive.addFile('اسکریپت تماس.pdf', 'application/pdf', 'teleFolder01', 'teleFile00001', 102400);
      state.props.set('ROOT_FOLDER_ID', root.id);
      state.props.set('ADMIN_USERNAME', 'hadi');
      state.props.set('ADMIN_PASSWORD', 'Admin@12345');
      ctx.setupAcademy();
      state.cache.clear();
      buildSessionFor('hadi@bimebazar.com');
    },
    addUser: function (identifier, name, role, teams, active, password, options) {
      const opts = options || {};
      const username = usernameFrom(identifier);
      const rec = ctx.newUserRecord_({
        username: username,
        fullName: name || '',
        password: password || 'Pass@1234',
        role: role || 'learner',
        teams: teams || [],
        status: active === false ? 'disabled' : 'active',
        mustChangePassword: opts.mustChangePassword === true
      });
      rec.createdAt = rec.createdAt || new Date().toISOString();
      const sheet = state.lastSpreadsheet.getSheetByName('Users');
      sheet.appendRow(ctx.userRowFromRecord_(rec));
      state.cache.clear();
      return rec.userId;
    },
    addQuiz: function (itemId, itemName, questions, passScore, active) {
      const sheet = state.lastSpreadsheet.getSheetByName('Quizzes');
      sheet.appendRow([itemId, itemName, typeof questions === 'string' ? questions : JSON.stringify(questions), passScore, active === undefined ? true : active]);
      state.cache.clear();
    },
    sheet: function (name) { return state.lastSpreadsheet.getSheetByName(name); }
  };
}

module.exports = { createEnv };
