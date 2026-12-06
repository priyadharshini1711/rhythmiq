import { Shuffle, Sparkles, Star } from 'lucide-react';
import { useMemo, useState } from 'react';
import { AddRow, DeleteButton, SyncMark } from '../components/bits';
import { Card, Empty, PageHeader } from '../components/ui';
import { Logic } from '../lib/logic';
import { createAffirmation, deleteAffirmation, updateAffirmation } from '../store/actions';
import { useStore, useToday } from '../store/useStore';

export default function AffirmationsPage() {
  const all = useStore((s) => s.tables.affirmations);
  const today = useToday();
  const [text, setText] = useState('');
  const [shownId, setShownId] = useState<string | null>(null);
  const list = useMemo(() => all.filter((a) => !a.deletedAt).sort((a, b) => (a.favorite === b.favorite ? (a.createdAt < b.createdAt ? 1 : -1) : a.favorite ? -1 : 1)), [all]);
  const daily = Logic.dailyAffirmation(all, today);
  const shown = list.find((a) => a.id === shownId) || daily;
  const another = () => {
    if (list.length < 2) return;
    let next = shown;
    while (next && shown && next.id === shown.id) next = list[Math.floor(Math.random() * list.length)];
    if (next) setShownId(next.id);
  };
  return (
    <div className="space-y-4">
      <PageHeader title="Affirmations" subtitle="Today’s shows on your Today screen. Starred ones come up first." />
      {shown && (
        <section className="card p-6 text-center border-accent/30 bg-accent-soft/40">
          <Sparkles size={20} className="text-accent mx-auto mb-3" aria-hidden />
          <p className="text-lg font-medium leading-snug break-words">{shown.text}</p>
          {list.length > 1 && <button className="btn-ghost mt-3" onClick={another}><Shuffle size={14} /> Another</button>}
        </section>
      )}
      <div className="card p-3"><AddRow value={text} onChange={setText} placeholder="Write an affirmation" onSubmit={() => { createAffirmation(text.trim()); setText(''); }} /></div>
      {list.length === 0 ? <Card><Empty icon={<Sparkles size={26} />} title="No affirmations yet">Write one you’d like to read each morning.</Empty></Card> : (
        <div className="card p-2">
          <ul className="divide-y divide-line">
            {list.map((a) => (
              <li key={a.id} className="flex items-center gap-1 px-1 py-1">
                <button className={`btn-ghost !min-h-0 !p-1.5 shrink-0 ${a.favorite ? 'text-warning' : ''}`} aria-pressed={a.favorite} aria-label={a.favorite ? `Unstar ${a.text}` : `Star ${a.text}`} onClick={() => updateAffirmation(a.id, { favorite: !a.favorite })}>
                  <Star size={15} fill={a.favorite ? 'currentColor' : 'none'} />
                </button>
                <input key={a.text} className="flex-1 min-w-0 bg-transparent px-1 py-1.5 text-sm rounded focus:outline-none focus:ring-2 focus:ring-accent/40" aria-label="Edit affirmation" defaultValue={a.text}
                  onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== a.text) updateAffirmation(a.id, { text: v }); else e.target.value = a.text; }} />
                <SyncMark id={a.id} />
                <DeleteButton label={`Delete ${a.text}`} onClick={() => deleteAffirmation(a.id)} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
