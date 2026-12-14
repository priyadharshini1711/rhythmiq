import { ArrowUpRight, BarChart3, CalendarDays, Check, ChevronLeft, ChevronRight, CreditCard, EyeOff, Gauge, HandCoins, PieChart, PiggyBank, Receipt, Repeat, RotateCcw, Scissors, Settings2, Sparkles, Tag, Tags, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';
import type { EntryType, PayMethod, Spend } from '../api/types';
import { DeleteButton, SyncMark } from '../components/bits';
import { BarList, ChartCard, ColumnChart } from '../components/charts';
import { CategoriesEditor, NewCategoryChip, addCategory } from '../components/Categories';
import { GmailSyncButton } from '../components/Gmail';
import { hasTag, joinTags, splitTags, TagChips, TagInput } from '../components/Tags';
import { accountsFor, AccountsEditor, EntryForm, METHODS, RefundWho, useRefundPeople } from '../components/MoneyEntry';
import { Card, Empty, Field, Modal, PageHeader, Progress, Segmented, Select } from '../components/ui';
import { fmtDate, fmtDateLong, fmtMoney, fmtMonth, spendCategories } from '../lib/format';
import { Logic, type MoneyRange, type TagTotal } from '../lib/logic';
import { confirmSpend, createAccount, deleteSpend, markRefundReceived, saveMerchantRule, saveSettings, splitSpend, updateSpend } from '../store/actions';
import { useStore, useToday } from '../store/useStore';

const SERIES = { key: 'Spent', label: 'Spent', color: 'var(--s1)' };
const INVESTED = { key: 'Invested', label: 'Invested', color: 'var(--s3)' };
const STATUS_LABEL: Record<string, string> = { Review: 'Needs review', Auto: 'Auto – confident', Confirmed: 'Confirmed', Ignored: 'Ignored' };

/** Changing the category of an imported expense offers to remember it for that merchant. */
function categorise(spend: Spend, categoryId: string) {
  updateSpend(spend, { categoryId });
  const st = useStore.getState();
  const cat = st.tables.categories.find((c) => c.id === categoryId);
  const merchant = (spend.merchant || '').trim();
  if (!cat || !merchant || spend.source === 'Manual' || !spend.source) return;
  if (st.tables.merchantRules.some((r) => !r.deletedAt && r.pattern === merchant.toLowerCase() && r.categoryId === categoryId)) return;
  st.toast(`Always put “${merchant}” in ${cat.name}?`, { action: { label: 'Always', run: () => saveMerchantRule(merchant.toLowerCase(), categoryId, merchant) } });
}

function SplitModal({ spend, onClose }: { spend: Spend; onClose: () => void }) {
  const tables = useStore((s) => s.tables);
  const toast = useStore((s) => s.toast);
  const cats = spendCategories(tables);
  const [parts, setParts] = useState([{ amount: String(spend.amount), categoryId: spend.categoryId, notes: '' }, { amount: '', categoryId: '', notes: '' }]);
  const [busy, setBusy] = useState(false);
  const total = parts.reduce((n, p) => n + (+p.amount || 0), 0);
  const left = Math.round(((+spend.amount || 0) - total) * 100) / 100;
  const set = (i: number, patch: Partial<(typeof parts)[number]>) => setParts(parts.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const save = async () => {
    setBusy(true);
    try {
      await splitSpend(spend.id, parts.filter((p) => +p.amount > 0).map((p) => ({ amount: +p.amount, categoryId: p.categoryId, notes: p.notes })));
      toast('Split saved', { tone: 'success' });
      onClose();
    } catch (e) { toast((e as Error).message, { tone: 'error' }); } finally { setBusy(false); }
  };
  return (
    <Modal title={`Split ${fmtMoney(+spend.amount)}`} onClose={onClose} footer={<>
      <button className="btn-ghost" onClick={onClose}>Cancel</button>
      <button className="btn-primary" disabled={busy || left !== 0 || parts.filter((p) => +p.amount > 0).length < 2} onClick={save}>Save split</button>
    </>}>
      <p className="text-sm text-muted mb-3">{spend.merchant || 'This expense'}: split it across categories. The parts must add up to the total.</p>
      <ul className="space-y-2">
        {parts.map((p, i) => (
          <li key={i} className="grid grid-cols-[6rem_1fr_auto] gap-2 items-center">
            <input type="number" min={0} step="0.01" inputMode="decimal" className="field" aria-label={`Part ${i + 1} amount`} value={p.amount} onChange={(e) => set(i, { amount: e.target.value })} />
            <Select value={p.categoryId} onChange={(v) => set(i, { categoryId: v })} ariaLabel={`Part ${i + 1} category`} options={[{ value: '', label: 'No category' }, ...cats.map((c) => ({ value: c.id, label: c.name }))]} />
            {parts.length > 2 ? <DeleteButton label="Remove part" onClick={() => setParts(parts.filter((_, j) => j !== i))} /> : <span />}
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between mt-3">
        <button className="btn-ghost" disabled={parts.length >= 10} onClick={() => setParts([...parts, { amount: left > 0 ? String(left) : '', categoryId: '', notes: '' }])}>Add part</button>
        <span className={`text-sm tabular-nums ${left === 0 ? 'text-good' : 'text-warning'}`}>{left === 0 ? 'Adds up' : `${left > 0 ? fmtMoney(left) + ' left' : fmtMoney(-left) + ' too much'}`}</span>
      </div>
    </Modal>
  );
}

function EntryModal({ spend, onClose }: { spend: Spend; onClose: () => void }) {
  const tables = useStore((s) => s.tables);
  const [f, setF] = useState({ type: (spend.type || 'Expense') as EntryType, amount: String(spend.amount), merchant: spend.merchant, date: spend.date, categoryId: spend.categoryId, method: spend.method as PayMethod | '', accountId: spend.accountId, notes: spend.notes, refundFrom: spend.refundFrom || '', refundStatus: spend.refundStatus || '', tags: spend.tags || '' });
  const people = useRefundPeople();
  const set = (p: Partial<typeof f>) => setF((c) => ({ ...c, ...p }));
  const save = () => {
    const values = { ...f, amount: +f.amount, merchant: f.merchant.trim(), tags: joinTags([f.tags]) };
    const changes: Partial<Spend> = {};
    (Object.keys(values) as (keyof typeof values)[]).forEach((k) => { if (values[k] !== (k === 'type' ? spend.type || 'Expense' : k === 'tags' ? spend.tags || '' : spend[k])) (changes as any)[k] = values[k]; });
    const { categoryId, ...rest } = changes;
    if (Object.keys(rest).length) updateSpend(spend, rest);
    if (categoryId !== undefined) categorise({ ...spend, ...rest }, categoryId);
    onClose();
  };
  const [splitting, setSplitting] = useState(false);
  const [newAcc, setNewAcc] = useState<string | null>(null);
  const [newCat, setNewCat] = useState<string | null>(null);
  // The account it already has always shows, even when it does not fit the payment method.
  const fit = accountsFor(tables, f.method);
  const current = tables.accounts.find((a) => a.id === f.accountId && !a.deletedAt);
  const accountChoices = current && !fit.some((a) => a.id === current.id) ? [current, ...fit] : fit;
  return (
    <Modal title={f.type === 'Income' ? 'Money in' : f.categoryId === Logic.INVESTMENTS ? 'Invested' : 'Spent'} onClose={onClose} footer={<>
      <button className="btn-danger mr-auto" onClick={() => { deleteSpend(spend.id); onClose(); }}>Delete</button>
      <button className="btn-ghost" onClick={onClose}>Cancel</button>
      <button className="btn-primary" disabled={!(+f.amount > 0) || !f.date} onClick={save}>Save</button>
    </>}>
      <div className="grid grid-cols-2 gap-3">
        {f.type !== 'Income' && <div className="col-span-2"><Segmented value={f.categoryId === Logic.INVESTMENTS ? 'Invested' : 'Spent'} onChange={(v) => set({ categoryId: v === 'Invested' ? Logic.INVESTMENTS : '' })} ariaLabel="Spent or invested" options={[{ value: 'Spent', label: 'Spent' }, { value: 'Invested', label: 'Invested' }]} /></div>}
        <Field label="Amount (₹)"><input type="number" inputMode="decimal" min={0} step="0.01" className="field" value={f.amount} onChange={(e) => set({ amount: e.target.value })} /></Field>
        <Field label="Date"><input type="date" className="field" value={f.date} onChange={(e) => set({ date: e.target.value })} /></Field>
        <div className="col-span-2"><Field label={f.type === 'Income' ? 'From where' : 'What on'}><input className="field" value={f.merchant} onChange={(e) => set({ merchant: e.target.value })} /></Field></div>
        {f.categoryId !== Logic.INVESTMENTS && <div className="col-span-2"><Field label="Category">{newCat === null ? <Select value={f.categoryId} onChange={(v) => (v === '__new' ? setNewCat('') : set({ categoryId: v }))} options={[{ value: '', label: 'No category' }, ...spendCategories(tables, f.type === 'Income' ? 'Income' : 'Spend').filter((c) => c.id !== Logic.INVESTMENTS).map((c) => ({ value: c.id, label: c.name })), ...(f.type === 'Income' ? [] : [{ value: '__new', label: '+ New category…' }])]} />
            : (
              <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); const c = addCategory(newCat); if (c) set({ categoryId: c.id }); setNewCat(null); }}>
                <input autoFocus className="field flex-1 min-w-0" placeholder="e.g. Pets, Gifts, Beauty" aria-label="New category name" value={newCat} onChange={(e) => setNewCat(e.target.value)} />
                <button className="btn-primary !px-2.5" disabled={!newCat.trim()}>Add</button>
                <button type="button" className="btn-ghost !px-2" onClick={() => setNewCat(null)}>Cancel</button>
              </form>
            )}</Field></div>}
        <Field label="Paid by"><Select value={f.method} onChange={(v) => set({ method: v as PayMethod })} options={[{ value: '', label: 'Not set' }, ...METHODS.map((m) => ({ value: m, label: m }))]} /></Field>
        <Field label="Account">
          {newAcc === null ? (
            <Select value={f.accountId} onChange={(v) => (v === '__new' ? setNewAcc('') : set({ accountId: v }))} options={[{ value: '', label: 'Not set' }, ...accountChoices.map((a) => ({ value: a.id, label: a.name })), { value: '__new', label: '+ New account…' }]} />
          ) : (
            <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (!newAcc.trim()) return; const a = createAccount(newAcc.trim(), f.method === 'Card' ? 'Card' : f.method === 'Cash' ? 'Cash' : 'Bank'); set({ accountId: a.id }); setNewAcc(null); }}>
              <input autoFocus className="field flex-1 min-w-0" placeholder="e.g. HDFC Card ••1234" aria-label="New account name" value={newAcc} onChange={(e) => setNewAcc(e.target.value)} />
              <button className="btn-primary !px-2.5" disabled={!newAcc.trim()}>Add</button>
              <button type="button" className="btn-ghost !px-2" onClick={() => setNewAcc(null)}>Cancel</button>
            </form>
          )}
        </Field>
        {f.type !== 'Income' && <div className="col-span-2"><span className="label">Tags</span><TagInput value={f.tags} onChange={(v) => set({ tags: v })} /></div>}
        <div className="col-span-2"><Field label="Notes"><input className="field" value={f.notes} onChange={(e) => set({ notes: e.target.value })} /></Field></div>
        {f.type === 'Expense' && f.categoryId !== Logic.INVESTMENTS && (
          <div className="col-span-2 rounded-lg bg-sunken p-3 space-y-2">
            <span className="label !mb-0">Who pays you back?</span>
            <RefundWho value={f.refundFrom} onChange={(v) => set({ refundFrom: v, refundStatus: v.trim() ? (f.refundStatus || 'Pending') : '' })} people={people} />
            {f.refundFrom.trim() && <Segmented value={(f.refundStatus || 'Pending') as 'Pending' | 'Received'} onChange={(v) => set({ refundStatus: v })} ariaLabel="Refund status" options={[{ value: 'Pending', label: 'Still owed' }, { value: 'Received', label: 'Received' }]} />}
            {f.refundFrom && <button type="button" className="text-xs text-muted underline" onClick={() => set({ refundFrom: '', refundStatus: '' })}>Not refundable</button>}
          </div>
        )}
      </div>
      {f.type === 'Expense' && (
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <Select value={spend.status} ariaLabel="Status" className="!w-auto" onChange={(v) => { updateSpend(spend, { status: v }); onClose(); }}
            options={(['Review', 'Auto', 'Confirmed', 'Ignored'] as const).map((v) => ({ value: v, label: STATUS_LABEL[v] }))} />
          <button className="btn-outline" onClick={() => setSplitting(true)}><Scissors size={14} /> Split</button>
        </div>
      )}
      {spend.splitOf && <p className="text-xs text-muted mt-1">Part of a split expense.</p>}
      {spend.sourceText && <div className="mt-3 rounded-lg bg-sunken p-2.5"><span className="label !mb-1">From Gmail</span><p className="text-xs text-muted break-words">{spend.sourceText}</p></div>}
      {splitting && <SplitModal spend={spend} onClose={() => { setSplitting(false); onClose(); }} />}
    </Modal>
  );
}

/** One tap: keep it as it is (category included) and mark it checked. Tap the row instead to change anything. */
function ConfirmButton({ s }: { s: Spend }) {
  return (
    <button className="btn-outline !min-h-0 !py-1 !px-2 text-xs shrink-0 !text-good" aria-label={`Confirm ${s.merchant || 'entry'} ${fmtMoney(+s.amount)}`} title="Confirm as it is" onClick={() => confirmSpend(s)}>
      <Check size={13} /> Confirm
    </button>
  );
}

function EntryRow({ s, showDate, onOpen }: { s: Spend; showDate?: boolean; onOpen: () => void }) {
  const tables = useStore((st) => st.tables);
  const today = useToday();
  const cat = tables.categories.find((c) => c.id === s.categoryId);
  const acc = tables.accounts.find((a) => a.id === s.accountId);
  const income = s.type === 'Income';
  const invested = Logic.isInvestment(s);
  const refund = s.refundFrom ? (s.refundStatus === 'Received' ? `${s.refundFrom} paid back` : `${s.refundFrom} owes`) : '';
  const bits = [showDate ? fmtDate(s.date, today) : '', refund, cat ? cat.name : 'No category', [s.method, acc && acc.name !== s.method ? acc.name : ''].filter(Boolean).join(' · ')].filter(Boolean);
  const tone = s.status === 'Review' ? '!text-warning' : s.status === 'Auto' ? '!text-accent' : s.status === 'Ignored' ? '' : '';
  const unconfirmed = s.status === 'Review' || s.status === 'Auto';
  return (
    <li className="flex items-center gap-2">
      <button className="flex flex-1 min-w-0 items-center justify-between gap-3 py-2 text-left" onClick={onOpen}>
        <span className="min-w-0">
          <span className="block text-sm truncate">{s.merchant || s.notes || (income ? 'Money in' : 'Spend')}</span>
          <span className="block text-xs text-muted truncate">{bits.join(' · ')} <TagChips tags={s.tags} /> {s.source && s.source !== 'Manual' && s.status !== 'Confirmed' && <span className={`chip !py-0 ${tone}`}>{STATUS_LABEL[s.status]}</span>} <SyncMark id={s.id} /></span>
        </span>
        <span className={`text-sm font-medium tabular-nums shrink-0 ${income ? 'text-good' : invested ? 'text-accent' : s.categoryId === Logic.TRANSFERS || s.status === 'Ignored' ? 'text-faint line-through' : ''}`}>{income ? '+' : ''}{fmtMoney(+s.amount)}</span>
      </button>
      {unconfirmed && <ConfirmButton s={s} />}
    </li>
  );
}

function DayTab({ onOpen }: { onOpen: (s: Spend) => void }) {
  const spends = useStore((s) => s.tables.spends);
  const today = useToday();
  const [date, setDate] = useState(today);
  const day = useMemo(() => Logic.moneyDay(spends, date), [spends, date]);
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1">
        <button className="btn-ghost !min-h-0 !p-1.5" aria-label="Previous day" onClick={() => setDate(Logic.addDays(date, -1))}><ChevronLeft size={17} /></button>
        <span className="font-medium text-sm flex-1 sm:flex-none sm:w-56 text-center">{date === today ? 'Today' : fmtDateLong(date)}</span>
        <button className="btn-ghost !min-h-0 !p-1.5" aria-label="Next day" disabled={date >= today} onClick={() => setDate(Logic.addDays(date, 1))}><ChevronRight size={17} /></button>
      </div>
      <div className="card p-3"><EntryForm date={date} /></div>
      <Card title="This day" action={<span className="text-xs tabular-nums"><span className="font-semibold">{fmtMoney(day.spent)}</span> spent{day.invested ? <span className="text-accent"> · {fmtMoney(day.invested)} invested</span> : null}</span>}>
        {day.entries.length === 0 ? <Empty icon={<Wallet size={26} />} title="Nothing entered for this day">Add what you spent and what you invested. Do it at night in one go.</Empty>
          : <ul className="divide-y divide-line -my-1">{day.entries.map((s) => <EntryRow key={s.id} s={s} onOpen={() => onOpen(s)} />)}</ul>}
      </Card>
    </div>
  );
}

/** Totals for a date range, the change from a comparable earlier range, and the entries grouped by day. */
function useRange(from: string, to: string) {
  const tables = useStore((s) => s.tables);
  const today = useToday();
  return useMemo(() => Logic.moneyRange(tables, from, to, today), [tables, from, to, today]);
}
function entriesByDay(spends: Spend[], from: string, to: string): [string, Spend[]][] {
  const map = new Map<string, Spend[]>();
  spends.filter((s) => !s.deletedAt && s.date >= from && s.date <= to).sort((a, b) => (a.date === b.date ? (a.createdAt < b.createdAt ? 1 : -1) : a.date < b.date ? 1 : -1))
    .forEach((s) => { if (!map.has(s.date)) map.set(s.date, []); map.get(s.date)!.push(s); });
  return Array.from(map.entries());
}
const dayOut = (list: Spend[]) => list.filter((s) => s.type !== 'Income' && s.status !== 'Ignored' && s.categoryId !== Logic.TRANSFERS && !Logic.isInvestment(s)).reduce((n, s) => n + (+s.amount || 0), 0);

function Change({ now, before, label }: { now: number; before: number; label: string }) {
  if (!before && !now) return null;
  const diff = now - before;
  if (!before) return <p className="text-xs text-muted mt-3 text-center">Nothing spent in {label} to compare with.</p>;
  const pct = Math.round(Math.abs(diff) / before * 100);
  return (
    <p className="text-xs mt-3 text-center">
      <span className={diff > 0 ? 'text-critical font-medium' : 'text-good font-medium'}>{fmtMoney(Math.abs(diff))} {diff > 0 ? 'more' : 'less'}</span>
      <span className="text-muted"> than {label} ({diff > 0 ? '+' : '−'}{pct}%)</span>
    </p>
  );
}

function WeekTab({ onOpen }: { onOpen: (s: Spend) => void }) {
  const spends = useStore((s) => s.tables.spends);
  const weekStartsOn = useStore((s) => s.settings.weekStartsOn);
  const today = useToday();
  const thisWeek = Logic.weekStart(today, weekStartsOn);
  const [start, setStart] = useState(thisWeek);
  const end = Logic.addDays(start, 6);
  const w = useRange(start, end);
  // A week in progress is compared with the same days of the week before, so the comparison is fair.
  const prevStart = Logic.addDays(start, -7);
  const prev = useRange(prevStart, Logic.addDays(prevStart, Math.max(0, w.elapsed - 1)));
  const groups = useMemo(() => entriesByDay(spends, start, end), [spends, start, end]);
  const current = start === thisWeek;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1">
        <button className="btn-ghost !min-h-0 !p-1.5" aria-label="Previous week" onClick={() => setStart(Logic.addDays(start, -7))}><ChevronLeft size={17} /></button>
        <span className="font-medium text-sm flex-1 sm:flex-none sm:w-56 text-center">{current ? 'This week' : `${fmtDate(start, today)} – ${fmtDate(end, today)}`}</span>
        <button className="btn-ghost !min-h-0 !p-1.5" aria-label="Next week" disabled={start >= thisWeek} onClick={() => setStart(Logic.addDays(start, 7))}><ChevronRight size={17} /></button>
      </div>
      <div className="card p-4">
        <div><span className="text-2xl font-semibold tracking-tight tabular-nums">{fmtMoney(w.spent)}</span><span className="text-sm text-muted"> spent {current ? 'this week' : 'that week'}</span></div>
        <dl className="grid grid-cols-4 gap-2 mt-3 text-center">
          <div><dd className="font-semibold tabular-nums">{fmtMoney(w.dailyAverage)}</dd><dt className="text-xs text-muted">A day</dt></div>
          <div><dd className="font-semibold tabular-nums text-good">{fmtMoney(w.income)}</dd><dt className="text-xs text-muted">Came in</dt></div>
          <div><dd className="font-semibold tabular-nums text-accent">{fmtMoney(w.invested)}</dd><dt className="text-xs text-muted">Invested</dt></div>
          <div><dd className="font-semibold tabular-nums">{w.noSpendDays}</dd><dt className="text-xs text-muted">No-spend days</dt></div>
        </dl>
        {w.elapsed > 0 && <Change now={w.spent} before={prev.spent} label={current ? 'the same days last week' : 'the week before'} />}
      </div>
      {w.spent + w.invested > 0 && <ChartCard title="Each day" series={w.invested ? [SERIES, INVESTED] : [SERIES]} rows={w.days}><ColumnChart rows={w.days} series={w.invested ? [SERIES, INVESTED] : [SERIES]} /></ChartCard>}
      {w.byCategory.length > 0 && <Card title="By category"><BarList format={fmtMoney} rows={w.byCategory.map((c) => ({ key: c.categoryId, label: c.name, value: c.amount, note: `${Math.round(c.amount / w.spent * 100)}%` }))} /></Card>}
      <Card title="Every entry">
        {groups.length === 0 ? <Empty icon={<Wallet size={26} />} title="Nothing this week" /> : groups.map(([date, list]) => (
          <div key={date} className="mb-3 last:mb-0">
            <div className="flex justify-between text-xs font-medium text-muted border-b border-line pb-1"><span>{fmtDateLong(date)}</span><span className="tabular-nums">{fmtMoney(dayOut(list))}</span></div>
            <ul className="divide-y divide-line">{list.map((s) => <EntryRow key={s.id} s={s} onOpen={() => onOpen(s)} />)}</ul>
          </div>
        ))}
      </Card>
    </div>
  );
}

function BudgetModal({ month, onClose }: { month: string; onClose: () => void }) {
  const tables = useStore((s) => s.tables);
  const settings = useStore((s) => s.settings);
  const current = Logic.budgetFor(settings, month);
  const [total, setTotal] = useState(current.total ? String(current.total) : '');
  const [limits, setLimits] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(current.categories).map(([k, v]) => [k, String(v)])));
  const save = () => {
    const categories: Record<string, number> = {};
    Object.entries(limits).forEach(([k, v]) => { if (+v > 0) categories[k] = +v; });
    saveSettings({ budgets: { ...(settings.budgets || {}), [month]: { total: Math.max(0, +total || 0), categories } } });
    onClose();
  };
  return (
    <Modal title={`Budget for ${fmtMonth(month)}`} onClose={onClose} footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={save}>Save</button></>}>
      <p className="text-xs text-muted mb-3">Later months keep this budget until you set a new one.</p>
      <Field label="Monthly budget (₹)"><input autoFocus type="number" min={0} inputMode="numeric" className="field" value={total} onChange={(e) => setTotal(e.target.value)} /></Field>
      <h3 className="label mt-4">How you want to split it (optional)</h3>
      <div className="space-y-2">
        {spendCategories(tables).filter((c) => c.id !== Logic.TRANSFERS && c.id !== Logic.INVESTMENTS).map((c) => (
          <label key={c.id} className="flex items-center gap-3 text-sm">
            <span className="flex-1 min-w-0 truncate">{c.name}</span>
            <input type="number" min={0} inputMode="numeric" className="field !w-28 !min-h-0 !py-1.5" aria-label={`${c.name} limit`} placeholder="No limit" value={limits[c.id] || ''} onChange={(e) => setLimits({ ...limits, [c.id]: e.target.value })} />
          </label>
        ))}
      </div>
      <p className="text-xs text-muted mt-3">Split so far: {fmtMoney(Object.values(limits).reduce((n, v) => n + (+v || 0), 0))}{+total ? ` of ${fmtMoney(+total)}` : ''}</p>
    </Modal>
  );
}

function ReviewCard({ onOpen }: { onOpen: (s: Spend) => void }) {
  const tables = useStore((s) => s.tables);
  const today = useToday();
  const queue = useMemo(() => Logic.reviewQueue(tables.spends), [tables.spends]);
  const cats = spendCategories(tables);
  const catName = (id: string) => (id ? (tables.categories.find((c) => c.id === id) || { name: '' }).name : '');
  if (!queue.length) return null;
  return (
    <Card title={`Needs review (${queue.length})`} action={<button className="btn-ghost !min-h-0 !py-1 !px-2 text-xs" title="Confirms every entry that has a category" onClick={() => queue.filter((s) => s.categoryId).forEach(confirmSpend)}><Check size={13} /> Confirm all with a category</button>}>
      <ul className="space-y-4">
        {queue.slice(0, 10).map((s) => (
          <li key={s.id}>
            <div className="flex items-center gap-2">
              <button className="flex flex-1 min-w-0 justify-between gap-2 text-sm text-left" onClick={() => onOpen(s)}>
                <span className="min-w-0"><span className="block truncate font-medium">{s.merchant || 'Unknown'}</span><span className="block text-xs text-muted">{fmtDate(s.date, today)}{s.type === 'Income' ? ' · money in' : ''}{catName(s.categoryId) ? ` · ${catName(s.categoryId)}` : ''}</span></span>
                <span className={`font-semibold tabular-nums shrink-0 ${s.type === 'Income' ? 'text-good' : ''}`}>{s.type === 'Income' ? '+' : ''}{fmtMoney(+s.amount)}</span>
              </button>
              <ConfirmButton s={s} />
            </div>
            <div className="flex gap-2 mt-1">
              <button className="text-xs text-muted hover:text-ink inline-flex items-center gap-1" onClick={() => updateSpend(s, { status: 'Ignored' })}><EyeOff size={12} /> Ignore (not spending)</button>
            </div>
            <div className="flex flex-wrap gap-1 mt-1.5">
              {cats.map((c) => (
                <button key={c.id} aria-pressed={s.categoryId === c.id} className={`chip ${s.categoryId === c.id ? '!bg-accent-soft !text-ink ring-1 ring-accent' : 'hover:bg-accent-soft/60'}`}
                  onClick={() => (s.categoryId === c.id ? confirmSpend(s) : categorise(s, c.id))}>{c.name}</button>
              ))}
              <NewCategoryChip onAdd={(c) => categorise(s, c.id)} />
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Money → Tags → "Tag new expenses": while on, every new expense (typed in or imported from Gmail) gets the tag. */
function AutoTagCard() {
  const settings = useStore((s) => s.settings);
  const spends = useStore((s) => s.tables.spends);
  const today = useToday();
  const st = settings.spendTag || { tag: '', until: '' };
  const [tag, setTag] = useState(st.tag);
  const [until, setUntil] = useState(st.until);
  const all = useMemo(() => Logic.allTags(spends), [spends]);
  const on = !!st.tag && (!st.until || st.until >= today);
  return (
    <Card title={<span className="inline-flex items-center gap-1.5"><Tag size={15} /> Tag new expenses</span>}>
      {on ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm flex-1 min-w-0">Every new expense{st.until ? ` until ${fmtDate(st.until, today)}` : ''} is tagged <b>{st.tag}</b>, Gmail imports included.</p>
          <button className="btn-outline" onClick={() => { saveSettings({ spendTag: { tag: '', until: '' } }); setTag(''); setUntil(''); }}>Stop</button>
        </div>
      ) : (
        <>
          <p className="text-sm text-muted mb-2">Going through a wedding season or setting up a new house? Turn this on and every new expense gets that tag, so you see what it cost in total.</p>
          <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (tag.trim()) saveSettings({ spendTag: { tag: tag.trim(), until } }); }}>
            <input className="field flex-1 min-w-[9rem]" list="auto-tag-list" placeholder="Tag, e.g. House setup" aria-label="Tag to add" value={tag} onChange={(e) => setTag(e.target.value)} />
            <datalist id="auto-tag-list">{all.map((t) => <option key={t} value={t} />)}</datalist>
            <input type="date" className="field !w-40" aria-label="Until (optional)" title="Until (optional)" min={today} value={until} onChange={(e) => setUntil(e.target.value)} />
            <button className="btn-primary" disabled={!tag.trim()}>Start</button>
          </form>
          <p className="text-[11px] text-faint mt-1.5">Leave the date empty to keep it on until you stop it.</p>
        </>
      )}
    </Card>
  );
}

/** Tick the expenses of any month that belong to this tag. */
function TagPicker({ tag, onClose }: { tag: string; onClose: () => void }) {
  const tables = useStore((s) => s.tables);
  const today = useToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const list = useMemo(() => tables.spends.filter((s) => !s.deletedAt && s.status !== 'Ignored' && s.type !== 'Income' && s.categoryId !== Logic.TRANSFERS && s.date.slice(0, 7) === month)
    .sort((a, b) => (a.date === b.date ? (a.createdAt < b.createdAt ? 1 : -1) : a.date < b.date ? 1 : -1)), [tables.spends, month]);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const isOn = (s: Spend) => (s.id in picked ? picked[s.id] : hasTag(s.tags, tag));
  const changed = tables.spends.filter((s) => s.id in picked && picked[s.id] !== hasTag(s.tags, tag));
  const save = () => {
    changed.forEach((s) => updateSpend(s, { tags: picked[s.id] ? joinTags([...splitTags(s.tags), tag]) : joinTags(splitTags(s.tags).filter((t) => t.toLowerCase() !== tag.toLowerCase())) }));
    onClose();
  };
  const cats = Object.fromEntries(tables.categories.map((c) => [c.id, c.name]));
  return (
    <Modal title={`Expenses tagged “${tag}”`} onClose={onClose} footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!changed.length} onClick={save}>Save{changed.length ? ` (${changed.length})` : ''}</button></>}>
      <div className="flex items-center gap-1 mb-2">
        <button className="btn-ghost !min-h-0 !p-1.5" aria-label="Previous month" onClick={() => setMonth(Logic.addMonths(`${month}-01`, -1).slice(0, 7))}><ChevronLeft size={17} /></button>
        <span className="font-medium flex-1 text-center">{fmtMonth(month)}</span>
        <button className="btn-ghost !min-h-0 !p-1.5" aria-label="Next month" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(Logic.addMonths(`${month}-01`, 1).slice(0, 7))}><ChevronRight size={17} /></button>
      </div>
      <ul className="divide-y divide-line">
        {list.map((s) => (
          <li key={s.id}>
            <label className="flex items-center gap-3 py-2 cursor-pointer">
              <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={isOn(s)} onChange={(e) => setPicked({ ...picked, [s.id]: e.target.checked })} />
              <span className="min-w-0 flex-1"><span className="block text-sm truncate">{s.merchant || 'Spend'}</span><span className="block text-xs text-muted truncate">{fmtDate(s.date, today)} · {cats[s.categoryId] || 'No category'}</span></span>
              <span className="text-sm tabular-nums">{fmtMoney(+s.amount)}</span>
            </label>
          </li>
        ))}
        {!list.length && <li className="py-3 text-sm text-muted">No expenses in {fmtMonth(month)}.</li>}
      </ul>
    </Modal>
  );
}

/** One tag in full: what it cost each month and by category, and every entry. Rename or remove it everywhere. */
function TagDetail({ total, onOpen, onClose }: { total: TagTotal; onOpen: (s: Spend) => void; onClose: () => void }) {
  const spends = useStore((s) => s.tables.spends);
  const today = useToday();
  const [picking, setPicking] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const entries = spends.filter((s) => !s.deletedAt && hasTag(s.tags, total.tag)).sort((a, b) => (a.date < b.date ? 1 : -1));
  const retag = (to: string) => {
    entries.forEach((s) => updateSpend(s, { tags: joinTags(splitTags(s.tags).map((t) => (t.toLowerCase() === total.tag.toLowerCase() ? to : t)).filter(Boolean)) }));
    onClose();
  };
  return (
    <Card title={<span className="inline-flex items-center gap-1.5"><Tag size={15} /> {total.tag}</span>} action={<button className="btn-ghost !min-h-0 !py-1 !px-2 text-xs" onClick={onClose}>Close</button>}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-2xl font-semibold tabular-nums">{fmtMoney(total.total)}</span>
        <span className="text-sm text-muted">{total.count} {total.count === 1 ? 'expense' : 'expenses'} · {total.first === total.last ? fmtDate(total.first, today) : `${fmtDate(total.first, today)} – ${fmtDate(total.last, today)}`}</span>
      </div>
      <div className="grid sm:grid-cols-2 gap-4 mt-4">
        <div><h3 className="text-xs font-semibold uppercase tracking-wide text-muted mb-2">By month</h3><BarList rows={total.months.map((m) => ({ key: m.month, label: fmtMonth(m.month), value: m.amount }))} format={fmtMoney} /></div>
        <div><h3 className="text-xs font-semibold uppercase tracking-wide text-muted mb-2">By category</h3><BarList rows={total.categories.map((c) => ({ key: c.name, label: c.name, value: c.amount }))} format={fmtMoney} color="var(--s2)" /></div>
      </div>
      <div className="flex flex-wrap gap-2 mt-4">
        <button className="btn-outline" onClick={() => setPicking(true)}><Check size={14} /> Pick expenses</button>
        {renaming === null ? <button className="btn-ghost" onClick={() => setRenaming(total.tag)}>Rename</button> : (
          <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (renaming.trim() && renaming.trim() !== total.tag) retag(renaming.trim()); else setRenaming(null); }}>
            <input autoFocus className="field !w-40" aria-label="New tag name" value={renaming} onChange={(e) => setRenaming(e.target.value)} />
            <button className="btn-primary !px-2.5" disabled={!renaming.trim()}>Save</button>
          </form>
        )}
        <button className="btn-ghost !text-critical" onClick={() => { if (window.confirm(`Remove the tag “${total.tag}” from ${entries.length} ${entries.length === 1 ? 'expense' : 'expenses'}? The expenses stay.`)) retag(''); }}>Remove tag</button>
      </div>
      <ul className="divide-y divide-line mt-3">{entries.map((s) => <EntryRow key={s.id} s={s} showDate onOpen={() => onOpen(s)} />)}</ul>
      {picking && <TagPicker tag={total.tag} onClose={() => setPicking(false)} />}
    </Card>
  );
}

/** Tags add up across months, unlike categories: what the house setup or the wedding season cost in total. */
function TagsTab({ onOpen }: { onOpen: (s: Spend) => void }) {
  const tables = useStore((s) => s.tables);
  const totals = useMemo(() => Logic.tagTotals(tables), [tables]);
  // A new tag has no expenses yet, so naming it goes straight to picking some.
  const [open, setOpen] = useState<string | null>(null);
  const [newTag, setNewTag] = useState<string | null>(null);
  const current = totals.find((t) => t.tag.toLowerCase() === (open || '').toLowerCase());
  return (
    <div className="space-y-4">
      <AutoTagCard />
      {current ? <TagDetail key={current.tag} total={current} onOpen={onOpen} onClose={() => setOpen(null)} /> : (
        <Card title="Your tags" action={<button className="btn-ghost !min-h-0 !py-1 !px-2 text-xs" onClick={() => setNewTag('')}>+ New tag</button>}>
          {newTag !== null && (
            <form className="flex gap-2 mb-3" onSubmit={(e) => { e.preventDefault(); if (newTag.trim()) { setOpen(newTag.trim()); setNewTag(null); } }}>
              <input autoFocus className="field flex-1" placeholder="Tag name, e.g. Wedding" aria-label="New tag name" value={newTag} onChange={(e) => setNewTag(e.target.value)} />
              <button className="btn-primary" disabled={!newTag.trim()}>Next</button>
            </form>
          )}
          {totals.length === 0 ? <Empty icon={<Tag size={24} />} title="No tags yet">Tag expenses with things like House setup or Wedding: open an expense and add a tag, or use Pick expenses. A tag adds up across months, so you see what the whole thing cost.</Empty> : (
            <ul className="divide-y divide-line">
              {totals.map((t) => (
                <li key={t.tag}>
                  <button className="flex w-full items-center justify-between gap-3 py-2.5 text-left" onClick={() => setOpen(t.tag)}>
                    <span className="min-w-0"><span className="block text-sm font-medium truncate">{t.tag}</span><span className="block text-xs text-muted">{t.count} {t.count === 1 ? 'expense' : 'expenses'} · {t.first.slice(0, 7) === t.last.slice(0, 7) ? fmtMonth(t.first.slice(0, 7)) : `${fmtMonth(t.first.slice(0, 7))} – ${fmtMonth(t.last.slice(0, 7))}`}</span></span>
                    <span className="text-sm font-semibold tabular-nums">{fmtMoney(t.total)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      {open && !current && <TagPicker tag={open} onClose={() => setOpen(null)} />}
    </div>
  );
}


function MonthTab({ onOpen }: { onOpen: (s: Spend) => void }) {
  const tables = useStore((s) => s.tables);
  const settings = useStore((s) => s.settings);
  const today = useToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [budgetOpen, setBudgetOpen] = useState(false);
  const m = useMemo(() => Logic.buildMoney(tables, { today, settings, month }), [tables, today, settings, month]);
  const groups = useMemo(() => {
    const map = new Map<string, Spend[]>();
    tables.spends.filter((s) => !s.deletedAt && s.date.slice(0, 7) === month).sort((a, b) => (a.date === b.date ? (a.createdAt < b.createdAt ? 1 : -1) : a.date < b.date ? 1 : -1))
      .forEach((s) => { if (!map.has(s.date)) map.set(s.date, []); map.get(s.date)!.push(s); });
    return Array.from(map.entries());
  }, [tables.spends, month]);
  const shift = (n: number) => setMonth(Logic.addMonths(`${month}-01`, n).slice(0, 7));
  const spentOnDay = (list: Spend[]) => list.filter((s) => s.type !== 'Income' && s.status !== 'Ignored' && s.categoryId !== Logic.TRANSFERS && !Logic.isInvestment(s)).reduce((n, s) => n + (+s.amount || 0), 0);

  return (
    <div className="space-y-4">
      <ReviewCard onOpen={onOpen} />
      <div className="flex items-center gap-1">
        <button className="btn-ghost !min-h-0 !p-1.5" aria-label="Previous month" onClick={() => shift(-1)}><ChevronLeft size={17} /></button>
        <span className="font-medium w-40 text-center">{fmtMonth(month)}</span>
        <button className="btn-ghost !min-h-0 !p-1.5" aria-label="Next month" disabled={month >= today.slice(0, 7)} onClick={() => shift(1)}><ChevronRight size={17} /></button>
      </div>

      <div className="card p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div><span className="text-2xl font-semibold tracking-tight tabular-nums">{fmtMoney(m.spent)}</span><span className="text-sm text-muted"> spent{m.budget ? ` of ${fmtMoney(m.budget)}` : ''}</span></div>
          <button className="btn-ghost !min-h-0 !py-1 !px-2 text-xs" onClick={() => setBudgetOpen(true)}><Settings2 size={13} /> {m.budget ? 'Budget' : 'Set a budget'}</button>
        </div>
        {m.budget > 0 && <div className="mt-2"><Progress value={(m.spent / m.budget) * 100} label="Budget used" /></div>}
        <dl className="grid grid-cols-3 gap-2 mt-3 text-center">
          <div><dd className="font-semibold tabular-nums text-accent">{fmtMoney(m.invested)}</dd><dt className="text-xs text-muted">Invested</dt></div>
          <div><dd className={`font-semibold tabular-nums ${m.budget && m.left < 0 ? 'text-critical' : ''}`}>{m.budget ? `${m.left < 0 ? '−' : ''}${fmtMoney(Math.abs(m.left))}` : '–'}</dd><dt className="text-xs text-muted">{m.budget && m.left < 0 ? 'Over budget' : 'Budget left'}</dt></div>
          <div><dd className="font-semibold tabular-nums">{fmtMoney(m.dailyAverage)}</dd><dt className="text-xs text-muted">Spent a day</dt></div>
        </dl>
        <p className="text-[11px] text-faint mt-2 text-center">Investments are kept apart: they never count as spending or against the budget.</p>
        {m.refundable > 0 && <p className="text-xs text-muted mt-3 text-center">{fmtMoney(m.refundable)} of this is refundable, so your own spend is {fmtMoney(m.spent - m.refundable)}.</p>}
        {m.budget > 0 && month === today.slice(0, 7) && <p className="text-xs text-muted mt-3 text-center">{m.left < 0 ? `${fmtMoney(-m.left)} over budget` : `${fmtMoney(m.safePerDay)} a day keeps you within budget`}</p>}
      </div>

      {m.byCategory.length > 0 && (
        <Card title="By category">
          <ul className="space-y-2.5">
            {m.byCategory.map((c) => {
              const over = c.limit > 0 && c.amount > c.limit;
              const max = Math.max(c.limit, m.byCategory[0].amount, 1);
              return (
                <li key={c.categoryId}>
                  <div className="flex justify-between gap-2 text-xs mb-0.5">
                    <span className="truncate text-muted">{c.name}</span>
                    <span className={`tabular-nums shrink-0 ${over ? 'text-critical font-medium' : ''}`}>{fmtMoney(c.amount)}{c.limit ? <span className="text-faint"> / {fmtMoney(c.limit)}</span> : null}</span>
                  </div>
                  <div className="relative h-1.5 rounded-full bg-sunken overflow-hidden">
                    <div className={`h-full rounded-r-full ${over ? 'bg-critical' : ''}`} style={{ width: `${(c.amount / max) * 100}%`, background: over ? undefined : 'var(--s1)', minWidth: c.amount ? 3 : 0 }} />
                    {c.limit > 0 && <div className="absolute top-0 bottom-0 w-px bg-ink/50" style={{ left: `${(c.limit / max) * 100}%` }} aria-hidden />}
                  </div>
                </li>
              );
            })}
          </ul>
          {m.transfers > 0 && <p className="text-xs text-faint mt-3">{fmtMoney(m.transfers)} in transfers isn’t counted.</p>}
        </Card>
      )}
      {m.spent > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Card title="By how you paid"><BarList format={fmtMoney} rows={m.byMethod.map((x) => ({ key: x.method, label: x.method, value: x.amount }))} /></Card>
          <Card title="By account"><BarList format={fmtMoney} color="var(--s3)" rows={m.byAccount.map((x) => ({ key: x.accountId, label: x.name, value: x.amount }))} /></Card>
        </div>
      )}
      {m.spent > 0 && <ChartCard title="Spent each day" series={[SERIES]} rows={m.days}><ColumnChart rows={m.days} series={[SERIES]} /></ChartCard>}

      <Card title="Every entry">
        {groups.length === 0 ? <Empty icon={<Wallet size={26} />} title="Nothing this month" /> : groups.map(([date, list]) => (
          <div key={date} className="mb-3 last:mb-0">
            <div className="flex justify-between text-xs font-medium text-muted border-b border-line pb-1"><span>{fmtDateLong(date)}</span><span className="tabular-nums">{fmtMoney(spentOnDay(list))}</span></div>
            <ul className="divide-y divide-line">{list.map((s) => <EntryRow key={s.id} s={s} onOpen={() => onOpen(s)} />)}</ul>
          </div>
        ))}
      </Card>
      {budgetOpen && <BudgetModal month={month} onClose={() => setBudgetOpen(false)} />}
    </div>
  );
}


const DAY_NAMES: Record<string, string> = { Sun: 'Sunday', Mon: 'Monday', Tue: 'Tuesday', Wed: 'Wednesday', Thu: 'Thursday', Fri: 'Friday', Sat: 'Saturday' };
type Insight = { key: string; icon: ReactNode; text: ReactNode; tone?: 'good' | 'bad' };

/** Plain-language observations about a week or month, compared with the one before. */
function buildInsights(cur: MoneyRange, prev: MoneyRange, period: 'week' | 'month', today: string): Insight[] {
  const out: Insight[] = [];
  const last = period === 'week' ? 'last week' : 'last month';
  const b = (x: ReactNode) => <span className="font-semibold">{x}</span>;
  if (!cur.spent && !cur.income && !cur.invested) return out;
  if (cur.elapsed) {
    if (prev.dailyAverage > 0) {
      const d = cur.dailyAverage - prev.dailyAverage, pct = Math.round(Math.abs(d) / prev.dailyAverage * 100);
      out.push({ key: 'pace', icon: d > 0 ? <TrendingUp size={16} /> : <TrendingDown size={16} />, tone: d > 0 ? 'bad' : 'good',
        text: <>You’re spending {b(`${fmtMoney(cur.dailyAverage)} a day`)}, {pct === 0 ? 'the same as' : <>{b(`${pct}% ${d > 0 ? 'more' : 'less'}`)} than</>} {last} ({fmtMoney(prev.dailyAverage)} a day).</> });
    } else out.push({ key: 'pace', icon: <Gauge size={16} />, text: <>You’re spending {b(`${fmtMoney(cur.dailyAverage)} a day`)} so far.</> });
  }
  const top = cur.byCategory[0];
  if (top && cur.spent) out.push({ key: 'top', icon: <PieChart size={16} />, text: <>{b(top.name)} is {b(`${Math.round(top.amount / cur.spent * 100)}%`)} of your spending ({fmtMoney(top.amount)}).</> });
  const prevCat = Object.fromEntries(prev.byCategory.map((c) => [c.categoryId, c.amount]));
  const mover = cur.byCategory.map((c) => ({ ...c, diff: c.amount - (prevCat[c.categoryId] || 0) })).sort((x, y) => y.diff - x.diff)[0];
  if (mover && mover.diff > 0 && prev.spent > 0) out.push({ key: 'mover', icon: <ArrowUpRight size={16} />, tone: 'bad', text: <>{b(mover.name)} is up {b(fmtMoney(mover.diff))} on {last} ({fmtMoney(prevCat[mover.categoryId] || 0)} then).</> });
  if (cur.biggest) out.push({ key: 'big', icon: <Receipt size={16} />, text: <>Biggest expense: {b(fmtMoney(+cur.biggest.amount))}{cur.biggest.merchant ? <> on {b(cur.biggest.merchant)}</> : null}, {fmtDate(cur.biggest.date, today)}.</> });
  const often = cur.topPayees[0];
  if (often && often.count > 1) out.push({ key: 'often', icon: <Repeat size={16} />, text: <>{b(often.name)} {often.count} times, {fmtMoney(often.amount)} in all.</> });
  if (cur.elapsed > 1) out.push({ key: 'nospend', icon: <Sparkles size={16} />, tone: cur.noSpendDays ? 'good' : undefined, text: <>{b(`${cur.noSpendDays} no-spend ${cur.noSpendDays === 1 ? 'day' : 'days'}`)} out of {cur.elapsed}.</> });
  if (period === 'month' && cur.spent) {
    const heavy = cur.byWeekday.slice().sort((x, y) => y.amount - x.amount)[0];
    if (heavy.amount > 0) out.push({ key: 'weekday', icon: <CalendarDays size={16} />, text: <>You spend the most on {b(`${DAY_NAMES[heavy.day] || heavy.day}s`)} ({fmtMoney(heavy.amount)} this month).</> });
  }
  if (cur.income > 0) {
    const kept = cur.income - cur.spent - cur.invested;
    out.push(kept >= 0
      ? { key: 'kept', icon: <PiggyBank size={16} />, tone: 'good', text: <>You kept {b(`${Math.round(kept / cur.income * 100)}%`)} of what came in ({fmtMoney(kept)}) after spending and investing.</> }
      : { key: 'kept', icon: <PiggyBank size={16} />, tone: 'bad', text: <>Spending and investing are {b(fmtMoney(-kept))} more than what came in.</> });
  }
  if (cur.invested > 0) out.push({ key: 'inv', icon: <TrendingUp size={16} />, tone: 'good', text: <>{b(fmtMoney(cur.invested))} invested.</> });
  return out;
}

function InsightsTab() {
  const tables = useStore((s) => s.tables);
  const weekStartsOn = useStore((s) => s.settings.weekStartsOn);
  const today = useToday();
  const [period, setPeriod] = useState<'week' | 'month'>('week');
  const range = useMemo(() => {
    if (period === 'week') { const s = Logic.weekStart(today, weekStartsOn); return { from: s, to: Logic.addDays(s, 6), pFrom: Logic.addDays(s, -7), pTo: Logic.addDays(s, -1) }; }
    const m = today.slice(0, 8) + '01', pm = Logic.addMonths(m, -1);
    return { from: m, to: Logic.addDays(Logic.addMonths(m, 1), -1), pFrom: pm, pTo: Logic.addDays(m, -1) };
  }, [period, today, weekStartsOn]);
  const cur = useMemo(() => Logic.moneyRange(tables, range.from, range.to, today), [tables, range, today]);
  const prev = useMemo(() => Logic.moneyRange(tables, range.pFrom, range.pTo, today), [tables, range, today]);
  const insights = useMemo(() => buildInsights(cur, prev, period, today), [cur, prev, period, today]);
  const compare = useMemo(() => {
    const map = new Map<string, { key: string; name: string; now: number; before: number }>();
    cur.byCategory.forEach((c) => map.set(c.categoryId, { key: c.categoryId, name: c.name, now: c.amount, before: 0 }));
    prev.byCategory.forEach((c) => { const x = map.get(c.categoryId) || { key: c.categoryId, name: c.name, now: 0, before: 0 }; x.before = c.amount; map.set(c.categoryId, x); });
    return Array.from(map.values()).sort((a, b) => Math.max(b.now, b.before) - Math.max(a.now, a.before)).slice(0, 8);
  }, [cur, prev]);
  const weeks = useMemo(() => {
    const s = Logic.weekStart(today, weekStartsOn);
    return Array.from({ length: 8 }, (_, i) => {
      const from = Logic.addDays(s, -7 * (7 - i)), r = Logic.moneyRange(tables, from, Logic.addDays(from, 6), today);
      return { key: from, label: fmtDate(from).replace(/,.*/, ''), Spent: Math.round(r.spent), Invested: Math.round(r.invested) };
    });
  }, [tables, today, weekStartsOn]);
  const trend = useMemo(() => Logic.monthTrend(tables, today, 6), [tables, today]);
  const last = period === 'week' ? 'Last week' : 'Last month', now = period === 'week' ? 'This week' : 'This month';
  const peak = Math.max(1, ...compare.map((c) => Math.max(c.now, c.before)));
  return (
    <div className="space-y-4">
      <Segmented value={period} onChange={setPeriod} ariaLabel="Period" options={[{ value: 'week', label: 'This week' }, { value: 'month', label: 'This month' }]} />
      <Card title="What stands out">
        {insights.length === 0 ? <p className="text-sm text-muted">Nothing entered {period === 'week' ? 'this week' : 'this month'} yet. Insights appear as you log expenses.</p> : (
          <ul className="space-y-2.5">
            {insights.map((x) => (
              <li key={x.key} className="flex items-start gap-2.5 text-sm">
                <span className={`mt-0.5 shrink-0 ${x.tone === 'good' ? 'text-good' : x.tone === 'bad' ? 'text-critical' : 'text-accent'}`} aria-hidden>{x.icon}</span>
                <span>{x.text}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {compare.length > 0 && (
        <Card title={`${now} vs ${last.toLowerCase()}`} action={<span className="text-xs tabular-nums"><span className="font-semibold">{fmtMoney(cur.spent)}</span><span className="text-muted"> vs {fmtMoney(prev.spent)}</span></span>}>
          <ul className="space-y-2.5">
            {compare.map((c) => {
              const d = c.now - c.before;
              return (
                <li key={c.key}>
                  <div className="flex justify-between gap-2 text-xs mb-0.5">
                    <span className="truncate text-muted">{c.name}</span>
                    <span className="tabular-nums shrink-0">{fmtMoney(c.now)} <span className={d > 0 ? 'text-critical' : d < 0 ? 'text-good' : 'text-faint'}>{d === 0 ? '' : `${d > 0 ? '▲' : '▼'} ${fmtMoney(Math.abs(d))}`}</span></span>
                  </div>
                  <div className="h-1.5 rounded-full bg-sunken overflow-hidden mb-0.5"><div className="h-full rounded-r-full" style={{ width: `${(c.now / peak) * 100}%`, background: 'var(--s1)', minWidth: c.now ? 3 : 0 }} /></div>
                  <div className="h-1 rounded-full bg-sunken overflow-hidden"><div className="h-full rounded-r-full bg-faint" style={{ width: `${(c.before / peak) * 100}%`, minWidth: c.before ? 3 : 0 }} /></div>
                </li>
              );
            })}
          </ul>
          <p className="text-[11px] text-faint mt-3">Thick bar: {now.toLowerCase()} so far. Thin grey bar: all of {last.toLowerCase()}.</p>
        </Card>
      )}
      {cur.topPayees.length > 0 && <Card title="Top payees"><BarList format={fmtMoney} color="var(--s3)" rows={cur.topPayees.map((p) => ({ key: p.name, label: p.name, value: p.amount, note: `${p.count}×` }))} /></Card>}
      <ChartCard title="Last 8 weeks" series={[SERIES, INVESTED]} rows={weeks}><ColumnChart rows={weeks} series={[SERIES, INVESTED]} /></ChartCard>
      <ChartCard title="Last 6 months" series={[SERIES, INVESTED]} rows={trend}><ColumnChart rows={trend} series={[SERIES, INVESTED]} /></ChartCard>
    </div>
  );
}

function RefundsTab({ onOpen }: { onOpen: (s: Spend) => void }) {
  const spends = useStore((s) => s.tables.spends);
  const today = useToday();
  const onlineCall = useStore((s) => s.online_call);
  const toast = useStore((s) => s.toast);
  const r = useMemo(() => Logic.refunds(spends), [spends]);
  const received = useMemo(() => spends.filter((s) => !s.deletedAt && s.refundFrom && s.refundStatus === 'Received').sort((a, b) => (a.refundedAt < b.refundedAt ? 1 : -1)).slice(0, 15), [spends]);
  const byId = (id: string) => spends.find((s) => s.id === id)!;
  const allBack = async (ids: string[], name: string) => {
    try { await onlineCall('markRefundsReceived', { ids }); toast(`Marked everything from ${name} as received`, { tone: 'success' }); }
    catch (e) { toast((e as Error).message, { tone: 'error' }); }
  };
  return (
    <div className="space-y-4">
      <div className="card p-4 text-center">
        <div className="text-2xl font-semibold tabular-nums">{fmtMoney(r.total)}</div>
        <div className="text-xs text-muted">to get back</div>
      </div>
      {r.people.length === 0 && <Card><Empty icon={<HandCoins size={26} />} title="Nobody owes you anything">When you add an expense, tick “Someone will pay me back” to track it here.</Empty></Card>}
      {r.people.map((p) => (
        <Card key={p.name} title={`${p.name} · ${fmtMoney(p.total)}`} action={<button className="btn-ghost !min-h-0 !py-1 !px-2 text-xs" onClick={() => allBack(p.ids, p.name)}><Check size={13} /> All received</button>}>
          <ul className="divide-y divide-line -my-1">
            {p.ids.map(byId).map((s) => (
              <li key={s.id} className="flex items-center gap-2 py-2">
                <button className="flex-1 min-w-0 text-left" onClick={() => onOpen(s)}>
                  <span className="block text-sm truncate">{s.merchant || s.notes || 'Expense'}</span>
                  <span className="block text-xs text-muted">{fmtDate(s.date, today)} <SyncMark id={s.id} /></span>
                </button>
                <span className="text-sm font-medium tabular-nums shrink-0">{fmtMoney(+s.amount)}</span>
                <button className="btn-outline !min-h-0 !py-1 !px-2 text-xs shrink-0" onClick={() => markRefundReceived(s)}>Received</button>
              </li>
            ))}
          </ul>
        </Card>
      ))}
      {received.length > 0 && (
        <Card title="Paid back">
          <ul className="divide-y divide-line -my-1">
            {received.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 py-1.5 text-sm text-muted">
                <span className="min-w-0 truncate">{s.refundFrom} · {s.merchant || 'Expense'}</span>
                <span className="flex items-center gap-2 shrink-0"><span className="tabular-nums">{fmtMoney(+s.amount)}</span>
                  <button className="btn-ghost !min-h-0 !p-1" aria-label={`Mark ${s.merchant} as still owed`} title="Still owed" onClick={() => updateSpend(s, { refundStatus: 'Pending' })}><RotateCcw size={13} /></button></span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

export default function MoneyPage() {
  const review = useStore((s) => Logic.reviewQueue(s.tables.spends).length);
  const owed = useStore((s) => Logic.refunds(s.tables.spends).total);
  const [tab, setTab] = useState<'day' | 'week' | 'month' | 'tags' | 'insights' | 'refunds'>('day');
  const [editing, setEditing] = useState<Spend | null>(null);
  const [accountsOpen, setAccountsOpen] = useState(false);
  const [catsOpen, setCatsOpen] = useState(false);
  return (
    <div className="space-y-4">
      <PageHeader title="Money" actions={<><GmailSyncButton /><button className="btn-outline" onClick={() => setCatsOpen(true)}><Tags size={15} /> Categories</button><button className="btn-outline" onClick={() => setAccountsOpen(true)}><CreditCard size={15} /> Accounts</button></>} />
      <Segmented value={tab} onChange={setTab} ariaLabel="View" options={[{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: review ? `Month · ${review}` : 'Month' }, { value: 'tags', label: <span className="inline-flex items-center gap-1"><Tag size={13} /> Tags</span> }, { value: 'insights', label: <span className="inline-flex items-center gap-1"><BarChart3 size={13} /> Insights</span> }, { value: 'refunds', label: owed ? `Refunds · ${fmtMoney(owed)}` : 'Refunds' }]} />
      {tab === 'day' ? <DayTab onOpen={setEditing} /> : tab === 'week' ? <WeekTab onOpen={setEditing} /> : tab === 'month' ? <MonthTab onOpen={setEditing} /> : tab === 'tags' ? <TagsTab onOpen={setEditing} /> : tab === 'insights' ? <InsightsTab /> : <RefundsTab onOpen={setEditing} />}
      {editing && <EntryModal key={editing.id} spend={editing} onClose={() => setEditing(null)} />}
      {accountsOpen && <Modal title="Accounts and cards" onClose={() => setAccountsOpen(false)}><AccountsEditor /></Modal>}
      {catsOpen && <Modal title="Money categories" onClose={() => setCatsOpen(false)}><CategoriesEditor /></Modal>}
    </div>
  );
}
