import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const panel = ref.current;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      if (e.key === 'Tab' && panel) {
        const items = panel.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])');
        if (!items.length) return;
        const first = items[0], last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    if (panel && !panel.contains(document.activeElement)) panel.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      if (prev && prev.focus) prev.focus();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[rgb(30_12_60/0.38)] backdrop-blur-[2px] fade-in" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId}
        className={`sheet-in w-full ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'} max-h-[92dvh] flex flex-col bg-surface rounded-t-2xl sm:rounded-2xl shadow-pop outline-none`}>
        <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-2 sm:pt-4">
          <h2 id={titleId} className="font-semibold tracking-tight truncate">{title}</h2>
          <button type="button" className="btn-ghost !min-h-0 !p-1.5 -mr-1" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="px-4 pb-4 overflow-y-auto flex-1">{children}</div>
        {footer && <div className="px-4 py-3 border-t border-line flex flex-wrap justify-end gap-2 safe-bottom">{footer}</div>}
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="block text-xs text-faint mt-1">{hint}</span>}
    </label>
  );
}

export function Select<T extends string>({ value, onChange, options, ariaLabel, className = '' }: {
  value: T; onChange: (v: T) => void; options: (T | { value: T; label: string })[]; ariaLabel?: string; className?: string;
}) {
  return (
    <select aria-label={ariaLabel} className={`field ${className}`} value={value} onChange={(e) => onChange(e.target.value as T)}>
      {options.map((o) => {
        const v = typeof o === 'string' ? o : o.value;
        const l = typeof o === 'string' ? o : o.label;
        return <option key={v} value={v}>{l}</option>;
      })}
    </select>
  );
}

export function Segmented<T extends string>({ value, onChange, options, ariaLabel }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode }[]; ariaLabel?: string }) {
  return (
    <div className="segmented scrollbar-none" role="group" aria-label={ariaLabel}>
      {options.map((o) => <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}>{o.label}</button>)}
    </div>
  );
}

/** A friendly empty state: a soft icon bubble, a warm line and an optional next step. */
export function Empty({ icon, title, children, action }: { icon?: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="rise-in flex flex-col items-center text-center py-8 px-4">
      {icon && <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-accent-soft text-accent" aria-hidden>{icon}</div>}
      <p className="font-medium">{title}</p>
      {children && <p className="text-sm text-muted mt-1 max-w-sm">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Progress({ value, label }: { value: number; label?: string }) {
  const v = Math.max(0, Math.min(100, value || 0));
  return (
    <div className="h-2 w-full rounded-full bg-sunken overflow-hidden" role="progressbar" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} aria-label={label || 'Progress'}>
      <div className="h-full rounded-full" style={{ width: `${v}%`, background: 'var(--brand-gradient)', boxShadow: v ? '0 0 10px rgb(192 38 211 / 0.45)' : undefined, transition: 'width var(--dur-slow) var(--ease)' }} />
    </div>
  );
}

/** A circular progress meter with the count in the middle, e.g. 3 of 7. */
export function ProgressRing({ done, total, size = 56, label }: { done: number; total: number; size?: number; label?: string }) {
  const pct = total ? Math.min(1, done / total) : 0;
  const gid = useId();
  const stroke = Math.max(5, size / 10), r = (size - stroke) / 2, c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={total} aria-label={label || `${done} of ${total} done`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--sunken))" strokeWidth={stroke} />
        <defs><linearGradient id={gid} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--brand-from)" /><stop offset="1" stopColor="var(--brand-to)" /></linearGradient></defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#${gid})`} strokeWidth={stroke} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - pct)} style={{ transition: 'stroke-dashoffset var(--dur-slow) var(--ease)', filter: 'drop-shadow(0 0 4px rgb(168 85 247 / 0.5))' }} />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-xs font-semibold tabular-nums">{total ? `${done}/${total}` : '–'}</span>
    </div>
  );
}

/** A short sparkle burst, shown once when a list is completed. */
export function Celebrate({ children }: { children: ReactNode }) {
  const sparks = [[-34, -18], [30, -22], [-26, 16], [36, 12], [0, -30], [-8, 26], [18, -8]];
  const colors = ['var(--s1)', 'var(--s2)', 'var(--s3)'];
  return (
    <div className="relative celebrate inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 text-sm font-medium text-accent-deep" role="status">
      {sparks.map(([dx, dy], i) => <span key={i} className="spark left-1/2 top-1/2" aria-hidden style={{ background: colors[i % 3], ['--dx' as any]: `${dx}px`, ['--dy' as any]: `${dy}px` }} />)}
      {children}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
      <div className="min-w-0">
        <h1 className="h-page">{title}</h1>
        {subtitle && <p className="text-sm text-muted mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, action, children, className = '' }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card p-4 ${className}`}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="h-card">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="flex items-center gap-2 text-sm cursor-pointer min-h-[32px]">
      <input type="checkbox" className="h-4 w-4 accent-[rgb(var(--accent))]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}
