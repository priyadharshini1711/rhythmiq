import { Check, Mail, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { call } from '../api/client';
import type { GmailResult, GmailStatus } from '../api/types';
import { saveSettings, syncGmail } from '../store/actions';
import { useStore } from '../store/useStore';
import { Card, Field, Toggle } from './ui';

/** "4 added · 1 repeat skipped · 2 not payments · new account: Kotak Bank ••6983" */
export function describeSync(r: GmailResult): string {
  const bits = [r.imported ? `${r.imported} ${r.imported === 1 ? 'payment' : 'payments'} added` : 'Nothing new'];
  if (r.duplicates) bits.push(`${r.duplicates} ${r.duplicates === 1 ? 'repeat' : 'repeats'} skipped`);
  if (r.skipped) bits.push(`${r.skipped} not ${r.skipped === 1 ? 'a payment' : 'payments'}`);
  if (r.accounts.length) bits.push(`new ${r.accounts.length === 1 ? 'account' : 'accounts'}: ${r.accounts.join(', ')}`);
  return bits.join(' · ');
}

function useGmailSync() {
  const toast = useStore((s) => s.toast);
  const [busy, setBusy] = useState(false);
  const run = async (full = false) => {
    setBusy(true);
    try {
      const r = await syncGmail(full);
      toast(describeSync(r), { tone: 'success' });
      return r.status;
    } catch (e) { toast((e as Error).message, { tone: 'error' }); return null; } finally { setBusy(false); }
  };
  return { busy, run };
}

/** Small button for the Money page: reads new bank alerts now instead of waiting for the next 15-minute run. */
export function GmailSyncButton() {
  const on = useStore((s) => s.settings.gmail ? s.settings.gmail.enabled !== false : true);
  const { busy, run } = useGmailSync();
  if (!on) return null;
  return <button className="btn-outline" disabled={busy} onClick={() => run()} title="Read new bank alerts from Gmail"><RefreshCw size={15} className={busy ? 'animate-spin' : ''} /> {busy ? 'Syncing…' : 'Gmail'}</button>;
}

/** Settings: which label to read, on or off, when it last ran, and buttons to run it now. */
export function GmailCard() {
  const gmail = useStore((s) => s.settings.gmail) || { enabled: true, label: 'Expenses' };
  const [label, setLabel] = useState(gmail.label);
  const [status, setStatus] = useState<GmailStatus | null>(null);
  const { busy, run } = useGmailSync();
  useEffect(() => { call<GmailStatus>('gmailStatus').then(setStatus).catch(() => setStatus(null)); }, [gmail.enabled, gmail.label]);
  const sync = async (full: boolean) => { const st = await run(full); if (st) setStatus(st); };
  return (
    <Card title={<span className="inline-flex items-center gap-1.5"><Mail size={15} /> Expenses from Gmail</span>}>
      <p className="text-sm text-muted mb-3">Bank alerts under a Gmail label (bank emails, or bank SMS forwarded to your email) become expenses. New cards and accounts are added for you, the same alert twice is kept once, and transfers between your own accounts are not counted as spending. Anything it is unsure about waits in Needs review on the Money page.</p>
      <div className="space-y-3">
        <Toggle checked={gmail.enabled !== false} onChange={(v) => saveSettings({ gmail: { ...gmail, enabled: v } })} label="Read bank alerts from Gmail" />
        <Field label="Gmail label" hint="Exactly as it appears in Gmail.">
          <div className="flex gap-2">
            <input className="field flex-1 min-w-0" value={label} onChange={(e) => setLabel(e.target.value)} />
            <button className="btn-outline" disabled={!label.trim() || label.trim() === gmail.label} onClick={() => saveSettings({ gmail: { ...gmail, label: label.trim() } })}>Save</button>
          </div>
        </Field>
        {status && (
          <dl className="text-xs space-y-1">
            <div><dt className="inline text-muted">Runs every 15 minutes: </dt><dd className="inline">{status.triggerInstalled ? <span className="inline-flex items-center gap-0.5 text-good"><Check size={12} aria-hidden /> on</span> : <span className="text-warning">not set up yet (run setup in Apps Script)</span>}</dd></div>
            <div><dt className="inline text-muted">Last run: </dt><dd className="inline">{status.lastSync ? new Date(status.lastSync).toLocaleString() : 'Never'}{status.last ? ` · ${describeSync(status.last)}` : ''}</dd></div>
          </dl>
        )}
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={busy || gmail.enabled === false} onClick={() => sync(false)}><RefreshCw size={14} className={busy ? 'animate-spin' : ''} /> Sync now</button>
          <button className="btn-ghost" disabled={busy || gmail.enabled === false} onClick={() => sync(true)} title="Reads every message under the label again. Already added ones are still skipped.">Read the whole label again</button>
        </div>
      </div>
    </Card>
  );
}
