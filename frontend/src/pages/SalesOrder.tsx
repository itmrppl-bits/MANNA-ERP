import { useState } from 'react';
import { Link } from 'react-router-dom';
import { SumRow, TotalRow } from '../components/sales-core';
import { Banner, FieldGrid, fieldLabel, PageHeader, TableBox, Tabs, Tag } from '../components/ui';
import { approvalWarning, newOrderAccounting, newOrderFooter, newOrderHeader, newOrderLines, newOrderLogistics } from '../data/salesOrder';
import { PATHS } from '../paths';

type Section = 'contents' | 'logistics' | 'accounting';

const faint = { color: 'var(--faint)' };

export default function SalesOrder() {
  const [tab, setTab] = useState<Section>('contents');
  const h = newOrderHeader;
  const f = newOrderFooter;

  return (
    <>
      <PageHeader
        title="Sales Order"
        crumbs={[{ label: 'Home' }, { label: 'Sales – A/R' }, { label: 'Sales Orders', to: PATHS.SalesOrders }, { label: 'Add' }]}
        actions={<>
          <button className="btn2" type="button" disabled style={{ opacity: 0.5 }}>Copy To A/R Invoice</button>
          <button className="btn2" type="button">Print / PDF</button>
        </>}
      />

      <Banner tone="warn">
        <b>Approval needed – {approvalWarning.template}.</b> {approvalWarning.text}
      </Banner>

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
        <FieldGrid style={{ flex: '1 1 420px' }}>
          <label htmlFor="cc" style={fieldLabel}>Customer</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <input id="cc" className="in" style={{ height: 32 }} defaultValue={h.customerCode} />
            <Link className="tb" to={PATHS.Customers} aria-label="Open customer" style={{ width: 36, height: 32, border: '1px solid var(--field-edge)', flex: 'none' }}>→</Link>
          </div>
          <span style={fieldLabel}>Name</span><span style={{ fontWeight: 600 }}>{h.customerName}</span>
          <span style={fieldLabel}>Balance / Credit limit</span><span><b style={{ color: 'var(--danger-ink)' }}>{h.balance}</b> / {h.creditLimit}</span>
          <label htmlFor="ref" style={fieldLabel}>Customer Ref. No.</label><input id="ref" className="in" style={{ height: 32 }} defaultValue={h.customerRef} />
          <label htmlFor="br" style={fieldLabel}>Branch</label>
          <select id="br" className="in" style={{ height: 32 }}>{h.branches.map((b) => <option key={b}>{b}</option>)}</select>
        </FieldGrid>
        <FieldGrid style={{ flex: '1 1 360px' }}>
          <span style={fieldLabel}>No.</span>
          <div style={{ display: 'flex', gap: 8 }}>
            <select className="in" style={{ height: 32, width: 150 }} aria-label="Series"><option>{h.series}</option></select>
            <input className="in" style={{ height: 32 }} defaultValue={h.number} aria-label="Number" readOnly />
          </div>
          <span style={fieldLabel}>Status</span><span><Tag tone="blue">Open</Tag></span>
          <label htmlFor="pd" style={fieldLabel}>Posting Date</label><input id="pd" className="in" style={{ height: 32 }} type="date" defaultValue={h.postingDate} />
          <label htmlFor="dd" style={fieldLabel}>Delivery Date</label><input id="dd" className="in" style={{ height: 32 }} type="date" defaultValue={h.deliveryDate} />
          <label htmlFor="docd" style={fieldLabel}>Document Date</label><input id="docd" className="in" style={{ height: 32 }} type="date" defaultValue={h.documentDate} />
        </FieldGrid>
      </section>

      <section className="card" style={{ overflow: 'hidden' }}>
        <Tabs label="Sales order sections" value={tab} onChange={setTab}
          tabs={[['contents', 'Contents'], ['logistics', 'Logistics'], ['accounting', 'Accounting']]} />

        {tab === 'contents' && (
          <>
            <TableBox>
              <table style={{ fontSize: 13 }}>
                <thead><tr><th>#</th><th>Item No.</th><th>Description</th><th className="r">Quantity</th><th>UoM</th><th className="r">Unit Price</th><th className="r">Disc. %</th><th>Tax Code</th><th className="r">Gross Price</th><th className="r">Total</th><th>Warehouse</th><th>Free Text</th></tr></thead>
                <tbody>
                  {newOrderLines.map((l, i) => {
                    const n = i + 1;
                    return (
                      <tr key={n} style={l.quantityError ? { background: '#FEF2F2' } : undefined}>
                        <td>{n}</td>
                        <td><input className="in" style={{ height: 34, width: 110 }} defaultValue={l.item} aria-label={`Row ${n} item`} /></td>
                        <td>{l.description}</td>
                        <td className="r">
                          <input className="in" style={{ height: 34, width: 80, textAlign: 'right', ...(l.quantityError ? { borderColor: 'var(--danger)' } : {}) }}
                            defaultValue={l.quantity} aria-label={`Row ${n} quantity`} aria-invalid={l.quantityError ? true : undefined} />
                          {l.quantityError && (
                            <div style={{ fontSize: 11, color: '#B91C1C', fontWeight: 600, marginTop: 3, whiteSpace: 'normal', maxWidth: 120, marginLeft: 'auto' }}>{l.quantityError}</div>
                          )}
                        </td>
                        <td>{l.uom}</td><td className="r">{l.unitPrice}</td><td className="r">{l.discount}</td><td>{l.taxCode}</td>
                        <td className="r">{l.grossPrice}</td><td className="r">{l.total}</td><td>{l.warehouse}</td>
                        <td style={l.freeText ? undefined : faint}>{l.freeText ?? '–'}</td>
                      </tr>
                    );
                  })}
                  <tr>
                    <td style={faint}>{newOrderLines.length + 1}</td>
                    <td><input className="in" style={{ height: 34, width: 110 }} placeholder="Item No." aria-label="New row item" /></td>
                    <td colSpan={10} style={faint}>A new empty row appears as you fill the last one</td>
                  </tr>
                </tbody>
              </table>
            </TableBox>
            <div style={{ padding: '10px 20px', fontSize: 12, color: 'var(--muted)' }}>Price from the customer's price list · Tax CGST+SGST (customer in Kerala) · Warehouse from the branch</div>
          </>
        )}

        {tab === 'logistics' && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px 20px', padding: '20px 24px' }}>
            <div style={{ flex: '1 1 240px' }}><label className="lbl" htmlFor="dt">Dispatch Through</label><input id="dt" className="in" defaultValue={newOrderLogistics.dispatchThrough} /></div>
            <div style={{ flex: '1 1 240px' }}><label className="lbl" htmlFor="dst">Destination</label><input id="dst" className="in" defaultValue={newOrderLogistics.destination} /></div>
            <div style={{ flex: '1 1 200px' }}><label className="lbl" htmlFor="vn">Vehicle No.</label><input id="vn" className="in" defaultValue={newOrderLogistics.vehicleNo} /></div>
          </div>
        )}

        {tab === 'accounting' && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px 20px', padding: '20px 24px' }}>
            <div style={{ flex: '1 1 220px' }}><label className="lbl" htmlFor="pt">Payment Terms</label><select id="pt" className="in"><option>{newOrderAccounting.paymentTerms}</option></select></div>
            <div style={{ flex: '1 1 160px' }}>
              <label className="lbl" htmlFor="ap">Approval</label>
              <select id="ap" className="in"><option>No</option><option>Yes</option></select>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>Yes sends it for approval (SO-CrDays_Exceed)</div>
            </div>
            <div style={{ flex: '2 1 300px' }}><label className="lbl" htmlFor="jr">Journal Remark</label><input id="jr" className="in" defaultValue={newOrderAccounting.journalRemark} /></div>
            <div style={{ flex: '1 1 180px' }}>
              <span className="lbl">Gross Profit</span>
              <div style={{ height: 40, display: 'flex', alignItems: 'center', fontWeight: 700, color: '#166534' }}>{newOrderAccounting.grossProfit}</div>
            </div>
          </div>
        )}
      </section>

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
        <div style={{ flex: '1 1 420px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
            <div style={{ flex: '1 1 180px' }}><label className="lbl" htmlFor="se">Sales Employee</label><select id="se" className="in"><option>{f.salesEmployee}</option></select></div>
            <div style={{ flex: '1 1 180px' }}><label className="lbl" htmlFor="ow">Owner</label><select id="ow" className="in"><option>{f.owner}</option></select></div>
          </div>
          <div><label className="lbl" htmlFor="rm">Remarks</label><textarea id="rm" className="in" style={{ height: 72, padding: '10px 12px', resize: 'vertical' }} defaultValue={f.remarks} /></div>
        </div>
        <div style={{ flex: '1 1 320px', display: 'flex', flexDirection: 'column', gap: 9, fontSize: 14 }}>
          <SumRow label="Total Before Discount" value={f.totalBeforeDiscount} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <label htmlFor="dp" style={{ color: 'var(--label)' }}>Discount %</label>
            <input id="dp" className="in" style={{ width: 90, height: 32, textAlign: 'right' }} defaultValue={f.discountPct} />
          </div>
          <SumRow label="Rounding" value={f.rounding} />
          <SumRow label="Tax (CGST 9% + SGST 9%)" value={f.tax} />
          <TotalRow value={f.total} style={{ marginTop: 2 }} />
        </div>
      </section>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 10 }}>
          <Link className="btn" to={PATHS.Approvals}>Add (send for approval)</Link>
          <Link className="btn2" to={PATHS.SalesOrders}>Cancel</Link>
        </div>
        <div style={{ fontSize: 13, color: 'var(--muted)', alignSelf: 'center' }}>Checked on Add: active customer · delivery date not before posting date · at least one row · quantity above 0 · valid warehouse and tax code</div>
      </div>
    </>
  );
}
