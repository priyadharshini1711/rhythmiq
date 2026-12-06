import { ExternalLink, History, Settings2, ShoppingCart } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { BuyItem, Horizon, Priority } from '../api/types';
import { AddRow, DeleteButton, SyncMark } from '../components/bits';
import { Card, Empty, Field, Modal, PageHeader, Segmented, Select } from '../components/ui';
import { fmtDate, fmtMoney, spendCategories } from '../lib/format';
import { createBuyItem, createRec, deleteBuyItem, deleteRec, updateBuyItem, updateRec } from '../store/actions';
import { useStore, useToday } from '../store/useStore';

const RANK: Record<string, number> = { High: 0, Medium: 1, Low: 2 };
type Term = Horizon | 'All';

function useBuyCategories() {
  const cats = useStore((s) => s.tables.buyCategories);
  return useMemo(() => cats.filter((c) => !c.deletedAt).sort((a, b) => (+a.sortOrder || 0) - (+b.sortOrder || 0)), [cats]);
}

function ItemModal({ item, onClose }: { item: BuyItem; onClose: () => void }) {
  const cats = useBuyCategories();
  const [f, setF] = useState({ name: item.name, horizon: (item.horizon || 'Short') as Horizon, price: item.price === '' ? '' : String(item.price), priority: item.priority, link: item.link, notes: item.notes, categoryId: item.categoryId || '' });
  const save = () => {
    updateBuyItem(item.id, { name: f.name.trim(), horizon: f.horizon, price: f.price === '' ? '' : +f.price, priority: f.priority, link: f.link.trim(), notes: f.notes, categoryId: f.categoryId });
    onClose();
  };
  return (
    <Modal title="Item" onClose={onClose} footer={<>
      <button className="btn-danger mr-auto" onClick={() => { deleteBuyItem(item.id); onClose(); }}>Delete</button>
      <button className="btn-ghost" onClick={onClose}>Cancel</button>
      <button className="btn-primary" disabled={!f.name.trim()} onClick={save}>Save</button>
    </>}>
      <div className="space-y-3">
        <Field label="Item"><input className="field" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category"><Select value={f.categoryId} onChange={(v) => setF({ ...f, categoryId: v })} options={[{ value: '', label: 'Uncategorised' }, ...cats.map((c) => ({ value: c.id, label: c.name }))]} /></Field>
          <Field label="When"><Segmented value={f.horizon} onChange={(v) => setF({ ...f, horizon: v })} ariaLabel="Term" options={[{ value: 'Short', label: 'Short' }, { value: 'Long', label: 'Long' }]} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Expected price (₹)"><input type="number" min={0} inputMode="decimal" className="field" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field>
          <Field label="Priority"><Select<Priority> value={f.priority} onChange={(v) => setF({ ...f, priority: v })} options={['High', 'Medium', 'Low']} /></Field>
        </div>
        <Field label="Link"><input type="url" className="field" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} placeholder="https://" /></Field>
        <Field label="Notes"><textarea rows={2} className="field" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

function BoughtModal({ item, onClose }: { item: BuyItem; onClose: () => void }) {
  const tables = useStore((s) => s.tables);
  const onlineCall = useStore((s) => s.online_call);
  const toast = useStore((s) => s.toast);
  const [amount, setAmount] = useState(item.price === '' ? '' : String(item.price));
  const [category, setCategory] = useState('cat_spend_shopping');
  const [busy, setBusy] = useState(false);
  const finish = async (recordSpend: boolean) => {
    setBusy(true);
    try {
      await onlineCall('markBought', { id: item.id, recordSpend, amount: +amount, categoryId: category, actualPrice: amount === '' ? '' : +amount });
      toast(recordSpend ? 'Bought, and added to Money' : 'Marked as bought', { tone: 'success' });
      onClose();
    } catch (e) { toast((e as Error).message, { tone: 'error' }); }
    finally { setBusy(false); }
  };
  return (
    <Modal title={`Bought “${item.name}”`} onClose={onClose} footer={<>
      <button className="btn-ghost" disabled={busy} onClick={() => finish(false)}>Just mark bought</button>
      <button className="btn-primary" disabled={busy || !(+amount > 0)} onClick={() => finish(true)}>Add to Money</button>
    </>}>
      <p className="text-sm text-muted mb-3">What did it actually cost? You can also record it as an expense.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Paid (₹)" hint={item.price !== '' ? `Expected ${fmtMoney(+item.price)}` : undefined}><input type="number" min={0} inputMode="decimal" className="field" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Field label="Expense category"><Select value={category} onChange={setCategory} options={spendCategories(tables).map((c) => ({ value: c.id, label: c.name }))} /></Field>
      </div>
    </Modal>
  );
}

function CategoriesModal({ onClose }: { onClose: () => void }) {
  const cats = useBuyCategories();
  const items = useStore((s) => s.tables.buyList);
  const [name, setName] = useState('');
  return (
    <Modal title="Buy-list categories" onClose={onClose}>
      <ul className="space-y-2 mb-4">
        {cats.map((c) => {
          const n = items.filter((i) => !i.deletedAt && i.status === 'To buy' && i.categoryId === c.id).length;
          return (
            <li key={c.id} className="flex items-center gap-2">
              <input className="field flex-1 min-w-0" defaultValue={c.name} aria-label="Category name" onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== c.name) updateRec('buyCategories', c.id, { name: v }, 'Rename category'); }} />
              <span className="text-xs text-faint w-14 text-right">{n} open</span>
              <DeleteButton label={`Delete ${c.name}`} onClick={() => deleteRec('buyCategories', c.id, 'Delete category')} />
            </li>
          );
        })}
      </ul>
      <AddRow value={name} onChange={setName} placeholder="New category" onSubmit={() => { createRec('buyCategories', { name: name.trim() }, `Add “${name.trim()}”`); setName(''); }} />
      <p className="text-xs text-faint mt-3">Items in a deleted category show under Uncategorised.</p>
    </Modal>
  );
}

export default function BuyListPage() {
  const items = useStore((s) => s.tables.buyList);
  const cats = useBuyCategories();
  const today = useToday();
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [editing, setEditing] = useState<BuyItem | null>(null);
  const [buying, setBuying] = useState<BuyItem | null>(null);
  const [managing, setManaging] = useState(false);
  const [tab, setTab] = useState<Term>('All');
  const [view, setView] = useState<'list' | 'history'>('list');
  const live = items.filter((i) => !i.deletedAt && (tab === 'All' || (i.horizon || 'Short') === tab));
  const toBuy = live.filter((i) => i.status === 'To buy').sort((a, b) => RANK[a.priority] - RANK[b.priority] || (a.createdAt < b.createdAt ? -1 : 1));
  const bought = live.filter((i) => i.status === 'Bought').sort((a, b) => (a.boughtAt < b.boughtAt ? 1 : -1));
  const total = toBuy.reduce((n, i) => n + (+i.price || 0), 0);
  const known = new Set(cats.map((c) => c.id));
  const groups = [...cats.map((c) => ({ id: c.id, name: c.name })), { id: '', name: 'Uncategorised' }]
    .map((g) => ({ ...g, items: toBuy.filter((i) => (g.id ? i.categoryId === g.id : !i.categoryId || !known.has(i.categoryId))) }))
    .filter((g) => g.items.length);
  const spentBought = bought.reduce((n, i) => n + (+(i.actualPrice === '' ? 0 : i.actualPrice) || 0), 0);

  return (
    <div className="space-y-4">
      <PageHeader title="Buy List" subtitle={toBuy.length ? `${toBuy.length} to buy${total ? ` · about ${fmtMoney(total)}` : ''}` : undefined}
        actions={<button className="btn-outline" onClick={() => setManaging(true)}><Settings2 size={15} /> Categories</button>} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented value={tab} onChange={setTab} ariaLabel="Term" options={[{ value: 'All', label: 'All' }, { value: 'Short', label: 'Short-term' }, { value: 'Long', label: 'Long-term' }]} />
        <Segmented value={view} onChange={setView} ariaLabel="Show" options={[{ value: 'list', label: 'To buy' }, { value: 'history', label: <span className="inline-flex items-center gap-1"><History size={13} /> Bought</span> }]} />
      </div>
      {view === 'list' && <>
        <div className="card p-3">
          <AddRow value={name} onChange={setName} placeholder={tab === 'Long' ? 'Something to save up for' : 'Something to buy'}
            onSubmit={() => { createBuyItem(name.trim(), price === '' ? '' : +price, 'Medium', tab === 'Long' ? 'Long' : 'Short', categoryId); setName(''); setPrice(''); }}>
            <select className="field !w-auto max-w-[8.5rem]" aria-label="Category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
              <option value="">Category</option>
              {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <input type="number" min={0} inputMode="decimal" className="field !w-20" placeholder="₹" aria-label="Price" value={price} onChange={(e) => setPrice(e.target.value)} />
          </AddRow>
        </div>
        {toBuy.length === 0 && <Card><Empty icon={<ShoppingCart size={26} />} title="Nothing to buy">Add things above, grouped by category.</Empty></Card>}
        {groups.map((g) => (
          <Card key={g.id || 'none'} title={g.name} action={<span className="text-xs text-muted tabular-nums">{g.items.length} · {fmtMoney(g.items.reduce((n, i) => n + (+i.price || 0), 0))}</span>}>
            <div className="-mx-2">
              {g.items.map((i) => (
                <div key={i.id} className="row flex items-center gap-3 px-2 py-2.5 cursor-pointer" onClick={() => setEditing(i)}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm break-words">{i.name}</span>
                    <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                      <span className={`chip !py-0 ${i.horizon === 'Long' ? '' : '!text-accent'}`}>{i.horizon === 'Long' ? 'Long' : 'Short'}</span>
                      <span className={i.priority === 'High' ? 'text-serious font-medium' : ''}>{i.priority}</span>
                      {i.price !== '' && <span className="tabular-nums">{fmtMoney(+i.price)}</span>}
                      {/^https?:\/\//i.test(i.link) && <a href={i.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 underline" onClick={(e) => e.stopPropagation()}><ExternalLink size={11} aria-hidden /> Link</a>}
                      <SyncMark id={i.id} />
                    </span>
                  </span>
                  <button className="btn-outline !min-h-0 !py-1.5 shrink-0" onClick={(e) => { e.stopPropagation(); setBuying(i); }}>Bought</button>
                </div>
              ))}
            </div>
          </Card>
        ))}
      </>}
      {view === 'history' && (
        <Card title="Bought" action={spentBought ? <span className="text-xs text-muted">{fmtMoney(spentBought)} paid</span> : undefined}>
          {bought.length === 0 ? <p className="text-sm text-muted">Nothing bought yet.</p> : (
            <ul className="divide-y divide-line">
              {bought.map((i) => {
                const cat = cats.find((c) => c.id === i.categoryId);
                const diff = i.actualPrice !== '' && i.price !== '' ? +i.actualPrice - +i.price : null;
                return (
                  <li key={i.id} className="flex items-center justify-between gap-3 py-2 text-sm cursor-pointer" onClick={() => setEditing(i)}>
                    <span className="min-w-0">
                      <span className="block truncate">{i.name}</span>
                      <span className="block text-xs text-muted">{fmtDate(i.boughtAt.slice(0, 10), today)}{cat ? ` · ${cat.name}` : ''}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block tabular-nums">{i.actualPrice !== '' ? fmtMoney(+i.actualPrice) : '–'}</span>
                      {diff !== null && diff !== 0 && <span className={`block text-xs ${diff > 0 ? 'text-warning' : 'text-good'}`}>{diff > 0 ? '+' : '−'}{fmtMoney(Math.abs(diff))} vs plan</span>}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}
      {editing && <ItemModal key={editing.id} item={editing} onClose={() => setEditing(null)} />}
      {buying && <BoughtModal key={buying.id} item={buying} onClose={() => setBuying(null)} />}
      {managing && <CategoriesModal onClose={() => setManaging(false)} />}
    </div>
  );
}
