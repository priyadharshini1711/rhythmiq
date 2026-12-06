import { AlertCircle, Check, CloudOff, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { usePending } from '../store/useStore';

/** Shows that a record is waiting for Google Sheets to confirm it, or failed to save. */
export function SyncMark({ id }: { id: string }) {
  const p = usePending(id);
  if (p === 'none') return null;
  return p === 'failed'
    ? <span className="chip !text-critical" title="Not saved. Open the sync status at the top."><AlertCircle size={12} /> Not saved</span>
    : <span className="chip" title="Saved on this device, waiting for Google Sheets"><CloudOff size={12} /> Syncing</span>;
}

/** A round (or square) check box that pops and draws its tick when ticked, so finishing something feels good. */
export function CheckButton({ done, label, onToggle, square }: { done: boolean; label: string; onToggle: () => void; square?: boolean }) {
  // Animate only a tick made here, not every already-done row on first render.
  const [justDone, setJustDone] = useState(false);
  return (
    <button type="button" aria-pressed={done} aria-label={label} className="group shrink-0 -m-2 p-2"
      onClick={(e) => { e.stopPropagation(); setJustDone(!done); onToggle(); }}>
      <span className={`relative flex h-[22px] w-[22px] items-center justify-center border-2 ${square ? 'rounded-[7px]' : 'rounded-full'} ${done ? 'border-transparent text-white' : 'border-faint/70 group-hover:border-accent group-hover:bg-accent-soft'} ${done && justDone ? 'check-pop' : ''}`}
        style={{ transition: 'background-color var(--dur-fast) var(--ease), border-color var(--dur-fast) var(--ease)', ...(done ? { background: 'var(--brand-gradient)', boxShadow: '0 2px 10px -2px rgb(192 38 211 / 0.55)' } : {}) }}>
        {done && <Check size={14} strokeWidth={3.2} className={justDone ? 'check-draw' : ''} />}
      </span>
    </button>
  );
}

export function DeleteButton({ label, onClick }: { label: string; onClick: () => void }) {
  return <button type="button" className="btn-ghost !min-h-0 !p-1.5 shrink-0" aria-label={label} title={label} onClick={(e) => { e.stopPropagation(); onClick(); }}><Trash2 size={14} /></button>;
}

/** A one-line add form: the field, and a button that stays disabled until there's text. */
export function AddRow({ value, onChange, onSubmit, placeholder, children, button = 'Add' }: { value: string; onChange: (v: string) => void; onSubmit: () => void; placeholder: string; children?: ReactNode; button?: string }) {
  return (
    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (value.trim()) onSubmit(); }}>
      <input className="field flex-1 min-w-0" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} enterKeyHint="done" autoComplete="off" />
      {children}
      <button type="submit" className="btn-primary shrink-0" disabled={!value.trim()}>{button}</button>
    </form>
  );
}
