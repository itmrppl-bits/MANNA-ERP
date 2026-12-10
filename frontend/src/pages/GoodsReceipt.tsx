import { DocHeader, DocTable, InfoCard, LinesCard, RemarksCard } from '../components/inventory';
import { Tag } from '../components/ui';
import { receiptDoc, receiptFieldsLeft, receiptFieldsRight, receiptLines } from '../data/goodsReceipt';

export default function GoodsReceipt() {
  return (
    <>
      <DocHeader
        title={`Goods Receipt ${receiptDoc.number}`}
        tag={<Tag tone="green">{receiptDoc.status}</Tag>}
        crumb="Home / Inventory / Goods Receipt"
        sap="SAP OIGN · object 59"
        actions={<>
          <button className="btn2" type="button">Print / PDF</button>
          <button className="btn" type="button">+ New receipt</button>
        </>}
      />
      <InfoCard left={receiptFieldsLeft} right={receiptFieldsRight} />
      <LinesCard title="Items received" note="Not from a vendor: no purchase order">
        <DocTable
          cols={[{ label: '#' }, { label: 'Item No.' }, { label: 'Description' }, { label: 'Quantity', r: true }, { label: 'UoM' }, { label: 'Unit Cost', r: true }, { label: 'Total', r: true }]}
          rows={receiptLines.map((l, i) => [i + 1, l.item, <b>{l.description}</b>, l.qty, l.uom, l.unitCost, l.total])}
          foot={['', '', 'Total', '', '', '', receiptDoc.total]}
        />
      </LinesCard>
      <RemarksCard>{receiptDoc.remarks}</RemarksCard>
    </>
  );
}
