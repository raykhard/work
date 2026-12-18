// Builds the single-file versions of the app:
//  • Agrigessa-App.html – everything inlined; opens offline on any device.
//  • backend/Index.html – the page the Google Apps Script backend serves
//    (ExcelJS from the jsDelivr CDN to keep the file small enough to paste).
// Run: node tools/build-standalone.js
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const inline = js => '<script>\n' + js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--') + '\n</script>';
const EXCELJS_CDN = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';

function build(opts) {
  let html = read('index.html');
  const icon = 'data:image/svg+xml;base64,' + Buffer.from(read('icon.svg')).toString('base64');
  html = html
    .replace(/<link rel="manifest"[^>]*>\n?/, '')
    .replace(/<link rel="apple-touch-icon"[^>]*>\n?/, '')
    .replace(/<link rel="icon"[^>]*>/, `<link rel="icon" href="${icon}">`)
    .replace('<script src="vendor/exceljs.min.js"></script>', () => opts.excel)
    .replace('<script src="icons.js"></script>', () => inline(read('icons.js')))
    .replace('<script src="core.js"></script>', () => inline(read('core.js')));
  if (/src="(vendor\/|core\.js|icons\.js)/.test(html)) throw new Error('script inline failed');
  const out = path.join(root, opts.out);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, html);
  console.log('wrote', opts.out, (fs.statSync(out).size / 1024).toFixed(0) + ' KB');
}
build({ out: 'Agrigessa-App.html', excel: '<script>window.AGRI_STANDALONE=true;</script>\n' + inline(read('vendor/exceljs.min.js')) });
build({ out: 'backend/Index.html', excel: `<script src="${EXCELJS_CDN}" crossorigin="anonymous"></script>` });
// The shared accounting logic for the Apps Script project (emails, weekly summary).
const coreGs = '// Generated from core.js by tools/build-standalone.js – do not edit here.\n' +
  read('core.js').replace("})(typeof self !== 'undefined' ? self : this);", "})(typeof globalThis !== 'undefined' ? globalThis : this);");
if (!/globalThis : this\);\s*$/.test(coreGs)) throw new Error('Core.gs wrapper not replaced');
fs.writeFileSync(path.join(root, 'backend/Core.gs'), coreGs);
console.log('wrote backend/Core.gs');
