import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { query } from '../api';
import { Async, Banner, EmptyState, PageHeader, StatusTabs, TableBox, Tag } from '../components/ui';
import { ProcTag, Workflow, cardState, mono, type JobCard } from '../components/retread';
import { daysFromToday, fmtDate } from '../format';
import { useApi, useDebounced } from '../hooks';
import { PATHS, rtJobCard, rtOrder } from '../paths';

type Tab = 'Open' | 'Ready' | 'Rejected' | 'Delivered' | 'all';

/** One Job Card per tyre. It follows the tyre from inspection to delivery. */
export default function RTJobCards() {
  const [params, setParams] = useSearchParams();
  const order = params.get('order') || '';
  const [tab, setTab] = useState<Tab>(order ? 'all' : 'Open');
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const list = useApi<{ rows: JobCard[]; stages: string[] }>(`/retread/job-cards${query({ status: tab, order, q })}`);

  return (
    <>
      <PageHeader
        title="Job Cards"
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Retreading' }, { label: 'Job Cards · one card per tyre, follows it through the shop' }]}
        actions={<Link className="btn2" to={PATHS.RTBoard}>Production board</Link>}
      />
      <Workflow at="jobcard" />

      {order && (
        <Banner tone="info" action={<button type="button" className="btn2" onClick={() => setParams({}, { replace: true })}>Show all orders</button>}>
          Showing the job cards of order <Link to={rtOrder(order)} style={{ fontWeight: 600 }}>{order}</Link>. Open each one to record its inspection.
        </Banner>
      )}

      <section className="card" style={{ overflow: 'hidden' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, padding: '16px 20px', borderBottom: '1px solid var(--line)', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <StatusTabs value={tab} onChange={setTab} tabs={[
            { id: 'Open', label: 'In the shop' }, { id: 'Ready', label: 'Ready' }, { id: 'Rejected', label: 'Rejected' }, { id: 'Delivered', label: 'Delivered' }, { id: 'all', label: 'All' },
          ]} />
          <div><label className="lbl" htmlFor="q">Search</label><input id="q" className="in" style={{ width: 250 }} placeholder="Job card, serial, customer or order" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        </div>
        <Async state={list} label="Loading job cards…" bare rows={5}>
          {(data) => (data.rows.length === 0 ? (
            <EmptyState
              title="No job cards here"
              text={q ? 'Nothing matches the search. Clear it, or look under All.' : tab === 'Open' ? 'No tyres are in the shop. Job cards open when a collection is received.' : 'No job cards with this status.'}
              action={tab !== 'all' ? <button type="button" className="btn2" onClick={() => setTab('all')}>Show all</button> : undefined}
            />
          ) : (
            <TableBox>
              <table>
                <thead><tr><th>Job Card</th><th>Tyre</th><th>Serial no.</th><th>Customer</th><th>Order</th><th>Process</th><th>Now at</th><th>Promised</th></tr></thead>
                <tbody>
                  {data.rows.map((c) => {
                    const st = cardState(c, data.stages);
                    const late = c.status === 'Open' && daysFromToday(c.promisedDate) < 0;
                    return (
                      <tr key={c.jobNo}>
                        <td><Link to={rtJobCard(c.jobNo)} style={{ fontWeight: 600 }}>{c.jobNo}</Link></td>
                        <td>{c.size} · {c.brand || '–'}</td>
                        <td style={mono}>{c.serial}</td>
                        <td>{c.customerName}</td>
                        <td><Link to={rtOrder(c.orderNo)}>{c.orderNo}</Link></td>
                        <td><ProcTag process={c.process} /></td>
                        <td><Tag tone={st.tone}>{st.label}</Tag>{c.stage === 1 && c.status === 'Open' && <Link to={rtJobCard(c.jobNo)} style={{ marginLeft: 8, fontSize: 13 }}>Inspect →</Link>}</td>
                        <td style={late ? { color: '#B91C1C', fontWeight: 600 } : undefined}>{fmtDate(c.promisedDate)}{late ? ' · late' : ''}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableBox>
          ))}
        </Async>
      </section>
    </>
  );
}
