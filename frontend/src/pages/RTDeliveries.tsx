import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, errorText } from '../api';
import { Async, EmptyState, PageHeader, TableBox, Tag, useToast } from '../components/ui';
import { CardHead, Workflow, type RtDelivery } from '../components/retread';
import { daysFromToday, fmtDate } from '../format';
import { useApi } from '../hooks';
import { rtDelivery, rtInvoice, rtOrder } from '../paths';
import { useSession } from '../session';

interface Ready { orderNo: string; customerName: string; promisedDate: string; ready: number; rejected: number; inShop: number }
interface Row { deliveryNo: string; orderNo: string; customerName: string; date: string; status: string; invoiceNo?: string; tyres: number; loaded: number; rejected: number }

/** Orders with tyres ready to go back, and the delivery forms already made. */
export default function RTDeliveries() {
  const session = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const state = useApi<{ ready: Ready[]; rows: Row[] }>('/retread/deliveries');
  const [busy, setBusy] = useState<string | null>(null);

  async function make(orderNo: string) {
    if (busy) return;
    setBusy(orderNo);
    try {
      const res = await api.post<{ delivery: RtDelivery }>('/retread/deliveries', { orderNo });
      toast.ok(`Delivery form ${res.delivery.deliveryNo} made. Tick each tyre as it is loaded.`);
      navigate(rtDelivery(res.delivery.deliveryNo));
    } catch (e) {
      toast.fail(errorText(e));
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader title="Deliveries" crumbs={[{ label: 'Home', to: '/' }, { label: 'Retreading' }, { label: 'Deliveries · tyres going back to the customer' }]} />
      <Workflow at="delivery" />

      <Async state={state} label="Loading deliveries…">
        {(data) => (
          <>
            <section className="card" style={{ overflow: 'hidden' }}>
              <CardHead title="Ready to go back" note="Cured and rejected tyres that are not on a delivery form yet" />
              {data.ready.length === 0 ? (
                <EmptyState title="Nothing is waiting" text="Tyres appear here when a curing batch is finished, or when a tyre is rejected at inspection." />
              ) : (
                <TableBox>
                  <table>
                    <thead><tr><th>Order</th><th>Customer</th><th>Promised</th><th>Ready</th><th>Rejected</th><th>Still in the shop</th><th /></tr></thead>
                    <tbody>
                      {data.ready.map((o) => {
                        const days = daysFromToday(o.promisedDate);
                        return (
                          <tr key={o.orderNo}>
                            <td><Link to={rtOrder(o.orderNo)} style={{ fontWeight: 600 }}>{o.orderNo}</Link></td>
                            <td>{o.customerName}</td>
                            <td style={days < 0 ? { color: '#B91C1C', fontWeight: 600 } : undefined}>{fmtDate(o.promisedDate)}{days < 0 ? ' · late' : days === 0 ? ' · today' : ''}</td>
                            <td><b>{o.ready}</b></td>
                            <td>{o.rejected || '–'}</td>
                            <td>{o.inShop ? <span style={{ color: '#B45309' }}>{o.inShop} – can follow on a second form</span> : 'None'}</td>
                            <td style={{ textAlign: 'right' }}>
                              {session.can('rt', 'Add') && <button type="button" className="btn" style={{ height: 34, fontSize: 13 }} disabled={!!busy} onClick={() => make(o.orderNo)}>{busy === o.orderNo ? 'Making…' : 'Make Delivery Form'}</button>}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </TableBox>
              )}
            </section>

            <section className="card" style={{ overflow: 'hidden' }}>
              <CardHead title="Delivery forms" />
              {data.rows.length === 0 ? (
                <EmptyState title="No delivery forms yet" text="Make one from the list above when an order's tyres are ready." />
              ) : (
                <TableBox>
                  <table>
                    <thead><tr><th>Delivery</th><th>Order</th><th>Customer</th><th>Date</th><th>Tyres</th><th>Status</th><th>Invoice</th></tr></thead>
                    <tbody>
                      {data.rows.map((d) => (
                        <tr key={d.deliveryNo}>
                          <td><Link to={rtDelivery(d.deliveryNo)} style={{ fontWeight: 600 }}>{d.deliveryNo}</Link></td>
                          <td><Link to={rtOrder(d.orderNo)}>{d.orderNo}</Link></td>
                          <td>{d.customerName}</td>
                          <td>{fmtDate(d.date)}</td>
                          <td>{d.tyres}{d.rejected ? <span style={{ color: 'var(--muted)', fontSize: 12 }}> ({d.rejected} rejected)</span> : ''}</td>
                          <td>{d.status === 'Dispatched' ? <Tag tone="green">Dispatched</Tag> : <Tag tone="amber">Loading · {d.loaded} of {d.tyres}</Tag>}</td>
                          <td>{d.invoiceNo ? <Link to={rtInvoice(d.invoiceNo)}>{d.invoiceNo}</Link> : d.status === 'Dispatched' ? <span style={{ color: 'var(--muted)' }}>{d.rejected === d.tyres ? 'Nothing charged' : 'Not invoiced yet'}</span> : '–'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableBox>
              )}
            </section>
          </>
        )}
      </Async>
    </>
  );
}
