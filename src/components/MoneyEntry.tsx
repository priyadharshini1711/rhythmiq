import { useMemo, useState } from 'react';
import type { Account, AccountType, PayMethod, Tables } from '../api/types';
import { spendCategories } from '../lib/format';
import { Logic } from '../lib/logic';
import { createAccount, createSpend, deleteAccount, updateAccount } from '../store/actions';
import { autoTag, joinTags, TagInput } from './Tags';
import { useStore, useToday } from '../store/useStore';
import { AddRow, DeleteButton } from './bits';
import { Segmented, Select } from './ui';

export const METHODS: PayMethod[] = ['Cash', 'Card', 'UPI', 'Net banking', 'Other'];
const ACCOUNT_TYPES: AccountType[] = ['Bank', 'Card', 'Cash', 'Wallet'];
const LAST = 'rhythmiq.lastPayment';

export function liveAccounts(tables: Tables): Account[] {
  return tables.accounts.filter((a) => !a.deletedAt).sort((a, b) => (+a.sortOrder || 0) - (+b.sortOrder || 0));
}
/** Accounts that make sense for a payment method: cards for Card, banks for UPI and net banking. */
export function accountsFor(tables: Tables, method: PayMethod | ''): Account[] {
  const all = liveAccounts(tables);
  const types: Record<string, AccountType[]> = { Cash: ['Cash'], Card: ['Card'], UPI: ['Bank', 'Wallet'], 'Net banking': ['Bank'] };
  const fit = method && types[method] ? all.filter((a) => types[method].includes(a.type)) : all;
  return fit.length ? fit : all;
}

function readLast(): Record<string, { method: PayMethod; accountId: string }> {
  try { return JSON.parse(localStorage.getItem(LAST) || '{}'); } catch { return {}; }
}

/** Built for entering the day's spends at night: the method and account stay set between entries. */
export function EntryForm({ date, autoFocus, onSaved }: { date?: string; autoFocus?: boolean; onSaved?: () => void }) {
  const tables = useStore((s) => s.tables);
  const today = useToday();
  const last = readLast();
  // Income is not tracked: an entry is either money spent or money invested.
  const [type, setType] = useState<'Expense' | 'Invested'>('Expense');
  const [amount, setAmount] = useState('');
  const [what, setWhat] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [method, setMethod] = useState<PayMethod>((last.Expense && last.Expense.method) || 'UPI');
  const [accountId, setAccountId] = useState((last.Expense && last.Expense.accountId) || '');
  const [refundable, setRefundable] = useState(false);
  const [refundFrom, setRefundFrom] = useState('');
  // Tags stay set between entries, so a run of house-setup spends needs them once. They start from the tag you are tagging with now.
  const settings = useStore((s) => s.settings);
  const [tags, setTags] = useState(() => autoTag(settings, date || today));
  const people = useRefundPeople();
  const accounts = accountsFor(tables, method);
  const account = accounts.find((a) => a.id === accountId) ? accountId : (accounts[0] ? accounts[0].id : '');
  const cats = spendCategories(tables).filter((c) => c.id !== Logic.INVESTMENTS);

  const switchType = (t: 'Expense' | 'Invested') => {
    setType(t);
    setCategoryId('');
    const l = readLast()[t];
    if (l) { setMethod(l.method); setAccountId(l.accountId); } else if (t === 'Invested') setMethod('Net banking');
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!(+amount > 0)) return;
    createSpend({ type: 'Expense', amount: +amount, merchant: what.trim(), categoryId: type === 'Invested' ? Logic.INVESTMENTS : categoryId, method, accountId: account, date: date || today, refundFrom: type === 'Expense' && refundable ? refundFrom.trim() : '', tags: joinTags([tags]) });
    try { localStorage.setItem(LAST, JSON.stringify({ ...readLast(), [type]: { method, accountId: account } })); } catch { /* only a convenience */ }
    setAmount(''); setWhat(''); setCategoryId(''); setRefundable(false); setRefundFrom('');
    onSaved?.();
  };

  return (
    <form className="space-y-2" onSubmit={save}>
      <Segmented value={type} onChange={switchType} ariaLabel="Spent or invested" options={[{ value: 'Expense', label: 'Spent' }, { value: 'Invested', label: 'Invested' }]} />
      <div className="flex gap-2">
        <input autoFocus={autoFocus} type="number" inputMode="decimal" min={0} step="0.01" className="field !w-28 shrink-0" placeholder="₹ Amount" aria-label="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <input className="field flex-1 min-w-0" placeholder={type === 'Invested' ? 'Where? (SIP, stocks, FD…)' : 'What on?'} aria-label={type === 'Invested' ? 'Invested in' : 'What it was for'} value={what} onChange={(e) => setWhat(e.target.value)} />
      </div>
      {type === 'Expense' && <Select ariaLabel="Category" value={categoryId} onChange={setCategoryId} options={[{ value: '', label: 'Category' }, ...cats.map((c) => ({ value: c.id, label: c.name }))]} />}
      <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Paid by">
        {METHODS.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => setMethod(m)}
            className={`rounded-md px-2.5 py-1.5 text-xs font-medium border ${method === m ? 'border-accent bg-accent-soft' : 'border-line text-muted'}`}>{m}</button>
        ))}
      </div>
      {type === 'Expense' && (
        <div className="flex items-center gap-2 flex-wrap">
          <label className="flex items-center gap-1.5 text-xs text-muted cursor-pointer"><input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={refundable} onChange={(e) => setRefundable(e.target.checked)} /> Someone will pay me back</label>
          {refundable && <RefundWho value={refundFrom} onChange={setRefundFrom} people={people} />}
        </div>
      )}
      <TagInput value={tags} onChange={setTags} compact />
      <div className="flex gap-2">
        <Select ariaLabel="Account" className="flex-1 min-w-0" value={account} onChange={setAccountId} options={accounts.length ? accounts.map((a) => ({ value: a.id, label: a.name })) : [{ value: '', label: 'No accounts yet' }]} />
        <button className="btn-primary shrink-0" disabled={!(+amount > 0) || (refundable && type === 'Expense' && !refundFrom.trim())}>Add</button>
      </div>
    </form>
  );
}

/** Who has paid you back before, plus the usual two, offered as quick picks. */
export function useRefundPeople(): string[] {
  const spends = useStore((s) => s.tables.spends);
  return useMemo(() => {
    const seen = new Map<string, string>();
    ['Office', 'Father'].concat(spends.filter((s) => s.refundFrom && !s.deletedAt).map((s) => s.refundFrom)).forEach((n) => { const k = n.trim().toLowerCase(); if (k && !seen.has(k)) seen.set(k, n.trim()); });
    return Array.from(seen.values());
  }, [spends]);
}

export function RefundWho({ value, onChange, people }: { value: string; onChange: (v: string) => void; people: string[] }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      {people.slice(0, 5).map((p) => (
        <button key={p} type="button" aria-pressed={value.toLowerCase() === p.toLowerCase()} onClick={() => onChange(p)}
          className={`rounded-md px-2 py-1 text-xs border ${value.toLowerCase() === p.toLowerCase() ? 'border-accent bg-accent-soft' : 'border-line text-muted'}`}>{p}</button>
      ))}
      <input className="field !w-28 !min-h-0 !py-1 !text-xs" placeholder="Someone else" aria-label="Who pays you back" value={people.some((p) => p.toLowerCase() === value.toLowerCase()) ? '' : value} onChange={(e) => onChange(e.target.value)} />
    </span>
  );
}

export function AccountsEditor() {
  const tables = useStore((s) => s.tables);
  const toast = useStore((s) => s.toast);
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('Bank');
  const list = useMemo(() => liveAccounts(tables), [tables]);
  return (
    <div>
      <ul className="divide-y divide-line mb-2">
        {list.map((a) => (
          <li key={a.id} className="flex items-center gap-2 py-1">
            <input key={a.name} className="flex-1 min-w-0 bg-transparent px-1 py-1.5 text-sm rounded focus:outline-none focus:ring-2 focus:ring-accent/40" aria-label={`Rename ${a.name}`} defaultValue={a.name}
              onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== a.name) updateAccount(a.id, { name: v }); else e.target.value = a.name; }} />
            <Select<AccountType> ariaLabel={`${a.name} type`} className="!w-24 !min-h-0 !py-1" value={a.type} options={ACCOUNT_TYPES} onChange={(v) => updateAccount(a.id, { type: v })} />
            <DeleteButton label={`Remove ${a.name}`} onClick={() => deleteAccount(a.id)} />
          </li>
        ))}
      </ul>
      <AddRow value={name} onChange={setName} placeholder="Add an account or card" onSubmit={() => {
        if (list.some((a) => a.name.toLowerCase() === name.trim().toLowerCase())) { toast('That account already exists.', { tone: 'error' }); return; }
        createAccount(name.trim(), type); setName('');
      }}>
        <Select<AccountType> ariaLabel="Account type" className="!w-24" value={type} options={ACCOUNT_TYPES} onChange={setType} />
      </AddRow>
      <p className="text-xs text-faint mt-2">For example: HDFC Savings (Bank), ICICI Credit Card (Card).</p>
    </div>
  );
}
