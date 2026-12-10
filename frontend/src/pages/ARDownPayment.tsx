import { DocFields, DocFooter, DocHeader, ItemLinesTable, LinesCard, Remarks, TotalRow, TotalsBlock } from '../components/ap-docs';
import { downPayment as d } from '../data/arDownPayment';

export default function ARDownPayment() {
  return (
    <>
      <DocHeader
        title={`A/R Down Payment ${d.docNum}`}
        status={{ text: 'Closed', tone: 'green' }}
        crumb="Home / Sales – A/R / A/R Down Payments"
        sapRef="SAP ODPI · object 203"
        actions={<button className="btn2" type="button">Print / PDF</button>}
      />
      <DocFields left={d.left} right={d.right} />
      <LinesCard title="Contents" note="Deducted from the final A/R invoice">
        <ItemLinesTable lines={d.lines} />
      </LinesCard>
      <DocFooter left={<Remarks text={d.remarks} />}>
        <TotalsBlock lines={d.totals} total={d.total} />
        <TotalRow label="Paid to Date" value={d.paidToDate} style={{ marginTop: 6, color: '#166534', fontWeight: 600 }} />
        <TotalRow label="Balance Due" value={d.balanceDue} style={{ fontWeight: 700 }} />
      </DocFooter>
    </>
  );
}
