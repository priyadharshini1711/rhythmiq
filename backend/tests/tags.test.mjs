/** Spending tags (house setup, wedding…) that add up across months, and editable project tasks. */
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

test('tags: stored tidy, added up across months by category, transfers and income left out', () => {
  const b = fresh();
  const L = b.ctx.Logic;
  const today = ok(b, 'ping').today;
  const lastMonth = L.addMonths(today.slice(0, 7) + '-01', -1);
  const sofa = ok(b, 'createSpend', { amount: 30000, merchant: 'Sofa', categoryId: 'cat_spend_shopping', date: lastMonth, tags: ' house  setup, Wedding ,House Setup' });
  assert.equal(sofa.tags, 'house setup, Wedding', 'trimmed, and the same tag twice (any case) kept once');
  ok(b, 'createSpend', { amount: 5000, merchant: 'Paint', categoryId: 'cat_spend_other', date: today, tags: 'House setup' });
  ok(b, 'createSpend', { amount: 900, merchant: 'Lunch', categoryId: 'cat_spend_food', date: today });
  ok(b, 'createSpend', { amount: 50000, merchant: 'To savings', categoryId: 'cat_spend_transfers', date: today, tags: 'House setup' });
  ok(b, 'createSpend', { type: 'Income', amount: 10000, merchant: 'Gift', date: today, tags: 'Wedding' });
  const totals = json(L.tagTotals(data(b)));
  const house = totals.find((t) => t.tag.toLowerCase() === 'house setup');
  assert.deepEqual([house.total, house.count, house.first, house.last], [35000, 2, lastMonth, today]);
  assert.deepEqual(house.months.map((m) => m.amount), [30000, 5000]);
  assert.deepEqual(house.categories.map((c) => c.name), ['Shopping', 'Other']);
  assert.equal(totals.find((t) => t.tag === 'Wedding').total, 30000, 'income is not counted as spending');
  assert.deepEqual(json(L.allTags(data(b).spends)).map((t) => t.toLowerCase()), ['house setup', 'wedding']);
  const lunch = data(b).spends.find((s) => s.merchant === 'Lunch');
  assert.equal(ok(b, 'updateSpend', { id: lunch.id, changes: { tags: 'Wedding, wedding' } }).tags, 'Wedding');
});

test('tag new expenses: typed-in and Gmail expenses get the tag until the end date; given tags win', () => {
  const b = fresh();
  const L = b.ctx.Logic;
  const today = ok(b, 'ping').today;
  ok(b, 'updateSettings', { values: { spendTag: { tag: 'Wedding season', until: L.addDays(today, 30) } } });
  assert.equal(ok(b, 'createSpend', { amount: 100, merchant: 'Flowers' }).tags, 'Wedding season');
  assert.equal(ok(b, 'createSpend', { amount: 100, merchant: 'Later', date: L.addDays(today, 40) }).tags, '', 'after the end date it stops');
  assert.equal(ok(b, 'createSpend', { amount: 100, merchant: 'Chosen', tags: '' }).tags, '', 'tags given (even none) are kept');
  assert.equal(ok(b, 'createSpend', { type: 'Income', amount: 100, merchant: 'Salary' }).tags, '');
  b.addMail([{ id: 'm1', threadId: 't1', subject: 'Forward SMS From: JM-KOTAKD-S', body: 'From: JM-KOTAKD-S\nSent Rs.250.00 from XX4321 to Decor Shop on ' + today.slice(8) + '-' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+today.slice(5, 7) - 1] + '-' + today.slice(2, 4) + '. UPI ref no. 670500000201.\nReceived At: now', from: 'noreply@mailer1.forward-sms.com', date: new Date().toISOString(), labels: ['Expenses'] }]);
  ok(b, 'syncGmail', {});
  assert.equal(data(b).spends.find((s) => s.merchant === 'Decor Shop').tags, 'Wedding season');
  ok(b, 'updateSettings', { values: { spendTag: { tag: '', until: '' } } });
  assert.equal(ok(b, 'createSpend', { amount: 100, merchant: 'After' }).tags, '');
});

test('project tasks: rename, change the due date and add notes; an empty title is refused', () => {
  const b = fresh();
  const p = ok(b, 'createProject', { name: 'Move house' });
  const t = ok(b, 'createProjectTask', { projectId: p.id, title: 'Book movers' });
  assert.equal(t.notes, '');
  const u = ok(b, 'updateProjectTask', { id: t.id, changes: { title: '  Book packers and movers ', dueDate: '2027-01-15', notes: 'Ask for 3 quotes' } });
  assert.deepEqual([u.title, u.dueDate, u.notes], ['Book packers and movers', '2027-01-15', 'Ask for 3 quotes']);
  const bad = b.call('updateProjectTask', { id: t.id, changes: { title: '   ' } });
  assert.equal(bad.ok, false);
  assert.equal(b.call('updateProjectTask', { id: t.id, changes: { dueDate: 'soon' } }).ok, false);
});
