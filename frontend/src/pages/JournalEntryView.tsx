import { Link, useParams } from 'react-router-dom';
import { ErrorBox, FieldGrid, Loading, PageHeader, StatusTag, TableBox, Tag, fieldLabel } from '../components/ui';
import { CardHead, amount, mono, type JournalEntryDoc } from '../components/master-live';
import { refPath } from '../docs';
import { fmtDate, fmtDateTime, inr } from '../format';
import { useApi } from '../hooks';
import { PATHS, businessPartner } from '../paths';
import { useSession } from '../session';

const round2 = (n: number) => Math.round(n * 100) / 100;

/** One journal entry with its rows, and the document that made it. */
export default function JournalEntryView() {
  const { number = '' } = useParams();
  const session = useSession();
  const q = useApi<{ entry: JournalEntryDoc }>(`/journal-entries/${encodeURIComponent(number)}`);
  const je = q.data?.entry;
  const crumbs = [{ label: 'Home', to: '/' }, { label: 'Financials' }, { label: 'Journal Entries', to: PATHS.JournalEntries }, { label: number }];

  if (!je) {
    return (
      <>
        <PageHeader title={`Journal Entry ${number}`} crumbs={crumbs} />
        {q.error ? (
          <>
            <ErrorBox error={q.error} onRetry={q.error.status === 404 || q.error.status === 403 ? undefined : q.reload} />
            <div><Link className="btn2" to={PATHS.JournalEntries}>Back to Journal Entries</Link></div>
          </>
        ) : <Loading label="Loading the journal entry…" />}
      </>
    );
  }

  const origin = refPath(je.origin);
  const debit = round2(je.lines.reduce((t, l) => t + l.debit, 0));
  const credit = round2(je.lines.reduce((t, l) => t + l.credit, 0));
  const balanced = debit === credit;
  const mayOpenPartner = session.can('cust', 'View');

  return (
    <>
      <PageHeader
        title={`Journal Entry ${je.number}`}
        tag={<><StatusTag k="posted" />{je.manual && <Tag tone="blue">Manual</Tag>}</>}
        crumbs={crumbs}
        actions={<>
          <button className="btn2" type="button" onClick={() => window.print()}>Print</button>
          {session.can('fin', 'Add') && <Link className="btn2" to={PATHS.JournalEntry}>+ Add Journal Entry</Link>}
        </>}
      />

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
        <FieldGrid style={{ flex: '1 1 400px', gridTemplateColumns: '160px minmax(0,1fr)', gap: '12px 14px' }}>
          <span style={fieldLabel}>Journal Entry No.</span><span style={{ fontWeight: 600 }}>{je.number}</span>
          <span style={fieldLabel}>Origin</span>
          <span>
            {je.manual || !je.origin?.label ? 'Typed by hand (manual entry)'
              : <>{origin ? <Link to={origin}>{je.origin.label}</Link> : je.origin.label} (made by the system)</>}
          </span>
          <span style={fieldLabel}>Branch</span><span>{je.branch || '–'}</span>
          <span style={fieldLabel}>Remarks</span><span style={{ whiteSpace: 'pre-wrap' }}>{je.remarks || '–'}</span>
        </FieldGrid>
        <FieldGrid style={{ flex: '1 1 400px', gridTemplateColumns: '160px minmax(0,1fr)', gap: '12px 14px' }}>
          <span style={fieldLabel}>Posting Date</span><span>{fmtDate(je.postingDate)}</span>
          <span style={fieldLabel}>Due Date</span><span>{fmtDate(je.dueDate)}</span>
          <span style={fieldLabel}>Added</span><span>{fmtDateTime(je.createdAt)}{je.createdBy ? ` by ${je.createdBy}` : ''}</span>
        </FieldGrid>
      </section>

      <section className="card" style={{ overflow: 'hidden' }}>
        <CardHead title="Lines" note="Debit must equal credit" />
        <TableBox>
          <table>
            <thead>
              <tr><th scope="col">#</th><th scope="col">G/L account / BP</th><th scope="col">Name</th><th scope="col">Vehicle</th><th scope="col" className="r">Debit (₹)</th><th scope="col" className="r">Credit (₹)</th></tr>
            </thead>
            <tbody>
              {je.lines.map((l, i) => (
                <tr key={i}>
                  <td>{i + 1}</td>
                  <td>
                    <span style={mono}>{l.account}</span>
                    {l.bpCode && (
                      <div style={{ fontSize: 12, marginTop: 2 }}>
                        {mayOpenPartner ? <Link to={businessPartner(l.bpCode)}>{l.bpCode}</Link> : <span style={{ color: 'var(--muted)' }}>{l.bpCode}</span>}
                      </div>
                    )}
                  </td>
                  <td>
                    <b>{l.name || '–'}</b>
                    {l.bpName && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{l.bpName}</div>}
                  </td>
                  <td>{l.vehicle || ''}</td>
                  <td className="r">{l.debit ? amount(l.debit, 2) : ''}</td>
                  <td className="r">{l.credit ? amount(l.credit, 2) : ''}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: 700, background: 'var(--th-bg)' }}>
                <td></td><td></td><td>Total</td><td></td><td className="r">{amount(debit, 2)}</td><td className="r">{amount(credit, 2)}</td>
              </tr>
            </tfoot>
          </table>
        </TableBox>
      </section>

      <section className="card" style={{ padding: '20px 24px', fontSize: 14 }}>
        {balanced ? (
          <div role="status" style={{ background: '#E4F5E9', color: '#166534', borderRadius: 8, padding: '10px 12px', fontWeight: 600, display: 'inline-block' }}>
            Balanced: debit {inr(debit, 2)} = credit {inr(credit, 2)}
          </div>
        ) : (
          <div role="alert" style={{ background: '#FEF2F2', color: 'var(--danger-ink)', borderRadius: 8, padding: '10px 12px', fontWeight: 600, display: 'inline-block' }}>
            Out of balance by {inr(Math.abs(round2(debit - credit)), 2)}: debit {inr(debit, 2)}, credit {inr(credit, 2)}
          </div>
        )}
      </section>
    </>
  );
}
