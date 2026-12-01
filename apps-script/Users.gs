/**
 * ICTD Procedures Platform — User & permission management (v2.4)
 * Sheet «Users»: Email | Role | Name | Title | Status | Scope | Notes | AddedBy | AddedAt | UpdatedBy | UpdatedAt
 *   Role   : admin (مشرف) · editor (محرّر) · signer (موقّع) · viewer (قارئ)
 *   Status : active · disabled (يُمنع من الدخول)
 *   Scope  : رموز السياسات التي يحق للمحرّر تعديل إجراءاتها، مفصولة بفواصل — فارغ = جميع السياسات
 * Bootstrap admins in CONFIG.ADMINS are always admins and cannot be changed from the panel.
 */
var USER_COLS = ['Email', 'Role', 'Name', 'Title', 'Status', 'Scope', 'Notes', 'AddedBy', 'AddedAt', 'UpdatedBy', 'UpdatedAt'];
var ROLES = ['admin', 'editor', 'signer', 'viewer'];
var ROLE_AR = { admin: 'مشرف', editor: 'محرّر', signer: 'موقّع', viewer: 'قارئ' };

function usersSheet_() {
  var ss = ss_(), sh = ss.getSheetByName(SH.USERS);
  if (!sh) { sh = ss.insertSheet(SH.USERS); }
  if (sh.getLastRow() === 0) sh.appendRow(USER_COLS);
  var w = sh.getLastColumn(), head = sh.getRange(1, 1, 1, Math.max(w, 1)).getValues()[0];
  if (w < USER_COLS.length || String(head[USER_COLS.length - 1]) !== USER_COLS[USER_COLS.length - 1]) {   // upgrade v1 sheet (Email, Role, Name)
    sh.getRange(1, 1, 1, USER_COLS.length).setValues([USER_COLS]);
    sh.getRange(1, 1, 1, USER_COLS.length).setBackground('#501e8c').setFontColor('#ffffff').setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}
function usersRows_() {
  var sh = usersSheet_(), n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, USER_COLS.length).getDisplayValues().map(function (r, i) {
    return { _row: i + 2, email: String(r[0]).trim().toLowerCase(), role: ROLES.indexOf(String(r[1]).trim()) >= 0 ? String(r[1]).trim() : 'viewer',
      name: r[2], title: r[3], status: String(r[4] || 'active').trim() || 'active',
      scope: String(r[5] || '').split(/[,،\s]+/).filter(String), notes: r[6], addedBy: r[7], addedAt: r[8], updatedBy: r[9], updatedAt: r[10] };
  }).filter(function (u) { return u.email; });
}
function isBootAdmin_(email) { return CONFIG.ADMINS.map(function (x) { return x.toLowerCase(); }).indexOf(String(email).toLowerCase()) >= 0; }

/** Full record for the signed-in user (role, status, scope). Cached 60 s. */
function userRec_(email) {
  email = String(email || '').toLowerCase();
  var c = CacheService.getScriptCache(), k = 'urec|' + email, hit = c.get(k);
  if (hit) return JSON.parse(hit);
  var r = usersRows_().filter(function (u) { return u.email === email; })[0];
  var rec = isBootAdmin_(email) ? { role: 'admin', status: 'active', scope: [], name: r ? r.name : '', boot: true }
          : r ? { role: r.role, status: r.status, scope: r.scope, name: r.name } : { role: 'viewer', status: 'active', scope: [], name: '' };
  c.put(k, JSON.stringify(rec), 60);
  return rec;
}
function userCacheClear_(email) { try { CacheService.getScriptCache().remove('urec|' + String(email).toLowerCase()); } catch (e) { } }

/** Editors with a scope may only save procedures of those policies. */
function checkScope_(user, policy) {
  if (user.role === 'admin') return;
  var sc = userRec_(user.email).scope || [];
  if (sc.length && sc.indexOf(String(policy || '')) < 0)
    throw new Error('صلاحيتك للتعديل محصورة في السياسات: ' + sc.join('، ') + ' — لا يمكنك تعديل إجراءات السياسة ' + policy);
}

function histUser_(by, action, email, detail) {
  try { ss_().getSheetByName(SH.HIST).appendRow([new Date(), by, action, email, detail || '', '']); } catch (e) { }
}

/* ================= admin API ================= */
function usersList_() {
  var users = usersRows_(), tz = 'Asia/Riyadh';
  // sign-in stats from AccessLog
  var acc = {}, accSh = ss_().getSheetByName(SH.ACC), since = new Date(Date.now() - 30 * 864e5), active30 = {};
  if (accSh && accSh.getLastRow() > 1) {
    accSh.getRange(2, 1, accSh.getLastRow() - 1, 4).getValues().forEach(function (r) {
      var e = String(r[0]).toLowerCase(); if (!e) return;
      var d = r[2] instanceof Date ? Utilities.formatDate(r[2], tz, 'yyyy-MM-dd') : String(r[2]);
      var t = r[3] instanceof Date ? Utilities.formatDate(r[3], tz, 'HH:mm') : String(r[3]).slice(0, 5);
      var a = acc[e] || (acc[e] = { n: 0, last: '', name: r[1] }); a.n++;
      var stamp = d + ' ' + t; if (stamp > a.last) a.last = stamp;
      if (new Date(d) >= since) active30[e] = 1;
    });
  }
  // registered signatures + pending signatures per user
  var sig = {};
  try { sigRows_().forEach(function (s) { if (s.status === 'active') sig[norm_(s.ownerEmail)] = (sig[norm_(s.ownerEmail)] || 0) + 1; }); } catch (e) { }
  var pend = {};
  try { readProcs_().forEach(function (p) { signersOf_(p).forEach(function (a) { var e = norm_(a.email); if (e && !a.sig) pend[e] = (pend[e] || 0) + 1; }); }); } catch (e) { }

  var known = {};
  CONFIG.ADMINS.forEach(function (e) {
    e = e.toLowerCase();
    if (!users.some(function (u) { return u.email === e; })) users.unshift({ email: e, role: 'admin', name: '', title: '', status: 'active', scope: [], notes: 'مشرف أساسي (CONFIG.ADMINS)' });
  });
  var out = users.map(function (u) {
    known[u.email] = 1;
    var a = acc[u.email] || {};
    return { email: u.email, role: isBootAdmin_(u.email) ? 'admin' : u.role, name: u.name || a.name || '', title: u.title, status: isBootAdmin_(u.email) ? 'active' : u.status,
      scope: u.scope, notes: u.notes, addedBy: u.addedBy, addedAt: u.addedAt, updatedBy: u.updatedBy, updatedAt: u.updatedAt,
      boot: isBootAdmin_(u.email), logins: a.n || 0, lastLogin: a.last || '', sigs: sig[u.email] || 0, pending: pend[u.email] || 0 };
  });
  var unregistered = Object.keys(acc).filter(function (e) { return !known[e]; }).map(function (e) {
    return { email: e, name: acc[e].name, logins: acc[e].n, lastLogin: acc[e].last, pending: pend[e] || 0 };
  }).sort(function (a, b) { return a.lastLogin < b.lastLogin ? 1 : -1; });
  var missingSigners = Object.keys(pend).filter(function (e) { return !known[e]; });
  var count = function (f) { return out.filter(f).length; };
  return {
    users: out, unregistered: unregistered, missingSigners: missingSigners,
    policies: readPolicies_().map(function (p) { return { code: p.code, title: p.title }; }),
    stats: { total: out.length, admin: count(function (u) { return u.role === 'admin'; }), editor: count(function (u) { return u.role === 'editor'; }),
      signer: count(function (u) { return u.role === 'signer'; }), viewer: count(function (u) { return u.role === 'viewer'; }),
      disabled: count(function (u) { return u.status === 'disabled'; }), active30: Object.keys(active30).length,
      unregistered: unregistered.length, noSig: count(function (u) { return u.pending > 0 && !u.sigs; }) }
  };
}

function userSave_(p, by) {
  var u = p.user || {}, email = String(u.email || '').trim().toLowerCase(), orig = String(p.originalEmail || '').trim().toLowerCase();
  if (!/^[a-z0-9._%+-]+@/.test(email) || !email.endsWith('@' + CONFIG.ALLOWED_DOMAIN)) throw new Error('البريد يجب أن يكون حساب جامعة @' + CONFIG.ALLOWED_DOMAIN);
  var role = ROLES.indexOf(u.role) >= 0 ? u.role : 'viewer', status = u.status === 'disabled' ? 'disabled' : 'active';
  var pols = readPolicies_().map(function (x) { return x.code; });
  var scope = (u.scope || []).map(String).filter(function (c) { return pols.indexOf(c) >= 0; });
  if (isBootAdmin_(email) && (role !== 'admin' || status !== 'active')) throw new Error('هذا مشرف أساسي في إعدادات المنصة — لا يمكن تغيير دوره أو إيقافه من اللوحة');
  if (email === by.email && (role !== 'admin' || status !== 'active')) throw new Error('لا يمكنك خفض صلاحيتك أو إيقاف حسابك بنفسك');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var sh = usersSheet_(), rows = usersRows_(), now = Utilities.formatDate(new Date(), 'Asia/Riyadh', 'yyyy-MM-dd HH:mm');
    var cur = rows.filter(function (r) { return r.email === (orig || email); })[0];
    var dup = rows.filter(function (r) { return r.email === email; })[0];
    if (dup && (!cur || dup._row !== cur._row)) throw new Error('المستخدم ' + email + ' مسجّل مسبقًا');
    if (cur && cur.role === 'admin' && (role !== 'admin' || status === 'disabled')) {
      var admins = rows.filter(function (r) { return r.role === 'admin' && r.status !== 'disabled'; }).length + CONFIG.ADMINS.filter(function (e) { return !rows.some(function (r) { return r.email === e.toLowerCase(); }); }).length;
      if (admins <= 1) throw new Error('لا يمكن إزالة آخر مشرف نشط');
    }
    var vals = [email, role, clean_(u.name, 120), clean_(u.title, 160), status, scope.join(','), clean_(u.notes, 500),
                cur ? cur.addedBy : by.email, cur ? cur.addedAt : now, by.email, now];
    vals = vals.map(function (v) { v = String(v == null ? '' : v); return /^[=+\-@]/.test(v) ? "'" + v : v; });
    if (cur) sh.getRange(cur._row, 1, 1, USER_COLS.length).setValues([vals]);
    else sh.appendRow(vals);
    userCacheClear_(email); if (orig && orig !== email) userCacheClear_(orig);
    histUser_(by.email, cur ? 'تعديل صلاحية مستخدم' : 'إضافة مستخدم', email,
      ROLE_AR[role] + (status === 'disabled' ? ' · موقوف' : '') + (scope.length ? ' · نطاق: ' + scope.join(',') : ''));
    return { ok: true, created: !cur };
  } finally { lock.releaseLock(); }
}

function userDelete_(p, by) {
  var email = String(p.email || '').trim().toLowerCase();
  if (isBootAdmin_(email)) throw new Error('لا يمكن حذف مشرف أساسي');
  if (email === by.email) throw new Error('لا يمكنك حذف حسابك');
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var r = usersRows_().filter(function (x) { return x.email === email; })[0];
    if (!r) throw new Error('المستخدم غير موجود');
    usersSheet_().deleteRow(r._row);
    userCacheClear_(email);
    histUser_(by.email, 'حذف مستخدم', email, ROLE_AR[r.role] || r.role);
    return { ok: true };
  } finally { lock.releaseLock(); }
}

function userBulk_(p, by) {
  var role = ROLES.indexOf(p.role) >= 0 ? p.role : 'viewer';
  var list = String(p.emails || '').toLowerCase().split(/[\s,;،]+/).filter(String);
  var existing = {}; usersRows_().forEach(function (u) { existing[u.email] = 1; });
  var added = [], skipped = [];
  list.forEach(function (e) {
    if (!e.endsWith('@' + CONFIG.ALLOWED_DOMAIN)) { skipped.push(e + ' (خارج النطاق)'); return; }
    if (existing[e] || isBootAdmin_(e)) { skipped.push(e + ' (موجود)'); return; }
    userSave_({ user: { email: e, role: role, status: 'active', scope: p.scope || [] } }, by);
    existing[e] = 1; added.push(e);
  });
  return { ok: true, added: added, skipped: skipped };
}
