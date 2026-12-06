/**
 * Rhythmiq – HTTP entry points and router. Single POST endpoint; GET only reveals that the service is alive.
 */
var READ_ACTIONS = { ping: 1, bootstrap: 1, version: 1 };
var IDEMPOTENCY_SECONDS = 21600;
var MAX_BODY_CHARS = 20000000;
var MAX_BATCH = 50;

function jsonOutput(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return jsonOutput({ ok: true, data: { service: 'Rhythmiq API', version: APP_VERSION }, error: null, meta: {} });
}

function doPost(e) {
  var started = Date.now(), requestId = '';
  try {
    Db.reset();
    var raw = e && e.postData && e.postData.contents;
    if (!raw || raw.length > MAX_BODY_CHARS) throw new AppError('VALIDATION', 'Request body is missing or too large');
    var body;
    try { body = JSON.parse(raw); } catch (err) { throw new AppError('VALIDATION', 'Request body is not valid JSON'); }
    requestId = typeof body.requestId === 'string' ? body.requestId.slice(0, 80) : '';
    requestContext.requestId = requestId;
    authorize(body.auth);
    var data = dispatch(body.action, body.payload || {}, requestId);
    return jsonOutput(envelope(true, data, null, requestId, started));
  } catch (err) {
    return jsonOutput(envelope(false, null, toErrorBody(err), requestId, started));
  }
}

function toErrorBody(err) {
  if (err instanceof AppError) return { code: err.code, message: err.message, details: err.details };
  Logger.log('INTERNAL ' + (err && err.stack || err));
  return { code: 'INTERNAL', message: 'The server hit an unexpected error: ' + (err && err.message || err), details: null };
}

function envelope(ok, data, error, requestId, started) {
  return { ok: ok, data: data, error: error, meta: { requestId: requestId, serverTime: nowIso(), durationMs: Date.now() - started, version: APP_VERSION } };
}

function dispatch(action, payload, requestId) {
  if (action === 'batch') return withWriteLock(function () { return runBatch(payload); });
  var fn = Object.prototype.hasOwnProperty.call(Actions, action) ? Actions[action] : null;
  if (typeof fn !== 'function') throw new AppError('UNKNOWN_ACTION', 'Unknown action: ' + action);
  if (READ_ACTIONS[action]) return fn(payload);
  return withWriteLock(function () { return runWrite(action, fn, payload, requestId); });
}

function withWriteLock(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new AppError('BUSY', 'The server is busy with another save. Please retry.');
  try {
    // The lock may have been waited on: re-read so writes see the latest data.
    Db.reset();
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/** Executes a write at most once per requestId, so a retry after a lost response is harmless. */
function runWrite(action, fn, payload, requestId) {
  var cache = CacheService.getScriptCache();
  var key = requestId ? 'req_' + requestId : '';
  if (key) {
    var seen = cache.get(key);
    if (seen) return Object.assign(JSON.parse(seen), { __replayed: true });
  }
  requestContext.requestId = requestId;

  var result = fn(payload);
  Db.flushLogs();
  bumpDataVersion();
  if (key) {
    var text = JSON.stringify(result === undefined ? {} : result);
    if (text.length < 90000) cache.put(key, text, IDEMPOTENCY_SECONDS);
    else cache.put(key, '{}', IDEMPOTENCY_SECONDS);
  }
  return result;
}

/** Runs several operations under one lock. A failure stops at that operation; earlier ones stay applied. */
function runBatch(payload) {
  var ops = payload.ops;
  if (!Array.isArray(ops) || !ops.length) throw new AppError('VALIDATION', 'ops must be a non-empty list');
  if (ops.length > MAX_BATCH) throw new AppError('VALIDATION', 'A batch can hold at most ' + MAX_BATCH + ' operations');
  var results = [];
  for (var i = 0; i < ops.length; i++) {
    var op = ops[i] || {};
    var requestId = typeof op.requestId === 'string' ? op.requestId.slice(0, 80) : '';
    try {
      var fn = Object.prototype.hasOwnProperty.call(Actions, op.action) ? Actions[op.action] : null;
      if (typeof fn !== 'function' || READ_ACTIONS[op.action]) throw new AppError('UNKNOWN_ACTION', 'Action not allowed in a batch: ' + op.action);
      results.push({ requestId: requestId, ok: true, data: runWrite(op.action, fn, op.payload || {}, requestId) });
    } catch (err) {
      Db.flushLogs();
      results.push({ requestId: requestId, ok: false, error: toErrorBody(err) });
    }
  }
  return { results: results };
}

