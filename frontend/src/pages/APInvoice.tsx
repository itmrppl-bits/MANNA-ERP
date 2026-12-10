import { Link } from 'react-router-dom';
import { DocFields, DocFooter, DocHeader, ItemLinesTable, LinesCard, Remarks, TotalRow, TotalsBlock } from '../components/ap-docs';
import { apInvoice as d } from '../data/apInvoice';
import { PATHS } from '../paths';

export default function APInvoice() {
  return (
    <>
      <DocHeader
        title={`A/P Invoice ${d.docNum}`}
        status={{ text: 'Open', tone: 'amber' }}
        crumb="Home / Purchasing – A/P / A/P Invoices"
        sapRef="SAP OPCH · object 18"
        actions={<>
          <button className="btn2" type="button">Print / PDF</button>
          <button className="btn2" type="button">Cancel A/P Invoice</button>
          <Link className="btn" to={PATHS.OutgoingPayment}>Outgoing Payment</Link>
        </>}
      />
      <DocFields left={d.left} right={d.right} />
      <LinesCard title="Contents" note="Prices and tax come from the goods receipt">
        <ItemLinesTable lines={d.lines} warehouse />
      </LinesCard>
      <DocFooter left={<Remarks text={d.remarks} />}>
        <TotalsBlock lines={d.totals} total={d.total} />
        <TotalRow label="Paid to Date" value={d.paidToDate} style={{ marginTop: 6, color: 'var(--label)' }} />
        <TotalRow label="Balance Due" value={d.balanceDue} style={{ background: '#FEF3C7', borderRadius: 8, padding: '10px 12px', fontWeight: 700, color: '#713F12' }} />
      </DocFooter>
    </>
  );
}
