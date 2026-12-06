/**
 * Local stand-in for the Google services the backend uses, so the real Apps Script files can run in
 * Node for tests and offline development. It mimics the behaviours that matter (out-of-bounds errors,
 * text formatting, the formula apostrophe) but does not prove anything about Google's own services.
 */
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const here = dirname(fileURLToPath(import.meta.url));
export const SCRIPT_DIR = join(here, '..', 'apps-script');
export const SCRIPT_FILES = ['Config.js', 'Logic.js', 'Utils.js', 'Db.js', 'Auth.js', 'Setup.js', 'Api.js', 'Actions.js', 'Life.js', 'Reminders.js', 'Gmail.js'];

class FakeRange {
  constructor(sheet, r, c, nr, nc) { Object.assign(this, { sheet, r, c, nr, nc }); }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const row = [];
      for (let j = 0; j < this.nc; j++) row.push(this.sheet.cell(this.r + i, this.c + j));
      out.push(row);
    }
    return out;
  }
  setValues(values) {
    if (values.length !== this.nr || values[0].length !== this.nc) throw new Error('The number of rows or columns in the data does not match the range');
    values.forEach((row, i) => row.forEach((v, j) => this.sheet.write(this.r + i, this.c + j, v)));
    return this;
  }
  setValue(v) { this.sheet.write(this.r, this.c, v); return this; }
  clearContent() { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) { const row = this.sheet.state.rows[this.r + i - 1]; if (row) row[this.c + j - 1] = ''; } return this; }
  setFontWeight() { return this; }
  setNumberFormat() { return this; }
  setDataValidation() { return this; }
}

class FakeSheet {
  constructor(state) { this.state = state; }
  getName() { return this.state.name; }
  cell(r, c) { const row = this.state.rows[r - 1]; return row && row[c - 1] !== undefined ? row[c - 1] : ''; }
  write(r, c, v) {
    if (r > this.state.maxRows || c > this.maxCols()) throw new Error('Those coordinates are out of the grid bounds: ' + r + ',' + c);
    while (this.state.rows.length < r) this.state.rows.push([]);
    let val = v;
    if (typeof val === 'string' && val.startsWith("'")) val = val.slice(1); // Sheets consumes the text prefix
    else if (typeof val === 'string' && val.startsWith('=')) throw new Error('Unescaped formula written to sheet: ' + val);
    if (typeof val === 'number' || typeof val === 'boolean') val = String(val).toUpperCase() === 'TRUE' ? 'TRUE' : String(val);
    this.state.rows[r - 1][c - 1] = val;
  }
  getLastRow() { let n = this.state.rows.length; while (n > 0 && !this.state.rows[n - 1].some((v) => v !== '' && v !== undefined)) n--; return n; }
  getLastColumn() { return this.state.rows.reduce((m, r) => Math.max(m, r.length), 0); }
  getMaxRows() { return this.state.maxRows; }
  maxCols() { return this.state.maxColumns || 26; }
  getMaxColumns() { return this.maxCols(); }
  insertColumnsAfter(_after, n) { this.state.maxColumns = this.maxCols() + n; }
  insertRowsAfter(_after, n) { this.state.maxRows += n; }
  setFrozenRows() {}
  getDataRange() { return new FakeRange(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
  getRange(r, c, nr = 1, nc = 1) {
    if (r < 1 || c < 1) throw new Error('Invalid range');
    if (r + nr - 1 > this.state.maxRows || c + nc - 1 > this.maxCols()) throw new Error('The coordinates of the range are outside the dimensions of the sheet.');
    return new FakeRange(this, r, c, nr, nc);
  }
}

class FakeSpreadsheet {
  constructor(state, onChange) { this.state = state; this.onChange = onChange; }
  getId() { return this.state.id; }
  getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.state.id + '/edit'; }
  getSheets() { return Object.values(this.state.sheets).map((s) => new FakeSheet(s)); }
  getSheetByName(name) { const s = this.state.sheets[name]; return s ? new FakeSheet(s) : null; }
  insertSheet(name) { this.state.sheets[name] = { name, rows: [], maxRows: 1000 }; return new FakeSheet(this.state.sheets[name]); }
  deleteSheet(sheet) { delete this.state.sheets[sheet.getName()]; }
  getName() { return this.state.name; }
  copy(name) {
    const copies = (this.state.copies = this.state.copies || []);
    copies.push({ name, sheets: JSON.parse(JSON.stringify(this.state.sheets)) });
    return { getUrl: () => 'https://docs.google.com/spreadsheets/d/backup_' + copies.length + '/edit', getName: () => name };
  }
}

export function createBackend({ statePath, accessKey = 'dev-key', timeZone = 'Asia/Kolkata' } = {}) {
  let state = { spreadsheets: {}, properties: {} };
  if (statePath && existsSync(statePath)) state = JSON.parse(readFileSync(statePath, 'utf8'));
  const cache = new Map();
  const logs = [];
  const mails = [];
  const calendar = new Map();
  const fetches = [];
  let fetchHandler = null;
  let triggers = state.triggers || [];

  const save = () => {
    if (!statePath) return;
    mkdirSync(dirname(statePath), { recursive: true });
    writeFileSync(statePath, JSON.stringify({ ...state, triggers }));
  };

  const sandbox = {
    console,
    Logger: { log: (m) => logs.push(String(m)) },
    Session: { getScriptTimeZone: () => timeZone, getEffectiveUser: () => ({ getEmail: () => 'owner@example.test' }) },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k in state.properties ? state.properties[k] : null),
        setProperty: (k, v) => { state.properties[k] = String(v); },
        deleteProperty: (k) => { delete state.properties[k]; }
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => { const e = cache.get(k); return e && e.until > Date.now() ? e.value : null; },
        put: (k, value, seconds = 600) => {
          if (String(value).length > 100000) throw new Error('Cache value too large');
          cache.set(k, { value: String(value), until: Date.now() + seconds * 1000 });
        }
      })
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, tryLock: () => true, releaseLock() {} }) },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text) => ({ setMimeType() { return this; }, getContent: () => text })
    },
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      getUuid: () => randomUUID(),
      computeDigest: (_a, text) => Array.from(createHash('sha256').update(text, 'utf8').digest()).map((b) => (b > 127 ? b - 256 : b)),
      base64Decode: (s) => Array.from(Buffer.from(s, 'base64')),
      newBlob: (bytes, mimeType, name) => ({ bytes, mimeType, name }),
      parseDate: (text) => new Date(text.replace(' ', 'T') + ':00Z'),
      formatDate: (d, tz, pattern) => {
        if (pattern === 'yyyy-MM-dd HH:mm') return new Date(d).toISOString().slice(0, 16).replace('T', ' ');
        if (pattern === 'H') return String(+new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(d));
        throw new Error('Unsupported pattern ' + pattern);
      }
    },
    SpreadsheetApp: {
      create: (name) => {
        const id = 'sheet_' + randomUUID().slice(0, 8);
        state.spreadsheets[id] = { id, name, sheets: { Sheet1: { name: 'Sheet1', rows: [], maxRows: 1000 } } };
        return new FakeSpreadsheet(state.spreadsheets[id]);
      },
      openById: (id) => {
        if (!state.spreadsheets[id]) throw new Error('Spreadsheet not found');
        return new FakeSpreadsheet(state.spreadsheets[id]);
      },
      getActiveSpreadsheet: () => null,
      newDataValidation: () => ({ requireValueInList() { return this; }, setAllowInvalid() { return this; }, build() { return {}; } })
    },
    ScriptApp: {
      getProjectTriggers: () => triggers.map((h) => ({ getHandlerFunction: () => h })),
      newTrigger: (h) => {
        const create = { create: () => { triggers.push(h); } };
        return { timeBased: () => ({ everyHours: () => create, everyMinutes: () => create }), forSpreadsheet: () => ({ onEdit: () => create }) };
      }
    },
    CalendarApp: {
      newRecurrence: () => ({ addDailyRule() { return this; } }),
      getEventSeriesById: (id) => (calendar.has(id) ? { deleteEventSeries: () => calendar.delete(id) } : null),
      getDefaultCalendar: () => ({
        createEventSeries: (title, start) => {
          const id = 'series_' + randomUUID().slice(0, 8);
          calendar.set(id, { title, start });
          return { removeAllReminders() {}, addPopupReminder() {}, getId: () => id };
        }
      })
    },
    UrlFetchApp: {
      fetch: (url, opts) => {
        fetches.push({ url, opts });
        if (fetchHandler) { const r = fetchHandler(url, opts); return { getResponseCode: () => r.code || 200, getContentText: () => JSON.stringify(r.body || {}) }; }
        return { getResponseCode: () => 400, getContentText: () => '{}' };
      }
    },
    /** A local inbox: state.gmail = [{ id, threadId, subject, body, from, date, labels: [] }]. Supports label:"X" and newer_than:Nd. */
    GmailApp: {
      search: (query, start = 0, max = 100) => {
        const label = (query.match(/label:"([^"]+)"|label:(\S+)/) || [])[1] || (query.match(/label:(\S+)/) || [])[1];
        const days = +((query.match(/newer_than:(\d+)d/) || [])[1] || 0);
        const since = days ? Date.now() - days * 86400000 : 0;
        const hits = (state.gmail || []).filter((m) => (!label || (m.labels || []).includes(label)) && new Date(m.date).getTime() >= since);
        const byThread = new Map();
        hits.forEach((m) => { const t = m.threadId || m.id; if (!byThread.has(t)) byThread.set(t, []); byThread.get(t).push(m); });
        return Array.from(byThread.values()).slice(start, start + max).map((list) => ({
          getMessages: () => list.map((m) => ({ getId: () => m.id, getSubject: () => m.subject, getPlainBody: () => m.body, getBody: () => m.body, getFrom: () => m.from, getDate: () => new Date(m.date) }))
        }));
      }
    },
    MailApp: { sendEmail: (to, subject, body) => mails.push({ to, subject, body }) },
    DriveApp: {
      getFolderById: () => { throw new Error('none'); },
      createFolder: () => ({
        getId: () => 'folder_dev',
        createFile: (blob) => ({ getId: () => 'file_' + randomUUID().slice(0, 8), getUrl: () => 'https://drive.google.com/file/d/dev/view', getMimeType: () => blob.mimeType })
      })
    }
  };
  const ctx = vm.createContext(sandbox);
  for (const f of SCRIPT_FILES) vm.runInContext(readFileSync(join(SCRIPT_DIR, f), 'utf8'), ctx, { filename: f });

  const backend = {
    ctx, logs, mails, calendar, cache, fetches, state: () => state, triggers: () => triggers,
    /** Lets a test answer outgoing HTTP calls: fn(url, opts) → { code, body }. */
    onFetch(fn) { fetchHandler = fn; },
    /** Drops messages into the local inbox (each { id, subject, body, from, date, labels }). */
    addMail(list) { state.gmail = (state.gmail || []).concat(list); save(); },
    /** Runs setup() like the user would, then pins a known key so local clients can connect. */
    setup() {
      const res = ctx.setup();
      if (accessKey) {
        const salt = 'dev-salt';
        state.properties.ACCESS_KEY_SALT = salt;
        state.properties.ACCESS_KEY_HASH = createHash('sha256').update(salt + accessKey, 'utf8').digest('hex');
      }
      save();
      return res;
    },
    isSetUp: () => !!state.properties.SPREADSHEET_ID,
    /** The real doPost: same parsing, auth, locking and envelope a deployed web app uses. */
    post(body) {
      const raw = typeof body === 'string' ? body : JSON.stringify(body);
      const out = JSON.parse(ctx.doPost({ postData: { contents: raw } }).getContent());
      save();
      return out;
    },
    form(parameter) {
      const out = JSON.parse(ctx.doPost({ parameter, postData: { contents: '' } }).getContent());
      save();
      return out;
    },
    call(action, payload = {}, extra = {}) {
      return backend.post({ action, payload, auth: { key: accessKey }, requestId: 'req_' + randomUUID(), ...extra });
    },
    sheetRows(tab) {
      const sheet = state.spreadsheets[state.properties.SPREADSHEET_ID].sheets[tab];
      const [head, ...rows] = sheet.rows;
      return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] === undefined ? '' : r[i]])));
    },
    save
  };
  return backend;
}
