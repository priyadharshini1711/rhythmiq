/**
 * Rhythmiq – expenses from Gmail. Reads bank alerts (bank emails, or bank SMS forwarded to email) under one Gmail label and
 * adds each payment to Spends once. A time trigger runs it every 15 minutes; the first run reads everything already there.
 *
 * What it does with each message:
 * - Not a payment (OTP, failed payment, statement): skipped, and remembered so it is not read again.
 * - The same alert twice (same UPI / IMPS reference): kept once.
 * - Card or account not in Accounts yet: added, e.g. "Kotak Bank ••6983".
 * - Money moved to another of your own accounts: filed under Transfers, so it is not counted as spending.
 * - A merchant rule matches: filed with that category as Auto. Otherwise: Needs review, with a best-guess category.
 * Any row you edit in the app or the sheet is yours: the sync never changes it again.
 */
var GMAIL_DEFAULTS = { enabled: true, label: 'Expenses' };
var GMAIL_MAX_THREADS = 500;

function gmailSettings() {
  return Object.assign({}, GMAIL_DEFAULTS, getSettingsObject().gmail || {});
}

/** Time trigger entry point. */
function syncGmail() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return null;
  try {
    Db.reset();
    requestContext.requestId = 'gmail';
    var res = syncGmailNow({});
    Db.flushLogs();
    Logger.log('Gmail sync: ' + JSON.stringify(res));
    return res;
  } finally {
    lock.releaseLock();
  }
}

/** Reads every message under the label again (already imported ones are still skipped). Run from the editor if you need it. */
function resyncAllGmail() {
  PropertiesService.getScriptProperties().deleteProperty('GMAIL_LAST_SYNC');
  return syncGmail();
}

function gmailStatus() {
  var props = PropertiesService.getScriptProperties(), cfg = gmailSettings(), last = null;
  try { last = JSON.parse(props.getProperty('GMAIL_LAST_RESULT') || 'null'); } catch (e) { last = null; }
  return {
    enabled: cfg.enabled !== false, label: cfg.label, lastSync: props.getProperty('GMAIL_LAST_SYNC') || '', last: last,
    triggerInstalled: ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'syncGmail'; })
  };
}

function findOrCreateAccount(p, created) {
  var name = Logic.accountName(p);
  if (!name) return '';
  var live = Db.live('Accounts'), lower = name.toLowerCase();
  var hit = live.filter(function (a) { return String(a.name).toLowerCase() === lower; })[0];
  // An account you named yourself still matches when it carries the same last digits and bank (e.g. "Kotak 811 6983").
  if (!hit && p.last4) hit = live.filter(function (a) {
    var n = String(a.name).toLowerCase();
    return n.indexOf(p.last4) >= 0 && (!p.bank || n.indexOf(p.bank.toLowerCase().split(' ')[0]) >= 0);
  })[0];
  if (hit) return hit.id;
  var now = nowIso(), acc = { id: newId('acc'), name: name, type: p.accountType, sortOrder: live.length, createdAt: now, updatedAt: now, deletedAt: '' };
  Db.insert('Accounts', acc);
  Db.log({ entityId: acc.id, entityType: 'account', action: 'account_created', newValue: name, notes: 'From Gmail' });
  created.push(name);
  return acc.id;
}

/** An account of yours whose number ends with these digits ("983" matches "Kotak Bank ••6983"). */
function ownAccountEnding(digits) {
  if (!digits) return null;
  return Db.live('Accounts').filter(function (a) { var d = String(a.name).replace(/\D/g, ''); return d && (d.slice(-digits.length) === digits || digits.slice(-d.length) === d); })[0] || null;
}

/**
 * The sync. opts.full reads the whole label; otherwise only the last 7 days (the first run is always full). Returns
 * { imported, duplicates, skipped, accounts: [names added], label }.
 */
function syncGmailNow(opts) {
  var cfg = gmailSettings(), props = PropertiesService.getScriptProperties();
  var out = { imported: 0, duplicates: 0, skipped: 0, accounts: [], label: cfg.label };
  if (cfg.enabled === false || !cfg.label) return out;
  var full = opts.full || !props.getProperty('GMAIL_LAST_SYNC');
  var query = 'label:"' + String(cfg.label).replace(/"/g, '') + '"' + (full ? '' : ' newer_than:7d');
  var threads = [];
  for (var start = 0; start < GMAIL_MAX_THREADS; start += 100) {
    var page = GmailApp.search(query, start, 100);
    threads = threads.concat(page);
    if (page.length < 100) break;
  }
  var messages = [];
  threads.forEach(function (t) { t.getMessages().forEach(function (m) { messages.push(m); }); });
  messages.sort(function (a, b) { return a.getDate().getTime() - b.getDate().getTime(); });

  var seen = {}, refs = {}, skipped = {};
  Db.all('Spends').forEach(function (s) { if (s.sourceId) seen[s.sourceId] = 1; if (s.sourceRef) refs[s.sourceRef] = 1; });
  var skippedList = [];
  try { skippedList = JSON.parse(props.getProperty('GMAIL_SKIPPED') || '[]'); } catch (e) { skippedList = []; }
  skippedList.forEach(function (id) { skipped[id] = 1; });
  var o = logicOpts(), rules = Db.live('Merchant_Rules'), spends = Db.live('Spends');

  messages.forEach(function (msg) {
    var id = msg.getId();
    if (seen[id] || skipped[id]) return;
    var body = msg.getPlainBody() || msg.getBody();
    var p = Logic.parseBankEmail(msg.getSubject(), body, msg.getFrom());
    if (!p) { skipped[id] = 1; skippedList.push(id); out.skipped++; return; }
    if (p.ref && refs[p.ref]) { skipped[id] = 1; skippedList.push(id); out.duplicates++; return; }
    var mailDay = Logic.localDate(msg.getDate().toISOString(), o.tz);
    // The date in the alert is when you paid; forwarded SMS can arrive hours later. Trust it unless it is far off.
    var date = p.date && Math.abs((new Date(p.date) - new Date(mailDay)) / 86400000) <= 7 ? p.date : mailDay;
    var accountId = findOrCreateAccount(p, out.accounts);
    var categoryId = '', status = 'Review', merchant = p.merchant;
    var own = p.toAccount ? ownAccountEnding(p.toAccount) : null;
    if (own && own.id !== accountId) { categoryId = TRANSFER_CATEGORY_ID; merchant = 'To ' + own.name; status = 'Auto'; }
    else {
      var rule = Logic.matchRule(rules, merchant, '');
      if (rule) { categoryId = rule.categoryId; merchant = rule.friendlyName || merchant; status = 'Auto'; }
      else if (p.type === 'Expense') categoryId = Logic.guessCategory(merchant, '', spends);
    }
    var now = nowIso(), row = {
      id: newId('spd'), date: date, type: p.type, amount: p.amount, merchant: merchant || (p.type === 'Income' ? 'Money in' : 'Payment'),
      categoryId: categoryId, method: p.method === 'Other' ? '' : p.method, accountId: accountId, status: status, source: 'Gmail', notes: '',
      refundFrom: '', refundStatus: '', refundedAt: '', userEdited: false, splitOf: '',
      tags: p.type === 'Income' ? '' : autoTagFor(date), sourceId: id, sourceRef: p.ref, sourceText: String(body).replace(/\s+/g, ' ').split(/Received At:|_{5,}/)[0].replace(/^\s*From:\s*\S+\s*/, '').trim().slice(0, 300),
      createdAt: now, updatedAt: now, deletedAt: ''
    };
    Db.insert('Spends', row);
    spends.push(row);
    seen[id] = 1;
    if (p.ref) refs[p.ref] = 1;
    out.imported++;
  });

  if (out.imported) { Db.log({ entityId: 'gmail', entityType: 'spend', action: 'gmail_imported', newValue: out.imported, notes: out.accounts.join(', ') }); bumpDataVersion(); }
  props.setProperty('GMAIL_SKIPPED', JSON.stringify(skippedList.slice(-1500)));
  props.setProperty('GMAIL_LAST_SYNC', nowIso());
  props.setProperty('GMAIL_LAST_RESULT', JSON.stringify(out));
  return out;
}

/** "Sync now" from the app. full: true reads the whole label again. */
Actions.syncGmail = function (p) {
  try {
    return Object.assign(syncGmailNow({ full: !!(p && p.full) }), { status: gmailStatus() });
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError('GMAIL', 'Could not read Gmail: ' + (e && e.message ? e.message : e) + '. Run setup once in the Apps Script editor to allow Gmail access.');
  }
};
Actions.gmailStatus = function () { return gmailStatus(); };
