import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Async, EmptyState, Kpi, PageHeader, StatusTabs, TableBox, Tag, type TagTone } from '../components/ui';
import { Workflow } from '../components/retread';
import { fmtDate, inr } from '../format';
import { useApi } from '../hooks';
import { rtDelivery, rtInvoice, rtOrder } from '../paths';

export interface RtInvoiceRow {
  invoiceNo: string; docNum: number; customerName: string; customerCode: string; postingDate: string; dueDate: string;
  total: number; balance: number; status: string; k: 'paid' | 'part' | 'overdue' | 'unpaid' | 'cancelled'; orderNo?: string; deliveryNo?: string;
}

export const PAY_TAG: Record<RtInvoiceRow['k'], { label: string; tone: TagTone }> = {
  paid: { label: 'Paid', tone: 'green' }, part: { label: 'Part paid', tone: 'blue' }, overdue: { label: 'Overdue', tone: 'red' },
  unpaid: { label: 'Unpaid', tone: 'amber' }, cancelled: { label: 'Cancelled', tone: 'gray' },
};

type Tab = 'due' | 'paid' | 'all';

/** Invoices the retreading workflow made. Each one is also an A/R Invoice in Sales. */
export default function RTInvoices() {
  const [tab, setTab] = useState<Tab>('all');
  const list = useApi<{ rows: RtInvoiceRow[] }>('/retread/invoices');

  return (
    <>
      <PageHeader title="Retread Invoices" crumbs={[{ label: 'Home', to: '/' }, { label: 'Retreading' }, { label: 'Invoices · made when a delivery is dispatched' }]} />
      <Workflow at="invoice" />

      <Async state={list} label="Loading invoices…">
        {(data) => {
          const live = data.rows.filter((r) => r.k !== 'cancelled');
          const due = live.filter((r) => r.balance > 0);
          const overdue = due.filter((r) => r.k === 'overdue');
          const rows = tab === 'due' ? due : tab === 'paid' ? live.filter((r) => r.k === 'paid') : data.rows;
          const sum = (list: RtInvoiceRow[], f: (r: RtInvoiceRow) => number) => list.reduce((t, r) => t + f(r), 0);
          return (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
                <Kpi label="Invoiced" value={inr(sum(live, (r) => r.total))} note={`${live.length} ${live.length === 1 ? 'invoice' : 'invoices'}`} />
                <Kpi label="To collect" value={inr(sum(due, (r) => r.balance))} note={`${due.length} unpaid`} />
                <Kpi label="Overdue" value={inr(sum(overdue, (r) => r.balance))} note={overdue.length ? `${overdue.length} past the due date` : 'None'} noteColor={overdue.length ? '#B91C1C' : undefined} />
              </div>
              <section className="card" style={{ overflow: 'hidden' }}>
                <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--line)' }}>
                  <StatusTabs value={tab} onChange={setTab} tabs={[{ id: 'all', label: 'All', count: data.rows.length }, { id: 'due', label: 'Unpaid', count: due.length }, { id: 'paid', label: 'Paid', count: live.length - due.length }]} />
                </div>
                {rows.length === 0 ? (
                  <EmptyState title="No invoices here" text={tab === 'all' ? 'An invoice is made when a delivery form is dispatched.' : 'No invoices with this status.'} />
                ) : (
                  <TableBox>
                    <table>
                      <thead><tr><th>Invoice</th><th>Customer</th><th>Date</th><th>Due</th><th>Order / Delivery</th><th className="r">Total</th><th className="r">Balance</th><th>Status</th></tr></thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr key={r.invoiceNo}>
                            <td><Link to={rtInvoice(r.invoiceNo)} style={{ fontWeight: 600 }}>{r.invoiceNo}</Link><div style={{ fontSize: 12, color: 'var(--muted)' }}>A/R {r.docNum}</div></td>
                            <td>{r.customerName}</td>
                            <td>{fmtDate(r.postingDate)}</td>
                            <td style={r.k === 'overdue' ? { color: '#B91C1C', fontWeight: 600 } : undefined}>{fmtDate(r.dueDate)}</td>
                            <td>{r.orderNo ? <Link to={rtOrder(r.orderNo)}>{r.orderNo}</Link> : '–'}{r.deliveryNo && <> · <Link to={rtDelivery(r.deliveryNo)}>{r.deliveryNo}</Link></>}</td>
                            <td className="r">{inr(r.total)}</td>
                            <td className="r">{r.k === 'cancelled' ? '–' : inr(r.balance)}</td>
                            <td><Tag tone={PAY_TAG[r.k].tone}>{PAY_TAG[r.k].label}</Tag></td>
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
