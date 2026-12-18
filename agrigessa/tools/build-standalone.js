// Builds Agrigessa-App.html: the whole app (ExcelJS + core + page) in one
// file that opens offline from a phone or computer. Run: node build-standalone.js
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const inline = js => '<script>\n' + js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--') + '\n</script>';

let html = read('index.html');
const icon = 'data:image/svg+xml;base64,' + Buffer.from(read('icon.svg')).toString('base64');
html = html
  .replace(/<link rel="manifest"[^>]*>\n?/, '')
  .replace(/<link rel="apple-touch-icon"[^>]*>\n?/, '')
  .replace(/<link rel="icon"[^>]*>/, `<link rel="icon" href="${icon}">`)
  .replace('<script src="vendor/exceljs.min.js"></script>', () => '<script>window.AGRI_STANDALONE=true;</script>\n' + inline(read('vendor/exceljs.min.js')))
  .replace('<script src="core.js"></script>', () => inline(read('core.js')));
if (/src="(vendor\/|core\.js)/.test(html)) throw new Error('script inline failed');
const out = path.join(root, 'Agrigessa-App.html');
fs.writeFileSync(out, html);
console.log('wrote', out, (fs.statSync(out).size / 1024).toFixed(0) + ' KB');
