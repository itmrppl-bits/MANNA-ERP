import { Link } from 'react-router-dom';
import { DocHeader, DocLinesTable, RemarksTotals, SapBadge, TableCard, headGrid } from '../components/sales-docs';
import { FieldGrid, Tag, fieldLabel } from '../components/ui';
import { delivery as d, deliveryLines, deliveryTotals } from '../data/delivery';
import { PATHS } from '../paths';

export default function Delivery() {
  return (
    <>
      <DocHeader
        title={`Delivery ${d.no}`}
        tag={<Tag tone="amber">{d.status}</Tag>}
        crumb={<>Home / Sales – A/R / Deliveries · <SapBadge>SAP ODLN · object 15</SapBadge></>}
        actions={<>
          <button className="btn2" type="button">Print delivery note</button>
          <Link className="btn2" to={PATHS.Returns}>Copy To Returns</Link>
          <Link className="btn" to={PATHS.Invoice}>Copy To A/R Invoice</Link>
        </>}
      />

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
        <FieldGrid style={headGrid(160, '1 1 400px')}>
          <span style={fieldLabel}>Customer</span><span><b>{d.customer}</b></span>
          <span style={fieldLabel}>Copied from</span><span><Link to={PATHS.SalesOrderView}>{d.copiedFrom}</Link></span>
          <span style={fieldLabel}>Ship to</span><span>{d.shipTo}</span>
        </FieldGrid>
        <FieldGrid style={headGrid(160, '1 1 400px')}>
          <span style={fieldLabel}>Posting Date</span><span>{d.postingDate}</span>
          <span style={fieldLabel}>Vehicle No.</span><span>{d.vehicleNo}</span>
          <span style={fieldLabel}>e-Way Bill</span><span><span style={{ color: 'var(--muted)' }}>{d.eWayBill}</span></span>
        </FieldGrid>
      </section>

      <TableCard title="Delivered items" note="Stock goes out of KL-MAIN when you add">
        <DocLinesTable lines={deliveryLines} />
      </TableCard>

      <RemarksTotals remarks={d.remarks} totals={deliveryTotals} />
    </>
  );
}
