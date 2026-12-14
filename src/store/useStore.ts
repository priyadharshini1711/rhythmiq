/**
 * Local-first store. Tables mirror the spreadsheet, cached in IndexedDB. Writes appear immediately as
 * optimistic changes, are saved to a durable queue, and count as saved only once the server confirms them.
 */
import { del as idbDel, get as idbGet, set as idbSet } from 'idb-keyval';
import { create } from 'zustand';
import { ApiError, call, getConnection, newRequestId } from '../api/client';
import type { BatchResult, BootstrapData, Settings, TableName, Tables } from '../api/types';
import { Logic } from '../lib/logic';

const QUEUE_KEY = 'rhythmiq.queue';
const CACHE_KEY = 'rhythmiq.tables';
const BATCH_SIZE = 20;
const RETRY_MS = 20000;

export interface LocalChange { table: TableName; id: string; record?: any; patch?: any }
export interface QueuedOp {
  requestId: string; action: string; payload: any; label: string; createdAt: string;
  /** Send expectedUpdatedAt from the current record, so a stale edit is refused instead of overwriting. */
  expect?: boolean;
  local?: LocalChange; state: 'queued' | 'failed'; error?: { code: string; message: string; details?: any };
  notify?: string;
}
export interface Toast { id: number; message: string; tone?: 'info' | 'error' | 'success'; action?: { label: string; run: () => void } }

const emptyTables = (): Tables => ({
  routinePlans: [], routineItems: [], routineLogs: [], todos: [], goals: [], buyList: [], categories: [], accounts: [], spends: [],
  projects: [], projectTasks: [], ideas: [], weightLog: [], foodLog: [], foodDays: [], affirmations: [],
  areas: [], routineSections: [], buyCategories: [], merchantRules: [], healthGoals: [], healthLogs: [], rewardTypes: [], rewards: [], evaluations: [],
  books: [], movies: [], series: [], customRewards: [], customRewardLogs: [], periodDays: []
});
const DEFAULT_SETTINGS: Settings = {
  ownerName: '', timezone: '', weekStartsOn: 1, budgets: {},
  health: { startWeight: '', goalWeight: '', goalDate: '', longGoalWeight: '', longGoalDate: '', calorieTarget: 0, proteinTarget: 0 },
  reminders: { nightly: { enabled: true, hour: 21, email: true, calendar: true } },
  cycle: { cycleLength: 28, periodLength: 5 },
  gmail: { enabled: true, label: 'Expenses' },
  spendTag: { tag: '', until: '' },
  rewards: {
    day: { todoPct: 80, healthLogged: true, habitsMet: false, routine: 'none', routineSectionIds: [], spendLimits: [] },
    week: { perfectDays: 5, todoPct: 0 },
    yearTargets: { books: 0, movies: 0 }
  }
};
const POLL_MS = 45000;
const TABLE_NAMES = Object.keys(emptyTables()) as TableName[];

interface State {
  tables: Tables; settings: Settings; timezone: string; loaded: boolean; hasData: boolean; refreshing: boolean; syncing: boolean;
  online: boolean; lastSyncedAt: string; loadError: string; authExpired: boolean; queue: QueuedOp[]; toasts: Toast[];
  captureOpen: boolean; captureKind: string | null;
  openCapture(open: boolean, kind?: string | null): void;
  toast(message: string, opts?: Partial<Toast>): void; dismissToast(id: number): void;
  init(): Promise<void>; refresh(opts?: { quiet?: boolean }): Promise<void>; flush(): Promise<void>; reset(): Promise<void>;
  write(op: Omit<QueuedOp, 'requestId' | 'createdAt' | 'state'>): Promise<void>;
  online_call<T = any>(action: string, payload?: any): Promise<T>;
  retryOp(requestId: string, opts?: { force?: boolean }): void; discardOp(requestId: string): void;
  setSettings(s: Settings): void;
}

function applyChange(tables: Tables, c: LocalChange): Tables {
  const rows = tables[c.table] as any[];
  const idx = rows.findIndex((r) => r.id === c.id);
  let next: any[];
  if (c.record) next = idx >= 0 ? rows.map((r, i) => (i === idx ? { ...r, ...c.record } : r)) : [...rows, c.record];
  else if (c.patch && idx >= 0) next = rows.map((r, i) => (i === idx ? { ...r, ...c.patch } : r));
  else return tables;
  return { ...tables, [c.table]: next };
}
function overlay(tables: Tables, queue: QueuedOp[]): Tables {
  return queue.reduce((t, op) => (op.local ? applyChange(t, op.local) : t), tables);
}
function fromBootstrap(d: BootstrapData): Tables {
  const t = emptyTables() as any;
  TABLE_NAMES.forEach((n) => { t[n] = (d as any)[n] || []; });
  return t;
}

/** One network sequence at a time, so a stale snapshot can never land after a newer confirmation. */
let chain: Promise<unknown> = Promise.resolve();
function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.catch(() => undefined);
  return run;
}
let toastSeq = 1;
let persistTimer: ReturnType<typeof setTimeout> | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
/** The server's change counter at the last load; polling compares against it. */
let knownVersion = '';

export const useStore = create<State>((set, get) => {
  const persistTables = () => {
    clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
      const { tables, settings, timezone, lastSyncedAt } = get();
      idbSet(CACHE_KEY, { tables, settings, timezone, lastSyncedAt }).catch(() => undefined);
    }, 300);
  };
  const persistQueue = () => idbSet(QUEUE_KEY, get().queue).catch(() => undefined);
  const scheduleRetry = () => {
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => get().flush(), RETRY_MS);
  };
  const scheduleRefresh = () => {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => get().refresh({ quiet: true }), 2500);
  };
  const handleAuthError = (e: unknown) => {
    if (e instanceof ApiError && (e.code === 'UNAUTHORIZED' || e.code === 'NOT_CONNECTED')) { set({ authExpired: true }); return true; }
    return false;
  };

  /** Applies a confirmed server record, then re-applies edits still waiting so they stay visible. */
  const confirm = (op: QueuedOp, data: any) => {
    const remaining = get().queue.filter((q) => q.requestId !== op.requestId);
    let tables = get().tables;
    const table = op.local && op.local.table;
    if (table && data && data.id) {
      const { __replayed, ...record } = data;
      tables = applyChange(tables, { table, id: data.id, record });
    }
    set({ queue: remaining, tables: overlay(tables, remaining.filter((q) => q.local && q.local.id === (op.local && op.local.id))) });
    if (op.notify) get().toast(op.notify, { tone: 'success' });
  };
  const fail = (op: QueuedOp, error: { code: string; message: string; details?: any }) => {
    set({ queue: get().queue.map((q) => (q.requestId === op.requestId ? { ...q, state: 'failed', error } : q)) });
    get().toast(`Not saved: ${op.label}. ${error.message}`, { tone: 'error' });
  };

  const flushOnce = async (): Promise<boolean> => {
    const ready = get().queue.filter((q) => q.state === 'queued');
    if (!ready.length) return false;
    // A second edit to the same record must wait for the first one's new version stamp.
    const seen = new Set<string>();
    const batch: QueuedOp[] = [];
    for (const op of ready) {
      const key = op.local ? op.local.id : op.requestId;
      if (seen.has(key) || batch.length >= BATCH_SIZE) break;
      seen.add(key);
      batch.push(op);
    }
    const ops = batch.map((op) => {
      const payload = { ...op.payload };
      if (op.expect && op.local) {
        const current: any = (get().tables[op.local.table] as any[]).find((r) => r.id === op.local!.id);
        if (current && current.updatedAt) payload.expectedUpdatedAt = current.updatedAt;
      }
      return { action: op.action, requestId: op.requestId, payload };
    });
    const res = await call<{ results: BatchResult[] }>('batch', { ops });
    res.results.forEach((r, i) => {
      const op = batch[i];
      if (r.ok) confirm(op, r.data);
      else if (r.error && r.error.code === 'CONFLICT' && r.error.details && r.error.details.duplicate) confirm(op, r.error.details.current);
      else if (r.error && r.error.code === 'BUSY') { /* stays queued and retries */ }
      else fail(op, r.error || { code: 'INTERNAL', message: 'Unknown error' });
    });
    await persistQueue();
    persistTables();
    return true;
  };

  return {
    tables: emptyTables(), settings: DEFAULT_SETTINGS, timezone: '', loaded: false, hasData: false, refreshing: false, syncing: false,
    online: typeof navigator !== 'undefined' ? navigator.onLine : true, lastSyncedAt: '', loadError: '', authExpired: false, queue: [], toasts: [],
    captureOpen: false, captureKind: null,

    openCapture: (open, kind = null) => set({ captureOpen: open, captureKind: kind }),

    toast(message, opts = {}) {
      const id = toastSeq++;
      set({ toasts: [...get().toasts.slice(-2), { id, message, ...opts }] });
      setTimeout(() => get().dismissToast(id), opts.action ? 6000 : opts.tone === 'error' ? 7000 : 3200);
    },
    dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),

    async init() {
      // Local copies left by the app's earlier name are never read again, so drop them.
      ['mylife.tables', 'mylife.queue', 'mylife.v2.tables', 'mylife.v2.queue', 'mylife.v3.tables', 'mylife.v3.queue'].forEach((k) => { idbDel(k).catch(() => undefined); });
      const [cache, queue] = await Promise.all([
        idbGet(CACHE_KEY).catch(() => null) as Promise<any>,
        idbGet(QUEUE_KEY).catch(() => null) as Promise<QueuedOp[] | null>
      ]);
      const q = queue || [];
      if (cache && cache.tables) {
        set({
          tables: overlay({ ...emptyTables(), ...cache.tables }, q), settings: { ...DEFAULT_SETTINGS, ...cache.settings }, timezone: cache.timezone || '',
          lastSyncedAt: cache.lastSyncedAt || '', hasData: true, queue: q, loaded: true
        });
      } else set({ queue: q });
      window.addEventListener('online', () => { set({ online: true }); get().refresh({ quiet: true }); });
      window.addEventListener('offline', () => set({ online: false }));
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        const age = Date.now() - new Date(get().lastSyncedAt || 0).getTime();
        if (age > 60000) get().refresh({ quiet: true });
      });
      // Changes made elsewhere (the sheet, another device, an imported SMS) appear within a minute while the app is open.
      const poll = async () => {
        if (document.visibilityState !== 'visible' || !getConnection() || !get().online || get().queue.length || get().refreshing) return;
        try {
          const { v } = await call<{ v: string }>('version');
          if (v && v !== knownVersion) get().refresh({ quiet: true });
        } catch { /* the next tick tries again */ }
      };
      setInterval(poll, POLL_MS);
      window.addEventListener('focus', poll);
      if (getConnection()) await get().refresh({ quiet: get().hasData });
      set({ loaded: true });
    },

    refresh({ quiet } = {}) {
      return exclusive(async () => {
        if (!getConnection()) return;
        set({ refreshing: true, loadError: quiet ? get().loadError : '' });
        try {
          while (get().online && (await flushOnce())) { /* drain writes before reading */ }
          const data = await call<BootstrapData>('bootstrap');
          if (data.version) knownVersion = data.version;
          set({
            tables: overlay(fromBootstrap(data), get().queue), settings: { ...DEFAULT_SETTINGS, ...data.settings }, timezone: data.timezone,
            hasData: true, lastSyncedAt: new Date().toISOString(), loadError: '', authExpired: false, online: true
          });
          persistTables();
        } catch (e) {
          if (!handleAuthError(e)) {
            const err = e as ApiError;
            if (err.code === 'NETWORK' || err.code === 'TIMEOUT') { if (get().queue.length) scheduleRetry(); }
            set({ loadError: err.message });
          }
        } finally {
          set({ refreshing: false, loaded: true });
        }
      });
    },

    flush() {
      return exclusive(async () => {
        if (!get().queue.some((q) => q.state === 'queued') || !getConnection()) return;
        set({ syncing: true });
        try {
          while (await flushOnce()) { /* keep going until the queue is clear */ }
          set({ online: true });
          scheduleRefresh();
        } catch (e) {
          await persistQueue();
          if (!handleAuthError(e)) {
            const err = e as ApiError;
            if (err.transient) scheduleRetry();
            else get().toast(err.message, { tone: 'error' });
          }
        } finally {
          set({ syncing: false });
          if (get().queue.some((q) => q.state === 'queued')) scheduleRetry();
        }
      });
    },

    async write(input) {
      const op: QueuedOp = { ...input, requestId: newRequestId(), createdAt: new Date().toISOString(), state: 'queued' };
      set({ queue: [...get().queue, op], tables: op.local ? applyChange(get().tables, op.local) : get().tables });
      // On disk before the network is touched, so closing the app cannot lose a capture.
      await persistQueue();
      persistTables();
      get().flush();
    },

    /** For multi-record operations that the server has to perform. They need a connection and then refresh everything. */
    async online_call(action, payload = {}) {
      await get().flush();
      const result = await exclusive(() => call(action, payload));
      await get().refresh({ quiet: true });
      return result as any;
    },

    retryOp(requestId, opts = {}) {
      set({ queue: get().queue.map((q) => (q.requestId === requestId ? { ...q, state: 'queued', error: undefined, expect: opts.force ? false : q.expect, requestId: newRequestId() } : q)) });
      persistQueue();
      get().flush();
    },
    discardOp(requestId) {
      set({ queue: get().queue.filter((q) => q.requestId !== requestId) });
      persistQueue();
      get().refresh({ quiet: true });
    },
    setSettings: (s) => { set({ settings: s }); persistTables(); },

    async reset() {
      clearTimeout(retryTimer);
      set({ tables: emptyTables(), settings: DEFAULT_SETTINGS, queue: [], hasData: false, lastSyncedAt: '', loaded: true, authExpired: false, loadError: '' });
      await Promise.all([idbSet(CACHE_KEY, null), idbSet(QUEUE_KEY, [])]);
    }
  };
});

/** Calendar date in the user's configured time zone. */
export function useToday(): string {
  const tz = useStore((s) => s.timezone || s.settings.timezone);
  return Logic.localDate(new Date().toISOString(), tz || Intl.DateTimeFormat().resolvedOptions().timeZone);
}
export function useTz(): string {
  const tz = useStore((s) => s.timezone || s.settings.timezone);
  return tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
}
/** True while a record has an edit that the server has not confirmed. */
export function usePending(id: string): 'none' | 'queued' | 'failed' {
  return useStore((s) => {
    const ops = s.queue.filter((q) => q.local && q.local.id === id);
    if (!ops.length) return 'none';
    return ops.some((o) => o.state === 'failed') ? 'failed' : 'queued';
  });
}
