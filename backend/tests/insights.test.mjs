/** Areas, money for any date range, series logs, and treats compared with to-dos. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBackend } from '../dev/fake-gas.mjs';

function fresh() {
  const b = createBackend({ accessKey: 'test-key' });
  b.setup();
  return b;
}
function ok(b, action, payload) {
  const r = b.call(action, payload);
  assert.equal(r.ok, true, `${action} failed: ${r.error && r.error.message}`);
  return r.data;
}
const json = (v) => JSON.parse(JSON.stringify(v));
const data = (b) => json(ok(b, 'bootstrap'));

test('default areas are Personal, Professional, Content Creation, Studies and Self-Learning, and can be renamed', () => {
  const b = fresh();
  const areas = data(b).areas.sort((x, y) => x.sortOrder - y.sortOrder);
  assert.deepEqual(areas.map((a) => a.name), ['Personal', 'Professional', 'Content Creation', 'Studies', 'Self-Learning']);
  ok(b, 'updateRecord', { table: 'areas', id: 'area_youtube', changes: { name: 'YouTube', color: '#123456' } });
  const a = data(b).areas.find((x) => x.id === 'area_youtube');
  assert.deepEqual([a.name, a.color], ['YouTube', '#123456']);
});

test('money for a week: totals, each day, no-spend days, payees, biggest expense; transfers and investments kept apart', () => {
  const b = fresh();
  const L = b.ctx.Logic;
  const mon = '2027-03-01';
  [[0, 300, 'Swiggy', 'cat_spend_food'], [0, 200, 'Swiggy', 'cat_spend_food'], [2, 1500, 'Amazon', 'cat_spend_shopping'], [3, 5000, 'Self', 'cat_spend_transfers'], [3, 2000, 'SIP', 'cat_spend_investments']]
    .forEach(([n, amount, merchant, categoryId]) => ok(b, 'createSpend', { amount, merchant, categoryId, date: L.addDays(mon, n) }));
  ok(b, 'createSpend', { type: 'Income', amount: 10000, merchant: 'Salary', categoryId: 'cat_income_salary', date: mon });
  const r = json(L.moneyRange(data(b), mon, L.addDays(mon, 6), L.addDays(mon, 3)));
  assert.equal(r.spent, 2000);
  assert.equal(r.income, 10000);
  assert.equal(r.invested, 2000);
  assert.equal(r.elapsed, 4, 'days after today are not counted yet');
  assert.equal(r.noSpendDays, 2);
  assert.equal(r.dailyAverage, 500);
  assert.deepEqual(r.days.map((d) => d.label), ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  assert.deepEqual(r.days.map((d) => d.Spent), [500, 0, 1500, 0, 0, 0, 0]);
  assert.deepEqual(r.topPayees[0], { name: 'Swiggy', amount: 500, count: 2 });
  assert.equal(r.biggest.merchant, 'Amazon');
  assert.deepEqual(r.byCategory.map((c) => [c.name, c.amount]), [['Shopping', 1500], ['Food & Tea', 500]]);
});

test('series: each sitting is a log with episodes; it can be a reward or an honest unearned treat', () => {
  const b = fresh();
  const s = ok(b, 'createRecord', { table: 'series', record: { title: 'The Bear', episodes: 3, where: 'Hotstar' } });
  assert.equal(s.date, ok(b, 'ping').today, 'dated today when no date is given');
  assert.equal(b.call('createRecord', { table: 'series', record: { title: 'X', episodes: 9999 } }).ok, false);
  assert.ok(data(b).rewardTypes.some((t) => t.id === 'rwt_series'));
  const used = ok(b, 'useReward', { rewardTypeId: 'rwt_series', entry: { table: 'series', record: { title: 'Severance', episodes: 2 } } });
  assert.equal(used.reward.status, 'Unearned');
  assert.equal(data(b).series.find((x) => x.title === 'Severance').rewardId, used.reward.id);
});

test('watchlist: saved films and series are not treats until watched; watching stamps the time; a reward can tick one off', () => {
  const b = fresh();
  const L = b.ctx.Logic;
  const today = ok(b, 'ping').today;
  const saved = ok(b, 'createRecord', { table: 'movies', record: { title: 'Past Lives', status: 'Want to watch' } });
  assert.deepEqual([saved.status, saved.date, saved.watchedAt], ['Want to watch', '', '']);
  const show = ok(b, 'createRecord', { table: 'series', record: { title: 'Shogun', status: 'Want to watch' } });
  assert.equal(L.treatLog(data(b), 'UTC').length, 0, 'the watchlist is not a treat');
  assert.equal(b.call('createRecord', { table: 'movies', record: { title: 'X', status: 'Maybe' } }).ok, false);

  const w = ok(b, 'updateRecord', { table: 'movies', id: saved.id, changes: { status: 'Watched' } });
  assert.equal(w.date, today);
  assert.match(w.watchedAt, /^\d{4}-\d{2}-\d{2}T/);
  const log = json(L.treatLog(data(b), 'UTC'));
  assert.deepEqual(log.map((t) => [t.title, t.at]), [['Past Lives', w.watchedAt]], 'the treat time is when it was watched');
  const back = ok(b, 'updateRecord', { table: 'movies', id: saved.id, changes: { status: 'Want to watch' } });
  assert.deepEqual([back.date, back.watchedAt], ['', ''], 'moving it back to the list clears the watch');

  const used = ok(b, 'useReward', { rewardTypeId: 'rwt_series', entry: { table: 'series', existingId: show.id, record: { title: 'Shogun', episodes: 2 } } });
  const rows = data(b).series;
  assert.equal(rows.length, 1, 'the watchlist row is ticked off, not duplicated');
  assert.deepEqual([rows[0].id, rows[0].status, rows[0].episodes, rows[0].rewardId], [show.id, 'Watched', 2, used.reward.id]);
  assert.equal(rows[0].date, today);
});

test('treats vs to-dos: each week counts treats (earned or not) next to to-dos finished', () => {
  const b = fresh();
  const L = b.ctx.Logic;
  const today = '2027-03-10'; // a Wednesday; weeks start on Monday
  const at = (d) => d + 'T14:00:00.000Z';
  const audit = (d) => ({ createdAt: at(d), updatedAt: at(d), deletedAt: '' });
  const tables = {
    rewards: [{ id: 'rwd_1', status: 'Redeemed', deletedAt: '' }, { id: 'rwd_2', status: 'Unearned', deletedAt: '' }],
    movies: [{ id: 'mov_1', title: 'Dune', date: '2027-03-08', rewardId: 'rwd_1', ...audit('2027-03-08') }],
    series: [{ id: 'ser_1', title: 'The Bear', date: '2027-03-09', rewardId: '', ...audit('2027-03-09') }, { id: 'ser_2', title: 'The Bear', date: '2027-03-01', rewardId: '', ...audit('2027-03-01') }],
    customRewards: [{ id: 'crw_coffee', name: 'Coffee date', deletedAt: '' }],
    customRewardLogs: [{ id: 'crl_1', customRewardId: 'crw_coffee', date: '2027-03-10', doneAt: at('2027-03-10'), rewardId: 'rwd_2', ...audit('2027-03-10') }],
    books: [{ id: 'book_1', title: 'Someday', status: 'Want to read', startDate: '', ...audit('2027-03-09') }, { id: 'book_2', title: 'Atomic Habits', status: 'Reading', startDate: '2027-03-02', ...audit('2027-03-02') },
      { id: 'book_3', title: 'Deep Work', status: 'Finished', startDate: '2027-02-20', finishDate: '2027-03-03', finishedAt: at('2027-03-03'), ...audit('2027-02-20') }],
    todos: [
      { id: 't1', plannedFor: '2027-03-09', done: true, doneAt: at('2027-03-09'), ...audit('2027-03-09') },
      { id: 't2', plannedFor: '2027-03-09', done: false, doneAt: '', ...audit('2027-03-09') },
      { id: 't3', plannedFor: '2027-03-03', done: true, doneAt: at('2027-03-03'), ...audit('2027-03-03') },
      { id: 't4', plannedFor: '', done: true, doneAt: at('2027-03-04'), ...audit('2027-03-04') },
      { id: 't5', plannedFor: '', done: true, doneAt: at('2027-03-05'), ...audit('2027-03-05') }
    ]
  };
  const log = json(L.treatLog(tables, 'UTC'));
  assert.deepEqual(log.map((t) => t.id), ['crl_1', 'ser_1', 'mov_1', 'book_3', 'ser_2'], 'newest first; a book counts on the day it was read, not while reading');
  assert.deepEqual(log.filter((t) => t.earned).map((t) => t.id), ['mov_1'], 'only a redeemed wallet reward makes a treat earned');
  const [lastWeek, thisWeek] = json(L.treatWeeks(tables, { weekStartsOn: 1 }, today, 'UTC', 2));
  assert.equal(thisWeek.start, '2027-03-08');
  assert.deepEqual([thisWeek.treats, thisWeek.earned, thisWeek.unearned, thisWeek.done, thisWeek.planned, thisWeek.pct], [3, 1, 2, 1, 2, 50]);
  assert.deepEqual(thisWeek.byKind, { Book: 0, Film: 1, Series: 1, Custom: 1 });
  assert.deepEqual(thisWeek.byCustom, { 'Coffee date': 1 });
  assert.equal(log[0].title, 'Coffee date');
  assert.equal(thisWeek.verdict, 'more-treats');
  assert.deepEqual([lastWeek.treats, lastWeek.done, lastWeek.verdict], [2, 3, 'balanced']);
});

test('books: a read list; marking one read stamps the day and time and makes it a treat; a reward can tick one off', () => {
  const b = fresh();
  const L = b.ctx.Logic;
  const today = ok(b, 'ping').today;
  const tz = data(b).settings.timezone;
  const later = ok(b, 'createRecord', { table: 'books', record: { title: 'Deep Work' } });
  assert.equal(later.status, 'Want to read');
  const other = ok(b, 'createRecord', { table: 'books', record: { title: 'Range', status: 'Reading' } });
  assert.equal(json(L.treatLog(data(b), tz)).length, 0, 'books on the list, or being read, are not treats yet');
  const read = ok(b, 'updateRecord', { table: 'books', id: later.id, changes: { status: 'Finished' } });
  assert.equal(read.finishDate, today);
  assert.match(read.finishedAt, /^\d{4}-\d{2}-\d{2}T/);
  let log = json(L.treatLog(data(b), tz));
  assert.deepEqual(log.map((t) => [t.title, t.kind, t.date]), [['Deep Work', 'Book', today]]);
  const back = ok(b, 'updateRecord', { table: 'books', id: later.id, changes: { status: 'Want to read' } });
  assert.deepEqual([back.finishDate, back.finishedAt], ['', '']);
  const res = ok(b, 'useReward', { rewardTypeId: 'rwt_book', entry: { table: 'books', record: { title: 'Range', notes: '' }, existingId: other.id } });
  assert.equal(res.entry.id, other.id, 'the listed book is marked read, not added again');
  assert.equal(res.entry.status, 'Finished');
  assert.equal(res.entry.finishDate, today);
  const direct = ok(b, 'createRecord', { table: 'books', record: { title: 'Dune', status: 'Finished' } });
  assert.equal(direct.finishDate, today, 'a book logged as read today is dated today');
  log = json(L.treatLog(data(b), tz));
  assert.deepEqual(log.map((t) => t.title).sort(), ['Dune', 'Range']);
});

test('custom rewards: coffee and parlour to start, your own added, done once a day with the time it was done', () => {
  const b = fresh();
  const L = b.ctx.Logic;
  const today = ok(b, 'ping').today;
  let d = data(b);
  assert.deepEqual(d.customRewards.map((c) => c.name), ['Coffee date', 'Parlour visit']);
  assert.ok(!d.rewardTypes.some((t) => t.id === 'rwt_coffee'), 'coffee is a custom reward now, not a reward type');
  const spa = ok(b, 'createRecord', { table: 'customRewards', record: { name: 'Spa' } });
  const first = ok(b, 'createRecord', { table: 'customRewardLogs', record: { customRewardId: spa.id } });
  assert.equal(first.date, today);
  assert.match(first.doneAt, /^\d{4}-\d{2}-\d{2}T/);
  const again = ok(b, 'createRecord', { table: 'customRewardLogs', record: { customRewardId: spa.id } });
  assert.equal(again.id, first.id, 'ticking it twice on one day keeps one entry');
  ok(b, 'createRecord', { table: 'customRewardLogs', record: { customRewardId: 'crw_parlour', date: L.addDays(today, -1) } });
  assert.equal(b.call('createRecord', { table: 'customRewardLogs', record: { customRewardId: 'crw_nope' } }).ok, false);
  d = data(b);
  assert.equal(d.customRewardLogs.length, 2);
  const log = json(L.treatLog(d, 'UTC'));
  assert.deepEqual(log.map((t) => [t.kind, t.title]), [['Custom', 'Spa'], ['Custom', 'Parlour visit']]);
  ok(b, 'deleteRecord', { table: 'customRewardLogs', id: first.id });
  assert.equal(L.treatLog(data(b), 'UTC').length, 1, 'unticking removes the treat');
});

test('an older sheet: setup archives the old coffee reward type', () => {
  const b = fresh();
  ok(b, 'updateRecord', { table: 'rewardTypes', id: 'rwt_custom', changes: { name: 'Custom reward' } });
  b.ctx.Db.insert('Reward_Types', { id: 'rwt_coffee', name: 'Solo coffee date', earnedBy: 'Day', sortOrder: 9, archived: false, createdAt: '', updatedAt: '', deletedAt: '' });
  b.setup();
  const t = data(b).rewardTypes.find((x) => x.id === 'rwt_coffee');
  assert.equal(t.archived, true);
});
