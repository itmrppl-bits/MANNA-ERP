import { Link } from 'react-router-dom';
import { DocFields, DocFooter, DocHeader, ItemLinesTable, LinesCard, Remarks, TotalsBlock } from '../components/ap-docs';
import { goodsReceiptPO as d } from '../data/goodsReceiptPO';
import { PATHS } from '../paths';

export default function GoodsReceiptPO() {
  return (
    <>
      <DocHeader
        title="Goods Receipt PO – Add"
        status={{ text: 'Draft', style: { background: 'var(--line-soft)', color: 'var(--text-2)' } }}
        crumb="Home / Purchasing – A/P / Goods Receipt PO"
        sapRef="SAP OPDN · object 20"
        actions={<>
          <button className="btn2" type="button">Copy From Purchase Order</button>
          <Link className="btn" to={PATHS.APInvoice}>Add</Link>
        </>}
      />
      <div role="status" style={{ background: '#FEF9C3', border: '1px solid #FDE047', borderRadius: 10, padding: '12px 16px', fontSize: 14, color: '#713F12', lineHeight: 1.5 }}>
        {d.shortNote}
      </div>
      <DocFields left={d.left} right={d.right} />
      <LinesCard title="Received goods" note="Stock goes up in the warehouse when you add">
        <ItemLinesTable lines={d.lines} openQtyLabel="Open on PO" warehouse />
      </LinesCard>
      <DocFooter left={<Remarks text={d.remarks} />}>
        <TotalsBlock lines={d.totals} total={d.total} />
      </DocFooter>
    </>
  );
}
