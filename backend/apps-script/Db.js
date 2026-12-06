/**
 * Rhythmiq – spreadsheet access layer. Each tab is read at most once per request and writes are
 * batched. Rows are addressed by header name, so columns can be reordered in Sheets.
 */
var Db = (function () {
  var tables = {};
  var spreadsheet = null;
  var pendingLogs = [];

  function reset() { tables = {}; spreadsheet = null; pendingLogs = []; }

  function ss() {
    if (spreadsheet) return spreadsheet;
    var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
    if (!id) throw new AppError('NOT_SET_UP', 'Backend is not set up yet. Run setup() in the Apps Script editor.');
    spreadsheet = SpreadsheetApp.openById(id);
    return spreadsheet;
  }

  function coerce(value, type) {
    if (value instanceof Date) return value.toISOString();
    if (value === '' || value === null || value === undefined) {
      return type === 'j' ? null : (type === 'b' ? false : '');
    }
    switch (type) {
      case 'n': { var n = Number(value); return isNaN(n) ? '' : n; }
      case 'b': return value === true || String(value).toUpperCase() === 'TRUE';
      case 'j': {
        if (typeof value !== 'string') return value;
        try { return JSON.parse(value); } catch (e) { return null; }
      }
      default: {
        var text = String(value);
        // Sheets normally consumes the escape apostrophe; strip it if a cell kept it.
        return /^'[=+\-@]/.test(text) ? text.slice(1) : text;
      }
    }
  }

  /** Text cells beginning with these would be evaluated as formulas; the apostrophe stores them literally. */
  function encode(value, type) {
    if (value === null || value === undefined) return '';
    if (type === 'j') return value === '' ? '' : JSON.stringify(value);
    if (type === 'b') return value === true ? 'TRUE' : (value === false ? 'FALSE' : '');
    if (typeof value === 'string' && /^[=+\-@\t\r]/.test(value)) return "'" + value;
    return value;
  }

  function load(name) {
    if (tables[name]) return tables[name];
    var schema = SCHEMAS[name];
    if (!schema) throw new AppError('INTERNAL', 'Unknown table ' + name);
    var sheet = ss().getSheetByName(name);
    if (!sheet) throw new AppError('NOT_SET_UP', 'Missing tab "' + name + '". Run setup() again.');
    var values = sheet.getDataRange().getValues();
    var headers = (values[0] || []).map(String);
    var keyField = schema.key || 'id';
    var rows = [], index = {};
    for (var r = 1; r < values.length; r++) {
      var obj = {}, raw = values[r], blank = true;
      for (var c = 0; c < headers.length; c++) {
        var type = schema.columns[headers[c]];
        if (!type) continue;
        if (raw[c] !== '') blank = false;
        obj[headers[c]] = coerce(raw[c], type);
      }
      if (blank) continue;
      obj.__row = r + 1;
      rows.push(obj);
      index[obj[keyField]] = obj;
    }
    tables[name] = { sheet: sheet, headers: headers, rows: rows, index: index, keyField: keyField, schema: schema };
    return tables[name];
  }

  function strip(row) {
    if (!row) return row;
    var o = {};
    for (var k in row) if (k !== '__row') o[k] = row[k];
    return o;
  }

  function toRowValues(t, obj) {
    return t.headers.map(function (h) {
      var type = t.schema.columns[h];
      return type ? encode(obj[h], type) : (obj.__extra && obj.__extra[h] !== undefined ? obj.__extra[h] : '');
    });
  }

  return {
    reset: reset,
    spreadsheet: ss,
    all: function (name) { return load(name).rows.map(strip); },
    live: function (name) {
      return load(name).rows.filter(function (r) { return !r.deletedAt; }).map(strip);
    },
    get: function (name, id) { return strip(load(name).index[id]); },
    exists: function (name, id) { return !!load(name).index[id]; },
    /** Appends rows in one batched write. */
    insertMany: function (name, objs) {
      if (!objs.length) return objs;
      var t = load(name);
      var start = t.sheet.getLastRow() + 1;
      var rows = objs.map(function (o) { return toRowValues(t, o); });
      // Inserted rows inherit the plain-text format from the row above.
      var maxRows = t.sheet.getMaxRows();
      if (start + rows.length - 1 > maxRows) t.sheet.insertRowsAfter(maxRows, Math.max(rows.length, 500));
      t.sheet.getRange(start, 1, rows.length, t.headers.length).setValues(rows);
      objs.forEach(function (o, i) {
        var stored = Object.assign({}, o, { __row: start + i });
        t.rows.push(stored);
        t.index[o[t.keyField]] = stored;
      });
      return objs;
    },
    insert: function (name, obj) { return this.insertMany(name, [obj])[0]; },
    /** Writes only the changed cells of one row. */
    update: function (name, id, patch) {
      var t = load(name), row = t.index[id];
      if (!row) throw new AppError('NOT_FOUND', name + ' record not found: ' + id);
      if (t.schema.appendOnly) throw new AppError('INTERNAL', name + ' is append-only');
      Object.keys(patch).forEach(function (k) {
        if (!t.schema.columns[k]) return;
        row[k] = patch[k];
        var col = t.headers.indexOf(k);
        if (col >= 0) t.sheet.getRange(row.__row, col + 1).setValue(encode(patch[k], t.schema.columns[k]));
      });
      return strip(row);
    },
    /** Buffers an activity entry; flushed once at the end of the request in one batched append. */
    log: function (entry) {
      pendingLogs.push({
        id: newId('evt'), entityId: entry.entityId || '', entityType: entry.entityType || '', action: entry.action,
        previousValue: stringifyLog(entry.previousValue), newValue: stringifyLog(entry.newValue),
        timestamp: nowIso(), notes: entry.notes || '', requestId: currentRequestId()
      });
    },
    flushLogs: function () {
      if (!pendingLogs.length) return;
      var logs = pendingLogs;
      pendingLogs = [];
      this.insertMany('Activity_Log', logs);
    },
    forget: function (name) { delete tables[name]; }
  };

  function stringifyLog(v) {
    if (v === null || v === undefined) return '';
    var s = typeof v === 'string' ? v : JSON.stringify(v);
    return s.length > 2000 ? s.slice(0, 2000) + '…' : s;
  }
})();
