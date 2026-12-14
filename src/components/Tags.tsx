import { Tag, X } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import type { Settings } from '../api/types';
import { Logic } from '../lib/logic';
import { useStore } from '../store/useStore';

/** "House setup, Wedding" ↔ ['House setup', 'Wedding'], with repeats (any case) dropped, as the server stores them. */
export function splitTags(text: string | undefined): string[] {
  const seen = new Set<string>();
  return String(text || '').split(',').map((t) => t.trim().replace(/\s+/g, ' ').slice(0, 40)).filter((t) => { const k = t.toLowerCase(); if (!t || seen.has(k)) return false; seen.add(k); return true; }).slice(0, 10);
}
export const joinTags = (list: string[]) => splitTags(list.join(',')).join(', ');
export const hasTag = (text: string | undefined, tag: string) => splitTags(text).some((t) => t.toLowerCase() === tag.toLowerCase());

/** The tag new expenses on this date get automatically (Money → Tags → Tag new expenses), or ''. */
export function autoTag(settings: Settings, date: string): string {
  const st = settings.spendTag || { tag: '', until: '' };
  return st.tag && (!st.until || date <= st.until) ? joinTags([st.tag]) : '';
}

/** Small "# House setup" chips for a list row. */
export function TagChips({ tags }: { tags?: string }) {
  const list = splitTags(tags);
  if (!list.length) return null;
  return <>{list.map((t) => <span key={t} className="chip !py-0 !px-1.5 !text-[11px] inline-flex items-center gap-0.5 !text-accent"><Tag size={10} aria-hidden />{t}</span>)}</>;
}

/** Tags as removable chips plus a box to add more: type and press Enter (or a comma), or tap a suggestion. */
export function TagInput({ value, onChange, compact }: { value: string; onChange: (v: string) => void; compact?: boolean }) {
  const spends = useStore((s) => s.tables.spends);
  const all = useMemo(() => Logic.allTags(spends), [spends]);
  const [draft, setDraft] = useState('');
  const listId = useId();
  const tags = splitTags(value);
  const add = (t: string) => { if (t.trim()) onChange(joinTags([...tags, t])); setDraft(''); };
  const remove = (t: string) => onChange(joinTags(tags.filter((x) => x !== t)));
  const suggestions = all.filter((t) => !tags.some((x) => x.toLowerCase() === t.toLowerCase())).slice(0, compact ? 3 : 6);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1">
        {tags.map((t) => (
          <span key={t} className="chip !py-0.5 inline-flex items-center gap-1 !bg-accent-soft !text-ink"><Tag size={11} aria-hidden />{t}
            <button type="button" aria-label={`Remove tag ${t}`} className="text-muted hover:text-ink" onClick={() => remove(t)}><X size={12} /></button>
          </span>
        ))}
        <input className={`field !min-h-0 !py-1 text-xs flex-1 ${compact ? 'min-w-[7rem]' : 'min-w-[9rem]'}`} list={listId} placeholder={tags.length ? 'Add another tag' : 'Tag, e.g. House setup, Wedding'} aria-label="Add a tag" value={draft}
          onChange={(e) => { const v = e.target.value; if (v.endsWith(',')) add(v.slice(0, -1)); else setDraft(v); }}
          onKeyDown={(e) => { if (e.key === 'Enter' && draft.trim()) { e.preventDefault(); add(draft); } else if (e.key === 'Backspace' && !draft && tags.length) remove(tags[tags.length - 1]); }}
          onBlur={() => { if (draft.trim()) add(draft); }} />
        <datalist id={listId}>{all.map((t) => <option key={t} value={t} />)}</datalist>
      </div>
      {suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-1">
          {suggestions.map((t) => <button key={t} type="button" className="chip !py-0 !text-[11px] hover:bg-accent-soft/60" onClick={() => add(t)}>+ {t}</button>)}
        </div>
      )}
    </div>
  );
}
