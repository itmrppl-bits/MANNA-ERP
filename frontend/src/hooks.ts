import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api';
import { useSession } from './session';

export interface ApiState<T> {
  data: T | undefined;
  error: ApiError | null;
  /** true while the first answer (or the answer for a new path) is on its way */
  loading: boolean;
  /** true while reading again in the background; the old data stays on screen */
  refreshing: boolean;
  reload: () => void;
}

/**
 * Read from the API. Reads again when the path changes, when the branch in the top bar changes,
 * and when reload() is called. Pass null to wait (nothing is read).
 */
export function useApi<T>(path: string | null): ApiState<T> {
  const { branch } = useSession();
  const [state, setState] = useState<{ data?: T; error: ApiError | null; key: string | null; busy: boolean }>({ error: null, key: null, busy: false });
  const [tick, setTick] = useState(0);
  const key = path === null ? null : `${branch}|${path}`;

  useEffect(() => {
    if (path === null) return undefined;
    let stale = false;
    setState((s) => ({ ...s, busy: true }));
    api.get<T>(path)
      .then((data) => { if (!stale) setState({ data, error: null, key, busy: false }); })
      .catch((e: unknown) => {
        if (stale) return;
        const error = e instanceof ApiError ? e : new ApiError(0, 'Something went wrong. Try again.');
        setState((s) => ({ data: s.key === key ? s.data : undefined, error, key, busy: false }));
      });
    return () => { stale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const current = state.key === key;
  return {
    data: current ? state.data : undefined,
    error: current ? state.error : null,
    loading: path !== null && !current,
    refreshing: current && state.busy,
    reload,
  };
}

/** The value, a moment after it stops changing (for search boxes). */
export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

/**
 * Run a write (Add, Update, Cancel …) with a busy flag, so a button cannot be pressed twice.
 * Returns [run, busy]. run() resolves to the result, or undefined when the server refused (onError got it).
 */
export function useAction<A extends unknown[], R>(fn: (...args: A) => Promise<R>, onError: (e: ApiError) => void): [(...args: A) => Promise<R | undefined>, boolean] {
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const run = useCallback(async (...args: A) => {
    if (lock.current) return undefined;
    lock.current = true;
    setBusy(true);
    try {
      return await fn(...args);
    } catch (e) {
      onError(e instanceof ApiError ? e : new ApiError(0, 'Something went wrong. Nothing was saved; try again.'));
      return undefined;
    } finally {
      lock.current = false;
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fn, onError]);
  return [run, busy];
}
