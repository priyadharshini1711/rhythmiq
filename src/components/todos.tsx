/** Shared to-do pieces: areas, a to-do row, the edit sheet and the area manager. */
import { ArrowDown, ArrowUp, CalendarPlus, CalendarX, Check, Flag, Pencil, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Area, Priority, Todo } from '../api/types';
import { fmtDate } from '../lib/format';
import { Logic } from '../lib/logic';
import { createRec, deleteRec, deleteTodo, planTodo, setTodoDone, updateRec, updateTodo } from '../store/actions';
import { useStore, useToday, useTz } from '../store/useStore';
import { AddRow, CheckButton, DeleteButton, SyncMark } from './bits';
import { Field, Modal, Segmented, Select } from './ui';

export const AREA_COLORS = ['#c026d3', '#7c3aed', '#db2777', '#4f46e5', '#0d9488', '#ea580c', '#0284c7', '#65a30d'];

/** Areas in your order, archived ones last (or left out). */
export function useAreas(includeArchived = false): Area[] {
  const areas = useStore((s) => s.tables.areas);
  return useMemo(() => areas.filter((a) => !a.deletedAt && (includeArchived || !a.archived))
    .sort((a, b) => (a.archived ? 1 : 0) - (b.archived ? 1 : 0) || (+a.sortOrder || 0) - (+b.sortOrder || 0)), [areas, includeArchived]);
}
export function useAreaMap(): Record<string, Area> {
  const areas = useStore((s) => s.tables.areas);
  return useMemo(() => Object.fromEntries(areas.map((a) => [a.id, a])), [areas]);
}

export function AreaDot({ area }: { area?: Area }) {
  return <span aria-hidden className="inline-block h-2 w-2 rounded-full shrink-0" style={{ background: area ? area.color : 'rgb(var(--faint))', boxShadow: area ? `0 0 6px ${area.color}88` : undefined }} />;
}

const PRIORITY_TONE: Record<string, string> = { High: 'text-critical', Medium: 'text-warning', Low: 'text-faint' };
export function PriorityFlag({ p }: { p: Todo['priority'] }) {
  if (!p) return null;
  return <span className={`inline-flex items-center gap-0.5 text-xs ${PRIORITY_TONE[p]}`} title={`${p} priority`}><Flag size={11} aria-hidden />{p}</span>;
}

/** One to-do line. `mode` decides the quick action: plan it for today, or take it out of today. */
export function TodoRow({ t, mode, showArea, onOpen }: { t: Todo; mode: 'backlog' | 'today' | 'done'; showArea?: boolean; onOpen: (t: Todo) => void }) {
  const today = useToday();
  const tz = useTz();
  const areas = useAreaMap();
  const area = areas[Logic.areaOf(t)];
  const postponed = Logic.todoPostponed(t, today);
  const age = Logic.todoAge(t, today, tz);
  return (
    <li className="row rise-in flex items-start gap-3 px-2 py-2.5 cursor-pointer" onClick={() => onOpen(t)}>
      <span className="pt-0.5"><CheckButton done={t.done} label={t.done ? `Reopen ${t.title}` : `Finish ${t.title}`} onToggle={() => setTodoDone(t, !t.done)} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm break-words"><span className={`strike ${t.done ? 'is-done' : ''}`}>{t.title}</span></span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
          {showArea && area && <span className="inline-flex items-center gap-1 text-xs text-muted"><AreaDot area={area} />{area.name}</span>}
          <PriorityFlag p={t.priority} />
          {mode !== 'done' && postponed > 0 && <span className="text-xs text-warning" title="Planned for a day and not finished">Postponed {postponed}×</span>}
          {mode === 'backlog' && age > 0 && <span className="text-xs text-faint">{age}d old</span>}
          {mode === 'done' && t.doneAt && <span className="text-xs text-faint">Done {fmtDate(Logic.localDate(t.doneAt, tz), today)}</span>}
          {t.notes && <span className="text-xs text-faint truncate max-w-[200px]">{t.notes}</span>}
          <SyncMark id={t.id} />
        </span>
      </span>
      {mode === 'backlog' && !t.done && (
        <button type="button" className="btn-ghost !min-h-0 !p-1.5 shrink-0 text-accent" aria-label={`Plan ${t.title} for today`} title="Plan for today"
          onClick={(e) => { e.stopPropagation(); planTodo(t, today); }}><CalendarPlus size={15} /></button>
      )}
      {mode === 'today' && !t.done && (
        <button type="button" className="btn-ghost !min-h-0 !p-1.5 shrink-0" aria-label={`Move ${t.title} back to its backlog`} title="Back to backlog"
          onClick={(e) => { e.stopPropagation(); planTodo(t, ''); }}><CalendarX size={15} /></button>
      )}
      <DeleteButton label={`Delete ${t.title}`} onClick={() => deleteTodo(t.id)} />
    </li>
  );
}

export function TodoModal({ todo, onClose }: { todo: Todo; onClose: () => void }) {
  const areas = useAreas();
  const today = useToday();
  const [f, setF] = useState({ title: todo.title, areaId: Logic.areaOf(todo), priority: todo.priority || '', notes: todo.notes, plannedFor: todo.plannedFor || '' });
  const save = () => {
    const changes: Partial<Todo> = {};
    if (f.title !== todo.title) changes.title = f.title;
    if (f.areaId !== Logic.areaOf(todo)) changes.areaId = f.areaId;
    if (f.priority !== (todo.priority || '')) changes.priority = f.priority as Priority | '';
    if (f.notes !== todo.notes) changes.notes = f.notes;
    if (Object.keys(changes).length) updateTodo(todo.id, changes);
    if (f.plannedFor !== (todo.plannedFor || '')) planTodo(todo, f.plannedFor);
    onClose();
  };
  return (
    <Modal title="To-do" onClose={onClose} footer={<>
      <button className="btn-danger mr-auto" onClick={() => { deleteTodo(todo.id); onClose(); }}>Delete</button>
      <button className="btn-ghost" onClick={onClose}>Cancel</button>
      <button className="btn-primary" disabled={!f.title.trim()} onClick={save}>Save</button>
    </>}>
      <div className="space-y-3">
        <Field label="To-do"><input className="field" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Area"><Select value={f.areaId} onChange={(v) => setF({ ...f, areaId: v })} ariaLabel="Area" options={areas.map((a) => ({ value: a.id, label: a.name }))} /></Field>
        <Field label="Priority"><Segmented value={f.priority} onChange={(v) => setF({ ...f, priority: v })} ariaLabel="Priority"
          options={[{ value: '', label: 'None' }, { value: 'High', label: 'High' }, { value: 'Medium', label: 'Medium' }, { value: 'Low', label: 'Low' }]} /></Field>
        <Field label="Planned for" hint="Leave empty to keep it in the backlog.">
          <div className="flex gap-2">
            <input type="date" className="field flex-1" value={f.plannedFor} onChange={(e) => setF({ ...f, plannedFor: e.target.value })} />
            <button type="button" className="btn-outline" onClick={() => setF({ ...f, plannedFor: today })}>Today</button>
            {f.plannedFor && <button type="button" className="btn-ghost" onClick={() => setF({ ...f, plannedFor: '' })}>Clear</button>}
          </div>
        </Field>
        <Field label="Notes"><textarea rows={3} className="field" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        {(+todo.postponedCount || 0) > 0 && <p className="text-xs text-muted">Postponed {todo.postponedCount} {+todo.postponedCount === 1 ? 'time' : 'times'}{todo.postponedOn ? `, last planned for ${fmtDate(todo.postponedOn, today)}` : ''}.</p>}
      </div>
    </Modal>
  );
}

/** One area in the manager: shows the name, and turns into a text box when you press the pencil (or the name). */
function AreaRow({ a, first, last, openCount, onMove }: { a: Area; first: boolean; last: boolean; openCount: number; onMove: (d: number) => void }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(a.name);
  const save = () => { const v = name.trim(); if (v && v !== a.name) updateRec('areas', a.id, { name: v }, 'Rename area'); setEditing(false); };
  const cancel = () => { setName(a.name); setEditing(false); };
  return (
    <li className="flex items-center gap-2">
      <input type="color" aria-label={`Colour of ${a.name}`} title="Change colour" className="h-8 w-8 rounded-md border border-line bg-transparent shrink-0 cursor-pointer" value={a.color || '#7c3aed'}
        onChange={(e) => updateRec('areas', a.id, { color: e.target.value }, 'Change area colour')} />
      {editing ? <>
        <input autoFocus className="field flex-1 min-w-0" value={name} aria-label="Area name" onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') cancel(); }} />
        <button className="btn-primary !min-h-0 !p-1.5" aria-label="Save name" disabled={!name.trim()} onClick={save}><Check size={14} /></button>
        <button className="btn-ghost !min-h-0 !p-1.5" aria-label="Cancel" onClick={cancel}><X size={14} /></button>
      </> : <>
        <button type="button" className={`flex-1 min-w-0 text-left text-sm truncate py-1.5 ${a.archived ? 'text-muted line-through' : ''}`} onClick={() => setEditing(true)}>
          {a.name}{openCount ? <span className="text-xs text-faint"> · {openCount} open</span> : null}
        </button>
        <button className="btn-ghost !min-h-0 !p-1.5" aria-label={`Rename ${a.name}`} title="Rename" onClick={() => setEditing(true)}><Pencil size={14} /></button>
        <button className="btn-ghost !min-h-0 !p-1.5" aria-label="Move up" disabled={first} onClick={() => onMove(-1)}><ArrowUp size={14} /></button>
        <button className="btn-ghost !min-h-0 !p-1.5" aria-label="Move down" disabled={last} onClick={() => onMove(1)}><ArrowDown size={14} /></button>
        <button className="btn-ghost !min-h-0 !px-2 text-xs" onClick={() => updateRec('areas', a.id, { archived: !a.archived }, a.archived ? 'Restore area' : 'Archive area')}>{a.archived ? 'Restore' : 'Archive'}</button>
        {openCount === 0 && a.id !== 'area_personal' && <DeleteButton label={`Delete ${a.name}`} onClick={() => deleteRec('areas', a.id, 'Delete area')} />}
      </>}
    </li>
  );
}

/** Add, rename, recolour, reorder and archive areas. Deleting is only offered for an area with no open to-dos. */
export function AreasModal({ onClose }: { onClose: () => void }) {
  const areas = useAreas(true);
  const todos = useStore((s) => s.tables.todos);
  const [name, setName] = useState('');
  const open = (id: string) => todos.filter((t) => !t.deletedAt && !t.done && Logic.areaOf(t) === id).length;
  const move = (i: number, d: number) => {
    const a = areas[i], b = areas[i + d];
    if (!a || !b) return;
    updateRec('areas', a.id, { sortOrder: +b.sortOrder || i + d }, 'Reorder areas');
    updateRec('areas', b.id, { sortOrder: +a.sortOrder || i }, 'Reorder areas');
  };
  return (
    <Modal title="Edit areas" onClose={onClose}>
      <p className="text-xs text-muted mb-3">Tap a name or the pencil to rename it. The colour square changes its colour.</p>
      <ul className="space-y-2 mb-4">
        {areas.map((a, i) => <AreaRow key={a.id + a.name} a={a} first={i === 0} last={i === areas.length - 1} openCount={open(a.id)} onMove={(d) => move(i, d)} />)}
      </ul>
      <AddRow value={name} onChange={setName} placeholder="New area, e.g. Side project" onSubmit={() => { createRec('areas', { name: name.trim(), color: AREA_COLORS[areas.length % AREA_COLORS.length], archived: false }, `Add area “${name.trim()}”`); setName(''); }} />
      <p className="text-xs text-faint mt-3">Archived areas keep their to-dos and history; they are hidden from pickers.</p>
    </Modal>
  );
}
