/**
 * Rhythmiq – operations exposed through the API. Every write is validated on the server
 * and recorded in Activity_Log.
 */
var Actions = {};

// ---------- Shared ----------
var TABLE_KEYS = {
  routinePlans: 'Routine_Plans', routineItems: 'Routine_Items', routineLogs: 'Routine_Logs', todos: 'Todos', goals: 'Goals', buyList: 'Buy_List',
  categories: 'Categories', accounts: 'Accounts', spends: 'Spends', projects: 'Projects', projectTasks: 'Project_Tasks', ideas: 'Ideas', weightLog: 'Weight_Log', foodLog: 'Food_Log', foodDays: 'Food_Days', affirmations: 'Affirmations',
  areas: 'Areas', routineSections: 'Routine_Sections', buyCategories: 'Buy_Categories', merchantRules: 'Merchant_Rules', healthGoals: 'Health_Goals', healthLogs: 'Health_Logs',
  rewardTypes: 'Reward_Types', rewards: 'Rewards', evaluations: 'Evaluations', books: 'Books', movies: 'Movies', series: 'Series', customRewards: 'Custom_Rewards', customRewardLogs: 'Custom_Reward_Logs',
  periodDays: 'Period_Days'
};

function loadData() {
  var out = {};
  Object.keys(TABLE_KEYS).forEach(function (k) { out[k] = Db.all(TABLE_KEYS[k]); });
  return out;
}

function getSettingsObject() {
  var out = {};
  Db.all('Settings').forEach(function (s) {
    try { out[s.key] = JSON.parse(s.value); } catch (e) { out[s.key] = s.value; }
  });
  return Object.assign({}, DEFAULT_SETTINGS, out);
}

function logicOpts() {
  var settings = getSettingsObject();
  var tz = settings.timezone || Session.getScriptTimeZone() || 'UTC';
  return { today: Logic.localDate(nowIso(), tz), tz: tz, settings: settings };
}

function createRow(table, defaults, p, requiredField, action) {
  var id = acceptId(table, p);
  var now = nowIso();
  var row = Object.assign({}, defaults, { id: id, createdAt: now, updatedAt: now, deletedAt: '' }, cleanInput(table, p));
  if (requiredField) row[requiredField] = requireText(row[requiredField], requiredField);
  Db.insert(table, row);
  Db.log({ entityId: id, entityType: SCHEMAS[table].entity, action: action, newValue: requiredField ? row[requiredField] : '' });
  return row;
}

function updateRow(table, p, action, extra) {
  var id = requireId(p);
  var current = checkVersion(table, id, p);
  var clean = cleanInput(table, p.changes || {});
  if (clean.title !== undefined) clean.title = requireText(clean.title, 'title');
  if (clean.name !== undefined) clean.name = requireText(clean.name, 'name');
  var changes = {}, prev = {};
  Object.keys(clean).forEach(function (k) {
    if (JSON.stringify(current[k] === undefined ? '' : current[k]) !== JSON.stringify(clean[k])) { changes[k] = clean[k]; prev[k] = current[k]; }
  });
  if (extra) Object.assign(changes, extra(current, changes));
  if (!Object.keys(changes).length) return current;
  changes.updatedAt = nowIso();
  var updated = Db.update(table, id, changes);
  var logged = Object.assign({}, changes); delete logged.updatedAt;
  Db.log({ entityId: id, entityType: SCHEMAS[table].entity, action: action, previousValue: prev, newValue: logged });
  return updated;
}

function softDelete(table, p, action) {
  var id = requireId(p);
  var current = Db.get(table, id);
  if (!current) throw new AppError('NOT_FOUND', 'Record not found: ' + id);
  if (current.deletedAt) return current;
  var now = nowIso();
  var updated = Db.update(table, id, { deletedAt: now, updatedAt: now });
  Db.log({ entityId: id, entityType: SCHEMAS[table].entity, action: action, previousValue: current.title || current.name || current.item || id });
  return updated;
}

function setDone(table, p, action) {
  var id = requireId(p);
  var row = Db.get(table, id);
  if (!row) throw new AppError('NOT_FOUND', 'Record not found: ' + id);
  var done = p.done !== false;
  if (row.done === done) return row;
  var now = nowIso();
  Db.log({ entityId: id, entityType: SCHEMAS[table].entity, action: done ? action + '_done' : action + '_reopened', newValue: row.title });
  return Db.update(table, id, { done: done, doneAt: done ? (p.doneAt && !isNaN(new Date(p.doneAt).getTime()) ? new Date(p.doneAt).toISOString() : now) : '', updatedAt: now });
}

function numberIn(value, field, min, max) {
  if (value === undefined || value === '') return;
  var n = Number(value);
  if (isNaN(n) || n < min || n > max) throw new AppError('VALIDATION', field + ' must be between ' + min + ' and ' + max, { field: field });
}

// ---------- Bootstrap ----------
Actions.ping = function () {
  var opts = logicOpts();
  return {
    service: 'Rhythmiq API', version: APP_VERSION, timezone: opts.tz, today: opts.today,
    spreadsheetUrl: Db.spreadsheet().getUrl(),
    triggerInstalled: ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'dailyJob'; }),
    backupFolder: PropertiesService.getScriptProperties().getProperty('LAST_BACKUP_URL') || '',
    gmail: gmailStatus()
  };
};

Actions.bootstrap = function () {
  var opts = logicOpts();
  return Object.assign(loadData(), { settings: opts.settings, timezone: opts.tz, serverToday: opts.today, version: dataVersion() });
};

// ---------- Routines ----------
function validateDays(days) {
  if (days === undefined || days === null) return;
  if (!Array.isArray(days) || days.some(function (d) { return [0, 1, 2, 3, 4, 5, 6].indexOf(d) < 0; })) throw new AppError('VALIDATION', 'days must list weekdays from 0 (Sunday) to 6', { field: 'days' });
}

/** A new plan can start as a copy of another, so next month's routine is an edit rather than a retype. */
Actions.createRoutinePlan = function (p) {
  if (!p.startDate) throw new AppError('VALIDATION', 'startDate is required', { field: 'startDate' });
  var plan = createRow('Routine_Plans', { name: '', startDate: '', notes: '' }, p, 'name', 'routine_plan_created');
  if (p.copyFromPlanId) {
    if (!Db.exists('Routine_Plans', p.copyFromPlanId)) throw new AppError('VALIDATION', 'The plan to copy does not exist', { field: 'copyFromPlanId' });
    var now = nowIso(), sectionMap = {};
    var sections = Db.live('Routine_Sections').filter(function (sec) { return sec.planId === p.copyFromPlanId; }).map(function (sec) {
      sectionMap[sec.id] = newId('rsec');
      return { id: sectionMap[sec.id], planId: plan.id, name: sec.name, sortOrder: sec.sortOrder, createdAt: now, updatedAt: now, deletedAt: '' };
    });
    Db.insertMany('Routine_Sections', sections);
    var copies = Db.live('Routine_Items').filter(function (i) { return i.planId === p.copyFromPlanId; }).map(function (i) {
      return { id: newId('rit'), planId: plan.id, name: i.name, days: i.days || [], time: i.time, sortOrder: i.sortOrder, sectionId: sectionMap[i.sectionId] || '', createdAt: now, updatedAt: now, deletedAt: '' };
    });
    Db.insertMany('Routine_Items', copies);
  }
  return plan;
};
Actions.updateRoutinePlan = function (p) { return updateRow('Routine_Plans', p, 'routine_plan_updated'); };
Actions.deleteRoutinePlan = function (p) { return softDelete('Routine_Plans', p, 'routine_plan_deleted'); };

Actions.createRoutineItem = function (p) {
  var planId = requireId(p, 'planId');
  if (!Db.exists('Routine_Plans', planId)) throw new AppError('VALIDATION', 'Routine plan not found', { field: 'planId' });
  validateDays(p.days);
  var item = createRow('Routine_Items', { planId: planId, name: '', days: [], time: '', sortOrder: Db.live('Routine_Items').filter(function (i) { return i.planId === planId; }).length }, p, 'name', 'routine_item_created');
  return item;
};
Actions.updateRoutineItem = function (p) { validateDays((p.changes || {}).days); return updateRow('Routine_Items', p, 'routine_item_updated'); };
Actions.deleteRoutineItem = function (p) { return softDelete('Routine_Items', p, 'routine_item_deleted'); };

/** Appends a check-in. Unticking appends 'Undone': logs are never rewritten. */
Actions.logRoutine = function (p) {
  var itemId = requireId(p, 'itemId');
  var item = Db.get('Routine_Items', itemId);
  if (!item) throw new AppError('NOT_FOUND', 'Routine item not found: ' + itemId);
  var date = p.date || logicOpts().today;
  if (!isValidDate(date)) throw new AppError('VALIDATION', 'date must be YYYY-MM-DD', { field: 'date' });
  var status = p.status || 'Done';
  if (ENUMS.routineLogStatus.indexOf(status) < 0) throw new AppError('VALIDATION', 'Invalid status', { field: 'status' });
  var log = { id: p.id && ID_RE.test(p.id) && !Db.exists('Routine_Logs', p.id) ? p.id : newId('rlg'), itemId: itemId, planId: item.planId, date: date, status: status, createdAt: nowIso() };
  Db.insert('Routine_Logs', log);
  Db.log({ entityId: itemId, entityType: 'routineItem', action: status === 'Done' ? 'routine_done' : 'routine_undone', newValue: date, notes: item.name });
  return log;
};

// ---------- To-dos ----------
/** A new to-do goes into its area's backlog, or straight into a day's plan with plannedFor. */
Actions.createTodo = function (p) {
  var areaId = p.areaId || (p.list === 'Technical' ? 'area_professional' : 'area_personal');
  if (!Db.exists('Areas', areaId)) throw new AppError('VALIDATION', 'Unknown area', { field: 'areaId' });
  var list = p.list || (areaId === 'area_professional' ? 'Technical' : 'Personal');
  var plannedFor = p.plannedFor || '';
  if (plannedFor && !isValidDate(plannedFor)) throw new AppError('VALIDATION', 'plannedFor must be YYYY-MM-DD', { field: 'plannedFor' });
  var row = createRow('Todos', { title: '', list: list, date: logicOpts().today, done: false, doneAt: '', notes: '', areaId: areaId, priority: '', plannedFor: '', postponedCount: 0, postponedOn: '' },
    Object.assign({}, p, { areaId: areaId, list: list }), 'title', 'todo_created');
  return plannedFor ? Db.update('Todos', row.id, { plannedFor: plannedFor }) : row;
};
Actions.updateTodo = function (p) { return updateRow('Todos', p, 'todo_updated'); };
Actions.setTodoDone = function (p) { return setDone('Todos', p, 'todo'); };
Actions.deleteTodo = function (p) { return softDelete('Todos', p, 'todo_deleted'); };

// ---------- Goals ----------
function goalExtra(current, changes) {
  if (changes.status === 'Done' && current.status !== 'Done') return { completedAt: nowIso(), progress: 100 };
  if (changes.status && changes.status !== 'Done' && current.status === 'Done') return { completedAt: '' };
  return {};
}
Actions.createGoal = function (p) { numberIn(p.progress, 'progress', 0, 100); return createRow('Goals', { title: '', horizon: 'Short', targetDate: '', progress: 0, status: 'Active', notes: '', completedAt: '' }, p, 'title', 'goal_created'); };
Actions.updateGoal = function (p) { numberIn((p.changes || {}).progress, 'progress', 0, 100); return updateRow('Goals', p, 'goal_updated', goalExtra); };
Actions.deleteGoal = function (p) { return softDelete('Goals', p, 'goal_deleted'); };

// ---------- Buy list ----------
Actions.createBuyItem = function (p) { numberIn(p.price, 'price', 0, 1e9); return createRow('Buy_List', { name: '', horizon: 'Short', price: '', priority: 'Medium', link: '', status: 'To buy', boughtAt: '', spendId: '', notes: '' }, p, 'name', 'buy_item_created'); };
Actions.updateBuyItem = function (p) { numberIn((p.changes || {}).price, 'price', 0, 1e9); return updateRow('Buy_List', p, 'buy_item_updated'); };
Actions.deleteBuyItem = function (p) { return softDelete('Buy_List', p, 'buy_item_deleted'); };
/** Marks an item bought and, if asked, records what it cost as a spend. */
Actions.markBought = function (p) {
  var id = requireId(p);
  var item = Db.get('Buy_List', id);
  if (!item) throw new AppError('NOT_FOUND', 'Item not found: ' + id);
  if (item.status === 'Bought') return { item: item };
  var now = nowIso(), result = {};
  if (p.recordSpend) {
    result.spend = Actions.createSpend({ amount: p.amount !== undefined ? p.amount : item.price, merchant: item.name, categoryId: p.categoryId || 'cat_spend_shopping', source: 'Buy list' });
  }
  var actual = p.actualPrice !== undefined && p.actualPrice !== '' ? Number(p.actualPrice) : (p.recordSpend && +p.amount > 0 ? +p.amount : '');
  if (actual !== '' && (isNaN(actual) || actual < 0)) throw new AppError('VALIDATION', 'actualPrice must be a positive number', { field: 'actualPrice' });
  result.item = Db.update('Buy_List', id, { status: 'Bought', boughtAt: now, spendId: result.spend ? result.spend.id : '', actualPrice: actual, updatedAt: now });
  Db.log({ entityId: id, entityType: 'buyItem', action: 'buy_item_bought', newValue: item.name });
  return result;
};

// ---------- Money ----------
function requireAmount(value) {
  var n = Number(value);
  if (!(n > 0)) throw new AppError('VALIDATION', 'amount must be more than zero', { field: 'amount' });
  return n;
}
Actions.createSpend = function (p) {
  var id = acceptId('Spends', p), now = nowIso();
  var row = Object.assign({ id: id, date: logicOpts().today, type: 'Expense', amount: '', merchant: '', categoryId: '', method: '', accountId: '', status: 'Confirmed', source: 'Manual', notes: '', refundFrom: '', refundStatus: '', refundedAt: '', createdAt: now, updatedAt: now, deletedAt: '' }, cleanInput('Spends', p));
  if (p.source && ENUMS.spendSource.indexOf(p.source) >= 0) row.source = p.source;
  row.refundFrom = row.refundFrom.trim().slice(0, 80);
  row.refundStatus = row.refundFrom ? (row.refundStatus || 'Pending') : '';
  if (row.refundStatus === 'Received') row.refundedAt = now;
  row.amount = requireAmount(row.amount);
  // Tags given (even none) are kept as given; otherwise an expense picks up the tag you are tagging with right now.
  row.tags = p.tags !== undefined ? normaliseTags(p.tags) : row.type === 'Income' ? '' : autoTagFor(row.date);
  Db.insert('Spends', row);
  Db.log({ entityId: id, entityType: 'spend', action: row.type === 'Income' ? 'income_added' : 'spend_added', newValue: row.amount, notes: row.merchant });
  return row;
};
/** Changing a spend's category counts as reviewing it, and teaches the app that merchant. */
Actions.updateSpend = function (p) {
  if (p.changes && p.changes.amount !== undefined) requireAmount(p.changes.amount);
  if (p.changes && p.changes.tags !== undefined) p.changes.tags = normaliseTags(p.changes.tags);
  return updateRow('Spends', p, 'spend_updated', function (current, changes) {
    // Any edit from the app makes the row yours: automation never changes it again.
    var extra = 'categoryId' in changes && (current.status === 'Review' || current.status === 'Auto') && !('status' in changes) ? { status: 'Confirmed' } : {};
    extra.userEdited = true;
    // A refundable expense is owed until marked received; clearing who owes it clears the status too.
    if ('refundFrom' in changes) {
      changes.refundFrom = String(changes.refundFrom).trim().slice(0, 80);
      if (!changes.refundFrom) { extra.refundStatus = ''; extra.refundedAt = ''; }
      else if (!current.refundStatus && !('refundStatus' in changes)) extra.refundStatus = 'Pending';
    }
    if (changes.refundStatus === 'Received' && current.refundStatus !== 'Received') extra.refundedAt = nowIso();
    if (changes.refundStatus === 'Pending') extra.refundedAt = '';
    return extra;
  });
};
Actions.deleteSpend = function (p) { return softDelete('Spends', p, 'spend_deleted'); };
Actions.markRefundsReceived = function (p) {
  if (!Array.isArray(p.ids)) throw new AppError('VALIDATION', 'ids must be a list');
  var now = nowIso(), done = [];
  p.ids.forEach(function (id) {
    var s = Db.get('Spends', id);
    if (s && s.refundFrom && s.refundStatus !== 'Received') {
      done.push(Db.update('Spends', id, { refundStatus: 'Received', refundedAt: now, updatedAt: now }));
      Db.log({ entityId: id, entityType: 'spend', action: 'refund_received', newValue: s.amount, notes: s.refundFrom });
    }
  });
  return { spends: done };
};
Actions.confirmSpends = function (p) {
  if (!Array.isArray(p.ids)) throw new AppError('VALIDATION', 'ids must be a list');
  var now = nowIso(), done = [];
  p.ids.forEach(function (id) {
    var s = Db.get('Spends', id);
    if (s && (s.status === 'Review' || s.status === 'Auto')) { done.push(Db.update('Spends', id, { status: 'Confirmed', userEdited: true, updatedAt: now })); Db.log({ entityId: id, entityType: 'spend', action: 'spend_confirmed' }); }
  });
  return { spends: done };
};

// ---------- Projects and ideas ----------
Actions.createProject = function (p) { return createRow('Projects', { name: '', description: '', goalDate: '', status: 'New', completedAt: '' }, p, 'name', 'project_created'); };
Actions.updateProject = function (p) {
  return updateRow('Projects', p, 'project_updated', function (current, changes) {
    if (changes.status === 'Done' && current.status !== 'Done') return { completedAt: nowIso() };
    if (changes.status && changes.status !== 'Done' && current.status === 'Done') return { completedAt: '' };
    return {};
  });
};
Actions.deleteProject = function (p) { return softDelete('Projects', p, 'project_deleted'); };
Actions.createProjectTask = function (p) {
  var projectId = requireId(p, 'projectId');
  if (!Db.exists('Projects', projectId)) throw new AppError('VALIDATION', 'Project not found', { field: 'projectId' });
  return createRow('Project_Tasks', { projectId: projectId, title: '', dueDate: '', notes: '', stage: 'To do', done: false, doneAt: '', sortOrder: Db.live('Project_Tasks').filter(function (t) { return t.projectId === projectId; }).length }, p, 'title', 'project_task_created');
};
/** Renames a task, or changes its due date or notes. A title cannot be emptied. */
Actions.updateProjectTask = function (p) {
  if (p.changes && p.changes.title !== undefined) p.changes.title = requireText(p.changes.title, 'title');
  return updateRow('Project_Tasks', p, 'project_task_updated');
};
/** Moves a task across the board. Done is kept in step with the Done column. */
Actions.setProjectTaskStage = function (p) {
  var id = requireId(p);
  var task = Db.get('Project_Tasks', id);
  if (!task) throw new AppError('NOT_FOUND', 'Task not found: ' + id);
  if (ENUMS.taskStage.indexOf(p.stage) < 0) throw new AppError('VALIDATION', 'stage must be one of: ' + ENUMS.taskStage.join(', '), { field: 'stage' });
  if (task.stage === p.stage) return task;
  var now = nowIso(), done = p.stage === 'Done';
  Db.log({ entityId: id, entityType: 'projectTask', action: 'project_task_moved', previousValue: task.stage || (task.done ? 'Done' : 'To do'), newValue: p.stage, notes: task.title });
  return Db.update('Project_Tasks', id, { stage: p.stage, done: done, doneAt: done ? (task.doneAt || now) : '', updatedAt: now });
};
Actions.deleteProjectTask = function (p) { return softDelete('Project_Tasks', p, 'project_task_deleted'); };

Actions.createIdea = function (p) { return createRow('Ideas', { title: '', notes: '', tags: '', status: 'Idea', projectId: '' }, p, 'title', 'idea_created'); };
Actions.updateIdea = function (p) { return updateRow('Ideas', p, 'idea_updated'); };
Actions.deleteIdea = function (p) { return softDelete('Ideas', p, 'idea_deleted'); };
Actions.startIdeaAsProject = function (p) {
  var id = requireId(p);
  var idea = Db.get('Ideas', id);
  if (!idea) throw new AppError('NOT_FOUND', 'Idea not found: ' + id);
  if (idea.projectId) throw new AppError('VALIDATION', 'This idea is already a project');
  var project = Actions.createProject({ name: idea.title, description: idea.notes, goalDate: p.goalDate || '' });
  var updated = Db.update('Ideas', id, { projectId: project.id, status: 'Started', updatedAt: nowIso() });
  Db.log({ entityId: id, entityType: 'idea', action: 'idea_started', newValue: project.id });
  return { project: project, idea: updated };
};

// ---------- Health ----------
Actions.logWeight = function (p) { numberIn(p.weight, 'weight', 20, 400); if (!(+p.weight > 0)) throw new AppError('VALIDATION', 'weight is required', { field: 'weight' }); return createRow('Weight_Log', { date: logicOpts().today, weight: '', notes: '' }, p, null, 'weight_logged'); };
Actions.deleteWeight = function (p) { return softDelete('Weight_Log', p, 'weight_deleted'); };
Actions.createFood = function (p) { numberIn(p.calories, 'calories', 0, 10000); numberIn(p.protein, 'protein', 0, 1000); return createRow('Food_Log', { date: logicOpts().today, meal: 'Snack', item: '', calories: '', protein: '' }, p, 'item', 'food_logged'); };
Actions.deleteFood = function (p) { return softDelete('Food_Log', p, 'food_deleted'); };
/** One row per day, created on first save. Its ID comes from the date, so the phone and laptop write the same row. */
Actions.saveFoodDay = function (p) {
  var date = p.date;
  if (!date || !isValidDate(date)) throw new AppError('VALIDATION', 'date must be YYYY-MM-DD', { field: 'date' });
  numberIn(p.calories, 'calories', 0, 20000);
  numberIn(p.protein, 'protein', 0, 2000);
  var id = 'fday_' + date.replace(/-/g, ''), clean = cleanInput('Food_Days', p);
  var existing = Db.get('Food_Days', id), now = nowIso();
  if (existing) {
    var changes = {};
    Object.keys(clean).forEach(function (k) { if (JSON.stringify(existing[k]) !== JSON.stringify(clean[k])) changes[k] = clean[k]; });
    if (existing.deletedAt) changes.deletedAt = '';
    if (!Object.keys(changes).length) return existing;
    changes.updatedAt = now;
    Db.log({ entityId: id, entityType: 'foodDay', action: 'food_day_updated', newValue: date });
    return Db.update('Food_Days', id, changes);
  }
  var row = Object.assign({ id: id, date: date, notes: '', calories: '', protein: '', createdAt: now, updatedAt: now, deletedAt: '' }, clean);
  Db.insert('Food_Days', row);
  Db.log({ entityId: id, entityType: 'foodDay', action: 'food_day_created', newValue: date });
  return row;
};

// ---------- Affirmations ----------
Actions.createAffirmation = function (p) { return createRow('Affirmations', { text: '', favorite: false }, p, 'text', 'affirmation_created'); };
Actions.updateAffirmation = function (p) { if (p.changes && p.changes.text !== undefined) requireText(p.changes.text, 'text'); return updateRow('Affirmations', p, 'affirmation_updated'); };
Actions.deleteAffirmation = function (p) { return softDelete('Affirmations', p, 'affirmation_deleted'); };

// ---------- Categories and settings ----------
Actions.createCategory = function (p) {
  var name = requireText(p.name, 'name');
  var domain = p.domain === 'Income' ? 'Income' : 'Spend';
  var list = Db.live('Categories').filter(function (c) { return (c.domain || 'Spend') === domain; });
  if (list.some(function (c) { return c.name.toLowerCase() === name.toLowerCase(); })) throw new AppError('VALIDATION', 'A category with this name already exists', { field: 'name' });
  var row = createRow('Categories', { name: '', domain: domain, sortOrder: list.length }, p, 'name', 'category_created');
  return row.domain === domain ? row : Db.update('Categories', row.id, { domain: domain });
};
Actions.updateCategory = function (p) { return updateRow('Categories', p, 'category_updated'); };

Actions.createAccount = function (p) {
  var name = requireText(p.name, 'name');
  var list = Db.live('Accounts');
  if (list.some(function (a) { return a.name.toLowerCase() === name.toLowerCase(); })) throw new AppError('VALIDATION', 'An account with this name already exists', { field: 'name' });
  return createRow('Accounts', { name: '', type: 'Bank', sortOrder: list.length }, p, 'name', 'account_created');
};
Actions.updateAccount = function (p) { return updateRow('Accounts', p, 'account_updated'); };
Actions.deleteAccount = function (p) { return softDelete('Accounts', p, 'account_deleted'); };
Actions.deleteCategory = function (p) {
  if (p.id === TRANSFER_CATEGORY_ID) throw new AppError('VALIDATION', 'The transfers category is needed to keep transfers out of your totals');
  return softDelete('Categories', p, 'category_deleted');
};

Actions.updateSettings = function (p) {
  var values = p.values;
  if (!values || typeof values !== 'object') throw new AppError('VALIDATION', 'values is required');
  var now = nowIso();
  Object.keys(values).forEach(function (key) {
    if (!Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, key)) throw new AppError('VALIDATION', 'Unknown setting: ' + key, { field: key });
    var text = JSON.stringify(values[key]);
    if (text.length > MAX_TEXT) throw new AppError('VALIDATION', key + ' is too large');
    var existing = Db.get('Settings', key);
    if (existing) {
      if (existing.value !== text) {
        Db.update('Settings', key, { value: text, updatedAt: now });
        Db.log({ entityId: key, entityType: 'setting', action: 'setting_updated', previousValue: existing.value, newValue: text });
      }
    } else Db.insert('Settings', { key: key, value: text, updatedAt: now });
  });
  if (values.reminders) syncNightlyCalendar();
  return getSettingsObject();
};
