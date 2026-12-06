/** The manual money log: expenses and income with payment method and account. */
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
function fails(b, action, payload, code) {
  const r = b.call(action, payload);
  assert.equal(r.ok, false, `${action} should have failed`);
  assert.equal(r.error.code, code, r.error.message);
}
const json = (v) => JSON.parse(JSON.stringify(v));

test('accounts: Cash is set up, cards and bank accounts can be added, renamed and removed', () => {
  const b = fresh();
  assert.deepEqual(json(ok(b, 'bootstrap').accounts.map((a) => [a.id, a.type])), [['acc_cash', 'Cash']]);
  const hdfc = ok(b, 'createAccount', { name: 'HDFC Savings', type: 'Bank' });
  ok(b, 'createAccount', { name: 'SBI Salary', type: 'Bank' });
  const card = ok(b, 'createAccount', { name: 'Amazon Pay ICICI', type: 'Card' });
  fails(b, 'createAccount', { name: 'hdfc savings', type: 'Bank' }, 'VALIDATION');
  fails(b, 'createAccount', { name: 'X', type: 'Crypto' }, 'VALIDATION');
  ok(b, 'updateAccount', { id: card.id, changes: { name: 'ICICI Card' } });
  ok(b, 'deleteAccount', { id: hdfc.id });
  const live = json(ok(b, 'bootstrap').accounts).filter((a) => !a.deletedAt).map((a) => a.name);
  assert.deepEqual(live, ['Cash', 'SBI Salary', 'ICICI Card']);
});

test('income categories are seeded alongside spend categories, and setup adds them to older sheets', () => {
  const b = fresh();
  const cats = json(ok(b, 'bootstrap').categories);
  assert.ok(cats.some((c) => c.id === 'cat_income_salary' && c.domain === 'Income'));
  assert.equal(cats.filter((c) => c.domain === 'Spend').length, 14);
  const sheet = b.state().spreadsheets[b.state().properties.SPREADSHEET_ID].sheets.Categories;
  sheet.rows = sheet.rows.filter((r, i) => i === 0 || !String(r[0]).startsWith('cat_income_'));
  b.setup();
  assert.equal(json(ok(b, 'bootstrap').categories).filter((c) => c.domain === 'Income').length, 6);
  const c = ok(b, 'createCategory', { name: 'Rental income', domain: 'Income' });
  assert.equal(c.domain, 'Income');
  ok(b, 'createCategory', { name: 'Other', domain: 'Income' });
});

test('entries record type, method and account; bad values are refused', () => {
  const b = fresh();
  const card = ok(b, 'createAccount', { name: 'ICICI Card', type: 'Card' });
  const s = ok(b, 'createSpend', { amount: 450, merchant: 'Dinner', categoryId: 'cat_spend_food', method: 'Card', accountId: card.id });
  assert.deepEqual([s.type, s.method, s.accountId], ['Expense', 'Card', card.id]);
  const inc = ok(b, 'createSpend', { type: 'Income', amount: 85000, merchant: 'November salary', categoryId: 'cat_income_salary', method: 'Net banking' });
  assert.equal(inc.type, 'Income');
  fails(b, 'createSpend', { amount: 10, method: 'Cheque' }, 'VALIDATION');
  fails(b, 'createSpend', { amount: 10, accountId: 'acc_missing0000' }, 'VALIDATION');
  fails(b, 'createSpend', { amount: 10, type: 'Loan' }, 'VALIDATION');
  ok(b, 'updateSpend', { id: s.id, changes: { method: 'UPI', accountId: 'acc_cash' } });
});

test('month view: income, net, splits by method and account; old rows without a type count as expenses', () => {
  const L = fresh().ctx.Logic;
  const data = {
    categories: [{ id: 'cat_spend_food', name: 'Food' }],
    accounts: [{ id: 'acc_cash', name: 'Cash' }, { id: 'acc_card', name: 'ICICI Card' }],
    spends: [
      { id: 'a', date: '2027-01-02', type: 'Expense', amount: 200, categoryId: 'cat_spend_food', method: 'Cash', accountId: 'acc_cash' },
      { id: 'b', date: '2027-01-02', type: 'Expense', amount: 800, categoryId: 'cat_spend_food', method: 'Card', accountId: 'acc_card' },
      { id: 'c', date: '2027-01-05', type: '', amount: 100, categoryId: '', method: '', accountId: '' },
      { id: 'd', date: '2027-01-01', type: 'Income', amount: 50000, categoryId: 'cat_income_salary', method: 'Net banking' },
      { id: 'e', date: '2027-01-03', type: 'Expense', amount: 7000, categoryId: L.TRANSFERS, method: 'UPI' }
    ]
  };
  const m = L.buildMoney(data, { today: '2027-01-10', settings: {} });
  assert.deepEqual([m.spent, m.income, m.net, m.activeDays], [1100, 50000, 48900, 2]);
  assert.deepEqual(JSON.parse(JSON.stringify(m.byMethod)), [{ method: 'Card', amount: 800 }, { method: 'Cash', amount: 200 }, { method: 'Not set', amount: 100 }]);
  assert.deepEqual(JSON.parse(JSON.stringify(m.byAccount.map((a) => [a.name, a.amount]))), [['ICICI Card', 800], ['Cash', 200], ['Not set', 100]]);
  const day = L.moneyDay(data.spends, '2027-01-02');
  assert.deepEqual([day.entries.length, day.spent, day.income], [2, 1000, 0]);
  assert.equal(L.moneyDay(data.spends, '2027-01-03').spent, 0, 'transfers are not spending');
});

