import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader, TableBox, Tag } from '../components/ui';
import { salesOrders, salesOrderStatus, type SalesOrderStatus } from '../data/salesOrders';
import { PATHS } from '../paths';

type StatusTab = SalesOrderStatus | 'all';

const TABS: [StatusTab, string][] = [['open', 'Open'], ['closed', 'Closed'], ['cancelled', 'Cancelled'], ['draft', 'Drafts'], ['all', 'All']];

export default function SalesOrders() {
  const [tab, setTab] = useState<StatusTab>('open');
  const rows = salesOrders.filter((r) => tab === 'all' || r.status === tab);

  return (
    <>
      <PageHeader
        title="Sales Orders"
        crumbs={[{ label: 'Home' }, { label: 'Sales – A/R' }, { label: 'Sales Orders' }]}
        actions={<>
          <button className="btn2" type="button">Excel</button>
          <button className="btn2" type="button">PDF</button>
          <Link className="btn" to={PATHS.SalesOrder}>+ Add Sales Order</Link>
        </>}
      />

      <section className="card" style={{ overflow: 'hidden' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, padding: '16px 20px', borderBottom: '1px solid var(--line)', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <div role="tablist" aria-label="Status" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {TABS.map(([id, label]) => {
              const on = tab === id;
              const n = id === 'all' ? salesOrders.length : salesOrders.filter((r) => r.status === id).length;
              return (
                <button key={id} type="button" role="tab" aria-selected={on} onClick={() => setTab(id)}
                  style={{ height: 36, padding: '0 14px', borderRadius: 8, border: 0, font: 'inherit', fontSize: 14, fontWeight: 600, cursor: 'pointer',
                    ...(on ? { background: 'var(--accent)', color: 'var(--on-accent)' } : { background: 'var(--line-soft)', color: 'var(--text-2)' }) }}>
                  {label} <span style={{ opacity: 0.75, fontWeight: 500 }}>{n}</span>
                </button>
              );
            })}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
            <div><label className="lbl" htmlFor="q">Search</label><input id="q" className="in" style={{ width: 230 }} placeholder="No., customer or ref." /></div>
            <div><label className="lbl" htmlFor="d1">From</label><input id="d1" className="in" type="date" style={{ width: 160 }} defaultValue="2026-11-01" /></div>
            <div><label className="lbl" htmlFor="d2">To</label><input id="d2" className="in" type="date" style={{ width: 160 }} defaultValue="2026-12-08" /></div>
          </div>
        </div>

        <TableBox>
          <table>
            <thead><tr><th>No. ↓</th><th>Customer</th><th>Branch</th><th>Posting date</th><th>Delivery date</th><th className="r">Total</th><th className="r">Open to invoice</th><th>Status</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const st = salesOrderStatus[r.status];
                return (
                  <tr key={r.no}>
                    <td><Link to={`${PATHS.SalesOrders}/${r.no}`} style={{ fontWeight: 600 }}>{r.no}</Link></td>
                    <td><div style={{ fontWeight: 600 }}>{r.customer}</div><div style={{ fontSize: 12, color: 'var(--muted)' }}>{r.code}</div></td>
                    <td>{r.branch}</td><td>{r.postingDate}</td><td>{r.deliveryDate}</td>
                    <td className="r">{r.total}</td><td className="r">{r.openToInvoice}</td>
                    <td><Tag tone={st.tone}>{st.label}</Tag></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableBox>
        {rows.length === 0 && (
          <div style={{ padding: 36, textAlign: 'center', fontSize: 14, color: 'var(--label)' }}>No sales orders match. Try another status or a wider date range.</div>
        )}

        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '12px 20px', fontSize: 13, color: 'var(--label)' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>Rows per page
            <select className="in" style={{ width: 80, height: 34 }}><option>20</option><option>50</option><option>100</option></select>
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span>Showing {rows.length}</span>
            <button className="btn2" type="button" style={{ height: 34 }} aria-label="Previous page">‹</button>
            <button className="btn2" type="button" style={{ height: 34 }} aria-label="Next page">›</button>
          </div>
        </div>
      </section>
    </>
  );
}
