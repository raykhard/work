// Generated from core.js by tools/build-standalone.js – do not edit here.
/*
 * Agrigessa Tracker – core logic shared by the mobile app (browser) and the
 * Node template builder. Contains:
 *   - the transaction model (types, payment methods, default categories)
 *   - in-app report calculations (mirror the Excel formulas exactly)
 *   - buildWorkbook(): writes the formula-driven Excel workbook
 *   - readWorkbook():  reads transactions + settings back from that workbook
 */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- model --
  // flow: +1 money comes in, -1 money goes out (through the chosen method).
  // methods: which payment methods are allowed for the type.
  const TYPES = [
    { type: 'Sale',             flow: +1, methods: ['Cash', 'Bank', 'Credit'], group: 'income', hint: 'Money earned from selling produce or services' },
    { type: 'Expense',          flow: -1, methods: ['Cash', 'Bank', 'Credit'], group: 'expense', hint: 'Running cost of the farm' },
    { type: 'Debtor Receipt',   flow: +1, methods: ['Cash', 'Bank'], group: null, hint: 'Customer pays for an earlier credit sale' },
    { type: 'Creditor Payment', flow: -1, methods: ['Cash', 'Bank'], group: null, hint: 'You pay a supplier for an earlier credit purchase' },
    { type: 'Asset Purchase',   flow: -1, methods: ['Cash', 'Bank', 'Credit'], group: 'asset', hint: 'Equipment, vehicles, land, breeding stock' },
    { type: 'Capital In',       flow: +1, methods: ['Cash', 'Bank'], group: null, hint: 'Owner puts money into the business' },
    { type: 'Drawings',         flow: -1, methods: ['Cash', 'Bank'], group: null, hint: 'Owner takes money out for personal use' },
    { type: 'Loan Received',    flow: +1, methods: ['Cash', 'Bank'], group: null, hint: 'Loan money received' },
    { type: 'Loan Repayment',   flow: -1, methods: ['Cash', 'Bank'], group: null, hint: 'Capital repaid (record interest as an Expense)' },
    { type: 'Transfer to Bank', flow: 0,  methods: ['Cash'], group: null, hint: 'Cash banked (cash goes down, bank goes up)' },
    { type: 'Transfer to Cash', flow: 0,  methods: ['Bank'], group: null, hint: 'Cash withdrawn from bank' },
  ];
  const IN_TYPES = TYPES.filter(t => t.flow > 0).map(t => t.type);
  const OUT_TYPES = TYPES.filter(t => t.flow < 0).map(t => t.type);
  const METHODS = ['Cash', 'Bank', 'Credit'];

  // Chart of accounts. cls: income | cos (direct cost) | opex | asset.
  // Users can add, rename, re-code and delete these. SYSTEM_ACCOUNTS are fixed
  // because the balance sheet logic depends on them.
  const CLASSES = { income: 'Income', cos: 'Direct cost', opex: 'Operating expense', asset: 'Fixed asset' };
  const DEFAULT_ACCOUNTS = [
    ['4000', 'Fruit sales', 'income'], ['4010', 'Vegetable sales', 'income'], ['4020', 'Delivery & transport income', 'income'],
    ['4030', 'Grants & subsidies', 'income'], ['4090', 'Other income', 'income'],
    ['5000', 'Produce purchases - fruit', 'cos'], ['5010', 'Produce purchases - vegetables', 'cos'], ['5020', 'Seeds & seedlings', 'cos'],
    ['5030', 'Fertiliser & agro-chemicals', 'cos'], ['5040', 'Casual labour', 'cos'], ['5050', 'Packaging & crates', 'cos'],
    ['5060', 'Transport & delivery costs', 'cos'], ['5070', 'Irrigation & water', 'cos'], ['5080', 'Cold storage', 'cos'],
    ['6000', 'Salaries & wages', 'opex'], ['6010', 'Rent & land lease', 'opex'], ['6020', 'Repairs & maintenance', 'opex'],
    ['6030', 'Vehicle running costs', 'opex'], ['6040', 'Electricity', 'opex'], ['6050', 'Phone & internet', 'opex'],
    ['6060', 'Insurance', 'opex'], ['6070', 'Professional fees', 'opex'], ['6080', 'Bank charges', 'opex'],
    ['6090', 'Interest on loans', 'opex'], ['6100', 'Licences & permits', 'opex'], ['6110', 'Marketing', 'opex'],
    ['6120', 'Office & admin', 'opex'], ['6190', 'Other expenses', 'opex'],
    ['1510', 'Land & buildings', 'asset'], ['1520', 'Machinery & equipment', 'asset'], ['1530', 'Vehicles', 'asset'],
    ['1540', 'Cold room & storage', 'asset'], ['1550', 'Irrigation infrastructure', 'asset'], ['1590', 'Other assets', 'asset'],
  ].map(([code, name, cls]) => ({ code, name, cls }));
  const SYSTEM_ACCOUNTS = [
    ['1000', 'Cash on hand', 'Asset'], ['1010', 'Bank', 'Asset'], ['1100', 'Debtors', 'Asset'], ['1500', 'Fixed assets (total)', 'Asset'],
    ['2000', 'Creditors', 'Liability'], ['2500', 'Loans', 'Liability'], ['3000', 'Opening capital', 'Equity'],
    ['3100', 'Capital introduced', 'Equity'], ['3200', 'Drawings', 'Equity'], ['3300', 'Retained profit', 'Equity'],
  ].map(([code, name, cls]) => ({ code, name, cls }));
  const DEFAULT_PRODUCTS = [
    ['Bananas', 'Fruit', 'bunch'], ['Mangoes', 'Fruit', 'crate'], ['Avocados', 'Fruit', 'crate'], ['Oranges', 'Fruit', 'bag'],
    ['Pineapples', 'Fruit', 'each'], ['Watermelons', 'Fruit', 'each'], ['Pawpaw (papaya)', 'Fruit', 'each'],
    ['Passion fruit', 'Fruit', 'kg'], ['Lemons', 'Fruit', 'kg'], ['Apples', 'Fruit', 'crate'],
    ['Tomatoes', 'Vegetable', 'crate'], ['Onions', 'Vegetable', 'bag'], ['Potatoes', 'Vegetable', 'bag'],
    ['Cabbages', 'Vegetable', 'each'], ['Carrots', 'Vegetable', 'kg'], ['Spinach', 'Vegetable', 'bunch'],
    ['Kale', 'Vegetable', 'bunch'], ['Green peppers', 'Vegetable', 'kg'], ['Butternut', 'Vegetable', 'each'],
    ['Lettuce', 'Vegetable', 'each'], ['Cucumbers', 'Vegetable', 'kg'], ['Green beans', 'Vegetable', 'kg'],
  ].map(([name, kind, unit]) => ({ name, kind, unit, price: 0 }));

  // {income:[names], cos:[...], opex:[...], asset:[...]} in code order.
  function catsOf(settings) {
    const out = { income: [], cos: [], opex: [], asset: [] };
    (settings.accounts || []).slice().sort((a, b) => String(a.code).localeCompare(String(b.code), undefined, { numeric: true }))
      .forEach(a => { if (out[a.cls]) out[a.cls].push(a.name); });
    return out;
  }
  function accountCode(settings, name) { const a = (settings.accounts || []).find(x => x.name === name); return a ? a.code : ''; }

  // Bring older saved data up to date.
  function migrate(data) {
    const s = data.settings;
    if (!s.accounts) {
      s.accounts = JSON.parse(JSON.stringify(DEFAULT_ACCOUNTS));
      if (s.categories) {
        let n = { income: 4500, cos: 5500, opex: 6500, asset: 1600 };
        Object.keys(s.categories).forEach(cls => s.categories[cls].forEach(name => {
          if (!s.accounts.some(a => a.name === name)) s.accounts.push({ code: String(n[cls]++), name, cls });
        }));
      }
    }
    delete s.categories;
    if (!s.products) s.products = JSON.parse(JSON.stringify(DEFAULT_PRODUCTS));
    if (!s.mail || typeof s.mail !== 'object') s.mail = { alerts: true, alertTo: '', weekly: true, weeklyTo: '', invoiceNote: '' };
    if (!s.contacts || typeof s.contacts !== 'object') s.contacts = {};
    if (s.bankName == null) s.bankName = '';
    if (s.email == null) s.email = '';
    if (!Array.isArray(s.suppliers)) s.suppliers = [];
    if (s.requireDoc == null) s.requireDoc = true;
    return data;
  }

  function defaultData() {
    const y = new Date().getFullYear();
    return {
      version: 2,
      settings: {
        business: 'Agrigessa',
        currency: '',
        bankName: '',
        email: '',
        suppliers: [],
        requireDoc: true,
        opening: { date: y + '-01-01', cash: 0, bank: 0, debtors: 0, fixedAssets: 0, creditors: 0, loans: 0 },
        accounts: JSON.parse(JSON.stringify(DEFAULT_ACCOUNTS)),
        products: JSON.parse(JSON.stringify(DEFAULT_PRODUCTS)),
      },
      transactions: [],
    };
  }

  function categoriesFor(type, settings) {
    const cats = catsOf(settings);
    const t = TYPES.find(x => x.type === type);
    if (!t || !t.group) return [];
    if (t.group === 'income') return cats.income;
    if (t.group === 'expense') return cats.cos.concat(cats.opex);
    return cats.asset;
  }

  // ------------------------------------------------------- calculations --
  // All dates are ISO strings 'YYYY-MM-DD' so string comparison == date order.
  const r2 = n => Math.round((n + Number.EPSILON) * 100) / 100;

  function cashBankEffect(tx) {
    const a = Number(tx.amount) || 0;
    const t = TYPES.find(x => x.type === tx.type);
    let cash = 0, bank = 0;
    if (!t) return { cash, bank };
    if (tx.type === 'Transfer to Bank') { cash = -a; bank = a; }
    else if (tx.type === 'Transfer to Cash') { cash = a; bank = -a; }
    else if (tx.method === 'Cash') cash = t.flow * a;
    else if (tx.method === 'Bank') bank = t.flow * a;
    return { cash, bank };
  }

  function sum(txs, pred) { return txs.reduce((s, t) => s + (pred(t) ? (Number(t.amount) || 0) : 0), 0); }

  function balances(data, asAt) {
    const o = data.settings.opening;
    const txs = data.transactions.filter(t => t.date <= asAt);
    let cash = +o.cash || 0, bank = +o.bank || 0;
    txs.forEach(t => { const e = cashBankEffect(t); cash += e.cash; bank += e.bank; });
    const yStart = asAt.slice(0, 4) + '-01-01';
    const profit = list => sum(list, t => t.type === 'Sale') - sum(list, t => t.type === 'Expense');
    const b = {
      fixedAssets: (+o.fixedAssets || 0) + sum(txs, t => t.type === 'Asset Purchase'),
      debtors: (+o.debtors || 0) + sum(txs, t => t.type === 'Sale' && t.method === 'Credit') - sum(txs, t => t.type === 'Debtor Receipt'),
      bank, cash,
      creditors: (+o.creditors || 0) + sum(txs, t => (t.type === 'Expense' || t.type === 'Asset Purchase') && t.method === 'Credit') - sum(txs, t => t.type === 'Creditor Payment'),
      loans: (+o.loans || 0) + sum(txs, t => t.type === 'Loan Received') - sum(txs, t => t.type === 'Loan Repayment'),
      openingCapital: (+o.cash || 0) + (+o.bank || 0) + (+o.debtors || 0) + (+o.fixedAssets || 0) - (+o.creditors || 0) - (+o.loans || 0),
      capitalIn: sum(txs, t => t.type === 'Capital In'),
      drawings: sum(txs, t => t.type === 'Drawings'),
      profitBF: profit(txs.filter(t => t.date < yStart)),
      profitCY: profit(txs.filter(t => t.date >= yStart)),
    };
    b.totalAssets = b.fixedAssets + b.debtors + b.bank + b.cash;
    b.totalLiabilities = b.creditors + b.loans;
    b.netAssets = b.totalAssets - b.totalLiabilities;
    b.equity = b.openingCapital + b.capitalIn - b.drawings + b.profitBF + b.profitCY;
    b.check = r2(b.netAssets - b.equity);
    Object.keys(b).forEach(k => { b[k] = r2(b[k]); });
    return b;
  }

  // Profit & loss for an inclusive ISO date range.
  function profitLoss(data, from, to) {
    const txs = data.transactions.filter(t => t.date >= from && t.date <= to);
    const cats = catsOf(data.settings);
    const by = (type, list) => {
      const rows = list.map(c => ({ category: c, amount: r2(sum(txs, t => t.type === type && t.category === c)) }));
      return rows;
    };
    const income = by('Sale', cats.income);
    const cos = by('Expense', cats.cos);
    const opex = by('Expense', cats.opex);
    const totalIncome = r2(sum(txs, t => t.type === 'Sale'));
    const totalExpense = r2(sum(txs, t => t.type === 'Expense'));
    const otherIncome = r2(totalIncome - income.reduce((s, r) => s + r.amount, 0));
    const totalCos = r2(cos.reduce((s, r) => s + r.amount, 0));
    const otherExp = r2(totalExpense - totalCos - opex.reduce((s, r) => s + r.amount, 0));
    return {
      income, otherIncome, totalIncome, cos, totalCos,
      grossProfit: r2(totalIncome - totalCos),
      opex, otherExp, totalOpex: r2(totalExpense - totalCos),
      netProfit: r2(totalIncome - totalExpense),
    };
  }

  function sortTx(list) {
    return list.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.created || 0) - (b.created || 0)));
  }

  // ------------------------------------------------------ excel writer --
  const MAXROW = 20000;           // transactions rows covered by the named ranges
  const TX_FIRST = 4;             // first data row on the Transactions sheet
  // Brand: Agrigessa 'Furrow Sun' palette
  const GREEN = 'FF2F6B3B', DARK = 'FF1E3A24', GOLD = 'FFD99A1E', LIGHT = 'FFF6F2E7';
  const q = s => '"' + String(s).replace(/"/g, '""') + '"';
  const arr = list => '{' + list.map(q).join(',') + '}';
  const colL = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

  function isoToDate(iso) { const [y, m, d] = iso.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); }

  // Formula pieces for money in/out of an account, with extra SUMIFS criteria.
  function flowIn(acct, crit) {
    return `SUMPRODUCT(SUMIFS(T_Amount,T_Type,${arr(IN_TYPES)},T_Method,"${acct}"${crit}))+SUMIFS(T_Amount,T_Type,"Transfer to ${acct}"${crit})`;
  }
  function flowOut(acct, crit) {
    const other = acct === 'Cash' ? 'Bank' : 'Cash';
    return `SUMPRODUCT(SUMIFS(T_Amount,T_Type,${arr(OUT_TYPES)},T_Method,"${acct}"${crit}))+SUMIFS(T_Amount,T_Type,"Transfer to ${other}"${crit})`;
  }

  function buildWorkbook(ExcelJS, data, opts) {
    opts = opts || {};
    data = migrate(JSON.parse(JSON.stringify(data)));
    const s = data.settings, cats = catsOf(s), o = s.opening;
    const today = new Date().toISOString().slice(0, 10);
    const reportYear = opts.year || Number(today.slice(0, 4));
    const asAt = opts.asAt || today;
    const ccy = s.currency ? s.currency + ' ' : '';
    const money = '#,##0.00;[Red](#,##0.00);"-"';
    const biz = s.business || 'Agrigessa';

    const wb = new ExcelJS.Workbook();
    wb.creator = biz + ' Tracker';
    wb.created = new Date();
    wb.calcProperties.fullCalcOnLoad = true;

    const title = (ws, text, sub) => {
      ws.getCell('A1').value = text;
      ws.getCell('A1').font = { bold: true, size: 16, color: { argb: DARK } };
      if (sub) { ws.getCell('A2').value = sub; ws.getCell('A2').font = { italic: true, color: { argb: 'FF666666' } }; }
    };
    const header = row => row.eachCell(c => {
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GREEN } };
      c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    });
    const band = (row, n) => { for (let i = 1; i <= n; i++) { const c = row.getCell(i); c.font = { bold: true }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LIGHT } }; } };
    const totalStyle = (row, n) => { for (let i = 1; i <= n; i++) { const c = row.getCell(i); c.font = { bold: true }; c.border = { top: { style: 'thin' }, bottom: { style: 'double' } }; } };

    // ---- Settings -------------------------------------------------------
    const st = wb.addWorksheet('Settings', { properties: { tabColor: { argb: 'FF9E9E9E' } } });
    title(st, biz + ' – Settings', 'Yellow cells are inputs. Everything else in this workbook is calculated.');
    st.columns = [{ width: 38 }, { width: 22 }, { width: 70 }];
    const input = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFBE7B5' } };
    const setRows = [
      [3, 'Business name', biz, 'BizName', null, ''],
      [4, 'Currency', s.currency || '', 'Ccy', null, 'e.g. KES, ZAR, USD – shown on reports'],
      [5, 'Report year (P&L, Bank & Cash)', reportYear, 'ReportYear', '0', 'Change to see a different year'],
      [6, 'Balance sheet date', isoToDate(asAt), 'AsAt', 'dd-mmm-yyyy', 'Balance sheet, debtors and creditors are worked out at this date'],
      [7, 'Bank name', s.bankName || '', 'BankName', null, 'e.g. DFCU – shown on reports'],
      [9, 'Opening balance date', isoToDate(o.date), 'OpenDate', 'dd-mmm-yyyy', 'Record transactions from this date onwards'],
      [10, 'Cash on hand', +o.cash || 0, 'OpenCash', money, ''],
      [11, 'Bank balance', +o.bank || 0, 'OpenBank', money, ''],
      [12, 'Debtors (customers owe you)', +o.debtors || 0, 'OpenDebtors', money, ''],
      [13, 'Fixed assets (at cost)', +o.fixedAssets || 0, 'OpenFA', money, 'Land, buildings, machinery, vehicles …'],
      [14, 'Creditors (you owe suppliers)', +o.creditors || 0, 'OpenCreditors', money, ''],
      [15, 'Loans outstanding', +o.loans || 0, 'OpenLoans', money, ''],
    ];
    st.getCell('A8').value = 'OPENING BALANCES'; band(st.getRow(8), 3);
    setRows.forEach(([r, label, val, name, fmt, note]) => {
      st.getCell('A' + r).value = label;
      const c = st.getCell('B' + r); c.value = val; c.fill = input; if (fmt) c.numFmt = fmt;
      st.getCell('C' + r).value = note; st.getCell('C' + r).font = { color: { argb: 'FF777777' } };
      wb.definedNames.add('Settings!$B$' + r, name);
    });
    st.getCell('A16').value = 'Opening capital (calculated)';
    st.getCell('B16').value = { formula: 'OpenCash+OpenBank+OpenDebtors+OpenFA-OpenCreditors-OpenLoans' };
    st.getCell('B16').numFmt = money; st.getCell('A16').font = st.getCell('B16').font = { bold: true };
    st.getCell('C16').value = 'Assets minus liabilities on the opening date';
    wb.definedNames.add('Settings!$B$16', 'OpenCapital');
    st.getCell('A17').value = 'Business email'; st.getCell('B17').value = s.email || ''; st.getCell('B17').fill = input;
    wb.definedNames.add('Settings!$B$17', 'BizEmail');
    st.getCell('A19').value = 'HOW THIS WORKBOOK WORKS'; band(st.getRow(19), 3);
    [
      'Every sale, expense and money movement is one row on the Transactions sheet.',
      'P&L, Balance Sheet, Cash Book and Bank & Cash are 100% formulas reading the Transactions sheet.',
      'You can add rows directly in Excel (use the drop-downs) or export a fresh copy from the phone app.',
      'Credit sales create Debtors; record "Debtor Receipt" when the customer pays. Credit purchases work the same with Creditors.',
      'Loan interest is an Expense ("Interest on loans"); only the capital part is a "Loan Repayment".',
      'Fixed assets are shown at cost – no depreciation is calculated. Ask your accountant for year-end adjustments.',
      'The Balance Sheet "Check" line must be 0. If not, a row has a wrong Type/Method combination.',
    ].forEach((t, i) => { st.getCell('A' + (20 + i)).value = '• ' + t; st.mergeCells(`A${20 + i}:C${20 + i}`); });

    // ---- Lists (types & methods) --------------------------------------
    const ls = wb.addWorksheet('Lists', { properties: { tabColor: { argb: 'FFBDBDBD' } } });
    ls.columns = [{ header: 'Type', width: 18 }, { header: 'What it means', width: 52 }, { header: 'Allowed methods', width: 20 }, { header: 'Method', width: 10 }];
    header(ls.getRow(1));
    TYPES.forEach((t, i) => { ls.getCell('A' + (i + 2)).value = t.type; ls.getCell('B' + (i + 2)).value = t.hint; ls.getCell('C' + (i + 2)).value = t.methods.join(', '); });
    METHODS.forEach((m, i) => { ls.getCell('D' + (i + 2)).value = m; });

    // ---- Chart of Accounts ---------------------------------------------
    const coa = wb.addWorksheet('Chart of Accounts', { properties: { tabColor: { argb: GOLD } }, views: [{ state: 'frozen', ySplit: 3 }] });
    title(coa, biz + ' – Chart of Accounts', 'Edit names/codes in the app (Settings › Chart of accounts) and re-export. Grey rows are fixed system accounts.');
    coa.columns = [{ width: 10 }, { width: 34 }, { width: 20 }, { width: 22 }, { width: 46 }];
    coa.getRow(3).values = ['Code', 'Account name', 'Class', 'Report', 'Used for']; header(coa.getRow(3));
    const usedFor = { income: 'Sale', cos: 'Expense', opex: 'Expense', asset: 'Asset Purchase' };
    const sortedAcc = s.accounts.slice().sort((x, y) => String(x.code).localeCompare(String(y.code), undefined, { numeric: true }));
    const coaRows = SYSTEM_ACCOUNTS.map(a => [a.code, a.name, a.cls, 'Balance Sheet', 'Calculated automatically', true])
      .concat(sortedAcc.map(a => [a.code, a.name, CLASSES[a.cls], a.cls === 'asset' ? 'Balance Sheet' : 'P&L', 'Type = ' + usedFor[a.cls], false]))
      .sort((x, y) => String(x[0]).localeCompare(String(y[0]), undefined, { numeric: true }));
    coaRows.forEach((v, i) => {
      const row = coa.getRow(4 + i); row.values = v.slice(0, 5);
      if (v[5]) row.eachCell(c => { c.font = { color: { argb: 'FF888888' } }; });
    });
    const coaLast = 4 + coaRows.length + 200;
    const allCats = sortedAcc.map(a => a.name).concat(['Debtors', 'Creditors', 'Owner', 'Loan', 'Transfer']);
    coa.getCell('G3').value = 'Drop-down list'; coa.getColumn(7).width = 30; coa.getCell('G3').font = { bold: true, color: { argb: 'FF888888' } };
    allCats.forEach((c, i) => { coa.getCell('G' + (4 + i)).value = c; coa.getCell('G' + (4 + i)).font = { color: { argb: 'FF888888' } }; });

    // ---- Products ------------------------------------------------------
    const pr = wb.addWorksheet('Products', { properties: { tabColor: { argb: GOLD } }, views: [{ state: 'frozen', ySplit: 3 }] });
    title(pr, biz + ' – Products & price list');
    pr.columns = [{ width: 24 }, { width: 13 }, { width: 10 }, { width: 14 }, { width: 28 }];
    pr.getRow(3).values = ['Product', 'Fruit / Veg', 'Unit', 'Price', 'Sales account']; header(pr.getRow(3));
    const products = s.products || [];
    products.forEach((p, i) => {
      pr.getRow(4 + i).values = [p.name, p.kind, p.unit, Number(p.price) || 0, p.account || (p.kind === 'Fruit' ? 'Fruit sales' : 'Vegetable sales')];
      pr.getCell('D' + (4 + i)).numFmt = money;
    });

    // ---- Transactions --------------------------------------------------
    const tx = wb.addWorksheet('Transactions', { properties: { tabColor: { argb: GREEN } }, views: [{ state: 'frozen', ySplit: TX_FIRST - 1 }] });
    title(tx, biz + ' – Transactions', 'One row per transaction. Keep the date order. Drop-downs on Type, Category and Method.');
    const txCols = [['Date', 13, 'T_Date'], ['Type', 18, 'T_Type'], ['Category', 26, 'T_Category'], ['Description', 34, 'T_Desc'],
      ['Customer / Supplier', 22, 'T_Party'], ['Method', 10, 'T_Method'], ['Amount', 15, 'T_Amount'], ['Ref / Receipt no.', 16, 'T_Ref'],
      ['Product', 18, 'T_Product'], ['Qty', 9, 'T_Qty'], ['Unit price', 12, 'T_Price'],
      ['Supporting document', 26, 'T_Doc'], ['Entry ID (do not edit)', 16, 'T_Id']];
    txCols.forEach(([h, w, name], i) => {
      const L = colL(i + 1);
      tx.getColumn(i + 1).width = w;
      tx.getCell(L + (TX_FIRST - 1)).value = h;
      wb.definedNames.add(`Transactions!$${L}$${TX_FIRST}:$${L}$${MAXROW}`, name);
    });
    header(tx.getRow(TX_FIRST - 1));
    const rows = sortTx(data.transactions);
    rows.forEach((t, i) => {
      const r = tx.getRow(TX_FIRST + i);
      r.values = [isoToDate(t.date), t.type, t.category || '', t.description || '', t.party || '', t.method || '', Number(t.amount) || 0, t.ref || '', t.product || '', t.qty === '' || t.qty == null ? null : Number(t.qty), t.price === '' || t.price == null ? null : Number(t.price),
        t.doc && t.doc.name ? t.doc.name : 'MISSING', t.id];
      if (!(t.doc && t.doc.name)) r.getCell(12).font = { color: { argb: 'FFA3361F' }, bold: true };
      r.getCell(13).font = { color: { argb: 'FF999999' } };
    });
    tx.getColumn(1).numFmt = 'dd-mmm-yyyy';
    tx.getColumn(7).numFmt = money; tx.getColumn(11).numFmt = money;
    const lastValRow = Math.max(TX_FIRST + rows.length + 2000, 3000);
    tx.dataValidations.add(`B${TX_FIRST}:B${lastValRow}`, { type: 'list', allowBlank: true, formulae: [`Lists!$A$2:$A$${TYPES.length + 1}`], showErrorMessage: true, errorTitle: 'Type', error: 'Pick a type from the list' });
    tx.dataValidations.add(`F${TX_FIRST}:F${lastValRow}`, { type: 'list', allowBlank: true, formulae: ['"Cash,Bank,Credit"'], showErrorMessage: true, errorTitle: 'Method', error: 'Cash, Bank or Credit' });
    tx.dataValidations.add(`C${TX_FIRST}:C${lastValRow}`, { type: 'list', allowBlank: true, formulae: [`'Chart of Accounts'!$G$4:$G$${3 + allCats.length}`], showErrorMessage: false });
    tx.dataValidations.add(`I${TX_FIRST}:I${lastValRow}`, { type: 'list', allowBlank: true, formulae: [`Products!$A$4:$A$${Math.max(4, 3 + products.length + 100)}`], showErrorMessage: false });
    tx.autoFilter = { from: { row: TX_FIRST - 1, column: 1 }, to: { row: TX_FIRST - 1, column: 13 } };

    // ---- Profit & Loss -------------------------------------------------
    const pl = wb.addWorksheet('P&L', { properties: { tabColor: { argb: GREEN } }, views: [{ state: 'frozen', xSplit: 1, ySplit: 4 }] });
    title(pl, biz + ' – Profit & Loss');
    pl.getCell('A2').value = { formula: `"Year "&ReportYear&IF(Ccy="",""," – amounts in "&Ccy)` };
    pl.getCell('A2').font = { italic: true, color: { argb: 'FF666666' } };
    pl.getColumn(1).width = 34;
    for (let m = 1; m <= 12; m++) {
      const c = pl.getCell(4, m + 1);
      c.value = { formula: `DATE(ReportYear,${m},1)` }; c.numFmt = 'mmm';
      pl.getColumn(m + 1).width = 12;
    }
    pl.getCell('A4').value = 'Category'; pl.getCell(4, 14).value = 'Total'; pl.getColumn(14).width = 14;
    header(pl.getRow(4));
    let r = 5;
    const crit = L => `,T_Date,">="&${L}$4,T_Date,"<"&EDATE(${L}$4,1)`;
    const plRow = (label, f, style) => {
      pl.getCell('A' + r).value = label;
      for (let m = 1; m <= 12; m++) {
        const L = colL(m + 1);
        const c = pl.getCell(r, m + 1); c.value = { formula: f(L, r) }; c.numFmt = money;
      }
      const t = pl.getCell(r, 14); t.value = { formula: `SUM(B${r}:M${r})` }; t.numFmt = money; t.font = { bold: true };
      if (style === 'total') totalStyle(pl.getRow(r), 14);
      if (style === 'big') { totalStyle(pl.getRow(r), 14); pl.getRow(r).eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LIGHT } }; }); }
      return r++;
    };
    const section = label => { pl.getCell('A' + r).value = label; band(pl.getRow(r), 14); r++; };

    section('INCOME');
    const incStart = r;
    cats.income.forEach(c => plRow(c, L => `SUMIFS(T_Amount,T_Type,"Sale",T_Category,$A${r}${crit(L)})`));
    const incEnd = r - 1;
    plRow('Other / uncategorised income', (L, rr) => `SUMIFS(T_Amount,T_Type,"Sale"${crit(L)})-SUM(${L}${incStart}:${L}${rr - 1})`);
    const rInc = plRow('TOTAL INCOME', L => `SUM(${L}${incStart}:${L}${r - 1})`, 'total');
    r++;
    section('DIRECT COSTS (cost of production)');
    const cosStart = r;
    cats.cos.forEach(c => plRow(c, L => `SUMIFS(T_Amount,T_Type,"Expense",T_Category,$A${r}${crit(L)})`));
    const rCos = plRow('TOTAL DIRECT COSTS', L => `SUM(${L}${cosStart}:${L}${r - 1})`, 'total');
    r++;
    const rGP = plRow('GROSS PROFIT', L => `${L}${rInc}-${L}${rCos}`, 'big');
    r++;
    section('OPERATING EXPENSES');
    const opStart = r;
    cats.opex.forEach(c => plRow(c, L => `SUMIFS(T_Amount,T_Type,"Expense",T_Category,$A${r}${crit(L)})`));
    plRow('Other / uncategorised expenses', (L, rr) => `SUMIFS(T_Amount,T_Type,"Expense"${crit(L)})-${L}${rCos}-SUM(${L}${opStart}:${L}${rr - 1})`);
    const rOp = plRow('TOTAL OPERATING EXPENSES', L => `SUM(${L}${opStart}:${L}${r - 1})`, 'total');
    r++;
    const rNP = plRow('NET PROFIT / (LOSS)', L => `${L}${rGP}-${L}${rOp}`, 'big');
    pl.getCell('A' + r).value = 'Net margin %';
    for (let m = 1; m <= 13; m++) {
      const L = colL(m + 1); const c = pl.getCell(r, m + 1);
      c.value = { formula: `IF(${L}${rInc}=0,"",${L}${rNP}/${L}${rInc})` }; c.numFmt = '0.0%';
    }
    void incEnd;

    // ---- Balance Sheet -------------------------------------------------
    const bs = wb.addWorksheet('Balance Sheet', { properties: { tabColor: { argb: DARK } } });
    title(bs, biz + ' – Balance Sheet');
    bs.getCell('A2').value = { formula: `"As at "&TEXT(AsAt,"dd mmm yyyy")&IF(Ccy="",""," – amounts in "&Ccy)` };
    bs.getCell('A2').font = { italic: true, color: { argb: 'FF666666' } };
    bs.columns = [{ width: 40 }, { width: 18 }, { width: 18 }, { width: 50 }];
    const D = ',T_Date,"<="&AsAt';
    let b = 4;
    const bSec = label => { bs.getCell('A' + b).value = label; band(bs.getRow(b), 3); b++; };
    const bLine = (label, f, col, note) => {
      bs.getCell('A' + b).value = label;
      const c = bs.getCell(b, col || 2); c.value = { formula: f }; c.numFmt = money;
      if (note) { bs.getCell('D' + b).value = note; bs.getCell('D' + b).font = { color: { argb: 'FF888888' }, italic: true }; }
      return b++;
    };
    const bTot = (label, f) => { const rr = bLine(label, f, 3); totalStyle(bs.getRow(rr), 3); return rr; };
    bSec('NON-CURRENT ASSETS');
    const bFA = bLine('Fixed assets at cost', `OpenFA+SUMIFS(T_Amount,T_Type,"Asset Purchase"${D})`, 2, 'No depreciation applied');
    const bTFA = bTot('Total non-current assets', `B${bFA}`);
    b++;
    bSec('CURRENT ASSETS');
    const bDeb = bLine('Debtors (customers owe us)', `OpenDebtors+SUMIFS(T_Amount,T_Type,"Sale",T_Method,"Credit"${D})-SUMIFS(T_Amount,T_Type,"Debtor Receipt"${D})`);
    const bankLbl = 'Bank' + (s.bankName ? ' (' + s.bankName + ')' : '');
    const bBank = bLine(bankLbl, `OpenBank+${flowIn('Bank', D)}-(${flowOut('Bank', D)})`);
    const bCash = bLine('Cash on hand', `OpenCash+${flowIn('Cash', D)}-(${flowOut('Cash', D)})`);
    const bTCA = bTot('Total current assets', `SUM(B${bDeb}:B${bCash})`);
    b++;
    const bTA = bTot('TOTAL ASSETS', `C${bTFA}+C${bTCA}`);
    b++;
    bSec('LIABILITIES');
    const bCred = bLine('Creditors (we owe suppliers)', `OpenCreditors+SUMPRODUCT(SUMIFS(T_Amount,T_Type,{"Expense","Asset Purchase"},T_Method,"Credit"${D}))-SUMIFS(T_Amount,T_Type,"Creditor Payment"${D})`);
    const bLoan = bLine('Loans', `OpenLoans+SUMIFS(T_Amount,T_Type,"Loan Received"${D})-SUMIFS(T_Amount,T_Type,"Loan Repayment"${D})`);
    const bTL = bTot('TOTAL LIABILITIES', `SUM(B${bCred}:B${bLoan})`);
    b++;
    const bNA = bTot('NET ASSETS', `C${bTA}-C${bTL}`);
    bs.getRow(bNA).eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LIGHT } }; });
    b++;
    bSec("OWNER'S EQUITY");
    const Y0 = 'DATE(YEAR(AsAt),1,1)';
    const pf = c => `SUMIFS(T_Amount,T_Type,"Sale"${c})-SUMIFS(T_Amount,T_Type,"Expense"${c})`;
    const bOC = bLine('Opening capital', 'OpenCapital');
    bLine('Capital introduced', `SUMIFS(T_Amount,T_Type,"Capital In"${D})`);
    bLine('Less: drawings', `-SUMIFS(T_Amount,T_Type,"Drawings"${D})`);
    bLine('Retained profit brought forward', pf(`,T_Date,"<"&${Y0}`), 2, 'Profit before 1 Jan of the balance sheet year');
    const bCY = bLine('Profit / (loss) this year to date', pf(`,T_Date,">="&${Y0}${D}`));
    const bEq = bTot("TOTAL OWNER'S EQUITY", `SUM(B${bOC}:B${bCY})`);
    bs.getRow(bEq).eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: LIGHT } }; });
    b++;
    const bChk = bLine('Check (must be 0)', `ROUND(C${bNA}-C${bEq},2)`, 3);
    bs.getCell('D' + bChk).value = { formula: `IF(C${bChk}=0,"✔ Balanced","✖ Check Type/Method on Transactions")` };
    bs.getCell('A' + bChk).font = { italic: true };
    // Capital by owner / director (memo – already included in equity above)
    const owners = [...new Set(data.transactions.filter(t => t.type === 'Capital In' || t.type === 'Drawings').map(t => (t.party || '').trim()))]
      .sort((a, b) => a.localeCompare(b));
    if (owners.length) {
      b += 1; bs.getCell('A' + b).value = 'CAPITAL BY OWNER (memo)'; band(bs.getRow(b), 4); b++;
      const hr = bs.getRow(b); hr.values = ['Owner / director', 'Put in', 'Taken out', 'Net']; hr.font = { bold: true }; b++;
      const o0 = b;
      owners.forEach(name => {
        const r = bs.getRow(b);
        r.getCell(1).value = name || '(no name)';
        const pc = name ? `T_Party,$A${b}` : `T_Party,""`;
        r.getCell(2).value = { formula: `SUMIFS(T_Amount,T_Type,"Capital In",${pc}${D})` };
        r.getCell(3).value = { formula: `SUMIFS(T_Amount,T_Type,"Drawings",${pc}${D})` };
        r.getCell(4).value = { formula: `B${b}-C${b}` };
        [2, 3, 4].forEach(c => { r.getCell(c).numFmt = money; }); r.getCell(4).font = { bold: true };
        b++;
      });
      const tr = bs.getRow(b); tr.getCell(1).value = 'Total';
      [2, 3, 4].forEach(c => { const L = colL(c); tr.getCell(c).value = { formula: `SUM(${L}${o0}:${L}${b - 1})` }; tr.getCell(c).numFmt = money; });
      totalStyle(tr, 4); b++;
    }

    // ---- Cash Book (two-column: cash & bank) ---------------------------
    const cb = wb.addWorksheet('Cash Book', { properties: { tabColor: { argb: GOLD } }, views: [{ state: 'frozen', ySplit: 5 }] });
    title(cb, biz + ' – Cash Book');
    cb.getCell('A2').value = 'Every cash and bank movement in date order, with running balances. Credit sales/purchases do not appear until paid.';
    cb.getCell('A2').font = { italic: true, color: { argb: 'FF666666' } };
    cb.columns = [{ width: 13 }, { width: 44 }, { width: 22 }, { width: 14 }, { width: 14 }, { width: 14 }, { width: 15 }, { width: 14 }, { width: 14 }, { width: 15 }];
    cb.getCell('D3').value = 'CASH'; cb.mergeCells('D3:F3'); cb.getCell('G3').value = 'BANK'; cb.mergeCells('G3:I3');
    ['D3', 'G3'].forEach(a => { const c = cb.getCell(a); c.alignment = { horizontal: 'center' }; c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GOLD } }; });
    const cbH = cb.getRow(4); cbH.values = ['Date', 'Details', 'Customer / Supplier', 'In', 'Out', 'Balance', 'In', 'Out', 'Balance', 'Ref']; header(cbH);
    cbH.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: GOLD } }; });
    const r5 = cb.getRow(5);
    r5.getCell(1).value = { formula: 'OpenDate' }; r5.getCell(1).numFmt = 'dd-mmm-yyyy';
    r5.getCell(2).value = 'Balance brought forward';
    r5.getCell(6).value = { formula: 'OpenCash' }; r5.getCell(9).value = { formula: 'OpenBank' };
    band(r5, 10);
    const cbRows = Math.max(rows.length + 1000, 1500);
    const inList = arr(IN_TYPES), outList = arr(OUT_TYPES);
    for (let i = 0; i < cbRows; i++) {
      const cr = 6 + i, t = TX_FIRST + i, T = `Transactions!`;
      const has = `${T}$A${t}=""`;
      const isIn = `ISNUMBER(MATCH(${T}$B${t},${inList},0))`, isOut = `ISNUMBER(MATCH(${T}$B${t},${outList},0))`;
      const row = cb.getRow(cr);
      row.getCell(1).value = { formula: `IF(${has},"",${T}$A${t})` };
      row.getCell(2).value = { formula: `IF(${has},"",${T}$B${t}&IF(${T}$C${t}="",""," – "&${T}$C${t})&IF(${T}$D${t}="",""," – "&${T}$D${t}))` };
      row.getCell(3).value = { formula: `IF(${has},"",${T}$E${t}&"")` };
      row.getCell(4).value = { formula: `IF(${has},"",IF(OR(AND(${T}$F${t}="Cash",${isIn}),${T}$B${t}="Transfer to Cash"),${T}$G${t},0))` };
      row.getCell(5).value = { formula: `IF(${has},"",IF(OR(AND(${T}$F${t}="Cash",${isOut}),${T}$B${t}="Transfer to Bank"),${T}$G${t},0))` };
      row.getCell(6).value = { formula: `IF(${has},"",F${cr - 1}+D${cr}-E${cr})` };
      row.getCell(7).value = { formula: `IF(${has},"",IF(OR(AND(${T}$F${t}="Bank",${isIn}),${T}$B${t}="Transfer to Bank"),${T}$G${t},0))` };
      row.getCell(8).value = { formula: `IF(${has},"",IF(OR(AND(${T}$F${t}="Bank",${isOut}),${T}$B${t}="Transfer to Cash"),${T}$G${t},0))` };
      row.getCell(9).value = { formula: `IF(${has},"",I${cr - 1}+G${cr}-H${cr})` };
      row.getCell(10).value = { formula: `IF(${has},"",${T}$H${t}&"")` };
    }
    cb.getColumn(1).numFmt = 'dd-mmm-yyyy';
    [4, 5, 6, 7, 8, 9].forEach(c => { cb.getColumn(c).numFmt = money; });
    [6, 9].forEach(c => { cb.getColumn(c).font = { bold: true }; });
    const last = 5 + cbRows;
    cb.getCell('B3').value = { formula: `"Closing:  cash "&TEXT(OpenCash+SUM(D6:D${last})-SUM(E6:E${last}),"#,##0.00")&"   |   bank "&TEXT(OpenBank+SUM(G6:G${last})-SUM(H6:H${last}),"#,##0.00")` };
    cb.getCell('B3').font = { bold: true };

    // ---- Bank & Cash (monthly + reconciliation) ------------------------
    const bc = wb.addWorksheet('Bank & Cash', { properties: { tabColor: { argb: DARK } } });
    title(bc, biz + ' – Bank & Cash Tracker');
    bc.getCell('A2').value = { formula: `"Year "&ReportYear&IF(Ccy="",""," – amounts in "&Ccy)` };
    bc.getCell('A2').font = { italic: true, color: { argb: 'FF666666' } };
    bc.columns = [{ width: 12 }, { width: 15 }, { width: 14 }, { width: 14 }, { width: 15 }, { width: 3 }, { width: 15 }, { width: 14 }, { width: 14 }, { width: 15 }, { width: 3 }, { width: 16 }];
    bc.getCell('B4').value = 'CASH ON HAND'; bc.mergeCells('B4:E4'); bc.getCell('G4').value = 'BANK'; bc.mergeCells('G4:J4'); bc.getCell('L4').value = 'TOTAL';
    ['B4', 'G4', 'L4'].forEach(a => { const c = bc.getCell(a); c.alignment = { horizontal: 'center' }; c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: DARK } }; });
    const bcH = bc.getRow(5); bcH.values = ['Month', 'Opening', 'Money in', 'Money out', 'Closing', '', 'Opening', 'Money in', 'Money out', 'Closing', '', 'Cash + Bank'];
    header(bcH); bcH.getCell(6).fill = bcH.getCell(11).fill = undefined;
    bcH.eachCell(c => { if (c.value) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: DARK } }; });
    for (let m = 1; m <= 12; m++) {
      const rr = 5 + m, row = bc.getRow(rr);
      row.getCell(1).value = { formula: `DATE(ReportYear,${m},1)` }; row.getCell(1).numFmt = 'mmm yyyy';
      const mc = `,T_Date,">="&$A${rr},T_Date,"<"&EDATE($A${rr},1)`;
      const before = `,T_Date,"<"&$A${rr}`;
      if (m === 1) {
        row.getCell(2).value = { formula: `OpenCash+${flowIn('Cash', before)}-(${flowOut('Cash', before)})` };
        row.getCell(7).value = { formula: `OpenBank+${flowIn('Bank', before)}-(${flowOut('Bank', before)})` };
      } else {
        row.getCell(2).value = { formula: `E${rr - 1}` };
        row.getCell(7).value = { formula: `J${rr - 1}` };
      }
      row.getCell(3).value = { formula: flowIn('Cash', mc) };
      row.getCell(4).value = { formula: flowOut('Cash', mc) };
      row.getCell(5).value = { formula: `B${rr}+C${rr}-D${rr}` };
      row.getCell(8).value = { formula: flowIn('Bank', mc) };
      row.getCell(9).value = { formula: flowOut('Bank', mc) };
      row.getCell(10).value = { formula: `G${rr}+H${rr}-I${rr}` };
      row.getCell(12).value = { formula: `E${rr}+J${rr}` };
      [2, 3, 4, 5, 7, 8, 9, 10, 12].forEach(c => { row.getCell(c).numFmt = money; });
      [5, 10, 12].forEach(c => { row.getCell(c).font = { bold: true }; });
    }
    const tr = bc.getRow(18); tr.getCell(1).value = 'Year';
    [3, 4, 8, 9].forEach(c => { const L = colL(c); tr.getCell(c).value = { formula: `SUM(${L}6:${L}17)` }; tr.getCell(c).numFmt = money; });
    totalStyle(tr, 12);

    bc.getCell('A21').value = 'RECONCILIATION'; band(bc.getRow(21), 12);
    bc.getCell('A22').value = { formula: `"As at "&TEXT(AsAt,"dd mmm yyyy")&" (balance sheet date on Settings)"` };
    const rec = [
      [23, bankLbl + ' balance per books', `'Balance Sheet'!B${bBank}`, false],
      [24, 'Bank balance per bank statement', null, true],
      [25, 'Difference (investigate if not 0)', 'IF(B24="","",B24-B23)', false],
      [27, 'Cash per books', `'Balance Sheet'!B${bCash}`, false],
      [28, 'Cash physically counted', null, true],
      [29, 'Cash over / (short)', 'IF(B28="","",B28-B27)', false],
    ];
    rec.forEach(([rr, label, f, isInput]) => {
      bc.getCell('A' + rr).value = label; bc.mergeCells(`A${rr}:A${rr}`);
      const c = bc.getCell('B' + rr); if (f) c.value = { formula: f }; c.numFmt = money;
      if (isInput) { c.fill = input; bc.getCell('C' + rr).value = '← type it in'; bc.getCell('C' + rr).font = { color: { argb: 'FF888888' } }; }
    });
    bc.getColumn(1).width = 34;
    [25, 29].forEach(rr => { bc.getCell('A' + rr).font = bc.getCell('B' + rr).font = { bold: true }; });

    // ---- Sales by Product ----------------------------------------------
    const sp = wb.addWorksheet('Sales by Product', { properties: { tabColor: { argb: GOLD } }, views: [{ state: 'frozen', xSplit: 1, ySplit: 4 }] });
    title(sp, biz + ' – Sales by Product');
    sp.getCell('A2').value = { formula: `"Year "&ReportYear&" – sales value per month (sales entered with a product)"` };
    sp.getCell('A2').font = { italic: true, color: { argb: 'FF666666' } };
    sp.getColumn(1).width = 24; sp.getColumn(2).width = 10;
    sp.getCell('A4').value = 'Product'; sp.getCell('B4').value = 'Qty (yr)';
    for (let m = 1; m <= 12; m++) { const c = sp.getCell(4, m + 2); c.value = { formula: `DATE(ReportYear,${m},1)` }; c.numFmt = 'mmm'; sp.getColumn(m + 2).width = 11; }
    sp.getCell(4, 15).value = 'Total'; sp.getColumn(15).width = 14; sp.getCell(4, 16).value = 'Avg price'; sp.getColumn(16).width = 12;
    [[17, 'Qty bought', 11], [18, 'Purchase cost', 14], [19, 'Avg cost', 12], [20, 'Gross margin', 14]].forEach(([c, h, w]) => { sp.getCell(4, c).value = h; sp.getColumn(c).width = w; });
    header(sp.getRow(4));
    const yr = `,T_Date,">="&DATE(ReportYear,1,1),T_Date,"<"&DATE(ReportYear+1,1,1)`;
    let spr = 5;
    products.forEach(p => {
      sp.getCell('A' + spr).value = p.name;
      sp.getCell('B' + spr).value = { formula: `SUMIFS(T_Qty,T_Type,"Sale",T_Product,$A${spr}${yr})` };
      for (let m = 1; m <= 12; m++) {
        const L = colL(m + 2), c = sp.getCell(spr, m + 2);
        c.value = { formula: `SUMIFS(T_Amount,T_Type,"Sale",T_Product,$A${spr},T_Date,">="&${L}$4,T_Date,"<"&EDATE(${L}$4,1))` }; c.numFmt = money;
      }
      const t = sp.getCell(spr, 15); t.value = { formula: `SUM(C${spr}:N${spr})` }; t.numFmt = money; t.font = { bold: true };
      const a = sp.getCell(spr, 16); a.value = { formula: `IF(B${spr}=0,"",O${spr}/B${spr})` }; a.numFmt = money;
      sp.getCell(spr, 17).value = { formula: `SUMIFS(T_Qty,T_Type,"Expense",T_Product,$A${spr}${yr})` };
      sp.getCell(spr, 18).value = { formula: `SUMIFS(T_Amount,T_Type,"Expense",T_Product,$A${spr}${yr})` }; sp.getCell(spr, 18).numFmt = money;
      sp.getCell(spr, 19).value = { formula: `IF(Q${spr}=0,"",R${spr}/Q${spr})` }; sp.getCell(spr, 19).numFmt = money;
      sp.getCell(spr, 20).value = { formula: `O${spr}-R${spr}` }; sp.getCell(spr, 20).numFmt = money; sp.getCell(spr, 20).font = { bold: true };
      spr++;
    });
    const spT = sp.getRow(spr); spT.getCell(1).value = 'TOTAL';
    for (let c = 3; c <= 15; c++) { const L = colL(c); spT.getCell(c).value = { formula: `SUM(${L}5:${L}${spr - 1})` }; spT.getCell(c).numFmt = money; }
    [18, 20].forEach(c => { const L = colL(c); spT.getCell(c).value = { formula: `SUM(${L}5:${L}${spr - 1})` }; spT.getCell(c).numFmt = money; });
    totalStyle(spT, 20);
    sp.getCell('A' + (spr + 1)).value = 'Sales without a product';
    for (let c = 3; c <= 15; c++) {
      const L = colL(c);
      sp.getCell(spr + 1, c).value = c === 15 ? { formula: `SUM(C${spr + 1}:N${spr + 1})` }
        : { formula: `SUMIFS(T_Amount,T_Type,"Sale",T_Date,">="&${L}$4,T_Date,"<"&EDATE(${L}$4,1))-${L}${spr}` };
      sp.getCell(spr + 1, c).numFmt = money;
    }
    sp.getRow(spr + 1).font = { italic: true, color: { argb: 'FF777777' } };

    // ---- Suppliers -----------------------------------------------------
    const su = wb.addWorksheet('Suppliers', { properties: { tabColor: { argb: GOLD } }, views: [{ state: 'frozen', ySplit: 3 }] });
    title(su, biz + ' – Suppliers');
    su.columns = [{ width: 24 }, { width: 15 }, { width: 17 }, { width: 22 }, { width: 28 }, { width: 15 }, { width: 15 }, { width: 15 }];
    su.getRow(3).values = ['Supplier', 'Phone', 'Mobile money no.', 'Mobile money name', 'Notes', 'Purchases', 'Paid on account', 'We owe']; header(su.getRow(3));
    const suppliers = (s.suppliers || []).slice();
    data.transactions.forEach(t => { if (['Expense', 'Asset Purchase', 'Creditor Payment'].includes(t.type) && t.party && !suppliers.some(x => x.name === t.party) && t.product) suppliers.push({ name: t.party }); });
    suppliers.forEach((x, i) => {
      const r = 4 + i, row = su.getRow(r);
      row.values = [x.name, x.phone || '', x.momo || '', x.momoName || '', x.notes || ''];
      row.getCell(6).value = { formula: `SUMPRODUCT(SUMIFS(T_Amount,T_Type,{"Expense","Asset Purchase"},T_Party,$A${r}${D}))` };
      row.getCell(7).value = { formula: `SUMIFS(T_Amount,T_Type,"Creditor Payment",T_Party,$A${r}${D})` };
      row.getCell(8).value = { formula: `SUMPRODUCT(SUMIFS(T_Amount,T_Type,{"Expense","Asset Purchase"},T_Method,"Credit",T_Party,$A${r}${D}))-G${r}` };
      [6, 7, 8].forEach(c => { row.getCell(c).numFmt = money; });
    });
    // purchases by supplier & item
    const pb = wb.addWorksheet('Purchases by Supplier', { properties: { tabColor: { argb: GOLD } }, views: [{ state: 'frozen', ySplit: 4 }] });
    title(pb, biz + ' – What each supplier supplied');
    pb.getCell('A2').value = { formula: `"Up to "&TEXT(AsAt,"dd mmm yyyy")&IF(Ccy="",""," – amounts in "&Ccy)` };
    pb.getCell('A2').font = { italic: true, color: { argb: 'FF666666' } };
    pb.columns = [{ width: 24 }, { width: 26 }, { width: 12 }, { width: 10 }, { width: 16 }, { width: 14 }];
    pb.getRow(4).values = ['Supplier', 'Item / account', 'Qty', 'Unit', 'Amount', 'Avg cost']; header(pb.getRow(4));
    const combos = [];
    data.transactions.filter(t => (t.type === 'Expense' || t.type === 'Asset Purchase') && t.party).forEach(t => {
      const item = t.product || t.category || '';
      if (!combos.some(c => c[0] === t.party && c[1] === item && c[2] === !!t.product)) combos.push([t.party, item, !!t.product]);
    });
    combos.sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
    let pr2 = 5;
    combos.forEach(([party, item, isProd]) => {
      const row = pb.getRow(pr2), f = isProd ? 'T_Product' : 'T_Category';
      const extra = isProd ? '' : ',T_Product,""';
      row.getCell(1).value = party; row.getCell(2).value = item;
      row.getCell(3).value = isProd ? { formula: `SUMPRODUCT(SUMIFS(T_Qty,T_Type,{"Expense","Asset Purchase"},T_Party,$A${pr2},${f},$B${pr2}${D}))` } : null;
      const p = (products || []).find(x => x.name === item); row.getCell(4).value = isProd && p ? p.unit : '';
      row.getCell(5).value = { formula: `SUMPRODUCT(SUMIFS(T_Amount,T_Type,{"Expense","Asset Purchase"},T_Party,$A${pr2},${f},$B${pr2}${extra}${D}))` };
      row.getCell(6).value = isProd ? { formula: `IF(C${pr2}=0,"",E${pr2}/C${pr2})` } : null;
      [5, 6].forEach(c => { row.getCell(c).numFmt = money; });
      pr2++;
    });
    if (combos.length) { const t = pb.getRow(pr2); t.getCell(1).value = 'TOTAL'; t.getCell(5).value = { formula: `SUM(E5:E${pr2 - 1})` }; t.getCell(5).numFmt = money; totalStyle(t, 6); }
    else pb.getCell('A5').value = 'No purchases with a supplier yet.';

    // sheet order: put the reports first
    const order = ['Transactions', 'P&L', 'Balance Sheet', 'Cash Book', 'Bank & Cash', 'Sales by Product', 'Purchases by Supplier', 'Suppliers', 'Products', 'Chart of Accounts', 'Settings', 'Lists'];
    wb.worksheets.forEach(w => { w.orderNo = order.indexOf(w.name); });
    wb.views = [{ activeTab: 0 }];
    return wb;
  }

  // ------------------------------------------------------ excel reader --
  function cellVal(c) {
    let v = c && c.value;
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      if ('result' in v) v = v.result; else if (v.richText) v = v.richText.map(x => x.text).join(''); else if ('text' in v) v = v.text;
    }
    return v;
  }
  function toIso(v) {
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if (typeof v === 'number') { const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000); return d.toISOString().slice(0, 10); }
    if (typeof v === 'string') {
      const m = v.trim().match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[0];
      const d = new Date(v); if (!isNaN(d)) return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())).toISOString().slice(0, 10);
    }
    return null;
  }

  async function readWorkbook(ExcelJS, buffer, current) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    const tx = wb.getWorksheet('Transactions');
    if (!tx) throw new Error('No "Transactions" sheet found – is this an Agrigessa workbook?');
    const data = migrate(JSON.parse(JSON.stringify(current || defaultData())));
    const st = wb.getWorksheet('Settings');
    if (st) {
      const g = a => cellVal(st.getCell(a));
      data.settings.business = g('B3') || data.settings.business;
      data.settings.currency = g('B4') || '';
      data.settings.bankName = String(g('B7') || '');
      if (g('B17') != null) data.settings.email = String(g('B17') || '');
      const o = data.settings.opening;
      o.date = toIso(g('B9')) || o.date;
      o.cash = +g('B10') || 0; o.bank = +g('B11') || 0; o.debtors = +g('B12') || 0;
      o.fixedAssets = +g('B13') || 0; o.creditors = +g('B14') || 0; o.loans = +g('B15') || 0;
    }
    const out = [], problems = [];
    const prev = {}; ((current && current.transactions) || []).forEach(t => { prev[t.id] = t; });
    const known = TYPES.map(t => t.type);
    for (let i = TX_FIRST; i <= tx.rowCount; i++) {
      const row = tx.getRow(i);
      const d = toIso(cellVal(row.getCell(1)));
      const type = String(cellVal(row.getCell(2)) || '').trim();
      const amount = Number(cellVal(row.getCell(7)));
      if (!d && !type && !amount) continue;
      if (!d || !known.includes(type) || !(amount >= 0)) { problems.push(`Row ${i} skipped (date/type/amount not valid)`); continue; }
      const xid = String(cellVal(row.getCell(13)) || '').trim();
      const old = xid && prev[xid];
      out.push({
        id: xid || 'x' + i + '-' + Math.random().toString(36).slice(2, 8), created: old ? old.created : i,
        doc: old && old.doc ? old.doc : null,
        date: d, type,
        category: String(cellVal(row.getCell(3)) || ''), description: String(cellVal(row.getCell(4)) || ''),
        party: String(cellVal(row.getCell(5)) || ''), method: String(cellVal(row.getCell(6)) || ''),
        amount: r2(amount), ref: String(cellVal(row.getCell(8)) || ''),
        product: String(cellVal(row.getCell(9)) || ''), qty: cellVal(row.getCell(10)) ?? '', price: cellVal(row.getCell(11)) ?? '',
      });
      if (old && old.group) out[out.length - 1].group = old.group;
    }
    const sw = wb.getWorksheet('Suppliers');
    if (sw) {
      const list = [];
      for (let i = 4; i <= sw.rowCount; i++) {
        const g = c => String(cellVal(sw.getRow(i).getCell(c)) ?? '').trim();
        if (g(1)) list.push({ name: g(1), phone: g(2), momo: g(3), momoName: g(4), notes: g(5) });
      }
      const oldSup = {}; (data.settings.suppliers || []).forEach(x => { oldSup[x.name] = x; });
      list.forEach(x => { if (oldSup[x.name] && oldSup[x.name].email) x.email = oldSup[x.name].email; });
      if (list.length) data.settings.suppliers = list;
    }
    // Chart of accounts & products, if the sheets are there.
    const coa = wb.getWorksheet('Chart of Accounts');
    if (coa) {
      const clsBy = Object.fromEntries(Object.entries(CLASSES).map(([k, v]) => [v.toLowerCase(), k]));
      const acc = [];
      for (let i = 4; i <= coa.rowCount; i++) {
        const code = String(cellVal(coa.getRow(i).getCell(1)) ?? '').trim(), name = String(cellVal(coa.getRow(i).getCell(2)) ?? '').trim();
        const cls = clsBy[String(cellVal(coa.getRow(i).getCell(3)) ?? '').trim().toLowerCase()];
        if (name && cls) acc.push({ code, name, cls });
      }
      if (acc.length) data.settings.accounts = acc;
    }
    const pr = wb.getWorksheet('Products');
    if (pr) {
      const list = [];
      for (let i = 4; i <= pr.rowCount; i++) {
        const g = c => cellVal(pr.getRow(i).getCell(c));
        const name = String(g(1) ?? '').trim();
        if (name) list.push({ name, kind: String(g(2) || 'Vegetable'), unit: String(g(3) || ''), price: +g(4) || 0, account: String(g(5) || '') });
      }
      const oldIcons = {}; ((current && current.settings && current.settings.products) || []).forEach(p => { if (p.icon) oldIcons[p.name] = p.icon; });
      list.forEach(p => { if (oldIcons[p.name]) p.icon = oldIcons[p.name]; });
      if (list.length) data.settings.products = list;
    }
    // Any account used on a row but missing from the chart is added.
    const accts = data.settings.accounts;
    out.forEach(t => {
      if (!t.category || accts.some(a => a.name === t.category)) return;
      const cls = t.type === 'Sale' ? 'income' : t.type === 'Expense' ? 'opex' : t.type === 'Asset Purchase' ? 'asset' : null;
      if (cls) accts.push({ code: '', name: t.category, cls });
    });
    data.transactions = out;
    return { data, problems };
  }

  // ------------------------------------------------ WhatsApp orders --
  // Turns a pasted WhatsApp message (free text or an order code) into draft
  // entries for the user to check. Never saves anything by itself.
  const MONTHS_RE = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const ACCOUNT_HINTS = [
    [/transport|delivery|boda|lorry|truck|fare/, 'Transport & delivery costs'], [/sack|rope|packag|crate|bag(s)?\b|polythene/, 'Packaging & crates'],
    [/regist|licen[cs]e|permit|name reservation|ursb|trading/, 'Licences & permits'], [/fuel|petrol|diesel/, 'Vehicle running costs'],
    [/labou?r|casual|porter|loader/, 'Casual labour'], [/salary|wage/, 'Salaries & wages'], [/rent|lease/, 'Rent & land lease'],
    [/airtime|data bundle|phone|internet/, 'Phone & internet'], [/bank charge|withdraw(al)? fee|ledger fee/, 'Bank charges'],
    [/repair|maint/, 'Repairs & maintenance'], [/electric|power|yaka|umeme/, 'Electricity'], [/advert|marketing|poster/, 'Marketing'],
  ];
  function parseNum(str) {
    const m = String(str).toLowerCase().replace(/,/g, '').match(/^(\d+(?:\.\d+)?)(k|m)?$/);
    if (!m) return NaN;
    return Number(m[1]) * (m[2] === 'k' ? 1e3 : m[2] === 'm' ? 1e6 : 1);
  }
  function parseOrders(text, settings, transactions, todayIso) {
    settings = migrate({ settings: JSON.parse(JSON.stringify(settings)), transactions: [] }).settings;
    const lines = String(text || '').replace(/\r/g, '').split('\n').map(l => l.trim());
    const chunks = [];
    if (lines.some(l => /^#/.test(l))) lines.forEach(l => { if (/^#/.test(l)) chunks.push(l); else if (l && chunks.length) chunks[chunks.length - 1] += ' ' + l; });
    else { const all = lines.filter(Boolean).join(' '); if (all) chunks.push(all); }
    const parties = [...new Set((settings.suppliers || []).map(s => s.name).concat((transactions || []).map(t => t.party)).filter(Boolean))]
      .sort((a, b) => b.length - a.length);
    const prodNames = [];
    (settings.products || []).forEach(p => {
      const al = [p.name];
      const inParen = p.name.match(/\(([^)]+)\)/); if (inParen) al.push(inParen[1]);
      al.push(p.name.replace(/\s*\([^)]*\)/, ''));
      al.forEach(a => { const base = a.toLowerCase().trim(); if (!base) return; prodNames.push([base, p]); if (base.endsWith('s')) prodNames.push([base.slice(0, -1), p]); if (base.endsWith('es')) prodNames.push([base.slice(0, -2), p]); });
    });
    prodNames.sort((a, b) => b[0].length - a[0].length);
    const cats = catsOf(settings);
    return chunks.map(raw => {
      const warn = [];
      let t = raw.replace(/\*|_|~/g, ' ').replace(/\s+/g, ' ').trim();
      let low = t.toLowerCase();
      // type
      let type = null;
      const tag = (low.match(/^#\s*([a-z]+)/) || [])[1];
      const tagMap = { sale: 'Sale', sold: 'Sale', order: 'Sale', sell: 'Sale', buy: 'Expense', purchase: 'Expense', bought: 'Expense', exp: 'Expense', expense: 'Expense', pay: 'Creditor Payment', paid: 'Creditor Payment', receipt: 'Debtor Receipt', received: 'Debtor Receipt', capital: 'Capital In', drawings: 'Drawings', loan: 'Loan Received', deposit: 'Transfer to Bank', withdraw: 'Transfer to Cash' };
      if (tag && tagMap[tag]) type = tagMap[tag];
      if (!type) {
        if (/capital|contribut/.test(low)) type = 'Capital In';
        else if (/\b(received|receive|payment)\b.*\bfrom\b|\bpaid us\b/.test(low)) type = 'Debtor Receipt';
        else if (/\b(paid|payment|pay) to\b/.test(low) && !/\b(buy|bought|purchase)/.test(low)) type = 'Creditor Payment';
        else if (/\b(deposit(ed)?|banked)\b|transfer to bank/.test(low)) type = 'Transfer to Bank';
        else if (/\bwithdr[ae]w/.test(low)) type = 'Transfer to Cash';
        else if (/\b(buy|bought|purchas\w*|supplied|supply|stock from)\b/.test(low)) type = 'Expense';
        else if (/\b(sale|sold|sell|order(ed)?|supply to)\b/.test(low)) type = 'Sale';
        else if (ACCOUNT_HINTS.some(([rx]) => rx.test(low))) type = 'Expense';
        else if (/\bdeliver\w*\b/.test(low)) type = 'Sale';
        else if (/\b(expense|paid for|spent|cost)\b/.test(low)) type = 'Expense';
        else { type = 'Sale'; warn.push('Type guessed as Sale'); }
      }
      // remove phone numbers so they are not read as amounts
      t = t.replace(/\b(?:\+?256|0)7\d{8}\b/g, ' '); low = t.toLowerCase();
      // date
      let date = null;
      let m = low.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
      if (m) date = `${m[1]}-${m[2]}-${m[3]}`;
      if (!date && (m = low.match(/\b(\d{1,2})[\/.](\d{1,2})(?:[\/.](\d{2,4}))?\b/))) {
        const y = m[3] ? (m[3].length === 2 ? '20' + m[3] : m[3]) : todayIso.slice(0, 4);
        date = `${y}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
      }
      if (!date && (m = low.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+(\d{4}))?/))) {
        date = `${m[3] || todayIso.slice(0, 4)}-${String(MONTHS_RE[m[2]]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
      }
      if (m && date) { t = t.replace(new RegExp(m[0].replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&'), 'i'), ' '); low = t.toLowerCase(); }
      if (!date) {
        if (/\byesterday\b/.test(low)) { const d = new Date(todayIso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); date = d.toISOString().slice(0, 10); }
        else { date = todayIso; if (!/\btoday\b/.test(low)) warn.push('No date found – set to today'); }
      }
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || isNaN(new Date(date + 'T00:00:00Z'))) { date = todayIso; warn.push('Date not understood – set to today'); }
      // reference
      let ref = '';
      if ((m = t.match(/\b(?:ref|inv(?:oice)?|receipt|rcpt|no\.?)\s*[:#]?\s*([A-Za-z0-9-]+)/i))) { ref = m[1]; t = t.replace(m[0], ' '); low = t.toLowerCase(); }
      // method
      let method = null;
      if (/\b(on )?credit\b|\bon account\b|\bunpaid\b|\bpay later\b|\bowes?\b/.test(low)) method = 'Credit';
      else if (/\bbank\b|\bdfcu\b|\bcheque\b|\beft\b/.test(low) && type !== 'Transfer to Bank' && type !== 'Transfer to Cash') method = 'Bank';
      else if (/\bcash\b|\bmomo\b|mobile money|airtel money|mtn money/.test(low)) method = 'Cash';
      const viaMomo = /\bmomo\b|mobile money|airtel money|mtn money/.test(low);
      // party
      let party = '';
      for (const p of parties) if (low.includes(p.toLowerCase())) { party = p; break; }
      if (!party && /\|/.test(t)) {
        const f = t.split('|').map(x => x.trim()).filter(x => x && !/^#/.test(x) && !/\d/.test(x) && !/^(cash|bank|credit|momo|mobile money)$/i.test(x));
        if (f.length) party = f[0];
      }
      if (!party && (m = t.match(/\b(?:to|from|by|for|customer|supplier|client)[:\s]+([A-Z][\w'.&-]*(?:\s+[A-Z][\w'.&-]*){0,3})/))) party = m[1].trim();
      // product
      let product = null, prodIdx = -1, prodLen = 0;
      for (const [name, p] of prodNames) {
        const re = new RegExp('\\b' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:e?s)?\\b', 'i');
        const mm = low.match(re); if (mm) { product = p; prodIdx = mm.index; prodLen = mm[0].length; break; }
      }
      // numbers
      let price = null, amount = null, qty = null;
      const numRe = '(\\d[\\d,]*(?:\\.\\d+)?\\s*[km]?)\\b';
      if ((m = low.match(new RegExp('(?:@|\\bat\\b|\\beach\\b|\\bper\\b|\\bx\\b)\\s*(?:ugx|shs?)?\\s*' + numRe)))) { price = parseNum(m[1].replace(/\s/g, '')); low = low.replace(m[0], ' '); }
      if ((m = low.match(new RegExp('(?:=|\\btotal(?:ling)?\\b|\\bamount\\b|\\bworth\\b)\\s*(?:of\\s*)?(?:ugx|shs?)?\\s*' + numRe)))) { amount = parseNum(m[1].replace(/\s/g, '')); low = low.replace(m[0], ' '); }
      if (price == null && (m = low.match(new RegExp(numRe + '\\s*(?:ugx|shs?|/=)?\\s*(?:each|per\\s+\\w+)')))) { price = parseNum(m[1].replace(/\s/g, '')); low = low.replace(m[0], ' '); }
      const nums = []; const re = new RegExp(numRe, 'g'); let nm;
      while ((nm = re.exec(low))) { const v = parseNum(nm[1].replace(/\s/g, '')); if (!isNaN(v)) nums.push({ v, i: nm.index }); }
      if (product) {
        // the number nearest to the product name is the quantity
        if (nums.length && price != null && amount == null) { const n = nums.sort((a, b) => Math.abs(a.i - prodIdx) - Math.abs(b.i - prodIdx))[0]; qty = n.v; }
        else if (nums.length && amount != null && price == null) { const n = nums.sort((a, b) => Math.abs(a.i - prodIdx) - Math.abs(b.i - prodIdx))[0]; qty = n.v; }
        else if (nums.length >= 2 && price == null && amount == null) { const s2 = nums.slice().sort((a, b) => a.v - b.v); qty = s2[0].v; amount = s2[s2.length - 1].v; }
        else if (nums.length === 1 && price == null && amount == null) {
          qty = nums[0].v;
          if (product.price && type === 'Sale') { price = product.price; warn.push('Price taken from the product list'); } else warn.push('Enter the price or total');
        }
        else if (nums.length) qty = nums[0].v;
      } else if (nums.length && amount == null) {
        amount = nums.sort((a, b) => b.v - a.v)[0].v;
      }
      if (product && price == null && qty && amount == null && product.price && type === 'Sale') { price = product.price; warn.push('Price taken from the product list'); }
      if (amount == null && qty != null && price != null) amount = r2(qty * price);
      if (price == null && qty && amount != null) price = r2(amount / qty);
      if (amount == null || !(amount > 0)) warn.push('No amount found – enter it');
      // account
      let category = '';
      if (type === 'Sale') {
        category = product ? (product.account || (product.kind === 'Fruit' ? 'Fruit sales' : product.kind === 'Vegetable' ? 'Vegetable sales' : '')) : '';
        if (!cats.income.includes(category)) category = cats.income.find(c => low.includes(c.toLowerCase())) || '';
      } else if (type === 'Expense') {
        if (product) category = product.kind === 'Vegetable' ? 'Produce purchases - vegetables' : 'Produce purchases - fruit';
        if (!category || !cats.cos.concat(cats.opex).includes(category)) {
          category = '';
          for (const [rx, acc] of ACCOUNT_HINTS) if (rx.test(raw.toLowerCase()) && cats.cos.concat(cats.opex).includes(acc)) { category = acc; break; }
          if (!category) category = cats.cos.concat(cats.opex).find(c => low.includes(c.toLowerCase())) || '';
        }
      }
      if ((type === 'Sale' || type === 'Expense') && !category) warn.push('Choose the account');
      const T = TYPES.find(x => x.type === type);
      if (!method) { method = T.methods.includes('Cash') ? 'Cash' : T.methods[0]; warn.push('Payment method assumed: ' + method); }
      if (!T.methods.includes(method)) method = T.methods[0];
      if (!party && ['Sale', 'Expense', 'Debtor Receipt', 'Creditor Payment'].includes(type)) warn.push(type === 'Sale' || type === 'Debtor Receipt' ? 'No customer found' : 'No supplier found');
      const coded = /^#\s*\w+/.test(raw);
      const what = product ? `${product.name}${qty != null ? ' ' + qty + (product.unit ? ' ' + product.unit + (qty === 1 || /^(each|kg|g|l|ltr|s.*s)$|s$/i.test(product.unit) || product.unit.length < 3 ? '' : 's') : '') : ''}${price != null ? ' @ ' + r2(price) : ''}` : '';
      const description = (coded ? [what || (type === 'Expense' ? category : ''), 'WhatsApp order'].filter(Boolean).join(' – ')
        : raw.replace(/\s+/g, ' ').trim().slice(0, 140)) + (viaMomo ? ' (via mobile money)' : '');
      const sysCat = { 'Debtor Receipt': 'Debtors', 'Creditor Payment': 'Creditors', 'Capital In': 'Owner', 'Drawings': 'Owner', 'Loan Received': 'Loan', 'Loan Repayment': 'Loan', 'Transfer to Bank': 'Transfer', 'Transfer to Cash': 'Transfer' };
      return { raw, type, date, party, product: product ? product.name : '', qty: qty == null ? '' : qty, price: price == null ? '' : price,
        amount: amount == null ? '' : r2(amount), method, category: category || sysCat[type] || '', ref, description, warnings: warn };
    });
  }
  // The compact code staff can send on WhatsApp and the app can read back.
  function orderCode(t) {
    const tag = { 'Sale': 'SALE', 'Expense': t.product ? 'BUY' : 'EXP', 'Debtor Receipt': 'RECEIPT', 'Creditor Payment': 'PAY', 'Capital In': 'CAPITAL', 'Drawings': 'DRAWINGS', 'Loan Received': 'LOAN', 'Transfer to Bank': 'DEPOSIT', 'Transfer to Cash': 'WITHDRAW' }[t.type] || 'EXP';
    const [y, mo, d] = t.date.split('-');
    const parts = ['#' + tag, `${d}/${mo}/${y}`];
    if (t.party) parts.push(t.party);
    if (t.product) parts.push(`${t.product} ${t.qty || ''}${t.price !== '' && t.price != null ? ' @' + t.price : ''}`.trim());
    else if (t.category && !['Owner', 'Loan', 'Transfer', 'Debtors', 'Creditors'].includes(t.category)) parts.push(t.category);
    parts.push('= ' + t.amount);
    parts.push(t.method === 'Credit' ? 'credit' : t.method === 'Bank' ? 'bank' : 'cash');
    if (t.ref) parts.push('ref ' + t.ref);
    return parts.join(' | ');
  }
  function waNumber(phone) {
    const d = String(phone || '').replace(/\D/g, '');
    if (!d) return '';
    if (d.startsWith('256')) return d;
    if (d.startsWith('0')) return '256' + d.slice(1);
    return d.length === 9 ? '256' + d : d;
  }


  // ---------------------------------------------------------- documents to send
  const fmtN = n => {
    const v = Math.round((Number(n) || 0) * 100) / 100, neg = v < 0, a = Math.abs(v);
    const [i, d] = a.toFixed(2).split('.'), g = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (neg ? '-' : '') + g + (d === '00' ? '' : '.' + d.replace(/0$/, ''));
  };
  const dmy = iso => { const [y, m, d] = String(iso).split('-'); return `${d}/${m}/${y}`; };
  /** What a customer still owes: credit sales less their receipts (to asAt). */
  function customerBalance(data, party, asAt) {
    const key = String(party || '').trim().toLowerCase(); let v = 0;
    (data.transactions || []).forEach(t => {
      if (String(t.party || '').trim().toLowerCase() !== key || (asAt && t.date > asAt)) return;
      if (t.type === 'Sale' && t.method === 'Credit') v += Number(t.amount) || 0;
      if (t.type === 'Debtor Receipt') v -= Number(t.amount) || 0;
    });
    return Math.round(v * 100) / 100;
  }
  /** Invoice (sold on credit) or receipt (paid) for one order's sale lines. */
  function invoiceInfo(data, ids) {
    const lines = (data.transactions || []).filter(t => ids.indexOf(t.id) >= 0 && t.type === 'Sale');
    if (!lines.length) throw new Error('No sale found to invoice');
    const f = sortTx(lines)[0], s = data.settings || {};
    const unit = name => ((s.products || []).find(p => p.name === name) || {}).unit || '';
    const total = Math.round(lines.reduce((a, t) => a + (Number(t.amount) || 0), 0) * 100) / 100;
    const paid = f.method !== 'Credit';
    return {
      kind: paid ? 'Receipt' : 'Invoice',
      number: f.ref || (paid ? 'RCT-' : 'INV-') + f.date.replace(/-/g, '').slice(2) + '-' + String(f.group || f.id).slice(-4).toUpperCase(),
      business: s.business || 'Agrigessa', email: s.email || '', currency: s.currency || '', bank: s.bankName || '',
      date: f.date, party: f.party || '', method: f.method, paid, total,
      owed: f.party ? customerBalance(data, f.party) : 0,
      lines: sortTx(lines).map(t => ({ item: t.product || t.category || t.description, qty: t.qty, unit: unit(t.product), price: t.price, amount: Number(t.amount) || 0 })),
      note: (s.mail && s.mail.invoiceNote) || '',
    };
  }
  function invoiceText(data, ids) {
    const v = invoiceInfo(data, ids), c = v.currency ? v.currency + ' ' : '';
    return [`*${v.business} – ${v.kind} ${v.number}*`, `Date: ${dmy(v.date)}`, v.party ? `To: ${v.party}` : '', '',
      ...v.lines.map(l => `• ${l.item}${l.qty !== '' && l.qty != null ? ` – ${fmtN(l.qty)}${l.unit ? ' ' + l.unit : ''}${l.price !== '' && l.price != null ? ' × ' + fmtN(l.price) : ''}` : ''} = ${fmtN(l.amount)}`),
      '', `*Total: ${c}${fmtN(v.total)}*`,
      v.paid ? `Paid (${v.method === 'Bank' ? 'bank' : 'cash'}) – thank you.` : `Amount due: ${c}${fmtN(v.total)}`,
      !v.paid || v.owed > 0 ? `Total balance owed to ${v.business}: ${c}${fmtN(v.owed)}` : '',
      v.note, v.email].filter((x, i, a) => x !== '' || (i > 0 && a[i - 1] !== '')).join('\n').trim();
  }
  function orderText(settings, supplier, items, note, needBy) {
    const b = (settings && settings.business) || 'Agrigessa';
    return [`*${b} – order for ${supplier}*`, needBy ? `Needed by: ${dmy(needBy)}` : '', '',
      ...items.filter(i => i.product).map(i => `• ${i.product}: ${fmtN(i.qty)}${i.unit ? ' ' + i.unit : ''}`), '',
      note || '', 'Please confirm the price and delivery. Thank you.', (settings && settings.email) || ''].filter((x, i, a) => x !== '' || (i > 0 && a[i - 1] !== '')).join('\n').trim();
  }
  /** Figures for the weekly summary: the 7 days ending `endIso`. */
  function weeklyFigures(data, endIso) {
    const end = new Date(endIso + 'T00:00:00Z'), start = new Date(end.getTime() - 6 * 864e5);
    const from = start.toISOString().slice(0, 10), to = endIso;
    const p = profitLoss(data, from, to), b = balances(data, to);
    const debt = {}, cred = {}, prod = {};
    (data.transactions || []).forEach(t => {
      if (t.date > to) return;
      const a = Number(t.amount) || 0, k = t.party || '(no name)';
      if (t.type === 'Sale' && t.method === 'Credit') debt[k] = (debt[k] || 0) + a;
      if (t.type === 'Debtor Receipt') debt[k] = (debt[k] || 0) - a;
      if (['Expense', 'Asset Purchase'].indexOf(t.type) >= 0 && t.method === 'Credit') cred[k] = (cred[k] || 0) + a;
      if (t.type === 'Creditor Payment') cred[k] = (cred[k] || 0) - a;
      if (t.type === 'Sale' && t.product && t.date >= from) { const o = prod[t.product] = prod[t.product] || { qty: 0, amount: 0 }; o.qty += Number(t.qty) || 0; o.amount += a; }
    });
    const list = o => Object.keys(o).map(k => ({ name: k, amount: Math.round(o[k] * 100) / 100 })).filter(x => Math.abs(x.amount) > 0.004).sort((x, y) => y.amount - x.amount);
    const count = (data.transactions || []).filter(t => t.date >= from && t.date <= to).length;
    return { from, to, entries: count, sales: p.totalIncome, costs: Math.round((p.totalIncome - p.netProfit) * 100) / 100, profit: p.netProfit,
      cash: b.cash, bank: b.bank, bankName: (data.settings || {}).bankName || '', debtors: list(debt), creditors: list(cred),
      products: Object.keys(prod).map(k => ({ name: k, qty: prod[k].qty, amount: prod[k].amount })).sort((x, y) => y.amount - x.amount),
      missingDocs: (data.transactions || []).filter(t => t.date >= from && t.date <= to && !(t.doc && t.doc.name)).length };
  }

  // ---------------------------------------------------------- email & SMS content (shared by the servers)
  const H = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function shell_(s, title, inner) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:620px;margin:0 auto;color:#1C211D">
  <div style="background:#1E3A24;color:#F6F2E7;padding:18px 22px;border-bottom:4px solid #D99A1E">
    <div style="font-size:18px;font-weight:bold;letter-spacing:3px">${H(String(s.business || 'Agrigessa').toUpperCase())}</div>
    <div style="font-size:13px;opacity:.85">${H(title)}</div></div>
  <div style="padding:20px 22px;background:#FBF9F3">${inner}</div>
  <div style="padding:12px 22px;font-size:12px;color:#4E5A51">${H(s.business || 'Agrigessa')}${s.email ? ' · ' + H(s.email) : ''}</div></div>`;
}
  const TD = 'padding:8px 6px;border-bottom:1px solid #E4DDCB';
  function table_(head, rows, foot) {
  return `<table style="width:100%;border-collapse:collapse;font-size:14px"><tr>${head.map((h, i) => `<th style="${TD};text-align:${i ? 'right' : 'left'};background:#F6F2E7">${H(h)}</th>`).join('')}</tr>` +
    rows.map(r => `<tr>${r.map((c, i) => `<td style="${TD};text-align:${i ? 'right' : 'left'}">${H(c)}</td>`).join('')}</tr>`).join('') +
    (foot ? `<tr>${foot.map((c, i) => `<td style="padding:10px 6px;font-weight:bold;border-top:2px solid #1E3A24;text-align:${i ? 'right' : 'left'}">${H(c)}</td>`).join('')}</tr>` : '') + '</table>';
}
  function emailContent(kind, p, data) {
  const s = data.settings, c = s.currency ? s.currency + ' ' : '', N = fmtN, base = { name: s.business || 'Agrigessa', replyTo: s.email || '' };
  if (kind === 'invoice') {
    const v = invoiceInfo(data, p.ids || []);
    const rows = v.lines.map(l => [l.item, l.qty !== '' && l.qty != null ? N(l.qty) + (l.unit ? ' ' + l.unit : '') : '', l.price !== '' && l.price != null ? N(l.price) : '', N(l.amount)]);
    const inner = `<p style="margin:0 0 4px"><b>${H(v.kind)} ${H(v.number)}</b></p><p style="margin:0 0 16px;color:#4E5A51">Date ${H(dmy(v.date))}${v.party ? ' · To ' + H(v.party) : ''}</p>` +
      table_(['Item', 'Qty', 'Price', 'Amount'], rows, ['Total', '', '', c + N(v.total)]) +
      `<p style="margin:16px 0 0;font-size:15px"><b>${v.paid ? 'Paid – thank you.' : 'Amount due: ' + H(c + N(v.total))}</b></p>` +
      (!v.paid || v.owed > 0 ? `<p style="margin:6px 0 0">Total balance owed to ${H(v.business)}: <b>${H(c + N(v.owed))}</b></p>` : '') +
      (v.note ? `<p style="margin:16px 0 0;color:#4E5A51">${H(v.note)}</p>` : '');
    return Object.assign(base, { subject: `${v.business} ${v.kind.toLowerCase()} ${v.number}`, html: shell_(s, v.kind, inner), text: invoiceText(data, p.ids || []) });
  }
  if (kind === 'order') {
    const sup = (s.suppliers || []).find(x => x.name === p.supplier) || { name: p.supplier };
    const rows = (p.items || []).filter(i => i.product).map(i => [i.product, N(i.qty) + (i.unit ? ' ' + i.unit : '')]);
    if (!rows.length) return null;
    const inner = `<p style="margin:0 0 12px">Dear ${H(sup.name)},</p><p style="margin:0 0 12px">Please supply the following${p.needBy ? ' by <b>' + H(dmy(p.needBy)) + '</b>' : ''}:</p>` +
      table_(['Item', 'Quantity'], rows) + (p.note ? `<p style="margin:14px 0 0">${H(p.note)}</p>` : '') +
      `<p style="margin:14px 0 0">Please confirm the price and delivery. Thank you.</p>`;
    return Object.assign(base, { subject: `Order from ${s.business || 'Agrigessa'}${p.needBy ? ' – needed by ' + dmy(p.needBy) : ''}`, html: shell_(s, 'Purchase order', inner), text: orderText(s, sup.name, p.items || [], p.note, p.needBy) });
  }
  if (kind === 'alert') {
    const byId = {}; data.transactions.forEach(t => { byId[t.id] = t; });
    const lines = (p.ids || []).map(id => byId[id]).filter(Boolean);
    if (!lines.length && !(p.deleted || []).length) return null;
    const rows = lines.map(t => [dmy(t.date) + ' · ' + (t.type === 'Expense' && t.product ? 'Purchase' : t.type) + (t.party ? ' · ' + t.party : ''), (t.product ? t.product + (t.qty !== '' ? ' × ' + N(t.qty) : '') : t.category || ''), N(t.amount)]);
    const inner = `<p style="margin:0 0 12px"><b>${H(p.who || 'Someone')}</b> recorded ${lines.length} ${lines.length === 1 ? 'entry' : 'entries'}${(p.deleted || []).length ? ' and deleted ' + p.deleted.length : ''}.</p>` +
      (rows.length ? table_(['Entry', 'Item / account', 'Amount'], rows) : '') +
      `<p style="margin:14px 0 0;color:#4E5A51">Cash now ${H(c + N(balances(data, '9999-12-31').cash))} · ${H(s.bankName || 'Bank')} ${H(c + N(balances(data, '9999-12-31').bank))}</p>`;
    return Object.assign(base, { subject: `${s.business || 'Agrigessa'}: ${lines.length} new ${lines.length === 1 ? 'entry' : 'entries'} by ${String(p.who || '').split('@')[0] || 'someone'}`, html: shell_(s, 'New entries', inner), text: rows.map(r => r.join(' – ')).join('\n') });
  }
  if (kind === 'weekly') {
    const w = weeklyFigures(data, p.end || new Date().toISOString().slice(0, 10));
    const kpi = (l, v) => `<td style="padding:10px;background:#fff;border:1px solid #E4DDCB;width:33%"><div style="font-size:11px;color:#4E5A51;text-transform:uppercase">${H(l)}</div><div style="font-size:17px;font-weight:bold;color:${v < 0 ? '#A3361F' : '#1E3A24'}">${H(c + N(v))}</div></td>`;
    const inner = `<p style="margin:0 0 12px">Week ${H(dmy(w.from))} – ${H(dmy(w.to))} · ${w.entries} entries</p>
      <table style="width:100%;border-collapse:separate;border-spacing:6px"><tr>${kpi('Sales', w.sales)}${kpi('Costs', w.costs)}${kpi('Profit', w.profit)}</tr><tr>${kpi('Cash', w.cash)}${kpi(w.bankName || 'Bank', w.bank)}${kpi('Owed to us', w.debtors.reduce((a, x) => a + x.amount, 0))}</tr></table>` +
      (w.products.length ? '<h3 style="font-size:15px;margin:18px 0 6px">Sales by product</h3>' + table_(['Product', 'Qty', 'Amount'], w.products.map(x => [x.name, N(x.qty), N(x.amount)])) : '') +
      (w.debtors.length ? '<h3 style="font-size:15px;margin:18px 0 6px">Customers who owe</h3>' + table_(['Customer', 'Owes'], w.debtors.map(x => [x.name, N(x.amount)])) : '') +
      (w.creditors.length ? '<h3 style="font-size:15px;margin:18px 0 6px">We owe suppliers</h3>' + table_(['Supplier', 'Owed'], w.creditors.map(x => [x.name, N(x.amount)])) : '') +
      (w.missingDocs ? `<p style="margin:16px 0 0;color:#A3361F">${w.missingDocs} of this week's entries have no supporting document.</p>` : '');
    return Object.assign(base, { subject: `${s.business || 'Agrigessa'} weekly summary ${dmy(w.from)} – ${dmy(w.to)}`, html: shell_(s, 'Weekly summary', inner),
      text: `Sales ${N(w.sales)} · Costs ${N(w.costs)} · Profit ${N(w.profit)} · Cash ${N(w.cash)} · ${w.bankName || 'Bank'} ${N(w.bank)}` });
  }
  if (kind === 'test') return Object.assign(base, { subject: `${s.business || 'Agrigessa'} – test email`, html: shell_(s, 'Test email', '<p style="margin:0">Email from the Agrigessa app is working.</p>'), text: 'Email from the Agrigessa app is working.' });
  return null;
}


  /** Short text for an SMS (about 1–3 messages). */
  function smsText(kind, p, data) {
    const s = data.settings, c = s.currency ? s.currency + ' ' : '';
    if (kind === 'invoice') {
      const v = invoiceInfo(data, p.ids || []);
      return `${v.business} ${v.kind} ${v.number} ${dmy(v.date)}: ` + v.lines.map(l => `${l.item} ${l.qty !== '' && l.qty != null ? fmtN(l.qty) + 'x' + fmtN(l.price) : ''}=${fmtN(l.amount)}`).join('; ') +
        `. Total ${c}${fmtN(v.total)}${v.paid ? ' paid, thank you.' : ' due.'}` + (!v.paid || v.owed > 0 ? ` Balance owed ${c}${fmtN(v.owed)}.` : '') + (v.note ? ' ' + v.note : '');
    }
    if (kind === 'order') return `${s.business || 'Agrigessa'} order for ${p.supplier}: ` + (p.items || []).filter(i => i.product).map(i => `${i.product} ${fmtN(i.qty)}${i.unit ? ' ' + i.unit : ''}`).join('; ') + '.' +
      (p.needBy ? ` Needed by ${dmy(p.needBy)}.` : '') + (p.note ? ' ' + p.note + '.' : '') + ' Please confirm price and delivery.';
    if (kind === 'message') return String(p.message || '');
    return '';
  }

  const api = { parseOrders, orderCode, waNumber, customerBalance, invoiceInfo, invoiceText, orderText, weeklyFigures, fmtN, dmy, emailContent, smsText, TYPES, METHODS, IN_TYPES, OUT_TYPES, CLASSES, DEFAULT_ACCOUNTS, SYSTEM_ACCOUNTS, DEFAULT_PRODUCTS, catsOf, accountCode, migrate, defaultData, categoriesFor, cashBankEffect, balances, profitLoss, sortTx, buildWorkbook, readWorkbook };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.AgriCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
