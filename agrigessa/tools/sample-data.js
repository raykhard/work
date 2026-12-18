// Deterministic demo data used for the sample workbook and the automated check.
const Core = require('../core.js');
const r2 = n => Math.round(n * 100) / 100;
module.exports = function sampleData(year) {
  const d = Core.defaultData();
  d.settings.opening = { date: `${year}-01-01`, cash: 1500, bank: 42000, debtors: 3000, fixedAssets: 85000, creditors: 2500, loans: 30000 };
  const t = [];
  let seq = 0;
  const add = (m, day, type, category, method, amount, description, party) =>
    t.push({ id: 's' + (++seq), created: seq, date: `${year}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`, type, category, method, amount, description, party: party || '', ref: 'R' + seq });
  for (let m = 1; m <= 11; m++) {
    add(m, 3, 'Expense', 'Seeds & seedlings', 'Bank', 1200 + m * 40, 'Seed order', 'AgroSupplies');
    add(m, 5, 'Expense', 'Casual labour', 'Cash', 900, 'Weekly casuals');
    add(m, 8, 'Sale', 'Vegetable sales', 'Cash', 2600 + m * 110, 'Market day', 'Town market');
    t[t.length - 1].product = 'Tomatoes'; t[t.length - 1].qty = 20 + m; t[t.length - 1].price = r2((2600 + m * 110) / (20 + m));
    add(m, 12, 'Sale', 'Fruit sales', 'Credit', 3100, 'Weekly supply', 'FreshMart');
    Object.assign(t[t.length - 1], { product: 'Mangoes', qty: 62, price: 50 });
    add(m, 14, 'Expense', 'Produce purchases - fruit', 'Credit', 1500, 'Mangoes from growers', 'Grower Co-op');
    add(m, 18, 'Debtor Receipt', 'Debtors', 'Bank', 3000, 'FreshMart payment', 'FreshMart');
    add(m, 20, 'Creditor Payment', 'Creditors', 'Bank', 1400, 'Co-op payment', 'Grower Co-op');
    add(m, 22, 'Transfer to Bank', 'Transfer', 'Cash', 1500, 'Banked market takings');
    add(m, 25, 'Expense', 'Electricity', 'Bank', 350, 'Power bill');
    add(m, 27, 'Loan Repayment', 'Loan', 'Bank', 1000, 'Loan capital');
    add(m, 27, 'Expense', 'Interest on loans', 'Bank', 250, 'Loan interest');
  }
  add(2, 10, 'Asset Purchase', 'Machinery & equipment', 'Bank', 12000, 'Water pump', 'PumpCo');
  add(4, 2, 'Capital In', 'Owner', 'Bank', 5000, 'Owner top-up');
  add(6, 30, 'Drawings', 'Owner', 'Cash', 800, 'Owner drawings');
  add(7, 15, 'Transfer to Cash', 'Transfer', 'Bank', 2000, 'Cash for wages');
  add(9, 1, 'Loan Received', 'Loan', 'Bank', 10000, 'Season loan');
  add(10, 9, 'Expense', 'Misc odd item', 'Cash', 123.45, 'Uncategorised test');
  add(3, 3, 'Sale', 'Delivery & transport income', 'Bank', 4000, 'Tractor hire');
  d.transactions = t;
  return d;
};
