// Automated check: Excel formulas (recalculated by LibreOffice) must equal the
// app's own calculations, and the workbook must import back losslessly.
// Usage: NODE_PATH=<dir with exceljs> node tools/verify.js <recalculated.xlsx> <original.xlsx>
const ExcelJS = require('exceljs'); const fs = require('fs');
const Core = require('../core.js'); const sample = require('./sample-data.js');
(async () => {
  const year = new Date().getFullYear(), d = Core.migrate(sample(year));
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(process.argv[2]);
  const v = c => { const x = c.value; return x && typeof x === 'object' && 'result' in x ? x.result : x; };
  const find = (ws, label, col) => { let out; ws.eachRow(r => { if (r.getCell(1).value === label) out = v(r.getCell(col)); }); return out; };
  const bs = wb.getWorksheet('Balance Sheet'), pl = wb.getWorksheet('P&L'), sp = wb.getWorksheet('Sales by Product');
  const b = Core.balances(d, `${year}-12-31`), p = Core.profitLoss(d, `${year}-01-01`, `${year}-12-31`);
  const checks = [
    ['Cash', find(bs, 'Cash on hand', 2), b.cash], ['Bank', find(bs, 'Bank', 2), b.bank],
    ['Debtors', find(bs, 'Debtors (customers owe us)', 2), b.debtors], ['Creditors', find(bs, 'Creditors (we owe suppliers)', 2), b.creditors],
    ['Loans', find(bs, 'Loans', 2), b.loans], ['Net assets', find(bs, 'NET ASSETS', 3), b.netAssets],
    ['BS check', find(bs, 'Check (must be 0)', 4) === '✔ Balanced' ? 0 : 1, 0],
    ['Total income', find(pl, 'TOTAL INCOME', 14), p.totalIncome], ['Net profit', find(pl, 'NET PROFIT / (LOSS)', 14), p.netProfit],
    ['Uncategorised exp', find(pl, 'Other / uncategorised expenses', 14), p.otherExp],
    ['Tomatoes sales', find(sp, 'Tomatoes', 15), Math.round(d.transactions.filter(t => t.product === 'Tomatoes').reduce((s, t) => s + t.amount, 0) * 100) / 100],
    ['Mango qty', find(sp, 'Mangoes', 2), 62 * 11],
  ];
  let bad = 0;
  checks.forEach(([n, got, want]) => { const ok = Math.abs((+got || 0) - want) < 0.005; if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, got, want); });
  const { data, problems } = await Core.readWorkbook(ExcelJS, fs.readFileSync(process.argv[3]), Core.defaultData());
  const rt = data.transactions.length === d.transactions.length && Core.balances(data, `${year}-12-31`).cash === b.cash
    && data.settings.accounts.length === d.settings.accounts.length + 1 /* 'Misc odd item' gets added */ && data.transactions.some(t => t.product === 'Mangoes' && +t.qty === 62);
  console.log(rt ? 'PASS' : 'FAIL', 'round-trip import', data.transactions.length, problems.length);
  process.exit(bad || !rt ? 1 : 0);
})();
