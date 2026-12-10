import { Link } from 'react-router-dom';
import { DocHeader, GrandTotal, TableCard, TotalLine, headGrid } from '../components/sales-docs';
import { FieldGrid, Tag, fieldLabel } from '../components/ui';
import { invoice as v, invoiceLines, invoiceRelated, invoiceTotals } from '../data/invoice';
import { PATHS } from '../paths';

const relatedRow = { display: 'flex', justifyContent: 'space-between', fontSize: 14 } as const;

export default function Invoice() {
  return (
    <>
      <DocHeader
        title={`A/R Invoice ${v.no}`}
        tag={<Tag tone="amber">{v.status}</Tag>}
        crumb={`Home / Sales – A/R / A/R Invoices / ${v.no}`}
        actions={<>
          <button className="btn2" type="button">Print / PDF</button>
          <button className="btn2" type="button" style={{ color: 'var(--danger-ink)' }}>Cancel A/R Invoice</button>
          <Link className="btn" to={PATHS.Payment}>Incoming Payment</Link>
        </>}
      />

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
        <FieldGrid style={headGrid(150, '1 1 420px')}>
          <span style={fieldLabel}>Customer</span><Link to={PATHS.Customers} style={{ fontWeight: 600 }}>{v.customerCode}</Link>
          <span style={fieldLabel}>Name</span><span style={{ fontWeight: 600 }}>{v.name}</span>
          <span style={fieldLabel}>Customer Ref. No.</span><span>{v.customerRef}</span>
          <span style={fieldLabel}>Branch</span><span>{v.branch}</span>
          <span style={fieldLabel}>Copied from</span><Link to={PATHS.SalesOrders}>{v.copiedFrom}</Link>
        </FieldGrid>
        <FieldGrid style={headGrid(150, '1 1 360px')}>
          <span style={fieldLabel}>No.</span><span>{v.branch} · {v.no}</span>
          <span style={fieldLabel}>Posting Date</span><span>{v.postingDate}</span>
          <span style={fieldLabel}>Due Date</span><span>{v.dueDate} <span style={{ color: 'var(--muted)' }}>({v.paymentTerms})</span></span>
          <span style={fieldLabel}>Document Date</span><span>{v.documentDate}</span>
          <span style={fieldLabel}>Payment Terms</span><span>{v.paymentTerms}</span>
        </FieldGrid>
      </section>

      <TableCard title="Contents" note="Rows, prices and tax come from the order. Lower a quantity to invoice part of it.">
        <div style={{ overflowX: 'auto' }}>
          <table style={{ fontSize: 13 }}>
            <thead>
              <tr>
                <th>#</th><th>Item No.</th><th>Description</th><th>Base doc.</th><th className="r">Open on order</th><th className="r">Quantity</th>
                <th>UoM</th><th className="r">Unit Price</th><th className="r">Disc. %</th><th>Tax Code</th><th className="r">Total</th><th>Warehouse</th>
              </tr>
            </thead>
            <tbody>
              {invoiceLines.map((l, i) => (
                <tr key={i}>
                  <td>{i + 1}</td><td>{l.item}</td><td style={{ fontWeight: 600 }}>{l.desc}</td><td><Link to={PATHS.SalesOrders}>{l.baseDoc}</Link></td>
                  <td className="r">{l.openOnOrder}</td><td className="r">{l.qty}</td><td>{l.uom}</td><td className="r">{l.price}</td>
                  <td className="r">{l.disc}</td><td>{l.tax}</td><td className="r">{l.total}</td><td>{l.whs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ padding: '10px 20px', fontSize: 12, color: 'var(--muted)' }}>A row cannot take more than is still open on its order.</div>
      </TableCard>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'flex-start' }}>
        <section className="card" style={{ flex: '1 1 400px', padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>Related documents</h2>
          <div style={{ ...relatedRow, paddingBottom: 10, borderBottom: '1px solid var(--line-soft)' }}>
            <Link to={PATHS.SalesOrders}>{v.copiedFrom}</Link><span style={{ color: 'var(--label)' }}>Closes when this invoice is added</span>
          </div>
          <div style={{ ...relatedRow, paddingBottom: 10, borderBottom: '1px solid var(--line-soft)' }}>
            <span>{invoiceRelated.doc}</span><span style={{ color: 'var(--label)' }}>{invoiceRelated.note}</span>
          </div>
          <div style={relatedRow}>
            <span style={{ color: 'var(--label)' }}>Incoming payments</span><span style={{ color: 'var(--label)' }}>None yet</span>
          </div>
          <div style={{ background: 'var(--accent-soft)', borderRadius: 8, padding: '10px 12px', fontSize: 13, color: '#14532D' }}>
            Gross profit {v.grossProfit} · no below-cost approval needed
          </div>
          <div>
            <label className="lbl" htmlFor="rm">Remarks</label>
            <textarea id="rm" className="in" style={{ height: 64, padding: '10px 12px', resize: 'vertical' }} defaultValue={v.remarks} />
          </div>
        </section>

        <section className="card" style={{ flex: '1 1 340px', padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 9, fontSize: 14 }}>
          {invoiceTotals.rows.map(([l, val]) => <TotalLine key={l} label={l} value={val} />)}
          <GrandTotal value={invoiceTotals.total} />
          <TotalLine label="Paid to Date" value={v.paidToDate} style={{ marginTop: 6 }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', background: '#FEF3C7', borderRadius: 8, padding: '10px 12px', fontWeight: 700, color: '#713F12' }}>
            <span>Balance Due</span><span className="r">{v.balanceDue}</span>
          </div>
        </section>
      </div>

      <div style={{ fontSize: 13, color: 'var(--muted)' }}>
        An added invoice cannot be changed, as in SAP: cancel it and add a new one. Cancelling is refused while a payment is applied.
      </div>
    </>
  );
}
