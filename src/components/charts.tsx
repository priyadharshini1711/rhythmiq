/**
 * Small SVG charts with no chart library, which keeps the bundle light for fast phone starts.
 * Thin marks, a single axis, hover tooltips, a legend for two or more series, and a data-table view.
 */
import { Table2 } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

export interface Series { key: string; label: string; color: string }
type Row = { key: string; label: string; [k: string]: number | string };

const H = 170;
const M = { t: 10, r: 8, b: 22, l: 30 };

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((e) => setW(e[0].contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}
function niceMax(v: number) {
  if (v <= 4) return 4;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}
function everyNth(count: number, width: number) { return Math.max(1, Math.ceil(count / Math.max(2, Math.floor(width / 54)))); }

function Legend({ series }: { series: Series[] }) {
  if (series.length < 2) return null;
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 mb-2 text-xs text-muted">
      {series.map((s) => <span key={s.key} className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />{s.label}</span>)}
    </div>
  );
}
function DataTable({ rows, series }: { rows: Row[]; series: Series[] }) {
  return (
    <div className="overflow-x-auto max-h-56 text-xs">
      <table className="w-full text-left">
        <thead><tr className="text-muted"><th className="py-1 pr-3 font-medium">Period</th>{series.map((s) => <th key={s.key} className="py-1 pr-3 font-medium text-right">{s.label}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r.key} className="border-t border-line"><td className="py-1 pr-3 whitespace-nowrap">{r.label}</td>{series.map((s) => <td key={s.key} className="py-1 pr-3 text-right tabular-nums">{r[s.key]}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function ChartCard({ title, subtitle, series, rows, children, action }: { title: string; subtitle?: string; series: Series[]; rows: Row[]; children: ReactNode; action?: ReactNode }) {
  const [table, setTable] = useState(false);
  return (
    <section className="card p-4 min-w-0">
      <div className="flex items-start justify-between gap-2 mb-2">
        <div className="min-w-0">
          <h2 className="h-card">{title}</h2>
          {subtitle && <p className="text-xs text-muted">{subtitle}</p>}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {action}
          <button type="button" className="btn-ghost !min-h-0 !p-1" aria-pressed={table} aria-label={`${table ? 'Hide' : 'Show'} data table for ${title}`} title="Data table" onClick={() => setTable(!table)}><Table2 size={15} /></button>
        </div>
      </div>
      <Legend series={series} />
      {table ? <DataTable rows={rows} series={series} /> : children}
    </section>
  );
}

function Tip({ x, width, row, series }: { x: number; width: number; row: Row; series: Series[] }) {
  const left = Math.min(Math.max(0, x - 70), Math.max(0, width - 150));
  return (
    <div className="absolute top-0 z-10 pointer-events-none rounded-lg border border-line bg-surface shadow-pop px-2.5 py-1.5 text-xs w-[150px]" style={{ left }}>
      <div className="font-medium mb-0.5">{row.label}</div>
      {series.map((s) => (
        <div key={s.key} className="flex items-center justify-between gap-2 text-muted">
          <span className="inline-flex items-center gap-1 min-w-0 truncate"><span className="h-2 w-2 rounded-sm shrink-0" style={{ background: s.color }} />{s.label}</span>
          <span className="text-ink tabular-nums">{row[s.key]}</span>
        </div>
      ))}
    </div>
  );
}
function Axes({ width, max, rows, x, min = 0 }: { width: number; max: number; rows: Row[]; x: (i: number) => number; min?: number }) {
  const n = everyNth(rows.length, width);
  const ticks = [min, (min + max) / 2, max];
  const y = (v: number) => M.t + (H - M.t - M.b) * (1 - (v - min) / (max - min));
  return (
    <g fontSize="10" fill="rgb(var(--faint))">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={M.l} x2={width - M.r} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
          <text x={M.l - 6} y={y(t) + 3} textAnchor="end">{t >= 1000 ? `${+(t / 1000).toFixed(1)}K` : Number.isInteger(t) ? t : t.toFixed(1)}</text>
        </g>
      ))}
      {rows.map((r, i) => (i % n === 0 ? <text key={r.key} x={x(i)} y={H - 6} textAnchor="middle">{r.label}</text> : null))}
    </g>
  );
}

/** `fit` zooms the scale to the data's own range, for values like body weight that never go near zero. */
export function LineChart({ rows, series, percent, fit }: { rows: Row[]; series: Series[]; percent?: boolean; fit?: boolean }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const peak = Math.max(0, ...rows.flatMap((r) => series.map((s) => +r[s.key] || 0)));
  const low = Math.min(...rows.flatMap((r) => series.map((s) => +r[s.key] || 0)));
  const min = fit ? Math.floor(low - 1) : 0;
  const max = percent ? 100 : fit ? Math.ceil(peak + 1) : niceMax(peak);
  const x = (i: number) => M.l + (width - M.l - M.r) * (rows.length > 1 ? i / (rows.length - 1) : 0.5);
  const y = (v: number) => M.t + (H - M.t - M.b) * (1 - (v - min) / (max - min));
  return (
    <div ref={ref} className="relative w-full" style={{ height: H }}>
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label={`Line chart of ${series.map((s) => s.label).join(' and ')}`}
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const i = Math.round(((e.clientX - r.left - M.l) / Math.max(1, width - M.l - M.r)) * (rows.length - 1));
            setHover(Math.max(0, Math.min(rows.length - 1, i)));
          }}
          onMouseLeave={() => setHover(null)}
          onTouchStart={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const i = Math.round(((e.touches[0].clientX - r.left - M.l) / Math.max(1, width - M.l - M.r)) * (rows.length - 1));
            setHover(Math.max(0, Math.min(rows.length - 1, i)));
          }}>
          <Axes width={width} max={max} min={min} rows={rows} x={x} />
          {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={M.t} y2={H - M.b} stroke="rgb(var(--faint))" strokeWidth={1} />}
          {series.map((s) => (
            <g key={s.key}>
              <defs><linearGradient id={`fade-${s.key}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={s.color} stopOpacity={0.28} /><stop offset="1" stopColor={s.color} stopOpacity={0} /></linearGradient></defs>
              {rows.length > 1 && <path d={`${rows.map((r, i) => `${i ? 'L' : 'M'}${x(i)},${y(+r[s.key] || 0)}`).join(' ')} L${x(rows.length - 1)},${H - M.b} L${x(0)},${H - M.b} Z`} fill={`url(#fade-${s.key})`} />}
              <path className="chart-line" style={{ color: s.color }} d={rows.map((r, i) => `${i ? 'L' : 'M'}${x(i)},${y(+r[s.key] || 0)}`).join(' ')} fill="none" stroke={s.color} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
              {rows.length > 0 && (hover !== null
                ? <circle cx={x(hover)} cy={y(+rows[hover][s.key] || 0)} r={4} fill={s.color} stroke="rgb(var(--surface))" strokeWidth={2} />
                : <circle cx={x(rows.length - 1)} cy={y(+rows[rows.length - 1][s.key] || 0)} r={4} fill={s.color} stroke="rgb(var(--surface))" strokeWidth={2} />)}
            </g>
          ))}
        </svg>
      )}
      {hover !== null && width > 0 && rows[hover] && <Tip x={x(hover)} width={width} row={rows[hover]} series={series} />}
    </div>
  );
}

function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, h, w / 2);
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}

/** Vertical columns, side-by-side for several series, or stacked with a surface gap between segments. */
export function ColumnChart({ rows, series, stacked, percent, onSelect }: { rows: Row[]; series: Series[]; stacked?: boolean; percent?: boolean; onSelect?: (key: string) => void }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const peak = Math.max(0, ...rows.map((r) => (stacked ? series.reduce((n, s) => n + (+r[s.key] || 0), 0) : Math.max(...series.map((s) => +r[s.key] || 0)))));
  const max = percent ? 100 : niceMax(peak);
  const band = (width - M.l - M.r) / Math.max(1, rows.length);
  const x = (i: number) => M.l + band * i + band / 2;
  const plotH = H - M.t - M.b;
  const groups = stacked ? 1 : series.length;
  const barW = Math.min(24, Math.max(3, (band * 0.72) / groups - (groups > 1 ? 1 : 0)));
  return (
    <div ref={ref} className="relative w-full" style={{ height: H }}>
      {width > 0 && (
        <svg width={width} height={H} role="img" aria-label={`Column chart of ${series.map((s) => s.label).join(' and ')}`} onMouseLeave={() => setHover(null)}>
          <Axes width={width} max={max} rows={rows} x={x} />
          {rows.map((r, i) => {
            let stackBase = 0;
            return (
              <g key={r.key}>
                <rect x={M.l + band * i} y={M.t} width={band} height={plotH} fill={hover === i ? 'rgb(var(--sunken))' : 'transparent'} opacity={0.7}
                  onMouseEnter={() => setHover(i)} onTouchStart={() => setHover(i)} onClick={() => onSelect && onSelect(r.key)} style={{ cursor: onSelect ? 'pointer' : 'default' }} />
                {series.map((s, si) => {
                  const v = +r[s.key] || 0;
                  if (!v) return null;
                  const h = Math.max(2, (v / max) * plotH);
                  const bx = stacked ? x(i) - barW / 2 : x(i) - (barW * groups + groups - 1) / 2 + si * (barW + 1);
                  const by = M.t + plotH - h - stackBase;
                  const isTop = !stacked || series.slice(si + 1).every((o) => !(+r[o.key] || 0));
                  const gap = stacked && stackBase > 0 ? 2 : 0;
                  stackBase += h;
                  return isTop
                    ? <path key={s.key} d={roundedTop(bx, by, barW, Math.max(1, h - gap), 4)} fill={s.color} pointerEvents="none" />
                    : <rect key={s.key} x={bx} y={by} width={barW} height={Math.max(1, h - gap)} fill={s.color} pointerEvents="none" />;
                })}
              </g>
            );
          })}
        </svg>
      )}
      {hover !== null && width > 0 && rows[hover] && <Tip x={x(hover)} width={width} row={rows[hover]} series={series} />}
    </div>
  );
}

/** Horizontal bars with the value at the tip; for ranked lists like categories. */
export function BarList({ rows, format = (n) => String(n), max: givenMax, color = 'var(--s1)' }: { rows: { key: string; label: string; value: number; note?: string }[]; format?: (n: number) => string; max?: number; color?: string }) {
  const max = givenMax || Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.key} title={r.note}>
          <div className="flex justify-between gap-2 text-xs mb-0.5">
            <span className="truncate text-muted">{r.label}</span>
            <span className="tabular-nums shrink-0">{format(r.value)}{r.note ? <span className="text-faint"> · {r.note}</span> : null}</span>
          </div>
          <div className="h-1.5 rounded-full bg-sunken overflow-hidden"><div className="h-full rounded-r-full" style={{ width: `${(r.value / max) * 100}%`, background: color, minWidth: r.value ? 3 : 0 }} /></div>
        </li>
      ))}
    </ul>
  );
}

/** A GitHub-style calendar grid for one routine. */
export function Heatmap({ days, today, weekStartsOn = 1, statusFor }: { days: number; today: string; weekStartsOn?: number; statusFor: (d: string) => 'done' | 'missed' | 'skipped' | 'none' }) {
  const toMs = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
  const fmt = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const end = toMs(today);
  const raw = end - (days - 1) * 86400000;
  const offset = (new Date(raw).getUTCDay() - weekStartsOn + 7) % 7;
  const start = raw - offset * 86400000;
  const cells: { d: string; s: string }[] = [];
  for (let ms = start; ms <= end; ms += 86400000) { const d = fmt(ms); cells.push({ d, s: statusFor(d) }); }
  const cls: Record<string, string> = { done: 'bg-accent', missed: 'bg-critical/40', skipped: 'bg-faint/40', none: 'bg-sunken' };
  const label: Record<string, string> = { done: 'Done', missed: 'Missed', skipped: 'Skipped', none: 'Not scheduled' };
  return (
    <div className="overflow-x-auto scrollbar-none">
      <div className="grid grid-flow-col gap-[3px] w-max" style={{ gridTemplateRows: 'repeat(7, 11px)' }} role="img" aria-label={`Check-in history for the last ${days} days`}>
        {cells.map((c) => <div key={c.d} title={`${c.d}: ${label[c.s]}`} className={`h-[11px] w-[11px] rounded-[3px] ${cls[c.s]}`} />)}
      </div>
    </div>
  );
}

export const SERIES = {
  completed: { key: 'completed', label: 'Completed', color: 'var(--s1)' },
  created: { key: 'created', label: 'Created', color: 'var(--s2)' },
  personal: { key: 'personal', label: 'Personal', color: 'var(--s1)' },
  professional: { key: 'professional', label: 'Professional', color: 'var(--s2)' },
  overdue: { key: 'overdue', label: 'Overdue', color: 'var(--s2)' },
  highPriority: { key: 'highPriority', label: 'High priority', color: 'var(--s3)' }
};
