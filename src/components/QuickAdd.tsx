import { useState } from 'react';
import type { Meal } from '../api/types';
import { createFood, createTodo, today } from '../store/actions';
import { useStore } from '../store/useStore';
import { EntryForm } from './MoneyEntry';
import { useAreas } from './todos';
import { Modal, Segmented, Select } from './ui';

type Kind = 'todo' | 'money' | 'food';
const LAST_KEY = 'rhythmiq.quickadd';

/** Quick add opens on whatever you added last, so a run of entries needs no extra taps. */
interface Last { kind: Kind; areaId: string; today: boolean }
function readLast(): Last {
  const base: Last = { kind: 'todo', areaId: 'area_personal', today: false };
  try { return { ...base, ...JSON.parse(localStorage.getItem(LAST_KEY) || '{}') }; } catch { return base; }
}
function writeLast(v: Last) { try { localStorage.setItem(LAST_KEY, JSON.stringify(v)); } catch { /* not remembered */ } }

function mealNow(): Meal {
  const h = new Date().getHours();
  return h < 11 ? 'Breakfast' : h < 16 ? 'Lunch' : h < 18 ? 'Snack' : 'Dinner';
}

export function QuickAddSheet() {
  const close = useStore((s) => s.openCapture);
  const toast = useStore((s) => s.toast);
  const last = readLast();
  const [kind, setKindState] = useState<Kind>(last.kind);
  const [title, setTitle] = useState('');
  const areas = useAreas();
  const [areaId, setAreaState] = useState(areas.some((a) => a.id === last.areaId) ? last.areaId : 'area_personal');
  const [forToday, setTodayState] = useState(last.today);
  const setKind = (k: Kind) => { setKindState(k); writeLast({ kind: k, areaId, today: forToday }); };
  const setArea = (a: string) => { setAreaState(a); writeLast({ kind, areaId: a, today: forToday }); };
  const setForToday = (t: boolean) => { setTodayState(t); writeLast({ kind, areaId, today: t }); };
  const [calories, setCalories] = useState('');

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (kind === 'todo') createTodo(title.trim(), areaId, { plannedFor: forToday ? today() : '' });
    if (kind === 'food') createFood({ item: title.trim(), meal: mealNow(), calories: calories === '' ? '' : +calories, protein: '' });
    toast(kind === 'todo' ? (forToday ? 'Added to today’s plan' : `Added to ${(areas.find((a) => a.id === areaId) || { name: 'backlog' }).name}`) : 'Food logged', { tone: 'success' });
    setTitle(''); setCalories('');
  };

  return (
    <Modal title="Add" onClose={() => close(false)}>
      <div className="mb-3"><Segmented value={kind} onChange={setKind} ariaLabel="What to add" options={[{ value: 'todo', label: 'To-do' }, { value: 'money', label: 'Money' }, { value: 'food', label: 'Food' }]} /></div>
      {kind === 'money' ? <EntryForm autoFocus onSaved={() => toast('Added', { tone: 'success' })} /> : (
        <form className="space-y-3" onSubmit={save}>
          {kind === 'todo' && <>
            <input autoFocus className="field" placeholder="What needs doing? Press Enter to add" aria-label="To-do" enterKeyHint="done" autoComplete="off" value={title} onChange={(e) => setTitle(e.target.value)} />
            <div className="flex gap-2">
              <Select value={areaId} onChange={setArea} ariaLabel="Area" className="flex-1" options={areas.map((a) => ({ value: a.id, label: a.name }))} />
              <Segmented value={forToday ? 'today' : 'backlog'} onChange={(v) => setForToday(v === 'today')} ariaLabel="When" options={[{ value: 'backlog', label: 'Backlog' }, { value: 'today', label: 'Today' }]} />
            </div>
          </>}
          {kind === 'food' && <>
            <input autoFocus className="field" placeholder="What did you eat?" aria-label="Food" value={title} onChange={(e) => setTitle(e.target.value)} />
            <input type="number" inputMode="numeric" min={0} className="field" placeholder="Calories (optional)" aria-label="Calories" value={calories} onChange={(e) => setCalories(e.target.value)} />
          </>}
          <button className="btn-primary w-full" disabled={!title.trim()}>Add</button>
        </form>
      )}
    </Modal>
  );
}
