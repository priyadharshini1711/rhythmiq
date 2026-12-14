/** Rhythmiq – shared helpers: errors, IDs, time, validation. */
function AppError(code, message, details) {
  this.name = 'AppError';
  this.code = code;
  this.message = message;
  this.details = details || null;
}
AppError.prototype = Object.create(Error.prototype);

var requestContext = { requestId: '' };
function currentRequestId() { return requestContext.requestId || ''; }

function nowIso() { return new Date().toISOString(); }

function newId(prefix) {
  return prefix + '_' + Utilities.getUuid().replace(/-/g, '').slice(0, 16);
}

var MAX_TEXT = 40000;
var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
var ID_RE = /^[a-z]{2,6}_[A-Za-z0-9_]{4,64}$/;

/** Whitelists fields and validates values against the schema. Never trusts the client. */
function cleanInput(tableName, input, opts) {
  opts = opts || {};
  var schema = SCHEMAS[tableName];
  var out = {};
  input = input || {};
  schema.editable.forEach(function (field) {
    if (!Object.prototype.hasOwnProperty.call(input, field)) return;
    var value = input[field];
    var type = schema.columns[field];
    if (value === undefined) return;
    if (value === null) value = type === 'b' ? false : (type === 'j' ? null : '');
    switch (type) {
      case 'n':
        if (value !== '') {
          value = Number(value);
          if (isNaN(value)) throw new AppError('VALIDATION', field + ' must be a number', { field: field });
        }
        break;
      case 'b':
        value = value === true || value === 'true' || value === 'TRUE';
        break;
      case 'j':
        if (value !== null && typeof value !== 'object') throw new AppError('VALIDATION', field + ' must be structured data', { field: field });
        if (value !== null && JSON.stringify(value).length > MAX_TEXT) throw new AppError('VALIDATION', field + ' is too large', { field: field });
        break;
      default:
        value = String(value);
        if (value.length > MAX_TEXT) throw new AppError('VALIDATION', field + ' is too long (max ' + MAX_TEXT + ' characters)', { field: field });
    }
    if (schema.enums[field] && value !== '' && ENUMS[schema.enums[field]].indexOf(value) < 0) {
      throw new AppError('VALIDATION', field + ' must be one of: ' + ENUMS[schema.enums[field]].join(', '), { field: field });
    }
    if (schema.dates.indexOf(field) >= 0 && value !== '' && !isValidDate(value)) {
      throw new AppError('VALIDATION', field + ' must be a date in YYYY-MM-DD format', { field: field });
    }
    if (schema.refs[field] && value !== '' && !Db.exists(schema.refs[field], value)) {
      throw new AppError('VALIDATION', field + ' refers to a record that does not exist: ' + value, { field: field });
    }
    out[field] = value;
  });
  return out;
}

function isValidDate(s) {
  if (!DATE_RE.test(s)) return false;
  var d = new Date(s + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function requireText(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw new AppError('VALIDATION', field + ' is required', { field: field });
  return value.trim();
}

function requireId(payload, field) {
  var v = payload && payload[field || 'id'];
  if (typeof v !== 'string' || !v) throw new AppError('VALIDATION', (field || 'id') + ' is required', { field: field || 'id' });
  return v;
}

/** Client-generated IDs keep offline capture working. A malformed or already used ID is replaced or rejected. */
function acceptId(tableName, payload) {
  var prefix = SCHEMAS[tableName].prefix;
  var id = payload && payload.id;
  if (!id) return newId(prefix);
  if (typeof id !== 'string' || id.indexOf(prefix + '_') !== 0 || !ID_RE.test(id)) {
    throw new AppError('VALIDATION', 'Invalid id: ' + id, { field: 'id' });
  }
  if (Db.exists(tableName, id)) throw new AppError('CONFLICT', 'A record with this id already exists', { current: Db.get(tableName, id), duplicate: true });
  return id;
}

/** Rejects stale edits so two devices cannot silently overwrite each other. */
function checkVersion(tableName, id, payload) {
  var current = Db.get(tableName, id);
  if (!current) throw new AppError('NOT_FOUND', SCHEMAS[tableName].entity + ' not found: ' + id);
  var expected = payload && payload.expectedUpdatedAt;
  if (expected && current.updatedAt && expected !== current.updatedAt) {
    throw new AppError('CONFLICT', 'This record was changed on another device.', { current: current });
  }
  return current;
}

/** "house setup, Wedding ,house Setup" → "house setup, Wedding": trimmed, no repeats (any case), at most 10 tags of 40 characters. */
function normaliseTags(tags) {
  var list = (Array.isArray(tags) ? tags : String(tags || '').split(',')).map(function (t) { return String(t).trim().replace(/\s+/g, ' ').slice(0, 40); }).filter(Boolean);
  var seen = {};
  return list.filter(function (t) { var k = t.toLowerCase(); if (seen[k]) return false; seen[k] = 1; return true; }).slice(0, 10).join(', ');
}

/** The tag new expenses on this date get automatically, or ''. */
function autoTagFor(date) {
  var st = getSettingsObject().spendTag || {};
  var tag = String(st.tag || '').trim();
  return tag && (!st.until || !date || date <= st.until) ? normaliseTags(tag) : '';
}
