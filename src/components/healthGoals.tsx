/** Yearly and monthly health goals: a fast "Log today", progress against an even pace, and a goal manager. */
import { Check, Flame, Plus, Settings2, Target } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { HealthGoal } from '../api/types';
import { MONTHS_LONG, fmtDate } from '../lib/format';
import { Logic } from '../lib/logic';
import { createRec, deleteRec, logHealth, updateRec } from '../store/actions';
import { useStore, useToday } from '../store/useStore';
import { DeleteButton } from './bits';
import { ColumnChart } from './charts';
import { Card, Empty, Field, Modal, Progress, Segmented, Select } from './ui';

function useGoals() {
  const goals = useStore((s) => s.tables.healthGoals);
  return useMemo(() => goals.filter((g) => !g.deletedAt).sort((a, b) => (+a.sortOrder || 0) - (+b.sortOrder || 0)), [goals]);
}
const periodLabel = (g: HealthGoal) => (g.scope === 'Year' ? g.period : `${MONTHS_LONG[+g.period.slice(5, 7) - 1]} ${g.period.slice(0, 4)}`);

/** One row per goal to log today: a tap for a habit, one number for a measure. */
function LogToday({ date }: { date: string }) {
  const goals = useGoals();
  const logs = useStore((s) => s.tables.healthLogs);
  const toLog = useMemo(() => Logic.goalsToLog(goals, date), [goals, date]);
  const value = (g: HealthGoal) => {
    const l = logs.find((x) => x.id === Logic.healthLogId(g.id, date));
    return l && !l.deletedAt && l.value !== '' ? +l.value : '';
  };
  const [draft, setDraft] = useState<Record<string, string>>({});
  if (!toLog.length) return null;
  const logged = toLog.filter((g) => value(g) !== '').length;
  return (
    <Card title="Log today" action={<span className={`text-xs tabular-nums ${logged === toLog.length ? 'text-good' : 'text-muted'}`}>{logged} of {toLog.length}</span>}>
      <ul className="space-y-1">
        {toLog.map((g) => {
          const v = value(g);
          if (g.kind === 'Habit') {
            const done = v !== '' && v > 0;
            return (
              <li key={g.id}>
                <button className={`w-full flex items-center gap-3 rounded-lg px-2 py-2.5 text-left border ${done ? 'border-transparent bg-accent-soft' : 'border-line hover:border-accent'}`}
                  aria-pressed={done} onClick={() => logHealth(g.id, date, done ? '' : 1)}>
                  <span className={`flex h-6 w-6 items-center justify-center rounded-full ${done ? 'text-white' : 'border-2 border-faint/70'}`} style={done ? { background: 'var(--brand-gradient)' } : undefined}>{done && <Check size={14} strokeWidth={3} />}</span>
                  <span className="flex-1 text-sm">{g.title}</span>
                </button>
              </li>
            );
          }
          const d = draft[g.id] ?? (v === '' ? '' : String(v));
          const commit = () => { const n = d.trim() === '' ? '' : +d; if (n !== v && (n === '' || n >= 0)) logHealth(g.id, date, n); };
          return (
            <li key={g.id} className="flex items-center gap-3 px-2 py-1.5">
              <span className="flex-1 text-sm min-w-0">{g.title}</span>
              <input type="number" min={0} step="any" inputMode="decimal" className={`field !w-24 text-right ${v !== '' ? 'border-accent/60' : ''}`} aria-label={`${g.title} today`} placeholder="–" value={d}
                onChange={(e) => setDraft({ ...draft, [g.id]: e.target.value })} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
              <span className="text-xs text-muted w-10">{g.unit}</span>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function GoalCard({ goal, today }: { goal: HealthGoal; today: string }) {
  const tables = useStore((s) => s.tables);
  const p = useMemo(() => Logic.goalProgress(goal, tables, today), [goal, tables, today]);
  const rows = useMemo(() => {
    if (goal.scope === 'Year') {
      return Array.from({ length: 12 }, (_, i) => {
        const m = `${goal.period}-${String(i + 1).padStart(2, '0')}`;
        const sum = Object.keys(p.byDate).filter((d) => d.startsWith(m)).reduce((n, d) => n + (goal.kind === 'Habit' ? (p.byDate[d] > 0 ? 1 : 0) : p.byDate[d]), 0);
        return { key: m, label: MONTHS_LONG[i].slice(0, 1), Value: Math.round(sum * 10) / 10 };
      });
    }
    const n = Logic.daysInMonth(+goal.period.slice(0, 4), +goal.period.slice(5, 7));
    return Array.from({ length: n }, (_, i) => {
      const d = `${goal.period}-${String(i + 1).padStart(2, '0')}`;
      return { key: d, label: String(i + 1), Value: p.byDate[d] || 0 };
    });
  }, [goal, p]);
  const behind = p.pct !== null && p.pct < p.expectedPct - 5;
  return (
    <div className="card p-4">
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="min-w-0">
          <p className="font-medium break-words">{goal.title}</p>
          <p className="text-xs text-muted">{periodLabel(goal)} · {goal.kind === 'Habit' ? 'days done' : goal.aggregate === 'Average' ? 'average' : 'total'}</p>
        </div>
        {p.streak > 1 && <span className="chip !text-warning shrink-0"><Flame size={12} /> {p.streak} days</span>}
      </div>
      <div className="flex items-baseline gap-1 mb-1">
        <span className="text-xl font-semibold tabular-nums">{p.actual}</span>
        {p.target > 0 && <span className="text-sm text-muted">/ {p.target} {goal.unit || (goal.kind === 'Habit' ? 'days' : '')}</span>}
      </div>
      {p.target > 0 && <>
        <Progress value={p.pct || 0} label={`${goal.title} progress`} />
        <p className={`text-xs mt-1 ${behind ? 'text-warning' : 'text-muted'}`}>{p.pct}% done · on an even pace you'd be at {p.expectedPct}%</p>
      </>}
      {p.daysLogged > 0 && <div className="mt-3 h-24"><ColumnChart rows={rows} series={[{ key: 'Value', label: goal.unit || 'Value', color: 'var(--s1)' }]} /></div>}
      {p.children.length > 0 && <p className="text-xs text-faint mt-2">Includes {p.children.length} monthly {p.children.length === 1 ? 'goal' : 'goals'}.</p>}
    </div>
  );
}

function GoalsManager({ onClose }: { onClose: () => void }) {
  const goals = useGoals();
  const today = useToday();
  const year = today.slice(0, 4), month = today.slice(0, 7);
  const blank = { title: '', scope: 'Month' as HealthGoal['scope'], period: month, kind: 'Measure' as HealthGoal['kind'], target: '', unit: '', aggregate: 'Sum' as HealthGoal['aggregate'], parentId: '' };
  const [f, setF] = useState(blank);
  const yearly = goals.filter((g) => g.scope === 'Year');
  const add = () => {
    createRec('healthGoals', { ...f, title: f.title.trim(), target: f.target === '' ? '' : +f.target, parentId: f.scope === 'Month' ? f.parentId : '', archived: false }, `Add goal “${f.title.trim()}”`);
    setF({ ...blank, scope: f.scope, period: f.period });
  };
  const copyLastMonth = () => {
    const prev = Logic.addMonths(month + '-01', -1).slice(0, 7);
    goals.filter((g) => g.scope === 'Month' && g.period === prev && !goals.some((x) => x.scope === 'Month' && x.period === month && x.title === g.title))
      .forEach((g) => createRec('healthGoals', { title: g.title, scope: 'Month', period: month, kind: g.kind, target: g.target, unit: g.unit, aggregate: g.aggregate, parentId: g.parentId, archived: false }, `Copy “${g.title}”`));
  };
  return (
    <Modal wide title="Health goals" onClose={onClose}>
      <div className="space-y-4">
        <div className="card p-3 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Goal"><input className="field" value={f.title} placeholder="Run, Water 3L, Sleep by 11" onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
            <Field label="For"><Segmented value={f.scope} onChange={(v) => setF({ ...f, scope: v, period: v === 'Year' ? year : month })} ariaLabel="Scope" options={[{ value: 'Month', label: 'A month' }, { value: 'Year', label: 'A year' }]} /></Field>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Field label={f.scope === 'Year' ? 'Year' : 'Month'}>{f.scope === 'Year'
              ? <input className="field" inputMode="numeric" value={f.period} onChange={(e) => setF({ ...f, period: e.target.value })} />
              : <input type="month" className="field" value={f.period} onChange={(e) => setF({ ...f, period: e.target.value })} />}</Field>
            <Field label="Kind"><Select value={f.kind} onChange={(v) => setF({ ...f, kind: v })} options={[{ value: 'Measure', label: 'A number' }, { value: 'Habit', label: 'Done / not done' }]} /></Field>
            <Field label={f.kind === 'Habit' ? 'Target days' : 'Target'}><input type="number" min={0} className="field" value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} /></Field>
            {f.kind === 'Measure' && <Field label="Unit"><input className="field" value={f.unit} placeholder="km, L, hrs" onChange={(e) => setF({ ...f, unit: e.target.value })} /></Field>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {f.kind === 'Measure' && <Field label="Count it as"><Select value={f.aggregate} onChange={(v) => setF({ ...f, aggregate: v })} options={[{ value: 'Sum', label: 'Total' }, { value: 'Average', label: 'Daily average' }]} /></Field>}
            {f.scope === 'Month' && yearly.length > 0 && <Field label="Part of a yearly goal"><Select value={f.parentId} onChange={(v) => setF({ ...f, parentId: v })} options={[{ value: '', label: 'No' }, ...yearly.map((g) => ({ value: g.id, label: `${g.title} (${g.period})` }))]} /></Field>}
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" disabled={!f.title.trim() || (f.scope === 'Year' ? !/^\d{4}$/.test(f.period) : !/^\d{4}-\d{2}$/.test(f.period))} onClick={add}><Plus size={15} /> Add goal</button>
            <button className="btn-ghost" onClick={copyLastMonth}>Copy last month’s goals</button>
          </div>
        </div>
        <ul className="divide-y divide-line">
          {goals.map((g) => (
            <li key={g.id} className={`flex items-center gap-2 py-2 ${g.archived ? 'opacity-60' : ''}`}>
              <span className="min-w-0 flex-1">
                <input className="w-full bg-transparent text-sm outline-none" defaultValue={g.title} aria-label="Goal name" onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== g.title) updateRec('healthGoals', g.id, { title: v }, 'Rename goal'); }} />
                <span className="block text-xs text-muted">{periodLabel(g)} · {g.kind === 'Habit' ? 'habit' : `${g.aggregate === 'Average' ? 'average' : 'total'}${g.unit ? ` ${g.unit}` : ''}`}{g.target !== '' ? ` · target ${g.target}` : ''}</span>
              </span>
              <input type="number" min={0} className="field !w-20 !min-h-0 !py-1 text-sm" aria-label={`Target for ${g.title}`} defaultValue={g.target === '' ? '' : String(g.target)}
                onBlur={(e) => { const v = e.target.value === '' ? '' : +e.target.value; if (v !== g.target) updateRec('healthGoals', g.id, { target: v }, 'Change target'); }} />
              <button className="btn-ghost !min-h-0 !px-2 text-xs" onClick={() => updateRec('healthGoals', g.id, { archived: !g.archived }, g.archived ? 'Restore goal' : 'Archive goal')}>{g.archived ? 'Restore' : 'Archive'}</button>
              <DeleteButton label={`Delete ${g.title}`} onClick={() => deleteRec('healthGoals', g.id, 'Delete goal')} />
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}

export function HealthGoalsSection() {
  const goals = useGoals();
  const today = useToday();
  const [date, setDate] = useState(today);
  const [managing, setManaging] = useState(false);
  const current = goals.filter((g) => !g.archived && (g.scope === 'Year' ? g.period === today.slice(0, 4) : g.period === today.slice(0, 7)));
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="h-card">Goals</h2>
        <div className="flex items-center gap-2">
          <input type="date" className="field !w-auto !min-h-0 !py-1 text-xs" aria-label="Day to log" max={today} value={date} onChange={(e) => setDate(e.target.value || today)} />
          <button className="btn-outline !min-h-0 !py-1" onClick={() => setManaging(true)}><Settings2 size={14} /> Manage</button>
        </div>
      </div>
      {date !== today && <p className="text-xs text-warning -mt-2">Logging for {fmtDate(date, today)}.</p>}
      {goals.length === 0 ? (
        <Card><Empty icon={<Target size={24} />} title="No health goals yet" action={<button className="btn-primary" onClick={() => setManaging(true)}>Add a goal</button>}>For example: run 500 km this year, 40 km in December, or drink 3 L of water every day.</Empty></Card>
      ) : <>
        <LogToday date={date} />
        <div className="grid gap-3 sm:grid-cols-2">{current.map((g) => <GoalCard key={g.id} goal={g} today={today} />)}</div>
      </>}
      {managing && <GoalsManager onClose={() => setManaging(false)} />}
    </div>
  );
}
