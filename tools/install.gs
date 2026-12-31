/*******************************************************
 * آکادمی یادگیری شرکا | نصب سریع (فقط برای اولین راه‌اندازی)
 *
 * راه استفاده:
 *  ۱) یک پروژه خالی در Apps Script بسازید.
 *  ۲) محتوای این فایل را جای محتوای Code.gs بگذارید.
 *  ۳) یک بار تابع setupAcademy را اجرا کنید و اجازه‌های گوگل را تأیید کنید.
 *
 * این فایل خودش پوشه اصلی و چهار پوشه تیم در گوگل‌درایو، شیت داده‌ها با همه
 * برگ‌ها و سرستون‌ها، کلید رمز پسورد و کاربر مدیر را می‌سازد و در Script
 * Properties ذخیره می‌کند. اجرای دوباره بی‌خطر است و داده‌های موجود را عوض نمی‌کند.
 *
 * بعد از آن فایل‌های اصلی برنامه را با clasp push (یا دستی) جایگزین کنید.
 * setupAcademy برنامه همان چیزها را می‌بیند و دوباره نمی‌سازد.
 *******************************************************/

function setupAcademy() {
  const props = PropertiesService.getScriptProperties();
  const root = installRootFolder_(props);
  const ss = installSpreadsheet_(props, root);
  const specs = installSheetSpecs_();
  specs.forEach(function (spec) { installEnsureSheet_(ss, spec.name, spec.headers); });
  installRemoveEmptyDefaultSheets_(ss, specs);
  installSeedTeams_(ss);
  installEnsurePasswordKey_(props);

  let username = installNormalizeUsername_(props.getProperty('ADMIN_USERNAME'));
  if (!username) {
    username = 'admin';
    props.setProperty('ADMIN_USERNAME', username);
  }
  if (!/^[a-z0-9.]{3,50}$/.test(username)) {
    throw new Error('مقدار ADMIN_USERNAME در Script Properties معتبر نیست. فقط حروف کوچک انگلیسی، عدد و نقطه (۳ تا ۵۰ کاراکتر) بگذارید.');
  }

  const users = ss.getSheetByName('Users');
  const rows = users.getDataRange().getValues();
  let exists = false;
  for (let i = 1; i < rows.length; i++) {
    if (String(rows[i][2] || '').trim().toLowerCase() === username) { exists = true; break; }
  }

  let password = String(props.getProperty('ADMIN_PASSWORD') || '');
  let generated = false;
  let created = false;
  if (!exists) {
    if (!password) {
      password = installReadablePassword_();
      props.setProperty('ADMIN_PASSWORD', password);
      generated = true;
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      throw new Error('مقدار ADMIN_PASSWORD در Script Properties باید حداقل ۸ کاراکتر و شامل حرف و عدد باشد.');
    }
    const salt = installBytesToHex_(installRandomBytes_(16));
    users.appendRow([
      'u-' + installBytesToHex_(installRandomBytes_(8)),
      'مدیر سامانه',
      username,
      installHashPassword_(password, salt),
      salt,
      '',
      'admin',
      'account,mlm,bnpl,telesales',
      'active',
      true,
      new Date().toISOString(),
      '',
      ''
    ]);
    created = true;
  }

  const note = created
    ? (generated
      ? ' کاربر مدیر ' + username + ' ساخته شد. پسورد موقت: ' + password + ' (در اولین ورود باید عوض شود).'
      : ' کاربر مدیر ' + username + ' ساخته شد و باید پسورد اولیه را در اولین ورود عوض کند.')
    : ' کاربر مدیر ' + username + ' از قبل وجود دارد.';
  const message = 'ساختار داده‌های آکادمی آماده شد.' + note + ' نشانی شیت: ' + ss.getUrl();
  try { console.log(message); } catch (e) { /* بی‌اثر */ }
  return {
    ok: true,
    spreadsheetUrl: ss.getUrl(),
    spreadsheetId: ss.getId(),
    rootFolderId: root.getId(),
    adminUsername: username,
    adminCreated: created,
    adminPassword: (created && generated) ? password : '',
    message: message
  };
}

/* ---------------- کمکی‌های نصب (بدون وابستگی به فایل‌های دیگر) ---------------- */

function installNormalizeUsername_(value) {
  return String(value === null || value === undefined ? '' : value).trim().toLowerCase();
}

function installSheetSpecs_() {
  return [
    { name: 'Quizzes', headers: ['ItemId', 'ItemName', 'QuestionsJSON', 'PassScore', 'Active'] },
    { name: 'Attempts', headers: ['Timestamp', 'Email', 'ItemId', 'ItemName', 'Score', 'Passed', 'AnswersJSON'] },
    { name: 'Paths', headers: ['TeamKey', 'ItemId', 'Order', 'Title', 'Required'] },
    { name: 'Views', headers: ['Email', 'ItemId', 'ViewedAt'] },
    { name: 'AttemptsArchive', headers: ['Timestamp', 'Email', 'ItemId', 'ItemName', 'Score', 'Passed', 'AnswersJSON'] },
    { name: 'AIQueue', headers: ['JobId', 'ItemId', 'ItemName', 'Status', 'QuestionCount', 'ResultCount', 'Attempts', 'RequestedBy', 'RequestedAt', 'StartedAt', 'FinishedAt', 'NextAttemptAt', 'Model', 'Error'] },
    { name: 'Questions', headers: ['QuestionId', 'ItemId', 'ItemName', 'Question', 'OptionsJSON', 'AnswerIndex', 'Explanation', 'Source', 'Status', 'JobId', 'Model', 'CreatedAt', 'UpdatedAt', 'ApprovedBy', 'ApprovedAt'] },
    { name: 'LessonGaps', headers: ['GapId', 'Email', 'UserId', 'FullName', 'TeamKey', 'ItemId', 'ItemName', 'QuestionIndex', 'QuestionText', 'Source', 'Status', 'CreatedAt', 'OpenedAt', 'ViewedAt', 'ResolvedBy', 'ResolvedByName', 'ResolvedAt'] },
    { name: 'GlobalExams', headers: ['ExamId', 'Title', 'QuestionsJSON', 'PassScore', 'StartAt', 'EndAt', 'TeamKeys', 'Active', 'CreatedBy', 'CreatedAt', 'UpdatedAt'] },
    { name: 'Notifications', headers: ['NotificationId', 'UserId', 'Email', 'FullName', 'Title', 'Body', 'Type', 'RefId', 'CreatedBy', 'CreatedAt', 'ReadAt'] },
    { name: 'TeamReviews', headers: ['ReviewId', 'TeamKey', 'Status', 'ResultJSON', 'Summary', 'Error', 'RequestedBy', 'RequestedAt', 'StartedAt', 'FinishedAt', 'Model', 'DataVersion'] },
    { name: 'ExamHistory', headers: ['AttemptId', 'Timestamp', 'Email', 'UserId', 'FullName', 'TeamKeys', 'ExamType', 'ExamId', 'ExamTitle', 'Period', 'Score', 'Passed', 'PassScore', 'Total', 'Correct'] },
    { name: 'Teams', headers: ['TeamKey', 'TeamName', 'Aliases', 'Color', 'Icon', 'FolderId', 'Order', 'CreatedAt', 'UpdatedAt'] },
    { name: 'Users', headers: ['userId', 'fullName', 'username', 'passwordHash', 'passwordSalt', 'passwordEnc', 'role', 'teams', 'status', 'mustChangePassword', 'createdAt', 'lastLoginAt', 'lastSeenAt'] }
  ];
}

function installRootFolder_(props) {
  let root = null;
  const saved = String(props.getProperty('ROOT_FOLDER_ID') || '').trim();
  if (saved) {
    try { root = DriveApp.getFolderById(saved); } catch (e) { root = null; }
  }
  if (!root) {
    try {
      const it = DriveApp.getFoldersByName('آکادمی شوراکا');
      if (it && it.hasNext()) root = it.next();
    } catch (e) { /* بی‌اثر */ }
  }
  if (!root) root = DriveApp.createFolder('آکادمی شوراکا');
  props.setProperty('ROOT_FOLDER_ID', root.getId());

  const existing = {};
  try {
    const it = root.getFolders();
    while (it.hasNext()) existing[String(it.next().getName()).toLowerCase()] = true;
  } catch (e) { /* بی‌اثر */ }
  ['Account', 'MLM', 'BNPL', 'Tele Sales'].forEach(function (name) {
    if (!existing[name.toLowerCase()]) {
      try { root.createFolder(name); } catch (e) { /* در اجرای بعدی */ }
    }
  });
  return root;
}

function installSpreadsheet_(props, root) {
  let ss = null;
  const saved = String(props.getProperty('ACADEMY_SPREADSHEET_ID') || '').trim();
  if (saved) {
    try { ss = SpreadsheetApp.openById(saved); } catch (e) { ss = null; }
  }
  let created = false;
  if (!ss) {
    // پیش از ساخت شیت تازه، شیت موجود با همان نام را پیدا کن تا داده‌ها دوپاره نشوند.
    try {
      const it = DriveApp.getFilesByName('داده‌های آکادمی شوراکا');
      while (it && it.hasNext()) {
        const f = it.next();
        if (f.getMimeType && f.getMimeType() !== 'application/vnd.google-apps.spreadsheet') continue;
        ss = SpreadsheetApp.openById(f.getId());
        break;
      }
    } catch (e) { ss = null; }
  }
  if (!ss) {
    ss = SpreadsheetApp.create('داده‌های آکادمی شوراکا');
    created = true;
  }
  props.setProperty('ACADEMY_SPREADSHEET_ID', ss.getId());
  if (created) {
    try { DriveApp.getFileById(ss.getId()).moveTo(root); } catch (e) { /* در ریشه درایو می‌ماند */ }
  }
  return ss;
}

function installSeedTeams_(ss) {
  const sheet = ss.getSheetByName('Teams');
  if (!sheet) return;
  if (sheet.getLastRow() > 1) return;
  const now = new Date().toISOString();
  const rows = [
    ['account', 'Account', 'Account|اکانت', 'blue', '◈', '', 1, now, now],
    ['mlm', 'MLM', 'MLM', 'orange', '◇', '', 2, now, now],
    ['bnpl', 'BNPL', 'BNPL', 'green', '▣', '', 3, now, now],
    ['telesales', 'Tele Sales', 'Tele Sales|Telesales|تله‌سلز', 'purple', '◉', '', 4, now, now]
  ];
  rows.forEach(function (r) { sheet.appendRow(r); });
}

function installEnsureSheet_(ss, name, headers) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    return sheet;
  }
  const current = sheet.getRange(1, 1, 1, headers.length).getValues()[0].map(function (h) {
    return String(h === null || h === undefined ? '' : h).trim();
  });
  let changed = false;
  for (let i = 0; i < headers.length; i++) {
    if (!current[i]) { current[i] = headers[i]; changed = true; }
  }
  if (changed) sheet.getRange(1, 1, 1, headers.length).setValues([current]);
  return sheet;
}

function installRemoveEmptyDefaultSheets_(ss, specs) {
  try {
    const keep = specs.map(function (spec) { return spec.name; });
    ss.getSheets().forEach(function (sh) {
      if (keep.indexOf(sh.getName()) === -1 && sh.getLastRow() === 0) {
        try { ss.deleteSheet(sh); } catch (e) { /* بی‌اثر */ }
      }
    });
  } catch (e) { /* بی‌اثر */ }
}

function installEnsurePasswordKey_(props) {
  const current = String(props.getProperty('PASSWORD_ENC_KEY') || '').trim();
  if (current) {
    try {
      const bytes = Utilities.base64Decode(current);
      if (bytes.length === 32) return;
    } catch (e) { /* کلید تازه ساخته می‌شود */ }
  }
  props.setProperty('PASSWORD_ENC_KEY', installBase64FromBytes_(installRandomBytes_(32)));
}

function installRandomBytes_(count) {
  const out = [];
  while (out.length < count) {
    const hex = String(Utilities.getUuid()).replace(/-/g, '');
    for (let i = 0; i < hex.length && out.length < count; i += 2) {
      out.push(parseInt(hex.slice(i, i + 2), 16) & 0xff);
    }
  }
  return out;
}

function installBytesToHex_(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = Number(bytes[i]) & 0xff;
    s += (b < 16 ? '0' : '') + b.toString(16);
  }
  return s;
}

function installBase64FromBytes_(bytes) {
  const signed = bytes.map(function (b) { return (Number(b) & 0xff) > 127 ? (Number(b) & 0xff) - 256 : (Number(b) & 0xff); });
  return Utilities.base64Encode(signed);
}

function installSha256Hex_(text) {
  return installBytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text)));
}

function installHashPassword_(password, salt) {
  let h = installSha256Hex_(salt + ':' + String(password));
  for (let i = 1; i < 200; i++) h = installSha256Hex_(h + ':' + salt);
  return h;
}

function installReadablePassword_() {
  const letters = 'abcdefghjkmnpqrstuvwxyz';
  const digits = '23456789';
  let s = '';
  for (let i = 0; i < 6; i++) s += letters.charAt(Math.floor(Math.random() * letters.length));
  s += '-';
  for (let i = 0; i < 4; i++) s += digits.charAt(Math.floor(Math.random() * digits.length));
  return s;
}
