import { DocHeader, DocTable, InfoCard, LinesCard, RemarksCard } from '../components/inventory';
import { Tag } from '../components/ui';
import { transferDoc, transferFieldsLeft, transferFieldsRight, transferLines } from '../data/inventoryTransfer';

export default function InventoryTransfer() {
  return (
    <>
      <DocHeader
        title={`Inventory Transfer ${transferDoc.number}`}
        tag={<Tag tone="green">{transferDoc.status}</Tag>}
        crumb="Home / Inventory / Inventory Transfer"
        sap="SAP OWTR · object 67"
        actions={<>
          <button className="btn2" type="button">Print / PDF</button>
          <button className="btn" type="button">+ New transfer</button>
        </>}
      />
      <InfoCard left={transferFieldsLeft} right={transferFieldsRight} />
      <LinesCard title="Items moved" note="Both warehouses must belong to the same branch">
        <DocTable
          cols={[{ label: '#' }, { label: 'Item No.' }, { label: 'Description' }, { label: 'Quantity', r: true }, { label: 'UoM' }, { label: 'From: before', r: true }, { label: 'From: after', r: true }, { label: 'To: after', r: true }]}
          rows={transferLines.map((l, i) => [i + 1, l.item, <b>{l.description}</b>, l.qty, l.uom, l.fromBefore, l.fromAfter, l.toAfter])}
        />
      </LinesCard>
      <RemarksCard>{transferDoc.remarks}</RemarksCard>
    </>
  );
}
