import { Link, useParams } from 'react-router-dom';
import { Async, PageHeader, Tag } from '../components/ui';
import { Workflow } from '../components/retread';
import { docView } from '../docs';
import { fmtDate, inr, rupeesInWords } from '../format';
import { useApi } from '../hooks';
import { PATHS, rtCollect, rtDelivery, rtJobCard, rtOrder } from '../paths';
import { useSession } from '../session';
import { PAY_TAG, type RtInvoiceRow } from './RTInvoices';

interface Line { lineNum: number; itemCode: string; description: string; price: number; taxPct: number; lineTotal: number; jobCard?: string; serial?: string }
interface InvoiceResponse {
  invoice: {
    docNum: number; bpCode: string; bpName: string; postingDate: string; dueDate: string; paymentTerms?: string; taxType?: string; placeOfSupply?: string;
    remarks?: string; lines: Line[]; totalBeforeDiscount: number; taxAmt: number; rounding: number; total: number; paidToDate: number;
    sourceRef?: { invoiceNo?: string; orderNo?: string; deliveryNo?: string; collectionNo?: string };
  };
  summary: RtInvoiceRow;
  company: { name: string; address: string; gstin: string; state: string };
  sac: Record<string, string>;
  customer: { code: string; name: string; address?: string; gstin?: string; phone?: string; terms?: string } | null;
}

/** every amount on a tax invoice shows paise */
const inr2 = (n: number) => inr(n, 2);
const money = (n: number) => inr2(n).replace('₹', '');
/** company details still holding the [PLACEHOLDER] from .env.example count as not filled in */
const filled = (v: string | undefined) => (v && !/^\[.*\]$/.test(v.trim()) ? v : '');
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** The printable tax invoice for one retread delivery. Rejected tyres are listed at zero. */
export default function RTInvoice() {
  const { invoiceNo } = useParams();
  const session = useSession();
  const state = useApi<InvoiceResponse>(`/retread/invoices/${invoiceNo}`);

  return (
    <Async state={state} label={`Opening invoice ${invoiceNo}…`}>
      {(d) => {
        const { invoice: inv, summary: s, company, customer } = d;
        const ref = inv.sourceRef ?? {};
        const igst = inv.taxType === 'IGST';
        const pct = inv.lines.find((l) => l.price > 0)?.taxPct ?? 18;
        const half = pct / 2;
        const rows = inv.lines.map((l) => {
          const tax = round2(l.lineTotal * l.taxPct / 100);
          return { ...l, tax, half: round2(tax / 2), total: round2(l.lineTotal + tax), rejected: l.price === 0 };
        });
        const taxable = round2(rows.reduce((t, r) => t + r.lineTotal, 0));
        const canPay = s.k !== 'cancelled' && s.balance > 0 && session.can('pay', 'Add');
        const phone = (customer?.phone || '').replace(/\D/g, '');
        const waText = `${company.name}: invoice ${s.invoiceNo} dated ${fmtDate(inv.postingDate)} for ${inr2(inv.total)}${s.balance > 0 ? `, due ${fmtDate(inv.dueDate)}` : ' – paid, thank you'}.`;
        const waLink = `https://wa.me/${phone.length === 10 ? `91${phone}` : phone}?text=${encodeURIComponent(waText)}`;

        return (
          <>
            <PageHeader
              title={`Invoice ${s.invoiceNo}`}
              tag={<Tag tone={PAY_TAG[s.k].tone}>{PAY_TAG[s.k].label}</Tag>}
              crumbs={[{ label: 'Home', to: '/' }, { label: 'Retreading' }, { label: 'Invoices', to: PATHS.RTInvoices }, { label: ref.deliveryNo ? `${s.invoiceNo} · from Delivery ${ref.deliveryNo}` : s.invoiceNo }]}
              actions={<>
                <button className="btn2" type="button" onClick={() => window.print()}>Print Invoice</button>
                <a className="btn2" href={waLink} target="_blank" rel="noreferrer">Send on WhatsApp</a>
                {session.can('inv', 'View') && <Link className="btn2" to={docView('arInvoice', inv.docNum)}>A/R Invoice {inv.docNum}</Link>}
                {canPay && <Link className="btn" to={`${PATHS.Payment}?bp=${encodeURIComponent(inv.bpCode)}&doc=arInvoice:${inv.docNum}`}>Incoming Payment</Link>}
              </>}
            />
            <Workflow at="invoice" />

            <article className="card" style={{ maxWidth: 980, width: '100%', margin: '0 auto', padding: '32px 36px', display: 'flex', flexDirection: 'column', gap: 22, boxSizing: 'border-box' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 20 }}>
                <div>
                  <div style={{ fontSize: 22, fontWeight: 700 }}>{company.name}</div>
                  <div style={{ fontSize: 13, color: 'var(--label)', lineHeight: 1.6, marginTop: 4 }}>
                    {filled(company.address) || <span className="no-print" style={{ color: '#B45309' }}>Address not set – fill COMPANY_ADDRESS in backend/.env</span>}<br />
                    GSTIN: {filled(company.gstin) || <span className="no-print" style={{ color: '#B45309' }}>not set – fill COMPANY_GSTIN in backend/.env</span>}{company.state ? ` · ${company.state}` : ''}
                  </div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 18, fontWeight: 700 }}>TAX INVOICE</div>
                  <div style={{ fontSize: 13, color: 'var(--label)', lineHeight: 1.7, marginTop: 4 }}>
                    No. <b style={{ color: 'var(--ink)' }}>{s.invoiceNo}</b> · {fmtDate(inv.postingDate)}<br />
                    Due {fmtDate(inv.dueDate)}{inv.paymentTerms ? ` (${inv.paymentTerms})` : ''}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, fontSize: 13, color: 'var(--label)', lineHeight: 1.6 }}>
                <div style={{ flex: '1 1 260px' }}>
                  <div className="lbl">Bill to</div>
                  <b style={{ color: 'var(--ink)', fontSize: 15 }}>{inv.bpName}</b><br />
                  {customer?.address || '–'}<br />
                  {customer?.gstin ? `GSTIN ${customer.gstin}` : 'GSTIN not registered'}{inv.placeOfSupply ? ` · Place of supply: ${inv.placeOfSupply}` : ''}
                </div>
                <div style={{ flex: '1 1 220px' }}>
                  <div className="lbl">References</div>
                  {ref.orderNo && <>Order <Link to={rtOrder(ref.orderNo)}>{ref.orderNo}</Link></>}
                  {ref.orderNo && ref.collectionNo && <> · Collection <Link to={rtCollect(ref.orderNo)}>{ref.collectionNo}</Link></>}
                  {ref.deliveryNo && <><br />Delivery Form <Link to={rtDelivery(ref.deliveryNo)}>{ref.deliveryNo}</Link></>}
                </div>
              </div>

              <div style={{ overflowX: 'auto', border: '1px solid var(--line)', borderRadius: 10 }}>
                <table style={{ fontSize: 13 }}>
                  <thead>
                    <tr>
                      <th>#</th><th>Service</th><th>Job Card</th><th>Tyre serial</th><th>SAC</th><th className="r">Taxable</th>
                      {igst ? <th className="r">IGST {pct}%</th> : <><th className="r">CGST {half}%</th><th className="r">SGST {half}%</th></>}
                      <th className="r">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.lineNum} style={r.rejected ? { color: 'var(--muted)' } : undefined}>
                        <td>{r.lineNum}</td>
                        <td style={{ whiteSpace: 'normal', fontWeight: r.rejected ? 400 : 600 }}>{r.description}</td>
                        <td>{r.jobCard ? <Link to={rtJobCard(r.jobCard)}>{r.jobCard}</Link> : '–'}</td>
                        <td>{r.serial || '–'}</td>
                        <td>{r.rejected ? '–' : d.sac[r.itemCode] || '–'}</td>
                        <td className="r">{money(r.lineTotal)}</td>
                        {igst ? <td className="r">{money(r.tax)}</td> : <><td className="r">{money(r.half)}</td><td className="r">{money(round2(r.tax - r.half))}</td></>}
                        <td className="r">{money(r.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ fontWeight: 700, background: 'var(--th-bg)' }}>
                      <td /><td>Total</td><td /><td /><td />
                      <td className="r">{money(taxable)}</td>
                      {igst ? <td className="r">{money(inv.taxAmt)}</td> : <><td className="r">{money(round2(inv.taxAmt / 2))}</td><td className="r">{money(round2(inv.taxAmt - round2(inv.taxAmt / 2)))}</td></>}
                      <td className="r">{money(round2(taxable + inv.taxAmt))}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
                <div style={{ flex: '1 1 340px', fontSize: 13, color: 'var(--label)', lineHeight: 1.6 }}>
                  <div className="lbl">Amount in words</div>
                  <b style={{ color: 'var(--ink)' }}>{rupeesInWords(inv.total)}</b>
                  {inv.remarks && <div style={{ marginTop: 12 }}>{inv.remarks}</div>}
                </div>
                <div style={{ flex: '1 1 280px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--label)' }}>Taxable value</span><span className="r">{inr2(taxable)}</span></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--label)' }}>{igst ? 'IGST' : 'CGST + SGST'}</span><span className="r">{inr2(inv.taxAmt)}</span></div>
                  {inv.rounding !== 0 && <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--label)' }}>Rounding</span><span className="r">{inr2(inv.rounding)}</span></div>}
                  <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '2px solid var(--ink)', paddingTop: 10, fontSize: 18, fontWeight: 700 }}><span>Invoice total</span><span className="r">{inr2(inv.total)}</span></div>
                  {inv.paidToDate > 0 && (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--label)' }}>Paid</span><span className="r">{inr2(inv.paidToDate)}</span></div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}><span>Balance due</span><span className="r">{inr2(s.balance)}</span></div>
                    </>
                  )}
                </div>
              </div>
            </article>
          </>
        );
      }}
    </Async>
  );
}
