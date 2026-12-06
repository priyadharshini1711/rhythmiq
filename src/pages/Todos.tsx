import { History, Inbox, Settings2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Priority, Todo } from '../api/types';
import { AddRow } from '../components/bits';
import { AreaDot, AreasModal, TodoModal, TodoRow, useAreas } from '../components/todos';
import { Card, Empty, PageHeader, Segmented, Select } from '../components/ui';
import { Logic } from '../lib/logic';
import { createTodo } from '../store/actions';
import { useStore, useToday, useTz } from '../store/useStore';

type Sort = 'oldest' | 'newest' | 'priority' | 'postponed';
const AREA_KEY = 'rhythmiq.todos.area';

/** Each area keeps a backlog. Plan items into Today from here or from the Today page. */
export default function TodosPage() {
  const todos = useStore((s) => s.tables.todos);
  const today = useToday();
  const tz = useTz();
  const areas = useAreas();
  const [areaId, setAreaIdState] = useState<string>(() => localStorage.getItem(AREA_KEY) || 'all');
  const setAreaId = (v: string) => { setAreaIdState(v); try { localStorage.setItem(AREA_KEY, v); } catch { /* not remembered */ } };
  const [sort, setSort] = useState<Sort>('oldest');
  const [view, setView] = useState<'backlog' | 'done'>('backlog');
  const [text, setText] = useState('');
  const [priority, setPriority] = useState<Priority | ''>('');
  const [editing, setEditing] = useState<Todo | null>(null);
  const [managing, setManaging] = useState(false);

  const v = useMemo(() => Logic.todoView(todos, today, tz), [todos, today, tz]);
  const inArea = (t: Todo) => areaId === 'all' || Logic.areaOf(t) === areaId;
  const backlog = useMemo(() => {
    const rows = v.backlog.filter(inArea);
    const rank = (t: Todo) => (t.priority ? Logic.PRIORITY_RANK[t.priority] : 9);
    if (sort === 'newest') rows.reverse();
    if (sort === 'priority') rows.sort((a, b) => rank(a) - rank(b));
    if (sort === 'postponed') rows.sort((a, b) => Logic.todoPostponed(b, today) - Logic.todoPostponed(a, today));
    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v, areaId, sort, today]);
  const done = useMemo(() => v.done.filter(inArea).slice(0, 100), [v, areaId]); // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    v.backlog.forEach((t) => { const k = Logic.areaOf(t); c[k] = (c[k] || 0) + 1; });
    return c;
  }, [v]);
  const addArea = areaId === 'all' ? (areas[0] ? areas[0].id : 'area_personal') : areaId;

  return (
    <div className="space-y-4">
      <PageHeader title="To-dos" subtitle={`${v.backlog.length} in backlogs · ${v.today.length} planned today`}
        actions={<button className="btn-outline" onClick={() => setManaging(true)}><Settings2 size={15} /> Edit areas</button>} />

      <div className="flex gap-2 overflow-x-auto scrollbar-none -mx-1 px-1 pb-1" role="group" aria-label="Area">
        <button className={`chip !py-1.5 !px-3 ${areaId === 'all' ? '!bg-accent !text-white' : ''}`} aria-pressed={areaId === 'all'} onClick={() => setAreaId('all')}>All <span className="tabular-nums opacity-80">{v.backlog.length}</span></button>
        {areas.map((a) => (
          <button key={a.id} className={`chip !py-1.5 !px-3 whitespace-nowrap ${areaId === a.id ? '!bg-accent !text-white' : ''}`} aria-pressed={areaId === a.id} onClick={() => setAreaId(a.id)}>
            <AreaDot area={a} />{a.name} <span className="tabular-nums opacity-80">{counts[a.id] || 0}</span>
          </button>
        ))}
      </div>

      <Card>
        <AddRow value={text} onChange={setText} placeholder={`Add to ${areaId === 'all' ? (areas[0] ? areas[0].name : 'Personal') : (areas.find((a) => a.id === areaId) || { name: 'backlog' }).name}`}
          onSubmit={() => { createTodo(text.trim(), addArea, { priority }); setText(''); }}>
          <Select value={priority} onChange={setPriority} ariaLabel="Priority" className="!w-auto" options={[{ value: '', label: 'No priority' }, { value: 'High', label: 'High' }, { value: 'Medium', label: 'Medium' }, { value: 'Low', label: 'Low' }]} />
        </AddRow>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented value={view} onChange={setView} ariaLabel="Show" options={[{ value: 'backlog', label: 'Backlog' }, { value: 'done', label: <span className="inline-flex items-center gap-1"><History size={13} /> Done</span> }]} />
        {view === 'backlog' && <Select value={sort} onChange={setSort} ariaLabel="Sort" className="!w-auto" options={[
          { value: 'oldest', label: 'Oldest first' }, { value: 'newest', label: 'Newest first' }, { value: 'priority', label: 'Priority' }, { value: 'postponed', label: 'Most postponed' }
        ]} />}
      </div>

      <Card>
        {view === 'backlog' ? (
          backlog.length === 0
            ? <Empty icon={<Inbox size={24} />} title="Backlog is clear">Add something above. Tap the calendar icon on an item to plan it for today.</Empty>
            : <ul className="-mx-2">{backlog.map((t) => <TodoRow key={t.id} t={t} mode="backlog" showArea={areaId === 'all'} onOpen={setEditing} />)}</ul>
        ) : (
          done.length === 0
            ? <Empty icon={<History size={24} />} title="Nothing finished yet">Finished to-dos are kept here with the day you did them.</Empty>
            : <ul className="-mx-2">{done.map((t) => <TodoRow key={t.id} t={t} mode="done" showArea={areaId === 'all'} onOpen={setEditing} />)}</ul>
        )}
      </Card>
      {editing && <TodoModal key={editing.id} todo={editing} onClose={() => setEditing(null)} />}
      {managing && <AreasModal onClose={() => setManaging(false)} />}
    </div>
  );
}
