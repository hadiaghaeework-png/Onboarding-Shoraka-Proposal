/**
 * شبیه‌ساز سرویس‌های Google Apps Script برای تست واحد با Node.
 * فقط سرویس‌هایی را پیاده کرده است که کد سرور استفاده می‌کند.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');

function copyRow(row) {
  return row.map(function (v) { return v instanceof Date ? new Date(v.getTime()) : v; });
}

class FakeRange {
  constructor(sheet, row, col, numRows, numCols) {
    this.sheet = sheet; this.row = row; this.col = col; this.numRows = numRows; this.numCols = numCols;
  }
  setValues(values) {
    for (let r = 0; r < this.numRows; r++) {
      while (this.sheet.data.length < this.row + r) this.sheet.data.push([]);
      const line = this.sheet.data[this.row + r - 1];
      for (let c = 0; c < this.numCols; c++) line[this.col + c - 1] = values[r][c];
    }
    return this;
  }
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
  constructor(name) { this.name = name; this.data = []; }
  getName() { return this.name; }
  getLastRow() { return this.data.length; }
  appendRow(row) { this.data.push(copyRow(row)); }
  getDataRange() { return new FakeRange(this, 1, 1, Math.max(1, this.data.length), 10); }
  getRange(row, col, numRows, numCols) { return new FakeRange(this, row, col, numRows || 1, numCols || 1); }
  deleteRow(row) { this.data.splice(row - 1, 1); }
  clearContents() { this.data = []; }
}

class FakeSpreadsheet {
  constructor(id) { this.id = id; this.sheets = []; this.url = 'https://docs.google.com/spreadsheets/d/' + id; }
  getId() { return this.id; }
  getUrl() { return this.url; }
  getSheetByName(name) { return this.sheets.find(function (s) { return s.name === name; }) || null; }
  insertSheet(name) { const s = new FakeSheet(name); this.sheets.push(s); return s; }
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
    fileCount: 0,
    getId: function () { return this.id; },
    getName: function () { return this.name; },
    getMimeType: function () { return this.mimeType; },
    getParents: function () { return new FakeIterator(this.parents.map(function (p) { return drive.getFileById(p); })); },
    getLastUpdated: function () { return new Date(this.updated.getTime()); },
    getSize: function () { return this.size; },
    getUrl: function () { return 'https://drive.google.com/open?id=' + this.id; }
  };
  if (opts.mimeType === 'application/vnd.google-apps.folder') {
    item.getFolders = function () {
      return new FakeIterator(drive.list().filter(function (x) { return x.mimeType === 'application/vnd.google-apps.folder' && x.parents.indexOf(item.id) !== -1; }));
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
  addFile(name, mimeType, parentId, forcedId, size) {
    const id = forcedId || this.nextId('file');
    const item = makeDriveItem(this, { id: id, name: name, mimeType: mimeType, parents: parentId ? [parentId] : [], size: size || 1024 });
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

function createEnv() {
  const state = {
    sheets: new Map(),
    props: new Map(),
    cache: new Map(),
    drive: new FakeDrive(),
    emails: [],
    currentEmail: 'hadi@bimebazar.com',
    lock: { locked: false, count: 0 }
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
    create: function () { const ss = new FakeSpreadsheet('sheet' + (state.sheets.size + 1)); state.sheets.set(ss.getId(), ss); state.lastSpreadsheet = ss; return ss; },
    openById: function (id) {
      const ss = state.sheets.get(id) || state.lastSpreadsheet;
      if (!ss) throw new Error('Spreadsheet not found: ' + id);
      return ss;
    }
  };

  const driveApp = {
    getFileById: function (id) { return state.drive.getFileById(id); },
    getFolderById: function (id) { return state.drive.getFolderById(id); }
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
    base64Decode: function (s) { return Buffer.from(s, 'base64'); },
    newBlob: function (bytes, mime, name) { return { bytes: bytes, mimeType: mime, name: name }; },
    formatDate: function (date) { return date.toISOString().slice(0, 10); }
  };

  const mailApp = {
    sendEmail: function (opts) { state.emails.push(opts); }
  };

  const scriptApp = { getService: function () { return { getUrl: function () { return 'https://script.google.com/macros/s/test/exec'; } }; } };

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
    HtmlService: { createTemplateFromFile: function () { throw new Error('HtmlService در تست استفاده نمی‌شود'); } }
  };

  const ctx = vm.createContext(sandbox);
  const source = ['Code.gs', 'Learning.gs', 'Admin.gs']
    .map(function (f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); })
    .join('\n');
  vm.runInContext(source, ctx, { filename: 'server-bundle.js' });

  return {
    ctx: ctx,
    state: state,
    drive: state.drive,
    setEmail: function (email) { state.currentEmail = email; },
    setProp: function (k, v) { state.props.set(k, String(v)); },
    getProp: function (k) { return state.props.get(k); },
    clearCache: function () { state.cache.clear(); },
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
      state.currentEmail = 'hadi@bimebazar.com';
      ctx.setupAcademy();
      state.cache.clear();
    },
    addUser: function (email, name, role, teams, active) {
      const sheet = state.lastSpreadsheet.getSheetByName('Users');
      sheet.appendRow([email, name || '', role || 'learner', (teams || []).join(','), active === undefined ? true : active]);
      state.cache.clear();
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
