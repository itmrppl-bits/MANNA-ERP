/**
 * The one place that talks to the back end (/api, proxied to the Express server by Vite in development).
 * Every screen reads with useApi() from hooks.ts and writes with api.post / api.put.
 */

const TOKEN_KEY = 'manna-erp-token';
const BRANCH_KEY = 'manna-erp-branch';

/** What the server says is wrong with a form: one field, or cells of the rows table. */
export interface ApiDetails {
  field?: string;
  /** row number (1-based) → field → message */
  rows?: Record<string, Record<string, string>>;
  early?: boolean;
  /** the user name already signs in to another company */
  existing?: boolean;
  /** the partner is a lead: its code, so the form can offer to make it a customer */
  lead?: string;
}

export class ApiError extends Error {
  status: number;
  details?: ApiDetails;
  constructor(status: number, message: string, details?: ApiDetails) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

let token: string | null = localStorage.getItem(TOKEN_KEY);
let branch: string = localStorage.getItem(BRANCH_KEY) || 'All branches';
let onSignedOut: (() => void) | null = null;

export const getToken = () => token;

export function setToken(t: string | null) {
  token = t;
  if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY);
}

export const getBranch = () => branch;

/** The branch picked in the top bar; lists are filtered by it on the server. */
export function setApiBranch(b: string) {
  branch = b;
  localStorage.setItem(BRANCH_KEY, b);
}

/** Called when the server says the sign-in has ended (401). */
export function onUnauthorized(fn: (() => void) | null) { onSignedOut = fn; }

async function request<T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<T> {
  let url = `/api${path}`;
  if (method === 'GET' && branch !== 'All branches' && !/[?&]branch=/.test(url)) {
    url += `${url.includes('?') ? '&' : '?'}branch=${encodeURIComponent(branch)}`;
  }
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Could not reach the server. Check the connection and try again. Nothing was saved.');
  }
  let json: unknown = null;
  try { json = await res.json(); } catch { /* an empty or non-JSON answer */ }
  if (!res.ok) {
    const j = (json ?? {}) as { error?: string; details?: ApiDetails };
    if (res.status === 401 && !path.startsWith('/auth/login')) {
      setToken(null);
      onSignedOut?.();
    }
    throw new ApiError(res.status, j.error || (res.status >= 500 ? 'The server could not answer. Try again.' : `Request failed (${res.status})`), j.details);
  }
  return json as T;
}

/**
 * Reading is safe to repeat, so a read that found the server away for a moment (it was restarting,
 * or the network blinked) is tried once more before the screen shows an error. Writes are never repeated.
 */
async function read<T>(path: string): Promise<T> {
  try {
    return await request<T>('GET', path);
  } catch (e) {
    const away = e instanceof ApiError && (e.status === 0 || e.status === 502 || e.status === 503 || e.status === 504 || (e.status === 500 && e.message === 'The server could not answer. Try again.'));
    if (!away) throw e;
    await new Promise((r) => { window.setTimeout(r, 1200); });
    return request<T>('GET', path);
  }
}

export const api = {
  get: <T>(path: string) => read<T>(path),
  post: <T>(path: string, body: unknown = {}) => request<T>('POST', path, body),
  put: <T>(path: string, body: unknown = {}) => request<T>('PUT', path, body),
};

/** Build "?a=1&b=2" from the values that are set. */
export function query(params: Record<string, string | number | boolean | null | undefined>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '' || v === false) continue;
    parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  }
  return parts.length ? `?${parts.join('&')}` : '';
}

export const errorText = (e: unknown): string => (e instanceof Error ? e.message : 'Something went wrong. Try again.');
