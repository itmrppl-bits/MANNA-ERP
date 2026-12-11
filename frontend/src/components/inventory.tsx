// Shared pieces for the Inventory and Production document screens
// (Stock, Inventory Transfer, Goods Receipt, Goods Issue, Inventory Counting, Batches, BOM, Production Order).
import { Fragment, type ReactNode } from 'react';

/** Small grey code chip after the breadcrumb, e.g. "SAP OWTR · object 67". */
export function SapChip({ children }: { children: ReactNode }) {
  return (
    <span style={{ fontFamily: 'ui-monospace,monospace', fontSize: 12, background: 'var(--line-soft)', borderRadius: 4, padding: '1px 6px', color: 'var(--text-2)' }}>
      {children}
    </span>
  );
}

/** h1 (+ optional status tag), breadcrumb text with SAP chip, actions on the right. */
export function DocHeader({ title, tag, crumb, sap, actions }: { title: ReactNode; tag?: ReactNode; crumb: string; sap: string; actions?: ReactNode }) {
  return (
    <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16 }}>
      <div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>{title}</h1>
          {tag}
        </div>
        <div className="crumb">{crumb} · <SapChip>{sap}</SapChip></div>
      </div>
      {actions && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>{actions}</div>}
    </header>
  );
}

/** A label/value pair from the data files: `<b>{bold}</b>{value}`. */
export interface DocField { label: string; bold?: string; value?: string }

export function fieldValue(f: DocField): ReactNode {
  return <>{f.bold && <b>{f.bold}</b>}{f.value}</>;
}

function FieldColumn({ fields }: { fields: [string, ReactNode][] }) {
  return (
    <div style={{ flex: '1 1 400px', display: 'grid', gridTemplateColumns: '160px minmax(0,1fr)', gap: '12px 14px', alignItems: 'center', fontSize: 14 }}>
      {fields.map(([label, value]) => (
        <Fragment key={label}>
          <span style={{ color: 'var(--label)', fontWeight: 600 }}>{label}</span>
          <span>{value}</span>
        </Fragment>
      ))}
    </div>
  );
}

const toPairs = (fs: DocField[]): [string, ReactNode][] => fs.map((f) => [f.label, fieldValue(f)]);

/** The two-column header card of a document. Pass DocFields or ready [label, node] pairs. */
export function InfoCard({ left, right }: { left: DocField[] | [string, ReactNode][]; right: DocField[] | [string, ReactNode][] }) {
  const norm = (x: DocField[] | [string, ReactNode][]): [string, ReactNode][] =>
    x.length > 0 && Array.isArray(x[0]) ? (x as [string, ReactNode][]) : toPairs(x as DocField[]);
  return (
    <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
      <FieldColumn fields={norm(left)} />
      <FieldColumn fields={norm(right)} />
    </section>
  );
}

/** Card with an h2 and a note on the right, then a scrolling table. */
export function LinesCard({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <section className="card" style={{ overflow: 'hidden' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '14px 20px', borderBottom: '1px solid var(--line)' }}>
        <h2 style={{ margin: 0, fontSize: 16 }}>{title}</h2>
        <span style={{ fontSize: 13, color: 'var(--muted)' }}>{note}</span>
      </div>
      <div style={{ overflowX: 'auto' }}>{children}</div>
    </section>
  );
}

export interface Col { label: string; r?: boolean }

/** Table with scope="col" headers; cells right-aligned where the column says so. */
export function DocTable({ cols, rows, foot }: { cols: Col[]; rows: ReactNode[][]; foot?: ReactNode[] }) {
  return (
    <table>
      <thead><tr>{cols.map((c, i) => <th key={i} scope="col" className={c.r ? 'r' : undefined}>{c.label}</th>)}</tr></thead>
      <tbody>
        {rows.map((row, ri) => (
          <tr key={ri}>{row.map((cell, ci) => <td key={ci} className={cols[ci]?.r ? 'r' : undefined}>{cell}</td>)}</tr>
        ))}
      </tbody>
      {foot && (
        <tfoot>
          <tr style={{ fontWeight: 700, background: 'var(--th-bg)' }}>
            {foot.map((cell, ci) => <td key={ci} className={cols[ci]?.r ? 'r' : undefined}>{cell}</td>)}
          </tr>
        </tfoot>
      )}
    </table>
  );
}

/** Remarks card at the foot of a document (the right column is empty in the design). */
export function RemarksCard({ children }: { children: ReactNode }) {
  return (
    <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
      <div style={{ flex: '1 1 400px', fontSize: 14, color: 'var(--text-2)', lineHeight: 1.6 }}>
        <div className="lbl">Remarks</div>
        {children}
      </div>
      <div style={{ flex: '1 1 320px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14 }} />
    </section>
  );
}
