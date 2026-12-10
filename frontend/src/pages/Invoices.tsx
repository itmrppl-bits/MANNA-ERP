import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader, TableBox, Tag, type TagTone } from '../components/ui';
import { copyFromCustomer, copyFromOrders, invoiceKpis, invoiceRows, type InvoiceRow, type InvoiceStatus } from '../data/invoices';
import { PATHS } from '../paths';

type TabId = 'open' | 'overdue' | 'closed' | 'draft' | 'cancelled' | 'all';

const STATUS: Record<InvoiceStatus, [string, TagTone]> = {
  open: ['Open', 'amber'],
  overdue: ['Overdue', 'red'],
  closed: ['Closed', 'green'],
  cancelled: ['Cancelled', 'gray'],
  draft: ['Draft · approval', 'violet'],
};

const TABS: [TabId, string][] = [['open', 'Open'], ['overdue', 'Overdue'], ['closed', 'Closed'], ['draft', 'Drafts'], ['cancelled', 'Cancelled'], ['all', 'All']];

function inTab(r: InvoiceRow, id: TabId): boolean {
  if (id === 'all') return true;
  if (id === 'open') return r.k === 'open' || r.k === 'overdue';
  return r.k === id;
}

const kpiCard = { flex: '1 1 200px', padding: '16px 20px' } as const;
const kpiLabel = { fontSize: 13, color: 'var(--muted)', fontWeight: 500 } as const;
const kpiValue = { fontSize: 24, fontWeight: 700, marginTop: 6 } as const;

export default function Invoices() {
  const [tab, setTab] = useState<TabId>('open');
  const [showNew, setShowNew] = useState(false);
  const rows = invoiceRows.filter((r) => inTab(r, tab));

  return (
    <>
      <PageHeader
        title="A/R Invoices"
        crumbs={[{ label: 'Home' }, { label: 'Sales – A/R' }, { label: 'A/R Invoices' }]}
        actions={<>
          <button className="btn2" type="button">Excel</button>
          <button className="btn2" type="button">PDF</button>
          <button className="btn" type="button" onClick={() => setShowNew(true)}>+ Add A/R Invoice</button>
        </>}
      />

      {showNew && (
        <section className="card" style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 14, borderColor: 'var(--accent-edge)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0, fontSize: 16 }}>New A/R Invoice – Copy From Sales Order</h2>
            <button type="button" className="tb" aria-label="Close" onClick={() => setShowNew(false)}>✕</button>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-end' }}>
            <div style={{ flex: '1 1 260px' }}>
              <label className="lbl" htmlFor="nc">Customer</label>
              <select id="nc" className="in"><option>{copyFromCustomer}</option></select>
            </div>
            <div style={{ flex: '2 1 360px' }}>
              <span className="lbl">Their open orders</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {copyFromOrders.map((o) => <Link key={o} className="btn2" to={PATHS.Invoice}>{o}</Link>)}
              </div>
            </div>
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>Rows, prices and tax come from the order. A row cannot take more than is still open on it.</div>
        </section>
      )}

      <section aria-label="Totals" style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
        <div className="card" style={kpiCard}><div style={kpiLabel}>Open invoices</div><div style={kpiValue}>{invoiceKpis.open}</div></div>
        <div className="card" style={kpiCard}><div style={kpiLabel}>Overdue</div><div style={{ ...kpiValue, color: 'var(--danger-ink)' }}>{invoiceKpis.overdue}</div></div>
        <div className="card" style={kpiCard}><div style={kpiLabel}>Drafts waiting approval</div><div style={kpiValue}>{invoiceKpis.drafts}</div></div>
      </section>

      <section className="card" style={{ overflow: 'hidden' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, padding: '14px 20px', borderBottom: '1px solid var(--line)', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <div role="tablist" aria-label="Status" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {TABS.map(([id, label]) => {
              const on = tab === id;
              return (
                <button key={id} type="button" role="tab" aria-selected={on} onClick={() => setTab(id)}
                  style={{ height: 36, padding: '0 14px', borderRadius: 8, border: 0, font: 'inherit', fontSize: 14, fontWeight: 600, cursor: 'pointer',
                    ...(on ? { background: 'var(--accent)', color: 'var(--on-accent)' } : { background: 'var(--line-soft)', color: 'var(--text-2)' }) }}>
                  {label} <span style={{ opacity: 0.75, fontWeight: 500 }}>{invoiceRows.filter((r) => inTab(r, id)).length}</span>
                </button>
              );
            })}
          </div>
          <div>
            <label className="lbl" htmlFor="q">Search</label>
            <input id="q" className="in" style={{ width: 240 }} placeholder="No. or customer" />
          </div>
        </div>
        <TableBox>
          <table>
            <thead>
              <tr><th>No.</th><th>Customer</th><th>Branch</th><th>Posting date</th><th>Due date</th><th className="r">Total</th><th className="r">Balance Due</th><th>Status</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const [st, tone] = STATUS[r.k];
                return (
                  <tr key={r.no}>
                    <td><Link to={PATHS.Invoice} style={{ fontWeight: 600 }}>{r.no}</Link></td>
                    <td>{r.cust}</td><td>{r.br}</td><td>{r.pd}</td>
                    <td style={r.k === 'overdue' ? { color: 'var(--danger-ink)', fontWeight: 600 } : undefined}>{r.dd}</td>
                    <td className="r">{r.tot}</td><td className="r" style={{ fontWeight: 600 }}>{r.bal}</td>
                    <td><Tag tone={tone}>{st}</Tag></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableBox>
        {rows.length === 0 && <div style={{ padding: 32, textAlign: 'center', fontSize: 14, color: 'var(--label)' }}>No invoices with this status. Try All.</div>}
      </section>
    </>
  );
}
