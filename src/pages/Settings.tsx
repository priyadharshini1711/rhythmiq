import { Check, Download, ExternalLink, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { call, clearConnection, getConnection } from '../api/client';
import type { Settings } from '../api/types';
import { CategoriesEditor } from '../components/Categories';
import { GmailCard } from '../components/Gmail';
import { AccountsEditor } from '../components/MoneyEntry';
import { Card, Field, PageHeader, Segmented, Select, Toggle } from '../components/ui';
import { WEEKDAYS } from '../lib/format';
import { getTheme, setTheme, type Theme } from '../lib/theme';
import { saveSettings } from '../store/actions';
import { useStore } from '../store/useStore';

function hourLabel(h: number) { return `${h % 12 || 12}:00 ${h < 12 ? 'AM' : 'PM'}`; }

function Reminders({ settings }: { settings: Settings }) {
  const n = (settings.reminders && settings.reminders.nightly) || { enabled: true, hour: 21, email: true, calendar: true };
  const set = (patch: Partial<typeof n>) => saveSettings({ reminders: { nightly: { ...n, ...patch } } });
  return (
    <Card title="Nightly reminder">
      <Toggle checked={n.enabled} onChange={(v) => set({ enabled: v })} label="Remind me every night about what’s left" />
      {n.enabled && (
        <div className="mt-2 space-y-1">
          <Field label="Time"><Select value={String(n.hour)} onChange={(v) => set({ hour: +v })} options={Array.from({ length: 24 }, (_, h) => ({ value: String(h), label: hourLabel(h) }))} /></Field>
          <Toggle checked={n.calendar} onChange={(v) => set({ calendar: v })} label="Google Calendar notification" />
          <Toggle checked={n.email} onChange={(v) => set({ email: v })} label="Email listing what’s left" />
        </div>
      )}
      <p className="text-xs text-muted mt-3">The calendar notification reaches your phone even when this app is closed, if notifications are on in Google Calendar. The email arrives within that hour, only on nights when something is left.</p>
    </Card>
  );
}

function Categories() {
  return <Card title="Money categories"><CategoriesEditor /></Card>;
}

function Preferences({ settings }: { settings: Settings }) {
  const [draft, setDraft] = useState({ ownerName: settings.ownerName, timezone: settings.timezone });
  const dirty = draft.ownerName !== settings.ownerName || draft.timezone !== settings.timezone;
  const zones: string[] = useMemo(() => { try { return (Intl as any).supportedValuesOf('timeZone'); } catch { return []; } }, []);
  return (
    <Card title="Preferences">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Your name"><input className="field" value={draft.ownerName} onChange={(e) => setDraft({ ...draft, ownerName: e.target.value })} /></Field>
        <Field label="Time zone" hint="Decides when each day starts">
          <input className="field" list="zones" value={draft.timezone} onChange={(e) => setDraft({ ...draft, timezone: e.target.value })} />
          <datalist id="zones">{zones.map((z) => <option key={z} value={z} />)}</datalist>
        </Field>
        <Field label="Week starts on"><Select value={String(settings.weekStartsOn)} onChange={(v) => saveSettings({ weekStartsOn: +v })} options={WEEKDAYS.map((d, i) => ({ value: String(i), label: d }))} /></Field>
      </div>
      <button className="btn-primary mt-3" disabled={!dirty} onClick={() => saveSettings(draft)}>Save</button>
    </Card>
  );
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function SettingsPage({ onDisconnect }: { onDisconnect: () => void }) {
  const settings = useStore((s) => s.settings);
  const tables = useStore((s) => s.tables);
  const refresh = useStore((s) => s.refresh);
  const reset = useStore((s) => s.reset);
  const queue = useStore((s) => s.queue);
  const lastSyncedAt = useStore((s) => s.lastSyncedAt);
  const [theme, setThemeState] = useState<Theme>(getTheme());
  const [diag, setDiag] = useState<any>(null);
  const [diagErr, setDiagErr] = useState('');
  const conn = getConnection();
  const runDiag = () => { setDiagErr(''); call('ping').then(setDiag).catch((e) => setDiagErr(e.message)); };
  useEffect(runDiag, []);
  const disconnect = async () => {
    if (queue.length && !window.confirm(`${queue.length} changes have not synced and will be lost on this device. Disconnect anyway?`)) return;
    clearConnection();
    await reset();
    onDisconnect();
  };
  return (
    <div className="space-y-4">
      <PageHeader title="Settings" />
      <Reminders key={JSON.stringify(settings.reminders)} settings={settings} />
      <GmailCard />
      <Card title="Accounts and cards"><AccountsEditor /></Card>
      <Categories />
      <Preferences key={settings.ownerName + settings.timezone} settings={settings} />
      <Card title="Appearance">
        <Segmented value={theme} onChange={(t) => { setTheme(t); setThemeState(t); }} ariaLabel="Theme" options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
      </Card>
      <Card title="Your data">
        <p className="text-sm text-muted mb-3">Everything lives in a spreadsheet in your own Google Drive.</p>
        <div className="flex flex-wrap gap-2">
          {diag && diag.spreadsheetUrl && <a className="btn-outline" href={diag.spreadsheetUrl} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} /> Open spreadsheet</a>}
          <button className="btn-outline" onClick={() => download(`rhythmiq-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(tables, null, 2))}><Download size={14} /> Export all</button>
        </div>
      </Card>
      <Card title="Connection" action={<button className="btn-ghost !min-h-0 !p-1" aria-label="Check again" onClick={() => { runDiag(); refresh({ quiet: true }); }}><RefreshCw size={14} /></button>}>
        <dl className="text-xs space-y-1.5">
          <div><dt className="text-muted">Backend</dt><dd className="break-all">{conn ? conn.url : 'Not connected'}</dd></div>
          <div><dt className="text-muted">Last synced</dt><dd>{lastSyncedAt ? new Date(lastSyncedAt).toLocaleString() : 'Never'}</dd></div>
          {diag && <div><dt className="text-muted">Server</dt><dd>Version {diag.version} · {diag.timezone} · daily job {diag.triggerInstalled ? <span className="inline-flex items-center gap-0.5 text-good"><Check size={12} aria-hidden /> installed</span> : 'NOT installed'}</dd></div>}
          {diagErr && <p className="text-critical" role="alert">{diagErr}</p>}
        </dl>
        <button className="btn-danger mt-3" onClick={disconnect}>Disconnect this device</button>
      </Card>
    </div>
  );
}
