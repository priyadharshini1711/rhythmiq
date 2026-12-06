import { ArrowDown, ArrowUp, Copy, FolderPlus, Pencil, Plus, Repeat } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { RoutineItem, RoutinePlan, RoutineSection } from '../api/types';
import { DeleteButton, SyncMark } from '../components/bits';
import { Heatmap } from '../components/charts';
import { Card, Empty, Field, Modal, PageHeader, Select } from '../components/ui';
import { daysLabel, fmtDate, WEEKDAYS } from '../lib/format';
import { Logic } from '../lib/logic';
import { createRec, createRoutineItem, createRoutinePlan, deleteRec, deleteRoutineItem, deleteRoutinePlan, updateRec, updateRoutineItem, updateRoutinePlan } from '../store/actions';
import { useStore, useToday } from '../store/useStore';

function DayPicker({ days, onChange }: { days: number[]; onChange: (d: number[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1" role="group" aria-label="Days">
      <button type="button" aria-pressed={!days.length} className={`rounded-md px-2 py-1.5 text-xs font-medium border ${!days.length ? 'border-accent bg-accent-soft' : 'border-line text-muted'}`} onClick={() => onChange([])}>Every day</button>
      {WEEKDAYS.map((d, i) => (
        <button key={d} type="button" aria-pressed={days.includes(i)} className={`rounded-md px-2 py-1.5 text-xs font-medium border ${days.includes(i) ? 'border-accent bg-accent-soft' : 'border-line text-muted'}`}
          onClick={() => { const next = days.includes(i) ? days.filter((x) => x !== i) : [...days, i]; onChange(next.length === 7 ? [] : next); }}>{d}</button>
      ))}
    </div>
  );
}

function ItemModal({ item, planId, sections, sectionId: initialSection = '', onClose }: { item?: RoutineItem; planId: string; sections: RoutineSection[]; sectionId?: string; onClose: () => void }) {
  const [name, setName] = useState(item ? item.name : '');
  const [sectionId, setSectionId] = useState(item ? item.sectionId || '' : initialSection);
  const [days, setDays] = useState<number[]>(item ? item.days || [] : []);
  const [time, setTime] = useState(item ? item.time : '');
  const save = () => {
    if (item) updateRoutineItem(item.id, { name: name.trim(), days, time, ...(sectionId !== (item.sectionId || '') ? { sectionId } : {}) }); else createRoutineItem(planId, name.trim(), days, time, sectionId);
    onClose();
  };
  return (
    <Modal title={item ? 'Edit routine item' : 'Add to routine'} onClose={onClose} footer={<>
      {item && <button className="btn-danger mr-auto" onClick={() => { deleteRoutineItem(item.id); onClose(); }}>Remove</button>}
      <button className="btn-ghost" onClick={onClose}>Cancel</button>
      <button className="btn-primary" disabled={!name.trim()} onClick={save}>Save</button>
    </>}>
      <div className="space-y-3">
        <Field label="What"><input autoFocus={!item} className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Walk 30 minutes" /></Field>
        <div><span className="label">Which days</span><DayPicker days={days} onChange={setDays} /></div>
        {sections.length > 0 && <Field label="Section"><Select value={sectionId} onChange={setSectionId} ariaLabel="Section" options={[{ value: '', label: 'General' }, ...sections.map((x) => ({ value: x.id, label: x.name }))]} /></Field>}
        <Field label="Time (optional)"><input type="time" className="field" value={time} onChange={(e) => setTime(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function PlanModal({ plan, plans, onClose, onCreated }: { plan?: RoutinePlan; plans: RoutinePlan[]; onClose: () => void; onCreated: (id: string) => void }) {
  const today = useToday();
  const nextMonth = Logic.addMonths(today.slice(0, 8) + '01', 1);
  const current = Logic.activePlan(plans, today);
  const [name, setName] = useState(plan ? plan.name : '');
  const [startDate, setStartDate] = useState(plan ? plan.startDate : (current ? nextMonth : today));
  const [copyFrom, setCopyFrom] = useState(current ? current.id : '');
  const save = () => {
    if (plan) updateRoutinePlan(plan.id, { name: name.trim(), startDate });
    else onCreated(createRoutinePlan(name.trim(), startDate, copyFrom).id);
    onClose();
  };
  return (
    <Modal title={plan ? 'Edit plan' : 'New routine plan'} onClose={onClose} footer={<>
      {plan && <button className="btn-danger mr-auto" onClick={() => { deleteRoutinePlan(plan.id); onClose(); }}>Delete plan</button>}
      <button className="btn-ghost" onClick={onClose}>Cancel</button>
      <button className="btn-primary" disabled={!name.trim() || !startDate} onClick={save}>Save</button>
    </>}>
      <div className="space-y-3">
        <Field label="Name"><input autoFocus={!plan} className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="January routine" /></Field>
        <Field label="Starts on" hint="It replaces the previous plan from this date. Past days keep the plan they had."><input type="date" className="field" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></Field>
        {!plan && plans.length > 0 && (
          <Field label="Start from" hint="Copy an existing plan's items, then edit them.">
            <Select value={copyFrom} onChange={setCopyFrom} options={[{ value: '', label: 'An empty plan' }, ...plans.map((p) => ({ value: p.id, label: `Copy of ${p.name}` }))]} />
          </Field>
        )}
      </div>
    </Modal>
  );
}

export default function RoutinesPage() {
  const tables = useStore((s) => s.tables);
  const today = useToday();
  const plans = useMemo(() => tables.routinePlans.filter((p) => !p.deletedAt).sort((a, b) => (a.startDate < b.startDate ? 1 : -1)), [tables.routinePlans]);
  const active = Logic.activePlan(plans, today);
  const [selectedId, setSelectedId] = useState<string>('');
  const selected = plans.find((p) => p.id === selectedId) || active || plans[0];
  const [editingItem, setEditingItem] = useState<RoutineItem | 'new' | null>(null);
  const [newIn, setNewIn] = useState('');
  const [sectionName, setSectionName] = useState('');
  const sections = selected ? tables.routineSections.filter((x) => x.planId === selected.id && !x.deletedAt).sort((a, b) => (+a.sortOrder || 0) - (+b.sortOrder || 0)) : [];
  const moveSection = (i: number, d: number) => {
    const a = sections[i], b = sections[i + d];
    if (!a || !b) return;
    updateRec('routineSections', a.id, { sortOrder: +b.sortOrder || i + d }, 'Reorder sections');
    updateRec('routineSections', b.id, { sortOrder: +a.sortOrder || i }, 'Reorder sections');
  };
  const [editingPlan, setEditingPlan] = useState<RoutinePlan | 'new' | null>(null);
  const items = selected ? tables.routineItems.filter((i) => i.planId === selected.id && !i.deletedAt).sort((a, b) => (+a.sortOrder || 0) - (+b.sortOrder || 0)) : [];
  const stats = useMemo(() => (selected ? Logic.planStats(tables, selected.id, today, 120) : null), [tables, selected, today]);
  const label = (p: RoutinePlan) => (active && p.id === active.id ? 'Active' : p.startDate > today ? `Starts ${fmtDate(p.startDate, today)}` : 'Past');

  return (
    <div className="space-y-4">
      <PageHeader title="Routines" subtitle="Your daily routine, as plans that start on a date. Change it any month without losing history."
        actions={<button className="btn-primary" onClick={() => setEditingPlan('new')}><Plus size={15} /> New plan</button>} />

      {plans.length === 0 && <Card><Empty icon={<Repeat size={26} />} title="No routine yet" action={<button className="btn-primary" onClick={() => setEditingPlan('new')}>Create your first plan</button>}>For example: ten things a day, starting today.</Empty></Card>}

      {plans.length > 0 && (
        <div className="flex gap-2 overflow-x-auto scrollbar-none -mx-1 px-1 pb-1" role="tablist" aria-label="Plans">
          {plans.map((p) => (
            <button key={p.id} role="tab" aria-selected={selected && p.id === selected.id} onClick={() => setSelectedId(p.id)}
              className={`shrink-0 rounded-lg border px-3 py-2 text-left ${selected && p.id === selected.id ? 'border-accent bg-accent-soft' : 'border-line bg-surface'}`}>
              <span className="block text-sm font-medium">{p.name}</span>
              <span className="block text-xs text-muted">{label(p)} · from {fmtDate(p.startDate, today)}</span>
            </button>
          ))}
        </div>
      )}

      {selected && (
        <>
          <Card title={selected.name} action={<span className="flex gap-1">
            <button className="btn-ghost !min-h-0 !p-1.5" aria-label="Copy into a new plan" title="Copy into a new plan" onClick={() => setEditingPlan('new')}><Copy size={14} /></button>
            <button className="btn-ghost !min-h-0 !p-1.5" aria-label="Edit plan" onClick={() => setEditingPlan(selected)}><Pencil size={14} /></button>
          </span>}>
            <p className="text-xs text-muted -mt-2 mb-3">{label(selected)} · from {fmtDate(selected.startDate, today)} · {items.length} items <SyncMark id={selected.id} /></p>
            {items.length === 0 && <p className="text-sm text-muted mb-2">No items yet. A copied plan fills in after it syncs.</p>}
            {[{ id: '', name: sections.length ? 'General' : '' } as Pick<RoutineSection, 'id' | 'name'>, ...sections].map((sec, si) => {
              const known = new Set(sections.map((x) => x.id));
              const its = items.filter((i) => (sec.id ? i.sectionId === sec.id : !i.sectionId || !known.has(i.sectionId)));
              if (!sec.id && !its.length && sections.length) return null;
              return (
                <div key={sec.id || 'general'} className="mb-3">
                  {sec.name && (
                    <div className="flex items-center gap-1 border-b border-line pb-1 mb-1">
                      {sec.id ? <input className="flex-1 min-w-0 bg-transparent text-xs font-semibold uppercase tracking-wide text-muted outline-none focus:text-ink" defaultValue={sec.name} aria-label="Section name"
                        onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== sec.name) updateRec('routineSections', sec.id, { name: v }, 'Rename section'); }} />
                        : <span className="flex-1 text-xs font-semibold uppercase tracking-wide text-muted">{sec.name}</span>}
                      <span className="text-xs text-faint tabular-nums mr-1">{its.length}</span>
                      {sec.id && <>
                        <button className="btn-ghost !min-h-0 !p-1" aria-label="Move section up" disabled={si === 1} onClick={() => moveSection(si - 1, -1)}><ArrowUp size={13} /></button>
                        <button className="btn-ghost !min-h-0 !p-1" aria-label="Move section down" disabled={si === sections.length} onClick={() => moveSection(si - 1, 1)}><ArrowDown size={13} /></button>
                        <button className="btn-ghost !min-h-0 !p-1" aria-label={`Add to ${sec.name}`} onClick={() => { setNewIn(sec.id); setEditingItem('new'); }}><Plus size={13} /></button>
                        <DeleteButton label={`Delete section ${sec.name} (its items move to General)`} onClick={() => deleteRec('routineSections', sec.id, 'Delete section')} />
                      </>}
                    </div>
                  )}
                  <ul className="divide-y divide-line">
                    {its.map((i) => (
                      <li key={i.id} className="flex items-center gap-2 py-2 cursor-pointer" onClick={() => setEditingItem(i)}>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm break-words">{i.name}</span>
                          <span className="block text-xs text-muted">{daysLabel(i.days)}{i.time ? ` · ${i.time}` : ''} <SyncMark id={i.id} /></span>
                        </span>
                        {sections.length > 0 && (
                          <select className="field !w-auto !min-h-0 !py-1 text-xs" aria-label={`Section of ${i.name}`} value={i.sectionId && known.has(i.sectionId) ? i.sectionId : ''}
                            onClick={(e) => e.stopPropagation()} onChange={(e) => updateRoutineItem(i.id, { sectionId: e.target.value })}>
                            <option value="">General</option>
                            {sections.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                          </select>
                        )}
                        <DeleteButton label={`Remove ${i.name}`} onClick={() => deleteRoutineItem(i.id)} />
                      </li>
                    ))}
                    {sec.id && !its.length && <li className="py-2 text-xs text-faint">Empty section. Add items with +, or move them here.</li>}
                  </ul>
                </div>
              );
            })}
            <div className="flex flex-wrap gap-2 mt-3">
              <button className="btn-outline" onClick={() => { setNewIn(''); setEditingItem('new'); }}><Plus size={15} /> Add item</button>
              <form className="flex gap-2 flex-1 min-w-[220px]" onSubmit={(e) => { e.preventDefault(); if (!sectionName.trim()) return; createRec('routineSections', { planId: selected.id, name: sectionName.trim() }, `Add section “${sectionName.trim()}”`); setSectionName(''); }}>
                <input className="field flex-1 min-w-0" placeholder="New section, e.g. Oral care" aria-label="New section" value={sectionName} onChange={(e) => setSectionName(e.target.value)} />
                <button className="btn-ghost" disabled={!sectionName.trim()}><FolderPlus size={15} /> Section</button>
              </form>
            </div>
          </Card>

          {stats && selected.startDate <= today && (
            <Card title="How it’s going">
              <dl className="grid grid-cols-2 gap-2 mb-3 text-center">
                <div><dd className="text-xl font-semibold tabular-nums">{stats.pct === null ? '–' : `${stats.pct}%`}</dd><dt className="text-xs text-muted">Done, last 120 days</dt></div>
                <div><dd className="text-xl font-semibold tabular-nums">{stats.streak}</dd><dt className="text-xs text-muted">Days in a row, all done</dt></div>
              </dl>
              <Heatmap days={119} today={today} statusFor={(d) => { const r = stats.byDate[d]; if (!r) return 'none'; return r.done === r.total ? 'done' : r.done ? 'skipped' : d < today ? 'missed' : 'none'; }} />
              <p className="text-[11px] text-faint mt-2">Green: everything done. Grey: some done. Red: nothing done.</p>
            </Card>
          )}
        </>
      )}

      {editingItem && selected && <ItemModal key={editingItem === 'new' ? 'new' : editingItem.id} item={editingItem === 'new' ? undefined : editingItem} planId={selected.id} sections={sections} sectionId={newIn} onClose={() => setEditingItem(null)} />}
      {editingPlan && <PlanModal plan={editingPlan === 'new' ? undefined : editingPlan} plans={plans} onClose={() => setEditingPlan(null)} onCreated={setSelectedId} />}
    </div>
  );
}
