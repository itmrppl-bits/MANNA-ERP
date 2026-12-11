// Shared pieces of the sales document screens (Sales Quotation, Delivery, Returns, A/R Invoice).
import type { CSSProperties, ReactNode } from 'react';

/** One row of a document's item table. */
export interface DocLine {
  item: string; desc: string; qty: string; uom: string; price: string; disc: string;
  tax: string; total: string; whs: string; reason?: string;
}

/** Totals block: label/value rows above the bold Total line. */
export interface DocTotals { rows: [string, string][]; total: string }

/** h1 + status tag, breadcrumb line, actions on the right. */
export function DocHeader({ title, tag, crumb, actions }: { title: string; tag: ReactNode; crumb: ReactNode; actions: ReactNode }) {
  return (
    <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16 }}>
      <div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>{title}</h1>
          {tag}
        </div>
        <div className="crumb">{crumb}</div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>{actions}</div>
    </header>
  );
}

/** The small grey "SAP OQUT · object 23" badge in the breadcrumb. */
export function SapBadge({ children }: { children: ReactNode }) {
  return (
    <span style={{ fontFamily: 'ui-monospace,monospace', fontSize: 12, background: 'var(--line-soft)', borderRadius: 4, padding: '1px 6px', color: 'var(--text-2)' }}>
      {children}
    </span>
  );
}

/** Card with a heading row (title left, note right) and a scrolling table. */
export function TableCard({ title, note, children }: { title: string; note: ReactNode; children: ReactNode }) {
  return (
    <section className="card" style={{ overflow: 'hidden' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '14px 20px', borderBottom: '1px solid var(--line)' }}>
        <h2 style={{ margin: 0, fontSize: 16 }}>{title}</h2>
        <span style={{ fontSize: 13, color: 'var(--muted)' }}>{note}</span>
      </div>
      {children}
    </section>
  );
}

/** Item table used by Sales Quotation, Delivery and Returns. */
export function DocLinesTable({ lines, withReason }: { lines: DocLine[]; withReason?: boolean }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table>
        <thead>
          <tr>
            <th scope="col">#</th><th scope="col">Item No.</th><th scope="col">Description</th><th scope="col" className="r">Quantity</th>
            <th scope="col">UoM</th><th scope="col" className="r">Unit Price</th><th scope="col" className="r">Disc. %</th><th scope="col">Tax Code</th>
            <th scope="col" className="r">Total</th><th scope="col">Warehouse</th>{withReason && <th scope="col">Reason</th>}
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={i}>
              <td>{i + 1}</td><td>{l.item}</td><td><b>{l.desc}</b></td><td className="r">{l.qty}</td><td>{l.uom}</td>
              <td className="r">{l.price}</td><td className="r">{l.disc}</td><td>{l.tax}</td><td className="r">{l.total}</td><td>{l.whs}</td>
              {withReason && <td>{l.reason}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const rowStyle: CSSProperties = { display: 'flex', justifyContent: 'space-between' };

/** One "label ........ value" line of a totals block. */
export function TotalLine({ label, value, style }: { label: string; value: string; style?: CSSProperties }) {
  return <div style={{ ...rowStyle, ...style }}><span style={{ color: 'var(--label)' }}>{label}</span><span className="r">{value}</span></div>;
}

/** The bold Total line under a rule. */
export function GrandTotal({ value }: { value: string }) {
  return (
    <div style={{ ...rowStyle, borderTop: '1px solid var(--line)', paddingTop: 10, fontSize: 18, fontWeight: 700 }}>
      <span>Total</span><span className="r">{value}</span>
    </div>
  );
}

/** Remarks on the left, totals on the right (Sales Quotation, Delivery, Returns). */
export function RemarksTotals({ remarks, totals }: { remarks: string; totals: DocTotals }) {
  return (
    <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
      <div style={{ flex: '1 1 400px', fontSize: 14, color: 'var(--text-2)', lineHeight: 1.6 }}>
        <div className="lbl">Remarks</div>{remarks}
      </div>
      <div style={{ flex: '1 1 320px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14 }}>
        {totals.rows.map(([l, v]) => <TotalLine key={l} label={l} value={v} />)}
        <GrandTotal value={totals.total} />
      </div>
    </section>
  );
}

/** Grid style for the document head fields (label column width varies by screen). */
export function headGrid(labelWidth: number, flex: string): CSSProperties {
  return { flex, gridTemplateColumns: `${labelWidth}px minmax(0,1fr)`, gap: '12px 14px' };
}
