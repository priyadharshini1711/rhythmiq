/**
 * Rhythmiq – scheduled work. Apps Script can't send push notifications, so the nightly reminder is
 * an email plus a repeating Google Calendar event, which notifies the phone even with the app closed.
 */
function dailyJob() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return;
  try {
    Db.reset();
    requestContext.requestId = 'scheduled';
    var settings = getSettingsObject();
    var tz = settings.timezone || Session.getScriptTimeZone() || 'UTC';
    var hour = +Utilities.formatDate(new Date(), tz, 'H');
    var today = Logic.localDate(nowIso(), tz);
    var props = PropertiesService.getScriptProperties();
    // Judge finished days first, then send yesterday's unfinished plan back to its backlog.
    var opts = logicOpts();
    var changed = runEvaluations(opts) + rolloverTodos(today);
    if (changed || props.getProperty('LAST_ROLLOVER_DATE') !== today) { props.setProperty('LAST_ROLLOVER_DATE', today); bumpDataVersion(); }
    var nightly = (settings.reminders && settings.reminders.nightly) || {};
    if (nightly.enabled !== false && nightly.email !== false && hour === +nightly.hour && props.getProperty('LAST_NIGHTLY_DATE') !== today) {
      sendNightlyEmail();
      props.setProperty('LAST_NIGHTLY_DATE', today);
    }
    Db.flushLogs();
  } finally {
    lock.releaseLock();
  }
}

/** Sends nothing on a night with nothing left to do. */
function sendNightlyEmail() {
  var n = Logic.buildNightly(loadData(), logicOpts());
  if (!n.todos.length && !n.routine.length && !n.review) return { sent: false };
  var lines = [];
  if (n.routine.length) { lines.push('Routine left today:'); n.routine.forEach(function (t) { lines.push('  - ' + t); }); lines.push(''); }
  if (n.todos.length) { lines.push('Open to-dos:'); n.todos.forEach(function (t) { lines.push('  - ' + t); }); lines.push(''); }
  if (n.review) lines.push(n.review + (n.review === 1 ? ' spend is' : ' spends are') + ' waiting for review in Money.');
  MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'Rhythmiq: ' + (n.todos.length + n.routine.length) + ' things left tonight', lines.join('\n'));
  return { sent: true };
}

/** A calendar failure must never block saving settings. */
function syncNightlyCalendar() {
  try {
    var settings = getSettingsObject(), n = (settings.reminders && settings.reminders.nightly) || {};
    var props = PropertiesService.getScriptProperties(), old = props.getProperty('NIGHTLY_SERIES_ID');
    if (old) {
      var existing = CalendarApp.getEventSeriesById(old);
      if (existing) existing.deleteEventSeries();
      props.deleteProperty('NIGHTLY_SERIES_ID');
    }
    if (n.enabled === false || n.calendar === false) return;
    var tz = settings.timezone || Session.getScriptTimeZone() || 'UTC';
    var start = Utilities.parseDate(Logic.localDate(nowIso(), tz) + ' ' + Logic.pad(+n.hour || 21) + ':00', tz, 'yyyy-MM-dd HH:mm');
    var series = CalendarApp.getDefaultCalendar().createEventSeries('Finish today’s routine and to-dos (Rhythmiq)', start, new Date(start.getTime() + 900000), CalendarApp.newRecurrence().addDailyRule());
    series.removeAllReminders();
    series.addPopupReminder(0);
    props.setProperty('NIGHTLY_SERIES_ID', series.getId());
  } catch (e) {
    Logger.log('Could not set the nightly calendar reminder: ' + e);
  }
}
