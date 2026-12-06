/**
 * Rhythmiq – server-side authorization. Runs before any data is read.
 * Script Properties: ACCESS_KEY_HASH, ACCESS_KEY_SALT, OWNER_EMAIL, GOOGLE_CLIENT_ID.
 */
var MAX_AUTH_FAILURES = 10;
var AUTH_LOCKOUT_SECONDS = 900;

function sha256Hex(text) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8);
  return bytes.map(function (b) { var h = (b & 0xff).toString(16); return h.length === 1 ? '0' + h : h; }).join('');
}

function constantTimeEquals(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function authorize(auth) {
  var cache = CacheService.getScriptCache();
  var failures = Number(cache.get('auth_failures') || 0);
  if (failures >= MAX_AUTH_FAILURES) throw new AppError('RATE_LIMITED', 'Too many failed attempts. Try again in 15 minutes.');
  var props = PropertiesService.getScriptProperties();
  auth = auth || {};
  var allowed = false;
  if (auth.key && typeof auth.key === 'string') allowed = checkAccessKey(auth.key, props);
  else if (auth.idToken && typeof auth.idToken === 'string') allowed = checkGoogleToken(auth.idToken, props, cache);
  if (!allowed) {
    cache.put('auth_failures', String(failures + 1), AUTH_LOCKOUT_SECONDS);
    throw new AppError('UNAUTHORIZED', 'Not authorized. Check your access key or sign in again.');
  }
}

function checkAccessKey(key, props) {
  var hash = props.getProperty('ACCESS_KEY_HASH'), salt = props.getProperty('ACCESS_KEY_SALT');
  if (!hash || !salt) return false;
  return constantTimeEquals(sha256Hex(salt + key), hash);
}

/** Verifies a Google ID token: audience must be this app, email must be the owner. Results are cached briefly. */
function checkGoogleToken(token, props, cache) {
  var clientId = props.getProperty('GOOGLE_CLIENT_ID'), owner = props.getProperty('OWNER_EMAIL');
  if (!clientId || !owner) return false;
  var cacheKey = 'tok_' + sha256Hex(token).slice(0, 40);
  if (cache.get(cacheKey) === '1') return true;
  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return false;
  var info = JSON.parse(res.getContentText());
  var valid = info.aud === clientId && String(info.email_verified) === 'true' &&
    String(info.email).toLowerCase() === owner.toLowerCase() && Number(info.exp) * 1000 > Date.now();
  if (valid) cache.put(cacheKey, '1', 300);
  return valid;
}

/** Run from the editor to replace the access key. All connected devices must re-enter it. */
function rotateAccessKey() {
  var key = generateAccessKey();
  Logger.log('NEW ACCESS KEY (copy it now; it is never shown again): ' + key);
  return key;
}

function generateAccessKey() {
  var key = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  var salt = Utilities.getUuid();
  var props = PropertiesService.getScriptProperties();
  props.setProperty('ACCESS_KEY_SALT', salt);
  props.setProperty('ACCESS_KEY_HASH', sha256Hex(salt + key));
  return key;
}

/** Run from the editor to enable Google sign-in mode. Edit the two values first. */
function configureGoogleSignIn() {
  var OWNER_EMAIL = 'you@gmail.com';
  var GOOGLE_CLIENT_ID = 'xxxxxxxx.apps.googleusercontent.com';
  var props = PropertiesService.getScriptProperties();
  props.setProperty('OWNER_EMAIL', OWNER_EMAIL);
  props.setProperty('GOOGLE_CLIENT_ID', GOOGLE_CLIENT_ID);
  Logger.log('Google sign-in configured for ' + OWNER_EMAIL);
}
