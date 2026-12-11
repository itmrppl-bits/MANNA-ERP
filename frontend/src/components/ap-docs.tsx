// Shared layout pieces for the single-document screens (A/R down payment, credit memo,
// purchase order, GRPO, A/P invoice, outgoing payment, journal entry).
import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { TagTone } from './ui';
import { Tag } from './ui';

/* ---------- data shapes ---------- */
export type DocStatus = { text: string; tone: TagTone } | { text: string; style: CSSProperties };

/** One label/value pair in the header card. `to` makes the value a link; `after` is plain text after it. */
export interface DocField { label: string; value: string; to?: string; bold?: boolean; after?: string }

/** One item line of a marketing document. Numbers are pre-formatted as in SAP. */
export interface DocLine {
  item: string; description: string; qty: string; openQty?: string; uom: string;
  price: string; disc: string; taxCode: string; total: string; warehouse?: string;
}

export interface TotalsLine { label: string; value: string }

/* ---------- header: h1 + status tag, crumb with SAP object chip, actions ---------- */
export function DocHeader({ title, status, crumb, sapRef, actions }: {
  title: string; status: DocStatus; crumb: string; sapRef: string; actions?: ReactNode;
}) {
  return (
    <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16 }}>
      <div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>{title}</h1>
          {'tone' in status ? <Tag tone={status.tone}>{status.text}</Tag> : <span className="tag" style={status.style}>{status.text}</span>}
        </div>
        <div className="crumb">
          {crumb} · <span style={{ fontFamily: 'ui-monospace,monospace', fontSize: 12, background: 'var(--line-soft)', borderRadius: 4, padding: '1px 6px', color: 'var(--text-2)' }}>{sapRef}</span>
        </div>
      </div>
      {actions && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>{actions}</div>}
    </header>
  );
}

/* ---------- two-column header fields ---------- */
const fieldCol: CSSProperties = { flex: '1 1 400px', display: 'grid', gridTemplateColumns: '160px minmax(0,1fr)', gap: '12px 14px', alignItems: 'center', fontSize: 14 };
const fieldLbl: CSSProperties = { color: 'var(--label)', fontWeight: 600 };

function FieldValue({ f }: { f: DocField }) {
  const text = f.bold ? <b>{f.value}</b> : f.value;
  return <span>{f.to ? <Link to={f.to}>{text}</Link> : text}{f.after}</span>;
}

function FieldColumn({ fields }: { fields: DocField[] }) {
  return (
    <div style={fieldCol}>
      {fields.map((f) => (
        <FieldPair key={f.label} f={f} />
      ))}
    </div>
  );
}

function FieldPair({ f }: { f: DocField }) {
  return (<><span style={fieldLbl}>{f.label}</span><FieldValue f={f} /></>);
}

export function DocFields({ left, right }: { left: DocField[]; right: DocField[] }) {
  return (
    <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
      <FieldColumn fields={left} />
      <FieldColumn fields={right} />
    </section>
  );
}

/* ---------- table card with a title bar ---------- */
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

/** The standard item-lines table. Open qty and warehouse columns appear only when asked for. */
export function ItemLinesTable({ lines, openQtyLabel, warehouse }: { lines: DocLine[]; openQtyLabel?: string; warehouse?: boolean }) {
  return (
    <table>
      <thead>
        <tr>
          <th scope="col">#</th><th scope="col">Item No.</th><th scope="col">Description</th><th scope="col" className="r">Quantity</th>
          {openQtyLabel && <th scope="col" className="r">{openQtyLabel}</th>}
          <th scope="col">UoM</th><th scope="col" className="r">Unit Price</th><th scope="col" className="r">Disc. %</th><th scope="col">Tax Code</th><th scope="col" className="r">Total</th>
          {warehouse && <th scope="col">Warehouse</th>}
        </tr>
      </thead>
      <tbody>
        {lines.map((l, i) => (
          <tr key={i}>
            <td>{i + 1}</td><td>{l.item}</td><td><b>{l.description}</b></td><td className="r">{l.qty}</td>
            {openQtyLabel && <td className="r"><b style={{ color: '#92400E' }}>{l.openQty}</b></td>}
            <td>{l.uom}</td><td className="r">{l.price}</td><td className="r">{l.disc}</td><td>{l.taxCode}</td><td className="r">{l.total}</td>
            {warehouse && <td>{l.warehouse}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/* ---------- footer card: remarks on the left, totals on the right ---------- */
export function DocFooter({ left, children }: { left: ReactNode; children?: ReactNode }) {
  return (
    <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
      <div style={{ flex: '1 1 400px', fontSize: 14, color: 'var(--text-2)', lineHeight: 1.6 }}>{left}</div>
      <div style={{ flex: '1 1 320px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14 }}>{children}</div>
    </section>
  );
}

export function Remarks({ text }: { text: string }) {
  return <><div className="lbl">Remarks</div>{text}</>;
}

const row: CSSProperties = { display: 'flex', justifyContent: 'space-between' };

/** Total Before Discount / Rounding / Tax lines, then the bold Total. */
export function TotalsBlock({ lines, total }: { lines: TotalsLine[]; total: string }) {
  return (
    <>
      {lines.map((t) => (
        <div key={t.label} style={row}><span style={{ color: 'var(--label)' }}>{t.label}</span><span className="r">{t.value}</span></div>
      ))}
      <div style={{ ...row, borderTop: '1px solid var(--line)', paddingTop: 10, fontSize: 18, fontWeight: 700 }}><span>Total</span><span className="r">{total}</span></div>
    </>
  );
}

export function TotalRow({ label, value, style }: { label: string; value: string; style?: CSSProperties }) {
  return <div style={{ ...row, ...style }}><span>{label}</span><span className="r">{value}</span></div>;
}
