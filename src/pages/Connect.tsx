import { useEffect, useRef, useState } from 'react';
import { ApiError, call, defaultApiUrl, getConnection, googleClientId, saveConnection, type Connection } from '../api/client';
import { Field } from '../components/ui';

declare global { interface Window { google?: any } }

function loadGoogle(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.google && window.google.accounts) { resolve(); return; }
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Could not load Google sign-in'));
    document.head.appendChild(s);
  });
}

export default function ConnectPage({ onConnected, expired }: { onConnected: () => void; expired?: boolean }) {
  const existing = getConnection();
  const [url, setUrl] = useState((existing && existing.url) || defaultApiUrl());
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const clientId = googleClientId();
  const gsi = useRef<HTMLDivElement>(null);

  const attempt = async (conn: Connection) => {
    setBusy(true);
    setError('');
    try {
      await call('ping', {}, undefined, conn);
      saveConnection(conn);
      onConnected();
    } catch (e) {
      const err = e as ApiError;
      setError(err.code === 'NETWORK' ? 'Could not reach that URL. Check it ends in /exec and that you are online.' : err.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!clientId || !gsi.current) return;
    let live = true;
    loadGoogle().then(() => {
      if (!live || !gsi.current) return;
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: (res: { credential: string }) => attempt({ url: url.trim(), idToken: res.credential })
      });
      window.google.accounts.id.renderButton(gsi.current, { theme: 'outline', size: 'large', width: 300 });
    }).catch((e) => setError(e.message));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, url]);

  return (
    <div className="min-h-full flex items-center justify-center p-4 safe-top safe-bottom">
      <div className="w-full max-w-md">
        <div className="flex items-center gap-2.5 mb-6 justify-center">
          <img src="./icons/icon.svg" alt="" className="h-12 w-12 rounded-[14px] glow" />
          <span className="text-xl font-semibold tracking-tight">Rhythm<span className="brand-text">iq</span></span>
        </div>
        <form className="card p-5 space-y-4" onSubmit={(e) => { e.preventDefault(); attempt({ url: url.trim(), key: key.trim() }); }}>
          <div>
            <h1 className="font-semibold">{expired ? 'Please sign in again' : 'Connect to your spreadsheet'}</h1>
            <p className="text-sm text-muted mt-1">
              {expired ? 'Your access key or sign-in is no longer accepted. Anything you captured is still on this device and will sync once you reconnect.'
                : 'Your data lives in your own Google Sheet. Enter the two values from the setup steps in the README.'}
            </p>
          </div>
          <Field label="Web app URL" hint="Ends in /exec. From Apps Script: Deploy > Manage deployments.">
            <input className="field" type="url" required value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://script.google.com/macros/s/…/exec" autoComplete="off" spellCheck={false} />
          </Field>
          <Field label="Access key" hint="Shown once when you ran setup(). Stored only in this browser.">
            <input className="field" type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" required={!clientId} />
          </Field>
          {error && <p className="text-sm text-critical" role="alert">{error}</p>}
          <button className="btn-primary w-full" disabled={busy || !url.trim() || !key.trim()}>{busy ? 'Connecting…' : 'Connect'}</button>
          {clientId && (
            <div className="pt-1">
              <p className="text-xs text-center text-faint mb-2">or</p>
              <div ref={gsi} className="flex justify-center" />
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
