#!/usr/bin/env node
/* Builds apps-script/Index.html (served by doGet) from index.html — single source of truth.
   - logos → absolute GitHub Pages URLs (HtmlService cannot read relative assets)
   - removes the Google Identity Services script (identity comes from the Apps Script session) */
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const BASE = 'https://ictsru.github.io/PROC/assets/logos/';
let h = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const PAGES = 'https://ictsru.github.io/PROC/';
h = h.split('src="assets/logos/').join('src="' + BASE)
     .replace('<script src="https://accounts.google.com/gsi/client" async defer></script>', '')
     .replace('<script src="seed.js"></script>\n', '')                       // the server fetches the catalogue itself
     .replace(/<script src="app\.js\?v=([^"]*)"><\/script>/, '<script src="' + PAGES + 'app.js?v=$1"></script>');   // page logic from GitHub Pages (SOP pattern)
fs.writeFileSync(path.join(root, 'apps-script', 'Index.html'), h);
console.log('apps-script/Index.html built (' + h.length + ' bytes)');
