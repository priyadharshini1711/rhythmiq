import { ChevronLeft, ChevronRight, FolderKanban, Lightbulb, Pencil, Rocket } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Idea, IdeaStatus, Project, ProjectTask, TaskStage } from '../api/types';
import { AddRow, DeleteButton, SyncMark } from '../components/bits';
import { Card, Empty, Field, Modal, PageHeader, Progress, Segmented, Select } from '../components/ui';
import { fmtDate } from '../lib/format';
import { Logic, type ProjectState } from '../lib/logic';
import { createIdea, createProject, createProjectTask, deleteIdea, deleteProject, deleteProjectTask, setProjectTaskStage, updateIdea, updateProject, updateProjectTask } from '../store/actions';
import { useStore, useToday } from '../store/useStore';

const COLUMNS = ['New', 'In progress', 'Done'] as const;
type Column = (typeof COLUMNS)[number] | 'On hold';
const STAGES: TaskStage[] = ['To do', 'Doing', 'Done'];
const STATE_STYLE: Record<ProjectState['state'], string> = { 'On track': 'text-good', Behind: 'text-warning', Overdue: 'text-critical', Done: 'text-muted', 'On hold': 'text-muted' };

/** Arrows move a card one column left or right; on a laptop cards can also be dragged. */
function MoveButtons<T extends string>({ order, value, onMove, label }: { order: readonly T[]; value: T; onMove: (v: T) => void; label: string }) {
  const i = order.indexOf(value);
  return (
    <span className="flex shrink-0" onClick={(e) => e.stopPropagation()}>
      <button className="btn-ghost !min-h-0 !p-1" aria-label={`Move ${label} to ${order[i - 1]}`} disabled={i <= 0} onClick={() => onMove(order[i - 1])}><ChevronLeft size={15} /></button>
      <button className="btn-ghost !min-h-0 !p-1" aria-label={`Move ${label} to ${order[i + 1]}`} disabled={i < 0 || i >= order.length - 1} onClick={() => onMove(order[i + 1])}><ChevronRight size={15} /></button>
    </span>
  );
}

/** A task on the board. Tap its title to rename it or change its due date and notes. */
function TaskCard({ t, stage, today }: { t: ProjectTask; stage: TaskStage; today: string }) {
  const [edit, setEdit] = useState<{ title: string; dueDate: string; notes: string } | null>(null);
  const late = stage !== 'Done' && t.dueDate && t.dueDate < today;
  const save = () => {
    if (!edit || !edit.title.trim()) return;
    const changes: Partial<ProjectTask> = {};
    if (edit.title.trim() !== t.title) changes.title = edit.title.trim();
    if (edit.dueDate !== (t.dueDate || '')) changes.dueDate = edit.dueDate;
    if (edit.notes.trim() !== (t.notes || '')) changes.notes = edit.notes.trim();
    if (Object.keys(changes).length) updateProjectTask(t.id, changes);
    setEdit(null);
  };
  if (edit) return (
    <li className="rounded-md bg-surface border border-accent p-2 space-y-1.5">
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="space-y-1.5">
        <input autoFocus className="field !min-h-0 !py-1.5 text-sm" aria-label="Task title" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} onKeyDown={(e) => { if (e.key === 'Escape') setEdit(null); }} />
        <input type="date" className="field !min-h-0 !py-1 text-xs" aria-label="Due date" value={edit.dueDate} onChange={(e) => setEdit({ ...edit, dueDate: e.target.value })} />
        <textarea className="field !min-h-0 !py-1.5 text-xs" rows={2} placeholder="Notes" aria-label="Notes" value={edit.notes} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} />
        <div className="flex gap-1.5 justify-end">
          <button type="button" className="btn-ghost !min-h-0 !py-1 !px-2 text-xs" onClick={() => setEdit(null)}>Cancel</button>
          <button className="btn-primary !min-h-0 !py-1 !px-2.5 text-xs" disabled={!edit.title.trim()}>Save</button>
        </div>
      </form>
    </li>
  );
  return (
    <li draggable onDragStart={(e) => e.dataTransfer.setData('text/task', t.id)} className="rounded-md bg-surface border border-line p-2 cursor-grab active:cursor-grabbing">
      <div className="flex items-start gap-1">
        <button className={`flex-1 min-w-0 text-left text-sm break-words hover:underline ${stage === 'Done' ? 'line-through text-muted' : ''}`} title="Edit task" onClick={() => setEdit({ title: t.title, dueDate: t.dueDate || '', notes: t.notes || '' })}>{t.title}</button>
        <button className="btn-ghost !min-h-0 !p-1 text-muted" aria-label={`Edit ${t.title}`} onClick={() => setEdit({ title: t.title, dueDate: t.dueDate || '', notes: t.notes || '' })}><Pencil size={13} /></button>
        <DeleteButton label={`Delete ${t.title}`} onClick={() => deleteProjectTask(t.id)} />
      </div>
      {t.notes && <p className="text-xs text-muted mt-0.5 break-words whitespace-pre-line">{t.notes}</p>}
      <div className="flex items-center justify-between gap-1">
        <span className={`text-xs ${late ? 'text-critical font-medium' : 'text-faint'}`}>{t.dueDate ? `${late ? 'Overdue · ' : ''}${fmtDate(t.dueDate, today)}` : ''} <SyncMark id={t.id} /></span>
        <MoveButtons order={STAGES} value={stage} label={t.title} onMove={(v) => setProjectTaskStage(t, v)} />
      </div>
    </li>
  );
}

function TaskBoard({ project }: { project: Project }) {
  const tasks = useStore((s) => s.tables.projectTasks);
  const today = useToday();
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const mine = tasks.filter((t) => t.projectId === project.id && !t.deletedAt).sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
  return (
    <div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {STAGES.map((stage) => {
          const list = mine.filter((t) => Logic.taskStage(t) === stage);
          return (
            <div key={stage} className="rounded-lg bg-sunken p-2 min-h-[80px]" onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { const t = mine.find((x) => x.id === e.dataTransfer.getData('text/task')); if (t && Logic.taskStage(t) !== stage) setProjectTaskStage(t, stage); }}>
              <h4 className="text-xs font-medium text-muted px-1 mb-1.5">{stage} · {list.length}</h4>
              <ul className="space-y-1.5">
                {list.map((t: ProjectTask) => <TaskCard key={t.id} t={t} stage={stage} today={today} />)}
              </ul>
            </div>
          );
        })}
      </div>
      <div className="mt-2">
        <AddRow value={title} onChange={setTitle} placeholder="Add a task" onSubmit={() => { createProjectTask(project.id, title.trim(), due); setTitle(''); setDue(''); }}>
          <input type="date" className="field !w-36" aria-label="Task due date" value={due} onChange={(e) => setDue(e.target.value)} />
        </AddRow>
      </div>
    </div>
  );
}

function ProjectModal({ project, onClose }: { project: Project; onClose: () => void }) {
  const [f, setF] = useState({ name: project.name, description: project.description, goalDate: project.goalDate });
  const close = () => {
    const changes: Partial<Project> = {};
    if (f.name.trim() && f.name.trim() !== project.name) changes.name = f.name.trim();
    if (f.description !== project.description) changes.description = f.description;
    if (f.goalDate !== project.goalDate) changes.goalDate = f.goalDate;
    if (Object.keys(changes).length) updateProject(project.id, changes);
    onClose();
  };
  const column = Logic.projectColumn(project);
  return (
    <Modal wide title="Project" onClose={close} footer={<>
      <button className="btn-danger mr-auto" onClick={() => { deleteProject(project.id); onClose(); }}>Delete</button>
      <button className="btn-primary" onClick={close}>Done</button>
    </>}>
      <div className="space-y-3">
        <Field label="Project"><input className="field" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Goal date"><input type="date" className="field" value={f.goalDate} onChange={(e) => setF({ ...f, goalDate: e.target.value })} /></Field>
          <Field label="Column"><Select<Column> value={column} onChange={(v) => updateProject(project.id, { status: v })} options={['New', 'In progress', 'On hold', 'Done']} /></Field>
        </div>
        <Field label="Description"><textarea rows={2} className="field" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <div><h3 className="label">Tasks</h3><TaskBoard project={project} /></div>
      </div>
    </Modal>
  );
}

function ProjectCard({ p, s, onOpen }: { p: Project; s: ProjectState; onOpen: () => void }) {
  const today = useToday();
  const column = Logic.projectColumn(p);
  return (
    <div draggable onDragStart={(e) => e.dataTransfer.setData('text/project', p.id)} onClick={onOpen} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(); }}
      className={`rounded-lg bg-surface border border-line p-3 cursor-pointer hover:border-faint/60 ${column === 'On hold' ? 'opacity-70' : ''}`}>
      <div className="flex items-start justify-between gap-2"><span className="text-sm font-medium break-words min-w-0">{p.name}</span><span className={`text-[11px] font-medium shrink-0 ${STATE_STYLE[s.state]}`}>{column === 'New' && s.state === 'On track' ? '' : s.state}</span></div>
      {s.total > 0 && <div className="my-2"><Progress value={s.pct} label={p.name} /></div>}
      <div className="flex items-center justify-between gap-1">
        <span className="text-xs text-muted">{s.total ? `${s.done}/${s.total} tasks` : 'No tasks yet'}{p.goalDate ? ` · ${fmtDate(p.goalDate, today)}` : ''} <SyncMark id={p.id} /></span>
        {column !== 'On hold' && <MoveButtons order={COLUMNS} value={column as (typeof COLUMNS)[number]} label={p.name} onMove={(v) => updateProject(p.id, { status: v })} />}
      </div>
    </div>
  );
}

function Board() {
  const tables = useStore((s) => s.tables);
  const today = useToday();
  const onlineCall = useStore((s) => s.online_call);
  const toast = useStore((s) => s.toast);
  const [name, setName] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const cards = useMemo(() => tables.projects.filter((p) => !p.deletedAt).map((p) => ({ p, s: Logic.projectStatus(p, tables.projectTasks, today) }))
    .sort((a, b) => (a.p.goalDate || '9999').localeCompare(b.p.goalDate || '9999')), [tables, today]);
  const freeIdeas = tables.ideas.filter((i) => !i.deletedAt && !i.projectId);
  const onHold = cards.filter((c) => Logic.projectColumn(c.p) === 'On hold');
  const open = tables.projects.find((p) => p.id === openId);
  const fromIdea = async (id: string) => {
    if (!id) return;
    try { await onlineCall('startIdeaAsProject', { id }); toast('Idea added to New', { tone: 'success' }); }
    catch (e) { toast((e as Error).message, { tone: 'error' }); }
  };
  return (
    <div className="space-y-3">
      <div className="card p-3 space-y-2">
        <AddRow value={name} onChange={setName} placeholder="New project" onSubmit={() => { createProject(name.trim()); setName(''); }} />
        {freeIdeas.length > 0 && <Select ariaLabel="Start from an idea" value="" onChange={fromIdea} options={[{ value: '', label: 'Or start one of your ideas…' }, ...freeIdeas.map((i) => ({ value: i.id, label: i.title }))]} />}
      </div>
      {cards.length === 0 && <Card><Empty icon={<FolderKanban size={26} />} title="No projects yet">Add one, or start one of your ideas. It begins in New.</Empty></Card>}
      {cards.length > 0 && (
        <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory -mx-4 px-4 pb-2 lg:mx-0 lg:px-0 lg:grid lg:grid-cols-3 lg:overflow-visible">
          {COLUMNS.map((col) => {
            const list = cards.filter((c) => Logic.projectColumn(c.p) === col);
            return (
              <section key={col} aria-label={col} className="snap-start shrink-0 w-[80vw] max-w-[300px] lg:w-auto lg:max-w-none rounded-xl2 bg-sunken p-2.5"
                onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const id = e.dataTransfer.getData('text/project'); const p = tables.projects.find((x) => x.id === id); if (p && Logic.projectColumn(p) !== col) updateProject(p.id, { status: col }); }}>
                <h2 className="text-xs font-semibold text-muted px-1 mb-2">{col} · {list.length}</h2>
                <div className="space-y-2">{list.map(({ p, s }) => <ProjectCard key={p.id} p={p} s={s} onOpen={() => setOpenId(p.id)} />)}</div>
                {list.length === 0 && <p className="text-xs text-faint px-1 py-3">Nothing here</p>}
              </section>
            );
          })}
        </div>
      )}
      {onHold.length > 0 && (
        <Card title={`On hold · ${onHold.length}`}><div className="space-y-2">{onHold.map(({ p, s }) => <ProjectCard key={p.id} p={p} s={s} onOpen={() => setOpenId(p.id)} />)}</div></Card>
      )}
      {open && <ProjectModal key={open.id} project={open} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function IdeaModal({ idea, onClose }: { idea: Idea; onClose: () => void }) {
  const onlineCall = useStore((s) => s.online_call);
  const toast = useStore((s) => s.toast);
  const [f, setF] = useState({ title: idea.title, notes: idea.notes, tags: idea.tags, status: idea.status });
  const [busy, setBusy] = useState(false);
  const save = () => {
    const changes: Partial<Idea> = {};
    (Object.keys(f) as (keyof typeof f)[]).forEach((k) => { if (f[k] !== idea[k]) (changes as any)[k] = f[k]; });
    if (Object.keys(changes).length) updateIdea(idea.id, changes);
    onClose();
  };
  const start = async () => {
    setBusy(true);
    try { await onlineCall('startIdeaAsProject', { id: idea.id }); toast('Added to your project board', { tone: 'success' }); onClose(); }
    catch (e) { toast((e as Error).message, { tone: 'error' }); }
    finally { setBusy(false); }
  };
  return (
    <Modal title="Idea" onClose={onClose} footer={<>
      <button className="btn-danger mr-auto" onClick={() => { deleteIdea(idea.id); onClose(); }}>Delete</button>
      <button className="btn-ghost" onClick={onClose}>Cancel</button>
      <button className="btn-primary" disabled={!f.title.trim()} onClick={save}>Save</button>
    </>}>
      <div className="space-y-3">
        <Field label="Idea"><input className="field" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Notes"><textarea rows={5} className="field" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tags"><input className="field" value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} placeholder="ai, mobile" /></Field>
          <Field label="Status"><Select<IdeaStatus> value={f.status} onChange={(v) => setF({ ...f, status: v })} options={['Idea', 'Started', 'Parked']} /></Field>
        </div>
        {!idea.projectId && <button className="btn-outline" disabled={busy} onClick={start}><Rocket size={14} /> Start as a project</button>}
      </div>
    </Modal>
  );
}

/** Ideas are a plain running list; the newest is at the top. */
function IdeasList() {
  const ideas = useStore((s) => s.tables.ideas);
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<Idea | null>(null);
  const list = ideas.filter((i) => !i.deletedAt).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  return (
    <div className="space-y-3">
      <div className="card p-3"><AddRow value={text} onChange={setText} placeholder="A project idea" onSubmit={() => { createIdea(text.trim()); setText(''); }} /></div>
      {list.length === 0 ? <Card><Empty icon={<Lightbulb size={26} />} title="No ideas yet">Jot them down here. Start one as a project when you’re ready.</Empty></Card> : (
        <div className="card p-2">
          <ul className="divide-y divide-line">
            {list.map((i) => (
              <li key={i.id}>
                <button className="w-full text-left px-2 py-2.5 hover:bg-sunken/70 rounded-lg" onClick={() => setEditing(i)}>
                  <span className={`block text-sm break-words ${i.status === 'Parked' ? 'text-muted' : ''}`}>{i.title}</span>
                  <span className="block text-xs text-muted truncate">{[i.projectId ? 'On the project board' : i.status !== 'Idea' ? i.status : '', i.notes].filter(Boolean).join(' · ')} <SyncMark id={i.id} /></span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {editing && <IdeaModal key={editing.id} idea={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

export default function ProjectsPage() {
  const [tab, setTab] = useState<'board' | 'ideas'>('board');
  return (
    <div className="space-y-4">
      <PageHeader title="Projects" />
      <Segmented value={tab} onChange={setTab} ariaLabel="Section" options={[{ value: 'board', label: 'Board' }, { value: 'ideas', label: 'Ideas' }]} />
      {tab === 'board' ? <Board /> : <IdeasList />}
    </div>
  );
}
