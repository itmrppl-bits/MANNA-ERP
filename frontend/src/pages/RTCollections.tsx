import { Link } from 'react-router-dom';
import { Async, EmptyState, PageHeader, TableBox, Tag } from '../components/ui';
import { CardHead, Workflow, type RtOrderRow } from '../components/retread';
import { daysFromToday, fmtDate } from '../format';
import { useApi } from '../hooks';
import { PATHS, rtCollect, rtOrder } from '../paths';
import { useSession } from '../session';

/** Orders whose tyres still have to come in, and the collection slips already written. */
export default function RTCollections() {
  const session = useSession();
  const list = useApi<{ rows: RtOrderRow[] }>('/retread/orders');

  return (
    <>
      <PageHeader
        title="Collection"
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Retreading' }, { label: 'Collection · tyres picked up or brought in' }]}
        actions={session.can('rt', 'Add') ? <Link className="btn" to={PATHS.RTOrderNew}>+ Order Form</Link> : undefined}
      />
      <Workflow at="collection" />

      <Async state={list} label="Loading collections…">
        {(data) => {
          const waiting = data.rows.filter((o) => o.status !== 'Cancelled' && o.received < o.tyres && (o.status === 'Planned' || o.status === 'In production' || o.status === 'Collected'));
          const slips = data.rows.filter((o) => o.slipNo);
          return (
            <>
              <section className="card" style={{ overflow: 'hidden' }}>
                <CardHead title="Waiting to be collected" note="Open an order and tick each tyre as it comes off the vehicle" />
                {waiting.length === 0 ? (
                  <EmptyState title="Nothing to collect" text="Every order's tyres are in. New order forms appear here." />
                ) : (
                  <TableBox>
                    <table>
                      <thead><tr><th>Order</th><th>Customer</th><th>How</th><th>Promised</th><th>Tyres</th><th /></tr></thead>
                      <tbody>
                        {waiting.map((o) => {
                          const days = daysFromToday(o.promisedDate);
                          return (
                            <tr key={o.orderNo}>
                              <td><Link to={rtOrder(o.orderNo)} style={{ fontWeight: 600 }}>{o.orderNo}</Link></td>
                              <td>{o.customerName}</td>
                              <td>{o.collectBy === 'pickup' ? 'We pick up' : 'Customer brings tyres'}</td>
                              <td style={days < 0 ? { color: '#B91C1C', fontWeight: 600 } : undefined}>{fmtDate(o.promisedDate)}{days < 0 ? ' · late' : ''}</td>
                              <td>{o.received > 0 ? <><b>{o.received}</b> of {o.tyres} received</> : `${o.tyres} to receive`}</td>
                              <td style={{ textAlign: 'right' }}><Link className="btn2" style={{ height: 32, fontSize: 13 }} to={rtCollect(o.orderNo)}>{o.received > 0 ? 'Receive the rest' : 'Receive tyres'}</Link></td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </TableBox>
                )}
              </section>

              <section className="card" style={{ overflow: 'hidden' }}>
                <CardHead title="Collection slips" note="The customer keeps one copy; it is matched at delivery" />
                {slips.length === 0 ? (
                  <EmptyState title="No collection slips yet" text="A slip is written the first time tyres of an order are received." />
                ) : (
                  <TableBox>
                    <table>
                      <thead><tr><th>Slip</th><th>Order</th><th>Customer</th><th>Tyres received</th><th>Order status</th></tr></thead>
                      <tbody>
                        {slips.map((o) => (
                          <tr key={o.orderNo}>
                            <td><Link to={rtCollect(o.orderNo)} style={{ fontWeight: 600 }}>{o.slipNo}</Link></td>
                            <td><Link to={rtOrder(o.orderNo)}>{o.orderNo}</Link></td>
                            <td>{o.customerName}</td>
                            <td>{o.received} of {o.tyres}</td>
                            <td><Tag tone={o.status === 'Invoiced' || o.status === 'Delivered' ? 'green' : 'blue'}>{o.status}</Tag></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </TableBox>
                )}
              </section>
            </>
          );
        }}
      </Async>
    </>
  );
}
