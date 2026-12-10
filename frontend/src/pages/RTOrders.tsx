import { useState } from 'react';
import { Link } from 'react-router-dom';
import { query } from '../api';
import { Async, EmptyState, PageHeader, StatusTabs, TableBox } from '../components/ui';
import { OrderTag, Workflow, type RtOrderRow } from '../components/retread';
import { fmtDate, inr } from '../format';
import { useApi, useDebounced } from '../hooks';
import { PATHS, rtCollect, rtOrder } from '../paths';
import { useSession } from '../session';

type Tab = 'Planned' | 'In production' | 'Invoiced' | 'Cancelled' | 'all';

/** Retread order forms: one per customer visit, one line per tyre. */
export default function RTOrders() {
  const session = useSession();
  const [tab, setTab] = useState<Tab>('all');
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const list = useApi<{ rows: RtOrderRow[] }>(`/retread/orders${query({ status: tab, q })}`);

  return (
    <>
      <PageHeader
        title="Order Forms"
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Retreading' }, { label: 'Orders · one line per tyre' }]}
        actions={session.can('rt', 'Add') ? <Link className="btn" to={PATHS.RTOrderNew}>+ Order Form</Link> : undefined}
      />
      <Workflow at="order" />

      <section className="card" style={{ overflow: 'hidden' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, padding: '16px 20px', borderBottom: '1px solid var(--line)', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <StatusTabs value={tab} onChange={setTab} tabs={[
            { id: 'all', label: 'All' }, { id: 'Planned', label: 'To collect' }, { id: 'In production', label: 'In production' },
            { id: 'Invoiced', label: 'Invoiced' }, { id: 'Cancelled', label: 'Cancelled' },
          ]} />
          <div><label className="lbl" htmlFor="q">Search</label><input id="q" className="in" style={{ width: 250 }} placeholder="Order, customer or tyre serial" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        </div>
        <Async state={list} label="Loading orders…" bare rows={5}>
          {(data) => (data.rows.length === 0 ? (
            <EmptyState
              title="No orders here"
              text={q ? 'Nothing matches the search. Clear it, or look under All.' : tab === 'all' ? 'Add the first order form when a customer asks for retreading.' : 'No orders with this status right now.'}
              action={tab !== 'all' ? <button type="button" className="btn2" onClick={() => setTab('all')}>Show all</button> : undefined}
            />
          ) : (
            <TableBox>
              <table>
                <thead><tr><th>Order</th><th>Customer</th><th>Order date</th><th>Promised</th><th>Tyres</th><th>Collection</th><th className="r">Value</th><th>Status</th></tr></thead>
                <tbody>
                  {data.rows.map((o) => (
                    <tr key={o.orderNo}>
                      <td><Link to={rtOrder(o.orderNo)} style={{ fontWeight: 600 }}>{o.orderNo}</Link></td>
                      <td><div style={{ fontWeight: 600 }}>{o.customerName}</div><div style={{ fontSize: 12, color: 'var(--muted)' }}>{o.customerCode} · {o.branch}</div></td>
                      <td>{fmtDate(o.orderDate)}</td>
                      <td>{fmtDate(o.promisedDate)}</td>
                      <td>{o.tyres} <span style={{ color: 'var(--muted)', fontSize: 12 }}>({o.cold} cold, {o.tyres - o.cold} hot)</span></td>
                      <td>
                        {o.status === 'Cancelled' ? '–' : o.slipNo
                          ? <Link to={rtCollect(o.orderNo)}>{o.slipNo}</Link>
                          : <Link to={rtCollect(o.orderNo)}>{o.collectBy === 'pickup' ? 'Pick up' : 'Customer brings'}</Link>}
                        {o.slipNo && o.received < o.tyres && <span style={{ fontSize: 12, color: '#B45309', marginLeft: 6 }}>{o.received} of {o.tyres}</span>}
                      </td>
                      <td className="r">{inr(o.value)}</td>
                      <td><OrderTag status={o.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableBox>
          ))}
        </Async>
      </section>
    </>
  );
}
