interface Audit { createdAt: string; updatedAt: string; deletedAt: string }

export type TodoList = 'Personal' | 'Technical';
export type Horizon = 'Short' | 'Long';
export type GoalStatus = 'Active' | 'Done' | 'Dropped';
export type Priority = 'High' | 'Medium' | 'Low';
export type BuyStatus = 'To buy' | 'Bought' | 'Dropped';
export type SpendStatus = 'Review' | 'Confirmed' | 'Auto' | 'Ignored';
export type ProjectStatus = 'New' | 'In progress' | 'On hold' | 'Done' | 'Active';
export type TaskStage = 'To do' | 'Doing' | 'Done';
export type IdeaStatus = 'Idea' | 'Started' | 'Parked';
export type Meal = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';
type Num = number | '';

export interface RoutinePlan extends Audit { id: string; name: string; startDate: string; notes: string }
export interface RoutineItem extends Audit { id: string; planId: string; name: string; days: number[] | null; time: string; sortOrder: Num; sectionId: string }
export interface RoutineSection extends Audit { id: string; planId: string; name: string; sortOrder: Num }
export interface Area extends Audit { id: string; name: string; color: string; sortOrder: Num; archived: boolean }
export interface RoutineLog { id: string; itemId: string; planId: string; date: string; status: 'Done' | 'Undone'; createdAt: string }
export interface Todo extends Audit { id: string; title: string; list: TodoList; date: string; done: boolean; doneAt: string; notes: string; areaId: string; priority: Priority | ''; plannedFor: string; postponedCount: Num; postponedOn: string }
export interface Goal extends Audit { id: string; title: string; horizon: Horizon; targetDate: string; progress: Num; status: GoalStatus; notes: string; completedAt: string }
export interface BuyItem extends Audit { id: string; name: string; horizon: Horizon | ''; price: Num; priority: Priority; link: string; status: BuyStatus; boughtAt: string; spendId: string; notes: string; categoryId: string; actualPrice: Num }
export interface BuyCategory extends Audit { id: string; name: string; sortOrder: Num }
export interface Category extends Audit { id: string; name: string; domain: 'Spend' | 'Income'; sortOrder: Num }
export type EntryType = 'Expense' | 'Income';
export type PayMethod = 'Cash' | 'Card' | 'UPI' | 'Net banking' | 'Other';
export type AccountType = 'Bank' | 'Card' | 'Cash' | 'Wallet';
export interface Account extends Audit { id: string; name: string; type: AccountType; sortOrder: Num }
export interface Spend extends Audit { id: string; date: string; type: EntryType | ''; amount: Num; merchant: string; categoryId: string; method: PayMethod | ''; accountId: string; status: SpendStatus; source: string; notes: string; refundFrom: string; refundStatus: '' | 'Pending' | 'Received'; refundedAt: string; userEdited: boolean; splitOf: string; sourceId?: string; sourceRef?: string; sourceText?: string; tags?: string }
export interface MerchantRule extends Audit { id: string; pattern: string; categoryId: string; friendlyName: string; sortOrder: Num }
export interface Project extends Audit { id: string; name: string; description: string; goalDate: string; status: ProjectStatus; completedAt: string }
export interface ProjectTask extends Audit { id: string; projectId: string; title: string; dueDate: string; notes?: string; stage: TaskStage | ''; done: boolean; doneAt: string; sortOrder: Num }
export interface Idea extends Audit { id: string; title: string; notes: string; tags: string; status: IdeaStatus; projectId: string }
export interface WeightEntry extends Audit { id: string; date: string; weight: Num; notes: string }
export interface FoodDay extends Audit { id: string; date: string; notes: string; calories: Num; protein: Num }
export interface Affirmation extends Audit { id: string; text: string; favorite: boolean }
export interface HealthGoal extends Audit { id: string; title: string; scope: 'Year' | 'Month'; period: string; kind: 'Measure' | 'Habit'; target: Num; unit: string; aggregate: 'Sum' | 'Average'; parentId: string; sortOrder: Num; archived: boolean }
export interface HealthLog extends Audit { id: string; goalId: string; date: string; value: Num }
export type RewardKind = 'Day' | 'Week' | 'Any';
export interface RewardType extends Audit { id: string; name: string; earnedBy: RewardKind; sortOrder: Num; archived: boolean }
export interface Reward extends Audit { id: string; kind: RewardKind; status: 'Earned' | 'Redeemed' | 'Unearned'; earnedFor: string; earnedAt: string; rewardTypeId: string; redeemedAt: string; what: string; linkId: string; notes: string }
export interface Criterion { key: string; label: string; met: boolean; detail: string }
export interface Evaluation { id: string; kind: 'Day' | 'Week'; date: string; perfect: boolean; criteria: Criterion[] | null; updatedAt: string }
export type BookStatus = 'Want to read' | 'Reading' | 'Finished' | 'Dropped';
export interface Book extends Audit { id: string; title: string; author: string; status: BookStatus; startDate: string; finishDate: string; finishedAt: string; rating: Num; notes: string; rewardId: string }
export type WatchStatus = '' | 'Want to watch' | 'Watched';
export interface Movie extends Audit { id: string; title: string; status: WatchStatus; date: string; watchedAt: string; where: string; rating: Num; notes: string; rewardId: string }
export interface Series extends Audit { id: string; title: string; status: WatchStatus; date: string; watchedAt: string; where: string; episodes: Num; rating: Num; notes: string; rewardId: string }
export interface CustomReward extends Audit { id: string; name: string; color: string; sortOrder: Num; archived: boolean }
export interface CustomRewardLog extends Audit { id: string; customRewardId: string; date: string; doneAt: string; notes: string; rewardId: string }
export type Flow = 'Spotting' | 'Light' | 'Medium' | 'Heavy';
export interface PeriodDay extends Audit { id: string; date: string; flow: Flow | ''; symptoms: string[] | null; notes: string }
export interface FoodEntry extends Audit { id: string; date: string; meal: Meal; item: string; calories: Num; protein: Num }

export interface MonthBudget { total: number; categories: Record<string, number> }
export interface Settings {
  ownerName: string; timezone: string; weekStartsOn: number;
  budgets: Record<string, MonthBudget>;
  health: { startWeight: Num; goalWeight: Num; goalDate: string; longGoalWeight: Num; longGoalDate: string; calorieTarget: number; proteinTarget: number };
  reminders: { nightly: { enabled: boolean; hour: number; email: boolean; calendar: boolean } };
  cycle: { cycleLength: number; periodLength: number };
  gmail: { enabled: boolean; label: string };
  spendTag: { tag: string; until: string };
  rewards: {
    day: { todoPct: number; healthLogged: boolean; habitsMet: boolean; routine: 'none' | 'all' | 'sections'; routineSectionIds: string[]; spendLimits: { categoryId: string; max: number }[] };
    week: { perfectDays: number; todoPct: number };
    yearTargets: { books: number; movies: number };
  };
}

export interface Tables {
  routinePlans: RoutinePlan[]; routineItems: RoutineItem[]; routineLogs: RoutineLog[]; todos: Todo[]; goals: Goal[]; buyList: BuyItem[];
  categories: Category[]; accounts: Account[]; spends: Spend[]; projects: Project[]; projectTasks: ProjectTask[]; ideas: Idea[]; weightLog: WeightEntry[]; foodLog: FoodEntry[];
  foodDays: FoodDay[]; affirmations: Affirmation[];
  areas: Area[]; routineSections: RoutineSection[]; buyCategories: BuyCategory[]; merchantRules: MerchantRule[]; healthGoals: HealthGoal[]; healthLogs: HealthLog[];
  rewardTypes: RewardType[]; rewards: Reward[]; evaluations: Evaluation[]; books: Book[]; movies: Movie[]; series: Series[]; customRewards: CustomReward[]; customRewardLogs: CustomRewardLog[]; periodDays: PeriodDay[];
}
/** Lists edited through the generic createRecord / updateRecord / deleteRecord actions. */
export type GenericTable = 'areas' | 'routineSections' | 'buyCategories' | 'merchantRules' | 'healthGoals' | 'rewardTypes' | 'books' | 'movies' | 'series' | 'customRewards' | 'customRewardLogs';
export type TableName = keyof Tables;

export interface ApiErrorBody { code: string; message: string; details?: any }
export interface Envelope<T> { ok: boolean; data: T | null; error: ApiErrorBody | null; meta: { requestId: string; serverTime: string; durationMs: number; version: string } }
export interface BatchResult { requestId: string; ok: boolean; data?: any; error?: ApiErrorBody }
export interface BootstrapData extends Tables { settings: Settings; serverToday: string; timezone: string; version?: string }

/** Expenses from bank alerts in Gmail: what the last sync did, and whether the 15-minute trigger is on. */
export interface GmailResult { imported: number; duplicates: number; skipped: number; accounts: string[]; label: string }
export interface GmailStatus { enabled: boolean; label: string; lastSync: string; last: GmailResult | null; triggerInstalled: boolean }
