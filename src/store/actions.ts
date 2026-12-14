/** User-level operations. Each creates the optimistic record and the queued request the server will confirm. */
import { call, randomHex } from '../api/client';
import type { PeriodDay, Account, Affirmation, BuyItem, EntryType, FoodDay, FoodEntry, GenericTable, Goal, HealthLog, PayMethod, TaskStage, Idea, Project, ProjectTask, RoutineItem, RoutinePlan, Settings, Spend, TableName, Tables, Todo, WeightEntry, GmailResult, GmailStatus } from '../api/types';
import { Logic } from '../lib/logic';
import { useStore } from './useStore';

const s = () => useStore.getState();
const newId = (prefix: string) => `${prefix}_${randomHex(16)}`;
const nowIso = () => new Date().toISOString();
export const today = () => {
  const st = s();
  return Logic.localDate(nowIso(), st.timezone || st.settings.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone);
};
const audit = () => { const n = nowIso(); return { createdAt: n, updatedAt: n, deletedAt: '' }; };
const SERVER_ONLY = ['createdAt', 'updatedAt', 'deletedAt', 'done', 'doneAt', 'completedAt', 'boughtAt', 'spendId', 'source'];

/** Creates any record: the full row shows at once; the server receives only the fields it accepts. */
function create<T extends { id: string }>(action: string, table: TableName, record: T, label: string, extra: Record<string, unknown> = {}): T {
  const payload: Record<string, unknown> = { ...extra };
  Object.keys(record).forEach((k) => { if (!SERVER_ONLY.includes(k)) payload[k] = (record as any)[k]; });
  s().write({ action, payload, label, local: { table, id: record.id, record } });
  return record;
}
function update(action: string, table: TableName, id: string, changes: Record<string, unknown>, label: string) {
  s().write({ action, payload: { id, changes }, label, expect: true, local: { table, id, patch: changes } });
}
function remove(action: string, table: TableName, id: string, label: string) {
  s().write({ action, payload: { id }, label, local: { table, id, patch: { deletedAt: nowIso() } } });
}

// Routines
export function createRoutinePlan(name: string, startDate: string, copyFromPlanId = '') {
  const record: RoutinePlan = { id: newId('rpl'), name, startDate, notes: '', ...audit() };
  // A copy is made on the server, so refresh once it lands to pick up the copied items.
  s().write({ action: 'createRoutinePlan', payload: { id: record.id, name, startDate, copyFromPlanId }, label: `Add plan “${name}”`, local: { table: 'routinePlans', id: record.id, record } });
  return record;
}
export const updateRoutinePlan = (id: string, c: Partial<RoutinePlan>) => update('updateRoutinePlan', 'routinePlans', id, c, 'Update routine plan');
export const deleteRoutinePlan = (id: string) => remove('deleteRoutinePlan', 'routinePlans', id, 'Delete routine plan');
export function createRoutineItem(planId: string, name: string, days: number[], time: string, sectionId = '') {
  const order = s().tables.routineItems.filter((i) => i.planId === planId && !i.deletedAt).length;
  return create<RoutineItem>('createRoutineItem', 'routineItems', { id: newId('rit'), planId, name, days, time, sortOrder: order, sectionId, ...audit() }, `Add “${name}”`);
}
export const updateRoutineItem = (id: string, c: Partial<RoutineItem>) => update('updateRoutineItem', 'routineItems', id, c, 'Update routine item');
export const deleteRoutineItem = (id: string) => remove('deleteRoutineItem', 'routineItems', id, 'Remove routine item');
export function logRoutine(item: RoutineItem, date: string, done: boolean) {
  const record = { id: newId('rlg'), itemId: item.id, planId: item.planId, date, status: done ? 'Done' as const : 'Undone' as const, createdAt: nowIso() };
  s().write({ action: 'logRoutine', payload: { id: record.id, itemId: item.id, date, status: record.status }, label: `Check in “${item.name}”`, local: { table: 'routineLogs', id: record.id, record } });
}

// To-dos
/** Adds to an area's backlog, or straight into a day's plan when plannedFor is given. */
export function createTodo(title: string, areaId = 'area_personal', opts: { plannedFor?: string; priority?: Todo['priority'] } = {}) {
  const list: Todo['list'] = areaId === 'area_professional' ? 'Technical' : 'Personal';
  const record: Todo = {
    id: newId('todo'), title, list, date: today(), done: false, doneAt: '', notes: '', areaId, priority: opts.priority || '',
    plannedFor: opts.plannedFor || '', postponedCount: 0, postponedOn: '', ...audit()
  };
  return create<Todo>('createTodo', 'todos', record, `Add “${title}”`);
}
/** Puts a to-do in a day's plan, or back in its backlog with ''. */
export function planTodo(todo: Todo, date: string) {
  const t = today();
  const patch: Partial<Todo> = { plannedFor: date };
  if (todo.plannedFor && todo.plannedFor < t && !todo.done && todo.postponedOn !== todo.plannedFor) {
    patch.postponedCount = (+todo.postponedCount || 0) + 1;
    patch.postponedOn = todo.plannedFor;
  }
  s().write({ action: 'planTodo', payload: { id: todo.id, date }, label: date ? `Plan “${todo.title}”` : `Unplan “${todo.title}”`, local: { table: 'todos', id: todo.id, patch } });
}
export const updateTodo = (id: string, c: Partial<Todo>) => update('updateTodo', 'todos', id, c, 'Update to-do');
export const deleteTodo = (id: string) => remove('deleteTodo', 'todos', id, 'Delete to-do');
export function setTodoDone(todo: Todo, done: boolean) {
  const doneAt = done ? nowIso() : '';
  s().write({ action: 'setTodoDone', payload: { id: todo.id, done, doneAt }, label: done ? `Finish “${todo.title}”` : `Reopen “${todo.title}”`, local: { table: 'todos', id: todo.id, patch: { done, doneAt } } });
}

// Goals
export const createGoal = (title: string, horizon: Goal['horizon'], targetDate = '') =>
  create<Goal>('createGoal', 'goals', { id: newId('goal'), title, horizon, targetDate, progress: 0, status: 'Active', notes: '', completedAt: '', ...audit() }, `Add goal “${title}”`);
export const updateGoal = (id: string, c: Partial<Goal>) => update('updateGoal', 'goals', id, c, 'Update goal');
export const deleteGoal = (id: string) => remove('deleteGoal', 'goals', id, 'Delete goal');

// Buy list
export const createBuyItem = (name: string, price: number | '', priority: BuyItem['priority'] = 'Medium', horizon: BuyItem['horizon'] = 'Short', categoryId = '') =>
  create<BuyItem>('createBuyItem', 'buyList', { id: newId('buy'), name, horizon, price, priority, link: '', status: 'To buy', boughtAt: '', spendId: '', notes: '', categoryId, actualPrice: '', ...audit() }, `Add “${name}”`);
export const updateBuyItem = (id: string, c: Partial<BuyItem>) => update('updateBuyItem', 'buyList', id, c, 'Update item');
export const deleteBuyItem = (id: string) => remove('deleteBuyItem', 'buyList', id, 'Delete item');

// Money
export function createSpend(input: { amount: number; merchant: string; categoryId: string; date?: string; notes?: string; type?: EntryType; method?: PayMethod | ''; accountId?: string; refundFrom?: string; tags?: string }) {
  const record: Spend = {
    id: newId('spd'), date: input.date || today(), type: input.type || 'Expense', amount: input.amount, merchant: input.merchant, categoryId: input.categoryId,
    method: input.method || '', accountId: input.accountId || '', status: 'Confirmed', source: 'Manual', notes: input.notes || '',
    refundFrom: (input.refundFrom || '').trim(), refundStatus: input.refundFrom && input.refundFrom.trim() ? 'Pending' : '', refundedAt: '',
    userEdited: true, splitOf: '', tags: input.tags || '', ...audit()
  };
  return create<Spend>('createSpend', 'spends', record, record.type === 'Income' ? 'Add income' : 'Add spend');
}
/** Picking a category reviews the spend, as the server does. */
export function updateSpend(spend: Spend, c: Partial<Spend>) {
  const changes = { ...c };
  if ('categoryId' in c && (spend.status === 'Review' || spend.status === 'Auto') && !('status' in c)) changes.status = 'Confirmed';
  changes.userEdited = true;
  update('updateSpend', 'spends', spend.id, changes, 'Update spend');
}
export const deleteSpend = (id: string) => remove('deleteSpend', 'spends', id, 'Delete spend');
export function markRefundReceived(spend: Spend) {
  s().write({ action: 'markRefundsReceived', payload: { ids: [spend.id] }, label: `Refund received for “${spend.merchant || 'expense'}”`, local: { table: 'spends', id: spend.id, patch: { refundStatus: 'Received', refundedAt: nowIso() } } });
}
export function confirmSpend(spend: Spend) {
  s().write({ action: 'confirmSpends', payload: { ids: [spend.id] }, label: 'Confirm spend', local: { table: 'spends', id: spend.id, patch: { status: 'Confirmed', userEdited: true } } });
}
/** Server-side: the original row keeps the first part; the others become new rows. */
export const splitSpend = (id: string, parts: { amount: number; categoryId: string; notes?: string }[]) => s().online_call('splitSpend', { id, parts });
/** "Always categorise X as Y". Applies to new expenses from now on; existing rows are left as they are. */
export function saveMerchantRule(pattern: string, categoryId: string, friendlyName = '') {
  s().write({ action: 'saveMerchantRule', payload: { pattern, categoryId, friendlyName }, label: `Rule for “${pattern}”`, notify: `New “${pattern}” expenses will be categorised automatically` });
  setTimeout(() => s().refresh({ quiet: true }), 3000);
}

// Projects and ideas
export const createProject = (name: string, goalDate = '') =>
  create<Project>('createProject', 'projects', { id: newId('prj'), name, description: '', goalDate, status: 'New', completedAt: '', ...audit() }, `Add project “${name}”`);
export const updateProject = (id: string, c: Partial<Project>) => update('updateProject', 'projects', id, c, 'Update project');
export const deleteProject = (id: string) => remove('deleteProject', 'projects', id, 'Delete project');
export function createProjectTask(projectId: string, title: string, dueDate = '') {
  const order = s().tables.projectTasks.filter((t) => t.projectId === projectId && !t.deletedAt).length;
  return create<ProjectTask>('createProjectTask', 'projectTasks', { id: newId('ptk'), projectId, title, dueDate, stage: 'To do', done: false, doneAt: '', sortOrder: order, ...audit() }, `Add task “${title}”`);
}
export const updateProjectTask = (id: string, c: Partial<ProjectTask>) => update('updateProjectTask', 'projectTasks', id, c, 'Update task');
export const deleteProjectTask = (id: string) => remove('deleteProjectTask', 'projectTasks', id, 'Delete task');
export function setProjectTaskStage(task: ProjectTask, stage: TaskStage) {
  const done = stage === 'Done';
  s().write({ action: 'setProjectTaskStage', payload: { id: task.id, stage }, label: `Move “${task.title}”`, local: { table: 'projectTasks', id: task.id, patch: { stage, done, doneAt: done ? nowIso() : '' } } });
}
export const createIdea = (title: string) =>
  create<Idea>('createIdea', 'ideas', { id: newId('idea'), title, notes: '', tags: '', status: 'Idea', projectId: '', ...audit() }, `Add idea “${title}”`);
export const updateIdea = (id: string, c: Partial<Idea>) => update('updateIdea', 'ideas', id, c, 'Update idea');
export const deleteIdea = (id: string) => remove('deleteIdea', 'ideas', id, 'Delete idea');

// Health
export const logWeight = (weight: number, date = today()) =>
  create<WeightEntry>('logWeight', 'weightLog', { id: newId('wgt'), date, weight, notes: '', ...audit() }, 'Log weight');
export const deleteWeight = (id: string) => remove('deleteWeight', 'weightLog', id, 'Delete weight entry');
export const createFood = (input: { item: string; meal: FoodEntry['meal']; calories: number | ''; protein: number | ''; date?: string }) =>
  create<FoodEntry>('createFood', 'foodLog', { id: newId('food'), date: input.date || today(), meal: input.meal, item: input.item, calories: input.calories, protein: input.protein, ...audit() }, `Log “${input.item}”`);
export const deleteFood = (id: string) => remove('deleteFood', 'foodLog', id, 'Delete food entry');
/** The day's journal row has an ID made from its date, so every device updates the same row. */
export function saveFoodDay(date: string, changes: Partial<Pick<FoodDay, 'notes' | 'calories' | 'protein'>>) {
  const id = 'fday_' + date.replace(/-/g, '');
  const existing = s().tables.foodDays.find((d) => d.id === id);
  const record: FoodDay = existing ? { ...existing, ...changes } : { id, date, notes: '', calories: '', protein: '', ...audit(), ...changes };
  s().write({ action: 'saveFoodDay', payload: { date, ...changes }, label: 'Save food journal', local: { table: 'foodDays', id, record } });
}

/** One value per goal per day: the row ID comes from both, so every device edits the same row. '' clears the day. */
export function logHealth(goalId: string, date: string, value: number | '') {
  const id = Logic.healthLogId(goalId, date);
  const existing = s().tables.healthLogs.find((l) => l.id === id);
  const record: HealthLog = existing
    ? { ...existing, value, deletedAt: value === '' ? nowIso() : '' }
    : { id, goalId, date, value, ...audit(), ...(value === '' ? { deletedAt: nowIso() } : {}) };
  s().write({ action: 'logHealth', payload: { goalId, date, value }, label: 'Log health', local: { table: 'healthLogs', id, record } });
}

/** One row per day, ID from the date. A day with no flow, symptoms or note is cleared. */
export function logPeriodDay(date: string, v: { flow: PeriodDay['flow']; symptoms: string[]; notes: string }) {
  const id = 'prd_' + date.replace(/-/g, '');
  const existing = s().tables.periodDays.find((d) => d.id === id);
  const empty = !v.flow && !v.symptoms.length && !v.notes.trim();
  const record: PeriodDay = { ...(existing || { id, date, ...audit() }), ...v, deletedAt: empty ? nowIso() : '' } as PeriodDay;
  s().write({ action: 'logPeriodDay', payload: { date, ...v }, label: 'Save cycle log', local: { table: 'periodDays', id, record } });
}

// Generic lists: areas, sections, categories, rules, goals, reward types, books, films, series, custom rewards
const PREFIX: Record<GenericTable, string> = {
  areas: 'area', routineSections: 'rsec', buyCategories: 'bcat', merchantRules: 'mrul', healthGoals: 'hgl', rewardTypes: 'rwt', books: 'book', movies: 'mov', series: 'ser', customRewards: 'crw', customRewardLogs: 'crl'
};
export function createRec<K extends GenericTable>(table: K, fields: Partial<Tables[K][number]>, label = 'Add') {
  const order = (s().tables[table] as any[]).filter((r) => !r.deletedAt).length;
  const record = { id: newId(PREFIX[table]), sortOrder: order, ...fields, ...audit() } as any;
  const payload: Record<string, unknown> = { id: record.id };
  Object.keys(fields).forEach((k) => { payload[k] = (fields as any)[k]; });
  s().write({ action: 'createRecord', payload: { table, id: record.id, record: payload }, label, local: { table, id: record.id, record } });
  return record as Tables[K][number];
}
export function updateRec<K extends GenericTable>(table: K, id: string, changes: Partial<Tables[K][number]>, label = 'Update') {
  s().write({ action: 'updateRecord', payload: { table, id, changes }, label, expect: true, local: { table, id, patch: changes } });
}
export function deleteRec(table: GenericTable, id: string, label = 'Delete') {
  s().write({ action: 'deleteRecord', payload: { table, id }, label, local: { table, id, patch: { deletedAt: nowIso() } } });
  // Its items move to General on the server; the app shows items of a missing section under General meanwhile.
}

// Rewards
/** Logs a book, film, series or custom reward with the reward it uses. Without a rewardId it is recorded as unearned. */
export function useReward(input: { rewardTypeId: string; rewardId?: string; what?: string; notes?: string; entry?: { table: 'books' | 'movies' | 'series' | 'customRewardLogs'; record: Record<string, unknown>; existingId?: string } }) {
  return s().online_call('useReward', input);
}
/** Reads new bank alerts from Gmail now (full: the whole label again), then reloads so they show up. */
export async function syncGmail(full = false) {
  const res = await s().online_call<GmailResult & { status: GmailStatus }>('syncGmail', { full });
  await s().refresh({ quiet: true });
  return res;
}
export const runEvaluations = () => s().online_call<{ earned: number }>('runEvaluations');

export const createAffirmation = (text: string) =>
  create<Affirmation>('createAffirmation', 'affirmations', { id: newId('aff'), text, favorite: false, ...audit() }, 'Add affirmation');
export const updateAffirmation = (id: string, c: Partial<Affirmation>) => update('updateAffirmation', 'affirmations', id, c, 'Update affirmation');
export const deleteAffirmation = (id: string) => remove('deleteAffirmation', 'affirmations', id, 'Delete affirmation');

// Categories
export function createCategory(name: string, domain: 'Spend' | 'Income' = 'Spend') {
  const order = s().tables.categories.filter((c) => !c.deletedAt && (c.domain || 'Spend') === domain).length;
  return create('createCategory', 'categories', { id: newId('cat'), name, domain, sortOrder: order, ...audit() }, `Add category “${name}”`);
}

export function createAccount(name: string, type: Account['type']) {
  const order = s().tables.accounts.filter((a) => !a.deletedAt).length;
  return create<Account>('createAccount', 'accounts', { id: newId('acc'), name, type, sortOrder: order, ...audit() }, `Add account “${name}”`);
}
export const updateAccount = (id: string, c: Partial<Account>) => update('updateAccount', 'accounts', id, c, 'Update account');
export const deleteAccount = (id: string) => remove('deleteAccount', 'accounts', id, 'Remove account');
export const updateCategory = (id: string, name: string) => update('updateCategory', 'categories', id, { name }, 'Rename category');
export const deleteCategory = (id: string) => remove('deleteCategory', 'categories', id, 'Remove category');

/** Settings aren't queued: they apply right away and roll back if the server refuses. */
export function saveSettings(patch: Partial<Settings>) {
  const st = s(), before = st.settings;
  st.setSettings({ ...before, ...patch });
  return call<Settings>('updateSettings', { values: patch })
    .then((saved) => { s().setSettings({ ...s().settings, ...saved }); s().toast('Saved', { tone: 'success' }); })
    .catch((e) => { s().setSettings(before); s().toast(`Not saved: ${e.message}`, { tone: 'error' }); });
}
