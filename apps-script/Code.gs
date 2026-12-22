/**
 * ICTD Procedures Platform — Apps Script back-end
 * Google Sheet «سجل الإجراءات - ICTD» + Google Drive folder «ICTD Procedures»
 * Version: see APP_VERSION
 */
var APP_VERSION = '2.7';
var CONFIG = {
  GOOGLE_CLIENT_ID: '',                // same OAuth Web client ID used in index.html
  ALLOWED_DOMAIN: 'sr.edu.sa',
  ADMINS: ['m.elmahdy@sr.edu.sa'],     // bootstrap admins (more in the «Users» sheet)
  SHEET_NAME: 'سجل الإجراءات - ICTD',
  ROOT_FOLDER: 'ICTD Procedures',
  SHEET_ID: '1W-MpIPo0-yIjiPG3cItoRuK-KUxAN2toXmiT6ElXqfQ',   // «سجل الإجراءات - ICTD»
  ROOT_ID: '1issOhYeySZwJl-ziVkzRYssdVb746a_Q',                // «ICTD Procedures» folder
  ASSETS_BASE: 'https://raw.githubusercontent.com/ICTSRU/PROC/main/assets/logos/'   // logos embedded in Drive PDFs
};
var SH = { PROC:'Procedures', STEPS:'Steps', POL:'Policies', HIST:'History', ACC:'AccessLog', USERS:'Users' };
var STEP_COLS = ['Code', 'StepNo', 'Role', 'Action', 'Duration', 'Output'];
var CATALOG_URL = 'https://raw.githubusercontent.com/ICTSRU/PROC/main/data/procedures.json';
var PROC_COLS = ['Code','Title','TitleEn','PolicyCode','PolicyTitle','Section','Owner','Status','Version','Approvals','SLA','StepsCount','UpdatedBy','UpdatedAt','FolderUrl','PdfUrl','DataJSON'];

/* ================= one-time setup (run from the editor) ================= */
function setup() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SHEET_ID') && CONFIG.SHEET_ID) props.setProperty('SHEET_ID', CONFIG.SHEET_ID);
  if (!props.getProperty('ROOT_ID') && CONFIG.ROOT_ID) props.setProperty('ROOT_ID', CONFIG.ROOT_ID);
  var ss = props.getProperty('SHEET_ID') ? SpreadsheetApp.openById(props.getProperty('SHEET_ID')) : SpreadsheetApp.create(CONFIG.SHEET_NAME);
  props.setProperty('SHEET_ID', ss.getId());
  ensureSheet_(ss, SH.PROC, PROC_COLS);
  ensureSheet_(ss, SH.STEPS, STEP_COLS);
  ensureSheet_(ss, SH.POL, ['Code','Title','TitleEn','Version','FolderUrl']);
  ensureSheet_(ss, SH.HIST, ['At','User','Action','Code','Version','PdfUrl']);
  ensureSheet_(ss, SH.ACC, ['Email','Name','Date','Time','Platform']);
  var u = ensureSheet_(ss, SH.USERS, USER_COLS);
  if (u.getLastRow() < 2) CONFIG.ADMINS.forEach(function (e) { u.appendRow([e, 'admin', '', '', 'active', '', 'مشرف أساسي', 'setup', '', '', '']); });
  usersSheet_();
  aiSheets_();
  var def = ss.getSheetByName('Sheet1') || ss.getSheetByName('ورقة1'); if (def && ss.getSheets().length > 1) ss.deleteSheet(def);
  var root = props.getProperty('ROOT_ID') ? DriveApp.getFolderById(props.getProperty('ROOT_ID')) : DriveApp.createFolder(CONFIG.ROOT_FOLDER);
  props.setProperty('ROOT_ID', root.getId());
  try { DriveApp.getFileById(ss.getId()).moveTo(root); } catch (e) { }
  Logger.log('Sheet: ' + ss.getUrl()); Logger.log('Drive folder: ' + root.getUrl());
}
function ensureSheet_(ss, name, cols) {
  var s = ss.getSheetByName(name) || ss.insertSheet(name);
  if (s.getLastRow() === 0) {
    s.appendRow(cols); s.setFrozenRows(1); s.setRightToLeft(true);
    s.getRange(1, 1, 1, cols.length).setBackground('#501e8c').setFontColor('#ffffff').setFontWeight('bold');
  }
  return s;
}
function ss_() { return SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('SHEET_ID') || CONFIG.SHEET_ID); }
function root_() { return DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('ROOT_ID') || CONFIG.ROOT_ID); }

/* ================= HTTP ================= */
function doGet(e) {
  var prm = (e && e.parameter) || {};
  if (prm.verify != null || String(prm.page || '').toLowerCase() === 'verify') {
    var email = ''; try { email = sessionUser_().email; logAccess_({ email: email, name: email }); } catch (err) { }
    var boot = { gas: true, version: APP_VERSION, user: email, admin: email ? isAdmin_(email) : false, baseUrl: ScriptApp.getService().getUrl(),
                 params: prm.verify != null ? { verify: String(prm.verify).slice(0, 20) } : {}, logos: { sru: logo_('logo-sru.png'), ictd: logo_('logo-ictd.png'), itoc: logo_('logo-itoc.png') } };
    var html = HtmlService.createHtmlOutputFromFile('Verify').getContent()
      .replace('<script src="config.js"></script>', function () { return '<script>window.BOOT=' + JSON.stringify(boot).replace(/</g, '\\u003c') + ';</script>'; });
    return HtmlService.createHtmlOutput(html).setTitle('التحقق من إجراء موقّع · ICTD Procedures v' + APP_VERSION).addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  if (e && e.parameter && e.parameter.ping) return ContentService.createTextOutput(JSON.stringify({ ok: true, app: 'ICTD Procedures API', version: APP_VERSION })).setMimeType(ContentService.MimeType.JSON);
  // Full platform served from Apps Script (deployment access: sr.edu.sa domain → Google handles sign-in)
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('منصة الإجراءات التشغيلية · ICTD Procedures v' + APP_VERSION)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.DEFAULT);
}

/* google.script.run entry point — identity comes from the signed-in Google session */
function api(reqJson) {
  try {
    var req = JSON.parse(reqJson || '{}');
    return { ok: true, data: route_(req, sessionUser_()) };
  } catch (err) { return { ok: false, error: String(err.message || err) }; }
}
function sessionUser_() {
  var email = String(Session.getActiveUser().getEmail() || '').toLowerCase();
  if (!email) throw new Error('تعذّر التعرف على الحساب — سجّل الدخول بحساب الجامعة @' + CONFIG.ALLOWED_DOMAIN);
  if (!email.endsWith('@' + CONFIG.ALLOWED_DOMAIN)) throw new Error('يُسمح فقط بحسابات @' + CONFIG.ALLOWED_DOMAIN);
  assertActive_(email);
  var rec = userRec_(email);
  return { email: email, name: rec.name || email.split('@')[0], role: rec.role, scope: rec.scope || [] };
}
function doPost(e) {
  var out;
  try {
    var req = JSON.parse(e.postData.contents || '{}');
    var user = auth_(req.token);
    out = { ok: true, data: route_(req, user) };
  } catch (err) { out = { ok: false, error: String(err.message || err) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
function route_(req, user) {
  var a = req.action;
  if (a === 'whoami') { logAccess_(user); return user; }
  if (/^ai[A-Z]/.test(a)) return aiRoute_(a, req, user);      // AI forms + AI-REG (Forms.gs)
  if (a === 'list') {
    var synced = null;
    if (user.role === 'admin') { try { synced = syncCatalog_(user, !!req.forceSync); } catch (e) { console.error('catalog sync: ' + e); } }
    return { policies: readPolicies_(), procedures: readProcs_(), synced: synced };
  }
  if (a === 'history') return readHistory_();
  if (a === 'get') { var g = getSop(String(req.code || '')); if (!g.ok) throw new Error(g.error); return g; }
  if (a === 'save') {
    need_(user, 'editor'); checkScope_(user, req.proc && req.proc.policy);
    if (req.originalCode) { try { var o = getSop(String(req.originalCode)); if (o.ok) checkScope_(user, o.data.policy); } catch (e) { if (/صلاحيتك/.test(e.message)) throw e; } }
    return { proc: saveProc_(req.proc, req.originalCode, user) };
  }
  if (a === 'users')      { need_(user, 'admin'); return usersList_(); }
  if (a === 'userSave')   { need_(user, 'admin'); return userSave_(req, user); }
  if (a === 'userDelete') { need_(user, 'admin'); return userDelete_(req, user); }
  if (a === 'userBulk')   { need_(user, 'admin'); return userBulk_(req, user); }
  if (a === 'delete') { need_(user, 'admin'); return deleteProc_(req.code, user); }
  if (a === 'applyCatalog') {
    need_(user, 'admin');
    var cat = JSON.parse(UrlFetchApp.fetch(CATALOG_URL + '?t=' + Date.now()).getContentText());
    return seed_(cat.policies, cat.procedures, user, req.overwrite !== false);
  }
  if (a === 'seed' || a === 'import') { need_(user, 'admin'); return seed_(req.policies, req.procedures, user, a === 'import'); }
  throw new Error('Unknown action: ' + a);
}

/* ================= auth (Google ID token, @sr.edu.sa only) ================= */
function auth_(token) {
  if (!token) throw new Error('يلزم تسجيل الدخول بحساب الجامعة');
  var cache = CacheService.getScriptCache(), key = 'tok_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)).slice(0, 40);
  var hit = cache.get(key); if (hit) return JSON.parse(hit);
  var r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('جلسة غير صالحة — أعد تسجيل الدخول');
  var t = JSON.parse(r.getContentText());
  if (CONFIG.GOOGLE_CLIENT_ID && t.aud !== CONFIG.GOOGLE_CLIENT_ID) throw new Error('رمز دخول لتطبيق آخر');
  var email = String(t.email || '').toLowerCase();
  if (t.email_verified !== 'true' && t.email_verified !== true) throw new Error('البريد غير موثّق');
  if (!email.endsWith('@' + CONFIG.ALLOWED_DOMAIN)) throw new Error('يُسمح فقط بحسابات @' + CONFIG.ALLOWED_DOMAIN);
  assertActive_(email);
  var rec = userRec_(email);
  var user = { email: email, name: rec.name || t.name || email, role: rec.role, scope: rec.scope || [] };
  cache.put(key, JSON.stringify(user), 300);
  return user;
}
function roleOf_(email) {
  var r = userRec_(email);
  return r.status === 'disabled' ? 'disabled' : r.role;
}
function assertActive_(email) {
  if (userRec_(email).status === 'disabled') throw new Error('تم إيقاف صلاحية دخولك إلى منصة الإجراءات — راجع مركز عمليات تقنية المعلومات itoc@sr.edu.sa');
}
function need_(user, role) {
  var rank = { disabled: -1, viewer: 0, signer: 0, editor: 1, admin: 2 };
  if ((rank[user.role] || 0) < rank[role]) throw new Error('لا تملك صلاحية تنفيذ هذا الإجراء');
}
function logAccess_(user) {
  var now = new Date(), tz = 'Asia/Riyadh';
  ss_().getSheetByName(SH.ACC).appendRow([user.email, user.name, Utilities.formatDate(now, tz, 'yyyy-MM-dd'), Utilities.formatDate(now, tz, 'HH:mm:ss'), 'ICTD Procedures']);
}

/* ================= read ================= */
function readProcs_() {
  var v = ss_().getSheetByName(SH.PROC).getDataRange().getValues(), out = [];
  for (var i = 1; i < v.length; i++) {
    try { var p = JSON.parse(v[i][16]); p.folderUrl = v[i][14]; p.pdfUrl = v[i][15]; out.push(p); } catch (e) { }
  }
  return out;
}
function readPolicies_() {
  var v = ss_().getSheetByName(SH.POL).getDataRange().getValues(), out = [];
  for (var i = 1; i < v.length; i++) out.push({ code: v[i][0], title: v[i][1], titleEn: v[i][2], version: String(v[i][3]), folderUrl: v[i][4] });
  return out;
}
function readHistory_() {
  var v = ss_().getSheetByName(SH.HIST).getDataRange().getValues(), out = [];
  for (var i = v.length - 1; i >= 1 && out.length < 500; i--) out.push({ at: v[i][0] instanceof Date ? v[i][0].toISOString() : v[i][0], user: v[i][1], action: v[i][2], code: v[i][3], version: v[i][4], pdfUrl: v[i][5] });
  return out;
}
function findRow_(sheet, code) {
  var v = sheet.getRange(1, 1, Math.max(sheet.getLastRow(), 1), 1).getValues();
  for (var i = 1; i < v.length; i++) if (v[i][0] === code) return i + 1;
  return -1;
}

/* ================= write ================= */
/** v2.5: owners[] (role, name, email, notes); older records keep owner / ownerName / ownerEmail. */
function ownersOf_(p) {
  if (Array.isArray(p.owners)) return p.owners;
  return (p.owner || p.ownerName || p.ownerEmail) ? [{ role: p.owner || '', name: p.ownerName || '', email: p.ownerEmail || '', notes: '' }] : [];
}
function normOwners_(p) {
  p.owners = ownersOf_(p).map(function (o) { return { role: clean_(o.role, 160), name: clean_(o.name, 160), email: norm_(o.email).slice(0, 120), notes: String(o.notes == null ? '' : o.notes).slice(0, 1000) }; })
    .filter(function (o) { return o.role || o.name || o.email || o.notes; });
  delete p.ownerName; delete p.ownerEmail;
  p.owner = p.owners.map(function (o) { return o.role || o.name; }).filter(String).join(' · ');
}
function saveProc_(p, originalCode, user, skipPdf) {
  validate_(p);
  normOwners_(p);
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = ss_().getSheetByName(SH.PROC);
    var row = findRow_(sh, originalCode || p.code);
    var other = findRow_(sh, p.code);
    if (other > 0 && other !== row) throw new Error('الرمز ' + p.code + ' مستخدم لإجراء آخر');
    // e-signatures: signatures are written only by the signing actions; a signed version is read-only
    p.signers = signersOf_(p).map(function (r) { return { role: clean_(r.role, 120), name: clean_(r.name, 160), email: norm_(r.email) }; });
    delete p.preparedBy; delete p.reviewer; delete p.approver; delete p.sig_mode;
    if (row > 0) {
      var ex = JSON.parse(sh.getRange(row, PROC_COLS.indexOf('DataJSON') + 1).getValue() || '{}');
      if (String(ex.version) === String(p.version) && (anySigned_(ex) || isFinal_(ex.code, String(ex.version))))
        throw new Error('هذا الإصدار موقّع (كليًا أو جزئيًا) ومقفل للتعديل — أنشئ إصدارًا جديدًا للتعديل');
    }
    p.updatedBy = user.email; p.updatedAt = new Date().toISOString();
    delete p.pdfUrl; delete p.folderUrl;
    var folder = policyFolder_(p.policy, p.policyTitle), pdfUrl = '';
    if (!skipPdf) pdfUrl = writePdf_(p, folder);
    var rec = [p.code, p.title, p.titleEn, p.policy, p.policyTitle, p.section, p.owner, p.status, p.version,
      (p.approvals || []).join(' ← '), p.sla, (p.steps || []).length, p.updatedBy, p.updatedAt, folder.getUrl(), pdfUrl, JSON.stringify(p)];
    if (row > 0) sh.getRange(row, 1, 1, rec.length).setValues([rec]); else sh.appendRow(rec);
    writeSteps_(originalCode || p.code, p);
    ss_().getSheetByName(SH.HIST).appendRow([p.updatedAt, user.email, row > 0 ? 'تعديل' : 'إنشاء', p.code, p.version, pdfUrl]);
    p.folderUrl = folder.getUrl(); p.pdfUrl = pdfUrl;
    return p;
  } finally { lock.releaseLock(); }
}
function validate_(p) {
  if (!p || !p.code || !p.title) throw new Error('رمز الإجراء وعنوانه مطلوبان');
  if (!/^[A-Z0-9-]+$/.test(p.code)) throw new Error('صيغة رمز الإجراء غير صحيحة');
  if (!/^\d+\.\d$/.test(String(p.version))) throw new Error('صيغة الإصدار غير صحيحة (مثال 1.0)');
}
function stepRows_(p) { return (p.steps || []).map(function (st, k) { return [p.code, k + 1, st.role || '', st.action || '', st.duration || '', st.output || '']; }); }
function stepsSheet_() {
  var s = ss_().getSheetByName(SH.STEPS);
  if (s.getLastColumn() < STEP_COLS.length) s.getRange(1, 1, 1, STEP_COLS.length).setValues([STEP_COLS]).setBackground('#501e8c').setFontColor('#ffffff').setFontWeight('bold');
  return s;
}
function writeSteps_(oldCode, p) {
  var s = stepsSheet_(), v = s.getDataRange().getValues();
  for (var i = v.length - 1; i >= 1; i--) if (v[i][0] === oldCode || v[i][0] === p.code) s.deleteRow(i + 1);
  var rows = stepRows_(p);
  if (rows.length) s.getRange(s.getLastRow() + 1, 1, rows.length, STEP_COLS.length).setValues(rows);
}
/** Rewrites the whole Steps sheet from the procedures register (used after bulk updates). */
function rebuildSteps_() {
  var s = stepsSheet_(), rows = [];
  readProcs_().forEach(function (p) { rows = rows.concat(stepRows_(p)); });
  if (s.getLastRow() > 1) s.getRange(2, 1, s.getLastRow() - 1, Math.max(s.getLastColumn(), STEP_COLS.length)).clearContent();
  if (rows.length) s.getRange(2, 1, rows.length, STEP_COLS.length).setValues(rows);
}
function deleteProc_(code, user) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = ss_().getSheetByName(SH.PROC), row = findRow_(sh, code);
    if (row < 0) throw new Error('الإجراء غير موجود');
    sh.deleteRow(row);
    var s = ss_().getSheetByName(SH.STEPS), v = s.getDataRange().getValues();
    for (var i = v.length - 1; i >= 1; i--) if (v[i][0] === code) s.deleteRow(i + 1);
    ss_().getSheetByName(SH.HIST).appendRow([new Date().toISOString(), user.email, 'حذف', code, '', '']);
    return {};
  } finally { lock.releaseLock(); }
}
function seed_(policies, procs, user, overwrite) {
  if (!Array.isArray(procs)) throw new Error('بيانات غير صالحة');
  var lock = LockService.getScriptLock(); lock.waitLock(30000);
  try {
    var ss = ss_();
    if (Array.isArray(policies) && policies.length) {
      var ps = ss.getSheetByName(SH.POL);
      if (ps.getLastRow() > 1) ps.getRange(2, 1, ps.getLastRow() - 1, 5).clearContent();
      ps.getRange(2, 1, policies.length, 5).setValues(policies.map(function (p) { return [p.code, p.title, p.titleEn, String(p.version), policyFolder_(p.code, p.title).getUrl()]; }));
    }
    var sh = ss.getSheetByName(SH.PROC), existing = {};
    sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), 1).getValues().forEach(function (r, i) { if (i) existing[r[0]] = i + 1; });
    var now = new Date().toISOString(), add = [], n = 0, skipped = [];
    procs.forEach(function (p) {
      if (existing[p.code] && !overwrite) return;
      if (existing[p.code]) {     // never overwrite a version that carries signatures or a final signed copy
        var ex = {}; try { ex = JSON.parse(sh.getRange(existing[p.code], PROC_COLS.indexOf('DataJSON') + 1).getValue() || '{}'); } catch (e) { }
        if (anySigned_(ex) || isFinal_(p.code, String(ex.version))) { skipped.push(p.code); return; }
      }
      normOwners_(p); p.updatedBy = user.email; p.updatedAt = now; delete p.pdfUrl; delete p.folderUrl;
      var rec = [p.code, p.title, p.titleEn, p.policy, p.policyTitle, p.section, p.owner, p.status, p.version, (p.approvals || []).join(' ← '), p.sla, (p.steps || []).length, p.updatedBy, now, policyFolder_(p.policy, p.policyTitle).getUrl(), '', JSON.stringify(p)];
      if (existing[p.code]) sh.getRange(existing[p.code], 1, 1, rec.length).setValues([rec]); else add.push(rec);
      n++;
    });
    if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, PROC_COLS.length).setValues(add);
    SpreadsheetApp.flush && SpreadsheetApp.flush();
    rebuildSteps_();
    ss.getSheetByName(SH.HIST).appendRow([now, user.email, (overwrite ? 'تحديث جماعي' : 'تهيئة الكتالوج') + ' (' + n + ')' + (skipped.length ? ' — تُركت الموقّعة: ' + skipped.join('، ') : ''), '', '', '']);
    return { count: n, skipped: skipped };
  } finally { lock.releaseLock(); }
}

/* ================= automatic catalogue sync (v2.7) =================
 * When an admin opens the platform (at most every 6 h, or on demand), procedures added to data/procedures.json
 * on GitHub are added to the sheet. Codes already synced once are never re-added, so a procedure deleted on purpose
 * stays deleted. Existing procedures are never overwritten here. */
function syncCatalog_(user, force) {
  var cache = CacheService.getScriptCache();
  if (!force && cache.get('catsync')) return null;
  cache.put('catsync', '1', 6 * 3600);
  var cat = JSON.parse(UrlFetchApp.fetch(CATALOG_URL + '?t=' + Date.now()).getContentText());
  if (!cat || !Array.isArray(cat.procedures)) return null;
  var props = PropertiesService.getScriptProperties(), raw = props.getProperty('CATALOG_SYNCED');
  var have = {}; readProcs_().forEach(function (p) { have[p.code] = 1; });
  var pols = {}; readPolicies_().forEach(function (p) { pols[p.code] = 1; });
  var done = raw ? JSON.parse(raw) : null, doneSet = {};
  if (done) done.forEach(function (c) { doneSet[c] = 1; });
  // first run: only procedures of policies the sheet does not have yet count as new
  var fresh = cat.procedures.filter(function (p) { return !have[p.code] && (done ? !doneSet[p.code] : !pols[p.policy]); });
  var newPols = cat.policies.filter(function (p) { return !pols[p.code]; });
  var res = null;
  if (fresh.length || newPols.length) {
    var allPols = readPolicies_().map(function (p) { return { code: p.code, title: p.title, titleEn: p.titleEn, version: p.version }; });
    newPols.forEach(function (p) { allPols.push(p); });
    res = seed_(allPols, fresh, user, false);
    res.policies = newPols.map(function (p) { return p.code; });
  }
  props.setProperty('CATALOG_SYNCED', JSON.stringify(cat.procedures.map(function (p) { return p.code; }).concat(done || []).filter(function (c, i, a) { return a.indexOf(c) === i; })));
  return res;
}

/* ================= Drive ================= */
function policyFolder_(code, title) {
  var name = (code === 'ALL' ? 'ICTD-GEN' : code) + ' — ' + (title || '');
  var it = root_().getFoldersByName(name);
  return it.hasNext() ? it.next() : root_().createFolder(name);
}
function writePdf_(p, folder) {
  var name = p.code + '_v' + p.version + '.pdf';
  var old = folder.getFilesByName(name); while (old.hasNext()) old.next().setTrashed(true);
  var blob = Utilities.newBlob(docHtml_(p), 'text/html', p.code + '.html').getAs('application/pdf').setName(name);
  return folder.createFile(blob).getUrl();
}
function logo_(file) {
  if (!CONFIG.ASSETS_BASE) return '';
  var c = CacheService.getScriptCache(), k = 'logo_' + file, hit = c.get(k);
  if (hit) return hit;
  try { var b = UrlFetchApp.fetch(CONFIG.ASSETS_BASE + file).getBlob(); var d = 'data:' + b.getContentType() + ';base64,' + Utilities.base64Encode(b.getBytes()); if (d.length < 95000) c.put(k, d, 21600); return d; } catch (e) { return ''; }
}
function e_(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function docHtml_(p) {
  // Drive copy saved on every edit — same structure as the page (SRU-FRM-SOP-01 v3.3)
  var sru = logo_('logo-sru.png'), ictd = logo_('logo-ictd.png'), itoc = logo_('logo-itoc.png');
  var img = function (src, alt, h) { return src ? '<img src="' + src + '" style="height:' + (h || 38) + 'px">' : '<b style="color:#501e8c">' + alt + '</b>'; };
  var arr = function (v) { return Array.isArray(v) ? v.filter(function (x) { return String(x || '').trim(); }) : (v ? [v] : []); };
  var ul = function (a) { a = arr(a); return a.length ? a.map(function (x) { return '- ' + e_(x); }).join('<br>') : '—'; };
  var ol = function (a) { a = arr(a); return a.length ? a.map(function (x, i) { return (i + 1) + '. ' + e_(x); }).join('<br>') : '—'; };
  var H = function (n, ar, en) { return '<div style="background:#501e8c;color:#fff;padding:5px 10px;margin:12px 0 6px;font-size:12.5px;border-radius:3px"><b>' + (n ? n + '. ' : '') + ar + '</b> <span style="float:left;font-size:10px">' + en + '</span></div>'; };
  var th = 'style="background:#f6f2fb;color:#3a1464;text-align:right;width:17%"';
  var grid = function (rows, cols, num) {
    rows = rows || []; if (!rows.length) return '<p>—</p>';
    return '<table><tr>' + (num ? '<th style="width:24px">#</th>' : '') + cols.map(function (c) { return '<th>' + c[1] + '</th>'; }).join('') + '</tr>' +
      rows.map(function (r, i) { return '<tr>' + (num ? '<td style="text-align:center;font-weight:bold;color:#501e8c">' + (i + 1) + '</td>' : '') + cols.map(function (c) { return '<td>' + (e_(r[c[0]]) || '—') + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>';
  };
  var owners = ownersOf_(p);
  var appr = p.approvalRows || (p.approvals || []).map(function (a, i) { return { level: String(i + 1), role: a, when: '', duration: '' }; });
  var esc = p.escalations || (p.escalation ? [{ level: '1', condition: '', to: '', action: p.escalation }] : []);
  var steps = (p.steps || []).map(function (s) { return { action: s.action, role: s.role, duration: s.duration || '', output: s.output || '' }; });
  var td = 'border:1px solid #dcd3ea;padding:5px 7px;vertical-align:top;text-align:right';
  return '<html dir="rtl"><head><meta charset="utf-8"><style>body{font-family:Arial,Tahoma;font-size:11px;color:#241436;margin:22px}table{width:100%;border-collapse:collapse;margin:3px 0}td,th{' + td + '}th{background:#f0ebf8;color:#3a1464}</style></head><body>' +
    '<table style="border:0"><tr><td style="border:0">' + img(sru, 'جامعة سليمان الراجحي') + '</td><td style="border:0;text-align:center;color:#6b5a80;font-size:10px">' + e_(p.code) + ' · الإصدار ' + e_(p.version) + '<br>' + e_(p.title) + '</td><td style="border:0;text-align:left">' + img(ictd, 'ICTD') + '</td></tr></table>' +
    '<h2 style="margin:8px 0 0;font-size:18px">' + e_(p.title) + '</h2><div dir="ltr" style="text-align:right;color:#6b5a80">' + e_(p.titleEn) + '</div><div style="border-top:3px solid #501e8c;margin:6px 0 8px"></div>' +
    '<table><tr><th ' + th + '>رقم الإجراء</th><td dir="ltr">' + e_(p.code) + '</td><th ' + th + '>الإصدار</th><td>' + e_(p.version) + '</td></tr>' +
    '<tr><th ' + th + '>الإدارة / الوحدة</th><td>' + e_(p.unit || '') + '</td><th ' + th + '>الحالة</th><td>' + e_(p.status) + '</td></tr>' +
    '<tr><th ' + th + '>فئة الخدمة</th><td>' + e_(p.category || '—') + '</td><th ' + th + '>التصنيف</th><td>' + e_(p.classification || 'داخلي') + '</td></tr>' +
    '<tr><th ' + th + '>السياسة المرجعية</th><td>' + e_(p.policy === 'ALL' ? 'جميع السياسات' : p.policy) + ' — ' + e_(p.policyTitle) + '</td><th ' + th + '>البند</th><td>' + e_(p.section) + '</td></tr></table>' +
    H(1, 'الغرض', 'Purpose') + '<p>' + e_(p.purpose) + '</p>' +
    H(2, 'النطاق', 'Scope') + '<table><tr><th>يشمل</th><th>خارج النطاق</th></tr><tr><td style="width:50%">' + ul(p.scopeIn || p.scope) + '</td><td>' + ul(p.scopeOut) + '</td></tr></table>' +
    H(3, owners.length > 1 ? 'ملّاك الإجراء' : 'مالك الإجراء', owners.length > 1 ? 'Owners' : 'Owner') + grid(owners, [['role', 'الدور / الصفة'], ['name', 'الاسم'], ['email', 'البريد'], ['notes', 'ملاحظات']]) +
    H(4, 'قناة الطلب والمتطلبات المسبقة', 'Request Channel &amp; Prerequisites') + '<table><tr><th ' + th + '>قناة الطلب</th><td>' + e_(p.channel) + '</td></tr><tr><th ' + th + '>المتطلبات المسبقة</th><td>' + ol(p.prerequisites) + '</td></tr></table>' +
    H(5, 'الموافقات المطلوبة', 'Required Approvals') + grid(appr, [['level', 'المستوى'], ['role', 'الجهة / الدور المعتمِد'], ['when', 'متى تُطلب'], ['duration', 'مدة الموافقة']]) +
    H(6, 'خطوات التنفيذ', 'Procedure Steps') + grid(steps, [['action', 'وصف الخطوة'], ['role', 'الدور المسؤول'], ['duration', 'المدة'], ['output', 'المخرج / السجل']], true) +
    H(7, 'زمن الإنجاز والتصعيد', 'Target Time &amp; Escalation') + '<table><tr><th ' + th + '>الزمن المستهدف</th><td>' + e_(p.target || p.sla) + '</td><th ' + th + '>الأولوية</th><td>' + e_(p.priority || '') + '</td></tr><tr><th ' + th + '>بدء احتساب الوقت</th><td colspan="3">' + e_(p.timerStart || '') + '</td></tr></table>' +
    grid(esc, [['level', 'المستوى'], ['condition', 'شرط التصعيد'], ['to', 'يُصعَّد إلى'], ['action', 'الإجراء المتوقع']]) +
    H(8, 'التحقق وأدلة الإغلاق', 'Verification &amp; Closure Evidence') + '<table><tr><th>طريقة التحقق</th><th>أدلة الإغلاق</th></tr><tr><td style="width:50%">' + ul(p.verification) + (arr(p.kpis).length ? '<br><b>مؤشرات الأداء والجودة:</b><br>' + ul(p.kpis) : '') + '</td><td>' + ul(p.closureEvidence || p.closure) + '</td></tr></table>' +
    H(9, 'الاستثناءات', 'Exceptions') + '<p>' + ul(p.exceptions) + '</p>' +
    H(10, 'المراجع', 'References') + '<p>' + ul(p.references) + '</p>' +
    H('', 'ضبط الوثيقة والاعتماد', 'Document Control &amp; Approval') + '<table><tr><th ' + th + '>تاريخ السريان</th><td>' + (e_(p.effectiveDate) || '—') + '</td><th ' + th + '>تاريخ المراجعة القادمة</th><td>' + (e_(p.reviewDate) || '—') + '</td></tr></table>' +
    '<table><tr>' + signersOf_(p).map(function (a) {
      var g = a.sig; return '<td style="text-align:center;width:' + Math.floor(100 / Math.max(1, signersOf_(p).length)) + '%"><b style="color:#3a1464">' + e_(a.role) + '</b><br>' + e_(a.name) + '<br><br>' +
        (g ? '<span style="color:#1d7a46;font-weight:bold">✔ موقّع إلكترونيًا</span><br>' + e_(g.signerName) + '<br><small dir="ltr">' + e_(g.at) + '</small>' : '<span style="color:#6b5a80">التوقيع / التاريخ</span>') + '</td>'; }).join('') + '</tr></table>' +
    H('', 'سجل التعديلات', 'Revision History') + grid(p.revisions || [], [['version', 'الإصدار'], ['date', 'التاريخ'], ['desc', 'وصف التعديل'], ['by', 'بواسطة']]) +
    '<table style="border:0;margin-top:10px"><tr><td style="border:0;font-size:9px;color:#6b5a80" dir="ltr">' + e_(p.code) + ' · ' + e_(p.classification || 'داخلي') + ' · الإصدار ' + e_(p.version) + '</td><td style="border:0;font-size:9px;color:#6b5a80;text-align:center">نموذج SRU-FRM-SOP-01 · إصدار النموذج 3.3 · ICTD Procedures v' + APP_VERSION + '</td><td style="border:0;text-align:left">' + img(itoc, 'ITOC', 24) + '</td></tr></table></body></html>';
}

/* Optional: generate PDFs for every procedure (run manually after seeding; resumes if it times out) */
function generateAllPdfs() {
  var sh = ss_().getSheetByName(SH.PROC), v = sh.getDataRange().getValues(), t0 = Date.now();
  for (var i = 1; i < v.length; i++) {
    if (v[i][15]) continue;
    if (Date.now() - t0 > 300000) { Logger.log('Stopped at row ' + (i + 1) + ' — run again to continue'); return; }
    var p = JSON.parse(v[i][16]);
    sh.getRange(i + 1, 16).setValue(writePdf_(p, policyFolder_(p.policy, p.policyTitle)));
  }
  Logger.log('All PDFs generated');
}
