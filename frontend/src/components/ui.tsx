import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

/* ---------- status tags: the design's fixed colour pairs ---------- */
export type TagTone = 'amber' | 'violet' | 'blue' | 'green' | 'red' | 'gray' | 'orange';

const TAG_TONES: Record<TagTone, CSSProperties> = {
  amber: { background: '#FEF3C7', color: '#92400E' },
  violet: { background: '#EDE9FE', color: '#5B21B6' },
  blue: { background: '#DBEAFE', color: '#1E40AF' },
  green: { background: '#DCFCE7', color: '#166534' },
  red: { background: '#FEE2E2', color: '#991B1B' },
  gray: { background: '#F1F5F9', color: '#475569' },
  orange: { background: '#FFEDD5', color: '#7C2D12' },
};

export function Tag({ tone, children, style }: { tone: TagTone; children: ReactNode; style?: CSSProperties }) {
  return <span className="tag" style={{ ...TAG_TONES[tone], ...style }}>{children}</span>;
}

/* ---------- page header: h1, breadcrumb, actions on the right ---------- */
export interface Crumb { label: string; to?: string }

export function PageHeader({ title, tag, crumbs, actions }: { title: ReactNode; tag?: ReactNode; crumbs: Crumb[]; actions?: ReactNode }) {
  return (
    <header className="no-print" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16 }}>
      <div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700 }}>{title}</h1>
          {tag}
        </div>
        <div className="crumb">
          {crumbs.map((c, i) => (
            <span key={i}>
              {i > 0 && ' / '}
              {c.to ? <Link to={c.to}>{c.label}</Link> : c.label}
            </span>
          ))}
        </div>
      </div>
      {actions && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>{actions}</div>}
    </header>
  );
}

/* ---------- underlined tabs (Contents / Logistics / Accounting …) ---------- */
export function Tabs<T extends string>({ tabs, value, onChange, label }: {
  tabs: [T, string][]; value: T; onChange: (v: T) => void; label: string;
}) {
  return (
    <div role="tablist" aria-label={label} style={{ display: 'flex', gap: 4, padding: '10px 14px 0', borderBottom: '1px solid var(--line)', overflowX: 'auto' }}>
      {tabs.map(([id, text]) => {
        const on = id === value;
        return (
          <button key={id} type="button" role="tab" aria-selected={on} onClick={() => onChange(id)}
            style={{ height: 40, padding: '0 16px', border: 0, background: 'transparent', font: 'inherit', fontSize: 14, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap',
              ...(on ? { color: 'var(--ink)', boxShadow: 'inset 0 -3px 0 var(--accent)' } : { color: 'var(--muted)' }) }}>
            {text}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- segmented toggle (Last 30 days / 90 days / 12 months) ---------- */
export function Segmented<T extends string>({ options, value, onChange, label }: {
  options: [T, string][]; value: T; onChange: (v: T) => void; label: string;
}) {
  return (
    <div role="group" aria-label={label} style={{ display: 'flex', gap: 4, background: '#fff', border: '1px solid var(--line)', borderRadius: 10, padding: 4, flexWrap: 'wrap' }}>
      {options.map(([id, text]) => {
        const on = id === value;
        return (
          <button key={id} type="button" aria-pressed={on} onClick={() => onChange(id)}
            style={{ height: 34, padding: '0 14px', border: 0, borderRadius: 7, font: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'pointer',
              ...(on ? { background: 'var(--accent)', color: 'var(--on-accent)' } : { background: 'transparent', color: 'var(--text-2)' }) }}>
            {text}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- banners ---------- */
const BANNERS = {
  warn: { background: '#FEF9C3', border: '1px solid #FDE047', color: '#713F12' },
  error: { background: '#FEF2F2', border: '1px solid #FECACA', color: '#991B1B' },
  info: { background: '#EFF6FF', border: '1px solid #BFDBFE', color: '#1E3A8A' },
  success: { background: 'var(--accent-soft)', border: '1px solid var(--accent-soft-edge)', color: '#14532D' },
  note: { background: 'var(--line-soft)', border: '1px solid var(--line-soft)', color: 'var(--text-2)' },
} as const;

export function Banner({ tone, children, action, role }: { tone: keyof typeof BANNERS; children: ReactNode; action?: ReactNode; role?: 'status' | 'alert' }) {
  return (
    <div role={role ?? (tone === 'error' ? 'alert' : 'status')}
      style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', borderRadius: 10, padding: '14px 18px', fontSize: 14, lineHeight: 1.5, ...BANNERS[tone] }}>
      <div style={{ flex: '1 1 400px' }}>{children}</div>
      {action}
    </div>
  );
}

/* ---------- label/value grid used at the top of documents ---------- */
export function FieldGrid({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div style={{ flex: '1 1 380px', display: 'grid', gridTemplateColumns: '150px minmax(0,1fr)', gap: '10px 14px', alignItems: 'center', fontSize: 14, ...style }}>
      {children}
    </div>
  );
}

export const fieldLabel: CSSProperties = { color: 'var(--label)', fontWeight: 600 };

/* ---------- scrolling table box ---------- */
export function TableBox({ children }: { children: ReactNode }) {
  return <div style={{ overflowX: 'auto' }}>{children}</div>;
}

/* ---------- KPI tile ---------- */
export function Kpi({ label, value, note, noteColor, to }: { label: string; value: string; note?: string; noteColor?: string; to?: string }) {
  const body = (
    <>
      <div style={{ fontSize: 13, color: 'var(--muted)', fontWeight: 500 }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 700, marginTop: 6 }}>{value}</div>
      {note && <div style={{ fontSize: 13, color: noteColor ?? 'var(--label)', marginTop: 4, fontWeight: noteColor ? 600 : 400 }}>{note}</div>}
    </>
  );
  const style: CSSProperties = { flex: '1 1 220px', padding: '18px 20px', textDecoration: 'none', color: 'var(--ink)' };
  return to ? <Link to={to} className="card" style={style}>{body}</Link> : <div className="card" style={style}>{body}</div>;
}

/* ---------- icons (stroke, currentColor) ---------- */
const svg = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };

export const BellIcon = () => (<svg {...svg}><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>);
export const SignOutIcon = () => (<svg {...svg}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" /></svg>);
export const MenuIcon = () => (<svg {...svg} width={22} height={22}><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" /></svg>);
export const CloseIcon = () => (<svg {...svg}><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>);
export const SearchIcon = () => (<svg {...svg} width={18} height={18}><circle cx="11" cy="11" r="7" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>);

/* ---------- money (kept here for the screens that import it from ui) ---------- */
export { inr } from '../format';

/* ---------- loading, empty, error, no access: the same on every screen ---------- */
export function Spinner({ size = 18 }: { size?: number }) {
  return <span className="spin" aria-hidden="true" style={{ width: size, height: size, borderWidth: size > 16 ? 3 : 2 }} />;
}

export function Loading({ label = 'Loading…', rows = 3, bare }: { label?: string; rows?: number; bare?: boolean }) {
  const body = (
    <>
      <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, color: 'var(--text-2)' }}><Spinner />{label}</div>
      {Array.from({ length: rows }, (_, i) => <div key={i} className="skeleton" style={{ height: 40 }} />)}
    </>
  );
  if (bare) return <div style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>{body}</div>;
  return <section className="card" style={{ padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>{body}</section>;
}

export function EmptyState({ title, text, action }: { title: string; text?: ReactNode; action?: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 10, padding: '36px 16px' }}>
      <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" />
      </svg>
      <div style={{ fontSize: 16, fontWeight: 700 }}>{title}</div>
      {text && <div style={{ fontSize: 14, color: 'var(--label)', maxWidth: 420 }}>{text}</div>}
      {action}
    </div>
  );
}

export function ErrorBox({ error, onRetry, title }: { error: { message: string } | string; onRetry?: () => void; title?: string }) {
  const message = typeof error === 'string' ? error : error.message;
  return (
    <div role="alert" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 10, padding: '14px 16px', fontSize: 14, color: 'var(--danger-ink)', lineHeight: 1.5 }}>
      <div style={{ flex: '1 1 320px' }}>{title && <b>{title} </b>}{message}</div>
      {onRetry && <button type="button" className="btn2" style={{ height: 36 }} onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function NoAccess({ what, role }: { what: string; role: string }) {
  return (
    <section className="card" style={{ padding: 28, display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'center' }} aria-label="No access">
      <div style={{ width: 56, height: 56, borderRadius: 14, background: 'var(--line-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#475569" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
        </svg>
      </div>
      <div style={{ flex: '1 1 400px' }}>
        <div style={{ fontSize: 18, fontWeight: 700 }}>You don't have access to {what}</div>
        <div style={{ fontSize: 14, color: 'var(--label)', marginTop: 4 }}>Your role ({role}) cannot open this page, even by typing its address. Ask an administrator if you need it.</div>
      </div>
      <Link className="btn" to="/">Go to Dashboard</Link>
    </section>
  );
}

/**
 * Shows the loading, error or ready state of one useApi() read.
 * <Async state={q} label="Loading sales orders…">{(data) => …}</Async>
 */
export function Async<T>({ state, label, rows, bare, children }: {
  state: { data: T | undefined; error: { message: string; status: number } | null; loading: boolean; reload: () => void };
  label?: string; rows?: number; bare?: boolean; children: (data: T) => ReactNode;
}) {
  if (state.data !== undefined) return <>{children(state.data)}</>;
  if (state.error) {
    const box = <ErrorBox error={state.error} onRetry={state.error.status === 403 ? undefined : state.reload} />;
    return bare ? <div style={{ padding: 16 }}>{box}</div> : box;
  }
  return <Loading label={label} rows={rows} bare={bare} />;
}

/* ---------- messages: a toast for "done", a box that stays for "refused" ---------- */
interface ToastItem { id: number; kind: 'ok' | 'fail'; text: ReactNode }
export interface ToastApi { ok: (text: ReactNode) => void; fail: (text: ReactNode) => void }
const ToastContext = createContext<ToastApi | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const close = useCallback((id: number) => setItems((list) => list.filter((t) => t.id !== id)), []);
  const push = useCallback((kind: ToastItem['kind'], text: ReactNode) => {
    seq.current += 1;
    const id = seq.current;
    setItems((list) => [...list.slice(-3), { id, kind, text }]);
    if (kind === 'ok') window.setTimeout(() => close(id), 4500);
  }, [close]);
  const value = useMemo<ToastApi>(() => ({ ok: (t) => push('ok', t), fail: (t) => push('fail', t) }), [push]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((t) => (t.kind === 'ok' ? (
          <div key={t.id} role="status" style={{ display: 'flex', gap: 12, alignItems: 'center', background: 'var(--ink)', color: '#fff', borderRadius: 10, padding: '12px 16px', fontSize: 14, boxShadow: '0 6px 18px rgba(15,23,42,.18)' }}>
            <span style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--accent)', color: 'var(--on-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 13, flex: 'none' }}>✓</span>
            <span>{t.text}</span>
          </div>
        ) : (
          <div key={t.id} role="alert" style={{ display: 'flex', gap: 12, alignItems: 'flex-start', background: '#fff', border: '1px solid #FCA5A5', color: '#7F1D1D', borderRadius: 10, padding: '12px 16px', fontSize: 14, boxShadow: '0 6px 18px rgba(15,23,42,.10)' }}>
            <span style={{ flex: 1, lineHeight: 1.5 }}>{t.text}</span>
            <button type="button" className="tb" aria-label="Close message" style={{ width: 32, height: 32 }} onClick={() => close(t.id)}>✕</button>
          </div>
        )))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const t = useContext(ToastContext);
  if (!t) throw new Error('useToast must be used inside <ToastProvider>');
  return t;
}

/* ---------- status pills with counts (Open 12 · Closed 40 …) ---------- */
export function StatusTabs<T extends string>({ tabs, value, onChange, label = 'Status' }: {
  tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void; label?: string;
}) {
  return (
    <div role="tablist" aria-label={label} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {tabs.map((t) => {
        const on = value === t.id;
        return (
          <button key={t.id} type="button" role="tab" aria-selected={on} onClick={() => onChange(t.id)}
            style={{ height: 36, padding: '0 14px', borderRadius: 8, border: 0, font: 'inherit', fontSize: 14, fontWeight: 600, cursor: 'pointer',
              ...(on ? { background: 'var(--accent)', color: 'var(--on-accent)' } : { background: 'var(--line-soft)', color: 'var(--text-2)' }) }}>
            {t.label}{t.count !== undefined && <> <span style={{ opacity: 0.8, fontWeight: 500 }}>{t.count}</span></>}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- rows per page + previous / next ---------- */
export function Pager({ page, limit, total, onPage, onLimit }: { page: number; limit: number; total: number; onPage: (p: number) => void; onLimit?: (n: number) => void }) {
  const first = total === 0 ? 0 : (page - 1) * limit + 1;
  const last = Math.min(total, page * limit);
  return (
    <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '12px 20px', fontSize: 13, color: 'var(--label)' }}>
      {onLimit ? (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>Rows per page
          <select className="in" style={{ width: 80, height: 34 }} value={limit} onChange={(e) => onLimit(Number(e.target.value))}>
            <option value={20}>20</option><option value={50}>50</option><option value={100}>100</option>
          </select>
        </label>
      ) : <span />}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span>{total === 0 ? 'Nothing to show' : `${first}–${last} of ${total}`}</span>
        <button className="btn2" type="button" style={{ height: 34 }} aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)}>‹</button>
        <button className="btn2" type="button" style={{ height: 34 }} aria-label="Next page" disabled={last >= total} onClick={() => onPage(page + 1)}>›</button>
      </div>
    </div>
  );
}

/* ---------- "are you sure" bar, shown in the page instead of a pop-up ---------- */
export function ConfirmBar({ title, text, yes, no = 'Keep it', busy, onYes, onNo, danger, children }: {
  title: string; text?: ReactNode; yes: string; no?: string; busy?: boolean; onYes: () => void; onNo: () => void; danger?: boolean; children?: ReactNode;
}) {
  return (
    <div role="alertdialog" aria-label={title} className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between', background: '#FFF7ED', border: '1px solid #FDBA74', borderRadius: 10, padding: '14px 18px' }}>
      <div style={{ fontSize: 14, color: '#7C2D12', flex: '1 1 360px' }}><b>{title}</b> {text}{children}</div>
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="btn" disabled={busy} onClick={onYes} style={danger ? { background: 'var(--danger)', color: '#fff' } : undefined}>{busy ? 'Working…' : yes}</button>
        <button type="button" className="btn2" disabled={busy} onClick={onNo}>{no}</button>
      </div>
    </div>
  );
}

/* ---------- a labelled form control with its error line ---------- */
export function Field({ label, htmlFor, error, hint, children, style }: { label: string; htmlFor?: string; error?: string; hint?: ReactNode; children: ReactNode; style?: CSSProperties }) {
  return (
    <div style={style}>
      <label className="lbl" htmlFor={htmlFor}>{label}</label>
      {children}
      {error ? <div className="field-err">{error}</div> : hint ? <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>{hint}</div> : null}
    </div>
  );
}

/* ---------- type-to-find picker (customers, items, accounts) ---------- */
export interface PickOption { value: string; label: string; note?: string }

export function Picker({ id, value, options, onPick, placeholder, ariaLabel, invalid, disabled, style, width, height = 36 }: {
  id?: string; value: string; options: PickOption[]; onPick: (value: string) => void; placeholder?: string; ariaLabel?: string;
  invalid?: boolean; disabled?: boolean; style?: CSSProperties; width?: number | string; height?: number;
}) {
  const [text, setText] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const needle = (text ?? '').trim().toLowerCase();
  const matches = useMemo(() => {
    const list = needle ? options.filter((o) => o.value.toLowerCase().includes(needle) || o.label.toLowerCase().includes(needle)) : options;
    return list.slice(0, 40);
  }, [needle, options]);

  useEffect(() => {
    if (!open) return undefined;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) { setOpen(false); setText(null); } };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  // The list is placed against the window, not inside the box, so a table that scrolls sideways
  // or a card with cut-off corners cannot hide it. It opens upward when there is no room below.
  const [place, setPlace] = useState<CSSProperties | null>(null);
  useLayoutEffect(() => {
    if (!open) { setPlace(null); return undefined; }
    const put = () => {
      const el = box.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const below = window.innerHeight - r.bottom - 12;
      const above = r.top - 12;
      const up = below < 180 && above > below;
      const width = Math.min(Math.max(r.width, 320), window.innerWidth - 16);
      setPlace({
        position: 'fixed', minWidth: width, maxWidth: window.innerWidth - 16,
        left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)),
        maxHeight: Math.max(120, Math.min(280, up ? above : below)),
        ...(up ? { top: 'auto', bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
      });
    };
    put();
    window.addEventListener('scroll', put, true);
    window.addEventListener('resize', put);
    return () => { window.removeEventListener('scroll', put, true); window.removeEventListener('resize', put); };
  }, [open]);

  const pick = (v: string) => { onPick(v); setText(null); setOpen(false); };

  return (
    <div ref={box} style={{ position: 'relative', width: width ?? '100%', ...style }}>
      <input id={id} className="in" role="combobox" aria-expanded={open} aria-autocomplete="list" aria-label={ariaLabel} aria-invalid={invalid || undefined}
        autoComplete="off" disabled={disabled} placeholder={placeholder} value={text ?? value}
        style={{ height }}
        onFocus={(e) => { setOpen(true); setAt(0); e.currentTarget.select(); }}
        onChange={(e) => { setText(e.target.value); setOpen(true); setAt(0); if (e.target.value === '' && value) onPick(''); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setAt((a) => Math.min(matches.length - 1, a + 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((a) => Math.max(0, a - 1)); }
          else if (e.key === 'Enter' && open && matches[at]) { e.preventDefault(); pick(matches[at].value); }
          else if (e.key === 'Escape') { setOpen(false); setText(null); }
          else if (e.key === 'Tab') { if (open && text && matches.length === 1) pick(matches[0].value); else { setOpen(false); setText(null); } }
        }} />
      {open && !disabled && place && (
        <div role="listbox" className="pick-list" style={place}>
          {matches.length === 0 && <div style={{ padding: '10px 12px', fontSize: 13, color: 'var(--muted)' }}>Nothing matches “{text}”</div>}
          {matches.map((o, i) => (
            <div key={o.value} role="option" aria-selected={i === at} className={'pick-row' + (i === at ? ' on' : '')}
              onMouseEnter={() => setAt(i)} onMouseDown={(e) => { e.preventDefault(); pick(o.value); }}>
              <span style={{ fontWeight: 600 }}>{o.value}</span>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>{o.label}</span>
              {o.note && <span style={{ color: 'var(--muted)', fontSize: 12 }}>{o.note}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- save a table as a CSV file (opens in Excel) ---------- */
export function downloadCsv(filename: string, header: string[], rows: (string | number | null | undefined)[][]) {
  const cell = (v: string | number | null | undefined) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const text = [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/* ---------- document status → tag ---------- */
export const DOC_STATUS: Record<string, { label: string; tone: TagTone }> = {
  open: { label: 'Open', tone: 'blue' },
  overdue: { label: 'Overdue', tone: 'red' },
  closed: { label: 'Closed', tone: 'green' },
  cancelled: { label: 'Cancelled', tone: 'gray' },
  draft: { label: 'Draft · waiting approval', tone: 'violet' },
  rejected: { label: 'Draft · rejected', tone: 'red' },
  paid: { label: 'Paid', tone: 'green' },
  part: { label: 'Partly paid', tone: 'amber' },
  unpaid: { label: 'Unpaid', tone: 'blue' },
  posted: { label: 'Posted', tone: 'green' },
};

export function StatusTag({ k, approval }: { k: string; approval?: string }) {
  const s = DOC_STATUS[k === 'draft' && approval === 'rejected' ? 'rejected' : k] ?? { label: k, tone: 'gray' as TagTone };
  return <Tag tone={s.tone}>{s.label}</Tag>;
}
