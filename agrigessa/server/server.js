#!/usr/bin/env node
/**
 * Agrigessa server – keeps the shared books online 24/7.
 *
 *  • Serves the app (installable on Android, iPhone and desktop).
 *  • Saves every entry, setting and supporting document in one SQLite file.
 *  • Sign-in with email + password; the owner adds directors.
 *  • Sends email from the business Gmail (SMTP + App Password) and SMS to
 *    Ugandan numbers (Africa's Talking). Both go through an outbox, so nothing
 *    is lost while the internet or a provider is down.
 *  • Weekly summary on Mondays 07:00 (Kampala), nightly database backup.
 *
 * Node 22+ (uses the built-in node:sqlite). Configuration: environment
 * variables – see DEPLOY.md and .env.example.
 *
 * Extra commands:
 *   node server.js --import backup.json   load a backup file into an empty server
 *   node server.js --reset-password EMAIL  print a new temporary password
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

// ------------------------------------------------------------------ config
const env = process.env;
const CFG = {
  port: Number(env.PORT) || 8080,
  dataDir: path.resolve(env.DATA_DIR || path.join(__dirname, 'data')),
  appDir: path.resolve(env.APP_DIR || path.join(__dirname, '..')),
  publicUrl: (env.PUBLIC_URL || '').replace(/\/+$/, ''),
  adminEmail: (env.ADMIN_EMAIL || 'agrigessa@gmail.com').trim().toLowerCase(),
  adminPassword: env.ADMIN_PASSWORD || '',
  smtpUser: (env.SMTP_USER || '').trim(),
  smtpPass: (env.SMTP_PASS || '').replace(/\s+/g, ''), // Google shows app passwords with spaces
  smtpHost: env.SMTP_HOST || 'smtp.gmail.com',
  smtpPort: Number(env.SMTP_PORT) || 465,
  atUser: (env.AT_USERNAME || '').trim(),
  atKey: (env.AT_API_KEY || '').trim(),
  atSender: (env.AT_SENDER_ID || '').trim(),
  atBase: (env.AT_BASE_URL || '').replace(/\/+$/, ''),
  tzOffsetH: env.TZ_OFFSET_HOURS !== undefined ? Number(env.TZ_OFFSET_HOURS) : 3, // Kampala, no daylight saving
  weeklyHour: env.WEEKLY_HOUR !== undefined ? Number(env.WEEKLY_HOUR) : 7,
  backupKeep: Number(env.BACKUP_KEEP) || 14,
  outboxEveryMs: Number(env.OUTBOX_EVERY_MS) || 30000,
  alertDelayMs: env.ALERT_DELAY_MS !== undefined ? Number(env.ALERT_DELAY_MS) : 60000,
  trustProxy: env.TRUST_PROXY !== '0',
  maxUpload: 15 * 1024 * 1024,
};
if (!CFG.atBase) CFG.atBase = CFG.atUser === 'sandbox' ? 'https://api.sandbox.africastalking.com' : 'https://api.africastalking.com';
const mailReady = () => !!(CFG.smtpUser && CFG.smtpPass);
const smsReady = () => !!(CFG.atUser && CFG.atKey);

const C = require(path.join(CFG.appDir, 'core.js'));
fs.mkdirSync(path.join(CFG.dataDir, 'files'), { recursive: true });
fs.mkdirSync(path.join(CFG.dataDir, 'backups'), { recursive: true });
// In the container: hosts mount the data disk as root. Hand it to RUN_AS, then stop being root.
if (env.RUN_AS && process.getuid && process.getuid() === 0) {
  const id = f => Number(require('child_process').execFileSync('id', [f, env.RUN_AS]).toString());
  const uid = id('-u'), gid = id('-g');
  const own = d => { fs.chownSync(d, uid, gid); if (fs.statSync(d).isDirectory()) fs.readdirSync(d).forEach(f => own(path.join(d, f))); };
  own(CFG.dataDir);
  process.setgid(gid); process.setuid(uid);
}

// ---------------------------------------------------------------- database
const db = new DatabaseSync(path.join(CFG.dataDir, 'agrigessa.db'));
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;
CREATE TABLE IF NOT EXISTS users (email TEXT PRIMARY KEY, name TEXT, phone TEXT, role TEXT NOT NULL DEFAULT 'director',
  pass TEXT NOT NULL, must_change INTEGER NOT NULL DEFAULT 1, created INTEGER, added_by TEXT, disabled INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, email TEXT NOT NULL, created INTEGER, seen INTEGER, agent TEXT);
CREATE TABLE IF NOT EXISTS entries (id TEXT PRIMARY KEY, json TEXT NOT NULL, updated INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0, by TEXT);
CREATE INDEX IF NOT EXISTS entries_updated ON entries(updated);
CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS log (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER, who TEXT, what TEXT, entry_id TEXT, detail TEXT);
CREATE TABLE IF NOT EXISTS outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, created INTEGER, by TEXT, channel TEXT, kind TEXT, to_addr TEXT,
  payload TEXT, status TEXT, sent INTEGER, error TEXT, tries INTEGER NOT NULL DEFAULT 0, info TEXT);
CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, name TEXT, type TEXT, size INTEGER, created INTEGER, by TEXT);
`);
const q = sql => db.prepare(sql);
const kvGet = k => { const r = q('SELECT v FROM kv WHERE k = ?').get(k); return r ? r.v : null; };
const kvSet = (k, v) => q('INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v').run(k, String(v));
function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}
const logRow = (who, what, id, detail) => q('INSERT INTO log (at, who, what, entry_id, detail) VALUES (?, ?, ?, ?, ?)').run(Date.now(), who, what, id || '', detail || '');

// ---------------------------------------------------------------- passwords
function hashPass(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(String(pw), salt, 32, { N: 16384, r: 8, p: 1 });
  return 'scrypt$' + salt.toString('base64') + '$' + h.toString('base64');
}
function checkPass(pw, stored) {
  const [alg, s, h] = String(stored || '').split('$');
  if (alg !== 'scrypt' || !s || !h) return false;
  const want = Buffer.from(h, 'base64');
  const got = crypto.scryptSync(String(pw), Buffer.from(s, 'base64'), want.length, { N: 16384, r: 8, p: 1 });
  return crypto.timingSafeEqual(want, got);
}
// Easy to read out over the phone: no 0/O, 1/l.
function tempPassword() {
  const A = 'abcdefghjkmnpqrstuvwxyz23456789', b = crypto.randomBytes(12);
  let s = ''; for (let i = 0; i < 12; i++) s += A[b[i] % A.length];
  return s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8);
}
const okEmail = e => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);
const sha = s => crypto.createHash('sha256').update(s).digest('hex');

function ensureOwner() {
  if (q('SELECT COUNT(*) n FROM users').get().n) return;
  const pw = CFG.adminPassword || tempPassword();
  q('INSERT INTO users (email, name, role, pass, must_change, created, added_by) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(CFG.adminEmail, 'Agrigessa', 'owner', hashPass(pw), CFG.adminPassword ? 0 : 1, Date.now(), 'setup');
  console.log('\n  First sign-in: ' + CFG.adminEmail + (CFG.adminPassword ? ' with ADMIN_PASSWORD' : '  temporary password: ' + pw) + '\n');
}

// ---------------------------------------------------------------- the books
function settingsRow() {
  const s = kvGet('settings');
  let settings = null; try { settings = s ? JSON.parse(s) : null; } catch (e) { settings = null; }
  return { settings, updated: Number(kvGet('settings_updated')) || 0 };
}
function bookData() {
  const txs = q('SELECT json FROM entries WHERE deleted = 0').all().map(r => { try { return JSON.parse(r.json); } catch (e) { return null; } }).filter(Boolean);
  return C.migrate({ version: 2, settings: settingsRow().settings || C.defaultData().settings, transactions: txs });
}
function nextRev() { return Math.max(Date.now(), Number(kvGet('rev')) || 0); }

const A = {}; // API actions: (payload, user) => result

A.whoami = (p, u) => ({ email: u.email, name: u.name || '', role: u.role, business: (settingsRow().settings || {}).business || 'Agrigessa',
  mail: mailReady(), sms: smsReady(), from: CFG.smtpUser || '', mustChange: !!u.must_change });

A.load = p => {
  const since = Number(p.since) || 0;
  let rev = since;
  const txs = [], deleted = [];
  for (const r of q('SELECT id, json, updated, deleted FROM entries WHERE updated > ?').all(since)) {
    if (r.updated > rev) rev = r.updated;
    if (r.deleted) deleted.push(r.id); else { try { txs.push(JSON.parse(r.json)); } catch (e) {} }
  }
  const st = settingsRow();
  if (st.updated > rev) rev = st.updated;
  return { rev, full: !since, tx: txs, deleted, settings: !since || st.updated > since ? st.settings : null };
};

A.save = (p, u) => {
  const who = u.email;
  const res = tx(() => {
    let now = nextRev();
    const get = q('SELECT deleted FROM entries WHERE id = ?');
    const put = q('INSERT INTO entries (id, json, updated, deleted, by) VALUES (?, ?, ?, 0, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json, updated = excluded.updated, deleted = 0, by = excluded.by');
    let n = 0;
    for (const t of Array.isArray(p.tx) ? p.tx : []) {
      if (!t || !t.id || typeof t !== 'object') continue;
      const id = String(t.id).slice(0, 80), existed = get.get(id);
      put.run(id, JSON.stringify(t), ++now, who);
      logRow(who, existed && !existed.deleted ? 'changed' : 'added', id, (t.type || '') + ' ' + (t.amount || ''));
      n++;
    }
    for (const id of Array.isArray(p.del) ? p.del.map(String) : []) {
      const r = get.get(id); if (!r || r.deleted) continue;
      q('UPDATE entries SET deleted = 1, updated = ?, by = ? WHERE id = ?').run(++now, who, id);
      logRow(who, 'deleted', id, ''); n++;
    }
    if (p.settings && typeof p.settings === 'object') {
      kvSet('settings', JSON.stringify(p.settings)); kvSet('settings_updated', ++now); logRow(who, 'settings', '', '');
    }
    kvSet('rev', now);
    return { rev: now, changed: n };
  });
  const st = settingsRow().settings || {};
  if (res.changed && st.mail && st.mail.alerts && who !== 'import') {
    // One email per burst of work: changes within a minute join the alert still waiting.
    const ids = (p.tx || []).map(t => String(t && t.id)), deleted = (p.del || []).map(String);
    const open = q("SELECT id, payload FROM outbox WHERE channel = 'email' AND kind = 'alert' AND status = 'queued' AND by = ? AND tries = 0 ORDER BY id DESC LIMIT 1").get(who);
    if (open) {
      const o = JSON.parse(open.payload);
      o.ids = [...new Set(o.ids.concat(ids))]; o.deleted = [...new Set(o.deleted.concat(deleted))];
      q('UPDATE outbox SET payload = ? WHERE id = ?').run(JSON.stringify(o), open.id);
    } else enqueue('email', 'alert', '', { who, ids, deleted, when: new Date().toISOString() }, who);
  }
  return { rev: res.rev };
};

A.upload = (p, u) => {
  if (!p.b64) throw new Error('No file');
  if (!/^(image\/(jpeg|png|webp|heic|heif|gif)|application\/pdf)$/.test(p.type)) throw new Error('Use a photo or a PDF');
  const bytes = Buffer.from(String(p.b64), 'base64');
  if (bytes.length > CFG.maxUpload) throw new Error('File too large (15 MB max)');
  const id = crypto.randomBytes(12).toString('hex');
  fs.writeFileSync(path.join(CFG.dataDir, 'files', id), bytes);
  q('INSERT INTO files (id, name, type, size, created, by) VALUES (?, ?, ?, ?, ?, ?)').run(id, String(p.name || 'document').slice(0, 120), p.type, bytes.length, Date.now(), u.email);
  return { id, size: bytes.length };
};
A.file = p => {
  const id = String(p.id || '');
  const r = /^[a-f0-9]{24}$/.test(id) && q('SELECT * FROM files WHERE id = ?').get(id);
  if (!r) throw new Error('Document not found');
  return { type: r.type, name: r.name, b64: fs.readFileSync(path.join(CFG.dataDir, 'files', id)).toString('base64') };
};

// people
const publicUser = (r, me) => ({ email: r.email, name: r.name || '', phone: r.phone || '', role: r.role, pending: !!r.must_change, you: r.email === me });
A.people = (p, u) => {
  const rows = q('SELECT * FROM users WHERE disabled = 0 ORDER BY role = \'owner\' DESC, created').all();
  const owner = (rows.find(r => r.role === 'owner') || {}).email || '';
  return { owner, editors: rows.map(r => r.email), users: rows.map(r => publicUser(r, u.email)), canManage: u.role === 'owner' };
};
A.share = (p, u) => {
  const email = String(p.email || '').trim().toLowerCase();
  if (!okEmail(email)) throw new Error('That is not an email address');
  const ex = q('SELECT * FROM users WHERE email = ?').get(email);
  if (ex && !ex.disabled) throw new Error(email + ' already has access');
  const pw = tempPassword();
  q(`INSERT INTO users (email, name, phone, role, pass, must_change, created, added_by, disabled) VALUES (?, ?, ?, 'director', ?, 1, ?, ?, 0)
     ON CONFLICT(email) DO UPDATE SET name = excluded.name, phone = excluded.phone, pass = excluded.pass, must_change = 1, disabled = 0, added_by = excluded.added_by`)
    .run(email, String(p.name || '').trim().slice(0, 80), String(p.phone || '').trim().slice(0, 30), hashPass(pw), Date.now(), u.email);
  logRow(u.email, 'gave access', '', email);
  return { ok: true, email, url: appUrl(), tempPassword: pw };
};
function ownerOnly(u) { if (u.role !== 'owner') throw new Error('Only the owner account can do this'); }
A.removeUser = (p, u) => {
  ownerOnly(u);
  const email = String(p.email || '').toLowerCase();
  if (email === u.email) throw new Error('You can\'t remove yourself');
  q('UPDATE users SET disabled = 1 WHERE email = ? AND role != \'owner\'').run(email);
  q('DELETE FROM sessions WHERE email = ?').run(email);
  logRow(u.email, 'removed access', '', email);
  return { ok: true };
};
A.resetPassword = (p, u) => {
  ownerOnly(u);
  const email = String(p.email || '').toLowerCase();
  if (!q('SELECT 1 FROM users WHERE email = ? AND disabled = 0').get(email)) throw new Error('No such person');
  const pw = tempPassword();
  q('UPDATE users SET pass = ?, must_change = 1 WHERE email = ?').run(hashPass(pw), email);
  q('DELETE FROM sessions WHERE email = ?').run(email);
  logRow(u.email, 'reset password', '', email);
  return { ok: true, email, url: appUrl(), tempPassword: pw };
};
A.changePassword = (p, u, ctx) => {
  const row = q('SELECT pass FROM users WHERE email = ?').get(u.email);
  if (!u.must_change && !checkPass(p.old || '', row.pass)) throw new Error('Your current password is wrong');
  const pw = String(p.password || '');
  if (pw.length < 8) throw new Error('Use at least 8 characters');
  q('UPDATE users SET pass = ?, must_change = 0 WHERE email = ?').run(hashPass(pw), u.email);
  q('DELETE FROM sessions WHERE email = ? AND token != ?').run(u.email, ctx.tokenHash); // sign out other devices
  return { ok: true };
};

// ---------------------------------------------------------------- outbox
function enqueue(channel, kind, to, payload, who) {
  return Number(q('INSERT INTO outbox (created, by, channel, kind, to_addr, payload, status) VALUES (?, ?, ?, ?, ?, ?, \'queued\')')
    .run(Date.now(), who || '', channel, kind, to || '', JSON.stringify(payload || {})).lastInsertRowid);
}
const cleanList = v => String(Array.isArray(v) ? v.join(',') : v || '').split(/[,;\s]+/).map(x => x.trim().toLowerCase()).filter(okEmail);
function directors(data) {
  const set = cleanList(data.settings.mail && data.settings.mail.alertTo);
  return set.length ? set : q('SELECT email FROM users WHERE disabled = 0').all().map(r => r.email);
}
function buildMail(kind, p, to, data) {
  let rcpt = to;
  if (kind === 'alert') { const r = directors(data).filter(e => e !== String(p.who || '').toLowerCase()); if (!r.length) return null; rcpt = r.join(','); }
  if (kind === 'weekly') { const s = data.settings; rcpt = (cleanList(s.mail && s.mail.weeklyTo).length ? cleanList(s.mail.weeklyTo) : directors(data)).join(','); }
  const m = C.emailContent(kind, p, data);
  if (!m) return null;
  m.to = rcpt; return m;
}

/** Ugandan mobile number in +2567XXXXXXXX form, or '' if it isn't one. */
function ugPhone(v) {
  const d = C.waNumber(v);
  return /^2567\d{8}$/.test(d) ? '+' + d : '';
}

A.queueMail = async (p, u) => {
  const kind = String(p.kind || '');
  if (['invoice', 'order', 'test', 'weekly'].indexOf(kind) < 0) throw new Error('Unknown email type');
  const to = cleanList(p.to);
  if (kind !== 'weekly' && !to.length) throw new Error('Enter an email address');
  const payload = kind === 'invoice' ? { ids: (p.ids || []).map(String) } : kind === 'order' ? { supplier: String(p.supplier || ''), items: p.items || [], note: String(p.note || ''), needBy: String(p.needBy || '') }
    : kind === 'weekly' ? { end: localDate(Date.now() - 864e5) } : {};
  if (kind === 'invoice') buildMail('invoice', payload, to.join(','), bookData()); // fail now if the sale isn't saved yet
  const id = enqueue('email', kind, to.join(','), payload, u.email);
  const r = await processOutbox(id);
  return { queued: true, sentNow: r.status === 'sent', status: r.status, error: r.error || '', from: CFG.smtpUser || '', ready: mailReady() };
};

/** p = {kind:'invoice', ids, to} | {kind:'order', supplier, items, note, needBy, to} | {kind:'message', to, message} */
A.sendSms = async (p, u) => {
  const kind = String(p.kind || '');
  if (['invoice', 'order', 'message'].indexOf(kind) < 0) throw new Error('Unknown text message type');
  const to = String(p.to || '').split(/[,;]+/).map(ugPhone);
  if (!to.length || to.some(x => !x)) throw new Error('Enter a Ugandan mobile number, e.g. 0753 352 915');
  const payload = kind === 'invoice' ? { ids: (p.ids || []).map(String) } : kind === 'order' ? { supplier: String(p.supplier || ''), items: p.items || [], note: String(p.note || ''), needBy: String(p.needBy || '') } : { message: String(p.message || '').slice(0, 459) };
  const text = C.smsText(kind, payload, bookData());
  if (!text.trim()) throw new Error(kind === 'invoice' ? 'No sale found for this text' : 'The message is empty');
  const id = enqueue('sms', kind, to.join(','), Object.assign(payload, { text }), u.email);
  const r = await processOutbox(id);
  return { queued: true, sentNow: r.status === 'sent', status: r.status, error: r.error || '', ready: smsReady(), parts: Math.ceil(text.length / 153) };
};

A.outbox = () => ({
  rows: q('SELECT * FROM outbox ORDER BY id DESC LIMIT 20').all().map(r => ({ created: new Date(r.created).toISOString(), by: r.by, channel: r.channel, kind: r.kind, to: r.to_addr, status: r.status, error: r.error || '', info: r.info || '' })),
  from: CFG.smtpUser || '', mail: mailReady(), sms: smsReady(), sender: CFG.atSender || '',
});

let mailer = null;
function getMailer() {
  if (!mailReady()) return null;
  if (!mailer) {
    const nodemailer = require('nodemailer');
    mailer = nodemailer.createTransport({ host: CFG.smtpHost, port: CFG.smtpPort, secure: CFG.smtpPort === 465, auth: { user: CFG.smtpUser, pass: CFG.smtpPass } });
  }
  return mailer;
}
async function sendSmsNow(to, text) {
  const body = new URLSearchParams({ username: CFG.atUser, to, message: text });
  if (CFG.atSender) body.set('from', CFG.atSender);
  const res = await fetch(CFG.atBase + '/version1/messaging', { method: 'POST', headers: { apiKey: CFG.atKey, Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(20000) });
  const raw = await res.text();
  let j = null; try { j = JSON.parse(raw); } catch (e) {}
  if (!res.ok || !j) throw new Error('SMS provider said ' + res.status + ': ' + raw.slice(0, 160));
  const rec = (j.SMSMessageData && j.SMSMessageData.Recipients) || [];
  const bad = rec.filter(r => !(r.statusCode === 100 || r.statusCode === 101 || r.statusCode === 102));
  if (!rec.length) throw new Error((j.SMSMessageData && j.SMSMessageData.Message) || 'SMS not accepted');
  if (bad.length) throw new Error(bad.map(r => r.number + ': ' + r.status).join('; '));
  return rec.map(r => r.cost).filter(Boolean).join(', ');
}

let outboxBusy = null;
/** Sends everything queued. With onlyId, waits for that row and returns its state. */
async function processOutbox(onlyId) {
  while (outboxBusy) await outboxBusy.catch(() => {});
  outboxBusy = (async () => {
    const rows = q('SELECT * FROM outbox WHERE status IN (\'queued\', \'waiting\') ' + (onlyId ? 'AND id = ?' : 'AND NOT (kind = \'alert\' AND created > ?) ORDER BY id LIMIT 50'))
      .all(onlyId || Date.now() - CFG.alertDelayMs);
    let data = null;
    const set = q('UPDATE outbox SET status = ?, sent = ?, error = ?, tries = tries + ?, info = COALESCE(?, info) WHERE id = ?');
    for (const r of rows) {
      const p = JSON.parse(r.payload || '{}');
      try {
        if (r.channel === 'sms') {
          if (!smsReady()) { set.run('waiting', null, 'Text messages are not set up on the server yet', 0, null, r.id); continue; }
          const cost = await sendSmsNow(r.to_addr, p.text);
          set.run('sent', Date.now(), '', 1, cost || null, r.id);
        } else {
          data = data || bookData();
          const m = buildMail(r.kind, p, r.to_addr, data);
          if (!m) { set.run('skipped', Date.now(), 'nothing to send', 0, null, r.id); continue; }
          const t = getMailer();
          if (!t) { set.run('waiting', null, 'Email is not set up on the server yet', 0, null, r.id); continue; }
          const info = await t.sendMail({ from: { name: m.name || 'Agrigessa', address: CFG.smtpUser }, to: m.to, subject: m.subject, html: m.html, text: m.text, replyTo: m.replyTo || undefined });
          set.run('sent', Date.now(), '', 1, String(info && info.messageId || ''), r.id);
        }
      } catch (e) {
        const tries = r.tries + 1, msg = String(e && e.message || e).slice(0, 300);
        // Network trouble: try again later (up to 6 times). Anything else: give up and show why.
        const transient = /ETIMEDOUT|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|timeout|aborted|fetch failed|\b5\d\d\b/i.test(msg);
        set.run(transient && tries < 6 ? 'queued' : 'failed', Date.now(), msg, 1, null, r.id);
        console.warn('outbox', r.id, r.channel, msg);
      }
    }
    return onlyId ? q('SELECT status, error FROM outbox WHERE id = ?').get(onlyId) : null;
  })();
  try { return await outboxBusy; } finally { outboxBusy = null; }
}

// ---------------------------------------------------------------- timers
const local = (ms = Date.now()) => new Date(ms + CFG.tzOffsetH * 36e5); // read with getUTC*
const localDate = ms => local(ms).toISOString().slice(0, 10);
function weeklyTick() {
  const d = local();
  if (d.getUTCDay() !== 1 || d.getUTCHours() < CFG.weeklyHour) return;
  const day = d.toISOString().slice(0, 10);
  if (kvGet('weekly_last') === day) return;
  kvSet('weekly_last', day);
  const data = bookData();
  if (!(data.settings.mail && data.settings.mail.weekly)) return;
  enqueue('email', 'weekly', '', { end: localDate(Date.now() - 864e5) }, 'timer');
  processOutbox().catch(e => console.warn(e));
}
function backupTick(force) {
  const day = localDate();
  if (!force && kvGet('backup_last') === day) return;
  const dir = path.join(CFG.dataDir, 'backups'), file = path.join(dir, 'agrigessa-' + day + '.db');
  try { fs.rmSync(file, { force: true }); db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`); } catch (e) { console.warn('backup failed', e.message); return; }
  kvSet('backup_last', day);
  const all = fs.readdirSync(dir).filter(f => /^agrigessa-\d{4}-\d\d-\d\d\.db$/.test(f)).sort();
  all.slice(0, Math.max(0, all.length - CFG.backupKeep)).forEach(f => fs.rmSync(path.join(dir, f), { force: true }));
  q('DELETE FROM sessions WHERE seen < ?').run(Date.now() - SESSION_MS);
  for (const [k, f] of fails) if (Date.now() - f.t > 15 * 6e4) fails.delete(k);
}

// ---------------------------------------------------------------- http
const SESSION_MS = 60 * 864e5;
const COOKIE = 'agri_sid';
function appUrl(req) {
  if (CFG.publicUrl) return CFG.publicUrl + '/';
  const r = req || lastReq;
  if (!r) return '';
  return (isHttps(r) ? 'https' : 'http') + '://' + r.headers.host + '/';
}
let lastReq = null;
const isHttps = req => !!req.socket.encrypted || (CFG.trustProxy && /^https/i.test(String(req.headers['x-forwarded-proto'] || '')));
const clientIp = req => (CFG.trustProxy && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '';
function cookies(req) {
  const out = {};
  String(req.headers.cookie || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
function setCookie(res, req, val, maxAgeS) {
  res.setHeader('Set-Cookie', `${COOKIE}=${val}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeS}` + (isHttps(req) ? '; Secure' : ''));
}
function sessionUser(req) {
  const tok = cookies(req)[COOKIE];
  if (!tok || tok.length > 100) return null;
  const h = sha(tok), s = q('SELECT * FROM sessions WHERE token = ?').get(h);
  if (!s || s.seen < Date.now() - SESSION_MS) return null;
  const u = q('SELECT * FROM users WHERE email = ? AND disabled = 0').get(s.email);
  if (!u) return null;
  if (Date.now() - s.seen > 36e5) q('UPDATE sessions SET seen = ? WHERE token = ?').run(Date.now(), h);
  return { u, tokenHash: h };
}

const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; frame-src 'self' blob:; object-src 'self' blob:; worker-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
};
function send(res, req, status, body, type, extra) {
  const h = Object.assign({ 'Content-Type': type || 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, SEC_HEADERS, extra || {});
  if (isHttps(req)) h['Strict-Transport-Security'] = 'max-age=31536000';
  res.writeHead(status, h);
  res.end(req.method === 'HEAD' ? undefined : body);
}
const json = (res, req, status, obj) => send(res, req, status, JSON.stringify(obj));
function readBody(req, limit) {
  return new Promise((ok, fail) => {
    const chunks = []; let n = 0;
    req.on('data', c => { n += c.length; if (n > limit) { fail(Object.assign(new Error('Too large'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { ok(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch (e) { fail(Object.assign(new Error('Bad request'), { status: 400 })); } });
    req.on('error', fail);
  });
}
// A page on another site must not be able to act as a signed-in director.
function sameOrigin(req) {
  const o = req.headers.origin;
  if (!o) return true;
  try { return new URL(o).host === req.headers.host; } catch (e) { return false; }
}

// login throttling: 8 wrong passwords per address per 15 minutes
const fails = new Map();
function throttled(key) { const f = fails.get(key); return f && f.n >= 8 && Date.now() - f.t < 15 * 6e4; }
function failed(key) { const f = fails.get(key); if (!f || Date.now() - f.t > 15 * 6e4) fails.set(key, { n: 1, t: Date.now() }); else f.n++; }

// static app files
const STATIC = {
  '/core.js': ['core.js', 'text/javascript; charset=utf-8'],
  '/icons.js': ['icons.js', 'text/javascript; charset=utf-8'],
  '/vendor/exceljs.min.js': ['vendor/exceljs.min.js', 'text/javascript; charset=utf-8'],
  '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
  '/icon.svg': ['icon.svg', 'image/svg+xml'],
  '/icon-192.png': ['icon-192.png', 'image/png'],
  '/icon-512.png': ['icon-512.png', 'image/png'],
  '/sw.js': ['sw.js', 'text/javascript; charset=utf-8'],
};
const fileCache = {};
function appFile(rel) {
  const f = path.join(CFG.appDir, rel), st = fs.statSync(f);
  const c = fileCache[rel];
  if (c && c.m === st.mtimeMs) return c.b;
  let b = fs.readFileSync(f);
  if (rel === 'index.html') {
    const s = b.toString('utf8').replace('<script src="vendor/exceljs.min.js"></script>', '<script>window.AGRI_SERVER=true;</script>\n<script src="vendor/exceljs.min.js"></script>');
    if (!/AGRI_SERVER/.test(s)) throw new Error('index.html: could not mark the server version');
    b = Buffer.from(s);
  }
  fileCache[rel] = { m: st.mtimeMs, b };
  return b;
}
const LOGIN_HTML = fs.readFileSync(path.join(__dirname, 'login.html'));

async function handle(req, res) {
  lastReq = req;
  const url = new URL(req.url, 'http://x'), p = url.pathname;
  if ((req.method === 'GET' || req.method === 'HEAD')) {
    if (p === '/healthz') return send(res, req, 200, 'ok', 'text/plain');
    if (p === '/' || p === '/index.html') return send(res, req, 200, appFile('index.html'), 'text/html; charset=utf-8', { 'Cache-Control': 'no-cache' });
    if (p === '/login') return send(res, req, 200, LOGIN_HTML, 'text/html; charset=utf-8', { 'Cache-Control': 'no-cache' });
    if (STATIC[p]) return send(res, req, 200, appFile(STATIC[p][0]), STATIC[p][1], { 'Cache-Control': p === '/sw.js' ? 'no-cache' : 'public, max-age=300' });
    return send(res, req, 404, 'Not found', 'text/plain');
  }
  if (req.method !== 'POST') return send(res, req, 405, 'Method not allowed', 'text/plain');
  if (!sameOrigin(req)) return json(res, req, 403, { error: 'Blocked' });

  if (p === '/auth/login') {
    const b = await readBody(req, 10000);
    const email = String(b.email || '').trim().toLowerCase(), key = clientIp(req) + '|' + email;
    if (throttled(key)) return json(res, req, 429, { error: 'Too many tries – wait 15 minutes' });
    const u = q('SELECT * FROM users WHERE email = ? AND disabled = 0').get(email);
    if (!u || !checkPass(b.password || '', u.pass)) { failed(key); return json(res, req, 401, { error: 'Wrong email or password' }); }
    fails.delete(key);
    const tok = crypto.randomBytes(32).toString('base64url');
    q('INSERT INTO sessions (token, email, created, seen, agent) VALUES (?, ?, ?, ?, ?)').run(sha(tok), email, Date.now(), Date.now(), String(req.headers['user-agent'] || '').slice(0, 200));
    setCookie(res, req, tok, SESSION_MS / 1000);
    return json(res, req, 200, { ok: true, mustChange: !!u.must_change });
  }
  if (p === '/auth/logout') {
    const tok = cookies(req)[COOKIE];
    if (tok) q('DELETE FROM sessions WHERE token = ?').run(sha(tok));
    setCookie(res, req, '', 0);
    return json(res, req, 200, { ok: true });
  }
  if (p === '/api/call') {
    const s = sessionUser(req);
    if (!s) return json(res, req, 401, { error: 'Please sign in' });
    const b = await readBody(req, 22 * 1024 * 1024);
    const fn = A[String(b.action || '')];
    if (!fn || typeof b.action !== 'string' || !Object.prototype.hasOwnProperty.call(A, b.action)) return json(res, req, 400, { error: 'Unknown action' });
    if (s.u.must_change && b.action !== 'changePassword' && b.action !== 'whoami') return json(res, req, 403, { error: 'Choose a new password first', mustChange: true });
    try {
      const result = await fn(b.payload && typeof b.payload === 'object' ? b.payload : {}, s.u, s);
      return json(res, req, 200, { ok: true, result });
    } catch (e) {
      return json(res, req, 400, { error: String(e && e.message || e) });
    }
  }
  return send(res, req, 404, 'Not found', 'text/plain');
}

// ---------------------------------------------------------------- start
function importBackup(file) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const data = C.migrate(raw);
  if (q('SELECT COUNT(*) n FROM entries').get().n) throw new Error('The server already has records – import only into an empty server.');
  A.save({ tx: data.transactions, del: [], settings: data.settings }, { email: 'import' });
  console.log('Imported', data.transactions.length, 'entries and settings from', file);
}

const argv = process.argv.slice(2);
if (argv[0] === '--import') { ensureOwner(); importBackup(argv[1]); process.exit(0); }
if (argv[0] === '--reset-password') {
  const email = String(argv[1] || '').toLowerCase(), pw = tempPassword();
  const r = q('UPDATE users SET pass = ?, must_change = 1, disabled = 0 WHERE email = ?').run(hashPass(pw), email);
  console.log(r.changes ? email + ' temporary password: ' + pw : 'No user ' + email); process.exit(r.changes ? 0 : 1);
}
if (argv[0] === '--backup-now') { backupTick(true); console.log('Backup written to', path.join(CFG.dataDir, 'backups')); process.exit(0); }

ensureOwner();
const server = http.createServer((req, res) => {
  handle(req, res).catch(e => {
    const st = e.status || 500;
    if (st === 500) console.error(e);
    if (!res.headersSent) json(res, req, st, { error: st === 500 ? 'Server error' : e.message });
  });
});
server.requestTimeout = 120000;
server.listen(CFG.port, () => {
  console.log(`Agrigessa server on port ${CFG.port}  data: ${CFG.dataDir}`);
  console.log(`  email: ${mailReady() ? 'on, from ' + CFG.smtpUser : 'off (set SMTP_USER and SMTP_PASS)'}   SMS: ${smsReady() ? 'on, ' + CFG.atUser + (CFG.atSender ? ' as ' + CFG.atSender : '') : 'off (set AT_USERNAME and AT_API_KEY)'}`);
});
setInterval(() => processOutbox().catch(e => console.warn(e)), CFG.outboxEveryMs).unref();
setInterval(weeklyTick, 60000).unref();
setInterval(() => { if (local().getUTCHours() >= 2) backupTick(false); }, 10 * 60000).unref();
setTimeout(() => { processOutbox().catch(() => {}); weeklyTick(); }, 3000).unref();
const stop = () => { server.close(); try { db.close(); } catch (e) {} process.exit(0); };
process.on('SIGTERM', stop); process.on('SIGINT', stop);
module.exports = { CFG };
