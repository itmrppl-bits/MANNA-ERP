import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { query } from '../api';
import { PAY_KIND, meansText, type PayKind, type PaymentDoc } from '../components/banking-live';
import { Async, Banner, EmptyState, PageHeader, Pager, StatusTag, TableBox, downloadCsv } from '../components/ui';
import { paymentView } from '../docs';
import { fmtDate, inr2 } from '../format';
import { useApi, useDebounced } from '../hooks';
import { useSession } from '../session';

interface PaymentsResponse { rows: PaymentDoc[]; total: number }

/** The most the API sends in one answer. */
const MOST = 500;

/** "18910877, 18910879" and what stayed on account. */
function appliedText(p: PaymentDoc): string {
  const nums = p.applied.map((a) => String(a.docNum));
  const docs = nums.length > 3 ? `${nums.slice(0, 3).join(', ')} +${nums.length - 3} more` : nums.join(', ');
  if (!nums.length) return 'On account';
  return p.onAccount > 0 ? `${docs} · ${inr2(p.onAccount)} on account` : docs;
}

/** Incoming Payments (money from customers) or Outgoing Payments (money to vendors). */
export default function Payments({ kind }: { kind: PayKind }) {
  const def = PAY_KIND[kind];
  const session = useSession();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') || '');
  const [from, setFrom] = useState(params.get('from') || '');
  const [to, setTo] = useState(params.get('to') || '');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const q = useDebounced(search.trim());
  const bp = params.get('bp') || '';
  const partnerWord = def.partner.toLowerCase();

  useEffect(() => { setPage(1); }, [q, from, to, bp, limit, session.branch]);

  const list = useApi<PaymentsResponse>(`/payments/${kind}${query({ q, from, to, bp })}`);
  const rows = list.data?.rows ?? [];
  const filtered = !!(q || from || to || bp);

  const clear = () => {
    setSearch(''); setFrom(''); setTo('');
    if (bp) { const next = new URLSearchParams(params); next.delete('bp'); setParams(next, { replace: true }); }
  };
  const showAllPartners = () => { const next = new URLSearchParams(params); next.delete('bp'); setParams(next, { replace: true }); };

  function exportCsv() {
    downloadCsv(`${def.plural}.csv`,
      ['No.', `${def.partner} code`, def.partner, 'Branch', 'Date', 'Cash', 'Bank transfer', 'Reference / UTR', 'Applied to', 'On account', 'Amount', 'Status', 'Remarks'],
      rows.map((p) => [p.docNum, p.bpCode, p.bpName, p.branch, fmtDate(p.postingDate), p.cash, p.transfer, p.reference, p.applied.map((a) => a.docNum).join(' '), p.onAccount, p.amount, p.status, p.remarks]));
  }

  return (
    <>
      <PageHeader
        title={def.plural}
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Banking' }, { label: def.plural }]}
        actions={<>
          <button className="btn2" type="button" disabled={rows.length === 0} onClick={exportCsv}>Export CSV</button>
          <button className="btn2" type="button" onClick={() => window.print()}>Print</button>
          {session.can(def.screen, 'Add') && <Link className="btn" to={def.addPath}>+ Add {def.label}</Link>}
        </>}
      />

      {bp && (
        <Banner tone="note" action={<button type="button" className="btn2" style={{ height: 36 }} onClick={showAllPartners}>Show every {partnerWord}</button>}>
          Only the payments of <b>{bp}</b> are listed.
        </Banner>
      )}

      <section className="card" style={{ overflow: 'hidden' }}>
        <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 14, padding: '14px 20px', borderBottom: '1px solid var(--line)', alignItems: 'flex-end' }}>
          <div style={{ flex: '2 1 240px' }}><label className="lbl" htmlFor="q">Search</label><input id="q" className="in" placeholder={`No., ${partnerWord} or UTR`} value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          <div style={{ flex: '1 1 150px' }}><label className="lbl" htmlFor="d1">From</label><input id="d1" className="in" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></div>
          <div style={{ flex: '1 1 150px' }}><label className="lbl" htmlFor="d2">To</label><input id="d2" className="in" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></div>
        </div>

        <Async state={list} label={`Loading ${def.plural.toLowerCase()}…`} bare rows={5}>
          {(data) => {
            if (data.rows.length === 0) {
              return (
                <EmptyState
                  title={`No ${def.plural.toLowerCase()} here`}
                  text={filtered ? 'Nothing matches the search and dates. Clear them to see every payment.' : `Nothing has been added yet${session.branch !== 'All branches' ? ` for ${session.branch}` : ''}.`}
                  action={filtered ? <button type="button" className="btn2" onClick={clear}>Clear search and dates</button>
                    : session.can(def.screen, 'Add') ? <Link className="btn" to={def.addPath}>+ Add {def.label}</Link> : undefined}
                />
              );
            }
            const posted = data.rows.filter((p) => p.status === 'posted').length;
            const cancelled = data.rows.length - posted;
            return (
              <>
                <TableBox>
                  <table>
                    <thead><tr><th>No.</th><th>{def.partner}</th><th>Branch</th><th>Date ↓</th><th>Means</th><th>Applied to</th><th className="r">Amount</th><th>Status</th></tr></thead>
                    <tbody>
                      {data.rows.slice((page - 1) * limit, page * limit).map((p) => (
                        <tr key={p.docNum}>
                          <td><Link to={paymentView(kind, p.docNum)} style={{ fontWeight: 600 }}>{p.docNum}</Link></td>
                          <td><div style={{ fontWeight: 600 }}>{p.bpName}</div><div style={{ fontSize: 12, color: 'var(--muted)' }}>{p.bpCode}{p.refund ? ' · Refund to customer' : ''}</div></td>
                          <td>{p.branch}</td>
                          <td>{fmtDate(p.postingDate)}</td>
                          <td>{meansText(p)}</td>
                          <td style={{ color: 'var(--label)' }}>{appliedText(p)}</td>
                          <td className="r" style={p.status === 'cancelled' ? { color: 'var(--muted)', textDecoration: 'line-through' } : { fontWeight: 600 }}>{inr2(p.amount)}</td>
                          <td><StatusTag k={p.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr style={{ fontWeight: 700, background: 'var(--th-bg)' }}>
                        <td colSpan={6}>
                          Total {def.verb} · {posted} payment{posted === 1 ? '' : 's'}
                          {cancelled > 0 && <span style={{ fontWeight: 400, color: 'var(--muted)' }}> · {cancelled} cancelled, not counted</span>}
                        </td>
                        <td className="r">{inr2(data.total)}</td>
                        <td />
                      </tr>
                    </tfoot>
                  </table>
                </TableBox>
                {data.rows.length >= MOST && (
                  <div style={{ padding: '10px 20px', fontSize: 12, color: 'var(--muted)' }}>These are the latest {MOST} payments, and the total is for them only. Narrow the dates to see older ones.</div>
                )}
                <Pager page={page} limit={limit} total={data.rows.length} onPage={setPage} onLimit={setLimit} />
              </>
            );
          }}
        </Async>
      </section>
    </>
  );
}
