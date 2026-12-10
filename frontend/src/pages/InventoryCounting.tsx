import { DocHeader, DocTable, InfoCard, LinesCard, RemarksCard } from '../components/inventory';
import { Tag } from '../components/ui';
import { countingDoc, countingFieldsLeft, countingFieldsRight, countingLines } from '../data/inventoryCounting';

const n = (x: number) => x.toLocaleString('en-IN');

/** "– 4" in red, "+ 3" in green, "0" plain. */
function Difference({ d }: { d: number }) {
  if (d === 0) return <>0</>;
  return d < 0
    ? <b style={{ color: 'var(--danger-ink)' }}>– {n(-d)}</b>
    : <b style={{ color: '#166534' }}>+ {n(d)}</b>;
}

export default function InventoryCounting() {
  return (
    <>
      <DocHeader
        title={`Inventory Counting ${countingDoc.number}`}
        tag={<Tag tone="amber">{countingDoc.status}</Tag>}
        crumb="Home / Inventory / Inventory Counting"
        sap="SAP OINC · object 1470000065"
        actions={<>
          <button className="btn2" type="button">Print count sheet</button>
          <button className="btn" type="button">Close and post differences</button>
        </>}
      />
      <InfoCard left={countingFieldsLeft} right={countingFieldsRight} />
      <LinesCard title="Counted items" note="Differences post as Goods Receipt or Goods Issue">
        <DocTable
          cols={[{ label: '#' }, { label: 'Item No.' }, { label: 'Description' }, { label: 'UoM' }, { label: 'In stock', r: true }, { label: 'Counted', r: true }, { label: 'Difference', r: true }]}
          rows={countingLines.map((l, i) => [i + 1, l.item, <b>{l.description}</b>, l.uom, n(l.inStock), n(l.counted), <Difference d={l.counted - l.inStock} />])}
        />
      </LinesCard>
      <RemarksCard>{countingDoc.remarks}</RemarksCard>
    </>
  );
}
