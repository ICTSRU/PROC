/**
 * ICTD Procedures Platform — AI electronic forms (AI-F01 … AI-F07) + AI systems register (AI-REG)   (v2.6)
 * Policy: «سياسة استخدام الذكاء الاصطناعي في التعليم» (SRU-AI) — procedures SRU-AI-PR01 … PR13
 *
 *  Sheet «AI_Forms» : one row per submission (ID, Form, Title, Status, SystemID, SubmittedBy, …, DataJSON)
 *  Sheet «AI_REG»   : one row per AI system (SystemID, Name, Vendor, Owner, Risk, Status, reviews, cases …)
 *
 *  How the forms feed the register:
 *   • AI-F01 approved / approved with conditions → a new AI_REG row (or the linked system is updated)
 *   • AI-F02 completed → last fairness review + next review date; «تحيز جوهري» suspends the system
 *   • AI-F03 … AI-F07 linked to a system → open / total case counts on that system's row
 */
var SH_FORMS = 'AI_Forms', SH_REG = 'AI_REG';
var FORM_COLS = ['ID', 'Form', 'Title', 'Status', 'SystemID', 'SubmittedBy', 'SubmittedAt', 'DueDate', 'UpdatedBy', 'UpdatedAt', 'Decision', 'DataJSON'];
var REG_COLS = ['SystemID', 'Name', 'Vendor', 'OwnerUnit', 'OwnerEmail', 'Purpose', 'Users', 'DataTypes', 'Hosting', 'Risk', 'Status',
                'ApprovalRef', 'ApprovedAt', 'Conditions', 'LastFairnessReview', 'NextReview', 'OpenCases', 'TotalCases', 'UpdatedBy', 'UpdatedAt', 'DataJSON'];
var AI_FORMS = {
  'AI-F01': { title: 'طلب إدخال نظام ذكاء اصطناعي', proc: 'SRU-AI-PR01', days: 28, committee: false, req: ['sysName', 'vendor', 'unit', 'ownerEmail', 'purpose', 'domain', 'hosting', 'automatedDecision'],
              finals: ['معتمد', 'معتمد مشروط', 'مرفوض'] },
  'AI-F02': { title: 'قائمة تحقق الشفافية والعدالة', proc: 'SRU-AI-PR06', days: 14, committee: true, req: ['systemId', 'reviewType', 'result', 'reviewDate'],
              finals: ['مكتمل'] },
  'AI-F03': { title: 'طلب الوصول إلى البيانات أو تصحيحها أو حذفها', proc: 'SRU-AI-PR03', days: 21, committee: false, req: ['requestType', 'requesterType', 'details'],
              finals: ['منفّذ', 'مرفوض'] },
  'AI-F04': { title: 'طلب تفسير قرار آلي أو مراجعته', proc: 'SRU-AI-PR07', days: 14, committee: false, req: ['decisionDesc', 'decisionDate', 'requestType', 'reasons'],
              finals: ['تم التفسير', 'عُدّل القرار', 'أُكّد القرار'] },
  'AI-F05': { title: 'المراجعة الأخلاقية للبحث', proc: 'SRU-AI-PR09', days: 21, committee: false, req: ['projectTitle', 'pi', 'college', 'tools', 'dataSource', 'personalData', 'deidentification', 'consent'],
              finals: ['موافقة', 'موافقة مشروطة', 'مرفوض'] },
  'AI-F06': { title: 'ملف مخالفة', proc: 'SRU-AI-PR11', days: 22, committee: true, req: ['violatorEmail', 'violatorType', 'incidentDate', 'description', 'severity'],
              finals: ['مغلق — تحذير وورشة', 'مغلق — تعليق مؤقت', 'مغلق — إيقاف نهائي', 'مغلق — إحالة قانونية', 'مغلق — لا مخالفة'] },
  'AI-F07': { title: 'طلب الاستئناف', proc: 'SRU-AI-PR12', days: 30, committee: false, req: ['refId', 'decisionType', 'decisionDate', 'reasons'],
              finals: ['أُيّد القرار', 'عُدّل القرار', 'أُلغي القرار'] }
};
var OPEN_STATUSES = ['جديد', 'قيد الدراسة', 'بانتظار استيفاء'];
var REG_STATUSES = ['معتمد', 'معتمد مشروط', 'موقوف', 'متقاعد'];

function aiSheets_() {
  var ss = ss_();
  return { f: ensureSheet_(ss, SH_FORMS, FORM_COLS), r: ensureSheet_(ss, SH_REG, REG_COLS) };
}
function rows_(sh, cols) {
  var n = sh.getLastRow(); if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, cols.length).getValues().map(function (r, i) {
    var o = { _row: i + 2 }; cols.forEach(function (c, k) { o[c] = r[k] instanceof Date ? Utilities.formatDate(r[k], 'Asia/Riyadh', 'yyyy-MM-dd') : r[k]; }); return o;
  });
}
function safe_(v) { v = v == null ? '' : String(v); return /^[=+\-@]/.test(v) ? "'" + v : v; }
function ymd_(d) { return Utilities.formatDate(d || new Date(), 'Asia/Riyadh', 'yyyy-MM-dd'); }
function addDays_(s, n) { var d = s ? new Date(s + 'T12:00:00') : new Date(); d.setDate(d.getDate() + n); return ymd_(d); }
function isCommittee_(user) { return user.role === 'admin' || user.role === 'editor'; }
function cleanData_(d) {
  var out = {};
  Object.keys(d || {}).slice(0, 60).forEach(function (k) {
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,40}$/.test(k)) return;
    var v = d[k];
    out[k] = Array.isArray(v) ? v.slice(0, 20).map(function (x) { return String(x).slice(0, 200); }) : String(v == null ? '' : v).slice(0, 4000);
  });
  return out;
}
function formRecord_(r) {
  var d = {}; try { d = JSON.parse(r.DataJSON || '{}'); } catch (e) { }
  return { id: r.ID, form: r.Form, title: r.Title, status: r.Status, systemId: r.SystemID, by: r.SubmittedBy, at: r.SubmittedAt,
           due: r.DueDate, updatedBy: r.UpdatedBy, updatedAt: r.UpdatedAt, decision: r.Decision, data: d.data || {}, admin: d.admin || {}, log: d.log || [] };
}
function regRecord_(r) {
  var x = {}; REG_COLS.forEach(function (c) { if (c !== 'DataJSON') x[c] = r[c]; });
  try { x.extra = JSON.parse(r.DataJSON || '{}'); } catch (e) { x.extra = {}; }
  return x;
}
function nextId_(rows, prefix, key, pad) {
  var max = 0; rows.forEach(function (r) { var m = String(r[key] || '').match(/(\d+)$/); if (String(r[key]).indexOf(prefix) === 0 && m) max = Math.max(max, +m[1]); });
  return prefix + String(max + 1).padStart(pad, '0');
}
function notify_(to, subject, html) {
  try {
    to = (Array.isArray(to) ? to : [to]).filter(function (e) { return /@sr\.edu\.sa$/i.test(String(e || '')); });
    if (!to.length) return;
    MailApp.sendEmail({ to: to.join(','), subject: subject, name: APP_NAME + ' — ITOC',
      htmlBody: '<div dir="rtl" style="font-family:Tahoma,Arial;color:#241436;max-width:640px">' + html +
        '<p style="margin-top:16px"><a href="' + ScriptApp.getService().getUrl() + '?page=aiforms" style="background:#501e8c;color:#fff;padding:8px 18px;border-radius:6px;text-decoration:none">فتح النماذج الإلكترونية</a></p>' +
        '<p style="font-size:12px;color:#6b5a80">' + APP_NAME + ' — مركز عمليات تقنية المعلومات (ITOC) · جامعة سليمان الراجحي</p></div>' });
  } catch (e) { console.error('notify failed: ' + e); }
}
function committeeEmails_() {
  var list = CONFIG.ADMINS.slice();
  try { usersRows_().forEach(function (u) { if ((u.role === 'admin' || u.role === 'editor') && u.status !== 'disabled') list.push(u.email); }); } catch (e) { }
  return list.filter(function (e, i, a) { return a.indexOf(e) === i; });
}

/* ================= router (called from route_ in Code.gs) ================= */
function aiRoute_(a, req, user) {
  if (a === 'aiMeta')      return { forms: AI_FORMS, regStatuses: REG_STATUSES, open: OPEN_STATUSES, committee: isCommittee_(user) };
  if (a === 'aiSubmit')    return aiSubmit_(req, user);
  if (a === 'aiList')      return aiList_(req, user);
  if (a === 'aiGet')       return aiGet_(req, user);
  if (a === 'aiUpdate')    { if (!isCommittee_(user)) throw new Error('تحديث الطلبات متاح للجنة المتابعة (المحرّرون والمشرفون) فقط'); return aiUpdate_(req, user); }
  if (a === 'aiRegList')   return aiRegList_(user);
  if (a === 'aiRegSave')   { need_(user, 'admin'); return aiRegSave_(req, user); }
  throw new Error('إجراء غير معروف: ' + a);
}

function aiSubmit_(req, user) {
  var f = AI_FORMS[req.form]; if (!f) throw new Error('نموذج غير معروف');
  if (f.committee && !isCommittee_(user)) throw new Error('هذا النموذج تعبّئه لجنة المتابعة فقط');
  var data = cleanData_(req.data);
  var miss = f.req.filter(function (k) { var v = data[k]; return !(Array.isArray(v) ? v.length : String(v || '').trim()); });
  if (miss.length) throw new Error('حقول مطلوبة ناقصة: ' + miss.join('، '));
  if (data.ownerEmail && !/^[^@\s]+@sr\.edu\.sa$/i.test(data.ownerEmail)) throw new Error('بريد مالك النظام يجب أن يكون حسابًا جامعيًا @sr.edu.sa');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var S = aiSheets_(), rows = rows_(S.f, FORM_COLS), now = new Date(), yr = String(ymd_(now)).slice(0, 4);
    var sysId = String(data.systemId || '').trim();
    if (sysId && !rows_(S.r, REG_COLS).some(function (r) { return r.SystemID === sysId; })) sysId = '';
    var id = nextId_(rows, req.form + '-' + yr + '-', 'ID', 4);
    var title = data.sysName || data.projectTitle || data.decisionDesc || data.refId || data.violatorEmail || data.requestType || f.title;
    var payload = { data: data, admin: {}, log: [{ at: now.toISOString(), by: user.email, action: 'تقديم النموذج', note: '' }] };
    var due = f.days ? addDays_(ymd_(now), f.days) : '';
    S.f.appendRow([id, req.form, safe_(String(title).slice(0, 150)), 'جديد', sysId, user.email, ymd_(now), due, user.email, now.toISOString(), '', JSON.stringify(payload)].map(function (v, i) { return i === 11 ? v : safe_(v); }));
    if (sysId) regRecount_(S, sysId);
    try { ss_().getSheetByName(SH.HIST).appendRow([now, user.email, 'تقديم ' + req.form, id, '', '']); } catch (e) { }
    notify_(committeeEmails_(), 'نموذج جديد: ' + id + ' — ' + f.title,
      '<p>وصل نموذج جديد <b>' + id + '</b> «' + f.title + '» من <span dir="ltr">' + user.email + '</span>.</p><p>الإجراء المرجعي: ' + f.proc + ' · الموعد المستهدف: ' + (due || '—') + '</p>');
    notify_([user.email], 'تم استلام طلبك ' + id, '<p>استلمنا طلبك <b>' + id + '</b> «' + f.title + '». سيصلك إشعار عند تحديث حالته.</p>');
    return { id: id, due: due };
  } finally { lock.releaseLock(); }
}

function aiList_(req, user) {
  var S = aiSheets_(), all = rows_(S.f, FORM_COLS).map(formRecord_), com = isCommittee_(user);
  var list = com ? all : all.filter(function (x) { return x.by === user.email || (x.form === 'AI-F06' ? false : x.data.ownerEmail === user.email); });
  var today = ymd_();
  list.forEach(function (x) { x.overdue = OPEN_STATUSES.indexOf(x.status) >= 0 && x.due && x.due < today; delete x.log; if (!com) delete x.admin; });
  list.sort(function (a, b) { return a.id < b.id ? 1 : -1; });
  var stats = {}; Object.keys(AI_FORMS).forEach(function (k) { stats[k] = { total: 0, open: 0, overdue: 0 }; });
  list.forEach(function (x) { var s = stats[x.form]; if (!s) return; s.total++; if (OPEN_STATUSES.indexOf(x.status) >= 0) s.open++; if (x.overdue) s.overdue++; });
  return { items: list, stats: stats, committee: com };
}

function aiGet_(req, user) {
  var S = aiSheets_(), r = rows_(S.f, FORM_COLS).filter(function (x) { return x.ID === req.id; })[0];
  if (!r) throw new Error('الطلب غير موجود');
  var x = formRecord_(r);
  if (!isCommittee_(user) && x.by !== user.email && x.data.ownerEmail !== user.email) throw new Error('لا تملك صلاحية عرض هذا الطلب');
  if (!isCommittee_(user)) { delete x.admin; x.log = x.log.filter(function (l) { return !l.internal; }); }
  return x;
}

function aiUpdate_(req, user) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var S = aiSheets_(), r = rows_(S.f, FORM_COLS).filter(function (x) { return x.ID === req.id; })[0];
    if (!r) throw new Error('الطلب غير موجود');
    var f = AI_FORMS[r.Form], x = formRecord_(r), status = String(req.status || x.status);
    if (OPEN_STATUSES.indexOf(status) < 0 && f.finals.indexOf(status) < 0) throw new Error('حالة غير صالحة لهذا النموذج');
    var admin = cleanData_(Object.assign({}, x.admin, req.admin || {}));
    var now = new Date(), sysId = String(req.systemId != null ? req.systemId : x.systemId || '');
    var log = x.log.concat([{ at: now.toISOString(), by: user.email, action: status !== x.status ? 'تغيير الحالة إلى «' + status + '»' : 'تحديث', note: String(req.note || '').slice(0, 1000), internal: !!req.internal }]);
    var regMsg = '';
    // ---- feed AI-REG ----
    if (r.Form === 'AI-F01' && (status === 'معتمد' || status === 'معتمد مشروط')) { sysId = regUpsertFromF01_(S, x, admin, status, user, sysId); regMsg = 'قُيّد النظام في AI-REG برقم ' + sysId; }
    if (r.Form === 'AI-F02' && status === 'مكتمل' && sysId) { regFairness_(S, sysId, x.data, user); regMsg = 'حُدّث تاريخ مراجعة العدالة في AI-REG'; }
    var decision = f.finals.indexOf(status) >= 0 ? status : '';
    var row = [r.ID, r.Form, r.Title, status, sysId, r.SubmittedBy, r.SubmittedAt, r.DueDate, user.email, now.toISOString(), decision,
               JSON.stringify({ data: x.data, admin: admin, log: log })];
    S.f.getRange(r._row, 1, 1, FORM_COLS.length).setValues([row.map(function (v, i) { return i === 11 ? v : safe_(v); })]);
    if (sysId) regRecount_(S, sysId);
    if (x.systemId && x.systemId !== sysId) regRecount_(S, x.systemId);
    if (status !== x.status && !req.internal)
      notify_([r.SubmittedBy], 'تحديث طلبك ' + r.ID + ': ' + status,
        '<p>تغيّرت حالة طلبك <b>' + r.ID + '</b> «' + f.title + '» إلى <b>' + status + '</b>.</p>' + (req.note ? '<p>ملاحظة اللجنة: ' + String(req.note).replace(/</g, '&lt;') + '</p>' : '') +
        (decision && ['AI-F03', 'AI-F04', 'AI-F06'].indexOf(r.Form) >= 0 ? '<p>يحق لك الاستئناف عبر النموذج AI-F07 خلال 15 يومًا من هذا الإشعار.</p>' : ''));
    return { ok: true, systemId: sysId, reg: regMsg };
  } finally { lock.releaseLock(); }
}

function regUpsertFromF01_(S, x, admin, status, user, sysId) {
  var d = x.data, rows = rows_(S.r, REG_COLS), now = ymd_(), risk = admin.risk || d.suggestedRisk || 'متوسطة';
  var cur = sysId ? rows.filter(function (r) { return r.SystemID === sysId; })[0] : rows.filter(function (r) { return r.ApprovalRef === x.id; })[0];
  var id = cur ? cur.SystemID : nextId_(rows, 'AIS-', 'SystemID', 3);
  var next = addDays_(now, risk === 'عالية' ? 182 : 365);
  var arr = function (v) { return Array.isArray(v) ? v.join('، ') : (v || ''); };
  var vals = [id, d.sysName, d.vendor, d.unit, String(d.ownerEmail || '').toLowerCase(), d.purpose, arr(d.users), arr(d.dataTypes), d.hosting, risk, status,
              x.id, now, admin.conditions || '', cur ? cur.LastFairnessReview : '', cur && cur.NextReview ? cur.NextReview : next,
              cur ? cur.OpenCases : 0, cur ? cur.TotalCases : 0, user.email, new Date().toISOString(),
              JSON.stringify({ domain: d.domain, automatedDecision: d.automatedDecision, trainsOnData: d.trainsOnData, version: d.version, docs: d.docs })];
  vals = vals.map(function (v, i) { return i === 20 ? v : safe_(v); });
  if (cur) S.r.getRange(cur._row, 1, 1, REG_COLS.length).setValues([vals]); else S.r.appendRow(vals);
  try { ss_().getSheetByName(SH.HIST).appendRow([new Date(), user.email, cur ? 'تحديث نظام في AI-REG' : 'قيد نظام في AI-REG', id, x.id, status]); } catch (e) { }
  return id;
}
function regFairness_(S, sysId, d, user) {
  var r = rows_(S.r, REG_COLS).filter(function (x) { return x.SystemID === sysId; })[0]; if (!r) return;
  var date = d.reviewDate || ymd_(), next = addDays_(date, r.Risk === 'عالية' ? 182 : 365);
  S.r.getRange(r._row, REG_COLS.indexOf('LastFairnessReview') + 1, 1, 2).setValues([[date, next]]);
  if (/جوهري/.test(d.result || '')) S.r.getRange(r._row, REG_COLS.indexOf('Status') + 1).setValue('موقوف');
  S.r.getRange(r._row, REG_COLS.indexOf('UpdatedBy') + 1, 1, 2).setValues([[user.email, new Date().toISOString()]]);
}
function regRecount_(S, sysId) {
  var r = rows_(S.r, REG_COLS).filter(function (x) { return x.SystemID === sysId; })[0]; if (!r) return;
  var cases = rows_(S.f, FORM_COLS).filter(function (x) { return x.SystemID === sysId && x.Form !== 'AI-F01' && x.Form !== 'AI-F02'; });
  var open = cases.filter(function (x) { return OPEN_STATUSES.indexOf(x.Status) >= 0; }).length;
  S.r.getRange(r._row, REG_COLS.indexOf('OpenCases') + 1, 1, 2).setValues([[open, cases.length]]);
}

function aiRegList_(user) {
  var S = aiSheets_(), list = rows_(S.r, REG_COLS).map(regRecord_), today = ymd_(), soon = addDays_(today, 30);
  list.forEach(function (s) { s.reviewState = !s.NextReview ? '' : s.NextReview < today ? 'متأخرة' : s.NextReview <= soon ? 'خلال 30 يومًا' : 'في موعدها'; });
  var c = function (f) { return list.filter(f).length; };
  return { items: list, canEdit: user.role === 'admin', statuses: REG_STATUSES,
    stats: { total: list.length, active: c(function (s) { return s.Status === 'معتمد' || s.Status === 'معتمد مشروط'; }),
      high: c(function (s) { return s.Risk === 'عالية'; }), suspended: c(function (s) { return s.Status === 'موقوف'; }),
      dueSoon: c(function (s) { return s.reviewState === 'خلال 30 يومًا'; }), overdue: c(function (s) { return s.reviewState === 'متأخرة'; }),
      openCases: list.reduce(function (n, s) { return n + (+s.OpenCases || 0); }, 0) } };
}
function aiRegSave_(req, user) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var S = aiSheets_(), s = req.system || {}, r = rows_(S.r, REG_COLS).filter(function (x) { return x.SystemID === s.SystemID; })[0];
    if (!r) throw new Error('النظام غير موجود في السجل');
    if (s.Status && REG_STATUSES.indexOf(s.Status) < 0) throw new Error('حالة غير صالحة');
    ['Name', 'Vendor', 'OwnerUnit', 'OwnerEmail', 'Purpose', 'Hosting', 'Risk', 'Status', 'Conditions', 'NextReview'].forEach(function (k) {
      if (s[k] != null) S.r.getRange(r._row, REG_COLS.indexOf(k) + 1).setValue(safe_(String(s[k]).slice(0, 1000)));
    });
    S.r.getRange(r._row, REG_COLS.indexOf('UpdatedBy') + 1, 1, 2).setValues([[user.email, new Date().toISOString()]]);
    try { ss_().getSheetByName(SH.HIST).appendRow([new Date(), user.email, 'تعديل نظام في AI-REG', s.SystemID, s.Status || '', String(req.note || '')]); } catch (e) { }
    return { ok: true };
  } finally { lock.releaseLock(); }
}
