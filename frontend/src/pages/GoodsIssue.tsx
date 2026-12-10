import { DocHeader, DocTable, InfoCard, LinesCard, RemarksCard } from '../components/inventory';
import { Tag } from '../components/ui';
import { issueDoc, issueFieldsLeft, issueFieldsRight, issueLines } from '../data/goodsIssue';

export default function GoodsIssue() {
  return (
    <>
      <DocHeader
        title={`Goods Issue ${issueDoc.number}`}
        tag={<Tag tone="green">{issueDoc.status}</Tag>}
        crumb="Home / Inventory / Goods Issue"
        sap="SAP OIGE · object 60"
        actions={<>
          <button className="btn2" type="button">Print / PDF</button>
          <button className="btn" type="button">+ New issue</button>
        </>}
      />
      <InfoCard left={issueFieldsLeft} right={issueFieldsRight} />
      <LinesCard title="Items issued" note="Stock goes down; cost goes to the G/L account">
        <DocTable
          cols={[{ label: '#' }, { label: 'Item No.' }, { label: 'Description' }, { label: 'Quantity', r: true }, { label: 'UoM' }, { label: 'Unit Cost', r: true }, { label: 'Total', r: true }]}
          rows={issueLines.map((l, i) => [i + 1, l.item, <b>{l.description}</b>, l.qty, l.uom, l.unitCost, l.total])}
          foot={['', '', 'Total', '', '', '', issueDoc.total]}
        />
      </LinesCard>
      <RemarksCard>{issueDoc.remarks}</RemarksCard>
    </>
  );
}
