import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, query } from '../api';
import { Async, EmptyState, Kpi, PageHeader, Pager, StatusTabs, StatusTag, TableBox, downloadCsv, useToast } from '../components/ui';
import { docDef, docNew, docView } from '../docs';
import { fmtDate, inr } from '../format';
import { useApi, useDebounced } from '../hooks';
import { rtInvoice } from '../paths';
import { useSession } from '../session';

export interface DocRow {
  docType: string; docNum: number; bpCode: string; bpName: string; bpRef?: string; branch: string;
  postingDate: string; dueDate: string; total: number; open: number;
  status: string; k: string; approval: string; partly: boolean; retreadNo?: string; salesEmployee?: string;
}

interface DocListResponse {
  rows: DocRow[]; total: number; page: number; limit: number;
  counts: { open: number; overdue: number; closed: number; cancelled: number; draft: number; all: number };
  kpis: { openBalance: number; overdueBalance: number; drafts: number };
}

type StatusTab = 'open' | 'overdue' | 'closed' | 'cancelled' | 'draft' | 'all';

/** The list of one document type: Sales Orders, A/R Invoices, Purchase Orders … (see docs.ts). */
export default function DocList({ type }: { type: string }) {
  const def = docDef(type);
  const session = useSession();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('status') as StatusTab) || 'open';
  const [search, setSearch] = useState(params.get('q') || '');
  const [from, setFrom] = useState(params.get('from') || '');
  const [to, setTo] = useState(params.get('to') || '');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const q = useDebounced(search.trim());
  const partnerWord = def.side === 'sales' ? 'Customer' : 'Vendor';
  const bp = params.get('bp') || '';

  useEffect(() => { setPage(1); }, [tab, q, from, to, limit, session.branch]);

  const filters = { status: tab, q, from, to, bp };
  const list = useApi<DocListResponse>(`/docs/${type}${query({ ...filters, page, limit })}`);
  const counts = list.data?.counts;

  const setTab = (id: StatusTab) => {
    const next = new URLSearchParams(params);
    if (id === 'open') next.delete('status'); else next.set('status', id);
    setParams(next, { replace: true });
  };

  async function exportCsv() {
    try {
      const all = await api.get<DocListResponse>(`/docs/${type}${query({ ...filters, page: 1, limit: 200 })}`);
      downloadCsv(`${def.plural}.csv`,
        ['No.', `${partnerWord} code`, partnerWord, 'Ref.', 'Branch', 'Posting date', def.dueLabel, 'Total', def.openLabel, 'Status'],
        all.rows.map((r) => [r.docNum, r.bpCode, r.bpName, r.bpRef, r.branch, fmtDate(r.postingDate), fmtDate(r.dueDate), r.total, r.open, r.k]));
      if (all.total > all.rows.length) toast.ok(`Exported the first ${all.rows.length} of ${all.total} rows. Narrow the dates to get the rest.`);
    } catch (e) {
      toast.fail(e instanceof Error ? e.message : 'Could not export.');
    }
  }

  const tabs: { id: StatusTab; label: string; count?: number }[] = [
    { id: 'open', label: 'Open', count: counts?.open },
    ...(def.payable ? [{ id: 'overdue' as StatusTab, label: 'Overdue', count: counts?.overdue }] : []),
    { id: 'closed', label: 'Closed', count: counts?.closed },
    { id: 'cancelled', label: 'Cancelled', count: counts?.cancelled },
    ...(counts?.draft || tab === 'draft' ? [{ id: 'draft' as StatusTab, label: 'Drafts', count: counts?.draft }] : []),
    { id: 'all', label: 'All', count: counts?.all },
  ];

  return (
    <>
      <PageHeader
        title={def.plural}
        crumbs={[{ label: 'Home', to: '/' }, { label: def.group }, { label: def.plural }]}
        actions={<>
          <button className="btn2" type="button" onClick={exportCsv}>Export CSV</button>
          <button className="btn2" type="button" onClick={() => window.print()}>Print</button>
          {session.can(def.screen, 'Add') && <Link className="btn" to={docNew(type)}>+ Add {def.label}</Link>}
        </>}
      />

      {def.payable && list.data && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
          <Kpi label={def.side === 'sales' ? 'To collect' : 'To pay'} value={inr(list.data.kpis.openBalance)} note={`${list.data.counts.open} open`} />
          <Kpi label="Overdue" value={inr(list.data.kpis.overdueBalance)} note={`${list.data.counts.overdue} past the due date`} noteColor={list.data.counts.overdue ? '#B91C1C' : undefined} />
          <Kpi label="Drafts waiting approval" value={String(list.data.kpis.drafts)} note={list.data.kpis.drafts ? 'See Approval Requests' : 'None'} to={list.data.kpis.drafts ? '/approvals' : undefined} />
        </div>
      )}

      <section className="card" style={{ overflow: 'hidden' }}>
        <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 14, padding: '16px 20px', borderBottom: '1px solid var(--line)', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <StatusTabs tabs={tabs} value={tab} onChange={setTab} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
            <div><label className="lbl" htmlFor="q">Search</label><input id="q" className="in" style={{ width: 230 }} placeholder={`No., ${partnerWord.toLowerCase()} or ref.`} value={search} onChange={(e) => setSearch(e.target.value)} /></div>
            <div><label className="lbl" htmlFor="d1">From</label><input id="d1" className="in" type="date" style={{ width: 160 }} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></div>
            <div><label className="lbl" htmlFor="d2">To</label><input id="d2" className="in" type="date" style={{ width: 160 }} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></div>
          </div>
        </div>

        <Async state={list} label={`Loading ${def.plural.toLowerCase()}…`} bare rows={5}>
          {(data) => (data.rows.length === 0 ? (
            <EmptyState
              title={`No ${def.plural.toLowerCase()} here`}
              text={q || from || to || bp ? 'Nothing matches the search and dates. Clear them, or try another status.' : tab === 'all' ? `Nothing has been added yet${session.branch !== 'All branches' ? ` for ${session.branch}` : ''}.` : `Nothing is ${tab === 'draft' ? 'waiting as a draft' : tab} right now. Look under All.`}
              action={tab !== 'all' ? <button type="button" className="btn2" onClick={() => setTab('all')}>Show all</button> : undefined}
            />
          ) : (
            <TableBox>
              <table>
                <thead><tr><th>No. ↓</th><th>{partnerWord}</th><th>Branch</th><th>Posting date</th><th>{def.dueLabel}</th><th className="r">Total</th><th className="r">{def.openLabel}</th><th>Status</th></tr></thead>
                <tbody>
                  {data.rows.map((r) => (
                    <tr key={r.docNum}>
                      <td>
                        <Link to={docView(type, r.docNum)} style={{ fontWeight: 600 }}>{r.docNum}</Link>
                        {r.retreadNo && <div style={{ fontSize: 12 }}><Link to={rtInvoice(r.retreadNo)} style={{ color: 'var(--muted)' }}>{r.retreadNo}</Link></div>}
                      </td>
                      <td><div style={{ fontWeight: 600 }}>{r.bpName}</div><div style={{ fontSize: 12, color: 'var(--muted)' }}>{r.bpCode}{r.bpRef ? ` · ${r.bpRef}` : ''}</div></td>
                      <td>{r.branch}</td><td>{fmtDate(r.postingDate)}</td>
                      <td style={r.k === 'overdue' ? { color: '#B91C1C', fontWeight: 600 } : undefined}>{fmtDate(r.dueDate)}</td>
                      <td className="r">{inr(r.total)}</td>
                      <td className="r">{r.status === 'open' ? inr(r.open) : '–'}</td>
                      <td><StatusTag k={r.k} approval={r.approval} />{r.partly && <span style={{ fontSize: 12, color: 'var(--muted)', marginLeft: 8 }}>partly done</span>}</td>
                    </tr>
                  ))}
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
