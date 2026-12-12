// Shared pieces of the Inventory and Production screens that read and write through the API
// (Stock, the four warehouse documents, Batches & Serials, Bill of Materials, Production Orders).
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { fieldLabel, Tag, type TagTone } from './ui';
import { qty } from '../format';
import { useApi } from '../hooks';

/* ---------- what the API sends ---------- */
export interface Warehouse { code: string; name: string; branch: string; active?: boolean }

export interface ItemStock { warehouse: string; inStock: number; committed: number; ordered: number; reorderAt: number }

/** One row of GET /lookup/items. */
export interface LookupItem {
  code: string; name: string; uom: string; lastCost: number;
  group?: string; managedBy?: string; stock?: ItemStock[];
}

export interface InvLine {
  itemCode: string; description: string; uom: string; qty: number; unitCost: number; batch?: string;
  /** set on issues for production, whose rows come from several warehouses */ warehouse?: string;
  systemQty?: number; countedQty?: number; variance?: number;
}

/** A Goods Receipt, Goods Issue, Inventory Transfer or Inventory Counting as the API stores it. */
export interface InvDoc {
  docType: string; docNum: number; branch: string; postingDate: string; warehouse: string; toWarehouse?: string;
  reason?: string; reference?: string; countedBy?: string; remarks?: string;
  lines: InvLine[]; total: number; status: string; createdBy?: string; createdAt?: string;
  /** the production order this issue or receipt was posted for */ baseProduction?: number;
  /** a draft sent for approval ("Approve = Yes") */ approval?: string;
}

/** Stock items for the row pickers (any signed-in user may read them). */
export const useStockItems = (wanted = true) => useApi<{ rows: LookupItem[] }>(wanted ? '/lookup/items?use=stock' : null);

/** All warehouses; forms offer the active ones. */
export const useWarehouses = (wanted = true) => useApi<{ rows: Warehouse[] }>(wanted ? '/warehouses' : null);

/* ---------- small sums ---------- */

/** A number typed into a text box: "1,200.5" → 1200.5. Blank or not a number → 0. */
export function toNum(value: string | number | null | undefined): number {
  const v = typeof value === 'number' ? value : Number(String(value ?? '').replace(/,/g, '').trim());
  return Number.isFinite(v) ? v : 0;
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** What is in stock of an item in one warehouse, from the lookup list. */
export const stockIn = (item: LookupItem | undefined, warehouse: string): number =>
  item?.stock?.find((s) => s.warehouse === warehouse)?.inStock ?? 0;

/** "KL-MAIN – Kochi main warehouse" */
export function whLabel(code: string | undefined, list: { code: string; name: string }[]): string {
  if (!code) return '–';
  const w = list.find((x) => x.code === code);
  return w ? `${w.code} – ${w.name}` : code;
}

/** The options of a warehouse dropdown, grouped by branch when there is more than one branch. */
export function whOptions(list: Warehouse[]): ReactNode {
  const branches = [...new Set(list.map((w) => w.branch))];
  const option = (w: Warehouse) => <option key={w.code} value={w.code}>{w.code} – {w.name}</option>;
  return branches.length > 1
    ? branches.map((b) => <optgroup key={b} label={b}>{list.filter((w) => w.branch === b).map(option)}</optgroup>)
    : list.map(option);
}

/**
 * The server numbers the rows it refuses 1, 2, 3 … among the rows that were sent.
 * This ties each message to the row it was sent from, so it stays there when rows are added or removed.
 */
export function rowErrorsByKey(rows: Record<string, Record<string, string>> | undefined, sentKeys: number[]): Record<number, Record<string, string>> {
  const out: Record<number, Record<string, string>> = {};
  for (const [n, errs] of Object.entries(rows ?? {})) {
    const key = sentKeys[Number(n) - 1];
    if (key !== undefined) out[key] = errs;
  }
  return out;
}

/* ---------- document cards, as in the design ---------- */
export type Pair = [string, ReactNode] | null | false | undefined;

function PairColumn({ pairs }: { pairs: Pair[] }) {
  return (
    <div style={{ flex: '1 1 400px', display: 'grid', gridTemplateColumns: '160px minmax(0,1fr)', gap: '12px 14px', alignItems: 'center', fontSize: 14 }}>
      {pairs.map((p) => p && (
        <Fragment key={p[0]}>
          <span style={fieldLabel}>{p[0]}</span>
          <span>{p[1]}</span>
        </Fragment>
      ))}
    </div>
  );
}

/** The two-column label/value card at the top of a saved document. */
export function InfoCard({ left, right }: { left: Pair[]; right: Pair[] }) {
  return (
    <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
      <PairColumn pairs={left} />
      <PairColumn pairs={right} />
    </section>
  );
}

/** Card with a heading and a note on the right, then its table. `open` lets a picker's list drop out of the card. */
export function LinesCard({ title, note, open, children }: { title: string; note?: ReactNode; open?: boolean; children: ReactNode }) {
  return (
    <section className="card" style={{ overflow: open ? 'visible' : 'hidden' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '14px 20px', borderBottom: '1px solid var(--line)' }}>
        <h2 style={{ margin: 0, fontSize: 16 }}>{title}</h2>
        {note && <span style={{ fontSize: 13, color: 'var(--muted)' }}>{note}</span>}
      </div>
      {children}
    </section>
  );
}

/** Remarks on the left, anything (totals, prices) on the right. */
export function RemarksCard({ children, side }: { children: ReactNode; side?: ReactNode }) {
  return (
    <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
      <div style={{ flex: '1 1 400px', fontSize: 14, color: 'var(--text-2)', lineHeight: 1.6 }}>
        <div className="lbl">Remarks</div>
        {children}
      </div>
      <div style={{ flex: '1 1 320px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14 }}>{side}</div>
    </section>
  );
}

/** A line of a totals column: label left, value right. */
export function SumLine({ label, value, strong }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, ...(strong ? { borderTop: '1px solid var(--line)', paddingTop: 10, marginTop: 2, fontSize: 18, fontWeight: 700 } : {}) }}>
      <span style={strong ? undefined : { color: 'var(--label)' }}>{label}</span>
      <span className="r">{value}</span>
    </div>
  );
}

/** The small grey line under a table. */
export function FootNote({ children }: { children: ReactNode }) {
  return <div style={{ padding: '10px 20px', fontSize: 12, color: 'var(--muted)' }}>{children}</div>;
}

/* ---------- forms ---------- */

/** The label sits level with a 36px control even when a message is shown under the control. */
const gridLabel: CSSProperties = { ...fieldLabel, minHeight: 36, display: 'flex', alignItems: 'center' };

/** A label and its control for a FieldGrid (give the grid alignItems "start"), with the server's message under the control. */
export function GridField({ label, htmlFor, error, hint, children }: { label: string; htmlFor?: string; error?: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <>
      {htmlFor ? <label htmlFor={htmlFor} style={gridLabel}>{label}</label> : <span style={gridLabel}>{label}</span>}
      <div>
        {children}
        {error ? <div className="field-err">{error}</div> : hint ? <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>{hint}</div> : null}
      </div>
    </>
  );
}

/** Inputs inside table rows are a little lower than the ones in a form. */
export const cellIn: CSSProperties = { height: 34 };

/** Row background and message for what the server marked in a table row. */
export const badRow: CSSProperties = { background: '#FEF2F2' };

export function CellError({ children, right }: { children?: string; right?: boolean }) {
  if (!children) return null;
  return <div className="field-err" style={{ fontSize: 11, marginTop: 3, maxWidth: 150, ...(right ? { marginLeft: 'auto' } : {}) }}>{children}</div>;
}

/**
 * Holds the rows table of a form that has type-to-find pickers in it.
 * When the screen is too narrow for the table, it scrolls sideways.
 */
export function RowsBox({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [tight, setTight] = useState(false);
  const check = useCallback(() => {
    const el = box.current;
    if (el) setTight(el.scrollWidth > el.clientWidth + 1);
  }, []);
  // after every render: a new row or a longer name can make the table wider
  useLayoutEffect(check);
  useEffect(() => {
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, [check]);
  // a picker's list is placed against the window, so no room has to be kept for it under the rows
  return <div ref={box} style={tight ? { overflowX: 'auto', paddingBottom: 4 } : undefined}>{children}</div>;
}

/* ---------- values ---------- */

/** "– 4" in red, "+ 3" in green, "0" plain: counted against what the system had. */
export function Difference({ d }: { d: number }) {
  if (!d) return <>0</>;
  return d < 0
    ? <b style={{ color: 'var(--danger-ink)' }}>– {qty(-d)}</b>
    : <b style={{ color: '#166534' }}>+ {qty(d)}</b>;
}

const PROD_TONES: Record<string, TagTone> = { Planned: 'amber', Released: 'blue', Closed: 'green', Cancelled: 'gray' };

export function ProdStatusTag({ status }: { status: string }) {
  return <Tag tone={PROD_TONES[status] ?? 'gray'}>{status}</Tag>;
}

/** Statuses of a production order that can still be worked on. */
export const prodIsOpen = (status: string) => status === 'Planned' || status === 'Released';
