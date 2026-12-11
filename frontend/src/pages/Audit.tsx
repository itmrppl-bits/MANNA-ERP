import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, errorText, query } from '../api';
import { Async, EmptyState, PageHeader, Pager, TableBox, Tag, downloadCsv, useToast, type TagTone } from '../components/ui';
import type { DocRef } from '../components/master-live';
import { refPath } from '../docs';
import { fmtDateTime } from '../format';
import { useApi, useDebounced } from '../hooks';

interface AuditRow { _id: string; at: string; who?: string; action?: string; document?: string; ref?: DocRef | null; what?: string; branch?: string }
interface AuditResponse { rows: AuditRow[]; total: number; page: number; limit: number; whos: string[]; actions: string[] }

const ACTION_TONE: Record<string, TagTone> = { Add: 'blue', Update: 'amber', Approve: 'green', Reject: 'red', Draft: 'violet' };

/** Who did what, and when. Every add, change, approval and sign-in leaves a row here. */
export default function Audit() {
  const toast = useToast();
  const [params] = useSearchParams();
  // ?q= opens the trail already searched, e.g. from a user's form
  const [search, setSearch] = useState(params.get('q') ?? '');
  const [action, setAction] = useState('');
  const [who, setWho] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const q = useDebounced(search.trim());

  useEffect(() => { setPage(1); }, [q, action, who, from, to, limit]);

  const filters = { q, action, who, from, to };
  const list = useApi<AuditResponse>(`/audit${query({ ...filters, page, limit })}`);
  const filtered = !!(q || action || who || from || to);

  // the lists for the two dropdowns come with every answer; keep the last ones while the next page is on its way
  const [options, setOptions] = useState<{ whos: string[]; actions: string[] }>({ whos: [], actions: [] });
  useEffect(() => { if (list.data) setOptions({ whos: list.data.whos, actions: list.data.actions }); }, [list.data]);

  const clearFilters = () => { setSearch(''); setAction(''); setWho(''); setFrom(''); setTo(''); };

  async function exportCsv() {
    try {
      const all = await api.get<AuditResponse>(`/audit${query({ ...filters, page: 1, limit: 200 })}`);
      downloadCsv('Audit Trail.csv', ['When', 'Who', 'Action', 'Document', 'What', 'Branch'],
        all.rows.map((r) => [fmtDateTime(r.at), r.who, r.action, r.document, r.what, r.branch]));
      if (all.total > all.rows.length) toast.ok(`Exported the newest ${all.rows.length} of ${all.total} entries. Narrow the dates to get the rest.`);
    } catch (e) {
      toast.fail(errorText(e));
    }
  }

  return (
    <>
      <PageHeader
        title="Audit Trail"
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Administration' }, { label: 'Audit Trail' }]}
        actions={<>
          <button className="btn2" type="button" onClick={exportCsv}>Export CSV</button>
          <button className="btn2" type="button" onClick={() => window.print()}>Print</button>
        </>}
      />

      <section className="card" style={{ overflow: 'hidden' }}>
        <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 14, padding: '14px 20px', borderBottom: '1px solid var(--line)', alignItems: 'flex-end' }}>
          <div style={{ flex: '2 1 240px' }}><label className="lbl" htmlFor="au-q">Search</label><input id="au-q" className="in" placeholder="Document no. or text" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          <div style={{ flex: '1 1 150px' }}>
            <label className="lbl" htmlFor="au-a">Action</label>
            <select id="au-a" className="in" value={action} onChange={(e) => setAction(e.target.value)}>
              <option value="">All actions</option>
              {action && !options.actions.includes(action) && <option value={action}>{action}</option>}
              {options.actions.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>
          <div style={{ flex: '1 1 150px' }}>
            <label className="lbl" htmlFor="au-u">User</label>
            <select id="au-u" className="in" value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">All users</option>
              {who && !options.whos.includes(who) && <option value={who}>{who}</option>}
              {options.whos.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </div>
          <div style={{ flex: '1 1 150px' }}><label className="lbl" htmlFor="au-d1">From</label><input id="au-d1" className="in" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></div>
          <div style={{ flex: '1 1 150px' }}><label className="lbl" htmlFor="au-d2">To</label><input id="au-d2" className="in" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></div>
        </div>

        <Async state={list} label="Loading the audit trail…" bare rows={6}>
          {(data) => (data.rows.length === 0 ? (
            <EmptyState
              title="No entries here"
              text={filtered ? 'Nothing matches the search, action, user and dates you chose.' : 'Nothing has been recorded yet. Rows appear as people sign in, add and change things.'}
              action={filtered ? <button type="button" className="btn2" onClick={clearFilters}>Clear the filters</button> : undefined}
            />
          ) : (
            <TableBox>
              <table>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: '14%' }}>When</th>
                    <th scope="col" style={{ width: '12%' }}>Who</th>
                    <th scope="col" style={{ width: '12%' }}>Action</th>
                    <th scope="col" style={{ width: '22%' }}>Document</th>
                    <th scope="col" style={{ width: '40%' }}>What</th>
                  </tr>
                </thead>
                <tbody>
                  {data.rows.map((r) => {
                    const link = refPath(r.ref);
                    return (
                      <tr key={r._id}>
                        <td>{fmtDateTime(r.at)}</td>
                        <td>{r.who || '–'}</td>
                        <td>{r.action ? <Tag tone={ACTION_TONE[r.action] ?? 'gray'}>{r.action}</Tag> : '–'}</td>
                        <td>{link && r.document ? <Link to={link}>{r.document}</Link> : r.document || '–'}</td>
                        <td style={{ whiteSpace: 'normal' }}>{r.what}{r.branch && <span style={{ color: 'var(--muted)' }}> · {r.branch}</span>}</td>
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
      <div style={{ fontSize: 13, color: 'var(--muted)' }}>Rows are written by the system and cannot be changed or removed here. The newest are first.</div>
    </>
  );
}
