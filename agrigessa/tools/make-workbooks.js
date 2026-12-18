// Builds the blank template and a demo workbook into ../excel/.
// Usage: node tools/make-workbooks.js   (needs: npm i exceljs)
const path = require('path');
const fs = require('fs');
const ExcelJS = require('exceljs');
const Core = require('../core.js');
const sampleData = require('./sample-data.js');
(async () => {
  const out = path.join(__dirname, '..', 'excel');
  fs.mkdirSync(out, { recursive: true });
  const year = new Date().getFullYear();
  await Core.buildWorkbook(ExcelJS, Core.defaultData(), { year, asAt: `${year}-12-31` }).xlsx.writeFile(path.join(out, 'Agrigessa_Accounts_Template.xlsx'));
  await Core.buildWorkbook(ExcelJS, sampleData(year), { year, asAt: `${year}-12-31` }).xlsx.writeFile(path.join(out, 'Agrigessa_Accounts_Demo.xlsx'));
  console.log('Written to', out);
})();
