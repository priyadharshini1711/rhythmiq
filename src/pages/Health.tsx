import { ChevronLeft, ChevronRight, ClipboardCopy, Plus, Settings2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Meal, Settings } from '../api/types';
import { DeleteButton, SyncMark } from '../components/bits';
import { ChartCard, LineChart } from '../components/charts';
import { CycleSection } from '../components/cycle';
import { HealthGoalsSection } from '../components/healthGoals';
import { Card, Field, Modal, PageHeader, Progress, Segmented, Select } from '../components/ui';
import { fmtDate, fmtDateLong } from '../lib/format';
import { Logic, type GoalView } from '../lib/logic';
import { createFood, deleteFood, deleteWeight, logWeight, saveFoodDay, saveSettings } from '../store/actions';
import { useStore, useToday } from '../store/useStore';

const MEALS: Meal[] = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
const SERIES = { key: 'Weight', label: 'Weight (kg)', color: 'var(--s1)' };

function GoalsModal({ onClose }: { onClose: () => void }) {
  const h = useStore((s) => s.settings.health);
  const str = (v: unknown) => (v === '' || v === undefined || v === null || v === 0 ? '' : String(v));
  const [f, setF] = useState({ startWeight: str(h.startWeight), goalWeight: str(h.goalWeight), goalDate: h.goalDate || '', longGoalWeight: str(h.longGoalWeight), longGoalDate: h.longGoalDate || '', calorieTarget: str(h.calorieTarget), proteinTarget: str(h.proteinTarget) });
  const num = (v: string) => (v === '' ? '' : +v);
  const save = () => {
    const next: Settings['health'] = { startWeight: num(f.startWeight), goalWeight: num(f.goalWeight), goalDate: f.goalDate, longGoalWeight: num(f.longGoalWeight), longGoalDate: f.longGoalDate, calorieTarget: +f.calorieTarget || 0, proteinTarget: +f.proteinTarget || 0 };
    saveSettings({ health: next });
    onClose();
  };
  const input = (k: keyof typeof f, label: string, type = 'number') => (
    <Field label={label}><input type={type} min={0} step="0.1" inputMode={type === 'number' ? 'decimal' : undefined} className="field" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>
  );
  return (
    <Modal title="Health goals" onClose={onClose} footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={save}>Save</button></>}>
      <div className="space-y-4">
        {input('startWeight', 'Starting weight (kg)')}
        <div><h3 className="h-card mb-2">Short-term goal</h3><div className="grid grid-cols-2 gap-3">{input('goalWeight', 'Weight (kg)')}{input('goalDate', 'By', 'date')}</div></div>
        <div><h3 className="h-card mb-2">Long-term goal</h3><div className="grid grid-cols-2 gap-3">{input('longGoalWeight', 'Weight (kg)')}{input('longGoalDate', 'By', 'date')}</div></div>
        <div><h3 className="h-card mb-1">Daily targets (optional)</h3><p className="text-xs text-muted mb-2">Only if you want a rough comparison with your daily totals.</p><div className="grid grid-cols-2 gap-3">{input('calorieTarget', 'Calories')}{input('proteinTarget', 'Protein (g)')}</div></div>
      </div>
    </Modal>
  );
}

function GoalRow({ label, goal, today }: { label: string; goal: GoalView | null; today: string }) {
  if (!goal) return null;
  return (
    <div>
      <div className="flex justify-between text-sm"><span className="font-medium">{label}: {goal.weight} kg</span><span className="text-xs text-muted">{goal.toGo === null ? '' : goal.toGo <= 0 ? 'Reached' : `${goal.toGo} kg to go`}</span></div>
      {goal.progress !== null && <div className="mt-1"><Progress value={goal.progress} label={`${label} progress`} /></div>}
      {goal.date && <p className="text-xs text-faint mt-0.5">By {fmtDate(goal.date, today)}{goal.daysLeft !== null && goal.daysLeft >= 0 ? ` · ${goal.daysLeft} days left` : ''}</p>}
    </div>
  );
}

/** Free-text record of the day's food, with totals filled in later (for example after asking Claude). */
function FoodJournal({ date }: { date: string }) {
  const tables = useStore((s) => s.tables);
  const settings = useStore((s) => s.settings);
  const toast = useStore((s) => s.toast);
  const today = useToday();
  const h = useMemo(() => Logic.buildHealth(tables, { today, settings, date }), [tables, today, settings, date]);
  const day = h.day;
  const [notes, setNotes] = useState(day ? day.notes : '');
  const [kcal, setKcal] = useState(day && day.calories !== '' ? String(day.calories) : '');
  const [protein, setProtein] = useState(day && day.protein !== '' ? String(day.protein) : '');
  const [showItems, setShowItems] = useState(false);
  const [item, setItem] = useState({ item: '', meal: 'Snack' as Meal, calories: '', protein: '' });
  useEffect(() => { setNotes(day ? day.notes : ''); setKcal(day && day.calories !== '' ? String(day.calories) : ''); setProtein(day && day.protein !== '' ? String(day.protein) : ''); }, [date]); // eslint-disable-line react-hooks/exhaustive-deps
  const items = tables.foodLog.filter((f) => !f.deletedAt && f.date === date);

  // Saves a second after typing stops, and on leaving a box, so closing the app straight away loses nothing.
  const saveAll = () => {
    const c = kcal === '' ? '' : +kcal, p = protein === '' ? '' : +protein;
    const savedNotes = day ? day.notes : '', savedC = day ? day.calories : '', savedP = day ? day.protein : '';
    const changes: Parameters<typeof saveFoodDay>[1] = {};
    if (notes !== savedNotes) changes.notes = notes;
    if (c !== savedC) changes.calories = c;
    if (p !== savedP) changes.protein = p;
    if (Object.keys(changes).length) saveFoodDay(date, changes);
  };
  const saveNotes = saveAll;
  const saveTotals = saveAll;
  useEffect(() => {
    const t = setTimeout(saveAll, 1000);
    return () => clearTimeout(t);
  }, [notes, kcal, protein]); // eslint-disable-line react-hooks/exhaustive-deps
  const copy = async () => {
    const text = `Here is everything I ate on ${fmtDateLong(date)}:\n\n${notes.trim()}\n\nPlease estimate the calories and protein for each item, then give me the day's total calories and total protein. Indian portion sizes.`;
    try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into Claude.', { tone: 'success' }); }
    catch { toast('Could not copy. Select the text and copy it yourself.', { tone: 'error' }); }
  };

  return (
    <div className="space-y-3">
      <Card title="What I ate">
        <textarea rows={6} className="field" aria-label="What I ate today" placeholder={'Chai x3\nA handful of almonds and walnuts\nLunch: 2 chapati, dal, sabzi, curd\n…'} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={saveNotes} />
        <div className="flex flex-wrap items-center justify-between gap-2 mt-2">
          <span className="text-xs text-faint">Saves as you type. <SyncMark id={'fday_' + date.replace(/-/g, '')} /></span>
          <button className="btn-outline !min-h-0 !py-1.5" disabled={!notes.trim()} onClick={() => { saveNotes(); copy(); }}><ClipboardCopy size={14} /> Copy for Claude</button>
        </div>
      </Card>

      <Card title="Day’s totals">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Calories"><input type="number" min={0} inputMode="numeric" className="field" placeholder={items.length ? `${items.reduce((n, f) => n + (+f.calories || 0), 0)} from items` : 'e.g. 1600'} value={kcal} onChange={(e) => setKcal(e.target.value)} onBlur={saveTotals} /></Field>
          <Field label="Protein (g)"><input type="number" min={0} inputMode="numeric" className="field" placeholder={items.length ? `${items.reduce((n, f) => n + (+f.protein || 0), 0)} from items` : 'e.g. 55'} value={protein} onChange={(e) => setProtein(e.target.value)} onBlur={saveTotals} /></Field>
        </div>
        {(h.calorieTarget > 0 || h.proteinTarget > 0) && (
          <div className="grid grid-cols-2 gap-3 mt-3">
            {h.calorieTarget > 0 && <div><div className="text-xs text-muted mb-1">{h.calories} of {h.calorieTarget} kcal</div><Progress value={(h.calories / h.calorieTarget) * 100} label="Calories against target" /></div>}
            {h.proteinTarget > 0 && <div><div className="text-xs text-muted mb-1">{h.protein} of {h.proteinTarget} g</div><Progress value={(h.protein / h.proteinTarget) * 100} label="Protein against target" /></div>}
          </div>
        )}
        <button className="text-xs text-muted underline mt-3" aria-expanded={showItems} onClick={() => setShowItems(!showItems)}>{showItems ? 'Hide' : 'Add'} numbers for each item (optional)</button>
        {showItems && (
          <div className="mt-2 space-y-2">
            {items.length > 0 && (
              <ul className="divide-y divide-line">
                {items.map((f) => (
                  <li key={f.id} className="flex items-center justify-between gap-2 py-1.5 text-sm">
                    <span className="min-w-0 truncate">{f.item} <span className="text-xs text-faint">{f.meal}</span></span>
                    <span className="flex items-center gap-2 shrink-0 text-xs text-muted tabular-nums">{f.calories !== '' && <span>{f.calories} kcal</span>}{f.protein !== '' && <span>{f.protein} g</span>}<DeleteButton label={`Delete ${f.item}`} onClick={() => deleteFood(f.id)} /></span>
                  </li>
                ))}
              </ul>
            )}
            <form className="grid grid-cols-6 gap-2" onSubmit={(e) => { e.preventDefault(); if (!item.item.trim()) return; createFood({ item: item.item.trim(), meal: item.meal, calories: item.calories === '' ? '' : +item.calories, protein: item.protein === '' ? '' : +item.protein, date }); setItem({ ...item, item: '', calories: '', protein: '' }); }}>
              <input className="field col-span-6 sm:col-span-2" placeholder="Item" aria-label="Item" value={item.item} onChange={(e) => setItem({ ...item, item: e.target.value })} />
              <Select<Meal> ariaLabel="Meal" className="col-span-2 sm:col-span-1" value={item.meal} options={MEALS} onChange={(v) => setItem({ ...item, meal: v })} />
              <input type="number" min={0} className="field col-span-2 sm:col-span-1" placeholder="kcal" aria-label="Calories" value={item.calories} onChange={(e) => setItem({ ...item, calories: e.target.value })} />
              <input type="number" min={0} className="field col-span-2 sm:col-span-1" placeholder="Protein" aria-label="Protein" value={item.protein} onChange={(e) => setItem({ ...item, protein: e.target.value })} />
              <button className="btn-outline col-span-6 sm:col-span-1" aria-label="Add item" disabled={!item.item.trim()}><Plus size={15} /></button>
            </form>
          </div>
        )}
      </Card>
    </div>
  );
}

export default function HealthPage() {
  const tables = useStore((s) => s.tables);
  const settings = useStore((s) => s.settings);
  const today = useToday();
  const [date, setDate] = useState(today);
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [tab, setTab] = useState<'goals' | 'cycle' | 'body'>('goals');
  const [weight, setWeight] = useState('');
  const h = useMemo(() => Logic.buildHealth(tables, { today, settings }), [tables, today, settings]);
  const weights = tables.weightLog.filter((w) => !w.deletedAt).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 5);
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => Logic.addDays(today, -i - 1)).map((d) => ({ d, x: Logic.buildHealth(tables, { today, settings, date: d }) })).filter((r) => r.x.day || r.x.calories), [tables, today, settings]);

  return (
    <div className="space-y-4">
      <PageHeader title="Health" actions={tab === 'body' ? <button className="btn-outline" onClick={() => setGoalsOpen(true)}><Settings2 size={15} /> Weight goals</button> : undefined} />
      <Segmented value={tab} onChange={setTab} ariaLabel="Section" options={[{ value: 'goals', label: 'Goals & log' }, { value: 'cycle', label: 'Cycle' }, { value: 'body', label: 'Weight & food' }]} />
      {tab === 'goals' && <HealthGoalsSection />}
      {tab === 'cycle' && <CycleSection />}
      {tab === 'body' && <>

      <div className="card p-4 space-y-3">
        <div className="flex items-baseline justify-between">
          <div><span className="text-2xl font-semibold tabular-nums">{h.latest ?? '–'}</span><span className="text-sm text-muted"> kg now</span></div>
          {h.start && h.latest !== null && <span className="text-xs text-muted">{h.latest <= h.start ? `${Math.round((h.start - h.latest) * 10) / 10} kg down` : `${Math.round((h.latest - h.start) * 10) / 10} kg up`} from {h.start}</span>}
        </div>
        <GoalRow label="Short-term" goal={h.short} today={today} />
        <GoalRow label="Long-term" goal={h.long} today={today} />
        {!h.short && !h.long && <button className="text-xs text-muted underline" onClick={() => setGoalsOpen(true)}>Set your short- and long-term weight goals</button>}
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (+weight > 0) { logWeight(+weight); setWeight(''); } }}>
          <input type="number" min={20} max={400} step="0.1" inputMode="decimal" className="field flex-1" placeholder="Today’s weight (kg)" aria-label="Today's weight in kg" value={weight} onChange={(e) => setWeight(e.target.value)} />
          <button className="btn-primary" disabled={!(+weight > 0)}>Log</button>
        </form>
      </div>

      {h.series.length > 1 && <ChartCard title="Weight trend" series={[SERIES]} rows={h.series}><LineChart fit rows={h.series} series={[SERIES]} /></ChartCard>}

      <div className="flex items-center gap-1 pt-2">
        <button className="btn-ghost !min-h-0 !p-1.5" aria-label="Previous day" onClick={() => setDate(Logic.addDays(date, -1))}><ChevronLeft size={17} /></button>
        <span className="font-medium text-sm flex-1 sm:flex-none sm:w-56 text-center">Food · {date === today ? 'Today' : fmtDateLong(date)}</span>
        <button className="btn-ghost !min-h-0 !p-1.5" aria-label="Next day" disabled={date >= today} onClick={() => setDate(Logic.addDays(date, 1))}><ChevronRight size={17} /></button>
      </div>
      <FoodJournal key={date} date={date} />

      {week.length > 0 && (
        <Card title="Last 7 days">
          <ul className="divide-y divide-line">
            {week.map(({ d, x }) => (
              <li key={d}>
                <button className="w-full flex items-center justify-between gap-3 py-2 text-left" onClick={() => setDate(d)}>
                  <span className="min-w-0"><span className="block text-sm">{fmtDate(d, today)}</span><span className="block text-xs text-muted truncate">{x.day && x.day.notes ? x.day.notes.replace(/\n/g, ' · ') : 'No notes'}</span></span>
                  <span className="text-xs text-muted tabular-nums shrink-0">{x.calories ? `${x.calories} kcal` : '–'}{x.protein ? ` · ${x.protein} g` : ''}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {weights.length > 0 && (
        <Card title="Recent weigh-ins">
          <ul className="divide-y divide-line">
            {weights.map((w) => <li key={w.id} className="flex items-center justify-between gap-2 py-1.5 text-sm"><span>{fmtDate(w.date, today)}</span><span className="flex items-center gap-2"><span className="tabular-nums">{w.weight} kg</span><SyncMark id={w.id} /><DeleteButton label={`Delete weigh-in on ${w.date}`} onClick={() => deleteWeight(w.id)} /></span></li>)}
          </ul>
        </Card>
      )}
      </>}
      {goalsOpen && <GoalsModal onClose={() => setGoalsOpen(false)} />}
    </div>
  );
}
