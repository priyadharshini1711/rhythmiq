/** Period tracker: today's summary, a one-tap daily log, a month calendar with predictions, and past cycles. */
import { ChevronLeft, ChevronRight, Droplet, Settings2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Flow, PeriodDay } from '../api/types';
import { MONTHS_LONG, WEEKDAYS, fmtDate } from '../lib/format';
import { Logic, type CycleView } from '../lib/logic';
import { logPeriodDay, saveSettings } from '../store/actions';
import { useStore, useToday } from '../store/useStore';
import { Card, Field, Modal } from './ui';

const FLOWS: Flow[] = ['Spotting', 'Light', 'Medium', 'Heavy'];
const SYMPTOMS = ['Cramps', 'Headache', 'Bloating', 'Back pain', 'Tender breasts', 'Acne', 'Tired', 'Mood swings', 'Cravings', 'Nausea'];
const FLOW_DOTS: Record<Flow, number> = { Spotting: 1, Light: 2, Medium: 3, Heavy: 4 };
const PERIOD = '#e11d74';

function Drops({ flow, size = 12 }: { flow: Flow; size?: number }) {
  return <span className="inline-flex" aria-hidden>{Array.from({ length: FLOW_DOTS[flow] }, (_, i) => <Droplet key={i} size={size} className="fill-current" style={{ color: PERIOD }} />)}</span>;
}

function DayLog({ date }: { date: string }) {
  const days = useStore((s) => s.tables.periodDays);
  const today = useToday();
  const row = days.find((d) => d.date === date && !d.deletedAt);
  const flow = (row && row.flow) || '';
  const symptoms = (row && row.symptoms) || [];
  const [notes, setNotes] = useState(row ? row.notes : '');
  const save = (patch: Partial<Pick<PeriodDay, 'flow' | 'symptoms' | 'notes'>>) =>
    logPeriodDay(date, { flow: flow as PeriodDay['flow'], symptoms, notes: row ? row.notes : '', ...patch } as { flow: PeriodDay['flow']; symptoms: string[]; notes: string });
  return (
    <Card title={date === today ? 'Log today' : `Log ${fmtDate(date, today)}`}>
      <span className="label">Flow</span>
      <div className="flex flex-wrap gap-2 mb-3" role="radiogroup" aria-label="Flow">
        <button role="radio" aria-checked={!flow} className={`chip !py-1.5 !px-3 ${!flow ? '!bg-accent !text-white' : ''}`} onClick={() => save({ flow: '' })}>None</button>
        {FLOWS.map((f) => (
          <button key={f} role="radio" aria-checked={flow === f} className={`chip !py-1.5 !px-3 gap-1.5 ${flow === f ? 'ring-1' : ''}`}
            style={flow === f ? { background: `${PERIOD}33`, boxShadow: `0 0 0 1px ${PERIOD}` } : undefined} onClick={() => save({ flow: f })}>
            <Drops flow={f} size={10} /> {f}
          </button>
        ))}
      </div>
      <span className="label">Symptoms</span>
      <div className="flex flex-wrap gap-1.5 mb-3">
        {SYMPTOMS.map((x) => {
          const on = symptoms.includes(x);
          return <button key={x} aria-pressed={on} className={`chip ${on ? '!bg-accent-soft ring-1 ring-accent !text-ink' : ''}`}
            onClick={() => save({ symptoms: on ? symptoms.filter((y) => y !== x) : [...symptoms, x] })}>{x}</button>;
        })}
      </div>
      <input className="field" placeholder="Note (optional)" aria-label="Note" value={notes} onChange={(e) => setNotes(e.target.value)}
        onBlur={() => { if (notes !== (row ? row.notes : '')) save({ notes }); }} />
    </Card>
  );
}

function Calendar({ view, selected, onSelect }: { view: CycleView; selected: string; onSelect: (d: string) => void }) {
  const days = useStore((s) => s.tables.periodDays);
  const weekStartsOn = useStore((s) => s.settings.weekStartsOn) || 0;
  const today = useToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const byDate = useMemo(() => Object.fromEntries(days.filter((d) => !d.deletedAt).map((d) => [d.date, d])), [days]);
  const first = month + '-01';
  const total = Logic.daysInMonth(+month.slice(0, 4), +month.slice(5, 7));
  const lead = (Logic.weekday(first) - weekStartsOn + 7) % 7;
  const cells: (string | null)[] = [...Array(lead).fill(null), ...Array.from({ length: total }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)];
  const inRange = (d: string, a: string, b: string) => !!a && d >= a && d <= b;
  const predicted = (d: string) => view.predicted.some((p) => inRange(d, p.start, p.end));
  const fertile = (d: string) => view.predicted.some((p) => inRange(d, p.fertileStart, p.fertileEnd)) || inRange(d, view.fertileStart, view.fertileEnd);
  const ovulation = (d: string) => d === view.ovulation || view.predicted.some((p) => p.ovulation === d);
  return (
    <Card title={`${MONTHS_LONG[+month.slice(5, 7) - 1]} ${month.slice(0, 4)}`} action={<span className="flex gap-1">
      <button className="btn-ghost !min-h-0 !p-1.5" aria-label="Previous month" onClick={() => setMonth(Logic.addMonths(first, -1).slice(0, 7))}><ChevronLeft size={16} /></button>
      <button className="btn-ghost !min-h-0 !p-1.5" aria-label="Next month" onClick={() => setMonth(Logic.addMonths(first, 1).slice(0, 7))}><ChevronRight size={16} /></button>
    </span>}>
      <div className="grid grid-cols-7 gap-1 text-center">
        {Array.from({ length: 7 }, (_, i) => <span key={i} className="text-[10px] text-faint">{WEEKDAYS[(i + weekStartsOn) % 7].slice(0, 2)}</span>)}
        {cells.map((d, i) => {
          if (!d) return <span key={i} />;
          const row = byDate[d];
          const f = row && row.flow ? row.flow as Flow : null;
          const isPred = !f && d >= today && predicted(d);
          const isFertile = !f && fertile(d) && d >= (view.last ? view.last.start : '');
          return (
            <button key={d} onClick={() => onSelect(d)} disabled={d > today} aria-label={`${d}${f ? `, ${f} flow` : ''}${isPred ? ', predicted period' : ''}${isFertile ? ', fertile window' : ''}`}
              className={`relative aspect-square rounded-lg text-xs tabular-nums flex flex-col items-center justify-center disabled:cursor-default ${d === selected ? 'ring-2 ring-accent' : ''} ${d === today ? 'font-bold' : ''}`}
              style={f ? { background: `${PERIOD}${f === 'Spotting' ? '33' : f === 'Light' ? '55' : f === 'Medium' ? '88' : 'cc'}`, color: f === 'Heavy' || f === 'Medium' ? '#fff' : undefined }
                : isPred ? { border: `1.5px dashed ${PERIOD}`, color: PERIOD } : isFertile ? { background: 'rgb(var(--good) / 0.14)' } : undefined}>
              {+d.slice(8)}
              {ovulation(d) && !f && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-good" aria-hidden />}
              {row && row.symptoms && row.symptoms.length > 0 && <span className="absolute top-1 right-1 h-1 w-1 rounded-full bg-accent" aria-hidden />}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 mt-3 text-[11px] text-muted">
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: `${PERIOD}cc` }} /> Period</span>
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm" style={{ border: `1.5px dashed ${PERIOD}` }} /> Predicted</span>
        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-good/20" /> Fertile window</span>
        <span className="inline-flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-good" /> Est. ovulation</span>
      </div>
    </Card>
  );
}

function CycleSettings({ onClose }: { onClose: () => void }) {
  const cycle = useStore((s) => s.settings.cycle);
  const [c, setC] = useState(String(cycle.cycleLength || 28));
  const [p, setP] = useState(String(cycle.periodLength || 5));
  return (
    <Modal title="Cycle settings" onClose={onClose} footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button>
      <button className="btn-primary" onClick={() => { saveSettings({ cycle: { cycleLength: Math.min(60, Math.max(15, +c || 28)), periodLength: Math.min(15, Math.max(1, +p || 5)) } }); onClose(); }}>Save</button></>}>
      <p className="text-sm text-muted mb-3">Used for predictions until you have logged two periods. After that, your own average of the last six cycles is used.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Usual cycle (days)"><input type="number" min={15} max={60} className="field" value={c} onChange={(e) => setC(e.target.value)} /></Field>
        <Field label="Usual period (days)"><input type="number" min={1} max={15} className="field" value={p} onChange={(e) => setP(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

export function CycleSection() {
  const days = useStore((s) => s.tables.periodDays);
  const settings = useStore((s) => s.settings);
  const today = useToday();
  const [date, setDate] = useState(today);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const view = useMemo(() => Logic.cycleView(days, today, settings), [days, today, settings]);
  const headline = !view.last ? 'Log your period to start'
    : view.inPeriod ? `Period · day ${view.cycleDay}`
    : view.late ? `Period is ${view.late} ${view.late === 1 ? 'day' : 'days'} late`
    : view.daysUntil === 0 ? 'Period expected today'
    : `Period in ${view.daysUntil} ${view.daysUntil === 1 ? 'day' : 'days'}`;
  const inFertile = view.fertileStart && today >= view.fertileStart && today <= view.fertileEnd;
  return (
    <div className="space-y-4">
      <div className="card p-4 flex items-center gap-4" style={{ background: `linear-gradient(135deg, rgb(var(--surface)), ${PERIOD}22)` }}>
        <div className="relative h-16 w-16 shrink-0 rounded-full flex items-center justify-center" style={{ background: `${PERIOD}26`, boxShadow: `0 0 18px ${PERIOD}55` }}>
          <span className="text-center leading-tight"><span className="block text-lg font-semibold tabular-nums">{view.cycleDay ?? '–'}</span><span className="block text-[9px] uppercase tracking-wide text-muted">cycle day</span></span>
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-semibold tracking-tight">{headline}</p>
          {view.last && <p className="text-sm text-muted">{view.late ? `Expected ${fmtDate(view.nextStart, today)}` : `Next around ${fmtDate(view.nextStart, today)}`}{inFertile ? ' · in fertile window' : view.fertileStart && view.fertileStart > today ? ` · fertile from ${fmtDate(view.fertileStart, today)}` : ''}</p>}
          <p className="text-xs text-faint mt-0.5">{view.cycleLength}-day cycle · {view.periodLength}-day period{view.fromHistory ? ' · from your history' : ' · from settings'}{view.variation !== null ? ` · varies by ${view.variation} days` : ''}</p>
        </div>
        <button className="btn-ghost !min-h-0 !p-1.5 self-start" aria-label="Cycle settings" onClick={() => setSettingsOpen(true)}><Settings2 size={15} /></button>
      </div>

      <DayLog key={date + (days.find((d) => d.date === date)?.updatedAt || '')} date={date} />
      <Calendar view={view} selected={date} onSelect={setDate} />

      {view.periods.length > 0 && (
        <Card title="Past periods">
          <ul className="divide-y divide-line">
            {view.periods.slice(0, 12).map((p) => (
              <li key={p.start} className="flex items-center justify-between gap-3 py-2 text-sm">
                <button className="min-w-0 text-left" onClick={() => setDate(p.start)}>{fmtDate(p.start, today)} – {fmtDate(p.end, today)}</button>
                <span className="text-xs text-muted shrink-0">{p.length} days{p.cycle ? ` · ${p.cycle}-day cycle` : ' · current cycle'}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <p className="text-[11px] text-faint">Predictions are estimates from your own logs, not medical or contraceptive advice. Your data stays in your own Google Sheet.</p>
      {settingsOpen && <CycleSettings onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
