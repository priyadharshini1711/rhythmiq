/**
 * Rhythmiq – one-click initialisation. Safe to run again: it reuses the spreadsheet,
 * adds missing tabs and columns, and never removes data.
 */
function setup() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    Db.reset();
    var props = PropertiesService.getScriptProperties();
    var ss = findOrCreateSpreadsheet(props);
    // A copy before every upgrade that changes the structure, so nothing can be lost.
    if (props.getProperty('SCHEMA_VERSION') !== APP_VERSION && ss.getSheets().some(function (sh) { return sh.getLastRow() > 1; })) backupSpreadsheet(ss, props);
    Object.keys(SCHEMAS).forEach(function (name) { ensureTab(ss, name); });
    var blank = ss.getSheetByName('Sheet1');
    if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
    Db.reset();
    seedSettings();
    seedCategories();
    seedAccounts();
    seedAffirmations();
    seedAreas();
    seedBuyCategories();
    seedRewardTypes();
    seedCustomRewards();
    retireCoffeeType();
    migrateTodoAreas();
    props.setProperty('SCHEMA_VERSION', APP_VERSION);
    Db.flushLogs();
    var key = null;
    if (!props.getProperty('ACCESS_KEY_HASH')) key = generateAccessKey();
    installTriggers();
    syncNightlyCalendar();
    Logger.log('Spreadsheet: ' + ss.getUrl());
    if (key) Logger.log('ACCESS KEY (copy it now; it is never shown again): ' + key);
    else Logger.log('An access key already exists. Run rotateAccessKey() if you need a new one.');
    Logger.log('Setup complete. Next: Deploy > New deployment > Web app.');
    return { spreadsheetUrl: ss.getUrl(), accessKey: key };
  } finally {
    lock.releaseLock();
  }
}

function findOrCreateSpreadsheet(props) {
  var id = props.getProperty('SPREADSHEET_ID');
  if (id) {
    try { return SpreadsheetApp.openById(id); } catch (e) { Logger.log('Stored spreadsheet could not be opened, creating another. ' + e); }
  }
  var active = SpreadsheetApp.getActiveSpreadsheet && SpreadsheetApp.getActiveSpreadsheet();
  var ss = active || SpreadsheetApp.create(SPREADSHEET_NAME);
  props.setProperty('SPREADSHEET_ID', ss.getId());
  return ss;
}

function ensureTab(ss, name) {
  var columns = Object.keys(SCHEMAS[name].columns);
  var sheet = ss.getSheetByName(name) || ss.insertSheet(name);
  var lastCol = sheet.getLastColumn();
  var existing = lastCol ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String) : [];
  var missing = columns.filter(function (c) { return existing.indexOf(c) < 0; });
  var total = existing.length + missing.length;
  // New sheets have 26 columns; a range past the grid edge would throw.
  if (total > sheet.getMaxColumns()) sheet.insertColumnsAfter(sheet.getMaxColumns(), total - sheet.getMaxColumns());
  if (missing.length) sheet.getRange(1, existing.length + 1, 1, missing.length).setValues([missing]);
  sheet.getRange(1, 1, 1, total).setFontWeight('bold');
  sheet.setFrozenRows(1);
  // Plain text stops Sheets from reinterpreting ISO dates, IDs and user input.
  sheet.getRange(1, 1, sheet.getMaxRows(), total).setNumberFormat('@');
  return sheet;
}

function seedSettings() {
  var existing = {};
  Db.all('Settings').forEach(function (s) { existing[s.key] = 1; });
  var defaults = Object.assign({}, DEFAULT_SETTINGS, { timezone: Session.getScriptTimeZone() || 'UTC' });
  var now = nowIso();
  Db.insertMany('Settings', Object.keys(defaults).filter(function (k) { return !existing[k]; }).map(function (k) {
    return { key: k, value: JSON.stringify(defaults[k]), updatedAt: now };
  }));
}

/** Adds any default category that's missing, so upgrades pick up new ones without touching yours. */
function seedCategories() {
  var have = {};
  Db.all('Categories').forEach(function (c) { have[c.id] = 1; });
  var now = nowIso(), rows = [];
  [['Spend', 'cat_spend_', DEFAULT_SPEND_CATEGORIES], ['Income', 'cat_income_', DEFAULT_INCOME_CATEGORIES]].forEach(function (group) {
    group[2].forEach(function (c, i) {
      var id = group[1] + c[0];
      if (!have[id]) rows.push({ id: id, name: c[1], domain: group[0], sortOrder: i, createdAt: now, updatedAt: now, deletedAt: '' });
    });
  });
  Db.insertMany('Categories', rows);
  renameDefaultCategories();
}

/** Copies the whole spreadsheet into the same Drive folder. Kept forever; delete old copies yourself. */
function backupSpreadsheet(ss, props) {
  try {
    var copy = ss.copy(ss.getName() + ' backup ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'UTC', 'yyyy-MM-dd HH:mm'));
    props.setProperty('LAST_BACKUP_URL', copy.getUrl());
    Logger.log('Backup copy: ' + copy.getUrl());
    return copy.getUrl();
  } catch (e) {
    // Without a backup, don't restructure anything.
    throw new Error('Could not back up the spreadsheet before upgrading, so nothing was changed. ' + e);
  }
}

/** Renames a default category only while it still has the old default name, so your own renames stay. */
function renameDefaultCategories() {
  var now = nowIso();
  Object.keys(RENAMED_CATEGORIES).forEach(function (id) {
    var c = Db.get('Categories', id);
    if (c && c.name === RENAMED_CATEGORIES[id][0]) Db.update('Categories', id, { name: RENAMED_CATEGORIES[id][1], updatedAt: now });
  });
}

function seedFixed(table, prefix, defaults, build) {
  var have = {};
  Db.all(table).forEach(function (r) { have[r.id] = 1; });
  var now = nowIso();
  Db.insertMany(table, defaults.map(function (d, i) { return Object.assign({ id: prefix + d[0], sortOrder: i, createdAt: now, updatedAt: now, deletedAt: '' }, build(d)); })
    .filter(function (r) { return !have[r.id]; }));
}
function seedAreas() { seedFixed('Areas', 'area_', DEFAULT_AREAS, function (d) { return { name: d[1], color: d[2], archived: false }; }); }
function seedBuyCategories() { seedFixed('Buy_Categories', 'bcat_', DEFAULT_BUY_CATEGORIES, function (d) { return { name: d[1] }; }); }
function seedCustomRewards() { seedFixed('Custom_Rewards', 'crw_', DEFAULT_CUSTOM_REWARDS, function (d) { return { name: d[1], color: d[2], archived: false }; }); }
/** Coffee dates became a custom reward; the old reward type is archived so it stops showing as a choice. */
function retireCoffeeType() {
  var t = Db.get('Reward_Types', 'rwt_coffee');
  if (t && !t.archived && !t.deletedAt) Db.update('Reward_Types', 'rwt_coffee', { archived: true, updatedAt: nowIso() });
}
function seedRewardTypes() { seedFixed('Reward_Types', 'rwt_', DEFAULT_REWARD_TYPES, function (d) { return { name: d[1], earnedBy: d[2], archived: false }; }); }

/** Personal list → Personal area, Technical list → Professional / Career. Fills empty cells only. */
function migrateTodoAreas() {
  var now = nowIso();
  Db.all('Todos').forEach(function (t) {
    if (!t.areaId) Db.update('Todos', t.id, { areaId: Logic.areaOf(t), updatedAt: now });
  });
}

function seedAffirmations() {
  if (Db.all('Affirmations').length) return;
  var now = nowIso();
  Db.insertMany('Affirmations', DEFAULT_AFFIRMATIONS.map(function (text) {
    return { id: newId('aff'), text: text, favorite: false, createdAt: now, updatedAt: now, deletedAt: '' };
  }));
}

function seedAccounts() {
  if (Db.all('Accounts').length) return;
  var now = nowIso();
  Db.insert('Accounts', { id: 'acc_cash', name: 'Cash', type: 'Cash', sortOrder: 0, createdAt: now, updatedAt: now, deletedAt: '' });
}

function installTriggers() {
  var has = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'dailyJob'; });
  if (!has) ScriptApp.newTrigger('dailyJob').timeBased().everyHours(1).create();
  var hasEdit = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'onSheetEdit'; });
  if (!hasEdit) ScriptApp.newTrigger('onSheetEdit').forSpreadsheet(Db.spreadsheet()).onEdit().create();
  // Gmail has no "new email" trigger for scripts; every 15 minutes is the closest.
  var hasGmail = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'syncGmail'; });
  if (!hasGmail) ScriptApp.newTrigger('syncGmail').timeBased().everyMinutes(15).create();
}

/**
 * Fires when you edit the sheet by hand (script writes don't trigger it). Marks an edited expense as yours so automation
 * never touches it, and tells open apps something changed.
 */
function onSheetEdit(e) {
  try {
    var sheet = e && e.range && e.range.getSheet();
    if (!sheet) return;
    bumpDataVersion();
    if (sheet.getName() !== 'Spends' || e.range.getRow() < 2) return;
    var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(String);
    var col = headers.indexOf('userEdited') + 1;
    if (!col) return;
    for (var r = e.range.getRow(); r < e.range.getRow() + e.range.getNumRows(); r++) sheet.getRange(r, col).setValue('TRUE');
  } catch (err) {
    Logger.log('onSheetEdit: ' + err);
  }
}

/**
 * Permanently deletes every row, removes tabs this version doesn't use, then restores defaults.
 * Run by hand from the editor only: it is deliberately not an API action. The URL and access key keep working.
 */
function eraseAllDataAndStartFresh() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    Db.reset();
    var props = PropertiesService.getScriptProperties();
    var ss = findOrCreateSpreadsheet(props);
    Object.keys(SCHEMAS).forEach(function (name) {
      var sheet = ensureTab(ss, name);
      if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn()).clearContent();
    });
    ss.getSheets().forEach(function (sheet) { if (!SCHEMAS[sheet.getName()]) ss.deleteSheet(sheet); });
    ['LAST_NIGHTLY_DATE', 'LAST_DIGEST_DATE', 'LAST_EVALUATED_DATE'].forEach(function (k) { props.deleteProperty(k); });
    Db.reset();
  } finally {
    lock.releaseLock();
  }
  Logger.log('All rows erased.');
  return setup();
}

/** Run from the editor after deploying to check Google's real services work end to end. */
function selfTest() {
  Db.reset();
  var out = [];
  function step(name, fn) { var v = fn(); out.push('PASS  ' + name); return v; }
  step('Intl time zones', function () {
    var d = Logic.localDate('2026-01-01T23:30:00.000Z', 'Asia/Kolkata');
    if (d !== '2026-01-02') throw new Error('Intl returned ' + d);
  });
  step('all tabs present', function () { Object.keys(SCHEMAS).forEach(function (n) { Db.all(n); }); });
  var t = step('createTodo', function () { return Actions.createTodo({ title: '[self-test] safe to ignore', list: 'Personal', notes: '=1+1' }); });
  step('formula stays text', function () {
    Db.reset();
    if (Db.get('Todos', t.id).notes !== '=1+1') throw new Error('Notes came back as ' + Db.get('Todos', t.id).notes);
  });
  step('setTodoDone', function () { Actions.setTodoDone({ id: t.id, done: true }); });
  step('deleteTodo', function () { Actions.deleteTodo({ id: t.id }); });
  step('bootstrap', function () { Actions.bootstrap({}); });
  Db.flushLogs();
  Logger.log(out.join('\n') + '\nAll checks passed. The self-test to-do is soft-deleted and kept in the sheet.');
  return out;
}
