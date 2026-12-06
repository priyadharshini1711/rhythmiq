/** Expenses from bank alerts in Gmail: bank emails, or bank SMS forwarded to email by an SMS-forwarding app. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBackend } from '../dev/fake-gas.mjs';

function fresh() {
  const b = createBackend({ accessKey: 'test-key' });
  b.setup();
  return b;
}
function ok(b, action, payload) {
  const r = b.call(action, payload);
  assert.equal(r.ok, true, `${action} failed: ${r.error && r.error.message}`);
  return r.data;
}
const json = (v) => JSON.parse(JSON.stringify(v));
const data = (b) => json(ok(b, 'bootstrap'));
const FOOT = '\nReceived At: 05/12/2026, 6:45 pm\n\n________________________________\n\nYou are receiving this email because you are added as a recipient at Forward SMS. To know more, please visit https://forward-sms.com';
let n = 0;
/** A forwarded bank SMS, the way the forwarding app emails it. */
const sms = (code, text, minutesAgo, label = 'Expenses') => ({
  id: 'msg_' + (++n), threadId: 'thr_' + n, subject: 'Forward SMS From: ' + code, body: 'From: ' + code + '\n' + text + FOOT,
  from: 'Forward SMS <noreply@mailer2.forward-sms.com>', date: new Date(Date.now() - minutesAgo * 60000).toISOString(), labels: [label]
});
const day = (b, offset) => b.ctx.Logic.addDays(ok(b, 'ping').today, offset);
const smsDay = (iso) => { const [y, m, d] = iso.split('-'); return `${d}-${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m - 1]}-${y.slice(2)}`; };

test('parser: reads Kotak UPI, ICICI IMPS, HSBC card and bank emails; skips OTPs, failed payments and statements', () => {
  const L = fresh().ctx.Logic;
  const p = (code, text) => json(L.parseBankEmail('Forward SMS From: ' + code, 'From: ' + code + '\n' + text + FOOT, 'noreply@mailer2.forward-sms.com'));
  const kotak = p('JD-KOTAKD-S', 'Sent Rs.60.00 from XX4321 to Corner Coffee on 05-Dec-26. UPI ref no. 670500000001. Not you? Tap https://kotk.in/x to report -Kotak');
  assert.deepEqual([kotak.type, kotak.amount, kotak.merchant, kotak.method, kotak.bank, kotak.last4, kotak.date, kotak.ref], ['Expense', 60, 'Corner Coffee', 'UPI', 'Kotak', '4321', '2026-12-05', '670500000001']);
  assert.equal(L.accountName(kotak), 'Kotak Bank ••4321');
  const got = p('JM-KOTAKD-S', 'Received Rs.21000.00 from A FRIEND in your Kotak811 a/c XX4321 on 05-Dec-26. UPI ref no. 633900000002. View balance: https://kotk.in/x -Kotak');
  assert.deepEqual([got.type, got.amount, got.merchant], ['Income', 21000, 'A FRIEND']);
  const imps = p('BP-ICICIT-S', 'ICICI Bank Acct XX888 debited with Rs 49,900.00 on 05-Dec-26 & Acct XX321 credited.IMPS:633900000003. Call 18002662 for dispute');
  assert.deepEqual([imps.type, imps.amount, imps.bank, imps.last4, imps.toAccount, imps.method], ['Expense', 49900, 'ICICI', '888', '321', 'Net banking']);
  const card = p('JM-HSBCIN-S', 'HSBC Credit Card xx5555 used at ZOMATO for INR 301.49 on 05/12/26. Avl limit INR 529896.14; due INR 10103.86. Call to report fraud.');
  assert.deepEqual([card.amount, card.merchant, card.method, L.accountName(card), card.date], [301.49, 'ZOMATO', 'Card', 'HSBC Card ••5555', '2026-12-05']);
  const mail = json(L.parseBankEmail('Transaction alert', 'Transaction alert: INR 799 spent on Axis Bank Credit Card no. XX9988 at MYNTRA on 05-12-26 10:15:00 IST. Available limit INR 50,000', 'alerts@axisbank.com'));
  assert.deepEqual([mail.amount, mail.merchant, L.accountName(mail)], [799, 'MYNTRA', 'Axis Card ••9988']);
  assert.equal(p('TX-SRCHKT-S', 'your payment for Lukzer could not be completed. Any amount if debited from your account will get refunded within 4-5 business days.'), null);
  assert.equal(p('JM-OLXTXN-S', 'Dear Customer, use code 9183 to login to your OLX account.'), null);
  assert.equal(L.parseBankEmail('Statement', 'Your credit card statement is ready. Total amount due Rs 4,500', 'alerts@axisbank.com'), null);
});

test('sync: imports past alerts once, adds missing accounts, drops repeat forwards, files own-account transfers', () => {
  const b = fresh();
  assert.ok(b.triggers().includes('syncGmail'), 'setup installs the 15-minute Gmail trigger');
  const d0 = smsDay(day(b, -1));
  b.addMail([
    sms('JM-KOTAKD-S', `Sent Rs.60.00 from XX4321 to Corner Coffee on ${d0}. UPI ref no. 670500000001. -Kotak`, 1500),
    sms('JM-KOTAKD-S', `Sent Rs.60.00 from XX4321 to Corner Coffee on ${d0}. UPI ref no. 670500000001. -Kotak`, 900), // the same SMS forwarded again
    sms('JM-KOTAKD-S', `Received Rs.21000.00 from A FRIEND in your Kotak811 a/c XX4321 on ${d0}. UPI ref no. 633900000002. -Kotak`, 1400),
    sms('JM-HSBCIN-S', `HSBC Credit Card xx5555 used at ZOMATO for INR 301.49 on ${day(b, -1).split('-').reverse().join('/').replace(/\/(\d{2})(\d{2})$/, '/$2')}. Avl limit INR 529896.14.`, 1300),
    sms('BP-ICICIT-S', `ICICI Bank Acct XX888 debited with Rs 49,900.00 on ${d0} & Acct XX321 credited.IMPS:633900000003.`, 1200),
    sms('TX-SRCHKT-S', 'your payment for Lukzer could not be completed. Any amount if debited will get refunded.', 1100),
    sms('JM-OLXTXN-S', 'Dear Customer, use code 9183 to login to your OLX account.', 1000),
    sms('JM-KOTAKD-S', 'Sent Rs.99.00 from XX4321 to Somewhere Else on 05-Dec-26. UPI ref no. 670500000009.', 800, 'Other label')
  ]);
  const res = ok(b, 'syncGmail', {});
  assert.deepEqual([res.imported, res.duplicates, res.skipped], [4, 1, 2]);
  assert.deepEqual(res.accounts.sort(), ['HSBC Card ••5555', 'ICICI Bank ••888', 'Kotak Bank ••4321']);
  let d = data(b);
  const by = (m) => d.spends.find((s) => s.merchant === m);
  const coffee = by('Corner Coffee');
  assert.deepEqual([coffee.amount, coffee.type, coffee.method, coffee.source, coffee.status, coffee.date], [60, 'Expense', 'UPI', 'Gmail', 'Review', day(b, -1)]);
  assert.equal(d.accounts.find((a) => a.id === coffee.accountId).name, 'Kotak Bank ••4321');
  assert.equal(by('A FRIEND').type, 'Income');
  assert.equal(by('ZOMATO').categoryId, 'cat_spend_food', 'a well-known name gets a best-guess category');
  const transfer = d.spends.find((s) => s.amount === 49900);
  assert.deepEqual([transfer.categoryId, transfer.merchant, transfer.status], ['cat_spend_transfers', 'To Kotak Bank ••4321', 'Auto']);
  assert.equal(ok(b, 'syncGmail', {}).imported, 0, 'a second run adds nothing');
  assert.equal(d.spends.length, 4);
});

test('sync: merchant rules file it as Auto; your edits and deletions are never undone; the label can be changed', () => {
  const b = fresh();
  ok(b, 'saveMerchantRule', { pattern: 'corner coffee', categoryId: 'cat_spend_food', friendlyName: 'Coffee' });
  b.addMail([sms('JM-KOTAKD-S', 'Sent Rs.60.00 from XX4321 to Corner Coffee on 05-Dec-26. UPI ref no. 670500000011.', 60)]);
  ok(b, 'syncGmail', {});
  let d = data(b);
  const s = d.spends[0];
  assert.deepEqual([s.merchant, s.categoryId, s.status], ['Coffee', 'cat_spend_food', 'Auto']);
  ok(b, 'updateSpend', { id: s.id, changes: { amount: 65, notes: 'with a snack' } });
  ok(b, 'deleteSpend', { id: s.id });
  ok(b, 'syncGmail', { full: true });
  d = data(b);
  assert.equal(d.spends.filter((x) => !x.deletedAt).length, 0, 'a deleted import does not come back');
  ok(b, 'updateSettings', { values: { gmail: { enabled: true, label: 'Bank alerts' } } });
  b.addMail([sms('JM-KOTAKD-S', 'Sent Rs.10.00 from XX4321 to Tea Stall on 05-Dec-26. UPI ref no. 670500000012.', 30, 'Bank alerts')]);
  const res = ok(b, 'syncGmail', { full: true });
  assert.equal(res.imported, 1);
  assert.equal(res.status.label, 'Bank alerts');
  ok(b, 'updateSettings', { values: { gmail: { enabled: false, label: 'Bank alerts' } } });
  b.addMail([sms('JM-KOTAKD-S', 'Sent Rs.11.00 from XX4321 to Tea Stall on 05-Dec-26. UPI ref no. 670500000013.', 20, 'Bank alerts')]);
  assert.equal(ok(b, 'syncGmail', {}).imported, 0, 'turned off, it reads nothing');
  assert.equal(ok(b, 'ping').gmail.triggerInstalled, true);
});
