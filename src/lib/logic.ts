/** Typed bridge to backend/apps-script/Logic.js, the same file that runs on the server. */
// @ts-ignore: plain script given an ES export by the Vite plugin in vite.config.ts
import LogicRaw from '../../backend/apps-script/Logic.js';
import type { Affirmation, PeriodDay, Criterion, Evaluation, FoodDay, HealthGoal, MerchantRule, Project, ProjectTask, RoutineItem, RoutineLog, RoutinePlan, Settings, Spend, Tables, Todo, TodoList } from '../api/types';

/** What one spending tag (e.g. House setup, Wedding) cost across all months. */
export interface TagTotal { tag: string; total: number; count: number; first: string; last: string; months: { month: string; amount: number }[]; categories: { name: string; amount: number }[] }
export interface RoutineDay { plan: RoutinePlan | null; items: { item: RoutineItem; done: boolean }[]; done: number; total: number }
export interface PlanStats { byDate: Record<string, { done: number; total: number }>; pct: number | null; streak: number }
export interface MoneyView {
  month: string; budget: number; spent: number; invested: number; income: number; net: number; activeDays: number; left: number;
  refundable: number; byMethod: { method: string; amount: number }[]; byAccount: { accountId: string; name: string; amount: number }[]; spentToday: number; dailyAverage: number; safePerDay: number; transfers: number;
  byCategory: { categoryId: string; name: string; amount: number; limit: number }[]; days: { key: string; label: string; Spent: number; Invested: number }[];
}
export interface ProjectState { done: number; total: number; pct: number; overdueTasks: number; state: 'On track' | 'Behind' | 'Overdue' | 'Done' | 'On hold'; daysLeft: number | null }
export interface GoalView { weight: number; date: string; toGo: number | null; progress: number | null; daysLeft: number | null }
export interface HealthView {
  latest: number | null; start: number | null; short: GoalView | null; long: GoalView | null; goal: number | null; toGo: number | null; progress: number | null;
  series: { key: string; label: string; Weight: number }[]; day: FoodDay | null; calories: number; protein: number; calorieTarget: number; proteinTarget: number;
}
export interface Refunds { total: number; people: { name: string; total: number; ids: string[] }[] }
interface Opts { today: string; tz?: string; settings?: Partial<Settings> }
export interface TodoView { today: Todo[]; backlog: Todo[]; done: Todo[]; doneToday: number }
export interface GoalProgress { goal: HealthGoal; actual: number; target: number; pct: number | null; expectedPct: number; streak: number; byDate: Record<string, number>; children: HealthGoal[]; daysLogged: number }
export interface DayCheck { kind: 'Day' | 'Week'; date: string; perfect: boolean; criteria: Criterion[]; perfectDays?: number }
export interface CyclePeriod { start: string; end: string; length: number; cycle?: number }
export interface CycleView {
  periods: CyclePeriod[]; cycleLength: number; periodLength: number; fromHistory: boolean; variation: number | null; last: CyclePeriod | null;
  cycleDay: number | null; inPeriod: boolean; nextStart: string; daysUntil: number | null; late: number; ovulation: string; fertileStart: string; fertileEnd: string;
  predicted: { start: string; end: string; ovulation: string; fertileStart: string; fertileEnd: string }[];
}
export interface MoneyRange {
  from: string; to: string; spent: number; income: number; invested: number; count: number; elapsed: number; noSpendDays: number; dailyAverage: number;
  days: { key: string; label: string; Spent: number; Invested: number }[]; biggest: Spend | null;
  byCategory: { categoryId: string; name: string; amount: number }[]; topPayees: { name: string; amount: number; count: number }[]; byWeekday: { day: string; amount: number }[];
}
export type TreatKind = 'Book' | 'Film' | 'Series' | 'Custom';
export interface Treat { id: string; table: 'books' | 'movies' | 'series' | 'customRewardLogs'; kind: TreatKind; title: string; customRewardId: string; date: string; at: string; earned: boolean }
export interface TreatWeek {
  start: string; end: string; treats: number; earned: number; unearned: number; byKind: Record<TreatKind, number>; byCustom: Record<string, number>; done: number; planned: number; plannedDone: number;
  pct: number | null; verdict: 'quiet' | 'work-only' | 'treats-only' | 'more-treats' | 'balanced'; items: Treat[];
}
export interface PeriodTotals { total: number; invested: number; byCategory: { categoryId: string; name: string; amount: number }[] }

export const Logic = LogicRaw as {
  TRANSFERS: string; INVESTMENTS: string; isInvestment(s: Spend): boolean;
  pad(n: number): string; addDays(d: string, n: number): string; diffDays(a: string, b: string): number; weekday(d: string): number;
  daysInMonth(y: number, m: number): number; addMonths(d: string, n: number): string; localDate(iso: string, tz?: string): string;
  activePlan(plans: RoutinePlan[], date: string): RoutinePlan | null; itemRunsOn(item: RoutineItem, date: string): boolean;
  routineLogMap(logs: RoutineLog[]): Record<string, RoutineLog>; routineDay(data: Partial<Tables>, date: string, map?: Record<string, RoutineLog> | null): RoutineDay;
  planStats(data: Partial<Tables>, planId: string, today: string, days?: number): PlanStats;
  todosFor(todos: Todo[], list: TodoList, date: string, today: string, tz?: string): Todo[];
  guessCategory(merchant: string, raw: string, spends: Spend[]): string;
  moneyDay(spends: Spend[], date: string): { entries: Spend[]; spent: number; income: number; invested: number };
  refunds(spends: Spend[]): Refunds; taskStage(t: ProjectTask): 'To do' | 'Doing' | 'Done';
  projectColumn(p: Project): 'New' | 'In progress' | 'On hold' | 'Done'; dailyAffirmation(list: Affirmation[], date: string): Affirmation | null;
  budgetFor(settings: Partial<Settings> | undefined, month: string): { total: number; categories: Record<string, number>; fromMonth: string };
  buildMoney(data: Partial<Tables>, opts: Opts & { month?: string }): MoneyView; reviewQueue(spends: Spend[]): Spend[];
  spendTags(s: Spend): string[]; tagTotals(data: Partial<Tables>): TagTotal[]; allTags(spends: Spend[]): string[];
  projectStatus(p: Project, tasks: ProjectTask[], today: string): ProjectState;
  buildHealth(data: Partial<Tables>, opts: Opts & { date?: string }): HealthView;
  PRIORITY_RANK: Record<string, number>; areaOf(t: Todo): string; todoPostponed(t: Todo, today: string): number; todoAge(t: Todo, today: string, tz?: string): number;
  todoView(todos: Todo[], today: string, tz?: string): TodoView;
  goalActiveOn(g: HealthGoal, date: string): boolean; goalsToLog(goals: HealthGoal[], date: string): HealthGoal[]; healthLogId(goalId: string, date: string): string;
  goalProgress(goal: HealthGoal, data: Partial<Tables>, today: string): GoalProgress;
  weekStart(date: string, weekStartsOn?: number): string;
  evaluateDay(data: Partial<Tables>, settings: Partial<Settings>, date: string, tz?: string): DayCheck;
  evaluateWeek(data: Partial<Tables>, settings: Partial<Settings>, start: string, tz?: string): DayCheck;
  perfectStreak(evaluations: Evaluation[], today: string, todayPerfect: boolean): number;
  cycleView(days: PeriodDay[], today: string, settings: Partial<Settings>): CycleView;
  counts(s: Spend): boolean; matchRule(rules: MerchantRule[], merchant: string, raw: string): MerchantRule | null;
  periodTotals(data: Partial<Tables>, from: string, to: string): PeriodTotals;
  monthTrend(data: Partial<Tables>, today: string, n?: number): { key: string; label: string; Spent: number; Invested: number }[];
  moneyRange(data: Partial<Tables>, from: string, to: string, today?: string): MoneyRange;
  treatLog(data: Partial<Tables>, tz?: string): Treat[];
  treatWeeks(data: Partial<Tables>, settings: Partial<Settings>, today: string, tz: string | undefined, n?: number): TreatWeek[];
};
