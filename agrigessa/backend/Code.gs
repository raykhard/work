/**
 * Agrigessa shared books – Google Apps Script backend.
 *
 * Lives inside a Google Sheet owned by the business account. The sheet holds
 * the records; supporting documents go to a Drive folder. The web app runs as
 * the person using it, so only people the sheet is shared with can open the
 * books (Google sign-in does the checking).
 *
 * Setup: see SETUP-GOOGLE.md. In short: paste this file and Index.html into
 * Extensions › Apps Script, run setup once, then Deploy › New deployment ›
 * Web app (Execute as: User accessing the web app; Who has access: Anyone
 * with a Google account).
 */

const ENTRY_COLS = ['id', 'date', 'type', 'category', 'description', 'party', 'method', 'amount', 'ref', 'product', 'qty', 'price', 'document', 'entered_by', 'updated', 'deleted', 'json'];
const SHEET_ENTRIES = 'Entries', SHEET_SETTINGS = 'App settings', SHEET_LOG = 'Change log', SHEET_OUTBOX = 'Outbox';
const OUTBOX_COLS = ['created', 'by', 'kind', 'to', 'payload', 'status', 'sent', 'error'];
const FOLDER_NAME = 'Agrigessa supporting documents';

// ---------------------------------------------------------------- web app
function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Agrigessa – Sales & Expenses')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover')
    .addMetaTag('mobile-web-app-capable', 'yes');
}

/** Single entry point for the page: google.script.run.api(action, jsonString). */
function api(action, payload) {
  const p = payload ? JSON.parse(payload) : {};
  const fn = { whoami, load, save, upload, file, share, people, queueMail, outbox }[action];
  if (!fn) throw new Error('Unknown action ' + action);
  return JSON.stringify(fn(p));
}

function whoami() {
  return { email: Session.getActiveUser().getEmail() || '', business: (readSettings_().settings || {}).business || 'Agrigessa' };
}

/** Everything changed after `since` (ms). since 0 = the whole book. */
function load(p) {
  const since = Number(p.since) || 0;
  const sh = sheet_(SHEET_ENTRIES), rows = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, ENTRY_COLS.length).getValues() : [];
  const iU = ENTRY_COLS.indexOf('updated'), iD = ENTRY_COLS.indexOf('deleted'), iJ = ENTRY_COLS.indexOf('json');
  let rev = since;
  const tx = [], deleted = [];
  rows.forEach(r => {
    const u = Number(r[iU]) || 0;
    if (u > rev) rev = u;
    if (u <= since) return;
    if (r[iD] === true || r[iD] === 'TRUE') deleted.push(String(r[0]));
    else { try { tx.push(JSON.parse(r[iJ])); } catch (e) { /* skip a hand-broken row */ } }
  });
  const st = readSettings_();
  if (st.updated > rev) rev = st.updated;
  return { rev, full: !since, tx, deleted, settings: !since || st.updated > since ? st.settings : null };
}

/** p = {tx:[entries], del:[ids], settings:{}|null}. Last write wins per entry. */
function save(p) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const who = Session.getActiveUser().getEmail() || 'unknown';
    const props = PropertiesService.getScriptProperties();
    let now = Math.max(Date.now(), Number(props.getProperty('REV')) || 0);
    const sh = sheet_(SHEET_ENTRIES), last = sh.getLastRow();
    const ids = last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map(r => String(r[0])) : [];
    const rowOf = {}; ids.forEach((id, i) => { rowOf[id] = i + 2; });
    const log = [];
    const write = (id, values) => {
      if (rowOf[id]) sh.getRange(rowOf[id], 1, 1, values.length).setValues([values]);
      else { sh.appendRow(values); rowOf[id] = sh.getLastRow(); }
    };
    (p.tx || []).forEach(t => {
      if (!t || !t.id) return;
      const existed = !!rowOf[String(t.id)];
      const doc = t.doc && t.doc.name ? t.doc.name : 'MISSING';
      write(String(t.id), [String(t.id), t.date ? new Date(t.date + 'T00:00:00') : '', t.type || '', t.category || '', t.description || '', t.party || '', t.method || '', Number(t.amount) || 0,
        t.ref || '', t.product || '', t.qty === '' ? '' : t.qty, t.price === '' ? '' : t.price, doc, who, ++now, false, JSON.stringify(t)]);
      log.push([new Date(), who, existed ? 'changed' : 'added', t.id, (t.type || '') + ' ' + (t.amount || '')]);
    });
    (p.del || []).forEach(id => {
      if (!rowOf[id]) return;
      const r = rowOf[id];
      sh.getRange(r, ENTRY_COLS.indexOf('entered_by') + 1, 1, 3).setValues([[who, ++now, true]]);
      log.push([new Date(), who, 'deleted', id, '']);
    });
    if (p.settings) {
      const ss = sheet_(SHEET_SETTINGS);
      ss.getRange('A2:C2').setValues([[JSON.stringify(p.settings), ++now, who]]);
      log.push([new Date(), who, 'settings', '', '']);
    }
    const st = readSettings_().settings || {};
    if (st.mail && st.mail.alerts && (p.tx && p.tx.length || p.del && p.del.length)) {
      enqueue_('alert', '', { who, ids: (p.tx || []).map(t => String(t.id)), deleted: (p.del || []).map(String), when: new Date().toISOString() }, who);
    }
    if (log.length) { const lg = sheet_(SHEET_LOG); lg.getRange(lg.getLastRow() + 1, 1, log.length, 5).setValues(log); }
    props.setProperty('REV', String(now));
    SpreadsheetApp.flush();
    return { rev: now };
  } finally { lock.releaseLock(); }
}

/** p = {name, type, b64}. Stores a supporting document in the Drive folder. */
function upload(p) {
  if (!p.b64) throw new Error('No file');
  const allowed = /^(image\/(jpeg|png|webp|heic|heif|gif)|application\/pdf)$/;
  if (!allowed.test(p.type)) throw new Error('Use a photo or a PDF');
  const bytes = Utilities.base64Decode(p.b64);
  if (bytes.length > 15 * 1024 * 1024) throw new Error('File too large (15 MB max)');
  const f = folder_().createFile(Utilities.newBlob(bytes, p.type, String(p.name || 'document').slice(0, 120)));
  return { id: f.getId(), size: bytes.length };
}

/** p = {id}. Returns a stored document for viewing in the app. */
function file(p) {
  const f = DriveApp.getFileById(String(p.id));
  const b = f.getBlob();
  return { type: b.getContentType(), name: f.getName(), b64: Utilities.base64Encode(b.getBytes()) };
}

/** p = {email}. Shares the sheet and documents folder, so that person can use the app. */
function share(p) {
  const email = String(p.email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('That is not an email address');
  book_().addEditor(email);
  folder_().addEditor(email);
  const lg = sheet_(SHEET_LOG); lg.appendRow([new Date(), Session.getActiveUser().getEmail() || '', 'gave access', '', email]);
  return { ok: true, email, url: ScriptApp.getService().getUrl() };
}
function people() {
  const ss = book_();
  return { owner: ss.getOwner() ? ss.getOwner().getEmail() : '', editors: ss.getEditors().map(u => u.getEmail()) };
}

// ---------------------------------------------------------------- set-up
/** Run once from the Apps Script editor (select setup ▸ Run). */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Open Apps Script from the Google Sheet (Extensions › Apps Script), not on its own.');
  const props = PropertiesService.getScriptProperties();
  props.setProperty('SHEET_ID', ss.getId());
  if (!props.getProperty('FOLDER_ID')) props.setProperty('FOLDER_ID', DriveApp.createFolder(FOLDER_NAME).getId());
  sheet_(SHEET_ENTRIES); sheet_(SHEET_SETTINGS); sheet_(SHEET_LOG); sheet_(SHEET_OUTBOX);
  installTriggers_();
  const first = ss.getSheets()[0];
  if (first.getName() !== SHEET_ENTRIES && first.getLastRow() === 0 && ss.getSheets().length > 3) ss.deleteSheet(first);
  props.setProperty('OWNER', Session.getEffectiveUser().getEmail() || '');
  Logger.log('Ready. Sheet: %s  Documents folder: %s  Emails are sent from: %s', ss.getUrl(), folder_().getUrl(), props.getProperty('OWNER'));
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Agrigessa')
    .addItem('Give a director access…', 'addDirector')
    .addItem('Show the app link', 'showLink')
    .addToUi();
}

function addDirector() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('Give a director access', 'Their Google (Gmail) address:', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const email = r.getResponseText().trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { ui.alert('That is not an email address.'); return; }
  share({ email });
  ui.alert(email + ' can now open the app and see the books. Send them the app link (Agrigessa › Show the app link).');
}

function showLink() {
  const url = ScriptApp.getService().getUrl();
  SpreadsheetApp.getUi().alert(url ? 'App link:\n' + url : 'Not deployed yet: Deploy › New deployment › Web app (see the set-up guide).');
}

// ---------------------------------------------------------------- helpers
function book_() {
  const id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (!id) throw new Error('Not set up yet: run setup in Apps Script first.');
  return SpreadsheetApp.openById(id);
}
function folder_() {
  const id = PropertiesService.getScriptProperties().getProperty('FOLDER_ID');
  if (!id) throw new Error('Not set up yet: run setup in Apps Script first.');
  return DriveApp.getFolderById(id);
}
function sheet_(name) {
  const ss = book_();
  let sh = ss.getSheetByName(name);
  if (sh) return sh;
  sh = ss.insertSheet(name);
  const head = name === SHEET_ENTRIES ? ENTRY_COLS : name === SHEET_SETTINGS ? ['settings_json', 'updated', 'by'] : name === SHEET_OUTBOX ? OUTBOX_COLS : ['when', 'who', 'what', 'entry_id', 'detail'];
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#1E3A24').setFontColor('#F6F2E7');
  sh.setFrozenRows(1);
  if (name === SHEET_ENTRIES) {
    sh.getRange('B:B').setNumberFormat('yyyy-mm-dd'); sh.getRange('H:H').setNumberFormat('#,##0');
    sh.hideColumns(ENTRY_COLS.indexOf('updated') + 1, 3);
  }
  if (name === SHEET_SETTINGS) sh.getRange('A2:C2').setValues([['', 0, '']]);
  return sh;
}
function readSettings_() {
  const v = sheet_(SHEET_SETTINGS).getRange('A2:B2').getValues()[0];
  let settings = null; try { settings = v[0] ? JSON.parse(v[0]) : null; } catch (e) { settings = null; }
  return { settings, updated: Number(v[1]) || 0 };
}

// ---------------------------------------------------------------- email
// The web app runs as whoever is using it, so mail sent there would come from
// their own Gmail. Instead every email goes into the Outbox sheet, and a timer
// that runs as the sheet owner (the business account) sends it.

/** p = {kind:'invoice', ids:[...], to} | {kind:'order', supplier, to, items:[{product,qty,unit}], note, needBy} | {kind:'test', to} */
function queueMail(p) {
  const kind = String(p.kind || '');
  if (['invoice', 'order', 'test', 'weekly'].indexOf(kind) < 0) throw new Error('Unknown email type');
  const to = cleanList_(p.to);
  if (kind !== 'weekly' && !to.length) throw new Error('Enter an email address');
  const who = Session.getActiveUser().getEmail() || '';
  const payload = kind === 'invoice' ? { ids: (p.ids || []).map(String) } : kind === 'order' ? { supplier: String(p.supplier || ''), items: p.items || [], note: String(p.note || ''), needBy: String(p.needBy || '') } : {};
  if (kind === 'invoice') buildMail_('invoice', payload, to.join(','), book_Data_()); // fail now, not later, if the sale is not in the books yet
  enqueue_(kind, to.join(','), payload, who);
  let sentNow = false;
  if (isOwner_()) { processOutbox(); sentNow = true; }
  return { queued: true, sentNow, from: PropertiesService.getScriptProperties().getProperty('OWNER') || '' };
}

/** Recent outbox rows for the app's Email screen. */
function outbox() {
  const sh = sheet_(SHEET_OUTBOX), n = sh.getLastRow();
  if (n < 2) return { rows: [], from: PropertiesService.getScriptProperties().getProperty('OWNER') || '', quota: null };
  const start = Math.max(2, n - 19);
  const rows = sh.getRange(start, 1, n - start + 1, OUTBOX_COLS.length).getValues().reverse()
    .map(r => ({ created: r[0] instanceof Date ? r[0].toISOString() : String(r[0]), by: r[1], kind: r[2], to: r[3], status: r[5], error: r[7] }));
  return { rows, from: PropertiesService.getScriptProperties().getProperty('OWNER') || '' };
}

/** Timer (every 5 minutes, as the owner): send everything queued. */
function processOutbox() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return;
  try {
    const sh = sheet_(SHEET_OUTBOX), n = sh.getLastRow();
    if (n < 2) return;
    const rows = sh.getRange(2, 1, n - 1, OUTBOX_COLS.length).getValues();
    let data = null;
    for (let i = 0; i < rows.length; i++) {
      if (rows[i][5] !== 'queued') continue;
      data = data || book_Data_();
      const r = i + 2;
      try {
        const m = buildMail_(rows[i][2], JSON.parse(rows[i][4] || '{}'), rows[i][3], data);
        if (!m) { sh.getRange(r, 6, 1, 3).setValues([['skipped', new Date(), 'nothing to send']]); continue; }
        if (MailApp.getRemainingDailyQuota() < m.to.split(',').length) { sh.getRange(r, 8).setValue('daily email limit reached – will retry tomorrow'); break; }
        MailApp.sendEmail({ to: m.to, subject: m.subject, htmlBody: m.html, body: m.text, name: m.name, replyTo: m.replyTo || undefined });
        sh.getRange(r, 6, 1, 3).setValues([['sent', new Date(), '']]);
      } catch (e) {
        sh.getRange(r, 6, 1, 3).setValues([['failed', new Date(), String(e && e.message || e).slice(0, 300)]]);
      }
    }
  } finally { lock.releaseLock(); }
}

/** Timer (Mondays, as the owner): queue and send the weekly summary. */
function weeklySummary() {
  const data = book_Data_();
  if (!(data.settings.mail && data.settings.mail.weekly)) return;
  const tz = Session.getScriptTimeZone() || 'Africa/Kampala';
  const end = Utilities.formatDate(new Date(Date.now() - 864e5), tz, 'yyyy-MM-dd');
  enqueue_('weekly', '', { end }, 'timer');
  processOutbox();
}

function enqueue_(kind, to, payload, who) {
  sheet_(SHEET_OUTBOX).appendRow([new Date(), who || '', kind, to || '', JSON.stringify(payload), 'queued', '', '']);
}
function isOwner_() {
  const owner = PropertiesService.getScriptProperties().getProperty('OWNER');
  return !!owner && owner === Session.getEffectiveUser().getEmail();
}
function cleanList_(v) {
  return String(Array.isArray(v) ? v.join(',') : v || '').split(/[,;\s]+/).map(x => x.trim().toLowerCase()).filter(x => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
}
function directors_(data) {
  const set = cleanList_(data.settings.mail && data.settings.mail.alertTo);
  if (set.length) return set;
  const ss = book_(); const all = [ss.getOwner() && ss.getOwner().getEmail()].concat(ss.getEditors().map(u => u.getEmail()));
  return all.filter((x, i) => x && all.indexOf(x) === i).map(x => x.toLowerCase());
}
/** The whole book as the app sees it, for building emails. */
function book_Data_() {
  const sh = sheet_(SHEET_ENTRIES), n = sh.getLastRow(), iD = ENTRY_COLS.indexOf('deleted'), iJ = ENTRY_COLS.indexOf('json');
  const tx = [];
  if (n > 1) sh.getRange(2, 1, n - 1, ENTRY_COLS.length).getValues().forEach(r => {
    if (r[iD] === true || r[iD] === 'TRUE') return;
    try { tx.push(JSON.parse(r[iJ])); } catch (e) {}
  });
  return AgriCore.migrate({ version: 2, settings: readSettings_().settings || AgriCore.defaultData().settings, transactions: tx });
}

// ---- email builders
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
function buildMail_(kind, p, to, data) {
  const s = data.settings, c = s.currency ? s.currency + ' ' : '', N = AgriCore.fmtN, base = { name: s.business || 'Agrigessa', replyTo: s.email || '' };
  if (kind === 'invoice') {
    const v = AgriCore.invoiceInfo(data, p.ids || []);
    const rows = v.lines.map(l => [l.item, l.qty !== '' && l.qty != null ? N(l.qty) + (l.unit ? ' ' + l.unit : '') : '', l.price !== '' && l.price != null ? N(l.price) : '', N(l.amount)]);
    const inner = `<p style="margin:0 0 4px"><b>${H(v.kind)} ${H(v.number)}</b></p><p style="margin:0 0 16px;color:#4E5A51">Date ${H(AgriCore.dmy(v.date))}${v.party ? ' · To ' + H(v.party) : ''}</p>` +
      table_(['Item', 'Qty', 'Price', 'Amount'], rows, ['Total', '', '', c + N(v.total)]) +
      `<p style="margin:16px 0 0;font-size:15px"><b>${v.paid ? 'Paid – thank you.' : 'Amount due: ' + H(c + N(v.total))}</b></p>` +
      (!v.paid || v.owed > 0 ? `<p style="margin:6px 0 0">Total balance owed to ${H(v.business)}: <b>${H(c + N(v.owed))}</b></p>` : '') +
      (v.note ? `<p style="margin:16px 0 0;color:#4E5A51">${H(v.note)}</p>` : '');
    return Object.assign(base, { to, subject: `${v.business} ${v.kind.toLowerCase()} ${v.number}`, html: shell_(s, v.kind, inner), text: AgriCore.invoiceText(data, p.ids || []) });
  }
  if (kind === 'order') {
    const sup = (s.suppliers || []).find(x => x.name === p.supplier) || { name: p.supplier };
    const rows = (p.items || []).filter(i => i.product).map(i => [i.product, N(i.qty) + (i.unit ? ' ' + i.unit : '')]);
    if (!rows.length) return null;
    const inner = `<p style="margin:0 0 12px">Dear ${H(sup.name)},</p><p style="margin:0 0 12px">Please supply the following${p.needBy ? ' by <b>' + H(AgriCore.dmy(p.needBy)) + '</b>' : ''}:</p>` +
      table_(['Item', 'Quantity'], rows) + (p.note ? `<p style="margin:14px 0 0">${H(p.note)}</p>` : '') +
      `<p style="margin:14px 0 0">Please confirm the price and delivery. Thank you.</p>`;
    return Object.assign(base, { to, subject: `Order from ${s.business || 'Agrigessa'}${p.needBy ? ' – needed by ' + AgriCore.dmy(p.needBy) : ''}`, html: shell_(s, 'Purchase order', inner), text: AgriCore.orderText(s, sup.name, p.items || [], p.note, p.needBy) });
  }
  if (kind === 'alert') {
    const rcpt = directors_(data).filter(e => e !== String(p.who || '').toLowerCase());
    if (!rcpt.length) return null;
    const byId = {}; data.transactions.forEach(t => { byId[t.id] = t; });
    const lines = (p.ids || []).map(id => byId[id]).filter(Boolean);
    if (!lines.length && !(p.deleted || []).length) return null;
    const rows = lines.map(t => [AgriCore.dmy(t.date) + ' · ' + (t.type === 'Expense' && t.product ? 'Purchase' : t.type) + (t.party ? ' · ' + t.party : ''), (t.product ? t.product + (t.qty !== '' ? ' × ' + N(t.qty) : '') : t.category || ''), N(t.amount)]);
    const inner = `<p style="margin:0 0 12px"><b>${H(p.who || 'Someone')}</b> recorded ${lines.length} ${lines.length === 1 ? 'entry' : 'entries'}${(p.deleted || []).length ? ' and deleted ' + p.deleted.length : ''}.</p>` +
      (rows.length ? table_(['Entry', 'Item / account', 'Amount'], rows) : '') +
      `<p style="margin:14px 0 0;color:#4E5A51">Cash now ${H(c + N(AgriCore.balances(data, '9999-12-31').cash))} · ${H(s.bankName || 'Bank')} ${H(c + N(AgriCore.balances(data, '9999-12-31').bank))}</p>`;
    return Object.assign(base, { to: rcpt.join(','), subject: `${s.business || 'Agrigessa'}: ${lines.length} new ${lines.length === 1 ? 'entry' : 'entries'} by ${String(p.who || '').split('@')[0] || 'someone'}`, html: shell_(s, 'New entries', inner), text: rows.map(r => r.join(' – ')).join('\n') });
  }
  if (kind === 'weekly') {
    const w = AgriCore.weeklyFigures(data, p.end || new Date().toISOString().slice(0, 10));
    const rcpt = cleanList_(s.mail && s.mail.weeklyTo).length ? cleanList_(s.mail.weeklyTo) : directors_(data);
    const kpi = (l, v) => `<td style="padding:10px;background:#fff;border:1px solid #E4DDCB;width:33%"><div style="font-size:11px;color:#4E5A51;text-transform:uppercase">${H(l)}</div><div style="font-size:17px;font-weight:bold;color:${v < 0 ? '#A3361F' : '#1E3A24'}">${H(c + N(v))}</div></td>`;
    const inner = `<p style="margin:0 0 12px">Week ${H(AgriCore.dmy(w.from))} – ${H(AgriCore.dmy(w.to))} · ${w.entries} entries</p>
      <table style="width:100%;border-collapse:separate;border-spacing:6px"><tr>${kpi('Sales', w.sales)}${kpi('Costs', w.costs)}${kpi('Profit', w.profit)}</tr><tr>${kpi('Cash', w.cash)}${kpi(w.bankName || 'Bank', w.bank)}${kpi('Owed to us', w.debtors.reduce((a, x) => a + x.amount, 0))}</tr></table>` +
      (w.products.length ? '<h3 style="font-size:15px;margin:18px 0 6px">Sales by product</h3>' + table_(['Product', 'Qty', 'Amount'], w.products.map(x => [x.name, N(x.qty), N(x.amount)])) : '') +
      (w.debtors.length ? '<h3 style="font-size:15px;margin:18px 0 6px">Customers who owe</h3>' + table_(['Customer', 'Owes'], w.debtors.map(x => [x.name, N(x.amount)])) : '') +
      (w.creditors.length ? '<h3 style="font-size:15px;margin:18px 0 6px">We owe suppliers</h3>' + table_(['Supplier', 'Owed'], w.creditors.map(x => [x.name, N(x.amount)])) : '') +
      (w.missingDocs ? `<p style="margin:16px 0 0;color:#A3361F">${w.missingDocs} of this week's entries have no supporting document.</p>` : '');
    return Object.assign(base, { to: rcpt.join(','), subject: `${s.business || 'Agrigessa'} weekly summary ${AgriCore.dmy(w.from)} – ${AgriCore.dmy(w.to)}`, html: shell_(s, 'Weekly summary', inner),
      text: `Sales ${N(w.sales)} · Costs ${N(w.costs)} · Profit ${N(w.profit)} · Cash ${N(w.cash)} · ${w.bankName || 'Bank'} ${N(w.bank)}` });
  }
  if (kind === 'test') return Object.assign(base, { to, subject: `${s.business || 'Agrigessa'} – test email`, html: shell_(s, 'Test email', '<p style="margin:0">Email from the Agrigessa app is working.</p>'), text: 'Email from the Agrigessa app is working.' });
  return null;
}

function installTriggers_() {
  ScriptApp.getProjectTriggers().forEach(t => { if (['processOutbox', 'weeklySummary'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('processOutbox').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('weeklySummary').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(7).create();
}
