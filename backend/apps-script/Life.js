/**
 * Rhythmiq – areas and the Today plan, routine sections, buy-list categories, health goals, expense splits and
 * merchant rules, rewards, books, films, series and custom rewards. Simple lists share one create/update/delete path.
 */

/** Tables edited with the generic actions, keyed by the name the app uses. */
var GENERIC_TABLES = {
  areas: { table: 'Areas', required: 'name', defaults: { name: '', color: '#7c3aed', sortOrder: 0, archived: false } },
  routineSections: { table: 'Routine_Sections', required: 'name', createOnly: ['planId'], defaults: { planId: '', name: '', sortOrder: 0 } },
  buyCategories: { table: 'Buy_Categories', required: 'name', defaults: { name: '', sortOrder: 0 } },
  merchantRules: { table: 'Merchant_Rules', required: 'pattern', defaults: { pattern: '', categoryId: '', friendlyName: '', sortOrder: 0 } },
  healthGoals: { table: 'Health_Goals', required: 'title', defaults: { title: '', scope: 'Month', period: '', kind: 'Measure', target: '', unit: '', aggregate: 'Sum', parentId: '', sortOrder: 0, archived: false } },
  rewardTypes: { table: 'Reward_Types', required: 'name', defaults: { name: '', earnedBy: 'Day', sortOrder: 0, archived: false } },
  books: { table: 'Books', required: 'title', defaults: { title: '', author: '', status: 'Want to read', startDate: '', finishDate: '', finishedAt: '', rating: '', notes: '', rewardId: '' } },
  movies: { table: 'Movies', required: 'title', defaults: { title: '', status: 'Watched', date: '', watchedAt: '', where: '', rating: '', notes: '', rewardId: '' } },
  series: { table: 'Series', required: 'title', defaults: { title: '', status: 'Watched', date: '', watchedAt: '', where: '', episodes: '', rating: '', notes: '', rewardId: '' } },
  customRewards: { table: 'Custom_Rewards', required: 'name', defaults: { name: '', color: '#ea580c', sortOrder: 0, archived: false } },
  customRewardLogs: { table: 'Custom_Reward_Logs', required: 'customRewardId', defaults: { customRewardId: '', date: '', doneAt: '', notes: '', rewardId: '' } }
};

function genericTable(key) {
  var g = Object.prototype.hasOwnProperty.call(GENERIC_TABLES, key) ? GENERIC_TABLES[key] : null;
  if (!g) throw new AppError('VALIDATION', 'Unknown list: ' + key, { field: 'table' });
  return g;
}

/** Checks that only make sense for one list, on create (full row) or update (changes). */
function validateGeneric(key, row) {
  if (key === 'healthGoals') {
    if (row.scope === 'Year' && row.period !== undefined && !/^\d{4}$/.test(row.period)) throw new AppError('VALIDATION', 'A yearly goal needs a year like 2027', { field: 'period' });
    if (row.scope === 'Month' && row.period !== undefined && !/^\d{4}-\d{2}$/.test(row.period)) throw new AppError('VALIDATION', 'A monthly goal needs a month like 2027-01', { field: 'period' });
    numberIn(row.target, 'target', 0, 1e9);
  }
  if (key === 'books' || key === 'movies' || key === 'series') numberIn(row.rating, 'rating', 0, 5);
  if (key === 'series') numberIn(row.episodes, 'episodes', 0, 500);
  if ((key === 'movies' || key === 'series') && row.watchedAt && !/^\d{4}-\d{2}-\d{2}T/.test(row.watchedAt)) throw new AppError('VALIDATION', 'watchedAt must be a time', { field: 'watchedAt' });
  if (key === 'books' && row.finishedAt && !/^\d{4}-\d{2}-\d{2}T/.test(row.finishedAt)) throw new AppError('VALIDATION', 'finishedAt must be a time', { field: 'finishedAt' });
  if ((key === 'customRewardLogs' && row.doneAt) && !/^\d{4}-\d{2}-\d{2}T/.test(row.doneAt)) throw new AppError('VALIDATION', 'doneAt must be a time', { field: 'doneAt' });
  if ((key === 'areas' || key === 'customRewards') && row.color !== undefined && row.color !== '' && !/^#[0-9a-fA-F]{6}$/.test(row.color)) throw new AppError('VALIDATION', 'color must look like #7c3aed', { field: 'color' });
}

Actions.createRecord = function (p) {
  var g = genericTable(p.table), input = p.record || {};
  var defaults = Object.assign({}, g.defaults);
  defaults.sortOrder = Db.live(g.table).length;
  (g.createOnly || []).forEach(function (f) { defaults[f] = typeof input[f] === 'string' ? input[f] : ''; });
  if (p.table === 'routineSections' && !Db.exists('Routine_Plans', defaults.planId)) throw new AppError('VALIDATION', 'Routine plan not found', { field: 'planId' });
  // Films and series are either watched (dated, with the time they were watched) or saved to a watchlist (no date yet).
  if ((p.table === 'movies' || p.table === 'series') && input.status !== 'Want to watch') {
    if (!input.date) defaults.date = logicOpts().today;
    if (!input.watchedAt) defaults.watchedAt = nowIso();
  }
  // A book added as already read is a treat on the day it was read.
  if (p.table === 'books' && input.status === 'Finished') {
    if (!input.finishDate) defaults.finishDate = logicOpts().today;
    if (!input.finishedAt) defaults.finishedAt = nowIso();
  }
  if (p.table === 'customRewardLogs') {
    if (!input.date) defaults.date = logicOpts().today;
    if (!input.doneAt) defaults.doneAt = nowIso();
    // Done once a day: ticking it again returns the same entry rather than a second one.
    var day = input.date || defaults.date;
    var same = Db.live('Custom_Reward_Logs').filter(function (l) { return l.customRewardId === input.customRewardId && l.date === day; })[0];
    if (same) return same;
  }
  var preview = Object.assign({}, defaults, cleanInput(g.table, input));
  validateGeneric(p.table, preview);
  return createRow(g.table, defaults, input, g.required, SCHEMAS[g.table].entity + '_created');
};

Actions.updateRecord = function (p) {
  var g = genericTable(p.table);
  var changes = p.changes || {};
  if (p.table === 'healthGoals') {
    var cur = Db.get(g.table, p.id) || {};
    validateGeneric(p.table, Object.assign({ scope: changes.scope || cur.scope }, changes, { period: changes.period !== undefined ? changes.period : (changes.scope ? cur.period : undefined) }));
    if (changes.parentId && changes.parentId === p.id) throw new AppError('VALIDATION', 'A goal cannot be linked to itself', { field: 'parentId' });
  } else validateGeneric(p.table, changes);
  if ((p.table === 'movies' || p.table === 'series') && changes.status) markWatched(g.table, p.id, changes);
  if (p.table === 'books' && changes.status) markRead(p.id, changes);
  if (g.required && changes[g.required] !== undefined) changes[g.required] = requireText(changes[g.required], g.required);
  return updateRow(g.table, { id: p.id, changes: changes, expectedUpdatedAt: p.expectedUpdatedAt }, SCHEMAS[g.table].entity + '_updated');
};

/** Moving a film or series off the watchlist stamps when it was watched; moving it back clears that. */
function markWatched(table, id, changes) {
  var cur = Db.get(table, id);
  if (!cur) return;
  if (changes.status === 'Watched' && cur.status === 'Want to watch') {
    if (!changes.watchedAt) changes.watchedAt = nowIso();
    if (!changes.date) changes.date = logicOpts().today;
  } else if (changes.status === 'Want to watch') {
    changes.watchedAt = '';
    changes.date = '';
  }
}

/** Marking a book read stamps the day and time (that is when it counts as a treat); moving it back to the list clears them. */
function markRead(id, changes) {
  var cur = Db.get('Books', id);
  if (!cur) return;
  if (changes.status === 'Finished' && cur.status !== 'Finished') {
    if (!changes.finishDate) changes.finishDate = logicOpts().today;
    if (!changes.finishedAt) changes.finishedAt = nowIso();
  } else if (changes.status !== 'Finished' && cur.status === 'Finished') {
    changes.finishDate = '';
    changes.finishedAt = '';
  }
  if (changes.status === 'Reading' && !cur.startDate && !changes.startDate) changes.startDate = logicOpts().today;
}

/** Deleting a section keeps its items: they move to General. */
Actions.deleteRecord = function (p) {
  var g = genericTable(p.table);
  var res = softDelete(g.table, { id: p.id }, SCHEMAS[g.table].entity + '_deleted');
  if (p.table === 'routineSections') {
    var now = nowIso();
    Db.live('Routine_Items').filter(function (i) { return i.sectionId === p.id; }).forEach(function (i) { Db.update('Routine_Items', i.id, { sectionId: '', updatedAt: now }); });
  }
  return res;
};

// ---------- Today plan ----------
/** Records a planned day that passed unfinished, once per planned day. */
function countPostponed(t, today) {
  if (t.plannedFor && t.plannedFor < today && !t.done && t.postponedOn !== t.plannedFor) {
    return { postponedCount: (+t.postponedCount || 0) + 1, postponedOn: t.plannedFor };
  }
  return {};
}

/** Puts a to-do in a day's plan (normally today), or takes it out with date ''. */
Actions.planTodo = function (p) {
  var id = requireId(p);
  var t = Db.get('Todos', id);
  if (!t) throw new AppError('NOT_FOUND', 'To-do not found: ' + id);
  var date = p.date || '';
  if (date && !isValidDate(date)) throw new AppError('VALIDATION', 'date must be YYYY-MM-DD', { field: 'date' });
  var today = logicOpts().today;
  var patch = Object.assign(countPostponed(t, today), { plannedFor: date, updatedAt: nowIso() });
  Db.log({ entityId: id, entityType: 'todo', action: date ? 'todo_planned' : 'todo_unplanned', newValue: date, notes: t.title });
  return Db.update('Todos', id, patch);
};

/** Nightly: anything planned for an earlier day and not done is counted as postponed. It stays in its backlog. */
function rolloverTodos(today) {
  var now = nowIso(), n = 0;
  Db.live('Todos').forEach(function (t) {
    var patch = countPostponed(t, today);
    if (patch.postponedOn) { patch.updatedAt = now; Db.update('Todos', t.id, patch); n++; }
  });
  if (n) Db.log({ entityType: 'todo', action: 'todos_postponed', newValue: n + ' to-dos back in their backlog' });
  return n;
}

// ---------- Health logs ----------
/** One number (or 1/0 for a habit) per goal per day. An empty value clears that day. */
Actions.logHealth = function (p) {
  var goalId = requireId(p, 'goalId');
  var goal = Db.get('Health_Goals', goalId);
  if (!goal || goal.deletedAt) throw new AppError('NOT_FOUND', 'Goal not found: ' + goalId);
  var date = p.date || logicOpts().today;
  if (!isValidDate(date)) throw new AppError('VALIDATION', 'date must be YYYY-MM-DD', { field: 'date' });
  var value = p.value === '' || p.value === null || p.value === undefined ? '' : Number(p.value);
  if (value !== '' && (isNaN(value) || value < 0 || value > 1e7)) throw new AppError('VALIDATION', 'value must be a positive number', { field: 'value' });
  var id = Logic.healthLogId(goalId, date), existing = Db.get('Health_Logs', id), now = nowIso();
  if (existing) {
    if (existing.value === value && !existing.deletedAt) return existing;
    Db.log({ entityId: id, entityType: 'healthLog', action: 'health_logged', previousValue: existing.value, newValue: value, notes: goal.title });
    return Db.update('Health_Logs', id, { value: value, deletedAt: value === '' ? now : '', updatedAt: now });
  }
  if (value === '') return null;
  var row = { id: id, goalId: goalId, date: date, value: value, createdAt: now, updatedAt: now, deletedAt: '' };
  Db.insert('Health_Logs', row);
  Db.log({ entityId: id, entityType: 'healthLog', action: 'health_logged', newValue: value, notes: goal.title });
  return row;
};

// ---------- Period tracker ----------
var PERIOD_SYMPTOMS = ['Cramps', 'Headache', 'Bloating', 'Back pain', 'Tender breasts', 'Acne', 'Tired', 'Mood swings', 'Cravings', 'Nausea'];
/** Saves a day's flow, symptoms and note. A day with nothing left is soft-deleted. */
Actions.logPeriodDay = function (p) {
  var date = p.date || logicOpts().today;
  if (!isValidDate(date)) throw new AppError('VALIDATION', 'date must be YYYY-MM-DD', { field: 'date' });
  var flow = p.flow || '';
  if (flow && ENUMS.flow.indexOf(flow) < 0) throw new AppError('VALIDATION', 'flow must be one of ' + ENUMS.flow.join(', '), { field: 'flow' });
  var symptoms = (Array.isArray(p.symptoms) ? p.symptoms : []).map(function (x) { return String(x).trim().slice(0, 40); }).filter(Boolean).slice(0, 20);
  var notes = String(p.notes || '').slice(0, 1000);
  var id = 'prd_' + date.replace(/-/g, ''), existing = Db.get('Period_Days', id), now = nowIso();
  var empty = !flow && !symptoms.length && !notes.trim();
  if (existing) {
    var row = Db.update('Period_Days', id, { flow: flow, symptoms: symptoms, notes: notes, deletedAt: empty ? now : '', updatedAt: now });
    Db.log({ entityId: id, entityType: 'periodDay', action: empty ? 'period_day_cleared' : 'period_day_logged', newValue: flow });
    return row;
  }
  if (empty) return null;
  var rec = { id: id, date: date, flow: flow, symptoms: symptoms, notes: notes, createdAt: now, updatedAt: now, deletedAt: '' };
  Db.insert('Period_Days', rec);
  Db.log({ entityId: id, entityType: 'periodDay', action: 'period_day_logged', newValue: flow });
  return rec;
};

// ---------- Expenses: splits and rules ----------
/** Splits one expense across categories. The first part stays on the original row; the rest become new rows. */
Actions.splitSpend = function (p) {
  var id = requireId(p);
  var s = Db.get('Spends', id);
  if (!s || s.deletedAt) throw new AppError('NOT_FOUND', 'Expense not found: ' + id);
  var parts = Array.isArray(p.parts) ? p.parts : [];
  if (parts.length < 2 || parts.length > 10) throw new AppError('VALIDATION', 'Split into 2 to 10 parts', { field: 'parts' });
  var total = 0;
  parts.forEach(function (part) {
    var a = Number(part.amount);
    if (!(a > 0)) throw new AppError('VALIDATION', 'Every part needs an amount', { field: 'parts' });
    if (part.categoryId && !Db.exists('Categories', part.categoryId)) throw new AppError('VALIDATION', 'Unknown category', { field: 'parts' });
    total += a;
  });
  if (Math.abs(total - (+s.amount || 0)) > 0.009) throw new AppError('VALIDATION', 'The parts must add up to ' + s.amount, { field: 'parts' });
  var now = nowIso();
  var first = Db.update('Spends', id, { amount: +parts[0].amount, categoryId: parts[0].categoryId || '', notes: String(parts[0].notes || s.notes || '').slice(0, 500), status: 'Confirmed', userEdited: true, updatedAt: now });
  var rows = parts.slice(1).map(function (part) {
    return Object.assign({}, s, {
      id: newId('spd'), amount: +part.amount, categoryId: part.categoryId || '', notes: String(part.notes || '').slice(0, 500), status: 'Confirmed', source: 'Split',
      splitOf: id, userEdited: true, createdAt: now, updatedAt: now, deletedAt: ''
    });
  });
  Db.insertMany('Spends', rows);
  Db.log({ entityId: id, entityType: 'spend', action: 'spend_split', newValue: parts.length + ' parts' });
  return { spends: [first].concat(rows) };
};

/** "Always categorise X as Y": adds a rule, or updates the one with the same pattern. */
Actions.saveMerchantRule = function (p) {
  var pattern = requireText(p.pattern, 'pattern').toLowerCase().slice(0, 120);
  if (!p.categoryId || !Db.exists('Categories', p.categoryId)) throw new AppError('VALIDATION', 'Pick a category', { field: 'categoryId' });
  var existing = Db.live('Merchant_Rules').filter(function (r) { return String(r.pattern).toLowerCase() === pattern; })[0];
  var friendlyName = String(p.friendlyName || '').trim().slice(0, 80);
  if (existing) return updateRow('Merchant_Rules', { id: existing.id, changes: { categoryId: p.categoryId, friendlyName: friendlyName || existing.friendlyName } }, 'merchant_rule_updated');
  return createRow('Merchant_Rules', { pattern: '', categoryId: '', friendlyName: '', sortOrder: Db.live('Merchant_Rules').length }, { pattern: pattern, categoryId: p.categoryId, friendlyName: friendlyName }, 'pattern', 'merchant_rule_created');
};

// ---------- Rewards ----------
var LOG_TABLES = { books: 'Books', movies: 'Movies', series: 'Series', customRewardLogs: 'Custom_Reward_Logs' };

/**
 * Logs a book, film, series or custom reward and the reward it used. With rewardId it spends that earned reward; without one the
 * entry is recorded as an Unearned reward, so nothing is hidden.
 */
Actions.useReward = function (p) {
  var typeId = requireId(p, 'rewardTypeId');
  var type = Db.get('Reward_Types', typeId);
  if (!type || type.deletedAt) throw new AppError('VALIDATION', 'Unknown reward type', { field: 'rewardTypeId' });
  var now = nowIso(), reward;
  if (p.rewardId) {
    reward = Db.get('Rewards', p.rewardId);
    if (!reward || reward.deletedAt || reward.status !== 'Earned') throw new AppError('VALIDATION', 'That reward is not available to use', { field: 'rewardId' });
    if (type.earnedBy !== 'Any' && reward.kind !== 'Any' && type.earnedBy !== reward.kind) throw new AppError('VALIDATION', 'A ' + reward.kind.toLowerCase() + ' reward cannot pay for ' + type.name, { field: 'rewardId' });
  }
  var entry = null;
  if (p.entry && p.entry.table) {
    var key = p.entry.table;
    if (!LOG_TABLES[key]) throw new AppError('VALIDATION', 'Unknown log', { field: 'entry' });
    if (p.entry.existingId) {
      // A book from the read list, or a film or series from the watchlist: mark that row read or watched instead of adding a second one.
      var existing = Db.get(LOG_TABLES[key], p.entry.existingId);
      if (!existing || existing.deletedAt) throw new AppError('VALIDATION', 'That item is no longer on your list', { field: 'entry' });
      var rec = Object.assign({}, p.entry.record || {});
      delete rec.title;
      if (key === 'movies' || key === 'series') rec.status = 'Watched';
      if (key === 'books') { rec.status = 'Finished'; delete rec.author; }
      entry = Actions.updateRecord({ table: key, id: existing.id, changes: rec });
    } else entry = Actions.createRecord({ table: key, record: p.entry.record || {} });
  }
  var custom = entry && entry.customRewardId ? Db.get('Custom_Rewards', entry.customRewardId) : null;
  var what = String(p.what || (entry && (entry.title || (custom && custom.name))) || type.name).slice(0, 200);
  if (reward) {
    reward = Db.update('Rewards', reward.id, { status: 'Redeemed', rewardTypeId: typeId, redeemedAt: now, what: what, linkId: entry ? entry.id : '', notes: String(p.notes || '').slice(0, 500), updatedAt: now });
    Db.log({ entityId: reward.id, entityType: 'reward', action: 'reward_redeemed', newValue: what });
  } else {
    reward = { id: acceptId('Rewards', { id: p.newId }), kind: 'Any', status: 'Unearned', earnedFor: '', earnedAt: '', rewardTypeId: typeId, redeemedAt: now, what: what, linkId: entry ? entry.id : '', notes: String(p.notes || '').slice(0, 500), createdAt: now, updatedAt: now, deletedAt: '' };
    Db.insert('Rewards', reward);
    Db.log({ entityId: reward.id, entityType: 'reward', action: 'reward_unearned', newValue: what });
  }
  if (entry) entry = Db.update(LOG_TABLES[p.entry.table], entry.id, { rewardId: reward.id });
  return { reward: reward, entry: entry };
};

/**
 * Nightly: checks each finished day (and week) once, stores the result, and puts an earned reward in the wallet for
 * each perfect one. Starts from the day before the first run, so history from before 4.0 is not judged.
 */
function runEvaluations(opts) {
  var props = PropertiesService.getScriptProperties(), today = opts.today, yesterday = Logic.addDays(today, -1);
  var last = props.getProperty('LAST_EVALUATED_DATE') || Logic.addDays(yesterday, -1);
  var data = loadData(), now = nowIso(), written = 0;
  for (var d = Logic.addDays(last, 1), guard = 0; d <= yesterday && guard < 31; d = Logic.addDays(d, 1), guard++) {
    var day = Logic.evaluateDay(data, opts.settings, d, opts.tz);
    saveEvaluation('evl_d_' + d.replace(/-/g, ''), 'Day', d, day, now);
    if (day.perfect) written += earnReward('rwd_d_' + d.replace(/-/g, ''), 'Day', d, now);
    // A week is checked the day after its last day.
    var ws = Logic.weekStart(d, opts.settings.weekStartsOn);
    if (Logic.addDays(ws, 6) === d) {
      var week = Logic.evaluateWeek(data, opts.settings, ws, opts.tz);
      saveEvaluation('evl_w_' + ws.replace(/-/g, ''), 'Week', ws, week, now);
      if (week.perfect) written += earnReward('rwd_w_' + ws.replace(/-/g, ''), 'Week', ws, now);
    }
    props.setProperty('LAST_EVALUATED_DATE', d);
  }
  return written;
}
function saveEvaluation(id, kind, date, result, now) {
  var row = { id: id, kind: kind, date: date, perfect: !!result.perfect, criteria: result.criteria, updatedAt: now };
  if (Db.exists('Evaluations', id)) Db.update('Evaluations', id, row);
  else Db.insert('Evaluations', row);
}
function earnReward(id, kind, date, now) {
  if (Db.exists('Rewards', id)) return 0;
  Db.insert('Rewards', { id: id, kind: kind, status: 'Earned', earnedFor: date, earnedAt: now, rewardTypeId: '', redeemedAt: '', what: '', linkId: '', notes: '', createdAt: now, updatedAt: now, deletedAt: '' });
  Db.log({ entityId: id, entityType: 'reward', action: 'reward_earned', newValue: kind + ' ' + date });
  return 1;
}

/** Lets the app run the end-of-day check now, e.g. right after setup or when the nightly job was late. */
Actions.runEvaluations = function () {
  return { earned: runEvaluations(logicOpts()) };
};

// ---------- Change signal for polling ----------
/** Open apps poll this cheap value and reload only when it changes. Bumped by every write, import and sheet edit. */
function bumpDataVersion() {
  PropertiesService.getScriptProperties().setProperty('DATA_VERSION', String(Date.now()));
}
function dataVersion() {
  return PropertiesService.getScriptProperties().getProperty('DATA_VERSION') || '0';
}
Actions.version = function () { return { v: dataVersion() }; };
