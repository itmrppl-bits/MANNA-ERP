import { Link } from 'react-router-dom';
import { DocHeader, DocLinesTable, RemarksTotals, SapBadge, TableCard, headGrid } from '../components/sales-docs';
import { FieldGrid, Tag, fieldLabel } from '../components/ui';
import { quotation as q, quotationLines, quotationTotals } from '../data/salesQuotation';
import { PATHS } from '../paths';

export default function SalesQuotation() {
  return (
    <>
      <DocHeader
        title={`Sales Quotation ${q.no}`}
        tag={<Tag tone="blue">{q.status}</Tag>}
        crumb={<>Home / Sales – A/R / Sales Quotations · <SapBadge>SAP OQUT · object 23</SapBadge></>}
        actions={<>
          <button className="btn2" type="button">Print / PDF</button>
          <Link className="btn" to={PATHS.SalesOrder}>Copy To Sales Order</Link>
        </>}
      />

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
        <FieldGrid style={headGrid(160, '1 1 400px')}>
          <span style={fieldLabel}>Customer</span><span><b>{q.customer}</b></span>
          <span style={fieldLabel}>Contact</span><span>{q.contact}</span>
          <span style={fieldLabel}>Branch</span><span>{q.branch}</span>
        </FieldGrid>
        <FieldGrid style={headGrid(160, '1 1 400px')}>
          <span style={fieldLabel}>Posting Date</span><span>{q.postingDate}</span>
          <span style={fieldLabel}>Valid Until</span><span><b>{q.validUntil}</b></span>
          <span style={fieldLabel}>Sales Employee</span><span>{q.salesEmployee}</span>
        </FieldGrid>
      </section>

      <TableCard title="Contents" note={q.priceList}>
        <DocLinesTable lines={quotationLines} />
      </TableCard>

      <RemarksTotals remarks={q.remarks} totals={quotationTotals} />
    </>
  );
}
