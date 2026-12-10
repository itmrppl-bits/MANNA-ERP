import { Link } from 'react-router-dom';
import { DocHeader, DocLinesTable, RemarksTotals, SapBadge, TableCard, headGrid } from '../components/sales-docs';
import { FieldGrid, Tag, fieldLabel } from '../components/ui';
import { returnDoc as r, returnLines, returnTotals } from '../data/returns';
import { PATHS } from '../paths';

export default function Returns() {
  return (
    <>
      <DocHeader
        title={`Returns ${r.no}`}
        tag={<Tag tone="amber">{r.status}</Tag>}
        crumb={<>Home / Sales – A/R / Returns · <SapBadge>SAP ORDN · object 16</SapBadge></>}
        actions={<>
          <button className="btn2" type="button">Print / PDF</button>
          <Link className="btn" to={PATHS.ARCreditMemo}>Copy To A/R Credit Memo</Link>
        </>}
      />

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
        <FieldGrid style={headGrid(160, '1 1 400px')}>
          <span style={fieldLabel}>Customer</span><span><b>{r.customer}</b></span>
          <span style={fieldLabel}>Copied from</span><span><Link to={PATHS.Delivery}>{r.copiedFrom}</Link></span>
          <span style={fieldLabel}>Branch</span><span>{r.branch}</span>
        </FieldGrid>
        <FieldGrid style={headGrid(160, '1 1 400px')}>
          <span style={fieldLabel}>Posting Date</span><span>{r.postingDate}</span>
          <span style={fieldLabel}>Return to warehouse</span><span>{r.returnWarehouse}</span>
        </FieldGrid>
      </section>

      <TableCard title="Returned items" note="Goes to the damage warehouse, not sellable stock">
        <DocLinesTable lines={returnLines} withReason />
      </TableCard>

      <RemarksTotals remarks={r.remarks} totals={returnTotals} />
    </>
  );
}
