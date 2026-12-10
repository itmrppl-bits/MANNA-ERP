import { Link } from 'react-router-dom';
import { DocFields, DocFooter, DocHeader, LinesCard } from '../components/ap-docs';
import { openVendorInvoices, outgoingPayment as d } from '../data/outgoingPayment';

export default function OutgoingPayment() {
  return (
    <>
      <DocHeader
        title="Outgoing Payment – Add"
        status={{ text: 'Draft', style: { background: 'var(--line-soft)', color: 'var(--text-2)' } }}
        crumb="Home / Banking / Outgoing Payments"
        sapRef="SAP OVPM · object 46"
        actions={<>
          <button className="btn2" type="button">PDF</button>
          <button className="btn" type="button">Add payment</button>
        </>}
      />
      <DocFields left={d.left} right={d.right} />
      <LinesCard title="Open vendor invoices" note="Tick to pay all of it, or type a smaller amount">
        <table>
          <thead>
            <tr><th scope="col">Pay</th><th scope="col">A/P Invoice</th><th scope="col">Vendor ref.</th><th scope="col">Due date</th><th scope="col" className="r">Balance Due</th><th scope="col" className="r">Amount to pay</th></tr>
          </thead>
          <tbody>
            {openVendorInvoices.map((inv) => (
              <tr key={inv.docNum}>
                <td>{inv.pay ? '☑' : '☐'}</td>
                <td>{inv.to ? <Link to={inv.to}><b>{inv.docNum}</b></Link> : <b>{inv.docNum}</b>}</td>
                <td>{inv.vendorRef}</td>
                <td>{inv.dueDate}{inv.overdue && <> · <b style={{ color: 'var(--danger-ink)' }}>Overdue</b></>}</td>
                <td className="r">{inv.balanceDue}</td>
                <td className="r">{inv.amountToPay}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr style={{ fontWeight: 700, background: 'var(--th-bg)' }}>
              <td></td><td>Total</td><td></td><td></td><td className="r">{d.totalBalanceDue}</td><td className="r">{d.totalToPay}</td>
            </tr>
          </tfoot>
        </table>
      </LinesCard>
      <DocFooter left="TDS 194Q is not deducted on this demo.">
        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--label)' }}>Applied</span><b>{d.applied}</b></div>
        <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--label)' }}>Paid (bank transfer)</span><b>{d.paid}</b></div>
        <div role="status" style={{ background: 'var(--accent-soft)', color: '#14532D', borderRadius: 8, padding: '10px 12px', fontWeight: 600, fontSize: 13 }}>Balanced – ready to add</div>
      </DocFooter>
    </>
  );
}
