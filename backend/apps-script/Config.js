/**
 * Rhythmiq – schema and constants. This file is the source of truth for the spreadsheet layout.
 * Column types: s = string, n = number, b = boolean, j = JSON. Dates are stored as ISO 8601 strings.
 */
var APP_VERSION = '4.0.0';
var SPREADSHEET_NAME = 'Rhythmiq Data';

var ENUMS = {
  todoList: ['Personal', 'Technical'],
  horizon: ['Short', 'Long'],
  goalStatus: ['Active', 'Done', 'Dropped'],
  priority: ['High', 'Medium', 'Low'],
  buyStatus: ['To buy', 'Bought', 'Dropped'],
  // Review = needs review, Auto = categorised automatically, Ignored = kept but never counted.
  spendStatus: ['Review', 'Confirmed', 'Auto', 'Ignored'],
  spendSource: ['Manual', 'Buy list', 'Split', 'Gmail'],
  healthScope: ['Year', 'Month'],
  healthKind: ['Measure', 'Habit'],
  healthAggregate: ['Sum', 'Average'],
  flow: ['Spotting', 'Light', 'Medium', 'Heavy'],
  rewardStatus: ['Earned', 'Redeemed', 'Unearned'],
  rewardKind: ['Day', 'Week', 'Any'],
  bookStatus: ['Want to read', 'Reading', 'Finished', 'Dropped'],
  watchStatus: ['Want to watch', 'Watched'],
  evalKind: ['Day', 'Week'],
  // 'Active' is kept so rows from 3.0 still validate; the app shows it as In progress.
  projectStatus: ['New', 'In progress', 'On hold', 'Done', 'Active'],
  taskStage: ['To do', 'Doing', 'Done'],
  refundStatus: ['Pending', 'Received'],
  ideaStatus: ['Idea', 'Started', 'Parked'],
  meal: ['Breakfast', 'Lunch', 'Dinner', 'Snack'],
  routineLogStatus: ['Done', 'Undone'],
  categoryDomain: ['Spend', 'Income'],
  entryType: ['Expense', 'Income'],
  payMethod: ['Cash', 'Card', 'UPI', 'Net banking', 'Other'],
  accountType: ['Bank', 'Card', 'Cash', 'Wallet']
};

function audit(columns) {
  return Object.assign(columns, { createdAt: 's', updatedAt: 's', deletedAt: 's' });
}

var SCHEMAS = {
  Routine_Plans: {
    prefix: 'rpl', entity: 'routinePlan',
    columns: audit({ id: 's', name: 's', startDate: 's', notes: 's' }),
    editable: ['name', 'startDate', 'notes'], enums: {}, dates: ['startDate'], refs: {}
  },
  /** Groups inside a routine plan, such as Oral care or Health care. Items without a section show under General. */
  Routine_Sections: {
    prefix: 'rsec', entity: 'routineSection',
    columns: audit({ id: 's', planId: 's', name: 's', sortOrder: 'n' }),
    editable: ['name', 'sortOrder'], enums: {}, dates: [], refs: {}
  },
  Routine_Items: {
    prefix: 'rit', entity: 'routineItem',
    columns: audit({ id: 's', planId: 's', name: 's', days: 'j', time: 's', sortOrder: 'n', sectionId: 's' }),
    editable: ['name', 'days', 'time', 'sortOrder', 'sectionId'], enums: {}, dates: [], refs: { sectionId: 'Routine_Sections' }
  },
  Routine_Logs: {
    prefix: 'rlg', entity: 'routineLog', appendOnly: true,
    columns: { id: 's', itemId: 's', planId: 's', date: 's', status: 's', createdAt: 's' },
    editable: [], enums: { status: 'routineLogStatus' }, dates: ['date'], refs: {}
  },
  /** Life areas, each with its own to-do backlog. */
  Areas: {
    prefix: 'area', entity: 'area',
    columns: audit({ id: 's', name: 's', color: 's', sortOrder: 'n', archived: 'b' }),
    editable: ['name', 'color', 'sortOrder', 'archived'], enums: {}, dates: [], refs: {}
  },
  /**
   * A to-do lives in its area's backlog until done or deleted. plannedFor is the day it was put in Today; once that day
   * has passed unfinished it is back in the backlog, and postponedCount/postponedOn record it. list and date are kept from 3.x.
   */
  Todos: {
    prefix: 'todo', entity: 'todo',
    columns: audit({ id: 's', title: 's', list: 's', date: 's', done: 'b', doneAt: 's', notes: 's', areaId: 's', priority: 's', plannedFor: 's', postponedCount: 'n', postponedOn: 's' }),
    editable: ['title', 'list', 'date', 'notes', 'areaId', 'priority'], enums: { list: 'todoList', priority: 'priority' }, dates: ['date'], refs: { areaId: 'Areas' }
  },
  Goals: {
    prefix: 'goal', entity: 'goal',
    columns: audit({ id: 's', title: 's', horizon: 's', targetDate: 's', progress: 'n', status: 's', notes: 's', completedAt: 's' }),
    editable: ['title', 'horizon', 'targetDate', 'progress', 'status', 'notes'],
    enums: { horizon: 'horizon', status: 'goalStatus' }, dates: ['targetDate'], refs: {}
  },
  Buy_Categories: {
    prefix: 'bcat', entity: 'buyCategory',
    columns: audit({ id: 's', name: 's', sortOrder: 'n' }),
    editable: ['name', 'sortOrder'], enums: {}, dates: [], refs: {}
  },
  /** horizon is the Short-term / Long-term tag. actualPrice is what it really cost, recorded when bought. */
  Buy_List: {
    prefix: 'buy', entity: 'buyItem',
    columns: audit({ id: 's', name: 's', horizon: 's', price: 'n', priority: 's', link: 's', status: 's', boughtAt: 's', spendId: 's', notes: 's', categoryId: 's', actualPrice: 'n' }),
    editable: ['name', 'horizon', 'price', 'priority', 'link', 'status', 'notes', 'categoryId', 'actualPrice'],
    enums: { priority: 'priority', status: 'buyStatus', horizon: 'horizon' }, dates: [], refs: { categoryId: 'Buy_Categories' }
  },
  Categories: {
    prefix: 'cat', entity: 'category',
    columns: audit({ id: 's', name: 's', domain: 's', sortOrder: 'n' }),
    editable: ['name', 'sortOrder'], enums: { domain: 'categoryDomain' }, dates: [], refs: {}
  },
  /** Where money is paid from or into: bank accounts, cards, cash. */
  Accounts: {
    prefix: 'acc', entity: 'account',
    columns: audit({ id: 's', name: 's', type: 's', sortOrder: 'n' }),
    editable: ['name', 'type', 'sortOrder'], enums: { type: 'accountType' }, dates: [], refs: {}
  },
  Spends: {
    prefix: 'spd', entity: 'spend',
    columns: audit({ id: 's', date: 's', type: 's', amount: 'n', merchant: 's', categoryId: 's', method: 's', accountId: 's', status: 's', source: 's', notes: 's', refundFrom: 's', refundStatus: 's', refundedAt: 's', userEdited: 'b', splitOf: 's', sourceId: 's', sourceRef: 's', sourceText: 's', tags: 's' }),
    editable: ['date', 'type', 'amount', 'merchant', 'categoryId', 'method', 'accountId', 'status', 'notes', 'refundFrom', 'refundStatus', 'tags'],
    enums: { status: 'spendStatus', type: 'entryType', method: 'payMethod', refundStatus: 'refundStatus' }, dates: ['date'], refs: { categoryId: 'Categories', accountId: 'Accounts' }
  },
  /** Merchant or UPI ID (or any keyword in the message) → category and a friendly name. Checked first. */
  Merchant_Rules: {
    prefix: 'mrul', entity: 'merchantRule',
    columns: audit({ id: 's', pattern: 's', categoryId: 's', friendlyName: 's', sortOrder: 'n' }),
    editable: ['pattern', 'categoryId', 'friendlyName', 'sortOrder'], enums: {}, dates: [], refs: { categoryId: 'Categories' }
  },
  Projects: {
    prefix: 'prj', entity: 'project',
    columns: audit({ id: 's', name: 's', description: 's', goalDate: 's', status: 's', completedAt: 's' }),
    editable: ['name', 'description', 'goalDate', 'status'], enums: { status: 'projectStatus' }, dates: ['goalDate'], refs: {}
  },
  Project_Tasks: {
    prefix: 'ptk', entity: 'projectTask',
    columns: audit({ id: 's', projectId: 's', title: 's', dueDate: 's', notes: 's', stage: 's', done: 'b', doneAt: 's', sortOrder: 'n' }),
    editable: ['title', 'dueDate', 'notes', 'sortOrder'], enums: {}, dates: ['dueDate'], refs: {}
  },
  Ideas: {
    prefix: 'idea', entity: 'idea',
    columns: audit({ id: 's', title: 's', notes: 's', tags: 's', status: 's', projectId: 's' }),
    editable: ['title', 'notes', 'tags', 'status'], enums: { status: 'ideaStatus' }, dates: [], refs: {}
  },
  Weight_Log: {
    prefix: 'wgt', entity: 'weight',
    columns: audit({ id: 's', date: 's', weight: 'n', notes: 's' }),
    editable: ['date', 'weight', 'notes'], enums: {}, dates: ['date'], refs: {}
  },
  Food_Log: {
    prefix: 'food', entity: 'food',
    columns: audit({ id: 's', date: 's', meal: 's', item: 's', calories: 'n', protein: 'n' }),
    editable: ['date', 'meal', 'item', 'calories', 'protein'], enums: { meal: 'meal' }, dates: ['date'], refs: {}
  },
  /** One row per day: what was eaten, in free text, and the day's totals once worked out. */
  Food_Days: {
    prefix: 'fday', entity: 'foodDay',
    columns: audit({ id: 's', date: 's', notes: 's', calories: 'n', protein: 'n' }),
    editable: ['notes', 'calories', 'protein'], enums: {}, dates: ['date'], refs: {}
  },
  /**
   * Health goals. scope Year has period 'YYYY'; Month has 'YYYY-MM' and may link to a yearly goal through parentId.
   * Measure goals add up (Sum) or average (Average) daily numbers against target; Habit goals count days done.
   */
  Health_Goals: {
    prefix: 'hgl', entity: 'healthGoal',
    columns: audit({ id: 's', title: 's', scope: 's', period: 's', kind: 's', target: 'n', unit: 's', aggregate: 's', parentId: 's', sortOrder: 'n', archived: 'b' }),
    editable: ['title', 'scope', 'period', 'kind', 'target', 'unit', 'aggregate', 'parentId', 'sortOrder', 'archived'],
    enums: { scope: 'healthScope', kind: 'healthKind', aggregate: 'healthAggregate' }, dates: [], refs: { parentId: 'Health_Goals' }
  },
  /** One row per goal per day (ID hlg_<goal>_<YYYYMMDD>), so every device updates the same row. */
  Health_Logs: {
    prefix: 'hlg', entity: 'healthLog',
    columns: audit({ id: 's', goalId: 's', date: 's', value: 'n' }),
    editable: ['value'], enums: {}, dates: ['date'], refs: {}
  },
  /** Period tracker: one row per day (ID prd_<YYYYMMDD>) with flow, symptoms and a note. Periods are worked out from the days. */
  Period_Days: {
    prefix: 'prd', entity: 'periodDay',
    columns: audit({ id: 's', date: 's', flow: 's', symptoms: 'j', notes: 's' }),
    editable: ['flow', 'symptoms', 'notes'], enums: { flow: 'flow' }, dates: ['date'], refs: {}
  },
  /** What can be earned. earnedBy Day or Week says which kind of good stretch pays for it; Any means either. */
  Reward_Types: {
    prefix: 'rwt', entity: 'rewardType',
    columns: audit({ id: 's', name: 's', earnedBy: 's', sortOrder: 'n', archived: 'b' }),
    editable: ['name', 'earnedBy', 'sortOrder', 'archived'], enums: { earnedBy: 'rewardKind' }, dates: [], refs: {}
  },
  /**
   * The rewards wallet. Earned rows are written by the nightly evaluation (rwd_d_<date> / rwd_w_<week start>); redeeming one
   * fills rewardTypeId, redeemedAt and what. A reward taken without one earned is a row with status Unearned.
   */
  Rewards: {
    prefix: 'rwd', entity: 'reward',
    columns: audit({ id: 's', kind: 's', status: 's', earnedFor: 's', earnedAt: 's', rewardTypeId: 's', redeemedAt: 's', what: 's', linkId: 's', notes: 's' }),
    editable: ['what', 'notes'], enums: { kind: 'rewardKind', status: 'rewardStatus' }, dates: [], refs: {}
  },
  /** Results of the end-of-day and end-of-week checks, one row each (evl_d_<date>, evl_w_<week start>). */
  Evaluations: {
    prefix: 'evl', entity: 'evaluation',
    columns: { id: 's', kind: 's', date: 's', perfect: 'b', criteria: 'j', updatedAt: 's' },
    editable: [], enums: { kind: 'evalKind' }, dates: [], refs: {}
  },
  Books: {
    prefix: 'book', entity: 'book',
    columns: audit({ id: 's', title: 's', author: 's', status: 's', startDate: 's', finishDate: 's', finishedAt: 's', rating: 'n', notes: 's', rewardId: 's' }),
    editable: ['title', 'author', 'status', 'startDate', 'finishDate', 'finishedAt', 'rating', 'notes'], enums: { status: 'bookStatus' }, dates: ['startDate', 'finishDate'], refs: {}
  },
  Movies: {
    prefix: 'mov', entity: 'movie',
    columns: audit({ id: 's', title: 's', status: 's', date: 's', watchedAt: 's', where: 's', rating: 'n', notes: 's', rewardId: 's' }),
    editable: ['title', 'status', 'date', 'watchedAt', 'where', 'rating', 'notes'], enums: { status: 'watchStatus' }, dates: ['date'], refs: {}
  },
  /** One row per watching session (which series, how many episodes, when), or a show saved to watch later. */
  Series: {
    prefix: 'ser', entity: 'series',
    columns: audit({ id: 's', title: 's', status: 's', date: 's', watchedAt: 's', where: 's', episodes: 'n', rating: 'n', notes: 's', rewardId: 's' }),
    editable: ['title', 'status', 'date', 'watchedAt', 'where', 'episodes', 'rating', 'notes'], enums: { status: 'watchStatus' }, dates: ['date'], refs: {}
  },
  /** Your own treats, such as a coffee date or a parlour visit. */
  Custom_Rewards: {
    prefix: 'crw', entity: 'customReward',
    columns: audit({ id: 's', name: 's', color: 's', sortOrder: 'n', archived: 'b' }),
    editable: ['name', 'color', 'sortOrder', 'archived'], enums: {}, dates: [], refs: {}
  },
  /** One row each time you did a custom reward: the day it counts for, and the moment you marked it done. */
  Custom_Reward_Logs: {
    prefix: 'crl', entity: 'customRewardLog',
    columns: audit({ id: 's', customRewardId: 's', date: 's', doneAt: 's', notes: 's', rewardId: 's' }),
    editable: ['customRewardId', 'date', 'doneAt', 'notes'], enums: {}, dates: ['date'], refs: { customRewardId: 'Custom_Rewards' }
  },
  Affirmations: {
    prefix: 'aff', entity: 'affirmation',
    columns: audit({ id: 's', text: 's', favorite: 'b' }),
    editable: ['text', 'favorite'], enums: {}, dates: [], refs: {}
  },
  Activity_Log: {
    prefix: 'evt', entity: 'activity', appendOnly: true,
    columns: { id: 's', entityId: 's', entityType: 's', action: 's', previousValue: 's', newValue: 's', timestamp: 's', notes: 's', requestId: 's' },
    editable: [], enums: {}, dates: [], refs: {}
  },
  Settings: {
    prefix: 'set', entity: 'setting', key: 'key',
    columns: { key: 's', value: 's', updatedAt: 's' },
    editable: [], enums: {}, dates: [], refs: {}
  }
};

var DEFAULT_SETTINGS = {
  ownerName: '',
  timezone: '',
  weekStartsOn: 1,
  /** Month 'YYYY-MM' → { total, categories: { categoryId: limit } }. A month without an entry uses the latest earlier one. */
  budgets: {},
  /** goalWeight/goalDate is the short-term goal; longGoalWeight/longGoalDate the long-term one. */
  cycle: { cycleLength: 28, periodLength: 5 },
  health: { startWeight: '', goalWeight: '', goalDate: '', longGoalWeight: '', longGoalDate: '', calorieTarget: 0, proteinTarget: 0 },
  reminders: { nightly: { enabled: true, hour: 21, email: true, calendar: true } },
  /** Expenses from bank alerts under this Gmail label (bank emails, or bank SMS forwarded to email). */
  gmail: { enabled: true, label: 'Expenses' },
  /** While set, every new expense dated up to `until` (or with no end when blank) gets this tag, Gmail imports included. */
  spendTag: { tag: '', until: '' },
  /** What makes a perfect day and week, and the yearly reading and film targets. */
  rewards: {
    day: { todoPct: 80, healthLogged: true, habitsMet: false, routine: 'none', routineSectionIds: [], spendLimits: [] },
    week: { perfectDays: 5, todoPct: 0 },
    yearTargets: { books: 0, movies: 0 }
  }
};

var TRANSFER_CATEGORY_ID = 'cat_spend_transfers';
var DEFAULT_SPEND_CATEGORIES = [
  ['food', 'Food & Tea'], ['groceries', 'Groceries'], ['travel', 'Transport'], ['rent', 'Rent'], ['shopping', 'Shopping'], ['subscriptions', 'Subscriptions'],
  ['bills', 'Bills'], ['health', 'Health'], ['entertainment', 'Entertainment'], ['rewards', 'Rewards'], ['family', 'Family'], ['investments', 'Investments'],
  ['other', 'Other'], ['transfers', 'Transfers (not spending)']
];
/** 4.0 renamed two defaults; a category still carrying its old default name gets the new one, a name you chose is kept. */
var RENAMED_CATEGORIES = { cat_spend_food: ['Food', 'Food & Tea'], cat_spend_travel: ['Travel', 'Transport'] };
var DEFAULT_AREAS = [
  ['personal', 'Personal', '#c026d3'], ['professional', 'Professional', '#7c3aed'], ['youtube', 'Content Creation', '#db2777'],
  ['studies', 'Studies', '#4f46e5'], ['learning', 'Self-Learning', '#0d9488']
];
var DEFAULT_BUY_CATEGORIES = [['groceries', 'Groceries'], ['home', 'Home'], ['tech', 'Tech'], ['clothing', 'Clothing'], ['self_care', 'Self-care']];
var DEFAULT_REWARD_TYPES = [['movie', 'Film', 'Day'], ['series', 'Series', 'Day'], ['custom', 'Custom reward', 'Day'], ['book', 'New book', 'Week']];
var DEFAULT_CUSTOM_REWARDS = [['coffee', 'Coffee date', '#ea580c'], ['parlour', 'Parlour visit', '#db2777']];
var DEFAULT_AFFIRMATIONS = ['Small steps every day add up.', 'I keep the promises I make to myself.', 'I am calm, focused and capable.'];
var DEFAULT_INCOME_CATEGORIES = [['salary', 'Salary'], ['freelance', 'Freelance'], ['interest', 'Interest'], ['refund', 'Refund'], ['gift', 'Gift'], ['other', 'Other income']];
