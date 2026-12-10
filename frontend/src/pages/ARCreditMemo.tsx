import { DocFields, DocFooter, DocHeader, ItemLinesTable, LinesCard, Remarks, TotalsBlock } from '../components/ap-docs';
import { creditMemo as d } from '../data/arCreditMemo';

export default function ARCreditMemo() {
  return (
    <>
      <DocHeader
        title={`A/R Credit Memo ${d.docNum}`}
        status={{ text: 'Open', tone: 'amber' }}
        crumb="Home / Sales – A/R / A/R Credit Memos"
        sapRef="SAP ORIN · object 14"
        actions={<>
          <button className="btn2" type="button">Print / PDF</button>
          <button className="btn" type="button">Apply to invoice</button>
        </>}
      />
      <DocFields left={d.left} right={d.right} />
      <LinesCard title="Contents" note="Lowers the customer balance and the GST output">
        <ItemLinesTable lines={d.lines} warehouse />
      </LinesCard>
      <DocFooter left={<Remarks text={d.remarks} />}>
        <TotalsBlock lines={d.totals} total={d.total} />
      </DocFooter>
    </>
  );
}
