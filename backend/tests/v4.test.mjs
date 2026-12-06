/** 4.0: areas and the Today plan, routine sections, buy categories, health goals, rewards. */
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
function fails(b, action, payload, code = 'VALIDATION') {
  const r = b.call(action, payload);
  assert.equal(r.ok, false, `${action} should have failed`);
  assert.equal(r.error.code, code, r.error.message);
  return r.error;
}
const json = (v) => JSON.parse(JSON.stringify(v));
const data = (b) => json(ok(b, 'bootstrap'));

test('upgrade: a backup is made first, old to-dos get areas, renamed categories keep your own names', () => {
  const b = createBackend({ accessKey: 'test-key' });
  b.setup();
  const id = b.state().properties.SPREADSHEET_ID;
  const ss = b.state().spreadsheets[id];
  // Pretend this sheet came from 3.1: a to-do with no area, and one default category renamed by the user.
  ok(b, 'createTodo', { title: 'Old technical', list: 'Technical' });
  const todos = ss.sheets.Todos;
  const col = todos.rows[0].indexOf('areaId');
  todos.rows[1][col] = '';
  const cats = ss.sheets.Categories;
  const name = cats.rows[0].indexOf('name');
  cats.rows.find((r) => r[0] === 'cat_spend_food')[name] = 'Food';
  cats.rows.find((r) => r[0] === 'cat_spend_travel')[name] = 'Trips';
  b.state().properties.SCHEMA_VERSION = '3.1.0';
  b.setup();
  assert.equal(ss.copies.length, 1, 'backup copy made before upgrading');
  assert.ok(b.state().properties.LAST_BACKUP_URL);
  assert.equal(b.sheetRows('Todos')[0].areaId, 'area_professional');
  const byId = Object.fromEntries(b.sheetRows('Categories').map((c) => [c.id, c.name]));
  assert.equal(byId.cat_spend_food, 'Food & Tea');
  assert.equal(byId.cat_spend_travel, 'Trips', 'a name you chose is kept');
  b.setup();
  assert.equal(ss.copies.length, 1, 'no backup when nothing is upgraded');
  assert.equal(b.sheetRows('Areas').length, 5);
  assert.ok(b.triggers().includes('dailyJob') && b.triggers().includes('onSheetEdit'));
});

test('areas, planning and postponing', () => {
  const b = fresh();
  const L = b.ctx.Logic;
  const today = ok(b, 'ping').today;
  const yt = ok(b, 'createRecord', { table: 'areas', record: { name: 'Garden', color: '#22aa44' } });
  fails(b, 'createRecord', { table: 'areas', record: { name: 'Bad', color: 'red' } });
  fails(b, 'createRecord', { table: 'Todos', record: { title: 'x' } });
  const t = ok(b, 'createTodo', { title: 'Plant seeds', areaId: yt.id, priority: 'High' });
  ok(b, 'planTodo', { id: t.id, date: L.addDays(today, -1) });
  let v = json(L.todoView(data(b).todos, today, 'Asia/Kolkata'));
  assert.deepEqual(v.backlog.map((x) => x.title), ['Plant seeds'], 'an unfinished plan from yesterday is back in the backlog');
  assert.equal(b.ctx.rolloverTodos(today), 1);
  assert.equal(b.ctx.rolloverTodos(today), 0, 'counted once per planned day');
  ok(b, 'planTodo', { id: t.id, date: today });
  const row = data(b).todos.find((x) => x.id === t.id);
  assert.equal(+row.postponedCount, 1);
  assert.ok(L.todoPostponed(row, L.addDays(today, 1)));
  v = json(L.todoView(data(b).todos, today, 'Asia/Kolkata'));
  assert.deepEqual(v.today.map((x) => x.title), ['Plant seeds']);
  ok(b, 'planTodo', { id: t.id, date: '' });
  assert.equal(L.todoView(data(b).todos, today, 'Asia/Kolkata').today.length, 0);
});

test('routine sections: copied with the plan; deleting one keeps its items', () => {
  const b = fresh();
  const plan = ok(b, 'createRoutinePlan', { name: 'Dec', startDate: '2026-12-01' });
  const oral = ok(b, 'createRecord', { table: 'routineSections', record: { planId: plan.id, name: 'Oral care' } });
  fails(b, 'createRecord', { table: 'routineSections', record: { planId: 'rpl_nope0000', name: 'x' } });
  const brush = ok(b, 'createRoutineItem', { planId: plan.id, name: 'Brush', sectionId: oral.id });
  ok(b, 'createRoutineItem', { planId: plan.id, name: 'Walk' });
  const jan = ok(b, 'createRoutinePlan', { name: 'Jan', startDate: '2027-01-01', copyFromPlanId: plan.id });
  let d = data(b);
  const janSection = d.routineSections.find((s) => s.planId === jan.id);
  assert.equal(janSection.name, 'Oral care');
  assert.equal(d.routineItems.find((i) => i.planId === jan.id && i.name === 'Brush').sectionId, janSection.id);
  ok(b, 'deleteRecord', { table: 'routineSections', id: oral.id });
  d = data(b);
  assert.equal(d.routineItems.find((i) => i.id === brush.id).sectionId, '');
  assert.ok(!d.routineItems.find((i) => i.id === brush.id).deletedAt);
});

test('buy list: categories and the actual price paid', () => {
  const b = fresh();
  const item = ok(b, 'createBuyItem', { name: 'Headphones', categoryId: 'bcat_tech', price: 2000, term: 'Long' });
  assert.equal(item.categoryId, 'bcat_tech');
  const res = ok(b, 'markBought', { id: item.id, actualPrice: 1799 });
  assert.equal(+res.item.actualPrice, 1799);
});

test('health goals: yearly target, monthly breakdown, one number a day', () => {
  const b = fresh();
  const L = b.ctx.Logic;
  const year = ok(b, 'createRecord', { table: 'healthGoals', record: { title: 'Run', scope: 'Year', period: '2026', kind: 'Measure', target: 500, unit: 'km', aggregate: 'Sum' } });
  const dec = ok(b, 'createRecord', { table: 'healthGoals', record: { title: 'Run in Dec', scope: 'Month', period: '2026-12', kind: 'Measure', target: 40, unit: 'km', parentId: year.id } });
  const water = ok(b, 'createRecord', { table: 'healthGoals', record: { title: 'Water 3L', scope: 'Month', period: '2026-12', kind: 'Habit' } });
  fails(b, 'createRecord', { table: 'healthGoals', record: { title: 'x', scope: 'Year', period: '2026-12' } });
  const toLog = json(L.goalsToLog(data(b).healthGoals, '2026-12-05')).map((g) => g.title);
  assert.deepEqual(toLog.sort(), ['Run in Dec', 'Water 3L'], 'a yearly goal with a month breakdown is logged through the month');
  ok(b, 'logHealth', { goalId: dec.id, date: '2026-12-04', value: 5 });
  ok(b, 'logHealth', { goalId: dec.id, date: '2026-12-05', value: 3 });
  ok(b, 'logHealth', { goalId: dec.id, date: '2026-12-05', value: 4 });
  ok(b, 'logHealth', { goalId: water.id, date: '2026-12-05', value: 1 });
  let d = data(b);
  assert.equal(d.healthLogs.filter((l) => !l.deletedAt).length, 3, 'one row per goal per day');
  const m = L.goalProgress(d.healthGoals.find((g) => g.id === dec.id), d, '2026-12-05');
  assert.deepEqual([m.actual, m.target, m.streak], [9, 40, 2]);
  assert.equal(L.goalProgress(d.healthGoals.find((g) => g.id === year.id), d, '2026-12-05').actual, 9, 'month logs count toward the year');
  ok(b, 'logHealth', { goalId: dec.id, date: '2026-12-05', value: '' });
  d = data(b);
  assert.equal(L.goalProgress(d.healthGoals.find((g) => g.id === dec.id), d, '2026-12-05').actual, 5);
});

test('splitting an expense and ignoring one', () => {
  const b = fresh();
  const s = ok(b, 'createSpend', { amount: 1000, categoryId: 'cat_spend_shopping', merchant: 'DMart' });
  fails(b, 'splitSpend', { id: s.id, parts: [{ amount: 600 }, { amount: 300 }] });
  const r = ok(b, 'splitSpend', { id: s.id, parts: [{ amount: 700, categoryId: 'cat_spend_groceries' }, { amount: 300, categoryId: 'cat_spend_bills' }] });
  assert.equal(r.spends.length, 2);
  assert.equal(r.spends[1].splitOf, s.id);
  ok(b, 'updateSpend', { id: r.spends[1].id, changes: { status: 'Ignored' } });
  const L = b.ctx.Logic;
  const today = ok(b, 'ping').today;
  assert.equal(L.periodTotals(data(b), today, today).total, 700, 'ignored rows are not counted');
});

test('rewards: a perfect day earns one, using it is logged, using one you did not earn is recorded honestly', () => {
  const b = fresh();
  const L = b.ctx.Logic;
  const today = ok(b, 'ping').today;
  const y = L.addDays(today, -1);
  b.state().properties.LAST_EVALUATED_DATE = L.addDays(y, -1);
  const s = data(b).settings;
  ok(b, 'updateSettings', { values: { rewards: { ...s.rewards, day: { todoPct: 100, healthLogged: false, habitsMet: false, routine: 'none', routineSectionIds: [], spendLimits: [] } } } });
  // Yesterday's plan, finished yesterday.
  const t = ok(b, 'createTodo', { title: 'Plan', plannedFor: y });
  const ss = b.state().spreadsheets[b.state().properties.SPREADSHEET_ID].sheets.Todos;
  ok(b, 'setTodoDone', { id: t.id, done: true });
  const head = ss.rows[0];
  ss.rows[1][head.indexOf('doneAt')] = y + 'T10:00:00.000Z';
  assert.equal(ok(b, 'runEvaluations').earned, 1);
  assert.equal(ok(b, 'runEvaluations').earned, 0, 'each day is judged once');
  let d = data(b);
  const reward = d.rewards.find((r) => r.status === 'Earned');
  assert.equal(reward.earnedFor, y);
  assert.ok(d.evaluations.find((e) => e.date === y).perfect);
  const used = ok(b, 'useReward', { rewardTypeId: 'rwt_movie', rewardId: reward.id, entry: { table: 'movies', record: { title: 'Dune', rating: 5 } } });
  assert.equal(used.reward.status, 'Redeemed');
  assert.equal(used.entry.rewardId, reward.id);
  fails(b, 'useReward', { rewardTypeId: 'rwt_movie', rewardId: reward.id });
  const honest = ok(b, 'useReward', { rewardTypeId: 'rwt_custom', entry: { table: 'customRewardLogs', record: { customRewardId: 'crw_coffee' } } });
  assert.equal(honest.reward.status, 'Unearned');
  d = data(b);
  assert.equal(d.customRewardLogs[0].rewardId, honest.reward.id);
  assert.equal(honest.reward.what, 'Coffee date', 'named after the custom reward');
  assert.equal(L.perfectStreak(d.evaluations, today, false), 1);
});

test('the version number changes on every write, so open apps know to refresh', () => {
  const b = fresh();
  const v1 = ok(b, 'version').v;
  ok(b, 'createTodo', { title: 'x' });
  const v2 = ok(b, 'version').v;
  assert.notEqual(v1, v2);
});

test('period tracker: days make periods; cycle and next period come from your history', () => {
  const b = fresh();
  const L = b.ctx.Logic;
  fails(b, 'logPeriodDay', { date: '2026-12-01', flow: 'Gushing' });
  for (const start of ['2026-09-05', '2026-10-03', '2026-11-01']) {
    for (let i = 0; i < 5; i++) ok(b, 'logPeriodDay', { date: L.addDays(start, i), flow: i < 2 ? 'Heavy' : 'Light', symptoms: i ? [] : ['Cramps'] });
  }
  ok(b, 'logPeriodDay', { date: '2026-11-20', flow: 'Spotting' });
  let d = data(b);
  const v = json(L.cycleView(d.periodDays, '2026-12-05', d.settings));
  assert.deepEqual(v.periods.map((p) => p.start), ['2026-11-01', '2026-10-03', '2026-09-05'], 'spotting alone is not a period');
  assert.deepEqual([v.cycleLength, v.periodLength, v.nextStart, v.late], [29, 5, '2026-11-30', 5]);
  // Clearing a day removes it.
  ok(b, 'logPeriodDay', { date: '2026-11-20', flow: '', symptoms: [], notes: '' });
  d = data(b);
  assert.equal(d.periodDays.filter((x) => !x.deletedAt).length, 15);
  const fresh2 = json(L.cycleView([], '2026-12-05', d.settings));
  assert.deepEqual([fresh2.cycleLength, fresh2.last], [28, null], 'settings are used before there is history');
});

test('investments are shown apart: never spending, never against the budget', () => {
  const b = fresh();
  const L = b.ctx.Logic;
  const today = ok(b, 'ping').today;
  ok(b, 'createSpend', { amount: 500, merchant: 'Lunch', categoryId: 'cat_spend_food' });
  ok(b, 'createSpend', { amount: 10000, merchant: 'SIP', categoryId: 'cat_spend_investments' });
  ok(b, 'createSpend', { type: 'Income', amount: 90000, merchant: 'Salary', categoryId: 'cat_income_salary' });
  const d = data(b);
  const m = L.buildMoney(d, { today, settings: d.settings });
  assert.deepEqual([m.spent, m.invested], [500, 10000]);
  assert.ok(!m.byCategory.some((c) => c.categoryId === 'cat_spend_investments'));
  assert.deepEqual([L.moneyDay(d.spends, today).spent, L.moneyDay(d.spends, today).invested], [500, 10000]);
  assert.equal(L.guessCategory('Zerodha Broking', '', []), 'cat_spend_investments');
  assert.equal(L.guessCategory('groww', 'Rs 5000 debited for SIP', []), 'cat_spend_investments');
});
