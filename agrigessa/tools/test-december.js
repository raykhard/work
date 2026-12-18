// Test data supplied by the user (Dec 2026, UGX). Builds a workbook and an app backup.
const fs = require('fs'), path = require('path');
const ExcelJS = require('exceljs'); const Core = require('../core.js');
const d = Core.defaultData();
const s = d.settings;
s.currency = 'UGX';
s.opening.date = '2026-12-01';
// Plantain added to the product list; avocados are bought/sold individually.
s.products.unshift({ name: 'Plantain (matooke)', kind: 'Fruit', unit: 'cluster', price: 4000 });
s.products.find(p => p.name === 'Avocados').unit = 'each';
let n = 0;
const tx = (date, type, category, method, amount, description, extra) =>
  d.transactions.push(Object.assign({ id: 'dec' + (++n), created: n, date, type, category, method, amount, description, party: '', ref: '', product: '', qty: '', price: '' }, extra || {}));
// Expenses (assumed paid in cash; dates for transport/packaging/registration assumed 10 Dec)
tx('2026-12-10', 'Expense', 'Produce purchases - fruit', 'Cash', 549000, '365 clusters of plantain');
tx('2026-12-10', 'Expense', 'Produce purchases - fruit', 'Cash', 100000, '486 avocados');
tx('2026-12-10', 'Expense', 'Transport & delivery costs', 'Cash', 40000, 'Transport / delivery');
tx('2026-12-10', 'Expense', 'Packaging & crates', 'Cash', 5000, 'Sacks and ropes');
tx('2026-12-10', 'Expense', 'Licences & permits', 'Cash', 111000, 'Business registration - name reservation');
tx('2026-12-13', 'Expense', 'Produce purchases - fruit', 'Cash', 225000, '136 clusters of plantain');
// Sales on credit to Agrimulimi
tx('2026-12-10', 'Sale', 'Fruit sales', 'Credit', 365 * 4000, 'Plantain 365 clusters @ 4,000', { party: 'Agrimulimi', product: 'Plantain (matooke)', qty: 365, price: 4000 });
tx('2026-12-13', 'Sale', 'Fruit sales', 'Credit', 136 * 4000, 'Plantain 136 clusters @ 4,000', { party: 'Agrimulimi', product: 'Plantain (matooke)', qty: 136, price: 4000 });
// NOT recorded: avocado credit sale of 486 to Agrimulimi on 10 Dec – no price was given.
const out = path.join(__dirname, '..', 'excel');
fs.writeFileSync(path.join(out, 'Agrigessa_Dec2026_backup.json'), JSON.stringify(d, null, 1));
Core.buildWorkbook(ExcelJS, d, { year: 2026, asAt: '2026-12-31' }).xlsx.writeFile(path.join(out, 'Agrigessa_Accounts_Dec2026_Test.xlsx'))
  .then(() => { const b = Core.balances(d, '2026-12-31'), p = Core.profitLoss(d, '2026-12-01', '2026-12-31'); console.log(JSON.stringify({ b, inc: p.totalIncome, cos: p.totalCos, gp: p.grossProfit, opex: p.totalOpex, np: p.netProfit })); });
