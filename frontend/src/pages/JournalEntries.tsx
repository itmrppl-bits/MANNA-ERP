import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, errorText, query } from '../api';
import { Async, EmptyState, PageHeader, Pager, StatusTabs, TableBox, Tag, downloadCsv, useToast } from '../components/ui';
import { amount, type GlAccountsResponse, type JournalEntryDoc } from '../components/master-live';
import { refPath } from '../docs';
import { fmtDate, inr2 } from '../format';
import { useApi } from '../hooks';
import { PATHS, journalEntry } from '../paths';
import { useSession } from '../session';

interface JournalListResponse { rows: JournalEntryDoc[]; total: number; page: number; limit: number }

type Kind = 'all' | 'manual';

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Journal entries, newest first: the ones documents made and the ones typed by hand. */
export default function JournalEntries() {
  const session = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const account = params.get('account') || '';
  const kind: Kind = params.get('manual') === 'true' ? 'manual' : 'all';
  const [from, setFrom] = useState(params.get('from') || '');
  const [to, setTo] = useState(params.get('to') || '');
  const [goTo, setGoTo] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  useEffect(() => { setPage(1); }, [account, kind, from, to, limit, session.branch]);

  const filters = { from, to, account, manual: kind === 'manual' };
  const list = useApi<JournalListResponse>(`/journal-entries${query({ ...filters, page, limit })}`);
  const accounts = useApi<GlAccountsResponse>('/gl-accounts');
  const active = (accounts.data?.rows ?? []).filter((a) => a.type === 'Active');
  const filtered = !!(account || from || to || kind === 'manual');

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };
  const clearFilters = () => { setFrom(''); setTo(''); setParams(new URLSearchParams(), { replace: true }); };

  /** What the filtered account got in one entry. */
  const onAccount = (je: JournalEntryDoc) => je.lines.filter((l) => l.account === account)
    .reduce((t, l) => ({ debit: round2(t.debit + l.debit), credit: round2(t.credit + l.credit) }), { debit: 0, credit: 0 });

  async function exportCsv() {
    try {
      const all = await api.get<JournalListResponse>(`/journal-entries${query({ ...filters, page: 1, limit: 200 })}`);
      downloadCsv('Journal Entries.csv',
        ['No.', 'Posting date', 'Branch', 'Remarks', 'Origin', 'Row', 'Account', 'Account name', 'Partner', 'Debit', 'Credit', 'User'],
        all.rows.flatMap((je) => je.lines.map((l, i) => [
          je.number, fmtDate(je.postingDate), je.branch, je.remarks, je.manual ? 'Manual' : je.origin?.label, i + 1,
          l.account, l.name, l.bpCode, l.debit || '', l.credit || '', je.createdBy,
        ])));
      if (all.total > all.rows.length) toast.ok(`Exported the first ${all.rows.length} of ${all.total} entries. Narrow the dates to get the rest.`);
    } catch (e) {
      toast.fail(errorText(e));
    }
  }

  const goToNumber = goTo.trim();

  return (
    <>
      <PageHeader
        title="Journal Entries"
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Financials' }, { label: 'Journal Entries' }]}
        actions={<>
          <button className="btn2" type="button" onClick={exportCsv}>Export CSV</button>
          <button className="btn2" type="button" onClick={() => window.print()}>Print</button>
          {session.can('fin', 'Add') && <Link className="btn" to={PATHS.JournalEntry}>+ Add Journal Entry</Link>}
        </>}
      />

      <section className="card" style={{ overflow: 'hidden' }}>
        <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 14, padding: '16px 20px', borderBottom: '1px solid var(--line)', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <StatusTabs label="Kind of entry" value={kind} onChange={(id) => setParam('manual', id === 'manual' ? 'true' : '')}
            tabs={[{ id: 'all', label: 'All' }, { id: 'manual', label: 'Manual' }]} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
            <div>
              <label className="lbl" htmlFor="je-acc">Account</label>
              <select id="je-acc" className="in" style={{ width: 250 }} value={account} onChange={(e) => setParam('account', e.target.value)}>
                <option value="">All accounts</option>
                {account && !active.some((a) => a.code === account) && <option value={account}>{account}</option>}
                {active.map((a) => <option key={a.code} value={a.code}>{a.code} – {a.name}</option>)}
              </select>
            </div>
            <div><label className="lbl" htmlFor="je-d1">From</label><input id="je-d1" className="in" type="date" style={{ width: 160 }} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></div>
            <div><label className="lbl" htmlFor="je-d2">To</label><input id="je-d2" className="in" type="date" style={{ width: 160 }} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></div>
            <form style={{ display: 'flex', gap: 8, alignItems: 'flex-end' }} onSubmit={(e) => { e.preventDefault(); if (goToNumber) navigate(journalEntry(goToNumber)); }}>
              <div><label className="lbl" htmlFor="je-go">Open No.</label><input id="je-go" className="in" style={{ width: 130 }} inputMode="numeric" placeholder="Entry number" value={goTo} onChange={(e) => setGoTo(e.target.value.replace(/\D/g, ''))} /></div>
              <button type="submit" className="btn2" disabled={!goToNumber}>Open</button>
            </form>
          </div>
        </div>

        <Async state={list} label="Loading journal entries…" bare rows={5}>
          {(data) => (data.rows.length === 0 ? (
            <EmptyState
              title="No journal entries here"
              text={filtered ? 'Nothing matches the account, dates and kind you chose.' : `Nothing has been posted yet${session.branch !== 'All branches' ? ` for ${session.branch}` : ''}. Entries appear when documents are added, or when you add one by hand.`}
              action={filtered ? <button type="button" className="btn2" onClick={clearFilters}>Clear the filters</button> : undefined}
            />
          ) : (
            <TableBox>
              <table>
                <thead>
                  <tr>
                    <th>No. ↓</th><th>Posting date</th><th>Branch</th><th>Remarks</th><th>Origin</th>
                    {account ? <><th className="r">Debit {account}</th><th className="r">Credit {account}</th></> : <th className="r">Total</th>}
                    <th>User</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((je) => {
                    const link = refPath(je.origin);
                    const mine = account ? onAccount(je) : null;
                    return (
                      <tr key={je.number}>
                        <td><Link to={journalEntry(je.number)} style={{ fontWeight: 600 }}>{je.number}</Link></td>
                        <td>{fmtDate(je.postingDate)}</td>
                        <td>{je.branch || '–'}</td>
                        <td style={{ whiteSpace: 'normal', minWidth: 200 }}>{je.remarks || '–'}</td>
                        <td>
                          {je.manual || !je.origin?.label ? <Tag tone="gray">Manual</Tag>
                            : link ? <Link to={link}>{je.origin.label}</Link> : je.origin.label}
                        </td>
                        {mine ? <><td className="r">{mine.debit ? amount(mine.debit, 2) : ''}</td><td className="r">{mine.credit ? amount(mine.credit, 2) : ''}</td></>
                          : <td className="r">{inr2(je.total)}</td>}
                        <td>{je.createdBy || '–'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableBox>
          ))}
        </Async>

        {list.data && <Pager page={page} limit={limit} total={list.data.total} onPage={setPage} onLimit={setLimit} />}
      </section>
    </>
  );
}
