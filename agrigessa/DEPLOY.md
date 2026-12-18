# Putting Agrigessa online (24/7 server, email and SMS)

This turns the app into a website that is always on. It covers:

- How each director signs in with their own email and password.
- How to install it like an app on Android, iPhone and computers.
- How it sends email from **agrigessa@gmail.com** and text messages to Ugandan phone numbers.

**What it costs each month (approximate, check current prices):**

| Item | Cost | Needed? |
|---|---|---|
| Server (Render "Starter" + 1 GB disk) | about US$7.25 | Yes |
| Web address of your own, e.g. books.agrigessa.com | about US$10–15 a **year** | Optional: Render gives a free `agrigessa.onrender.com` address |
| Text messages (Africa's Talking, Uganda) | about UGX 25–40 per SMS, prepaid | Only if you send texts |
| Sender name "AGRIGESSA" on texts | one-off registration fee, takes days to weeks | Optional |
| Email from Gmail | free (about 500 emails a day) | Yes |

Nobody, including Claude, can keep the server running for you for free. The account below belongs to the business, and the business pays for it.

---

## 1. Put the code on GitHub

Render builds the app from a GitHub repository.

1. Create a **free GitHub account** for the business at github.com, using agrigessa@gmail.com.
2. Create a **private** repository called `agrigessa`.
3. Upload everything in this folder, **except** `server/node_modules`, `server/data` and any `.env` file.

The easiest way to upload is the "uploading an existing file" link on the new repository's page: drag the folder in.

## 2. Create the server on Render

1. Sign up at **render.com** with the business GitHub account.
2. Click **New › Blueprint** and pick the `agrigessa` repository. Render reads `render.yaml` and sets up:
   - a web service,
   - a 1 GB disk where the books are kept,
   - a health check.
3. Render asks for the values marked *sync: false*. Leave them empty for now; you can fill them in later under **Environment**.
4. Click **Apply**. The first build takes about 3–5 minutes.
5. When it shows **Live**, open **Logs** and look for this line:
   ```
   First sign-in: agrigessa@gmail.com  temporary password: abcd-efgh-jkmn
   ```
   (To choose the password yourself instead, set `ADMIN_PASSWORD` under Environment before the first start.)
6. Open the address Render shows, for example `https://agrigessa.onrender.com`.
7. Sign in with that email and temporary password, then choose your own password.
8. Under **Environment**, set `PUBLIC_URL` to that address. Sign-in messages for new people use it.

The **agrigessa@gmail.com** account is the **owner**. It is the only account that can reset passwords and remove people.

## 3. Bring in the records you already have

Pick one way:

- **From the claude.ai version or the offline app:**
  1. Open it and go to **Settings › Backup & data › Download backup**.
  2. On the new server, go to **Settings › Backup & data › Restore backup…** and choose that file.
- **From a phone that already has the records:** sign in on that phone. The app offers **"Copy this device's records to the shared books"** under Settings › Backup & data.
- **From a backup file, on the server itself** (only if the server is still empty):
  ```
  node server/server.js --import Agrigessa_Dec2026_backup.json
  ```
  On Render, run it from the **Shell** tab.

Supporting documents that were stored on claude.ai do not move automatically. Their names stay on each entry. Re-attach any you need.

## 4. Add Ahmed (and anyone else)

1. Go to **Settings › People & access › + Add a person**.
2. Enter their name, email and WhatsApp number.
3. Tap **Send on WhatsApp**. They get the link, their email and a temporary password.
4. The first time they sign in, they choose their own password.

The owner can tap **New password** if someone forgets theirs, or **Remove** to sign them out of every device at once. Their past entries stay.

## 5. Turn on email from agrigessa@gmail.com

Gmail does not accept the normal Gmail password from a server. It needs an **App Password**:

1. Sign in to Google as **agrigessa@gmail.com**.
2. Go to **Google Account › Security** and turn on **2-Step Verification** (a phone number is enough).
3. On the same page, search for **App passwords**. Create one named "Agrigessa server" and copy the 16 letters.
4. On Render, under **Environment**, set:
   - `SMTP_USER` = `agrigessa@gmail.com`
   - `SMTP_PASS` = the 16 letters (spaces don't matter)
5. Save. Render restarts the server in about a minute.
6. In the app, go to **Settings › Email & text messages › Send test email**.

Emails sent before this step were kept. They go out by themselves once email is switched on.

**What gets emailed:**

- Invoices and receipts to customers.
- Orders to suppliers.
- An alert to the other directors whenever someone adds or changes entries. Changes made within a minute arrive as one email.
- A summary of last week, every Monday at 07:00 Kampala time.

Choose who receives the alerts and summary in **Settings › Email & text messages › Edit email settings**.

If someone changes the Google password or turns off 2-Step Verification, the App Password stops working. Make a new one and update `SMTP_PASS`.

## 6. Turn on text messages (SMS) to Ugandan numbers

Texts go through **Africa's Talking**, which works with MTN and Airtel Uganda.

1. Sign up at **africastalking.com** and create a team and an app for **Uganda**.
2. **Try it free first** with the sandbox:
   - On Render, set `AT_USERNAME` = `sandbox` and `AT_API_KEY` = the sandbox API key.
   - Texts then appear in the Africa's Talking simulator, not on real phones.
3. **Go live:**
   - Top up the account. Mobile money works.
   - Generate a live **API key** in the app's Settings.
   - On Render, set `AT_USERNAME` = your app's username and `AT_API_KEY` = the live key.
4. **Optional: show "AGRIGESSA" as the sender.**
   - Request a **Sender ID** in Africa's Talking.
   - Uganda requires it to be registered: you send company documents and pay a fee, and approval can take days to weeks.
   - Once approved, set `AT_SENDER_ID` = `AGRIGESSA`.
   - Until then, texts come from a shared number or short code.

**Where to send texts from in the app:**

- **A sale:** open it and tap **Text (SMS) to customer**. The app remembers each customer's number.
- **Supplier › Send an order › SMS:** the order goes to the supplier's number, e.g. Nanono Rehema, 0753 352 915.
- **Settings › Email & text messages › Send a text (SMS):** any message to any Ugandan mobile number.

Only Ugandan mobile numbers (07…, +2567…) are accepted. A text is 160 characters; longer ones are billed as 2–3 texts.

## 7. Install it on phones and computers

The app installs from the browser. No app store is needed.

- **Android (Chrome):**
  - Open the address and sign in.
  - Tap **Install the app** in Settings › Excel & app download, or use ⋮ › **Install app**.
- **iPhone / iPad:** open the address in **Safari**, then **Share › Add to Home Screen**.
- **Windows / Mac (Chrome or Edge):** use the install icon in the address bar, or **Install the app** in Settings.

The installed app opens full-screen with the Agrigessa icon. It keeps working without internet: entries made offline are sent as soon as the connection returns.

**Getting into the Apple App Store or Google Play** is possible but takes much more:

- An Apple developer account at US$99 a year, plus Apple's review.
- A Google Play account at US$25 once.
- A "wrapper" build of this app.

It isn't needed to use the app.

## 8. Your own web address (optional)

1. Buy a domain, for example from Namecheap or a Ugandan registrar for `.ug`.
2. On Render, go to **Settings › Custom Domains**, add `books.yourdomain.com` and follow the DNS instructions.
3. Set `PUBLIC_URL` to the new address.

Render provides the HTTPS certificate.

## 9. Backups and safety

- **The server backs itself up:** every night it saves a copy of the books in `/data/backups` and keeps 14 days.
  - These copies are on the **same disk** as the books.
  - Once a month, also take a copy off the server: **Settings › Backup & data › Download backup**, plus the **Excel** download. Keep both on Google Drive.
- **Passwords are stored scrambled (scrypt)**: nobody can read them, not even the owner.
  - Sessions last 60 days.
  - Changing your password signs out your other devices.
  - Wrong passwords are blocked after 8 tries in 15 minutes.
- **Keys** (App Password, Africa's Talking key) live only in Render's **Environment** settings. Never put them in the code or on GitHub.
- **Lost the owner password?** Run this from Render's **Shell**:
  ```
  node server/server.js --reset-password agrigessa@gmail.com
  ```

## Other ways to host

- **Fly.io** (servers in Johannesburg, closer to Uganda): see `fly.toml`.
  ```
  fly launch --no-deploy --copy-config
  fly volumes create agrigessa_data --size 1 --region jnb
  fly secrets set SMTP_PASS=… AT_USERNAME=… AT_API_KEY=…
  fly deploy
  ```
- **Any Linux server with Docker** (DigitalOcean, Hetzner, a local provider):
  1. Put your domain in `Caddyfile`.
  2. Copy `server/.env.example` to `server/.env` and fill it in.
  3. Run `docker compose up -d`. Caddy handles HTTPS.
- **On a computer, for testing:** Node.js 22 or newer.
  ```
  cd server && npm install && npm start
  ```
  Then open http://localhost:8080.

## Settings reference

| Variable | What it does |
|---|---|
| `PUBLIC_URL` | The address people open; used in sign-in messages |
| `ADMIN_EMAIL` | The owner account created on the first start (default agrigessa@gmail.com) |
| `ADMIN_PASSWORD` | The owner's first password. If empty, a one-time password is printed in the log |
| `SMTP_USER`, `SMTP_PASS` | Gmail address and App Password for email |
| `AT_USERNAME`, `AT_API_KEY`, `AT_SENDER_ID` | Africa's Talking account for SMS |
| `DATA_DIR` | Where the books, documents and backups are kept (`/data` in the container) |
| `PORT` | Port to listen on (default 8080) |
| `BACKUP_KEEP` | How many nightly backups to keep (default 14) |
