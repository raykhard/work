# Run Agrigessa on Google (no Claude needed)

The books live in a Google Sheet owned by **agrigessa@gmail.com**. Receipts go to a
folder in the same Google Drive. You and Ahmed open the app from one link and sign in
with Google. It's free. Set-up takes about 15 minutes and needs a **computer**: the
Apps Script editor doesn't work well on a phone.

You need four files from this folder: `Code.gs`, `Core.gs`, `Index.html` and (optional)
`appsscript.json`.

## 1. Create the sheet (signed in as agrigessa@gmail.com)

1. Go to **sheets.new**. Name the sheet **Agrigessa Books**.
2. Menu **Extensions › Apps Script**. A code editor opens in a new tab.

## 2. Paste the code

1. In the editor you'll see `Code.gs` with a few lines in it. Select all of it, delete it,
   and paste the whole of **Code.gs** from this folder.
2. Click **+** next to *Files* › **Script**. Name it `Core`. Delete what's in it and paste the
   whole of **Core.gs** (the shared accounting maths, used for emails and the weekly summary).
3. Click **+** next to *Files* › **HTML**. Name it `Index` (the editor adds `.html`).
   Delete what's in it and paste the whole of **Index.html**.
4. Click the **Save** icon.

## 3. Run set-up once

1. In the toolbar, choose the function **setup**, then click **Run**.
2. Google asks for permission: **Review permissions** › choose agrigessa@gmail.com ›
   *Google hasn't verified this app* › **Advanced** › **Go to … (unsafe)** › **Allow**.
   That warning appears because this is your own private script, not a published app.
3. The log says *Ready* and names the account emails are sent from (it must be
   agrigessa@gmail.com). The sheet now has *Entries*, *App settings*, *Change log* and
   *Outbox* tabs, and Drive has a folder called *Agrigessa supporting documents*.
   Set-up also starts two timers that run under agrigessa@gmail.com: one sends queued
   emails every 5 minutes, the other sends the weekly summary on Monday mornings.
   (Check them under the ⏰ *Triggers* icon on the left.)

## 4. Publish the app

1. **Deploy › New deployment**. Click the gear next to *Select type* › **Web app**.
2. *Execute as*: **User accessing the web app**.
   *Who has access*: **Anyone with a Google account**.
3. **Deploy**, allow access again if asked, and copy the **Web app URL**
   (`https://script.google.com/macros/s/…/exec`). That is the app's link.

Execute-as-user means each person works under their own Google account. Only people
the sheet is shared with can read or change the books. Anyone else who opens the link
gets "no access".

## 5. Move the current records across

1. In the claude.ai version: **Settings › Backup & data › Download backup** (keep
   *Include supporting documents* ticked).
2. Open the new app link on the same phone: **Settings › Backup & data › Restore backup**
   and choose that file. Entries, suppliers and products go into the Google Sheet, and
   documents go into the Drive folder.

## 6. Add Ahmed

In the app: **Settings › People & access › + Add a person**, enter his Gmail address,
then tap **Send on WhatsApp** to send him the link. (Or, in the sheet: menu
**Agrigessa › Give a director access…**.) The first time he opens the link he signs in
and taps **Allow**.

## Email

Every email comes **from agrigessa@gmail.com**, whoever pressed the button.
- **Invoice / receipt**: open a sale › *Email to customer*. A sale on credit sends an
  invoice with the amount due and the customer's total balance; a paid sale sends a receipt.
  The app remembers each customer's address.
- **Order to a supplier**: Settings › Suppliers › open the supplier › *Send an order*. Choose
  WhatsApp or Email.
- **Alerts**: when you or Ahmed save entries, the other director gets an email.
- **Weekly summary**: every Monday morning: sales, costs, profit, cash, DFCU, who owes what.
- Settings › Email: turn these on or off, choose who receives them, set the note printed
  on invoices, send a test, and see recent emails and whether they were sent.

Emails you send yourself (while signed in as agrigessa@gmail.com) go immediately.
Emails Ahmed sends, and all alerts, go out within 5 minutes. A free Gmail account can
send to about 100 recipients a day.

When Ahmed first opens the app, Google lists everything the project can do, including
*send email as you*. His emails don't actually go from his account; they wait in the
Outbox and agrigessa@gmail.com sends them. But Google lists every permission the project
has, so he will see that line.

## Day to day

- **On the phone**, open the link in Chrome (Android) or Safari (iPhone), then
  *Add to Home screen*.
- **No internet?** Entries are saved on the phone and sent when the connection returns.
  The chip at the top says *Offline – will send later* until then.
- **The Google Sheet** is a live copy of every entry (who entered it, and a change log).
  Don't edit the *Entries* tab by hand: change entries in the app. For accounts, use the
  app's **Download Excel**, which has the P&L, balance sheet and cash book.
- **Changing the app later**: paste the new `Index.html` / `Code.gs`, then
  **Deploy › Manage deployments › ✏️ › Version: New version › Deploy**. The link stays the same.
