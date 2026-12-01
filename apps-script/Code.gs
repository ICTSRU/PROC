/**
 * ICTD Procedures Platform — Apps Script back-end
 * Google Sheet «سجل الإجراءات - ICTD» + Google Drive folder «ICTD Procedures»
 * Version: see APP_VERSION
 */
var APP_VERSION = '1.7';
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
var PROC_COLS = ['Code','Title','TitleEn','PolicyCode','PolicyTitle','Section','Owner','Status','Version','Approvals','SLA','StepsCount','UpdatedBy','UpdatedAt','FolderUrl','PdfUrl','DataJSON'];

/* ================= one-time setup (run from the editor) ================= */
function setup() {
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('SHEET_ID') && CONFIG.SHEET_ID) props.setProperty('SHEET_ID', CONFIG.SHEET_ID);
  if (!props.getProperty('ROOT_ID') && CONFIG.ROOT_ID) props.setProperty('ROOT_ID', CONFIG.ROOT_ID);
  var ss = props.getProperty('SHEET_ID') ? SpreadsheetApp.openById(props.getProperty('SHEET_ID')) : SpreadsheetApp.create(CONFIG.SHEET_NAME);
  props.setProperty('SHEET_ID', ss.getId());
  ensureSheet_(ss, SH.PROC, PROC_COLS);
  ensureSheet_(ss, SH.STEPS, ['Code','StepNo','Role','Action']);
  ensureSheet_(ss, SH.POL, ['Code','Title','TitleEn','Version','FolderUrl']);
  ensureSheet_(ss, SH.HIST, ['At','User','Action','Code','Version','PdfUrl']);
  ensureSheet_(ss, SH.ACC, ['Email','Name','Date','Time','Platform']);
  var u = ensureSheet_(ss, SH.USERS, ['Email','Role','Name']);
  if (u.getLastRow() < 2) CONFIG.ADMINS.forEach(function (e) { u.appendRow([e, 'admin', '']); });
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
  var name = email.split('@')[0];
  try { var v = ss_().getSheetByName(SH.USERS).getDataRange().getValues(); for (var i = 1; i < v.length; i++) if (String(v[i][0]).toLowerCase() === email && v[i][2]) name = v[i][2]; } catch (e) { }
  return { email: email, name: name, role: roleOf_(email) };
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
  if (a === 'list') return { policies: readPolicies_(), procedures: readProcs_() };
  if (a === 'history') return readHistory_();
  if (a === 'get') { var g = getSop(String(req.code || '')); if (!g.ok) throw new Error(g.error); return g; }
  if (a === 'save') { need_(user, 'editor'); return { proc: saveProc_(req.proc, req.originalCode, user) }; }
  if (a === 'delete') { need_(user, 'admin'); return deleteProc_(req.code, user); }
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
  var user = { email: email, name: t.name || email, role: roleOf_(email) };
  cache.put(key, JSON.stringify(user), 300);
  return user;
}
function roleOf_(email) {
  if (CONFIG.ADMINS.map(function (x) { return x.toLowerCase(); }).indexOf(email) >= 0) return 'admin';
  var v = ss_().getSheetByName(SH.USERS).getDataRange().getValues();
  for (var i = 1; i < v.length; i++) if (String(v[i][0]).toLowerCase() === email) return String(v[i][1] || 'viewer');
  return 'viewer';
}
function need_(user, role) {
  var rank = { viewer: 0, editor: 1, admin: 2 };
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
function saveProc_(p, originalCode, user, skipPdf) {
  validate_(p);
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
function writeSteps_(oldCode, p) {
  var s = ss_().getSheetByName(SH.STEPS), v = s.getDataRange().getValues();
  for (var i = v.length - 1; i >= 1; i--) if (v[i][0] === oldCode || v[i][0] === p.code) s.deleteRow(i + 1);
  var rows = (p.steps || []).map(function (st, k) { return [p.code, k + 1, st.role, st.action]; });
  if (rows.length) s.getRange(s.getLastRow() + 1, 1, rows.length, 4).setValues(rows);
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
    var now = new Date().toISOString(), add = [], steps = [], n = 0;
    procs.forEach(function (p) {
      if (existing[p.code] && !overwrite) return;
      p.updatedBy = user.email; p.updatedAt = now; delete p.pdfUrl; delete p.folderUrl;
      var rec = [p.code, p.title, p.titleEn, p.policy, p.policyTitle, p.section, p.owner, p.status, p.version, (p.approvals || []).join(' ← '), p.sla, (p.steps || []).length, p.updatedBy, now, policyFolder_(p.policy, p.policyTitle).getUrl(), '', JSON.stringify(p)];
      if (existing[p.code]) sh.getRange(existing[p.code], 1, 1, rec.length).setValues([rec]); else add.push(rec);
      (p.steps || []).forEach(function (st, k) { steps.push([p.code, k + 1, st.role, st.action]); });
      n++;
    });
    if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, PROC_COLS.length).setValues(add);
    var st = ss.getSheetByName(SH.STEPS);
    if (overwrite && st.getLastRow() > 1) st.getRange(2, 1, st.getLastRow() - 1, 4).clearContent();
    if (steps.length) st.getRange(st.getLastRow() + 1, 1, steps.length, 4).setValues(steps);
    ss.getSheetByName(SH.HIST).appendRow([now, user.email, overwrite ? 'استيراد' : 'تهيئة الكتالوج', '', '', '']);
    return { count: n };
  } finally { lock.releaseLock(); }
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
  var sru = logo_('logo-sru.png'), ictd = logo_('logo-ictd.png');
  var img = function (src, alt) { return src ? '<img src="' + src + '" style="height:40px">' : '<b style="color:#501e8c">' + alt + '</b>'; };
  var h4 = function (t) { var m = String(t).match(/^(\d+)\.\s*(.*)$/); return '<h4 style="color:#3a1464;border-bottom:1px solid #d9d0e8;padding:0 0 4px;margin:14px 0 6px;font-size:13px">' + (m ? '<span style="display:inline-block;width:20px;height:20px;line-height:20px;text-align:center;border-radius:10px;background:#501e8c;color:#fff;font-size:11px;margin-left:6px">' + m[1] + '</span>' + m[2] : t) + '</h4>'; };
  var steps = (p.steps || []).map(function (s, i) { return '<tr><td style="text-align:center;font-weight:bold;color:#501e8c">' + (i + 1) + '</td><td><b>' + e_(s.role) + '</b></td><td>' + e_(s.action) + '</td></tr>'; }).join('');
  var td = 'border:1px solid #d9d0e8;padding:5px 7px;vertical-align:top';
  return '<html dir="rtl"><head><meta charset="utf-8"><style>body{font-family:Arial,Tahoma;font-size:11.5px;color:#241436;margin:24px}table{width:100%;border-collapse:collapse}td,th{' + td + '}th{background:#f0ebf8;color:#3a1464;text-align:right}</style></head><body>' +
    '<table style="border:0"><tr><td style="border:0;text-align:right">' + img(sru, 'جامعة سليمان الراجحي') + '</td><td style="border:0;text-align:center;color:#501e8c;font-weight:bold">الإدارة التنفيذية للاتصالات وتقنية المعلومات<br>إجراء تشغيلي · Procedure</td><td style="border:0;text-align:left">' + img(ictd, 'ICTD') + '</td></tr></table>' +
    '<div style="border-top:3px solid #501e8c;margin:6px 0 10px"></div>' +
    '<div style="color:#0a6eaa;font-weight:bold">إجراء تشغيلي · Procedure</div><h2 style="margin:2px 0;color:#3a1464">' + e_(p.title) + '</h2><div dir="ltr" style="text-align:right;color:#6b5a80">' + e_(p.titleEn) + '</div>' +
    '<table style="margin-top:8px"><tr><th>رمز الإجراء</th><td dir="ltr">' + e_(p.code) + '</td><th>الإصدار</th><td dir="ltr">v' + e_(p.version) + '</td><th>الحالة</th><td>' + e_(p.status) + '</td></tr>' +
    '<tr><th>السياسة المرجعية</th><td colspan="3">' + e_(p.policy === 'ALL' ? 'جميع السياسات' : p.policy) + ' — ' + e_(p.policyTitle) + '</td><th>البند</th><td>' + e_(p.section) + '</td></tr>' +
    '<tr><th>تاريخ السريان</th><td>' + e_(p.effectiveDate || '—') + '</td><th>المراجعة القادمة</th><td>' + e_(p.reviewDate || '—') + '</td><th>المالك</th><td>' + e_(p.owner) + '</td></tr></table>' +
    h4('1. الغرض') + '<p>' + e_(p.purpose) + '</p>' + h4('2. النطاق') + '<p>' + e_(p.scope) + '</p>' +
    h4('3. المالك وقناة الطلب') + '<p><b>مالك الإجراء:</b> ' + e_(p.owner) + '<br><b>قناة تقديم الطلب:</b> ' + e_(p.channel) + '</p>' +
    h4('4. الموافقات المطلوبة') + '<p>' + ((p.approvals || []).length ? (p.approvals || []).map(e_).join(' ← ') : 'لا تتطلب موافقات خاصة.') + '</p>' +
    h4('5. خطوات الإجراء') + '<table><tr><th style="width:30px">#</th><th style="width:28%">المسؤول</th><th>الإجراء</th></tr>' + steps + '</table>' +
    h4('6. المدة المستهدفة والتصعيد') + '<p><b>المدة المستهدفة:</b> ' + e_(p.sla) + '<br><b>التصعيد:</b> ' + e_(p.escalation) + '</p>' +
    h4('7. التحقق والإغلاق') + '<p>' + e_(p.closure) + '</p>' +
    h4('8. السجلات والنماذج') + '<p>' + ((p.records || []).length ? (p.records || []).map(e_).join('، ') : 'تذكرة مكتب الخدمة.') + '</p>' +
    h4('9. مؤشر قياس الأداء') + '<p>' + e_(p.kpi) + '</p>' + (p.notes ? h4('ملاحظات') + '<p>' + e_(p.notes) + '</p>' : '') +
    h4('10. اعتماد الوثيقة') + '<table><tr><th>المرحلة</th><th>الاسم</th><th>التوقيع الإلكتروني</th></tr>' + signersOf_(p).map(function (a) {
      var g = a.sig; return '<tr><td><b>' + e_(a.role) + '</b></td><td>' + e_(a.name) + '</td><td style="height:40px">' + (g ? '<span style="color:#1d7a46;font-weight:bold">✔ موقّع إلكترونيًا</span> — ' + e_(g.signerName) + '<br><small dir="ltr">' + e_(g.at) + '</small>' : '<span style="color:#6b5a80">بانتظار التوقيع' + (a.email ? ' — ' + e_(a.email) : '') + '</span>') + '</td></tr>'; }).join('') + '</table>' +
    '<p style="color:#6b5a80;font-size:10px;margin-top:14px" dir="ltr">' + e_(p.code) + ' · v' + e_(p.version) + ' · ' + e_(p.updatedBy) + ' · ' + e_(p.updatedAt) + ' · ICTD Procedures Platform v' + APP_VERSION + '</p></body></html>';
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
