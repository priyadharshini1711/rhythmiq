/** Version 3.1: buy-list terms, project board, food journal, affirmations, refundable expenses. */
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

test('buy list items are short-term by default and can be long-term', () => {
  const b = fresh();
  assert.equal(ok(b, 'createBuyItem', { name: 'Phone case' }).horizon, 'Short');
  const car = ok(b, 'createBuyItem', { name: 'Car', horizon: 'Long', price: 900000 });
  assert.equal(car.horizon, 'Long');
  fails(b, 'createBuyItem', { name: 'x', horizon: 'Medium' }, 'VALIDATION');
  assert.equal(ok(b, 'updateBuyItem', { id: car.id, changes: { horizon: 'Short' } }).horizon, 'Short');
});

test('project board: new projects start in New; tasks move between To do, Doing and Done', () => {
  const b = fresh();
  const L = b.ctx.Logic;
  const p = ok(b, 'createProject', { name: 'Home lab' });
  assert.equal(p.status, 'New');
  assert.equal(ok(b, 'updateProject', { id: p.id, changes: { status: 'In progress' } }).status, 'In progress');
  assert.equal(L.projectColumn({ status: 'Active' }), 'In progress', '3.0 projects land in In progress');
  const t = ok(b, 'createProjectTask', { projectId: p.id, title: 'Buy a mini PC' });
  assert.equal(t.stage, 'To do');
  let m = ok(b, 'setProjectTaskStage', { id: t.id, stage: 'Doing' });
  assert.deepEqual([m.stage, m.done], ['Doing', false]);
  m = ok(b, 'setProjectTaskStage', { id: t.id, stage: 'Done' });
  assert.deepEqual([m.stage, m.done, !!m.doneAt], ['Done', true, true]);
  fails(b, 'setProjectTaskStage', { id: t.id, stage: 'Blocked' }, 'VALIDATION');
  assert.equal(ok(b, 'setProjectTaskStage', { id: t.id, stage: 'To do' }).stage, 'To do');
  assert.equal(L.taskStage({ done: true }), 'Done', 'tasks from 3.0 without a stage');
  const s = L.projectStatus(json(ok(b, 'bootstrap')).projects[0], json(ok(b, 'bootstrap')).projectTasks, ok(b, 'ping').today);
  assert.deepEqual([s.done, s.total], [0, 1]);
});

test('an existing idea starts as a new project', () => {
  const b = fresh();
  const idea = ok(b, 'createIdea', { title: 'Recipe app' });
  const r = ok(b, 'startIdeaAsProject', { id: idea.id });
  assert.equal(r.project.status, 'New');
  assert.equal(r.idea.projectId, r.project.id);
});

test('food journal: one row per day, saved again by date; typed totals win over item sums', () => {
  const b = fresh();
  const L = b.ctx.Logic;
  const today = ok(b, 'ping').today;
  const d1 = ok(b, 'saveFoodDay', { date: today, notes: '3 chai, almonds, rice and dal' });
  assert.equal(d1.id, 'fday_' + today.replace(/-/g, ''));
  ok(b, 'createFood', { item: 'Chai', meal: 'Snack', calories: 90, protein: 2 });
  let data = json(ok(b, 'bootstrap'));
  let h = L.buildHealth(data, { today, settings: data.settings });
  assert.deepEqual([h.calories, h.protein], [90, 2], 'items add up while no totals are typed');
  ok(b, 'saveFoodDay', { date: today, notes: '3 chai, almonds, rice and dal', calories: 1450, protein: 48 });
  data = json(ok(b, 'bootstrap'));
  assert.equal(data.foodDays.length, 1, 'same row, not a new one');
  h = L.buildHealth(data, { today, settings: data.settings });
  assert.deepEqual([h.calories, h.protein, h.day.notes], [1450, 48, '3 chai, almonds, rice and dal']);
  fails(b, 'saveFoodDay', { date: 'today' }, 'VALIDATION');
  fails(b, 'saveFoodDay', { date: today, calories: -5 }, 'VALIDATION');
});

test('short-term and long-term weight goals each track progress', () => {
  const b = fresh();
  const L = b.ctx.Logic;
  const today = ok(b, 'ping').today;
  ok(b, 'updateSettings', { values: { health: { startWeight: 80, goalWeight: 76, goalDate: L.addDays(today, 60), longGoalWeight: 68, longGoalDate: L.addDays(today, 365), calorieTarget: 0, proteinTarget: 0 } } });
  ok(b, 'logWeight', { weight: 78 });
  const data = json(ok(b, 'bootstrap'));
  const h = L.buildHealth(data, { today, settings: data.settings });
  assert.deepEqual([h.short.weight, h.short.toGo, h.short.progress, h.short.daysLeft], [76, 2, 50, 60]);
  assert.deepEqual([h.long.weight, h.long.toGo, h.long.progress], [68, 10, 17]);
});

test('affirmations: seeded, editable, and one a day with favourites first', () => {
  const b = fresh();
  const L = b.ctx.Logic;
  const list = json(ok(b, 'bootstrap')).affirmations;
  assert.equal(list.length, 3);
  const a = L.dailyAffirmation(list, '2027-01-01');
  assert.equal(L.dailyAffirmation(list, '2027-01-01').id, a.id, 'stable through the day');
  assert.notEqual(L.dailyAffirmation(list, '2027-01-02').id, a.id, 'changes the next day');
  const mine = ok(b, 'createAffirmation', { text: 'I finish what I start.' });
  ok(b, 'updateAffirmation', { id: mine.id, changes: { favorite: true } });
  const all = json(ok(b, 'bootstrap')).affirmations;
  assert.equal(L.dailyAffirmation(all, '2027-03-09').id, mine.id, 'only favourites when there are some');
  fails(b, 'createAffirmation', { text: ' ' }, 'VALIDATION');
  ok(b, 'deleteAffirmation', { id: mine.id });
});

test('refundable expenses: owed until received, grouped by who owes them', () => {
  const b = fresh();
  const L = b.ctx.Logic;
  const cab = ok(b, 'createSpend', { amount: 650, merchant: 'Client visit cab', categoryId: 'cat_spend_travel', refundFrom: 'Office' });
  assert.deepEqual([cab.refundFrom, cab.refundStatus], ['Office', 'Pending']);
  const meds = ok(b, 'createSpend', { amount: 1200, merchant: 'Medicines for Appa', refundFrom: ' Father ' });
  assert.equal(meds.refundFrom, 'Father', 'trimmed');
  ok(b, 'createSpend', { amount: 300, merchant: 'Team lunch', refundFrom: 'office' });
  ok(b, 'createSpend', { amount: 90, merchant: 'Tea' });
  let data = json(ok(b, 'bootstrap'));
  let r = L.refunds(data.spends);
  assert.equal(r.total, 2150);
  assert.deepEqual(json(r.people.map((p) => [p.name, p.total, p.ids.length])), [['Father', 1200, 1], ['Office', 950, 2]]);
  assert.equal(L.buildMoney(data, { today: ok(b, 'ping').today, settings: {} }).refundable, 2150);
  const done = ok(b, 'markRefundsReceived', { ids: [cab.id] }).spends[0];
  assert.deepEqual([done.refundStatus, !!done.refundedAt], ['Received', true]);
  data = json(ok(b, 'bootstrap'));
  assert.equal(L.refunds(data.spends).total, 1500);
  const cleared = ok(b, 'updateSpend', { id: meds.id, changes: { refundFrom: '' } });
  assert.deepEqual([cleared.refundFrom, cleared.refundStatus], ['', '']);
  const back = ok(b, 'updateSpend', { id: meds.id, changes: { refundFrom: 'Father' } });
  assert.equal(back.refundStatus, 'Pending');
  fails(b, 'createSpend', { amount: 10, refundFrom: 'X', refundStatus: 'Maybe' }, 'VALIDATION');
});
