# Agrigessa – Sales & Expense Tracker

A mobile web app (installs to the phone's home screen, works offline) for recording
fruit & vegetable sales, expenses and money movements. One tap exports a
**formula-driven Excel workbook** with:

| Sheet | What it shows |
|---|---|
| Transactions | Every entry, one row each (drop-downs for Type, Account, Method, Product) |
| P&L | Income, direct costs, gross profit, operating expenses, net profit – by month |
| Balance Sheet | Fixed assets, debtors, bank, cash, creditors, loans, owner's equity + a balance check |
| Cash Book | Two-column (cash & bank) cash book with running balances |
| Bank & Cash | Monthly opening / in / out / closing for cash and bank, plus bank & cash-count reconciliation |
| Sales by Product | Value per product per month, yearly quantity and average price |
| Products | Fruit & veg price list |
| Chart of Accounts | Editable accounts (codes 1xxx assets … 6xxx expenses) + fixed system accounts |
| Settings | Business name, currency, report year, balance sheet date, opening balances |

Every report is a live formula reading the Transactions sheet, so rows added
directly in Excel flow through. A workbook edited in Excel can be imported back
into the app (Settings › Import from Excel).

## Use it

1. Host this folder on any static HTTPS host (GitHub Pages, Netlify, Cloudflare Pages, SharePoint/OneDrive won't work).
2. Open the URL on the phone → browser menu → **Add to Home Screen**.
3. Settings › Business & opening balances: set currency and opening balances.
4. Record sales and expenses. Export to Excel weekly (or **Share** it straight to email/WhatsApp/OneDrive).

`excel/Agrigessa_Accounts_Template.xlsx` is a blank workbook; `Agrigessa_Accounts_Demo.xlsx` has a year of sample data.

## Orders, documents and suppliers

- **WhatsApp orders**: Home › *Add order from WhatsApp*. Paste a message or codes such as
  `#SALE | 18/12/2026 | Agrimulimi | Plantain (Gonja) 365 @4000 | credit` or
  `#BUY | 18/12/2026 | Nanono Rehema | Avocados 486 = 100000 | cash`. Each entry opens
  pre-filled in the entry pop-up; nothing is saved until you press Save. A saved entry shows
  its code with *Copy* and *Send on WhatsApp*.
- **Supporting documents**: every entry pop-up has *Scan with camera* and *Choose file / photo*.
  Document mode turns photos black and white and shrinks them. With *Ask for a supporting
  document* on (Business details), saving without one asks first; Home and History show what
  is missing, and Excel marks it `MISSING`. In the shared app files are stored with the app
  (Editors only; editors from outside the organisation can upload photos but not PDFs). In the
  offline app they stay on the device. Backups can include them.
- **Suppliers**: Settings › Suppliers (name, phone, mobile-money number and name). Purchases
  record supplier, item, quantity and unit cost. Reports › *What each supplier supplied*, and the
  Excel sheets *Suppliers* and *Purchases by Supplier*.
- **Offline app**: Settings › *Download the app for offline use* saves `Agrigessa-App.html`
  (built by `node tools/build-standalone.js`). It keeps its own records on that device; move
  them with Excel or a backup file.

## Run it online 24/7 (Agrigessa server) – recommended

`server/` is a small Node.js server (Node 22, built-in SQLite, one dependency). With it:

- **Sign-in.** Each director signs in with their own email and password; the owner adds or removes people in the app.
- **Shared books.** All entries, settings and supporting documents are kept on the server, with nightly backups.
- **Email and SMS.** Email goes out from agrigessa@gmail.com (Gmail App Password). Text messages go to Ugandan mobile numbers (Africa's Talking).
- **Scheduled.** A weekly summary goes out every Monday at 07:00 Kampala time.
- **Installable.** It installs on Android, iPhone and computers from the browser.

Follow **`DEPLOY.md`** (Render, about US$7 a month; Fly.io and Docker alternatives included).

Locally: `cd server && npm install && npm start`, then open http://localhost:8080.

## Run it without Claude (Google Sheet)

`backend/` holds a Google Apps Script version: the books live in a Google Sheet owned by
the business Gmail account, receipts go to Google Drive, and each director signs in with
Google. Follow `backend/SETUP-GOOGLE.md`. `node tools/build-standalone.js` rebuilds
`backend/Index.html` and `Agrigessa-App.html` after any change to the app.

## How entries post

| Type | Cash/Bank | Other effect |
|---|---|---|
| Sale | + (or Debtors if Credit) | Income account |
| Expense | − (or Creditors if Credit) | Expense account |
| Debtor Receipt / Creditor Payment | + / − | Debtors / Creditors down |
| Asset Purchase | − (or Creditors) | Fixed assets up (at cost, no depreciation) |
| Capital In / Drawings | + / − | Owner's equity |
| Loan Received / Loan Repayment | + / − | Loans (record interest as an Expense) |
| Transfer to Bank / to Cash | moves between cash and bank | – |

## Limits (by design, for now)

- Data lives in the phone's browser storage – back up (Excel or JSON) regularly. No multi-user sync.
- No VAT, depreciation, stock valuation or accruals beyond debtors/creditors – year-end adjustments are for the accountant.
- New accounts added only inside Excel's Chart of Accounts sheet don't get their own P&L line until re-exported from the app; their amounts appear in "Other / uncategorised".

## Developer notes

- `server/server.js` – the 24/7 server: `/api/call` mirrors the Google version's actions (load/save/upload/file/share/people/queueMail/outbox) plus sendSms and user management; the page gets `window.AGRI_SERVER` and uses the same sync code.
- `core.js` – model, report maths and the Excel builder/reader (shared by app and Node).
- `tools/verify.js` – recalculates the demo workbook (LibreOffice) and checks every key figure against the app's maths.
- Rebuild workbooks: `cd tools && npm i && node make-workbooks.js`.
