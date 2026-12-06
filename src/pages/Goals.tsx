import { Target } from 'lucide-react';
import { useState } from 'react';
import type { Goal, GoalStatus, Horizon } from '../api/types';
import { AddRow, SyncMark } from '../components/bits';
import { Card, Empty, Field, Modal, PageHeader, Progress, Segmented, Select } from '../components/ui';
import { fmtDate } from '../lib/format';
import { createGoal, deleteGoal, updateGoal } from '../store/actions';
import { useStore, useToday } from '../store/useStore';

function GoalModal({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const [f, setF] = useState({ title: goal.title, horizon: goal.horizon, targetDate: goal.targetDate, progress: +goal.progress || 0, status: goal.status, notes: goal.notes });
  const save = () => {
    const changes: Partial<Goal> = {};
    (Object.keys(f) as (keyof typeof f)[]).forEach((k) => { if (f[k] !== (k === 'progress' ? +goal.progress || 0 : goal[k])) (changes as any)[k] = f[k]; });
    if (Object.keys(changes).length) updateGoal(goal.id, changes);
    onClose();
  };
  return (
    <Modal title="Goal" onClose={onClose} footer={<>
      <button className="btn-danger mr-auto" onClick={() => { deleteGoal(goal.id); onClose(); }}>Delete</button>
      <button className="btn-ghost" onClick={onClose}>Cancel</button>
      <button className="btn-primary" disabled={!f.title.trim()} onClick={save}>Save</button>
    </>}>
      <div className="space-y-3">
        <Field label="Goal"><input className="field" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Term"><Select<Horizon> value={f.horizon} onChange={(v) => setF({ ...f, horizon: v })} options={[{ value: 'Short', label: 'Short-term' }, { value: 'Long', label: 'Long-term' }]} /></Field>
          <Field label="Status"><Select<GoalStatus> value={f.status} onChange={(v) => setF({ ...f, status: v, progress: v === 'Done' ? 100 : f.progress })} options={['Active', 'Done', 'Dropped']} /></Field>
        </div>
        <Field label="Target date"><input type="date" className="field" value={f.targetDate} onChange={(e) => setF({ ...f, targetDate: e.target.value })} /></Field>
        <Field label={`Progress: ${f.progress}%`}><input type="range" min={0} max={100} step={5} className="w-full accent-[rgb(var(--accent))]" value={f.progress} onChange={(e) => setF({ ...f, progress: +e.target.value })} /></Field>
        <Field label="Notes"><textarea rows={3} className="field" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

export default function GoalsPage() {
  const goals = useStore((s) => s.tables.goals);
  const today = useToday();
  const [tab, setTab] = useState<Horizon>('Short');
  const [text, setText] = useState('');
  const [date, setDate] = useState('');
  const [editing, setEditing] = useState<Goal | null>(null);
  const list = goals.filter((g) => !g.deletedAt && g.horizon === tab).sort((a, b) => (a.targetDate || '9999') < (b.targetDate || '9999') ? -1 : 1);
  const active = list.filter((g) => g.status === 'Active');
  const closed = list.filter((g) => g.status !== 'Active');
  const card = (g: Goal) => {
    const late = g.status === 'Active' && g.targetDate && g.targetDate < today;
    return (
      <button key={g.id} className={`card p-4 text-left w-full hover:border-faint/60 ${g.status !== 'Active' ? 'opacity-70' : ''}`} onClick={() => setEditing(g)}>
        <span className="flex items-start justify-between gap-2"><span className="font-medium break-words min-w-0">{g.title}</span><span className="text-sm font-semibold tabular-nums shrink-0">{+g.progress || 0}%</span></span>
        <span className="block my-2.5"><Progress value={+g.progress || 0} label={g.title} /></span>
        <span className="flex flex-wrap gap-x-3 text-xs text-muted">
          {g.status !== 'Active' && <span>{g.status}</span>}
          {g.targetDate && <span className={late ? 'text-critical font-medium' : ''}>{late ? 'Was due ' : 'By '}{fmtDate(g.targetDate, today)}</span>}
          <SyncMark id={g.id} />
        </span>
      </button>
    );
  };
  return (
    <div className="space-y-4">
      <PageHeader title="Goals" />
      <Segmented value={tab} onChange={setTab} ariaLabel="Term" options={[{ value: 'Short', label: 'Short-term' }, { value: 'Long', label: 'Long-term' }]} />
      <div className="card p-3">
        <AddRow value={text} onChange={setText} placeholder={tab === 'Short' ? 'A goal for the next few months' : 'A goal for the years ahead'} onSubmit={() => { createGoal(text.trim(), tab, date); setText(''); setDate(''); }}>
          <input type="date" className="field !w-auto hidden sm:block" aria-label="Target date" value={date} onChange={(e) => setDate(e.target.value)} />
        </AddRow>
      </div>
      {list.length === 0 && <Card><Empty icon={<Target size={26} />} title={`No ${tab === 'Short' ? 'short' : 'long'}-term goals yet`} /></Card>}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">{active.map(card)}</div>
      {closed.length > 0 && <><h2 className="h-card pt-2">Done or dropped</h2><div className="grid grid-cols-1 md:grid-cols-2 gap-3">{closed.map(card)}</div></>}
      {editing && <GoalModal key={editing.id} goal={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
