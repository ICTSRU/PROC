#!/usr/bin/env node
/**
 * Auto version bump — ICTD Procedures Platform
 * Rule: one digit after the decimal point (1.9 → 2.0, never 1.10)
 * Updates: VERSION · index.html (APP_VERSION) · apps-script/Code.gs (APP_VERSION) · CHANGELOG.md
 * Usage: node scripts/bump-version.js "<change notes, one per line>"
 * Prints the new version on stdout.
 */
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const f = p => path.join(root, p);

function bump(v) {
  const m = String(v).trim().match(/^(\d+)\.(\d)$/);
  if (!m) throw new Error('Invalid VERSION: ' + v);
  let major = +m[1], minor = +m[2] + 1;
  if (minor > 9) { major += 1; minor = 0; }
  return major + '.' + minor;
}

const oldV = fs.readFileSync(f('VERSION'), 'utf8').trim();
const newV = bump(oldV);

// app.js (page logic) + index.html (cache-busting ?v= and the version on the sign-in card)
const appf = f('app.js');
let app = fs.readFileSync(appf, 'utf8');
const reApp = /const APP_VERSION = "[^"]*";/;
if (!reApp.test(app)) throw new Error('APP_VERSION not found in app.js');
fs.writeFileSync(appf, app.replace(reApp, `const APP_VERSION = "${newV}";`));
const idx = f('index.html');
let html = fs.readFileSync(idx, 'utf8');
html = html.replace(/app\.js\?v=[^"]*"/g, `app.js?v=${newV}"`).replace(/ITOC · <span class="en">v[^<]*<\/span>/, `ITOC · <span class="en">v${newV}</span>`);
fs.writeFileSync(idx, html);

// apps-script/Code.gs
const gs = f('apps-script/Code.gs');
let code = fs.readFileSync(gs, 'utf8');
const reGs = /var APP_VERSION = '[^']*';/;
if (!reGs.test(code)) throw new Error('APP_VERSION not found in Code.gs');
fs.writeFileSync(gs, code.replace(reGs, `var APP_VERSION = '${newV}';`));

// CHANGELOG.md
const notes = (process.argv[2] || '')
  .split('\n').map(s => s.trim())
  .filter(s => s && !/\[skip ci\]/i.test(s) && !/^Merge /.test(s))
  .map(s => '- ' + s.replace(/^[-*]\s*/, ''));
const date = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' });
const entry = `## v${newV} — ${date}\n${(notes.length ? notes : ['- تحديث تلقائي']).join('\n')}\n\n`;
const cl = f('CHANGELOG.md');
let log = fs.readFileSync(cl, 'utf8');
const i = log.indexOf('## ');
log = i >= 0 ? log.slice(0, i) + entry + log.slice(i) : log + '\n' + entry;
fs.writeFileSync(cl, log);

fs.writeFileSync(f('VERSION'), newV + '\n');
process.stdout.write(newV);
