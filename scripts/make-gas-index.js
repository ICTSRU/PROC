#!/usr/bin/env node
/* Builds apps-script/Index.html (served by doGet) from index.html — single source of truth.
   - logos → absolute GitHub Pages URLs (HtmlService cannot read relative assets)
   - removes the Google Identity Services script (identity comes from the Apps Script session) */
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const BASE = 'https://ictsru.github.io/PROC/assets/logos/';
let h = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
h = h.split('src="assets/logos/').join('src="' + BASE)
     .replace('<script src="https://accounts.google.com/gsi/client" async defer></script>', '');
fs.writeFileSync(path.join(root, 'apps-script', 'Index.html'), h);
console.log('apps-script/Index.html built (' + h.length + ' bytes)');
