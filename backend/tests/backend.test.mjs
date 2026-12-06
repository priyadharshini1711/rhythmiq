/** Integration tests: the real Apps Script files, called through the real doPost, against the emulated sheet. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { createBackend, SCRIPT_DIR, SCRIPT_FILES } from '../dev/fake-gas.mjs';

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
  return r.error;
}
const json = (v) => JSON.parse(JSON.stringify(v));

test('setup creates every tab and default spend categories, and is safe to re-run', () => {
  const b = fresh();
  const tabs = Object.keys(b.state().spreadsheets[b.state().properties.SPREADSHEET_ID].sheets).sort();
  assert.deepEqual(tabs, ['Accounts', 'Activity_Log', 'Affirmations', 'Areas', 'Books', 'Buy_Categories', 'Buy_List', 'Categories', 'Custom_Reward_Logs', 'Custom_Rewards', 'Evaluations', 'Food_Days', 'Food_Log', 'Goals', 'Health_Goals', 'Health_Logs', 'Ideas', 'Merchant_Rules', 'Movies', 'Period_Days', 'Project_Tasks', 'Projects', 'Reward_Types', 'Rewards', 'Routine_Items', 'Routine_Logs', 'Routine_Plans', 'Routine_Sections', 'Series', 'Settings', 'Spends', 'Todos', 'Weight_Log']);
  assert.equal(b.sheetRows('Categories').length, 20);
  ok(b, 'createTodo', { title: 'keep', list: 'Personal' });
  b.setup();
  assert.equal(b.sheetRows('Categories').length, 20);
  assert.equal(b.sheetRows('Todos').length, 1);
  assert.equal(Object.keys(b.state().spreadsheets).length, 1);
});

test('auth rejects missing and wrong keys; unknown and prototype actions are refused', () => {
  const b = fresh();
  assert.equal(b.post({ action: 'bootstrap' }).error.code, 'UNAUTHORIZED');
  assert.equal(b.post({ action: 'bootstrap', auth: { key: 'nope' } }).error.code, 'UNAUTHORIZED');
  assert.equal(b.call('constructor').error.code, 'UNKNOWN_ACTION');
  assert.equal(b.call('eraseAllDataAndStartFresh').error.code, 'UNKNOWN_ACTION');
});

test('routine plans: the plan in force follows start dates, and copying makes next month an edit', () => {
  const b = fresh();
  const L = b.ctx.Logic;
  const dec = ok(b, 'createRoutinePlan', { name: 'December', startDate: '2026-12-01' });
  ['Wake 6am', 'Walk', 'Read'].forEach((name) => ok(b, 'createRoutineItem', { planId: dec.id, name }));
  ok(b, 'createRoutineItem', { planId: dec.id, name: 'Temple', days: [2, 4] });
  const jan = ok(b, 'createRoutinePlan', { name: 'January', startDate: '2027-01-01', copyFromPlanId: dec.id });
  let data = json(ok(b, 'bootstrap'));
  assert.equal(data.routineItems.filter((i) => i.planId === jan.id).length, 4, 'items copied');
  const walk = data.routineItems.find((i) => i.planId === jan.id && i.name === 'Walk');
  ok(b, 'deleteRoutineItem', { id: walk.id });
  ok(b, 'updateRoutineItem', { id: data.routineItems.find((i) => i.planId === jan.id && i.name === 'Read').id, changes: { name: 'Read 20 pages' } });
  data = json(ok(b, 'bootstrap'));
  assert.equal(L.activePlan(data.routinePlans, '2026-11-30'), null);
  assert.equal(L.activePlan(data.routinePlans, '2026-12-15').name, 'December');
  assert.equal(L.activePlan(data.routinePlans, '2027-01-05').name, 'January');
  assert.deepEqual(L.routineDay(data, '2026-12-01', null).items.map((x) => x.item.name), ['Wake 6am', 'Walk', 'Read', 'Temple'], 'Tuesday');
  assert.deepEqual(L.routineDay(data, '2026-12-02', null).items.map((x) => x.item.name), ['Wake 6am', 'Walk', 'Read'], 'Wednesday has no temple');
  assert.deepEqual(L.routineDay(data, '2027-01-05', null).items.map((x) => x.item.name), ['Wake 6am', 'Read 20 pages', 'Temple'], 'January edits only affect January');
  fails(b, 'createRoutineItem', { planId: dec.id, name: 'x', days: [7] }, 'VALIDATION');
  fails(b, 'createRoutinePlan', { name: 'no date' }, 'VALIDATION');
});

test('routine check-ins append, untick appends, and history stays with its plan', () => {
  const b = fresh();
  const L = b.ctx.Logic;
  const plan = ok(b, 'createRoutinePlan', { name: 'Now', startDate: '2026-11-27' });
  const a = ok(b, 'createRoutineItem', { planId: plan.id, name: 'A' });
  const c = ok(b, 'createRoutineItem', { planId: plan.id, name: 'B' });
  ['2026-11-27', '2026-11-28', '2026-11-29'].forEach((d) => { ok(b, 'logRoutine', { itemId: a.id, date: d }); ok(b, 'logRoutine', { itemId: c.id, date: d }); });
  ok(b, 'logRoutine', { itemId: a.id, date: '2026-11-30' });
  ok(b, 'logRoutine', { itemId: a.id, date: '2026-11-30', status: 'Undone' });
  const data = json(ok(b, 'bootstrap'));
  assert.equal(data.routineLogs.length, 8, 'nothing rewritten');
  assert.equal(data.routineLogs[0].planId, plan.id);
  const day = L.routineDay(data, '2026-11-30', null);
  assert.deepEqual([day.done, day.total], [0, 2]);
  const s = L.planStats(data, plan.id, '2026-11-30', 30);
  assert.equal(s.streak, 3, 'today not finished yet does not break the streak');
  assert.equal(s.pct, 100, 'only finished days count');
});

test('to-dos: old lists map to areas; new ones land in a backlog unless planned', () => {
  const b = fresh();
  const L = b.ctx.Logic;
  const today = ok(b, 'ping').today;
  const p = ok(b, 'createTodo', { title: 'Call bank', list: 'Personal' });
  const t = ok(b, 'createTodo', { title: 'Fix CI', list: 'Technical' });
  const plain = ok(b, 'createTodo', { title: 'no list' });
  assert.deepEqual([p.areaId, t.areaId, plain.areaId, t.list], ['area_personal', 'area_professional', 'area_personal', 'Technical']);
  fails(b, 'createTodo', { title: 'x', list: 'Work' }, 'VALIDATION');
  fails(b, 'createTodo', { title: 'x', areaId: 'area_nope' }, 'VALIDATION');
  const planned = ok(b, 'createTodo', { title: 'Pay rent', areaId: 'area_personal', plannedFor: today });
  const v = json(L.todoView(json(ok(b, 'bootstrap')).todos, today, 'Asia/Kolkata'));
  assert.deepEqual(v.today.map((x) => x.title), ['Pay rent']);
  assert.deepEqual(v.backlog.map((x) => x.title).sort(), ['Call bank', 'Fix CI', 'no list']);
  ok(b, 'setTodoDone', { id: planned.id, done: true });
  assert.equal(L.todoView(json(ok(b, 'bootstrap')).todos, today, 'Asia/Kolkata').doneToday, 1);
});

test('goals: short and long term, done sets progress and date', () => {
  const b = fresh();
  const g = ok(b, 'createGoal', { title: 'Lose 5 kg', horizon: 'Short', targetDate: '2027-03-01' });
  ok(b, 'createGoal', { title: 'Own a house', horizon: 'Long' });
  fails(b, 'updateGoal', { id: g.id, changes: { progress: 140 } }, 'VALIDATION');
  const d = ok(b, 'updateGoal', { id: g.id, changes: { status: 'Done' } });
  assert.equal(d.progress, 100);
  assert.ok(d.completedAt);
  fails(b, 'createGoal', { title: 'x', horizon: 'Medium' }, 'VALIDATION');
});

test('buy list: bought items can become spends', () => {
  const b = fresh();
  const item = ok(b, 'createBuyItem', { name: 'Headphones', price: 2500, priority: 'High' });
  const r = ok(b, 'markBought', { id: item.id, recordSpend: true });
  assert.equal(r.item.status, 'Bought');
  assert.equal(r.spend.amount, 2500);
  assert.equal(r.spend.categoryId, 'cat_spend_shopping');
  assert.equal(r.spend.source, 'Buy list');
  assert.equal(r.item.spendId, r.spend.id);
  const other = ok(b, 'createBuyItem', { name: 'Gift' });
  assert.equal(ok(b, 'markBought', { id: other.id }).spend, undefined);
});

test('money totals: budget carries forward, transfers excluded, category limits shown', () => {
  const L = fresh().ctx.Logic;
  const data = { categories: [{ id: 'cat_spend_food', name: 'Food' }, { id: 'cat_spend_bills', name: 'Bills' }], spends: [
    { id: 'a', date: '2027-01-02', amount: 100, categoryId: 'cat_spend_food' },
    { id: 'b', date: '2027-01-10', amount: 300, categoryId: '' },
    { id: 'c', date: '2027-01-10', amount: 9000, categoryId: L.TRANSFERS },
    { id: 'd', date: '2027-02-01', amount: 999, categoryId: '' }
  ] };
  const settings = { budgets: { '2026-12': { total: 1000, categories: { cat_spend_food: 500, cat_spend_bills: 200 } } } };
  const r = L.buildMoney(data, { today: '2027-01-10', settings });
  assert.equal(r.budget, 1000, 'December budget carries into January');
  assert.equal(r.spent, 400);
  assert.equal(r.spentToday, 300);
  assert.equal(r.dailyAverage, 40);
  assert.equal(r.transfers, 9000);
  assert.deepEqual(json(r.byCategory.map((c) => [c.name, c.amount, c.limit])), [['No category yet', 300, 0], ['Food', 100, 500], ['Bills', 0, 200]]);
  fails(fresh(), 'createSpend', { amount: 0 }, 'VALIDATION');
  fails(fresh(), 'deleteCategory', { id: 'cat_spend_transfers' }, 'VALIDATION');
});

test('projects: tasks with due dates, progress and behind-schedule warning; ideas become projects', () => {
  const b = fresh();
  const L = b.ctx.Logic;
  const today = ok(b, 'ping').today;
  const p = ok(b, 'createProject', { name: 'Portfolio site', goalDate: L.addDays(today, 30) });
  const t1 = ok(b, 'createProjectTask', { projectId: p.id, title: 'Design', dueDate: L.addDays(today, -1) });
  ok(b, 'createProjectTask', { projectId: p.id, title: 'Build', dueDate: L.addDays(today, 10) });
  let data = json(ok(b, 'bootstrap'));
  let s = L.projectStatus(data.projects[0], data.projectTasks, today);
  assert.deepEqual([s.done, s.total, s.pct, s.overdueTasks, s.state], [0, 2, 0, 1, 'Behind']);
  ok(b, 'setProjectTaskStage', { id: t1.id, stage: 'Done' });
  data = json(ok(b, 'bootstrap'));
  s = L.projectStatus(data.projects[0], data.projectTasks, today);
  assert.deepEqual([s.pct, s.state], [50, 'On track']);
  assert.equal(L.projectStatus({ ...data.projects[0], goalDate: L.addDays(today, -1) }, data.projectTasks, today).state, 'Overdue');
  fails(b, 'createProjectTask', { projectId: 'prj_missing0000', title: 'x' }, 'VALIDATION');
  const idea = ok(b, 'createIdea', { title: 'Expense bot', notes: 'Telegram' });
  const r = ok(b, 'startIdeaAsProject', { id: idea.id });
  assert.equal(r.project.name, 'Expense bot');
  assert.equal(r.idea.status, 'Started');
  fails(b, 'startIdeaAsProject', { id: idea.id }, 'VALIDATION');
});

test('health: weight goal progress, food totals, validation', () => {
  const b = fresh();
  const today = ok(b, 'ping').today;
  ok(b, 'updateSettings', { values: { health: { startWeight: 80, goalWeight: 70, goalDate: '', calorieTarget: 1800, proteinTarget: 90 } } });
  ok(b, 'logWeight', { weight: 79, date: '2026-11-01' });
  ok(b, 'logWeight', { weight: 76, date: '2026-11-29' });
  fails(b, 'logWeight', { weight: 5 }, 'VALIDATION');
  ok(b, 'createFood', { item: 'Idli', meal: 'Breakfast', calories: 300, protein: 10 });
  ok(b, 'createFood', { item: 'Paneer', meal: 'Lunch', calories: 450, protein: 25 });
  fails(b, 'createFood', { item: 'x', meal: 'Brunch' }, 'VALIDATION');
  const data = json(ok(b, 'bootstrap'));
  const h = b.ctx.Logic.buildHealth(data, { today, settings: data.settings });
  assert.deepEqual([h.latest, h.toGo, h.progress, h.calories, h.protein, h.calorieTarget], [76, 6, 40, 750, 35, 1800]);
  assert.equal(h.long, null, 'no long-term goal set');
  assert.equal(h.series.length, 2);
});

test('nightly reminder lists what is left and stays quiet otherwise; calendar event is replaced, not duplicated', () => {
  const b = fresh();
  const today = ok(b, 'ping').today;
  assert.equal(b.ctx.sendNightlyEmail().sent, false);
  const plan = ok(b, 'createRoutinePlan', { name: 'P', startDate: today });
  ok(b, 'createRoutineItem', { planId: plan.id, name: 'Meditate' });
  ok(b, 'createTodo', { title: 'Send invoice', list: 'Technical', plannedFor: today });
  ok(b, 'createTodo', { title: 'Backlog only', list: 'Technical' });
  assert.equal(b.ctx.sendNightlyEmail().sent, true);
  assert.match(b.mails[0].body, /Meditate/);
  assert.match(b.mails[0].body, /Send invoice/);
  assert.doesNotMatch(b.mails[0].body, /Backlog only/, 'only the plan for today is listed');
  assert.equal(b.calendar.size, 1);
  const r = ok(b, 'bootstrap').settings.reminders;
  ok(b, 'updateSettings', { values: { reminders: { nightly: { ...r.nightly, hour: 22 } } } });
  assert.equal(b.calendar.size, 1);
  ok(b, 'updateSettings', { values: { reminders: { nightly: { ...r.nightly, calendar: false } } } });
  assert.equal(b.calendar.size, 0);
});

test('stale edits get CONFLICT; retried request IDs apply once; formulas stay text', () => {
  const b = fresh();
  const t = ok(b, 'createTodo', { title: '=HYPERLINK("x")', list: 'Personal' });
  assert.equal(json(ok(b, 'bootstrap')).todos[0].title, '=HYPERLINK("x")');
  ok(b, 'updateTodo', { id: t.id, expectedUpdatedAt: t.updatedAt, changes: { title: 'laptop' } });
  fails(b, 'updateTodo', { id: t.id, expectedUpdatedAt: '2000-01-01T00:00:00.000Z', changes: { title: 'phone' } }, 'CONFLICT');
  const once = { requestId: 'req_same' };
  b.call('createGoal', { title: 'g' }, once);
  b.call('createGoal', { title: 'g' }, once);
  assert.equal(json(ok(b, 'bootstrap')).goals.length, 1);
});

test('erasing removes every row and old tabs, restores defaults and keeps the sheet', () => {
  const b = fresh();
  const ss = b.state().spreadsheets[b.state().properties.SPREADSHEET_ID];
  ss.sheets.Tasks = { name: 'Tasks', rows: [['id'], ['old']], maxRows: 1000 };
  ok(b, 'createTodo', { title: 'old', list: 'Personal' });
  const id = b.state().properties.SPREADSHEET_ID;
  b.ctx.eraseAllDataAndStartFresh();
  assert.equal(b.state().properties.SPREADSHEET_ID, id);
  assert.ok(!b.state().spreadsheets[id].sheets.Tasks, 'old tab removed');
  const data = json(ok(b, 'bootstrap'));
  assert.equal(data.todos.length, 0);
  assert.equal(data.categories.length, 20);
  assert.equal(b.calendar.size, 1);
});

test('selfTest passes, and the one-file paste bundle runs on its own', () => {
  const b = fresh();
  assert.ok(b.ctx.selfTest().every((l) => l.startsWith('PASS')));
  const code = SCRIPT_FILES.map((f) => readFileSync(join(SCRIPT_DIR, f), 'utf8')).join('\n\n');
  const ctx = vm.createContext({});
  new vm.Script(code).runInContext(ctx);
  ['doPost', 'setup', 'selfTest', 'eraseAllDataAndStartFresh', 'dailyJob', 'onSheetEdit'].forEach((f) => assert.equal(typeof ctx[f], 'function', f));
});
