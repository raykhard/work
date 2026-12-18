# Run Agrigessa on Google (no Claude needed)

The books live in a Google Sheet owned by **agrigessa@gmail.com**. Receipts go to a
folder in the same Google Drive. You and Ahmed open the app from one link and sign in
with Google. It's free. Set-up takes about 15 minutes and needs a **computer**: the
Apps Script editor doesn't work well on a phone.

You need three files from this folder: `Code.gs`, `Index.html` and (optional)
`appsscript.json`.

## 1. Create the sheet (signed in as agrigessa@gmail.com)

1. Go to **sheets.new**. Name the sheet **Agrigessa Books**.
2. Menu **Extensions › Apps Script**. A code editor opens in a new tab.

## 2. Paste the code

1. In the editor you'll see `Code.gs` with a few lines in it. Select all of it, delete it,
   and paste the whole of **Code.gs** from this folder.
2. Click **+** next to *Files* › **HTML**. Name it `Index` (the editor adds `.html`).
   Delete what's in it and paste the whole of **Index.html**.
3. Click the **Save** icon.

## 3. Run set-up once

1. In the toolbar, choose the function **setup**, then click **Run**.
2. Google asks for permission: **Review permissions** › choose agrigessa@gmail.com ›
   *Google hasn't verified this app* › **Advanced** › **Go to … (unsafe)** › **Allow**.
   That warning appears because this is your own private script, not a published app.
3. The log says *Ready*. The sheet now has *Entries*, *App settings* and *Change log* tabs,
   and Drive has a folder called *Agrigessa supporting documents*.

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
