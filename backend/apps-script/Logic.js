/**
 * Rhythmiq – pure logic shared by the Apps Script backend and the React app.
 * No Apps Script or browser APIs here. Calendar dates are 'YYYY-MM-DD' strings.
 */
var Logic = (function () {
  var DAY_MS = 86400000;
  var TRANSFERS = 'cat_spend_transfers';
  /** Money put into investments is shown on its own: never counted as spending or against the budget. */
  var INVESTMENTS = 'cat_spend_investments';
  function isInvestment(s) { return s.categoryId === INVESTMENTS && s.type !== 'Income'; }

  // ---------- Dates ----------
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function parseDate(d) { var p = d.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function addDays(d, n) { return new Date(parseDate(d) + n * DAY_MS).toISOString().slice(0, 10); }
  function diffDays(a, b) { return Math.round((parseDate(a) - parseDate(b)) / DAY_MS); }
  function weekday(d) { return new Date(parseDate(d)).getUTCDay(); }
  function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function addMonths(d, n) {
    var y = +d.slice(0, 4), m = +d.slice(5, 7) - 1 + n, day = +d.slice(8, 10);
    y += Math.floor(m / 12); m = ((m % 12) + 12) % 12;
    return y + '-' + pad(m + 1) + '-' + pad(Math.min(day, daysInMonth(y, m + 1)));
  }
  var formatters = {};
  /** Calendar date of an ISO timestamp in an IANA time zone. */
  function localDate(iso, tz) {
    if (!iso) return '';
    if (iso.length === 10) return iso;
    var dt = new Date(iso);
    if (isNaN(dt.getTime())) return '';
    if (!tz) return iso.slice(0, 10);
    try {
      var f = formatters[tz] || (formatters[tz] = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }));
      var parts = {};
      f.formatToParts(dt).forEach(function (p) { parts[p.type] = p.value; });
      return parts.year + '-' + parts.month + '-' + parts.day;
    } catch (e) { return iso.slice(0, 10); }
  }
  function live(r) { return !r.deletedAt; }
  function idOf(r) { return r.id; }
  function byOrder(a, b) { return (+a.sortOrder || 0) - (+b.sortOrder || 0) || (a.createdAt < b.createdAt ? -1 : 1); }

  // ---------- Routines ----------
  /** The plan in force on a date is the one with the latest start date on or before it. */
  function activePlan(plans, date) {
    var best = null;
    (plans || []).forEach(function (p) {
      if (live(p) && p.startDate && p.startDate <= date && (!best || p.startDate > best.startDate)) best = p;
    });
    return best;
  }
  function itemRunsOn(item, date) {
    var days = item.days || [];
    return !days.length || days.indexOf(weekday(date)) >= 0;
  }
  /** Latest log per item and date wins, so the append-only log can record an untick. */
  function routineLogMap(logs) {
    var map = {};
    (logs || []).forEach(function (l) {
      var k = l.itemId + '|' + l.date, cur = map[k];
      if (!cur || (l.createdAt || '') >= (cur.createdAt || '')) map[k] = l;
    });
    return map;
  }
  function routineDay(data, date, logMap) {
    var plan = activePlan(data.routinePlans, date);
    if (!plan) return { plan: null, items: [], done: 0, total: 0 };
    var map = logMap || routineLogMap(data.routineLogs);
    var items = (data.routineItems || []).filter(function (i) { return live(i) && i.planId === plan.id && itemRunsOn(i, date); }).sort(byOrder)
      .map(function (i) { var l = map[i.id + '|' + date]; return { item: i, done: !!l && l.status === 'Done' }; });
    var done = items.filter(function (x) { return x.done; }).length;
    return { plan: plan, items: items, done: done, total: items.length };
  }
  /** Per-day results for a plan, and its streak of days where everything was done. */
  function planStats(data, planId, today, days) {
    var plan = (data.routinePlans || []).filter(function (p) { return p.id === planId; })[0];
    var map = routineLogMap(data.routineLogs), result = {}, scheduled = 0, completed = 0;
    if (!plan) return { byDate: result, pct: null, streak: 0 };
    for (var i = (days || 30) - 1; i >= 0; i--) {
      var d = addDays(today, -i);
      if (d < plan.startDate) continue;
      var day = routineDay(data, d, map);
      if (!day.plan || day.plan.id !== planId || !day.total) continue;
      result[d] = { done: day.done, total: day.total };
      if (d < today || day.done === day.total) { scheduled += day.total; completed += day.done; }
    }
    var streak = 0;
    for (var s = today; s >= plan.startDate; s = addDays(s, -1)) {
      var r = result[s];
      if (!r) { if (s < addDays(today, -((days || 30) - 1))) break; continue; }
      if (r.done === r.total) streak++;
      else if (s !== today) break;
    }
    return { byDate: result, pct: scheduled ? Math.round(completed / scheduled * 100) : null, streak: streak };
  }

  // ---------- To-dos ----------
  /** Unfinished to-dos carry forward: today shows everything still open from earlier days, plus what was finished today. */
  function todosFor(todos, list, date, today, tz) {
    return (todos || []).filter(function (t) {
      if (!live(t) || t.list !== list) return false;
      var doneOn = t.done ? localDate(t.doneAt, tz) : '';
      if (date === today) return t.done ? doneOn === today : (t.date || today) <= today;
      return t.done ? doneOn === date : t.date === date;
    }).sort(function (a, b) { return (a.done ? 1 : 0) - (b.done ? 1 : 0) || ((a.date || '') < (b.date || '') ? -1 : 1) || (a.createdAt < b.createdAt ? -1 : 1); });
  }

  // ---------- Backlog and Today (4.0) ----------
  var PRIORITY_RANK = { High: 0, Medium: 1, Low: 2 };
  /** 3.x to-dos have no area yet: Personal ones belong to Personal, Technical ones to Professional / Career. */
  function areaOf(t) { return t.areaId || (t.list === 'Technical' ? 'area_professional' : 'area_personal'); }
  /** Times an item was planned for a day and not finished, counting a planned day that has just passed. */
  function todoPostponed(t, today) {
    var n = +t.postponedCount || 0;
    if (t.plannedFor && t.plannedFor < today && !t.done && t.postponedOn !== t.plannedFor) n++;
    return n;
  }
  function todoAge(t, today, tz) { return Math.max(0, diffDays(today, localDate(t.createdAt || today, tz))); }
  /**
   * Today holds only what was planned for today. Anything planned for an earlier day and not done is simply back in its
   * backlog, with its original created date: nothing moves into the next day by itself.
   */
  function todoView(todos, today, tz) {
    var planned = [], backlog = [], done = [];
    (todos || []).forEach(function (t) {
      if (!live(t)) return;
      if (t.plannedFor === today) planned.push(t);
      else if (!t.done) backlog.push(t);
      if (t.done) done.push(t);
    });
    planned.sort(function (a, b) { return (a.done ? 1 : 0) - (b.done ? 1 : 0) || (a.createdAt < b.createdAt ? -1 : 1); });
    backlog.sort(function (a, b) { return a.createdAt < b.createdAt ? -1 : 1; });
    done.sort(function (a, b) { return (a.doneAt || '') < (b.doneAt || '') ? 1 : -1; });
    return { today: planned, backlog: backlog, done: done, doneToday: planned.filter(function (t) { return t.done; }).length };
  }

  // ---------- Health goals (4.0) ----------
  function goalActiveOn(g, date) {
    if (!live(g) || g.archived) return false;
    return g.scope === 'Year' ? g.period === date.slice(0, 4) : g.period === date.slice(0, 7);
  }
  /** Goals shown on the Log today screen: this month's, plus this year's that have no monthly goal of their own this month. */
  function goalsToLog(goals, date) {
    var active = (goals || []).filter(function (g) { return goalActiveOn(g, date); });
    return active.filter(function (g) {
      if (g.scope !== 'Year') return true;
      return !active.some(function (c) { return c.parentId === g.id && c.scope === 'Month'; });
    }).sort(byOrder);
  }
  function healthLogId(goalId, date) { return 'hlg_' + String(goalId).replace(/^hgl_/, '') + '_' + date.replace(/-/g, ''); }
  /** Progress of one goal. A yearly goal also counts what was logged against the monthly goals linked to it. */
  function goalProgress(goal, data, today) {
    var goals = (data.healthGoals || []).filter(live);
    var children = goals.filter(function (g) { return g.parentId === goal.id; });
    var ids = {};
    ids[goal.id] = 1;
    children.forEach(function (c) { ids[c.id] = 1; });
    var byDate = {}, values = [];
    (data.healthLogs || []).forEach(function (l) {
      if (!live(l) || !ids[l.goalId] || l.value === '' || l.value === null || (l.date || '').indexOf(goal.period) !== 0) return;
      byDate[l.date] = (byDate[l.date] || 0) + (+l.value || 0);
      values.push(+l.value || 0);
    });
    var dates = Object.keys(byDate).sort(), actual;
    if (goal.kind === 'Habit') actual = dates.filter(function (d) { return byDate[d] > 0; }).length;
    else if (goal.aggregate === 'Average') actual = values.length ? Math.round(values.reduce(function (a, b) { return a + b; }, 0) / values.length * 10) / 10 : 0;
    else actual = Math.round(values.reduce(function (a, b) { return a + b; }, 0) * 10) / 10;
    var target = +goal.target || 0;
    // Habit streak: days in a row with something logged, up to today (today may still be open).
    var streak = 0;
    for (var d = today; ; d = addDays(d, -1)) {
      if (byDate[d] > 0) streak++;
      else if (d !== today) break;
      if (streak > 400) break;
    }
    // Where you'd be if progress were spread evenly over the period.
    var start = goal.scope === 'Year' ? goal.period + '-01-01' : goal.period + '-01';
    var len = goal.scope === 'Year' ? (diffDays(goal.period + '-12-31', start) + 1) : daysInMonth(+goal.period.slice(0, 4), +goal.period.slice(5, 7));
    var elapsed = Math.max(0, Math.min(len, diffDays(today, start) + 1));
    return {
      goal: goal, actual: actual, target: target, pct: target ? Math.min(100, Math.round(actual / target * 100)) : null,
      expectedPct: Math.round(elapsed / len * 100), streak: streak, byDate: byDate, children: children, daysLogged: dates.length
    };
  }

  // ---------- Period tracker ----------
  /**
   * Periods are runs of days with flow; a gap of up to two days stays in the same period, and a period needs at least
   * one day heavier than spotting. Cycle and period lengths are averaged over your last six cycles, falling back to
   * your settings until there are two periods. Predictions are estimates only.
   */
  function cycleView(days, today, settings) {
    var cfg = (settings && settings.cycle) || {};
    var flowDays = (days || []).filter(function (d) { return live(d) && d.flow; }).map(function (d) { return d; })
      .sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    var periods = [], cur = null;
    flowDays.forEach(function (d) {
      if (cur && diffDays(d.date, cur.end) <= 3) { cur.end = d.date; cur.days++; if (d.flow !== 'Spotting') cur.real = true; }
      else { cur = { start: d.date, end: d.date, days: 1, real: d.flow !== 'Spotting' }; periods.push(cur); }
    });
    periods = periods.filter(function (p) { return p.real; }).map(function (p) { return { start: p.start, end: p.end, length: diffDays(p.end, p.start) + 1 }; });
    var cycles = [];
    for (var i = 1; i < periods.length; i++) {
      var len = diffDays(periods[i].start, periods[i - 1].start);
      if (len >= 15 && len <= 60) cycles.push(len);
      periods[i - 1].cycle = len;
    }
    var avg = function (list) { return list.length ? Math.round(list.reduce(function (a, b) { return a + b; }, 0) / list.length) : 0; };
    var recent = cycles.slice(-6);
    var cycleLength = avg(recent) || +cfg.cycleLength || 28;
    var periodLength = avg(periods.slice(-6).map(function (p) { return p.length; })) || +cfg.periodLength || 5;
    var last = periods.length ? periods[periods.length - 1] : null;
    var out = { periods: periods.slice().reverse(), cycleLength: cycleLength, periodLength: periodLength, fromHistory: recent.length > 0,
      variation: recent.length > 1 ? Math.max.apply(null, recent) - Math.min.apply(null, recent) : null,
      last: last, cycleDay: null, inPeriod: false, nextStart: '', daysUntil: null, late: 0, ovulation: '', fertileStart: '', fertileEnd: '', predicted: [] };
    if (!last) return out;
    out.cycleDay = diffDays(today, last.start) + 1;
    out.inPeriod = today >= last.start && diffDays(today, last.end) <= 1 && out.cycleDay <= periodLength + 3;
    var next = addDays(last.start, cycleLength);
    if (next < today) out.late = diffDays(today, next);
    out.nextStart = next;
    out.daysUntil = diffDays(next, today);
    out.ovulation = addDays(next, -14);
    out.fertileStart = addDays(out.ovulation, -5);
    out.fertileEnd = addDays(out.ovulation, 1);
    // The next three predicted periods, for the calendar.
    for (var c = 0; c < 3; c++) {
      var s = addDays(last.start, cycleLength * (c + 1));
      if (c === 0 && out.late) continue;
      out.predicted.push({ start: s, end: addDays(s, periodLength - 1), ovulation: addDays(s, -14), fertileStart: addDays(s, -19), fertileEnd: addDays(s, -13) });
    }
    return out;
  }

  // ---------- Rewards: perfect days and weeks (4.0) ----------
  function rewardSettings(settings) {
    var r = (settings && settings.rewards) || {};
    return { day: r.day || {}, week: r.week || {}, yearTargets: r.yearTargets || {} };
  }
  function weekStart(date, weekStartsOn) {
    var d = date, ws = +weekStartsOn || 0;
    for (var i = 0; i < 7 && weekday(d) !== ws; i++) d = addDays(d, -1);
    return d;
  }
  function plannedOn(todos, date) {
    return (todos || []).filter(function (t) { return live(t) && (t.plannedFor === date || t.postponedOn === date); });
  }
  /** Checks one day against your perfect-day rules. Rules that can't apply (no health goals yet) are left out, not failed. */
  function evaluateDay(data, settings, date, tz) {
    var cfg = rewardSettings(settings).day, criteria = [];
    if (+cfg.todoPct > 0) {
      var planned = plannedOn(data.todos, date);
      var finished = planned.filter(function (t) { return t.done && localDate(t.doneAt, tz) === date; }).length;
      var pct = planned.length ? Math.round(finished / planned.length * 100) : 0;
      criteria.push({ key: 'todos', label: cfg.todoPct + '% of planned to-dos done', met: planned.length > 0 && pct >= +cfg.todoPct,
        detail: planned.length ? finished + ' of ' + planned.length + ' done (' + pct + '%)' : 'Nothing was planned' });
    }
    var toLog = goalsToLog(data.healthGoals, date);
    var logMap = {};
    (data.healthLogs || []).forEach(function (l) { if (live(l) && l.date === date && l.value !== '' && l.value !== null) logMap[l.goalId] = +l.value; });
    if (cfg.healthLogged && toLog.length) {
      var logged = toLog.filter(function (g) { return logMap[g.id] !== undefined; }).length;
      criteria.push({ key: 'health', label: 'Health log filled in', met: logged === toLog.length, detail: logged + ' of ' + toLog.length + ' goals logged' });
    }
    var habits = toLog.filter(function (g) { return g.kind === 'Habit'; });
    if (cfg.habitsMet && habits.length) {
      var met = habits.filter(function (g) { return logMap[g.id] > 0; }).length;
      criteria.push({ key: 'habits', label: 'Habit goals done', met: met === habits.length, detail: met + ' of ' + habits.length + ' habits' });
    }
    if (cfg.routine === 'all' || cfg.routine === 'sections') {
      var day = routineDay(data, date);
      var want = cfg.routine === 'sections' ? (cfg.routineSectionIds || []) : null;
      var items = day.items.filter(function (x) { return !want || want.indexOf(x.item.sectionId || '') >= 0; });
      if (items.length) {
        var doneN = items.filter(function (x) { return x.done; }).length;
        criteria.push({ key: 'routine', label: want ? 'Chosen routine sections done' : 'Whole routine done', met: doneN === items.length, detail: doneN + ' of ' + items.length + ' done' });
      }
    }
    (cfg.spendLimits || []).forEach(function (lim) {
      if (!lim || !lim.categoryId) return;
      var spent = (data.spends || []).filter(function (s) { return counts(s) && isExpense(s) && s.date === date && s.categoryId === lim.categoryId; })
        .reduce(function (n, s) { return n + (+s.amount || 0); }, 0);
      var cat = (data.categories || []).filter(function (c) { return c.id === lim.categoryId; })[0];
      criteria.push({ key: 'spend_' + lim.categoryId, label: (cat ? cat.name : 'Category') + ' at most ₹' + (+lim.max || 0), met: spent <= (+lim.max || 0), detail: 'Spent ₹' + Math.round(spent) });
    });
    return { kind: 'Day', date: date, perfect: criteria.length > 0 && criteria.every(function (c) { return c.met; }), criteria: criteria };
  }
  function evaluateWeek(data, settings, start, tz) {
    var cfg = rewardSettings(settings).week, criteria = [], perfect = 0, planned = 0, finished = 0;
    for (var i = 0; i < 7; i++) {
      var d = addDays(start, i);
      if (evaluateDay(data, settings, d, tz).perfect) perfect++;
      var p = plannedOn(data.todos, d);
      planned += p.length;
      finished += p.filter(function (t) { return t.done && localDate(t.doneAt, tz) === d; }).length;
    }
    var need = +cfg.perfectDays || 0;
    if (need > 0) criteria.push({ key: 'days', label: need + ' perfect days out of 7', met: perfect >= need, detail: perfect + ' perfect days' });
    if (+cfg.todoPct > 0) {
      var pct = planned ? Math.round(finished / planned * 100) : 0;
      criteria.push({ key: 'todos', label: cfg.todoPct + '% of the week’s planned to-dos done', met: planned > 0 && pct >= +cfg.todoPct, detail: finished + ' of ' + planned + ' (' + pct + '%)' });
    }
    return { kind: 'Week', date: start, perfect: criteria.length > 0 && criteria.every(function (c) { return c.met; }), criteria: criteria, perfectDays: perfect };
  }
  // ---------- Treats ----------
  var TREAT_TABLES = [['books', 'Book'], ['movies', 'Film'], ['series', 'Series'], ['customRewardLogs', 'Custom']];
  /**
   * Every treat you logged, newest first: a book you marked read, a film or series session you watched (not ones still
   * on the read list or watchlist) or a custom reward you marked done. `at` is when it was read, watched or done; `earned` is true only when a reward from your wallet paid for it.
   */
  function treatLog(data, tz) {
    var redeemed = {}, out = [], customs = {};
    (data.customRewards || []).forEach(function (c) { customs[c.id] = c.name; });
    (data.rewards || []).forEach(function (r) { if (live(r) && r.status === 'Redeemed') redeemed[r.id] = 1; });
    TREAT_TABLES.forEach(function (t) {
      (data[t[0]] || []).forEach(function (r) {
        if (!live(r) || (t[0] === 'books' && r.status !== 'Finished') || r.status === 'Want to watch') return;
        var at = r.finishedAt || r.watchedAt || r.doneAt || '';
        var date = (t[0] === 'books' ? r.finishDate : r.date) || localDate(at || r.updatedAt || r.createdAt, tz);
        if (!date) return;
        out.push({ id: r.id, table: t[0], kind: t[1], title: r.title || (r.customRewardId ? customs[r.customRewardId] || 'Custom reward' : ''), customRewardId: r.customRewardId || '', date: date, at: at || (t[0] === 'books' ? '' : r.createdAt || ''), earned: !!(r.rewardId && redeemed[r.rewardId]) });
      });
    });
    return out.sort(function (a, b) { return a.date === b.date ? (a.at < b.at ? 1 : -1) : a.date < b.date ? 1 : -1; });
  }
  /**
   * The last n weeks, oldest first: treats taken (earned or not) next to to-dos finished, and how much of the planned
   * work got done. `verdict` is one of quiet, work-only, treats-only, more-treats or balanced.
   */
  function treatWeeks(data, settings, today, tz, n) {
    var log = treatLog(data, tz), first = weekStart(today, settings && settings.weekStartsOn !== undefined ? settings.weekStartsOn : 1), out = [];
    for (var i = (n || 8) - 1; i >= 0; i--) {
      var start = addDays(first, -7 * i), end = addDays(start, 6), planned = 0, plannedDone = 0;
      var treats = log.filter(function (x) { return x.date >= start && x.date <= end; });
      for (var j = 0; j < 7; j++) {
        var d = addDays(start, j), p = plannedOn(data.todos, d);
        planned += p.length;
        plannedDone += p.filter(function (t) { return t.done && localDate(t.doneAt, tz) === d; }).length;
      }
      var done = (data.todos || []).filter(function (t) { var dd = live(t) && t.done && localDate(t.doneAt, tz); return dd && dd >= start && dd <= end; }).length;
      var byKind = { Book: 0, Film: 0, Series: 0, Custom: 0 }, byCustom = {}, earned = 0;
      treats.forEach(function (x) { byKind[x.kind]++; if (x.earned) earned++; if (x.kind === 'Custom') byCustom[x.title] = (byCustom[x.title] || 0) + 1; });
      var n2 = treats.length;
      var verdict = !n2 && !done ? 'quiet' : !n2 ? 'work-only' : !done ? 'treats-only' : n2 > done ? 'more-treats' : 'balanced';
      out.push({ start: start, end: end, treats: n2, earned: earned, unearned: n2 - earned, byKind: byKind, byCustom: byCustom, done: done, planned: planned, plannedDone: plannedDone,
        pct: planned ? Math.round(plannedDone / planned * 100) : null, verdict: verdict, items: treats });
    }
    return out;
  }
  /** Perfect days in a row, from the stored evaluations, ending yesterday (or today once today is perfect). */
  function perfectStreak(evaluations, today, todayPerfect) {
    var map = {};
    (evaluations || []).forEach(function (e) { if (e.kind === 'Day') map[e.date] = e.perfect; });
    var n = todayPerfect ? 1 : 0;
    for (var d = addDays(today, -1); map[d]; d = addDays(d, -1)) n++;
    return n;
  }

  // ---------- Money ----------
  /** Ignored entries stay in the sheet but are never counted. */
  function counts(s) { return live(s) && s.status !== 'Ignored'; }
  /** The longest matching pattern wins, so "swiggy instamart" beats "swiggy". Patterns match the payee, UPI ID or message. */
  function matchRule(rules, merchant, raw) {
    var hay = ((merchant || '') + ' ' + (raw || '')).toLowerCase(), best = null;
    (rules || []).forEach(function (r) {
      var p = String(r.pattern || '').toLowerCase().trim();
      if (live(r) && p && r.categoryId && hay.indexOf(p) >= 0 && (!best || p.length > best.pattern.length)) best = r;
    });
    return best;
  }
  /** Totals by category between two dates (inclusive), transfers and ignored entries left out. */
  function periodTotals(data, from, to) {
    var cats = {}, by = {}, total = 0, invested = 0;
    (data.categories || []).forEach(function (c) { cats[c.id] = c.name; });
    (data.spends || []).forEach(function (s) {
      if (!counts(s) || !isExpense(s) || s.categoryId === TRANSFERS || !s.date || s.date < from || s.date > to) return;
      if (isInvestment(s)) { invested += +s.amount || 0; return; }
      var k = s.categoryId || 'none';
      by[k] = by[k] || { categoryId: k, name: s.categoryId ? cats[k] || 'Other' : 'Uncategorized', amount: 0 };
      by[k].amount += +s.amount || 0;
      total += +s.amount || 0;
    });
    return { total: total, invested: invested, byCategory: Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) { return b.amount - a.amount; }) };
  }
  /** Month totals for the last n months, oldest first, for the trend chart. */
  function monthTrend(data, today, n) {
    var out = [];
    for (var i = (n || 6) - 1; i >= 0; i--) {
      var m = addMonths(today.slice(0, 7) + '-01', -i).slice(0, 7);
      var t = periodTotals(data, m + '-01', m + '-31');
      out.push({ key: m, label: m.slice(5) + '/' + m.slice(2, 4), Spent: Math.round(t.total), Invested: Math.round(t.invested) });
    }
    return out;
  }
  var WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  /**
   * Money between two dates (inclusive): what went out, came in and was invested, each day, categories, payees, the biggest
   * expense and spending by weekday. Days after `today` don't count towards the daily average or no-spend days.
   */
  function moneyRange(data, from, to, today) {
    var cats = {}, byCat = {}, byDay = {}, invByDay = {}, payees = {}, byWeekday = [0, 0, 0, 0, 0, 0, 0];
    var spent = 0, income = 0, invested = 0, count = 0, biggest = null;
    (data.categories || []).forEach(function (c) { cats[c.id] = c.name; });
    (data.spends || []).forEach(function (s) {
      if (!counts(s) || !s.date || s.date < from || s.date > to) return;
      var a = +s.amount || 0;
      if (s.type === 'Income') { income += a; return; }
      if (s.categoryId === TRANSFERS) return;
      if (isInvestment(s)) { invested += a; invByDay[s.date] = (invByDay[s.date] || 0) + a; return; }
      spent += a;
      count++;
      byDay[s.date] = (byDay[s.date] || 0) + a;
      byWeekday[weekday(s.date)] += a;
      var k = s.categoryId || 'none';
      byCat[k] = byCat[k] || { categoryId: k, name: s.categoryId ? cats[k] || 'Other' : 'No category', amount: 0 };
      byCat[k].amount += a;
      var name = String(s.merchant || '').trim(), pk = name.toLowerCase();
      if (pk) { payees[pk] = payees[pk] || { name: name, amount: 0, count: 0 }; payees[pk].amount += a; payees[pk].count++; }
      if (!biggest || a > (+biggest.amount || 0)) biggest = s;
    });
    var end = today && today < to ? today : to, span = diffDays(to, from) + 1, days = [], elapsed = 0, noSpend = 0;
    for (var d = from; d <= to; d = addDays(d, 1)) {
      days.push({ key: d, label: span <= 7 ? WEEKDAY_SHORT[weekday(d)] : String(+d.slice(8, 10)), Spent: Math.round(byDay[d] || 0), Invested: Math.round(invByDay[d] || 0) });
      if (d <= end) { elapsed++; if (!byDay[d]) noSpend++; }
    }
    var desc = function (a, b) { return b.amount - a.amount; };
    return {
      from: from, to: to, spent: spent, income: income, invested: invested, count: count, days: days, elapsed: elapsed, noSpendDays: noSpend,
      dailyAverage: elapsed ? spent / elapsed : 0, biggest: biggest,
      byCategory: Object.keys(byCat).map(function (k) { return byCat[k]; }).sort(desc),
      topPayees: Object.keys(payees).map(function (k) { return payees[k]; }).sort(function (a, b) { return b.count - a.count || b.amount - a.amount; }).slice(0, 5),
      byWeekday: byWeekday.map(function (amount, i) { return { day: WEEKDAY_SHORT[i], amount: amount }; })
    };
  }
  var KEYWORDS = [
    ['cat_spend_investments', /zerodha|groww|\bsip\b|mutual ?fund|\bmf\b|upstox|\bnps\b|\bppf\b|kuvera|smallcase|indmoney|paytm ?money|\betf\b|clearing corp|nsccl|\biccl\b|bse ?star|angel ?one|\bdhan\b|recurring deposit|fixed deposit/i],
    ['cat_spend_food', /swiggy|zomato|restaurant|cafe|coffee|\bchai\b|\btea\b|\bpaan\b|juice|biryani|starbucks|domino|pizza|kfc|mcdonald|bakery|sweets|hotel|hospitality|eats/i],
    ['cat_spend_groceries', /bigbasket|blinkit|zepto|dmart|grocer|instamart|supermarket|fresh|mart\b/i],
    ['cat_spend_shopping', /amazon|flipkart|myntra|ajio|meesho|nykaa|tata ?cliq|decathlon|ikea/i],
    ['cat_spend_travel', /uber|\bola\b|rapido|irctc|redbus|metro|petrol|fuel|fastag|indigo|air ?india|makemytrip|\bhpcl\b|\biocl\b|\bbpcl\b/i],
    ['cat_spend_bills', /airtel|\bjio\b|vodafone|electricity|bescom|tneb|tangedco|broadband|insurance|\brent\b|\bemi\b|recharge/i],
    ['cat_spend_health', /apollo|pharm|hospital\b|clinic|medplus|\b1mg\b|netmeds|diagnostic/i],
    ['cat_spend_entertainment', /netflix|hotstar|spotify|bookmyshow|\bpvr\b|inox|prime ?video|youtube/i]
  ];
  /** Your own past choices win; then well-known names; otherwise blank, waiting for you. */
  function guessCategory(merchant, raw, spends) {
    var name = (merchant || '').toLowerCase().trim();
    if (name) {
      var list = spends || [];
      for (var i = list.length - 1; i >= 0; i--) {
        var s = list[i];
        if (live(s) && s.status === 'Confirmed' && s.categoryId && (s.merchant || '').toLowerCase().trim() === name) return s.categoryId;
      }
    }
    var hay = name || (raw || '');
    for (var k = 0; k < KEYWORDS.length; k++) if (KEYWORDS[k][1].test(hay)) return KEYWORDS[k][0];
    return '';
  }
  function budgetFor(settings, month) {
    var map = (settings && settings.budgets) || {}, best = '';
    Object.keys(map).forEach(function (k) { if (k <= month && k > best) best = k; });
    var b = best ? map[best] : null;
    return { total: b ? +b.total || 0 : 0, categories: (b && b.categories) || {}, fromMonth: best };
  }
  /** Transfers are listed but never counted as spending. */
  function buildMoney(data, opts) {
    var month = opts.month || opts.today.slice(0, 7), today = opts.today;
    var cats = {};
    (data.categories || []).forEach(function (c) { cats[c.id] = c; });
    var entries = (data.spends || []).filter(function (s) { return counts(s) && (s.date || '').slice(0, 7) === month; });
    var list = entries.filter(isExpense);
    var counted = list.filter(function (s) { return s.categoryId !== TRANSFERS && !isInvestment(s); });
    var investedRows = list.filter(isInvestment);
    var accounts = {};
    (data.accounts || []).forEach(function (a) { accounts[a.id] = a.name; });
    var byMethod = {}, byAccount = {};
    var budget = budgetFor(opts.settings, month);
    var byCat = {}, byDay = {}, investedByDay = {}, spent = 0;
    investedRows.forEach(function (s) { investedByDay[s.date] = (investedByDay[s.date] || 0) + (+s.amount || 0); });
    counted.forEach(function (s) {
      var a = +s.amount || 0, k = s.categoryId || 'none';
      spent += a;
      byDay[s.date] = (byDay[s.date] || 0) + a;
      byCat[k] = byCat[k] || { categoryId: k, name: s.categoryId ? (cats[k] ? cats[k].name : 'Other') : 'No category yet', amount: 0, limit: +budget.categories[k] || 0 };
      byCat[k].amount += a;
      var mk = s.method || 'Not set', ak = s.accountId || 'none';
      byMethod[mk] = (byMethod[mk] || 0) + a;
      byAccount[ak] = byAccount[ak] || { accountId: ak, name: s.accountId ? accounts[ak] || 'Removed account' : 'Not set', amount: 0 };
      byAccount[ak].amount += a;
    });
    var income = entries.filter(function (s) { return s.type === 'Income'; }).reduce(function (n, s) { return n + (+s.amount || 0); }, 0);
    Object.keys(budget.categories).forEach(function (k) {
      if (k !== INVESTMENTS && !byCat[k] && +budget.categories[k] && cats[k]) byCat[k] = { categoryId: k, name: cats[k].name, amount: 0, limit: +budget.categories[k] };
    });
    var y = +month.slice(0, 4), m = +month.slice(5, 7), total = daysInMonth(y, m), current = today.slice(0, 7) === month;
    var elapsed = current ? +today.slice(8, 10) : (month < today.slice(0, 7) ? total : 0), left = budget.total - spent;
    var days = [];
    for (var d = 1; d <= total; d++) { var key = month + '-' + pad(d); days.push({ key: key, label: String(d), Spent: Math.round(byDay[key] || 0), Invested: Math.round(investedByDay[key] || 0) }); }
    return {
      month: month, budget: budget.total, spent: spent, invested: investedRows.reduce(function (n, s) { return n + (+s.amount || 0); }, 0), income: income, net: income - spent, left: left,
      byMethod: Object.keys(byMethod).map(function (k) { return { method: k, amount: byMethod[k] }; }).sort(function (a, b) { return b.amount - a.amount; }),
      byAccount: Object.keys(byAccount).map(function (k) { return byAccount[k]; }).sort(function (a, b) { return b.amount - a.amount; }),
      activeDays: Object.keys(byDay).length, spentToday: current ? byDay[today] || 0 : 0,
      dailyAverage: elapsed ? spent / elapsed : 0,
      safePerDay: current ? Math.max(0, left) / Math.max(1, total - elapsed + 1) : 0,
      byCategory: Object.keys(byCat).map(function (k) { return byCat[k]; }).sort(function (a, b) { return b.amount - a.amount; }),
      days: days,
      refundable: list.filter(function (s) { return s.refundFrom; }).reduce(function (n, s) { return n + (+s.amount || 0); }, 0),
      transfers: list.filter(function (s) { return s.categoryId === TRANSFERS; }).reduce(function (n, s) { return n + (+s.amount || 0); }, 0)
    };
  }
  /** Rows written before income existed have no type: they are expenses. */
  function isExpense(s) { return s.type !== 'Income'; }
  /** One day's money: what went out (transfers aside) and what came in. */
  function moneyDay(spends, date) {
    var entries = (spends || []).filter(function (s) { return live(s) && s.date === date; }).sort(function (a, b) { return a.createdAt < b.createdAt ? -1 : 1; });
    var spent = 0, income = 0, invested = 0;
    entries.forEach(function (s) {
      if (s.status === 'Ignored') return;
      if (s.type === 'Income') income += +s.amount || 0;
      else if (isInvestment(s)) invested += +s.amount || 0;
      else if (s.categoryId !== TRANSFERS) spent += +s.amount || 0;
    });
    return { entries: entries, spent: spent, income: income, invested: invested };
  }
  /** Money others owe you back, grouped by who. Names match without regard to case. */
  function refunds(spends) {
    var groups = {}, total = 0;
    (spends || []).forEach(function (s) {
      if (!live(s) || !s.refundFrom || s.refundStatus === 'Received' || s.type === 'Income') return;
      var k = s.refundFrom.trim().toLowerCase();
      groups[k] = groups[k] || { name: s.refundFrom.trim(), total: 0, ids: [] };
      groups[k].total += +s.amount || 0;
      groups[k].ids.push(s.id);
      total += +s.amount || 0;
    });
    return { total: total, people: Object.keys(groups).map(function (k) { return groups[k]; }).sort(function (a, b) { return b.total - a.total; }) };
  }
  // ---------- Bank alerts from Gmail (bank emails, or bank SMS forwarded to email) ----------
  var BANKS = [['ICICI', /icici/i], ['SBI', /\bsbi|state bank/i], ['Axis', /axis/i], ['Kotak', /kotak/i], ['HDFC', /hdfc/i], ['HSBC', /hsbc/i],
    ['IDFC', /idfc/i], ['Yes Bank', /yesbnk|yes bank/i], ['IndusInd', /indus/i], ['Google Pay', /google ?pay|gpay/i], ['PhonePe', /phonepe/i],
    ['Paytm', /paytm/i], ['Amazon Pay', /amazon ?pay/i], ['CRED', /\bcred\b/i]];
  var UPI_APPS = { 'Google Pay': 1, PhonePe: 1, Paytm: 1, 'Amazon Pay': 1, CRED: 1 };
  /** Never a payment, whatever else the message says. */
  var NEVER = /\botp\b|one.time password|verification code|use code \d+|could not be (completed|processed)|\bfailed\b|declined|unsuccessful|has requested|collect request|request(ed)? money/i;
  /** Reminders and statements: money is mentioned but nothing moved. */
  var NOT_MOVED = /statement (is|for)|e-?statement|payment (is )?due|minimum (amount )?due|due date|bill (is )?generated|total amount due|pre-?approved|\boffer\b/i;
  var MONEY = /(?:INR|Rs\.?|₹)\s*([\d,]+(?:\.\d{1,2})?)/gi;
  var MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  function cleanText(s) {
    return String(s || '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/&#8377;|&#x20b9;/gi, '₹');
  }
  function tidyName(s) {
    var v = String(s || '').replace(/\s+/g, ' ').replace(/^(m\/s|vpa|upi[-:\s]*|the)\s+/i, '').replace(/[.,;:\-\s]+$/, '').trim();
    if (/^[\d\sxX*]+$/.test(v) || v.length < 2) return '';
    return v.length > 60 ? v.slice(0, 60).trim() : v;
  }
  /** "05-Dec-26", "05/12/26", "05-12-2026", "Dec 05, 2026" → YYYY-MM-DD (or '' if none). */
  function smsDate(text) {
    var m = text.match(/\b(\d{1,2})[-\/ ]?([A-Za-z]{3})[-\/ ,]*(\d{2,4})\b/), y, mo, d;
    if (m && MONTHS[m[2].toLowerCase()]) { d = +m[1]; mo = MONTHS[m[2].toLowerCase()]; y = +m[3]; }
    else if ((m = text.match(/\b(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})\b/))) { d = +m[1]; mo = +m[2]; y = +m[3]; }
    else if ((m = text.match(/\b([A-Za-z]{3})[a-z]* (\d{1,2}),? (\d{4})\b/)) && MONTHS[m[1].toLowerCase()]) { mo = MONTHS[m[1].toLowerCase()]; d = +m[2]; y = +m[3]; }
    else return '';
    if (y < 100) y += 2000;
    if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return '';
    return y + '-' + (mo < 10 ? '0' : '') + mo + '-' + (d < 10 ? '0' : '') + d;
  }
  /**
   * Reads one bank alert: an email from the bank, or a bank SMS forwarded to email ("From: JD-KOTAKD-S ..."). Returns null when
   * it is not money moving (OTPs, failed payments, statements). Otherwise: amount, type (Expense or Income), merchant, method,
   * bank, last4 of your card or account, accountType, date from the message (or ''), ref (UPI / IMPS reference, to spot the same
   * alert twice), toAccount (digits of the account credited when the bank names one, e.g. a transfer to yourself) and
   * confident (amount, direction and payee all found).
   */
  function parseBankEmail(subject, body, from) {
    var raw = cleanText(body);
    var head = raw.match(/^\s*From:\s*([A-Z0-9]{2}-[A-Z0-9]{3,10}(?:-[A-Z])?)\s*$/m);
    var text = raw.split(/\n\s*Received At:|\n_{5,}|You are receiving this email/)[0].replace(/^\s*From:.*$/m, ' ');
    text = ((head ? '' : (subject || '') + ' . ') + text).replace(/\s+/g, ' ').trim();
    if (!text || NEVER.test(text)) return null;
    var debit = /\b(debited|spent|paid|sent|purchase|withdrawn|used (at|for|on)|payment of|charged|transaction of|txn of|deducted)\b/i.test(text);
    var credit = /\b(credited|received|deposited|refund(ed)?|reversed|reversal)\b/i.test(text);
    if ((!debit && !credit) || (NOT_MOVED.test(text) && !/debited|credited|spent|sent|received|used at/i.test(text))) return null;
    // "Acct XX715 debited ... & Acct XX983 credited" is still your expense: it is the payee who was credited.
    var type = debit ? 'Expense' : 'Income';
    var amount = 0, m;
    MONEY.lastIndex = 0;
    while ((m = MONEY.exec(text))) {
      if (/avl|available|balance|\bbal\b|limit|due/i.test(text.slice(Math.max(0, m.index - 25), m.index))) continue;
      amount = +m[1].replace(/,/g, '');
      if (amount > 0) break;
    }
    if (!(amount > 0)) return null;
    // The SMS sender code or the email sender says which bank; the text can mention others (a payee's UPI ID such as name@okicici).
    var who = head ? head[1] : String(from || ''), bank = '';
    for (var i = 0; i < BANKS.length && !bank; i++) if (BANKS[i][1].test(who)) bank = BANKS[i][0];
    for (var j = 0; j < BANKS.length && !bank; j++) if (BANKS[j][1].test(text.replace(/[\w.\-]+@[\w.]+/g, ' '))) bank = BANKS[j][0];
    var card = /credit card|debit card|\bcard\b/i.test(text);
    var method = card ? 'Card' : /\bupi\b|\bvpa\b|@[a-z]{2,}\b/i.test(text) || UPI_APPS[bank] ? 'UPI' : /neft|imps|rtgs|net ?banking|netbanking/i.test(text) ? 'Net banking' : /\batm\b|cash withdrawal/i.test(text) ? 'Cash' : 'Other';
    var acct = text.match(/(?:card|a\/c|acct|account|\bac)\s*(?:no\.?|number)?\s*(?:ending(?: in| with)?)?\s*[:\-]?\s*[xX*•.]+\s?(\d{3,6})\b/i) ||
      text.match(/(?:card|a\/c|acct|account|\bac)\s*(?:no\.?|number)?\s*ending(?: in| with)?\s*(\d{4})\b/i) || text.match(/\b[xX*]{2,}(\d{3,6})\b/);
    var last4 = acct ? acct[1].slice(-4) : '';
    var to = text.match(/&\s*(?:a\/c|acct|account)\s*[xX*]+(\d{3,6})\s+(?:is\s+|has been\s+)?credited/i);
    var refM = text.match(/(?:UPI ref(?:erence)?(?: no\.?)?|UPI|IMPS|NEFT|RTGS|Ref(?:erence)?(?: no\.?)?|txn id|transaction id)\s*[:.#]?\s*(\d{6,})/i);
    var merchant = '', pats = type === 'Expense' ? [
      /\bUPI\/P2[AM]\/\d+\/([^\/]+?)(?:\/|\s|$)/i,
      /;\s*([^;.&]+?)\s+credited\b/i,
      /\bInfo:?\s*([A-Za-z0-9][\w &*.'@\/-]{1,50}?)(?:\.|\s+Avl|\s+Available|$)/i,
      /\bto\s+(?:VPA\s+)?([\w.\-]+@[\w.]+)/i,
      /\b(?:used )?at\s+([A-Za-z0-9][\w &*.'-]{1,50}?)(?:\s+on\b|\s+for\b|\s+Avl|\s+via|\.|,|$)/i,
      /\bto\s+([A-Za-z][\w &.'-]{1,50}?)(?:\s+on\b|\s+Ref|\s+UPI|\s+via|\s+using|\.|,|$)/i
    ] : [
      /\bfrom\s+(?:VPA\s+)?([\w.\-]+@[\w.]+)/i,
      /\bfrom\s+([A-Za-z][\w &.'-]{1,50}?)(?:\s+in\s+your|\s+on\b|\s+Ref|\s+UPI|\s+via|\s+to\s+your|\.|,|$)/i,
      /\bby\s+([A-Za-z][\w &.'-]{1,50}?)(?:\s+on\b|\s+Ref|\.|,|$)/i,
      /\bInfo:?\s*([A-Za-z0-9][\w &*.'@\/-]{1,50}?)(?:\.|\s+Avl|$)/i
    ];
    for (var k = 0; k < pats.length && !merchant; k++) {
      var mm = text.match(pats[k]);
      if (mm) {
        var name = tidyName(mm[1]);
        if (name && !/^(your|you|a\/c|account|acct|card|bank|the|xx)\b/i.test(name) && !/^(ICICI|SBI|Axis|Kotak|HDFC|HSBC)( bank)?$/i.test(name)) merchant = name;
      }
    }
    if (!merchant && to) merchant = 'Account ••' + to[1];
    return {
      amount: Math.round(amount * 100) / 100, type: type, merchant: merchant, method: method, bank: bank, last4: last4,
      accountType: card ? 'Card' : UPI_APPS[bank] && !last4 ? 'Wallet' : method === 'Cash' ? 'Cash' : 'Bank',
      date: smsDate(text), ref: refM ? refM[1] : '', toAccount: to ? to[1] : '', confident: !!merchant
    };
  }
  /** The name an account found in an alert gets, e.g. "Kotak Bank ••6983" or "HSBC Card ••1911". */
  function accountName(p) {
    if (!p.bank && !p.last4) return '';
    if (UPI_APPS[p.bank] && !p.last4) return p.bank;
    return [p.bank || 'Bank', p.accountType === 'Card' ? 'Card' : 'Bank', p.last4 ? '••' + p.last4 : ''].join(' ').replace(/\s+/g, ' ').trim();
  }
  // ---------- Tags ----------
  /** An entry's tags as a list: "House setup, Wedding" → ['House setup', 'Wedding']. */
  function spendTags(s) {
    return String((s && s.tags) || '').split(',').map(function (t) { return t.trim(); }).filter(Boolean);
  }
  /**
   * Every tag and what it cost, across all months: total, number of entries, first and last date, a split by month and by
   * category. Only money spent counts (income, transfers and ignored entries are left out). Most recently used first.
   */
  function tagTotals(data) {
    var cats = {}, by = {};
    (data.categories || []).forEach(function (c) { cats[c.id] = c.name; });
    (data.spends || []).forEach(function (s) {
      if (!counts(s) || s.type === 'Income' || s.categoryId === TRANSFERS) return;
      var amt = +s.amount || 0;
      spendTags(s).forEach(function (t) {
        var k = t.toLowerCase();
        var g = by[k] || (by[k] = { tag: t, total: 0, count: 0, first: s.date, last: s.date, months: {}, categories: {} });
        g.total += amt; g.count++;
        if (s.date < g.first) g.first = s.date;
        if (s.date > g.last) g.last = s.date;
        var m = (s.date || '').slice(0, 7), c = s.categoryId ? cats[s.categoryId] || 'Other' : 'Uncategorized';
        g.months[m] = (g.months[m] || 0) + amt;
        g.categories[c] = (g.categories[c] || 0) + amt;
      });
    });
    var round = function (n) { return Math.round(n * 100) / 100; };
    return Object.keys(by).map(function (k) {
      var g = by[k];
      return {
        tag: g.tag, total: round(g.total), count: g.count, first: g.first, last: g.last,
        months: Object.keys(g.months).sort().map(function (m) { return { month: m, amount: round(g.months[m]) }; }),
        categories: Object.keys(g.categories).map(function (n) { return { name: n, amount: round(g.categories[n]) }; }).sort(function (a, b) { return b.amount - a.amount; })
      };
    }).sort(function (a, b) { return a.last === b.last ? b.total - a.total : a.last < b.last ? 1 : -1; });
  }
  /** Every tag used so far, for suggestions: most used first. */
  function allTags(spends) {
    var n = {}, name = {};
    (spends || []).forEach(function (s) { if (live(s)) spendTags(s).forEach(function (t) { var k = t.toLowerCase(); n[k] = (n[k] || 0) + 1; name[k] = name[k] || t; }); });
    return Object.keys(n).sort(function (a, b) { return n[b] - n[a]; }).map(function (k) { return name[k]; });
  }

  function reviewQueue(spends) {
    return (spends || []).filter(function (s) { return live(s) && s.status === 'Review'; })
      .sort(function (a, b) { return a.date === b.date ? (a.createdAt < b.createdAt ? -1 : 1) : a.date < b.date ? -1 : 1; });
  }

  // ---------- Projects ----------
  /** Behind means less done than the share of time already used, by a clear margin, or the goal date has passed. */
  function taskStage(t) { return t.stage || (t.done ? 'Done' : 'To do'); }
  /** 3.0 projects used 'Active'; it means the same as In progress. */
  function projectColumn(p) { return p.status === 'Active' ? 'In progress' : p.status || 'New'; }
  function projectStatus(project, tasks, today) {
    var mine = (tasks || []).filter(function (t) { return live(t) && t.projectId === project.id; });
    var done = mine.filter(function (t) { return t.done; }).length, total = mine.length;
    var pct = total ? Math.round(done / total * 100) : (project.status === 'Done' ? 100 : 0);
    var overdueTasks = mine.filter(function (t) { return !t.done && t.dueDate && t.dueDate < today; }).length;
    var state = 'On track';
    if (project.status === 'Done') state = 'Done';
    else if (project.status === 'On hold') state = 'On hold';
    else if (project.goalDate && project.goalDate < today) state = 'Overdue';
    else if (project.goalDate && total) {
      var start = (project.createdAt || '').slice(0, 10) || today;
      var span = Math.max(1, diffDays(project.goalDate, start)), used = Math.min(1, Math.max(0, diffDays(today, start) / span));
      if (pct + 20 < used * 100 || overdueTasks) state = 'Behind';
    } else if (overdueTasks) state = 'Behind';
    return { done: done, total: total, pct: pct, overdueTasks: overdueTasks, state: state, daysLeft: project.goalDate ? diffDays(project.goalDate, today) : null };
  }

  // ---------- Health ----------
  function goalView(latest, start, weight, date, today) {
    var goal = +weight || null;
    if (!goal) return null;
    var progress = latest !== null && start && start !== goal ? Math.max(0, Math.min(100, Math.round((start - latest) / (start - goal) * 100))) : null;
    return { weight: goal, date: date || '', toGo: latest !== null ? Math.round((latest - goal) * 10) / 10 : null, progress: progress, daysLeft: date ? diffDays(date, today) : null };
  }
  function buildHealth(data, opts) {
    var weights = (data.weightLog || []).filter(function (w) { return live(w) && +w.weight > 0; }).sort(function (a, b) { return a.date === b.date ? (a.createdAt < b.createdAt ? -1 : 1) : a.date < b.date ? -1 : 1; });
    var h = (opts.settings && opts.settings.health) || {}, date = opts.date || opts.today;
    var latest = weights.length ? +weights[weights.length - 1].weight : null;
    var start = +h.startWeight || (weights.length ? +weights[0].weight : null);
    var short = goalView(latest, start, h.goalWeight, h.goalDate, opts.today), long = goalView(latest, start, h.longGoalWeight, h.longGoalDate, opts.today);
    var items = (data.foodLog || []).filter(function (f) { return live(f) && f.date === date; });
    var day = (data.foodDays || []).filter(function (d) { return live(d) && d.date === date; })[0] || null;
    var itemCalories = items.reduce(function (n, f) { return n + (+f.calories || 0); }, 0), itemProtein = items.reduce(function (n, f) { return n + (+f.protein || 0); }, 0);
    // Totals typed in for the day win; otherwise add up any items that have numbers.
    return {
      latest: latest, start: start, short: short, long: long,
      goal: short ? short.weight : null, toGo: short ? short.toGo : null, progress: short ? short.progress : null,
      series: weights.slice(-60).map(function (w) { return { key: w.id, label: w.date.slice(5), Weight: +w.weight }; }),
      day: day,
      calories: day && day.calories !== '' ? +day.calories : itemCalories,
      protein: day && day.protein !== '' ? +day.protein : itemProtein,
      calorieTarget: +h.calorieTarget || 0, proteinTarget: +h.proteinTarget || 0
    };
  }

  /** The same affirmation all day, a different one each day. Favourites only, if you have any. */
  function dailyAffirmation(list, date) {
    var all = (list || []).filter(live);
    var favs = all.filter(function (a) { return a.favorite; });
    var pool = (favs.length ? favs : all).slice().sort(function (a, b) { return a.createdAt < b.createdAt ? -1 : 1; });
    if (!pool.length) return null;
    return pool[Math.abs(diffDays(date, '2020-01-01')) % pool.length];
  }

  // ---------- Reminders ----------
  function buildNightly(data, opts) {
    var day = routineDay(data, opts.today);
    var open = todoView(data.todos, opts.today, opts.tz).today.filter(function (t) { return !t.done; });
    return {
      todos: open.map(function (t) { return t.title; }),
      routine: day.items.filter(function (x) { return !x.done; }).map(function (x) { return x.item.name; }),
      review: reviewQueue(data.spends).length
    };
  }

  return {
    TRANSFERS: TRANSFERS, INVESTMENTS: INVESTMENTS, isInvestment: isInvestment, pad: pad, addDays: addDays, diffDays: diffDays, weekday: weekday, daysInMonth: daysInMonth, addMonths: addMonths, localDate: localDate,
    activePlan: activePlan, itemRunsOn: itemRunsOn, routineLogMap: routineLogMap, routineDay: routineDay, planStats: planStats,
    todosFor: todosFor, guessCategory: guessCategory, moneyDay: moneyDay, refunds: refunds, taskStage: taskStage, projectColumn: projectColumn, dailyAffirmation: dailyAffirmation, isExpense: isExpense, budgetFor: budgetFor, buildMoney: buildMoney, reviewQueue: reviewQueue,
    projectStatus: projectStatus, buildHealth: buildHealth, buildNightly: buildNightly,
    PRIORITY_RANK: PRIORITY_RANK, areaOf: areaOf, todoPostponed: todoPostponed, todoAge: todoAge, todoView: todoView,
    goalActiveOn: goalActiveOn, goalsToLog: goalsToLog, healthLogId: healthLogId, goalProgress: goalProgress,
    rewardSettings: rewardSettings, weekStart: weekStart, evaluateDay: evaluateDay, evaluateWeek: evaluateWeek, perfectStreak: perfectStreak,
    cycleView: cycleView, counts: counts, matchRule: matchRule, parseBankEmail: parseBankEmail, accountName: accountName, spendTags: spendTags, tagTotals: tagTotals, allTags: allTags, periodTotals: periodTotals, monthTrend: monthTrend, moneyRange: moneyRange,
    treatLog: treatLog, treatWeeks: treatWeeks
  };
})();
