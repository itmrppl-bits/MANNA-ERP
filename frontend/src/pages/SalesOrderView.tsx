import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { SumRow, TotalRow } from '../components/sales-core';
import { FieldGrid, fieldLabel, TableBox, Tabs, Tag } from '../components/ui';
import { orderView, orderViewLines, orderViewRelated } from '../data/salesOrderView';
import { PATHS } from '../paths';

type Section = 'contents' | 'related';

const offBtn = { opacity: 0.45, cursor: 'not-allowed' };

export default function SalesOrderView() {
  const { docNum = '' } = useParams<{ docNum: string }>();
  const [tab, setTab] = useState<Section>('contents');
  const [closing, setClosing] = useState(false);
  const [closed, setClosed] = useState(false);
  const o = orderView;
  const blockedTitle = 'An invoice was made from it';

  return (
    <>
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700 }}>Sales Order {docNum}</h1>
            <Tag tone={o.statusTone}>{o.status}</Tag>
          </div>
          <div className="crumb">Home / Sales – A/R / <Link to={PATHS.SalesOrders}>Sales Orders</Link> / {docNum}</div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button className="btn2" type="button" disabled style={offBtn} title={blockedTitle}>Update</button>
          <button className="btn2" type="button" disabled style={offBtn} title={blockedTitle}>Cancel Sales Order</button>
          <button className="btn2" type="button" onClick={() => { setClosing(true); setClosed(false); }}>Close</button>
          <button className="btn2" type="button">Print / PDF</button>
          <Link className="btn" to={PATHS.Invoice}>Copy To A/R Invoice</Link>
        </div>
      </header>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', background: 'var(--line-soft)', borderRadius: 10, padding: '12px 16px', fontSize: 13, color: 'var(--text-2)' }}>
        Update and Cancel are off because invoice {o.blockingInvoice} was made from this order. Close stops further invoicing and releases committed stock.
      </div>

      {closing && (
        <div role="alertdialog" aria-label="Close this order" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between', background: '#FFF7ED', border: '1px solid #FDBA74', borderRadius: 10, padding: '14px 18px' }}>
          <div style={{ fontSize: 14, color: '#7C2D12' }}><b>Close Sales Order {docNum}?</b> {o.openSummary}</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn" onClick={() => { setClosing(false); setClosed(true); }}>Yes, close</button>
            <button type="button" className="btn2" onClick={() => setClosing(false)}>Keep open</button>
          </div>
        </div>
      )}
      {closed && (
        <div role="status" style={{ background: 'var(--accent-soft)', border: '1px solid var(--accent-soft-edge)', borderRadius: 10, padding: '12px 16px', fontSize: 14, color: '#14532D', fontWeight: 600 }}>
          Sales Order {docNum} closed. Committed stock released.
        </div>
      )}

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
        <FieldGrid style={{ flex: '1 1 420px', gap: '12px 14px', alignItems: 'normal' }}>
          <span style={fieldLabel}>Customer</span><Link to={PATHS.Customers} style={{ fontWeight: 600 }}>{o.customerCode} – {o.customerName}</Link>
          <span style={fieldLabel}>Balance / Credit limit</span><span>{o.balance} / {o.creditLimit}</span>
          <span style={fieldLabel}>Customer Ref. No.</span><span>{o.customerRef}</span>
          <span style={fieldLabel}>Branch</span><span>{o.branch}</span>
        </FieldGrid>
        <FieldGrid style={{ flex: '1 1 360px', gap: '12px 14px', alignItems: 'normal' }}>
          <span style={fieldLabel}>No.</span><span>{o.series} · {docNum}</span>
          <span style={fieldLabel}>Posting Date</span><span>{o.postingDate}</span>
          <span style={fieldLabel}>Delivery Date</span><span>{o.deliveryDate}</span>
          <span style={fieldLabel}>Sales Employee</span><span>{o.salesEmployee}</span>
        </FieldGrid>
      </section>

      <section className="card" style={{ overflow: 'hidden' }}>
        <Tabs label="Order sections" value={tab} onChange={setTab} tabs={[['contents', 'Contents'], ['related', 'Related Documents']]} />
        {tab === 'contents' && (
          <TableBox>
            <table>
              <thead><tr><th>#</th><th>Item No.</th><th>Description</th><th className="r">Quantity</th><th className="r">Open Qty</th><th>UoM</th><th className="r">Unit Price</th><th>Tax Code</th><th className="r">Total</th><th>Warehouse</th></tr></thead>
              <tbody>
                {orderViewLines.map((l, i) => (
                  <tr key={l.item}>
                    <td>{i + 1}</td><td>{l.item}</td><td style={{ fontWeight: 600 }}>{l.description}</td>
                    <td className="r">{l.quantity}</td>
                    <td className="r" style={l.openQty > 0 ? { fontWeight: 700, color: '#92400E' } : { color: '#166534', fontWeight: 600 }}>{l.openQty}</td>
                    <td>{l.uom}</td><td className="r">{l.unitPrice}</td><td>{l.taxCode}</td><td className="r">{l.total}</td><td>{l.warehouse}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableBox>
        )}
        {tab === 'related' && (
          <TableBox>
            <table>
              <thead><tr><th>Document</th><th>Posting date</th><th className="r">Total</th><th className="r">Balance Due</th><th>Status</th></tr></thead>
              <tbody>
                {orderViewRelated.map((d) => (
                  <tr key={d.doc}>
                    <td><Link to={PATHS.Invoice} style={{ fontWeight: 600 }}>{d.doc}</Link></td>
                    <td>{d.postingDate}</td><td className="r">{d.total}</td><td className="r">{d.balanceDue}</td>
                    <td><Tag tone={d.tone}>{d.status}</Tag></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableBox>
        )}
      </section>

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
        <div style={{ flex: '1 1 400px', fontSize: 14, color: 'var(--text-2)', lineHeight: 1.6 }}><div className="lbl">Remarks</div>{o.remarks}</div>
        <div style={{ flex: '1 1 320px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14 }}>
          <SumRow label="Total Before Discount" value={o.totalBeforeDiscount} />
          <SumRow label="Tax (CGST 9% + SGST 9%)" value={o.tax} />
          <TotalRow value={o.total} />
          <div style={{ display: 'flex', justifyContent: 'space-between', color: '#92400E', fontWeight: 600 }}><span>Still to invoice</span><span className="r">{o.stillToInvoice}</span></div>
        </div>
      </section>
    </>
  );
}
