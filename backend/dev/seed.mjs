/**
 * Fills the LOCAL emulated sheet (.dev-data/) with sample data for trying out the app.
 * It goes through the real API and can never touch your Google spreadsheet.
 */
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { createBackend } from './fake-gas.mjs';

const statePath = join(process.cwd(), '.dev-data', 'sheets.json');
rmSync(statePath, { force: true });
const b = createBackend({ statePath, accessKey: process.env.DEV_ACCESS_KEY || 'dev-key' });
b.setup();
function ok(action, payload) {
  const r = b.call(action, payload);
  if (!r.ok) throw new Error(action + ': ' + r.error.message);
  return r.data;
}
const L = b.ctx.Logic;
const today = ok('ping').today;
const day = (n) => L.addDays(today, n);
const monthStart = today.slice(0, 8) + '01';

const plan = ok('createRoutinePlan', { name: 'This month', startDate: monthStart });
[['Wake up by 6', '06:00'], ['Drink water', '06:15'], ['Walk 30 minutes', '06:30'], ['Stretch', '07:00'], ['Read 10 pages', '21:00'], ['Plan tomorrow', '22:00']]
  .forEach(([name, time]) => ok('createRoutineItem', { planId: plan.id, name, time }));
ok('createRoutineItem', { planId: plan.id, name: 'Temple visit', days: [2, 4], time: '18:00' });
ok('createRoutineItem', { planId: plan.id, name: 'Weekly review', days: [0], time: '19:00' });
const next = ok('createRoutinePlan', { name: 'Next month', startDate: L.addMonths(monthStart, 1), copyFromPlanId: plan.id });
const items = ok('bootstrap').routineItems.filter((i) => i.planId === plan.id);
let seed = 7;
const rnd = (n) => { seed = (seed * 9301 + 49297) % 233280; return Math.floor(seed / 233280 * n); };
for (let d = monthStart; d < today; d = L.addDays(d, 1)) {
  items.forEach((i) => { if (L.itemRunsOn(i, d) && rnd(100) < 78) ok('logRoutine', { itemId: i.id, date: d }); });
}
items.slice(0, 2).forEach((i) => ok('logRoutine', { itemId: i.id, date: today }));

[['Call the bank about the locker', 'Personal', day(-2)], ['Book eye check-up', 'Personal', today], ['Buy a birthday gift for Amma', 'Personal', today],
 ['Fix the flaky login test', 'Technical', day(-1)], ['Review the API design doc', 'Technical', today], ['Upgrade Node on the build server', 'Technical', today]]
  .forEach(([title, list, date], i) => ok('createTodo', { title, list, date, plannedFor: i % 3 ? today : '' }));
[['Script the channel trailer', 'area_youtube', 'High'], ['Edit vlog #12', 'area_youtube', ''], ['Read two papers on RAG evaluation', 'area_studies', 'Medium'], ['Draft thesis chapter 2 outline', 'area_studies', 'High'], ['Finish the Rust ownership chapter', 'area_learning', 'Low']]
  .forEach(([title, areaId, priority]) => ok('createTodo', { title, areaId, priority }));
const done = ok('createTodo', { title: 'Pay electricity bill', list: 'Personal' });
ok('setTodoDone', { id: done.id, done: true });

ok('createGoal', { title: 'Lose 6 kg', horizon: 'Short', targetDate: day(90), progress: 30 });
ok('createGoal', { title: 'Finish the GCP ML certification', horizon: 'Short', targetDate: day(60), progress: 45 });
ok('createGoal', { title: 'Build a six-month emergency fund', horizon: 'Long', targetDate: day(365), progress: 20 });
ok('createGoal', { title: 'Lead an applied AI team', horizon: 'Long' });

ok('createBuyItem', { name: 'Noise-cancelling headphones', price: 24990, priority: 'High', link: 'https://example.com/headphones' });
ok('createBuyItem', { name: 'Standing desk', price: 18500, priority: 'Medium' });
ok('createBuyItem', { name: 'Running shoes', price: 6500, priority: 'Low' });

ok('updateSettings', { values: { budgets: { [today.slice(0, 7)]: { total: 40000, categories: { cat_spend_food: 8000, cat_spend_shopping: 6000, cat_spend_travel: 3000 } } }, health: { startWeight: 78, goalWeight: 72, goalDate: day(90), calorieTarget: 1800, proteinTarget: 90 } } });
[[-6, 1899, 'Amazon', 'cat_spend_shopping', 'Card'], [-5, 320, 'Swiggy', 'cat_spend_food', 'UPI'], [-5, 450, 'Uber', 'cat_spend_travel', 'UPI'], [-3, 780, 'Corner store', 'cat_spend_groceries', 'UPI'],
 [-2, 640, 'New Bakery Hub', 'cat_spend_food', 'UPI'], [-1, 1200, 'Apollo Pharmacy', 'cat_spend_health', 'Card'], [-1, 120, 'Auto fare', 'cat_spend_travel', 'Cash'], [0, 260, 'Zomato', 'cat_spend_food', 'UPI']]
  .forEach(([n, amount, merchant, categoryId, method]) => ok('createSpend', { amount, merchant, categoryId, method, date: day(n) }));
ok('createSpend', { type: 'Income', amount: 85000, merchant: 'Salary', categoryId: 'cat_income_salary', date: day(-3) });

const site = ok('createProject', { name: 'Portfolio website', description: 'Personal site with case studies', goalDate: day(25) });
[['Pick a design', -4, true], ['Write the about page', -1, false], ['Build the case-study pages', 10, false], ['Deploy', 20, false]]
  .forEach(([title, n, isDone]) => { const t = ok('createProjectTask', { projectId: site.id, title, dueDate: day(n) }); if (isDone) ok('setProjectTaskStage', { id: t.id, stage: 'Done' }); });
const bot = ok('createProject', { name: 'Expense tracker bot', goalDate: day(60) });
ok('createProjectTask', { projectId: bot.id, title: 'Sketch the commands', dueDate: day(5) });
ok('createIdea', { title: 'Voice notes to tasks', notes: 'Record a voice note, transcribe it, create a to-do.', tags: 'ai, mobile' });
ok('createIdea', { title: 'Family photo archive', notes: 'Digitise old albums and share them with relatives.', tags: 'family' });

[[-28, 78.4], [-21, 77.9], [-14, 77.6], [-7, 77.0], [-1, 76.6]].forEach(([n, weight]) => ok('logWeight', { date: day(n), weight }));
ok('createFood', { item: 'Idli and sambar', meal: 'Breakfast', calories: 320, protein: 9 });
ok('createFood', { item: 'Curd rice', meal: 'Lunch', calories: 450, protein: 12 });
ok('createFood', { item: 'Sprouts salad', meal: 'Snack', calories: 180, protein: 11, date: day(-1) });

const hdfc = ok('createAccount', { name: 'HDFC Savings', type: 'Bank' });
const sbi = ok('createAccount', { name: 'SBI Salary', type: 'Bank' });
const icici = ok('createAccount', { name: 'ICICI Credit Card', type: 'Card' });
ok('createAccount', { name: 'HDFC Credit Card', type: 'Card' });
ok('createSpend', { type: 'Income', amount: 85000, merchant: 'November salary', categoryId: 'cat_income_salary', method: 'Net banking', accountId: sbi.id, date: monthStart });
[[-2, 180, 'Vegetables', 'cat_spend_groceries', 'Cash', 'acc_cash'], [-2, 1450, 'Dinner with friends', 'cat_spend_food', 'Card', icici.id], [-1, 99, 'Metro card top-up', 'cat_spend_travel', 'UPI', hdfc.id], [-1, 650, 'Electricity bill', 'cat_spend_bills', 'Net banking', hdfc.id], [0, 40, 'Tea', 'cat_spend_food', 'Cash', 'acc_cash']]
  .forEach(([n, amount, merchant, categoryId, method, accountId]) => ok('createSpend', { amount, merchant, categoryId, method, accountId, date: day(n) }));

ok('updateProject', { id: site.id, changes: { status: 'In progress' } });
ok('createBuyItem', { name: 'A small car', price: 650000, priority: 'Medium', horizon: 'Long' });
ok('createBuyItem', { name: 'MacBook Pro', price: 190000, priority: 'High', horizon: 'Long' });
ok('createSpend', { amount: 650, merchant: 'Cab to client office', categoryId: 'cat_spend_travel', method: 'UPI', accountId: hdfc.id, refundFrom: 'Office', date: day(-2) });
ok('createSpend', { amount: 1200, merchant: 'Medicines for Appa', categoryId: 'cat_spend_health', method: 'Card', accountId: icici.id, refundFrom: 'Father', date: day(-1) });
ok('createSpend', { amount: 400, merchant: 'Concert ticket for Divya', categoryId: 'cat_spend_entertainment', method: 'UPI', accountId: hdfc.id, refundFrom: 'Divya', date: day(-3) });
ok('saveFoodDay', { date: day(-1), notes: ['Chai x3', 'Almonds and walnuts', 'Lunch: 2 chapati, dal, bhindi, curd', 'Dinner: idli x3, sambar'].join(String.fromCharCode(10)), calories: 1550, protein: 52 });
ok('saveFoodDay', { date: today, notes: ['Chai x2', 'A handful of cashews'].join(String.fromCharCode(10)) });

// Routine sections, buy categories, health goals, a reward.
const oral = ok('createRecord', { table: 'routineSections', record: { planId: plan.id, name: 'Morning' } });
const care = ok('createRecord', { table: 'routineSections', record: { planId: plan.id, name: 'Health care' } });
const night = ok('createRecord', { table: 'routineSections', record: { planId: plan.id, name: 'Evening' } });
ok('bootstrap').routineItems.filter((i) => i.planId === plan.id).forEach((i) => {
  const sec = /wake|water/i.test(i.name) ? oral.id : /walk|stretch/i.test(i.name) ? care.id : /read|plan/i.test(i.name) ? night.id : '';
  if (sec) ok('updateRoutineItem', { id: i.id, changes: { sectionId: sec } });
});
ok('bootstrap').buyList.forEach((i, n) => ok('updateBuyItem', { id: i.id, changes: { categoryId: ['bcat_tech', 'bcat_home', 'bcat_clothing', 'bcat_home', 'bcat_tech'][n % 5] } }));
ok('createBuyItem', { name: 'Toor dal 2 kg', price: 360, priority: 'Medium', categoryId: 'bcat_groceries' });
const run = ok('createRecord', { table: 'healthGoals', record: { title: 'Run', scope: 'Year', period: today.slice(0, 4), kind: 'Measure', target: 500, unit: 'km' } });
const runM = ok('createRecord', { table: 'healthGoals', record: { title: 'Run this month', scope: 'Month', period: today.slice(0, 7), kind: 'Measure', target: 40, unit: 'km', parentId: run.id } });
const water = ok('createRecord', { table: 'healthGoals', record: { title: 'Drink 3 L water', scope: 'Month', period: today.slice(0, 7), kind: 'Habit', target: 25 } });
const sleep = ok('createRecord', { table: 'healthGoals', record: { title: 'Sleep hours', scope: 'Month', period: today.slice(0, 7), kind: 'Measure', target: 7.5, unit: 'hrs', aggregate: 'Average' } });
for (let d = monthStart; d < today; d = L.addDays(d, 1)) {
  if (rnd(100) < 70) ok('logHealth', { goalId: runM.id, date: d, value: 3 + rnd(4) });
  if (rnd(100) < 80) ok('logHealth', { goalId: water.id, date: d, value: 1 });
  ok('logHealth', { goalId: sleep.id, date: d, value: 6 + rnd(3) });
}
ok('updateSettings', { values: { rewards: { day: { todoPct: 80, healthLogged: true, habitsMet: false, routine: 'sections', routineSectionIds: [oral.id], spendLimits: [{ categoryId: 'cat_spend_food', max: 500 }] }, week: { perfectDays: 5, todoPct: 0 }, yearTargets: { books: 12, movies: 24 } } } });
ok('useReward', { rewardTypeId: 'rwt_movie', entry: { table: 'movies', record: { title: 'Past Lives', rating: 5, where: 'Netflix' } } });
ok('createRecord', { table: 'books', record: { title: 'Atomic Habits', author: 'James Clear', status: 'Reading', startDate: day(-10) } });
ok('createRecord', { table: 'books', record: { title: 'Deep Work', author: 'Cal Newport', status: 'Want to read' } });
ok('createRecord', { table: 'books', record: { title: 'The Psychology of Money', author: 'Morgan Housel', status: 'Finished', finishDate: day(-3), finishedAt: day(-3) + 'T14:30:00.000Z' } });
[[-4, 'crw_coffee'], [-2, 'crw_parlour'], [0, 'crw_coffee']].forEach(([n, customRewardId]) => ok('createRecord', { table: 'customRewardLogs', record: { customRewardId, date: day(n) } }));
[[-9, 'The Bear', 3], [-5, 'The Bear', 2], [-2, 'Severance', 1], [-1, 'Severance', 2]].forEach(([n, title, episodes]) => ok('createRecord', { table: 'series', record: { title, episodes, where: 'Hotstar', date: day(n) } }));
b.state().properties.LAST_EVALUATED_DATE = day(-8);
ok('runEvaluations');

// A tag that spans two months, as a house setup would.
ok('createSpend', { amount: 18500, merchant: 'Sofa', categoryId: 'cat_spend_shopping', method: 'Card', date: day(-35), tags: 'House setup' });
ok('createSpend', { amount: 4200, merchant: 'Curtains', categoryId: 'cat_spend_shopping', method: 'UPI', date: day(-3), tags: 'House setup' });
ok('createSpend', { amount: 2600, merchant: 'Painter', categoryId: 'cat_spend_other', method: 'Cash', date: day(-2), tags: 'House setup' });

// Sample bank alerts in the local Gmail inbox (made up, in the format an SMS-forwarding app emails them). Press "Gmail" on the
// Money page, or Sync now in Settings, to import them.
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const smsD = (iso) => `${iso.slice(8)}-${MON[+iso.slice(5, 7) - 1]}-${iso.slice(2, 4)}`;
const alert = (i, code, text, hoursAgo) => ({ id: 'dev_msg_' + i, threadId: 'dev_thr_' + i, subject: 'Forward SMS From: ' + code,
  body: `From: ${code}
${text}
Received At: now

________________________________

You are receiving this email because you are added as a recipient at Forward SMS.`,
  from: 'Forward SMS <noreply@mailer1.forward-sms.com>', date: new Date(Date.now() - hoursAgo * 3600000).toISOString(), labels: ['Expenses'] });
b.addMail([
  alert(1, 'JM-KOTAKD-S', `Sent Rs.60.00 from XX4321 to Corner Coffee on ${smsD(day(-1))}. UPI ref no. 670500000101. -Kotak`, 30),
  alert(2, 'JM-KOTAKD-S', `Sent Rs.60.00 from XX4321 to Corner Coffee on ${smsD(day(-1))}. UPI ref no. 670500000101. -Kotak`, 20),
  alert(3, 'JM-KOTAKD-S', `Received Rs.21000.00 from A FRIEND in your Kotak811 a/c XX4321 on ${smsD(day(-1))}. UPI ref no. 633900000102. -Kotak`, 26),
  alert(4, 'JM-HSBCIN-S', `HSBC Credit Card xx5555 used at ZOMATO for INR 301.49 on ${day(-1).slice(8)}/${day(-1).slice(5, 7)}/${day(-1).slice(2, 4)}. Avl limit INR 529896.14.`, 24),
  alert(5, 'BP-ICICIT-S', `ICICI Bank Acct XX888 debited with Rs 4,900.00 on ${smsD(day(0))} & Acct XX321 credited.IMPS:633900000103.`, 6),
  alert(6, 'JD-KOTAKD-S', `Sent Rs.99.00 from XX4321 to Metro Auto Rides on ${smsD(day(0))}. UPI ref no. 670500000104. -Kotak`, 3),
  alert(7, 'TX-SRCHKT-S', 'your payment for a shop could not be completed. Any amount if debited will get refunded.', 2),
  alert(8, 'JM-OLXTXN-S', 'Dear Customer, use code 1234 to login to your account.', 1)
]);

b.save();
console.log('Seeded local data in', statePath, '| next plan starts', next.startDate);
