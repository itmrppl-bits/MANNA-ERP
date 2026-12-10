import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { FootNote, ProdStatusTag, prodIsOpen } from '../components/inventory-live';
import { Async, EmptyState, PageHeader, Pager, StatusTabs, TableBox, downloadCsv } from '../components/ui';
import { daysFromToday, fmtDate, qty } from '../format';
import { useApi } from '../hooks';
import { PATHS, productionOrder } from '../paths';
import { useSession } from '../session';

interface OrderRow {
  docNum: number; branch: string; itemCode: string; itemName: string; uom: string; plannedQty: number; completedQty: number;
  warehouse: string; status: string; orderDate: string; dueDate: string; remarks?: string; salesOrder?: number;
}

type StatusTab = 'all' | 'Planned' | 'Released' | 'Closed' | 'Cancelled';
const STATUSES: StatusTab[] = ['Planned', 'Released', 'Closed', 'Cancelled'];

/** The server sends at most this many orders, newest first. */
const SERVER_LIMIT = 500;

/** Production orders: what is planned, what is on the shop floor, what is done. */
export default function ProductionOrders() {
  const session = useSession();
  const [params, setParams] = useSearchParams();
  const asked = params.get('status');
  const tab: StatusTab = STATUSES.find((s) => s === asked) ?? 'all';
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  // every status in one read, so the tabs can show their counts
  const list = useApi<{ rows: OrderRow[] }>('/production-orders');
  const all = list.data?.rows ?? [];
  const needle = search.trim().toLowerCase();
  const found = needle
    ? all.filter((o) => [String(o.docNum), o.itemCode, o.itemName, o.warehouse, o.remarks, o.salesOrder ? String(o.salesOrder) : ''].some((v) => v && v.toLowerCase().includes(needle)))
    : all;
  const rows = tab === 'all' ? found : found.filter((o) => o.status === tab);
  const shown = rows.slice((page - 1) * limit, page * limit);
  const count = (s: string) => (list.data ? found.filter((o) => o.status === s).length : undefined);

  useEffect(() => { setPage(1); }, [tab, needle, limit, session.branch]);

  const setTab = (id: StatusTab) => {
    const next = new URLSearchParams(params);
    if (id === 'all') next.delete('status'); else next.set('status', id);
    setParams(next, { replace: true });
  };

  function exportCsv() {
    downloadCsv('Production Orders.csv',
      ['No.', 'Item No.', 'Product', 'Branch', 'Planned', 'Completed', 'UoM', 'Warehouse', 'Order date', 'Due date', 'Status'],
      rows.map((o) => [o.docNum, o.itemCode, o.itemName, o.branch, o.plannedQty, o.completedQty, o.uom, o.warehouse, fmtDate(o.orderDate), fmtDate(o.dueDate), o.status]));
  }

  const addButton = session.can('prod', 'Add') ? <Link className="btn" to={PATHS.ProductionOrder}>+ Add Production Order</Link> : undefined;

  return (
    <>
      <PageHeader
        title="Production Orders"
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Production' }, { label: 'Production Orders' }]}
        actions={<>
          <button className="btn2" type="button" disabled={!list.data} onClick={exportCsv}>Export CSV</button>
          <button className="btn2" type="button" onClick={() => window.print()}>Print</button>
          {addButton}
        </>}
      />

      <section className="card" style={{ overflow: 'hidden' }}>
        <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 14, padding: '16px 20px', borderBottom: '1px solid var(--line)', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <StatusTabs value={tab} onChange={setTab}
            tabs={[{ id: 'all', label: 'All', count: list.data ? found.length : undefined }, ...STATUSES.map((s) => ({ id: s, label: s, count: count(s) }))]} />
          <div><label className="lbl" htmlFor="q">Search</label><input id="q" className="in" style={{ width: 240 }} placeholder="No., product or warehouse" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
        </div>

        <Async state={list} label="Loading production orders…" bare rows={5}>
          {() => (rows.length === 0 ? (
            <EmptyState
              title="No production orders here"
              text={needle ? 'Nothing matches the search. Clear it, or try another status.'
                : tab === 'all' ? `Nothing has been planned yet${session.branch !== 'All branches' ? ` for ${session.branch}` : ''}.`
                  : `No order is ${tab.toLowerCase()} right now. Look under All.`}
              action={needle ? <button type="button" className="btn2" onClick={() => setSearch('')}>Clear search</button>
                : tab !== 'all' ? <button type="button" className="btn2" onClick={() => setTab('all')}>Show all</button> : addButton}
            />
          ) : (
            <>
              <TableBox>
                <table>
                  <thead><tr><th>No. ↓</th><th>Product</th><th>Branch</th><th className="r">Planned</th><th className="r">Completed</th><th>Warehouse</th><th>Order date</th><th>Due date</th><th>Status</th></tr></thead>
                  <tbody>
                    {shown.map((o) => {
                      const late = prodIsOpen(o.status) && daysFromToday(o.dueDate) < 0;
                      const pct = o.plannedQty ? Math.round(o.completedQty / o.plannedQty * 100) : 0;
                      return (
                        <tr key={o.docNum}>
                          <td><Link to={productionOrder(o.docNum)} style={{ fontWeight: 600 }}>{o.docNum}</Link></td>
                          <td><div style={{ fontWeight: 600 }}>{o.itemName}</div><div style={{ fontSize: 12, color: 'var(--muted)' }}>{o.itemCode}</div></td>
                          <td>{o.branch}</td>
                          <td className="r">{qty(o.plannedQty)} {o.uom}</td>
                          <td className="r">{qty(o.completedQty)} {o.uom}<span style={{ color: 'var(--muted)' }}> · {pct}%</span></td>
                          <td>{o.warehouse}</td>
                          <td>{fmtDate(o.orderDate)}</td>
                          <td style={late ? { color: '#B91C1C', fontWeight: 600 } : undefined}>{fmtDate(o.dueDate)}{late ? ' · late' : ''}</td>
                          <td><ProdStatusTag status={o.status} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TableBox>
              {all.length >= SERVER_LIMIT && <FootNote>Only the latest {SERVER_LIMIT} orders are listed.</FootNote>}
            </>
          ))}
        </Async>

        {list.data && <Pager page={page} limit={limit} total={rows.length} onPage={setPage} onLimit={setLimit} />}
      </section>
    </>
  );
}
