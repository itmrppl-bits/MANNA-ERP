import { Link } from 'react-router-dom';
import { DocFields, DocFooter, DocHeader, ItemLinesTable, LinesCard, Remarks, TotalsBlock } from '../components/ap-docs';
import { purchaseOrder as d } from '../data/purchaseOrder';
import { PATHS } from '../paths';

export default function PurchaseOrder() {
  return (
    <>
      <DocHeader
        title={`Purchase Order ${d.docNum}`}
        status={{ text: 'Open · partly received', tone: 'blue' }}
        crumb="Home / Purchasing – A/P / Purchase Orders"
        sapRef="SAP OPOR · object 22"
        actions={<>
          <button className="btn2" type="button">Print / PDF</button>
          <Link className="btn" to={PATHS.GoodsReceiptPO}>Copy To Goods Receipt PO</Link>
          <Link className="btn2" to={PATHS.APInvoice}>Copy To A/P Invoice</Link>
        </>}
      />
      <DocFields left={d.left} right={d.right} />
      <LinesCard title="Contents" note={d.receivedNote}>
        <ItemLinesTable lines={d.lines} openQtyLabel="Open Qty" warehouse />
      </LinesCard>
      <DocFooter left={<Remarks text={d.remarks} />}>
        <TotalsBlock lines={d.totals} total={d.total} />
      </DocFooter>
    </>
  );
}
