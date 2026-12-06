import { CalendarPlus, Check, ChevronDown, ChevronLeft, ChevronRight, Circle, Focus, ListChecks, ListPlus, PartyPopper, Repeat, Sparkles, Trophy, Wallet } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Todo } from '../api/types';
import { AddRow, CheckButton } from '../components/bits';
import { AreaDot, PriorityFlag, TodoModal, TodoRow, useAreas } from '../components/todos';
import { Card, Celebrate, Empty, Modal, Progress, ProgressRing, Select } from '../components/ui';
import { fmtDate, fmtDateLong, greeting } from '../lib/format';
import { Logic } from '../lib/logic';
import { createTodo, logRoutine, planTodo } from '../store/actions';
import { useStore, useToday, useTz } from '../store/useStore';

/** Pick items from any backlog into a day's plan. */
function PlanPicker({ date, onClose }: { date: string; onClose: () => void }) {
  const todos = useStore((s) => s.tables.todos);
  const today = useToday();
  const tz = useTz();
  const areas = useAreas();
  const [areaId, setAreaId] = useState('all');
  const [q, setQ] = useState('');
  const backlog = useMemo(() => Logic.todoView(todos, date, tz).backlog
    .filter((t) => (areaId === 'all' || Logic.areaOf(t) === areaId) && (!q || t.title.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (a.priority ? Logic.PRIORITY_RANK[a.priority] : 9) - (b.priority ? Logic.PRIORITY_RANK[b.priority] : 9)), [todos, date, tz, areaId, q]);
  return (
    <Modal title={date === today ? 'Plan today' : `Plan ${fmtDate(date, today)}`} onClose={onClose} footer={<button className="btn-primary" onClick={onClose}>Done</button>}>
      <div className="flex gap-2 mb-3">
        <input className="field flex-1 min-w-0" placeholder="Search backlogs" aria-label="Search backlogs" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select value={areaId} onChange={setAreaId} ariaLabel="Area" className="!w-auto" options={[{ value: 'all', label: 'All areas' }, ...areas.map((a) => ({ value: a.id, label: a.name }))]} />
      </div>
      {backlog.length === 0 ? <p className="text-sm text-muted py-4 text-center">Nothing waiting in {areaId === 'all' ? 'your backlogs' : 'this backlog'}.</p> : (
        <ul className="-mx-2">
          {backlog.map((t) => {
            const area = areas.find((a) => a.id === Logic.areaOf(t));
            return (
              <li key={t.id} className="row flex items-center gap-3 px-2 py-2.5 cursor-pointer" onClick={() => planTodo(t, date)}>
                <CalendarPlus size={16} className="text-accent shrink-0" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm break-words">{t.title}</span>
                  <span className="flex flex-wrap items-center gap-2 text-xs text-muted">{area && <span className="inline-flex items-center gap-1"><AreaDot area={area} />{area.name}</span>}<PriorityFlag p={t.priority} />
                    {Logic.todoPostponed(t, today) > 0 && <span className="text-warning">Postponed {Logic.todoPostponed(t, today)}×</span>}</span>
                </span>
                <span className="sr-only">Plan</span>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}

function TodayPlanCard({ date, today }: { date: string; today: string }) {
  const todos = useStore((s) => s.tables.todos);
  const tz = useTz();
  const areas = useAreas();
  const [text, setText] = useState('');
  const [areaId, setAreaId] = useState(() => localStorage.getItem('rhythmiq.today.area') || 'area_personal');
  const [editing, setEditing] = useState<Todo | null>(null);
  const [picking, setPicking] = useState(false);
  const rows = useMemo(() => Logic.todoView(todos, date, tz).today, [todos, date, tz]);
  const open = rows.filter((t) => !t.done).length;
  const past = date < today;
  // One group per area, in your area order, so a day spread over three areas shows three groups.
  const groups = useMemo(() => {
    const order = new Map(areas.map((a, i) => [a.id, i]));
    const by = new Map<string, Todo[]>();
    rows.forEach((t) => { const k = Logic.areaOf(t); if (!by.has(k)) by.set(k, []); by.get(k)!.push(t); });
    return Array.from(by.entries()).map(([id, list]) => ({ id, area: areas.find((a) => a.id === id), rows: list }))
      .sort((x, y) => (order.get(x.id) ?? 99) - (order.get(y.id) ?? 99));
  }, [rows, areas]);
  return (
    <Card title={date === today ? 'Today’s plan' : 'Plan'} action={<div className="flex items-center gap-2">
      {rows.length > 0 && <span className="text-xs text-muted tabular-nums">{rows.length - open} of {rows.length}</span>}
      {!past && <button className="btn-outline !min-h-0 !py-1" onClick={() => setPicking(true)}><ListPlus size={14} /> From backlog</button>}
    </div>}>
      {rows.length === 0 && (past
        ? <p className="text-sm text-muted mb-2">Nothing was planned for this day.</p>
        : <Empty icon={<ListChecks size={24} />} title="Nothing planned yet" action={<button className="btn-primary" onClick={() => setPicking(true)}>Pick from backlogs</button>}>Choose what today is for from your backlogs, or add something new below.</Empty>)}
      {rows.length > 0 && !open && <div className="mb-3 flex justify-center"><Celebrate><PartyPopper size={15} aria-hidden /> Plan complete. Lovely work!</Celebrate></div>}
      {groups.map((g) => (
        <div key={g.id} className="mb-2">
          {(
            <div className="flex items-center gap-2 pt-1 pb-0.5">
              <AreaDot area={g.area} />
              <span className="text-xs font-semibold uppercase tracking-wide text-muted flex-1">{g.area ? g.area.name : 'Other'}</span>
              <span className={`text-xs tabular-nums ${g.rows.every((t) => t.done) ? 'text-good' : 'text-faint'}`}>{g.rows.filter((t) => t.done).length}/{g.rows.length}</span>
            </div>
          )}
          <ul className="-mx-2">{g.rows.map((t) => <TodoRow key={t.id} t={t} mode={past ? 'done' : 'today'} showArea={false} onOpen={setEditing} />)}</ul>
        </div>
      ))}
      {!past && <AddRow value={text} onChange={setText} placeholder="Add straight to the plan" onSubmit={() => { createTodo(text.trim(), areaId, { plannedFor: date }); setText(''); }}>
        <Select value={areaId} ariaLabel="Area" className="!w-auto max-w-[9rem]" onChange={(v) => { setAreaId(v); try { localStorage.setItem('rhythmiq.today.area', v); } catch { /* ignore */ } }}
          options={areas.map((a) => ({ value: a.id, label: a.name }))} />
      </AddRow>}
      {rows.length > 0 && !past && <Link to="/todos" className="block text-xs text-muted mt-3 hover:text-accent">Unfinished items go back to their backlog tonight →</Link>}
      {editing && <TodoModal key={editing.id} todo={editing} onClose={() => setEditing(null)} />}
      {picking && <PlanPicker date={date} onClose={() => setPicking(false)} />}
    </Card>
  );
}

const COLLAPSE_KEY = 'rhythmiq.routine.collapsed';
/** The day's routine grouped by section. Sections fold away; focus mode shows one section at a time. */
function RoutineCard({ date }: { date: string }) {
  const tables = useStore((s) => s.tables);
  const routine = useMemo(() => Logic.routineDay(tables, date), [tables, date]);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => { try { return JSON.parse(localStorage.getItem(COLLAPSE_KEY) || '{}'); } catch { return {}; } });
  const [focus, setFocus] = useState<string | null>(null);
  const toggle = (id: string) => { const next = { ...collapsed, [id]: !collapsed[id] }; setCollapsed(next); try { localStorage.setItem(COLLAPSE_KEY, JSON.stringify(next)); } catch { /* ignore */ } };
  const groups = useMemo(() => {
    if (!routine.plan) return [];
    const secs = tables.routineSections.filter((s) => s.planId === routine.plan!.id && !s.deletedAt).sort((a, b) => (+a.sortOrder || 0) - (+b.sortOrder || 0));
    const known = new Set(secs.map((s) => s.id));
    const out = secs.map((s) => ({ id: s.id, name: s.name, items: routine.items.filter((x) => x.item.sectionId === s.id) }));
    const general = routine.items.filter((x) => !x.item.sectionId || !known.has(x.item.sectionId));
    if (general.length) out.unshift({ id: '', name: secs.length ? 'General' : '', items: general });
    return out.filter((g) => g.items.length);
  }, [tables.routineSections, routine]);
  const shown = focus !== null ? groups.filter((g) => g.id === focus) : groups;
  return (
    <Card title={routine.plan ? `Routine · ${routine.plan.name}` : 'Routine'} action={<div className="flex items-center gap-2">
      {routine.total > 0 && <span className="text-xs text-muted tabular-nums">{routine.done} of {routine.total}</span>}
      {groups.length > 1 && <button className={`btn-ghost !min-h-0 !p-1.5 ${focus !== null ? 'text-accent' : ''}`} aria-pressed={focus !== null} title="Focus on one section"
        onClick={() => setFocus(focus !== null ? null : (groups.find((g) => g.items.some((x) => !x.done)) || groups[0]).id)}><Focus size={15} /></button>}
    </div>}>
      {!routine.plan ? (
        <Empty icon={<Repeat size={26} />} title="No routine for this day" action={<Link to="/routines" className="btn-primary">Set up a routine</Link>}>Create a plan with a start date, and its items appear here every day.</Empty>
      ) : routine.total === 0 ? <p className="text-sm text-muted">Nothing scheduled on this day.</p> : (
        <>
          <div className="mb-3"><Progress value={(routine.done / routine.total) * 100} label="Routine done" /></div>
          {focus !== null && (
            <div className="flex gap-1.5 overflow-x-auto scrollbar-none mb-2" role="group" aria-label="Section">
              {groups.map((g) => <button key={g.id} className={`chip whitespace-nowrap ${g.id === focus ? '!bg-accent !text-white' : ''}`} aria-pressed={g.id === focus} onClick={() => setFocus(g.id)}>
                {g.name || 'Routine'} {g.items.filter((x) => x.done).length}/{g.items.length}</button>)}
            </div>
          )}
          {shown.map((g) => {
            const doneN = g.items.filter((x) => x.done).length;
            const isOpen = focus !== null || !collapsed[g.id];
            return (
              <div key={g.id} className="mb-1">
                {g.name && focus === null && (
                  <button className="w-full flex items-center gap-2 py-1.5 text-left" aria-expanded={isOpen} onClick={() => toggle(g.id)}>
                    <ChevronDown size={14} className={`text-faint transition-transform ${isOpen ? '' : '-rotate-90'}`} aria-hidden />
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted flex-1">{g.name}</span>
                    <span className={`text-xs tabular-nums ${doneN === g.items.length ? 'text-good' : 'text-faint'}`}>{doneN}/{g.items.length}</span>
                  </button>
                )}
                {isOpen && (
                  <ul className="space-y-0.5">
                    {g.items.map(({ item, done }) => (
                      <li key={item.id} className="row flex items-center gap-3 -mx-2 px-2 py-2 cursor-pointer" onClick={() => logRoutine(item, date, !done)}>
                        <CheckButton square done={done} label={done ? `Untick ${item.name}` : `Tick ${item.name}`} onToggle={() => logRoutine(item, date, !done)} />
                        <span className="flex-1 text-sm"><span className={`strike ${done ? 'is-done' : ''}`}>{item.name}</span></span>
                        {item.time && <span className="text-xs text-faint tabular-nums">{item.time}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
          {routine.done === routine.total && <div className="mt-3 flex justify-center"><Celebrate><Sparkles size={15} aria-hidden /> Routine complete!</Celebrate></div>}
        </>
      )}
    </Card>
  );
}

/** How today stands against your perfect-day rules, and what's in the wallet. */
function PerfectDayStrip({ date }: { date: string }) {
  const tables = useStore((s) => s.tables);
  const settings = useStore((s) => s.settings);
  const tz = useTz();
  const check = useMemo(() => Logic.evaluateDay(tables, settings, date, tz), [tables, settings, date, tz]);
  const wallet = tables.rewards.filter((r) => !r.deletedAt && r.status === 'Earned').length;
  const unearned = tables.rewards.filter((r) => !r.deletedAt && r.status === 'Unearned').length;
  if (!check.criteria.length) return null;
  const met = check.criteria.filter((c) => c.met).length;
  return (
    <Link to="/rewards" className="card card-hover p-3 block">
      <div className="flex items-center gap-2 mb-2">
        <Trophy size={16} className={check.perfect ? 'text-good' : 'text-accent'} aria-hidden />
        <span className="text-sm font-medium flex-1">{check.perfect ? 'Perfect day so far!' : `Perfect day: ${met} of ${check.criteria.length}`}</span>
        <span className="text-xs text-muted">{wallet} in wallet{unearned ? ` · ${unearned} unearned` : ''}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {check.criteria.map((c) => <span key={c.key} className={`chip ${c.met ? '!text-good' : ''}`} title={c.detail}>{c.met ? <Check size={11} /> : <Circle size={10} />} {c.label}</span>)}
      </div>
    </Link>
  );
}

export default function TodayPage() {
  const tables = useStore((s) => s.tables);
  const name = useStore((s) => s.settings.ownerName);
  const today = useToday();
  const tz = useTz();
  const [date, setDate] = useState(today);
  const routine = useMemo(() => Logic.routineDay(tables, date), [tables, date]);
  const review = useMemo(() => Logic.reviewQueue(tables.spends).length, [tables.spends]);
  const affirmation = useMemo(() => Logic.dailyAffirmation(tables.affirmations, date), [tables.affirmations, date]);
  const isToday = date === today;
  const todoRows = useMemo(() => Logic.todoView(tables.todos, date, tz).today, [tables.todos, date, tz]);
  const dayTotal = routine.total + todoRows.length;
  const dayDone = routine.done + todoRows.filter((t) => t.done).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="h-page">{isToday ? `${greeting(tz)}${name ? `, ${name}` : ''}` : fmtDateLong(date)}</h1>
          <p className="text-sm text-muted mt-0.5">{isToday ? fmtDateLong(date) : Logic.diffDays(date, today) < 0 ? 'Looking back' : 'Looking ahead'}</p>
        </div>
        <div className="flex items-center gap-1 ml-auto">
          <button className="btn-ghost !min-h-0 !p-1.5" aria-label="Previous day" onClick={() => setDate(Logic.addDays(date, -1))}><ChevronLeft size={17} /></button>
          {!isToday && <button className="btn-outline !min-h-0 !py-1" onClick={() => setDate(today)}>Today</button>}
          <button className="btn-ghost !min-h-0 !p-1.5" aria-label="Next day" onClick={() => setDate(Logic.addDays(date, 1))}><ChevronRight size={17} /></button>
        </div>
      </div>

      {dayTotal > 0 && (
        <div className="card p-4 flex items-center gap-4 bg-gradient-to-br from-surface to-accent-soft/60">
          <ProgressRing done={dayDone} total={dayTotal} label={`${dayDone} of ${dayTotal} done ${isToday ? 'today' : 'on this day'}`} />
          <div className="min-w-0">
            <p className="font-semibold tracking-tight">{dayDone} of {dayTotal} done {isToday ? 'today' : 'on this day'}</p>
            <p className="text-sm text-muted">{dayDone === dayTotal ? 'Everything ticked off. Enjoy the rest of your day.' : dayDone === 0 ? 'One small tick gets the day moving.' : dayDone / dayTotal >= 0.5 ? 'Over halfway there. Keep going!' : 'Nice start. Keep the momentum.'}</p>
          </div>
        </div>
      )}

      {affirmation && (
        <Link to="/affirmations" className="block card card-hover p-4 border-accent/30 bg-accent-soft/50">
          <span className="flex items-start gap-2.5"><Sparkles size={16} className="text-accent mt-0.5 shrink-0" aria-hidden /><span className="text-[15px] leading-snug break-words">{affirmation.text}</span></span>
        </Link>
      )}

      {isToday && review > 0 && (
        <Link to="/money" className="card card-hover p-3 flex items-center gap-2 text-sm"><Wallet size={16} className="text-accent" aria-hidden /><span className="flex-1">{review} {review === 1 ? 'spend' : 'spends'} to review</span><ChevronRight size={15} aria-hidden /></Link>
      )}

      {isToday && <PerfectDayStrip date={date} />}

      <TodayPlanCard date={date} today={today} />

      <RoutineCard date={date} />
    </div>
  );
}
