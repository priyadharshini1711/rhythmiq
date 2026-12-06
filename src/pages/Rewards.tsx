import { BookOpen, Check, Film, Flame, Gift, Pencil, Scale, Settings2, Sparkles, Star, Trophy, Tv } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';
import type { Book, CustomReward, Movie, Reward, Series, Settings } from '../api/types';
import { AddRow, DeleteButton, SyncMark } from '../components/bits';
import { ChartCard, ColumnChart, Heatmap } from '../components/charts';
import { Card, Empty, Field, Modal, PageHeader, Segmented, Select, Toggle } from '../components/ui';
import { fmtDate, fmtTime, fmtWhen, spendCategories } from '../lib/format';
import { Logic, type TreatKind, type TreatWeek } from '../lib/logic';
import { createRec, deleteRec, runEvaluations, saveSettings, updateRec, useReward } from '../store/actions';
import { useStore, useToday, useTz } from '../store/useStore';

type LogTable = 'books' | 'movies' | 'series' | 'customRewardLogs';
const LOG_FOR_TYPE: Record<string, LogTable> = { rwt_movie: 'movies', rwt_series: 'series', rwt_book: 'books' };
const KIND_ICON: Record<TreatKind, ReactNode> = { Book: <BookOpen size={14} />, Film: <Film size={14} />, Series: <Tv size={14} />, Custom: <Sparkles size={14} /> };
const KIND_LABEL: Record<TreatKind, [string, string]> = { Book: ['book', 'books'], Film: ['film', 'films'], Series: ['series session', 'series sessions'], Custom: ['custom reward', 'custom rewards'] };

function Stars({ value, onChange }: { value: number; onChange?: (n: number) => void }) {
  return (
    <span className="inline-flex" role={onChange ? 'radiogroup' : undefined} aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" disabled={!onChange} aria-label={`${n} stars`} aria-pressed={n <= value} className="p-0.5 disabled:cursor-default" onClick={() => onChange && onChange(n === value ? 0 : n)}>
          <Star size={14} className={n <= value ? 'text-warning fill-current' : 'text-faint'} />
        </button>
      ))}
    </span>
  );
}

/** Spend a reward (or log one honestly without), and record what it was. */
function UseModal({ reward, onClose }: { reward?: Reward; onClose: () => void }) {
  const types = useStore((s) => s.tables.rewardTypes).filter((t) => !t.deletedAt && !t.archived);
  const toast = useStore((s) => s.toast);
  const usable = types.filter((t) => !reward || t.earnedBy === 'Any' || reward.kind === 'Any' || t.earnedBy === reward.kind);
  const customType = usable.find((t) => t.id === 'rwt_custom');
  const customs = useStore((s) => s.tables.customRewards).filter((c) => !c.deletedAt && !c.archived).sort((a, b) => (+a.sortOrder || 0) - (+b.sortOrder || 0));
  // Your own custom rewards appear as choices of their own, paid for with the "Custom reward" type.
  const choices = [...usable.filter((t) => t.id !== 'rwt_custom').map((t) => ({ value: t.id, label: t.name })), ...(customType ? customs.map((c) => ({ value: `custom:${c.id}`, label: c.name })) : [])];
  const [choice, setChoice] = useState(choices[0] ? choices[0].value : '');
  const customId = choice.startsWith('custom:') ? choice.slice(7) : '';
  const typeId = customId && customType ? customType.id : choice;
  const [title, setTitle] = useState('');
  const [extra, setExtra] = useState('');
  const [rating, setRating] = useState(0);
  const [episodes, setEpisodes] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [pickedId, setPickedId] = useState('');
  const table: LogTable | undefined = customId ? 'customRewardLogs' : LOG_FOR_TYPE[typeId];
  const movies = useStore((s) => s.tables.movies);
  const seriesRows = useStore((s) => s.tables.series);
  const books = useStore((s) => s.tables.books);
  // Pick from your read list or watchlist: that item is marked read or watched instead of a new one being added.
  const watchlist: { id: string; title: string }[] = table === 'books' ? books.filter((x) => !x.deletedAt && (x.status === 'Want to read' || x.status === 'Reading'))
    : (table === 'movies' ? movies : table === 'series' ? seriesRows : [] as (Movie | Series)[]).filter((x) => !x.deletedAt && x.status === 'Want to watch');
  const picked = watchlist.find((x) => x.id === pickedId);
  const save = async () => {
    setBusy(true);
    const record: Record<string, unknown> = table === 'books' ? { title, author: extra, status: 'Finished', finishedAt: new Date().toISOString() }
      : table === 'movies' ? { title, where: extra, rating: rating || '' }
      : table === 'series' ? { title, where: extra, episodes: episodes === '' ? '' : +episodes, rating: rating || '' }
      : table === 'customRewardLogs' ? { customRewardId: customId, doneAt: new Date().toISOString() } : {};
    try {
      await useReward({ rewardTypeId: typeId, rewardId: reward ? reward.id : undefined, what: table ? undefined : title, notes, entry: table && (customId || title.trim()) ? { table, record: { ...record, notes }, existingId: picked && picked.title === title ? picked.id : undefined } : undefined });
      toast(reward ? 'Enjoy! Reward used.' : 'Logged as unearned. Honesty counts.', { tone: 'success' });
      onClose();
    } catch (e) { toast((e as Error).message, { tone: 'error' }); } finally { setBusy(false); }
  };
  return (
    <Modal title={reward ? `Use your ${reward.kind.toLowerCase()} reward` : 'Log a treat you didn’t earn'} onClose={onClose} footer={<>
      <button className="btn-ghost" onClick={onClose}>Cancel</button>
      <button className="btn-primary" disabled={busy || !typeId || (!customId && !title.trim())} onClick={save}>{reward ? 'Use reward' : 'Log it'}</button>
    </>}>
      {!reward && <p className="text-sm text-muted mb-3">No judgement: it is recorded as unearned, so your stats stay true.</p>}
      <div className="space-y-3">
        <Field label="Treat"><Select value={choice} onChange={(v) => { setChoice(v); setPickedId(''); }} options={choices} /></Field>
        {!customId && <Field label={table ? 'Title' : 'What'}><input autoFocus className="field" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>}
        {watchlist.length > 0 && (
          <div className="flex flex-wrap gap-1.5 -mt-1"><span className="text-xs text-muted self-center">{table === 'books' ? 'From your read list:' : 'From your watchlist:'}</span>
            {watchlist.slice(0, 8).map((x) => <button key={x.id} type="button" aria-pressed={pickedId === x.id} className={`chip !py-1 ${pickedId === x.id ? '!bg-accent !text-white' : ''}`} onClick={() => { setPickedId(x.id); setTitle(x.title); }}>{x.title}</button>)}
          </div>
        )}
        {table === 'books' && <Field label="Author"><input className="field" value={extra} onChange={(e) => setExtra(e.target.value)} /></Field>}
        {table === 'movies' && <><Field label="Where (cinema, Netflix…)"><input className="field" value={extra} onChange={(e) => setExtra(e.target.value)} /></Field><div><span className="label">Rating</span><Stars value={rating} onChange={setRating} /></div></>}
        {table === 'series' && <div className="grid grid-cols-2 gap-3"><Field label="Where (Netflix, Prime…)"><input className="field" value={extra} onChange={(e) => setExtra(e.target.value)} /></Field><Field label="Episodes"><input type="number" min={0} className="field" value={episodes} onChange={(e) => setEpisodes(e.target.value)} /></Field></div>}
        <Field label="Notes"><input className="field" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

function CriteriaModal({ onClose }: { onClose: () => void }) {
  const tables = useStore((s) => s.tables);
  const settings = useStore((s) => s.settings);
  const [r, setR] = useState<Settings['rewards']>(() => JSON.parse(JSON.stringify(settings.rewards)));
  const day = r.day, week = r.week;
  const setDay = (p: Partial<typeof day>) => setR({ ...r, day: { ...day, ...p } });
  const plan = Logic.activePlan(tables.routinePlans.filter((p) => !p.deletedAt), Logic.localDate(new Date().toISOString(), settings.timezone));
  const sections = plan ? tables.routineSections.filter((x) => x.planId === plan.id && !x.deletedAt) : [];
  const cats = spendCategories(tables).filter((c) => c.id !== Logic.TRANSFERS);
  return (
    <Modal wide title="What makes a perfect day" onClose={onClose} footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" onClick={() => { saveSettings({ rewards: r }); onClose(); }}>Save</button></>}>
      <div className="space-y-4">
        <div className="space-y-2">
          <h3 className="h-card">A perfect day</h3>
          <Field label="Planned to-dos done (%)" hint="0 turns this rule off."><input type="number" min={0} max={100} className="field !w-28" value={day.todoPct} onChange={(e) => setDay({ todoPct: +e.target.value || 0 })} /></Field>
          <Toggle checked={day.healthLogged} onChange={(v) => setDay({ healthLogged: v })} label="Health log filled in for every goal" />
          <Toggle checked={day.habitsMet} onChange={(v) => setDay({ habitsMet: v })} label="Every habit goal done" />
          <Field label="Routine"><Segmented value={day.routine} onChange={(v) => setDay({ routine: v })} ariaLabel="Routine rule" options={[{ value: 'none', label: 'Not needed' }, { value: 'all', label: 'All of it' }, { value: 'sections', label: 'Chosen sections' }]} /></Field>
          {day.routine === 'sections' && (
            <div className="flex flex-wrap gap-2">
              {[{ id: '', name: 'General' }, ...sections].map((x) => (
                <Toggle key={x.id || 'general'} checked={day.routineSectionIds.includes(x.id)} label={x.name}
                  onChange={(v) => setDay({ routineSectionIds: v ? [...day.routineSectionIds, x.id] : day.routineSectionIds.filter((i) => i !== x.id) })} />
              ))}
            </div>
          )}
          <div>
            <span className="label">Spending limits for the day</span>
            {day.spendLimits.map((l, i) => (
              <div key={i} className="flex gap-2 mb-2">
                <select className="field flex-1" aria-label="Category" value={l.categoryId} onChange={(e) => setDay({ spendLimits: day.spendLimits.map((x, j) => (j === i ? { ...x, categoryId: e.target.value } : x)) })}>
                  {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <input type="number" min={0} className="field !w-28" aria-label="At most (₹)" value={l.max} onChange={(e) => setDay({ spendLimits: day.spendLimits.map((x, j) => (j === i ? { ...x, max: +e.target.value || 0 } : x)) })} />
                <DeleteButton label="Remove limit" onClick={() => setDay({ spendLimits: day.spendLimits.filter((_, j) => j !== i) })} />
              </div>
            ))}
            <button className="btn-ghost" onClick={() => setDay({ spendLimits: [...day.spendLimits, { categoryId: cats[0] ? cats[0].id : '', max: 200 }] })}>Add a limit</button>
          </div>
        </div>
        <div className="space-y-2">
          <h3 className="h-card">A perfect week</h3>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Perfect days needed"><input type="number" min={0} max={7} className="field" value={week.perfectDays} onChange={(e) => setR({ ...r, week: { ...week, perfectDays: +e.target.value || 0 } })} /></Field>
            <Field label="Week’s to-dos done (%)"><input type="number" min={0} max={100} className="field" value={week.todoPct} onChange={(e) => setR({ ...r, week: { ...week, todoPct: +e.target.value || 0 } })} /></Field>
          </div>
        </div>
        <div className="space-y-2">
          <h3 className="h-card">This year</h3>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Books to read"><input type="number" min={0} className="field" value={r.yearTargets.books} onChange={(e) => setR({ ...r, yearTargets: { ...r.yearTargets, books: +e.target.value || 0 } })} /></Field>
            <Field label="Films to watch"><input type="number" min={0} className="field" value={r.yearTargets.movies} onChange={(e) => setR({ ...r, yearTargets: { ...r.yearTargets, movies: +e.target.value || 0 } })} /></Field>
          </div>
        </div>
        <p className="text-xs text-faint">Each evening the app checks the day that just ended and puts a reward in your wallet if it was perfect. Days are judged once.</p>
      </div>
    </Modal>
  );
}

type ListTable = 'books' | 'movies' | 'series';
type ListRow = (Book | Movie | Series) & { author?: string; episodes?: number | '' };
const LIST_COPY: Record<ListTable, { list: string; done: string; doneVerb: string; noun: string; plural: string; add: string; log: string; empty: string }> = {
  books: { list: 'To read', done: 'Read', doneVerb: 'Read', noun: 'book', plural: 'books', add: 'Add a book to read', log: 'Read today', empty: 'No books read yet. Mark one from your list as read: it counts as a treat on that day.' },
  movies: { list: 'To watch', done: 'Watched', doneVerb: 'Watched', noun: 'film', plural: 'films', add: 'Add a film to watch', log: 'Watched today', empty: 'No films watched yet. Mark one from your list as watched: it counts as a treat on that day.' },
  series: { list: 'To watch', done: 'Watched', doneVerb: 'Watched', noun: 'series', plural: 'series', add: 'Add a series to watch', log: 'Watched today', empty: 'No series sittings yet. Each one you mark watched counts as a treat on that day.' }
};
const isDone = (table: ListTable, x: { status?: string }) => (table === 'books' ? x.status === 'Finished' : x.status !== 'Want to watch');
const isWatched = (x: { status?: string }) => x.status !== 'Want to watch';
const doneDate = (x: ListRow) => ('finishDate' in x ? x.finishDate : (x as Movie).date) || '';
const doneAt = (x: ListRow) => ('finishedAt' in x ? x.finishedAt : (x as Movie).watchedAt) || '';

/**
 * Books, films or series as one page: a list of what you want to read or watch, and what you have. Marking an item
 * read or watched stamps the day and time, and from then on it counts as a treat on that day.
 */
function ListTab({ table }: { table: ListTable }) {
  const rows = useStore((s) => s.tables[table]) as ListRow[];
  const today = useToday();
  const tz = useTz();
  const c = LIST_COPY[table];
  const live = rows.filter((x) => !x.deletedAt && x.status !== 'Dropped');
  const list = live.filter((x) => !isDone(table, x)).sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
  const done = live.filter((x) => isDone(table, x)).sort((a, b) => (doneDate(a) === doneDate(b) ? ((doneAt(a) || a.createdAt) < (doneAt(b) || b.createdAt) ? 1 : -1) : doneDate(a) < doneDate(b) ? 1 : -1));
  const [title, setTitle] = useState('');
  const [eps, setEps] = useState('');
  const stamp = (): Record<string, string> => (table === 'books' ? { status: 'Finished', finishDate: today, finishedAt: new Date().toISOString() } : { status: 'Watched', date: today, watchedAt: new Date().toISOString() });
  const unstamp = (): Record<string, string> => (table === 'books' ? { status: 'Want to read', finishDate: '', finishedAt: '' } : { status: 'Want to watch', date: '', watchedAt: '' });
  const save = () => { createRec(table, { title: title.trim(), ...unstamp() }, `Add “${title.trim()}” to your list`); setTitle(''); };
  const logNow = (t: string) => {
    createRec(table, { title: t.trim(), ...stamp(), ...(table === 'series' && eps !== '' ? { episodes: +eps } : {}) }, `${c.doneVerb} “${t.trim()}”`);
    setTitle(''); setEps('');
  };
  const markDone = (x: ListRow) => updateRec(table, x.id, stamp(), `${c.doneVerb} “${x.title}”`);
  const recent = table === 'series' ? Array.from(new Set(done.map((x) => x.title))).slice(0, 6) : [];
  return (
    <div className="space-y-4">
      <Card>
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); if (title.trim()) save(); }}>
          <input className="field flex-1 min-w-[10rem]" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={c.add} aria-label={c.add} autoComplete="off" />
          {table === 'series' && <input type="number" min={0} className="field !w-20" placeholder="Eps" aria-label="Episodes" value={eps} onChange={(e) => setEps(e.target.value)} />}
          <button type="submit" className="btn-outline shrink-0" disabled={!title.trim()}>Save to list</button>
          <button type="button" className="btn-primary shrink-0" disabled={!title.trim()} onClick={() => logNow(title)}><Check size={14} /> {c.log}</button>
        </form>
        {recent.length > 0 && <div className="flex flex-wrap gap-1.5 mt-2"><span className="text-xs text-muted self-center">Watched again today:</span>{recent.map((t) => <button key={t} className="chip !py-1" onClick={() => logNow(t)}>{t}</button>)}</div>}
      </Card>
      <Card title={`${c.list}${list.length ? ` · ${list.length}` : ''}`}>
        <ul className="divide-y divide-line">
          {list.map((x) => (
            <li key={x.id} className="flex items-center gap-2 py-2">
              <span className="min-w-0 flex-1">
                <span className="block text-sm truncate">{x.title}</span>
                <span className="block text-xs text-muted">{[x.author, x.status === 'Reading' ? 'Reading now' : `Saved ${fmtDate(Logic.localDate(x.createdAt, tz), today)}`].filter(Boolean).join(' · ')} <SyncMark id={x.id} /></span>
              </span>
              <button className="btn-outline !min-h-0 !py-1 !px-2.5 text-xs" onClick={() => markDone(x)}><Check size={13} /> {c.doneVerb}</button>
              <DeleteButton label={`Remove ${x.title}`} onClick={() => deleteRec(table, x.id, 'Remove from list')} />
            </li>
          ))}
          {!list.length && <li className="py-2 text-sm text-muted">Nothing on your list. Save {c.plural} here, then mark them {c.doneVerb.toLowerCase()} when you do.</li>}
        </ul>
      </Card>
      <Card title={`${c.done}${done.length ? ` · ${done.length}` : ''}`}>
        <ul className="divide-y divide-line">
          {done.map((x) => {
            const e = x.episodes;
            return (
              <li key={x.id} className="flex items-center gap-2 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm truncate">{x.title}{table === 'series' && e !== '' && e !== undefined && +e > 0 ? <span className="text-muted"> · {e} {+e === 1 ? 'episode' : 'episodes'}</span> : null}</span>
                  <span className="block text-xs text-muted">{[fmtWhen(doneDate(x), doneAt(x), today, tz), x.author, (x as Movie).where, x.rewardId ? 'reward' : 'treat'].filter(Boolean).join(' · ')} <SyncMark id={x.id} /></span>
                </span>
                <Stars value={+x.rating || 0} onChange={(n) => updateRec(table, x.id, { rating: n || '' }, `Rate ${c.noun}`)} />
                <button className="btn-ghost !min-h-0 !px-2 text-xs" title="Move back to your list" onClick={() => updateRec(table, x.id, unstamp(), 'Back to list')}>Undo</button>
                <DeleteButton label={`Delete ${x.title}`} onClick={() => deleteRec(table, x.id, `Delete ${c.noun}`)} />
              </li>
            );
          })}
          {!done.length && <li className="py-2 text-sm text-muted">{c.empty}</li>}
        </ul>
      </Card>
    </div>
  );
}

const CUSTOM_COLORS = ['#ea580c', '#db2777', '#7c3aed', '#0d9488', '#0284c7', '#65a30d', '#c026d3', '#4f46e5'];

/** One custom reward in edit mode: rename, recolour, archive or delete. */
function CustomEditRow({ item }: { item: CustomReward }) {
  const [name, setName] = useState(item.name);
  const save = () => { const v = name.trim(); if (v && v !== item.name) updateRec('customRewards', item.id, { name: v }, 'Rename custom reward'); };
  return (
    <li className="flex items-center gap-2 py-1.5">
      <input type="color" aria-label={`Colour of ${item.name}`} className="h-8 w-8 rounded-md border border-line bg-transparent shrink-0 cursor-pointer" value={item.color || '#ea580c'}
        onChange={(e) => updateRec('customRewards', item.id, { color: e.target.value }, 'Change colour')} />
      <input className="field flex-1 min-w-0" value={name} aria-label="Name" onChange={(e) => setName(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
      <button className="btn-ghost !min-h-0 !px-2 text-xs" onClick={() => updateRec('customRewards', item.id, { archived: !item.archived }, item.archived ? 'Restore' : 'Archive')}>{item.archived ? 'Restore' : 'Archive'}</button>
      <DeleteButton label={`Delete ${item.name}`} onClick={() => deleteRec('customRewards', item.id, 'Delete custom reward')} />
    </li>
  );
}

/** Your own treats (a coffee date, a parlour visit, a trip): one list. Marking one done logs it for today, and it counts as a treat. */
function CustomTab() {
  const all = useStore((s) => s.tables.customRewards);
  const logs = useStore((s) => s.tables.customRewardLogs);
  const today = useToday();
  const tz = useTz();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const sorted = all.filter((x) => !x.deletedAt).sort((a, b) => (a.archived ? 1 : 0) - (b.archived ? 1 : 0) || (+a.sortOrder || 0) - (+b.sortOrder || 0));
  const items = sorted.filter((x) => !x.archived);
  const live = logs.filter((l) => !l.deletedAt);
  const doneToday = (id: string) => live.find((l) => l.customRewardId === id && l.date === today);
  const add = () => { createRec('customRewards', { name: name.trim(), color: CUSTOM_COLORS[all.length % CUSTOM_COLORS.length], sortOrder: all.length, archived: false }, `Add “${name.trim()}”`); setName(''); };
  const markDone = (item: CustomReward) => createRec('customRewardLogs', { customRewardId: item.id, date: today, doneAt: new Date().toISOString(), notes: '' }, `“${item.name}” done`);
  const nameOf = (id: string) => (all.find((x) => x.id === id) || { name: 'Removed reward' }).name;
  const colorOf = (id: string) => (all.find((x) => x.id === id) || { color: '' }).color || 'var(--s2)';
  const history = live.slice().sort((a, b) => (a.date === b.date ? ((a.doneAt || a.createdAt) < (b.doneAt || b.createdAt) ? 1 : -1) : a.date < b.date ? 1 : -1)).slice(0, 40);
  return (
    <div className="space-y-4">
      <Card title="Custom rewards" action={<button className="btn-ghost !min-h-0 !py-1 !px-2 text-xs" onClick={() => setEditing(!editing)}>{editing ? <><Check size={13} /> Done</> : <><Pencil size={13} /> Edit</>}</button>}>
        {editing ? (
          <>
            <ul className="mb-2">{sorted.map((x) => <CustomEditRow key={x.id} item={x} />)}</ul>
            <p className="text-xs text-faint">Archived rewards keep their history but leave the list.</p>
          </>
        ) : (
          <>
            <AddRow value={name} onChange={setName} placeholder="Add one: coffee shop, parlour, a trip, a place to visit…" onSubmit={add} />
            <ul className="divide-y divide-line mt-2">
              {items.map((x) => {
                const l = doneToday(x.id);
                return (
                  <li key={x.id} className="flex items-center gap-3 py-2.5">
                    <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: x.color || 'var(--s2)' }} aria-hidden />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm truncate">{x.name}</span>
                      {l && <span className="block text-xs text-good">Done today at {fmtTime(l.doneAt || l.createdAt, tz)}{l.rewardId ? ' · reward' : ''} <SyncMark id={l.id} /></span>}
                    </span>
                    {l ? <button className="btn-ghost !min-h-0 !py-1 !px-2.5 text-xs" onClick={() => deleteRec('customRewardLogs', l.id, `Undo “${x.name}”`)}>Undo</button>
                      : <button className="btn-outline !min-h-0 !py-1 !px-2.5 text-xs" onClick={() => markDone(x)}><Check size={13} /> Done</button>}
                  </li>
                );
              })}
              {!items.length && <li className="py-2 text-sm text-muted">No custom rewards yet. Add your own above.</li>}
            </ul>
          </>
        )}
      </Card>
      <Card title="Done">
        <ul className="divide-y divide-line">
          {history.map((l) => (
            <li key={l.id} className="flex items-center gap-2.5 py-2">
              <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: colorOf(l.customRewardId) }} aria-hidden />
              <span className="min-w-0 flex-1"><span className="block text-sm truncate">{nameOf(l.customRewardId)}</span><span className="block text-xs text-muted">{fmtWhen(l.date, l.doneAt || l.createdAt, today, tz)} · {l.rewardId ? 'reward' : 'treat'}</span></span>
              <DeleteButton label={`Delete ${nameOf(l.customRewardId)} on ${l.date}`} onClick={() => deleteRec('customRewardLogs', l.id, 'Delete entry')} />
            </li>
          ))}
          {!history.length && <li className="py-2 text-sm text-muted">Nothing done yet. Press Done on a reward and it counts as a treat today.</li>}
        </ul>
      </Card>
    </div>
  );
}

const VERDICT: Record<TreatWeek['verdict'], { tone: string; text: (w: TreatWeek) => string; short: string }> = {
  quiet: { tone: 'text-muted', short: 'Quiet', text: () => 'A quiet week so far: no treats and no to-dos finished.' },
  'work-only': { tone: 'text-good', short: 'All work', text: (w) => `All work so far: ${w.done} ${w.done === 1 ? 'to-do' : 'to-dos'} done and no treats. You’ve earned a break.` },
  'treats-only': { tone: 'text-critical', short: 'Only treats', text: (w) => `Only treats so far: ${w.treats} ${w.treats === 1 ? 'treat' : 'treats'} and no to-dos finished.` },
  'more-treats': { tone: 'text-warning', short: 'More treats', text: (w) => `More treats (${w.treats}) than to-dos finished (${w.done}).` },
  balanced: { tone: 'text-good', short: 'Balanced', text: (w) => `Balanced: ${w.done} ${w.done === 1 ? 'to-do' : 'to-dos'} done for ${w.treats} ${w.treats === 1 ? 'treat' : 'treats'}.` }
};
const TREATS = { key: 'Treats', label: 'Treats', color: 'var(--s2)' };
const DONE = { key: 'To-dos done', label: 'To-dos done', color: 'var(--s1)' };

/** Are the treats following the work, or replacing it? Week by week, with every treat and when it was logged. */
function BalanceTab() {
  const tables = useStore((s) => s.tables);
  const settings = useStore((s) => s.settings);
  const today = useToday();
  const tz = useTz();
  const weeks = useMemo(() => Logic.treatWeeks(tables, settings, today, tz, 8), [tables, settings, today, tz]);
  const log = useMemo(() => Logic.treatLog(tables, tz).slice(0, 40), [tables, tz]);
  const w = weeks[weeks.length - 1];
  const v = VERDICT[w.verdict];
  const rows = weeks.map((x) => ({ key: x.start, label: fmtDate(x.start).replace(/,.*/, ''), Treats: x.treats, 'To-dos done': x.done }));
  const kinds = (Object.keys(w.byKind) as TreatKind[]).filter((k) => k !== 'Custom' && w.byKind[k] > 0);
  const waitFilms = tables.movies.filter((x) => !x.deletedAt && !isWatched(x)).length;
  const waitSeries = tables.series.filter((x) => !x.deletedAt && !isWatched(x)).length;
  const waitBooks = tables.books.filter((x) => !x.deletedAt && (x.status === 'Want to read' || x.status === 'Reading')).length;
  return (
    <div className="space-y-4">
      <div className="card p-4">
        <h2 className="h-card mb-3">This week</h2>
        <dl className="grid grid-cols-3 gap-2 text-center">
          <div><dd className="text-2xl font-semibold tabular-nums" style={{ color: 'var(--s2)' }}>{w.treats}</dd><dt className="text-xs text-muted">Treats{w.treats ? ` · ${w.earned} earned` : ''}</dt></div>
          <div><dd className="text-2xl font-semibold tabular-nums" style={{ color: 'var(--s1)' }}>{w.done}</dd><dt className="text-xs text-muted">To-dos done</dt></div>
          <div><dd className="text-2xl font-semibold tabular-nums">{w.pct === null ? '–' : `${w.pct}%`}</dd><dt className="text-xs text-muted">{w.planned ? `of ${w.planned} planned` : 'Nothing planned'}</dt></div>
        </dl>
        {kinds.length + Object.keys(w.byCustom).length > 0 && <div className="flex flex-wrap justify-center gap-1.5 mt-3">
          {kinds.map((k) => <span key={k} className="chip !py-1 inline-flex items-center gap-1">{KIND_ICON[k]} {w.byKind[k]} {KIND_LABEL[k][w.byKind[k] === 1 ? 0 : 1]}</span>)}
          {Object.entries(w.byCustom).map(([n, c]) => <span key={n} className="chip !py-1 inline-flex items-center gap-1">{KIND_ICON.Custom} {c}× {n}</span>)}
        </div>}
        <p className={`text-sm text-center mt-3 font-medium ${v.tone}`}>{v.text(w)}</p>
        {waitBooks + waitFilms + waitSeries > 0 && <p className="text-xs text-muted text-center mt-2">Still on your lists: {[waitBooks ? `${waitBooks} ${waitBooks === 1 ? 'book' : 'books'}` : '', waitFilms ? `${waitFilms} ${waitFilms === 1 ? 'film' : 'films'}` : '', waitSeries ? `${waitSeries} series` : ''].filter(Boolean).join(', ')}. They count as treats once you mark them read or watched.</p>}
      </div>
      <ChartCard title="Treats vs to-dos done, last 8 weeks" series={[DONE, TREATS]} rows={rows}><ColumnChart rows={rows} series={[DONE, TREATS]} /></ChartCard>
      <Card title="Week by week">
        <div className="overflow-x-auto -mx-1">
          <table className="w-full text-sm">
            <thead><tr className="text-xs text-muted text-left"><th className="font-normal px-1 pb-1">Week of</th><th className="font-normal px-1 pb-1 text-right">Treats</th><th className="font-normal px-1 pb-1 text-right">Not earned</th><th className="font-normal px-1 pb-1 text-right">To-dos done</th><th className="font-normal px-1 pb-1 text-right">Planned done</th><th className="font-normal px-1 pb-1 text-right"></th></tr></thead>
            <tbody className="divide-y divide-line">
              {weeks.slice().reverse().map((x) => (
                <tr key={x.start}>
                  <td className="px-1 py-1.5 whitespace-nowrap">{fmtDate(x.start).replace(/,.*/, '')}</td>
                  <td className="px-1 py-1.5 text-right tabular-nums">{x.treats}</td>
                  <td className={`px-1 py-1.5 text-right tabular-nums ${x.unearned ? 'text-warning' : 'text-faint'}`}>{x.unearned}</td>
                  <td className="px-1 py-1.5 text-right tabular-nums">{x.done}</td>
                  <td className="px-1 py-1.5 text-right tabular-nums">{x.pct === null ? '–' : `${x.pct}%`}</td>
                  <td className={`px-1 py-1.5 text-right text-xs whitespace-nowrap ${VERDICT[x.verdict].tone}`}>{VERDICT[x.verdict].short}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-[11px] text-faint mt-2">A treat counts as earned only when a reward from your wallet paid for it.</p>
      </Card>
      <Card title="Treat log">
        {log.length === 0 ? <p className="text-sm text-muted">Nothing logged yet. Log books, films, series and custom rewards in their tabs, or use a reward from the wallet.</p> : (
          <ul className="divide-y divide-line">
            {log.map((t) => (
              <li key={t.id} className="flex items-center gap-2.5 py-2">
                <span className="text-accent shrink-0" aria-label={t.kind}>{KIND_ICON[t.kind]}</span>
                <span className="min-w-0 flex-1"><span className="block text-sm truncate">{t.title}</span><span className="block text-xs text-muted">{t.kind === 'Custom' ? 'Custom reward' : t.kind} · {fmtWhen(t.date, t.at, today, tz)}</span></span>
                {t.earned ? <span className="chip !text-good shrink-0">Earned</span> : <span className="chip !text-warning shrink-0">Not earned</span>}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

export default function RewardsPage() {
  const tables = useStore((s) => s.tables);
  const settings = useStore((s) => s.settings);
  const toast = useStore((s) => s.toast);
  const today = useToday();
  const tz = useTz();
  const [tab, setTab] = useState<'wallet' | 'balance' | 'books' | 'movies' | 'series' | 'custom'>('wallet');
  const [using, setUsing] = useState<Reward | 'unearned' | null>(null);
  const [criteria, setCriteria] = useState(false);
  const rewards = tables.rewards.filter((r) => !r.deletedAt);
  const wallet = rewards.filter((r) => r.status === 'Earned').sort((a, b) => (a.earnedFor < b.earnedFor ? -1 : 1));
  const history = rewards.filter((r) => r.status !== 'Earned').sort((a, b) => (a.redeemedAt < b.redeemedAt ? 1 : -1)).slice(0, 20);
  const todayCheck = useMemo(() => Logic.evaluateDay(tables, settings, today, tz), [tables, settings, today, tz]);
  const streak = Logic.perfectStreak(tables.evaluations, today, todayCheck.perfect);
  const evalMap = useMemo(() => Object.fromEntries(tables.evaluations.filter((e) => e.kind === 'Day').map((e) => [e.date, e.perfect])), [tables.evaluations]);
  const year = today.slice(0, 4);
  const stats = {
    earned: rewards.filter((r) => r.status !== 'Unearned' && (r.earnedFor || '').startsWith(year)).length,
    used: rewards.filter((r) => r.status === 'Redeemed' && r.redeemedAt.startsWith(year)).length,
    unearned: rewards.filter((r) => r.status === 'Unearned' && r.redeemedAt.startsWith(year)).length,
    books: tables.books.filter((b) => !b.deletedAt && b.status === 'Finished' && (b.finishDate || '').startsWith(year)).length,
    movies: tables.movies.filter((m) => !m.deletedAt && isWatched(m) && (m.date || '').startsWith(year)).length,
    series: tables.series.filter((m) => !m.deletedAt && isWatched(m) && (m.date || '').startsWith(year)).length,
    custom: tables.customRewardLogs.filter((c) => !c.deletedAt && (c.date || '').startsWith(year)).length
  };
  const typeName = (id: string) => (tables.rewardTypes.find((t) => t.id === id) || { name: 'Treat' }).name;
  const checkNow = async () => {
    try { const r = await runEvaluations(); toast(r.earned ? `${r.earned} new ${r.earned === 1 ? 'reward' : 'rewards'} in your wallet!` : 'All finished days are already checked.', { tone: 'success' }); }
    catch (e) { toast((e as Error).message, { tone: 'error' }); }
  };
  const target = settings.rewards.yearTargets;

  return (
    <div className="space-y-4">
      <PageHeader title="Rewards" subtitle="Earn treats with perfect days and weeks."
        actions={<button className="btn-outline" onClick={() => setCriteria(true)}><Settings2 size={15} /> Rules</button>} />
      <Segmented value={tab} onChange={setTab} ariaLabel="Section" options={[
        { value: 'wallet', label: <span className="inline-flex items-center gap-1"><Gift size={13} /> Wallet</span> },
        { value: 'balance', label: <span className="inline-flex items-center gap-1"><Scale size={13} /> Treats vs to-dos</span> },
        { value: 'books', label: <span className="inline-flex items-center gap-1"><BookOpen size={13} /> Books</span> },
        { value: 'movies', label: <span className="inline-flex items-center gap-1"><Film size={13} /> Films</span> },
        { value: 'series', label: <span className="inline-flex items-center gap-1"><Tv size={13} /> Series</span> },
        { value: 'custom', label: <span className="inline-flex items-center gap-1"><Sparkles size={13} /> Custom</span> }
      ]} />

      {tab === 'wallet' && <>
        <div className="grid grid-cols-3 gap-2">
          <div className="card p-3 text-center glow"><div className="text-2xl font-semibold tabular-nums brand-text">{wallet.length}</div><div className="text-xs text-muted">In wallet</div></div>
          <div className="card p-3 text-center"><div className="text-2xl font-semibold tabular-nums inline-flex items-center gap-1"><Flame size={18} className="text-warning" />{streak}</div><div className="text-xs text-muted">Perfect days in a row</div></div>
          <div className="card p-3 text-center"><div className={`text-2xl font-semibold tabular-nums ${stats.unearned ? 'text-warning' : ''}`}>{stats.unearned}</div><div className="text-xs text-muted">Unearned this year</div></div>
        </div>

        <Card title="Today so far" action={<button className="btn-ghost !min-h-0 !py-1 !px-2 text-xs" onClick={checkNow}>Check finished days</button>}>
          {todayCheck.criteria.length === 0 ? <p className="text-sm text-muted">No rules yet. <button className="underline" onClick={() => setCriteria(true)}>Choose what makes a perfect day</button>.</p> : (
            <ul className="space-y-1.5">
              {todayCheck.criteria.map((c) => (
                <li key={c.key} className="flex items-center gap-2 text-sm">
                  <span className={`h-2 w-2 rounded-full ${c.met ? 'bg-good' : 'bg-faint'}`} aria-hidden />
                  <span className="flex-1">{c.label}</span>
                  <span className={`text-xs ${c.met ? 'text-good' : 'text-muted'}`}>{c.detail}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Wallet" action={<button className="btn-ghost !min-h-0 !py-1 !px-2 text-xs" onClick={() => setUsing('unearned')}>Log an unearned treat</button>}>
          {wallet.length === 0 ? <Empty icon={<Trophy size={24} />} title="No rewards yet">Have a perfect day and a reward lands here the next morning.</Empty> : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {wallet.map((r) => (
                <li key={r.id} className="rounded-xl border border-line p-3 flex items-center gap-3 bg-gradient-to-br from-surface to-accent-soft/40">
                  <Gift size={20} className="text-accent shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{r.kind === 'Week' ? 'Perfect week' : 'Perfect day'}</span><span className="block text-xs text-muted">{fmtDate(r.earnedFor, today)}</span></span>
                  <button className="btn-primary !min-h-0 !py-1.5" onClick={() => setUsing(r)}>Use</button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Last 4 months">
          <Heatmap days={119} today={today} weekStartsOn={settings.weekStartsOn} statusFor={(d) => (evalMap[d] === true ? 'done' : evalMap[d] === false ? 'missed' : 'none')} />
          <p className="text-[11px] text-faint mt-2">Green: perfect day. Red: checked and not perfect.</p>
        </Card>

        <Card title={`${year} so far`}>
          <dl className="grid grid-cols-3 gap-3 text-center">
            <div><dd className="font-semibold tabular-nums">{stats.earned}</dd><dt className="text-xs text-muted">Earned</dt></div>
            <div><dd className="font-semibold tabular-nums">{stats.used}</dd><dt className="text-xs text-muted">Used</dt></div>
            <div><dd className="font-semibold tabular-nums">{stats.custom}</dd><dt className="text-xs text-muted">Custom rewards</dt></div>
            <div><dd className="font-semibold tabular-nums">{stats.books}{target.books ? <span className="text-faint font-normal"> / {target.books}</span> : null}</dd><dt className="text-xs text-muted">Books finished</dt></div>
            <div><dd className="font-semibold tabular-nums">{stats.movies}{target.movies ? <span className="text-faint font-normal"> / {target.movies}</span> : null}</dd><dt className="text-xs text-muted">Films watched</dt></div>
            <div><dd className="font-semibold tabular-nums">{stats.series}</dd><dt className="text-xs text-muted">Series sessions</dt></div>
          </dl>
        </Card>

        {history.length > 0 && (
          <Card title="History">
            <ul className="divide-y divide-line">
              {history.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 py-1.5 text-sm">
                  <span className="min-w-0 truncate">{r.what || typeName(r.rewardTypeId)}</span>
                  <span className="flex items-center gap-2 shrink-0 text-xs">
                    {r.status === 'Unearned' ? <span className="chip !text-warning">Unearned</span> : <span className="chip !text-good">Earned {fmtDate(r.earnedFor, today)}</span>}
                    <span className="text-muted">{fmtDate(r.redeemedAt.slice(0, 10), today)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </>}
      {tab === 'books' && <ListTab key="books" table="books" />}
      {tab === 'balance' && <BalanceTab />}
      {tab === 'movies' && <ListTab key="movies" table="movies" />}
      {tab === 'series' && <ListTab key="series" table="series" />}
      {tab === 'custom' && <CustomTab />}

      {using && <UseModal reward={using === 'unearned' ? undefined : using} onClose={() => setUsing(null)} />}
      {criteria && <CriteriaModal onClose={() => setCriteria(false)} />}
    </div>
  );
}
