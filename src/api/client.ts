/**
 * The only module that knows how to reach the backend. Changing the deployment URL needs no component changes:
 * it comes from the Connect screen, or VITE_API_URL at build time.
 */
import type { ApiErrorBody, Envelope } from './types';

const CONN_KEY = 'rhythmiq.connection';
const TIMEOUT_MS = 60000;

export interface Connection { url: string; key?: string; idToken?: string }

export class ApiError extends Error {
  code: string;
  details?: any;
  constructor(body: ApiErrorBody) {
    super(body.message);
    this.code = body.code;
    this.details = body.details;
  }
  /** Worth retrying automatically, as opposed to a problem with the request itself. */
  get transient() { return this.code === 'NETWORK' || this.code === 'BUSY' || this.code === 'TIMEOUT'; }
}

function readStorage(): Connection | null {
  try {
    const raw = localStorage.getItem(CONN_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function getConnection(): Connection | null { return readStorage(); }
export function defaultApiUrl(): string { return (import.meta.env.VITE_API_URL as string) || ''; }
export function googleClientId(): string { return (import.meta.env.VITE_GOOGLE_CLIENT_ID as string) || ''; }
export function saveConnection(c: Connection) {
  try { localStorage.setItem(CONN_KEY, JSON.stringify(c)); } catch { /* private mode: the session still works */ }
  memory = c;
}
export function clearConnection() {
  memory = null;
  try { localStorage.removeItem(CONN_KEY); } catch { /* nothing stored */ }
}
let memory: Connection | null = null;

export function newRequestId() { return 'req_' + randomHex(20); }
export function randomHex(len: number) {
  const bytes = new Uint8Array(Math.ceil(len / 2));
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').slice(0, len);
}

/**
 * text/plain avoids a CORS preflight, which Apps Script cannot answer. Credentials go in the body,
 * never the URL, so they stay out of server logs and browser history.
 */
export async function call<T = any>(action: string, payload: unknown = {}, requestId = newRequestId(), conn?: Connection): Promise<T> {
  const c = conn || memory || readStorage();
  if (!c || !c.url) throw new ApiError({ code: 'NOT_CONNECTED', message: 'Not connected to a backend yet.' });
  const auth = c.idToken ? { idToken: c.idToken } : { key: c.key };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(c.url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, payload, requestId, auth }),
      redirect: 'follow',
      signal: ctrl.signal,
      credentials: 'omit',
      cache: 'no-store'
    });
  } catch (e) {
    const aborted = (e as Error).name === 'AbortError';
    throw new ApiError({ code: aborted ? 'TIMEOUT' : 'NETWORK', message: aborted ? 'The server took too long to respond.' : 'Could not reach the server.' });
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text();
  let body: Envelope<T>;
  try {
    body = JSON.parse(text);
  } catch {
    throw new ApiError({
      code: 'BAD_RESPONSE',
      message: 'The URL did not return Rhythmiq data. Check it is the /exec web app URL and that "Who has access" is set to Anyone.'
    });
  }
  if (!body.ok || body.error) throw new ApiError(body.error || { code: 'INTERNAL', message: 'Unknown server error' });
  return body.data as T;
}
