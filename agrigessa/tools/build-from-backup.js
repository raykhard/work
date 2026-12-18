// Build a workbook from an app backup: node build-from-backup.js <backup.json> <out.xlsx> [asAt]
const fs = require('fs'); const ExcelJS = require('exceljs'); const Core = require('../core.js');
const d = Core.migrate(JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))); const asAt = process.argv[4] || '2026-12-31';
Core.buildWorkbook(ExcelJS, d, { year: +asAt.slice(0, 4), asAt }).xlsx.writeFile(process.argv[3]).then(() => {
  const b = Core.balances(d, asAt), p = Core.profitLoss(d, asAt.slice(0, 4) + '-01-01', asAt);
  console.log(JSON.stringify({ cash: b.cash, bank: b.bank, debtors: b.debtors, capitalIn: b.capitalIn, equity: b.equity, check: b.check, sales: p.totalIncome, cos: p.totalCos, gp: p.grossProfit, np: p.netProfit }));
});
