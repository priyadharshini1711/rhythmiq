import { useState } from 'react';
import type { Category } from '../api/types';
import { spendCategories } from '../lib/format';
import { Logic } from '../lib/logic';
import { createCategory, deleteCategory, updateCategory } from '../store/actions';
import { useStore } from '../store/useStore';
import { AddRow, DeleteButton } from './bits';

/** Adds a spending category, unless one with that name exists (then returns that one). */
export function addCategory(name: string): Category | null {
  const st = useStore.getState();
  const v = name.trim();
  if (!v) return null;
  const same = spendCategories(st.tables, 'Spend').find((c) => c.name.toLowerCase() === v.toLowerCase());
  if (same) return same;
  return createCategory(v, 'Spend') as Category;
}

/** Rename, remove and add spending categories. Used in Settings and on the Money page. */
export function CategoriesEditor() {
  const tables = useStore((s) => s.tables);
  const toast = useStore((s) => s.toast);
  const [name, setName] = useState('');
  const list = spendCategories(tables, 'Spend');
  return (
    <>
      <ul className="divide-y divide-line mb-2">
        {list.map((c) => (
          <li key={c.id} className="flex items-center gap-1 py-1">
            <input key={c.name} className="flex-1 min-w-0 bg-transparent px-1 py-1.5 text-sm rounded focus:outline-none focus:ring-2 focus:ring-accent/40" aria-label={`Rename ${c.name}`} defaultValue={c.name}
              onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== c.name) updateCategory(c.id, v); else e.target.value = c.name; }} />
            {c.id !== Logic.TRANSFERS && <DeleteButton label={`Remove ${c.name}`} onClick={() => deleteCategory(c.id)} />}
          </li>
        ))}
      </ul>
      <AddRow value={name} onChange={setName} placeholder="New category" onSubmit={() => {
        if (list.some((c) => c.name.toLowerCase() === name.trim().toLowerCase())) { toast('That category already exists.', { tone: 'error' }); return; }
        addCategory(name); setName('');
      }} />
    </>
  );
}

/** A "+ New" chip that turns into a small input: type a name, press Enter, and onAdd gets the new category. */
export function NewCategoryChip({ onAdd }: { onAdd: (c: Category) => void }) {
  const [name, setName] = useState<string | null>(null);
  if (name === null) return <button type="button" className="chip !border-dashed hover:bg-accent-soft/60" onClick={() => setName('')}>+ New</button>;
  return (
    <form className="inline-flex gap-1" onSubmit={(e) => { e.preventDefault(); const c = addCategory(name); if (c) onAdd(c); setName(null); }}>
      <input autoFocus className="field !min-h-0 !py-0.5 !w-32 text-xs" placeholder="Category name" aria-label="New category name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setName(null); }} />
      <button className="chip !bg-accent !text-white" disabled={!name.trim()}>Add</button>
    </form>
  );
}
