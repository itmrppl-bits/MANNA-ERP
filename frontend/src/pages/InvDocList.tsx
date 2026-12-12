import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { query } from '../api';
import { FootNote, type InvDoc } from '../components/inventory-live';
import { Async, EmptyState, PageHeader, Pager, StatusTag, TableBox, downloadCsv } from '../components/ui';
import { invDocDef, invDocView } from '../docs';
import { fmtDate, inr, inr2, qty } from '../format';
import { useApi } from '../hooks';
import { useSession } from '../session';
import ReceiptFromProduction from '../components/ReceiptFromProduction';

/** The server sends at most this many documents, newest first. */
const SERVER_LIMIT = 500;

/** The list of one kind of warehouse document: transfers, goods receipts, goods issues or countings (see docs.ts). */
export default function InvDocList({ type }: { type: string }) {
  const def = invDocDef(type);
  const session = useSession();
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [fromProduction, setFromProduction] = useState(false);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);

  const list = useApi<{ rows: InvDoc[] }>(`/inventory-docs/${type}${query({ from, to })}`);

  const isTransfer = type === 'transfer';
  const isCounting = type === 'counting';
  const hasValue = type === 'goodsReceipt' || type === 'goodsIssue';
  const dateLabel = isCounting ? 'Count date' : 'Posting date';
  // the column that says what the document was for
  // a receipt or issue for production says so (SAP: Receipt from Production / Issue for Production)
  const fromProd = (d: InvDoc) => (d.baseProduction ? `${type === 'goodsReceipt' ? 'Receipt from' : 'Issue for'} Production Order ${d.baseProduction}` : undefined);
  const about = type === 'goodsIssue' ? { label: 'Reason', of: (d: InvDoc) => fromProd(d) ?? d.reason }
    : type === 'goodsReceipt' ? { label: 'Reference', of: (d: InvDoc) => fromProd(d) ?? d.reference }
      : isCounting ? { label: 'Counted by', of: (d: InvDoc) => d.countedBy }
        : { label: 'Remarks', of: (d: InvDoc) => d.remarks };

  const needle = search.trim().toLowerCase();
  const all = list.data?.rows ?? [];
  const rows = needle
    ? all.filter((d) => [String(d.docNum), d.warehouse, d.toWarehouse, d.reason, d.reference, d.countedBy, d.remarks, d.createdBy, ...d.lines.flatMap((l) => [l.itemCode, l.description])]
      .some((v) => v && v.toLowerCase().includes(needle)))
    : all;
  const shown = rows.slice((page - 1) * limit, page * limit);
  const differing = (d: InvDoc) => d.lines.filter((l) => l.variance).length;

  useEffect(() => { setPage(1); }, [needle, from, to, limit, session.branch]);

  function exportCsv() {
    downloadCsv(`${def.plural}.csv`,
      ['No.', dateLabel, isTransfer ? 'From warehouse' : 'Warehouse', ...(isTransfer ? ['To warehouse'] : []), 'Branch', about.label, 'Rows', 'Items',
        ...(hasValue ? ['Value'] : []), ...(isCounting ? ['Rows that differed', 'Value of differences'] : []), 'Added by', 'Status'],
      rows.map((d) => [d.docNum, fmtDate(d.postingDate), d.warehouse, ...(isTransfer ? [d.toWarehouse] : []), d.branch, about.of(d), d.lines.length,
        d.lines.map((l) => `${l.itemCode} × ${isCounting ? l.countedQty ?? 0 : l.qty}`).join('; '),
        ...(hasValue ? [d.total] : []), ...(isCounting ? [differing(d), d.total] : []), d.createdBy, d.status]));
  }

  const addButton = session.can('stock', 'Add') ? <Link className="btn" to={`${def.path}/new`}>+ Add {def.label}</Link> : undefined;

  return (
    <>
      <PageHeader
        title={def.plural}
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Inventory' }, { label: def.plural }]}
        actions={<>
          <button className="btn2" type="button" disabled={!list.data} onClick={exportCsv}>Export CSV</button>
          <button className="btn2" type="button" onClick={() => window.print()}>Print</button>
          {type === 'goodsReceipt' && session.can('prod', 'Update') && <button className="btn2" type="button" onClick={() => setFromProduction(true)}>+ Receipt from Production</button>}
          {addButton}
        </>}
      />

      <section className="card" style={{ overflow: 'hidden' }}>
        <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, padding: '16px 20px', borderBottom: '1px solid var(--line)', alignItems: 'flex-end', justifyContent: 'flex-end' }}>
          <div><label className="lbl" htmlFor="q">Search</label><input id="q" className="in" style={{ width: 240 }} placeholder="No., warehouse, item or text" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          <div><label className="lbl" htmlFor="d1">From</label><input id="d1" className="in" type="date" style={{ width: 160 }} value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></div>
          <div><label className="lbl" htmlFor="d2">To</label><input id="d2" className="in" type="date" style={{ width: 160 }} value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></div>
        </div>

        <Async state={list} label={`Loading ${def.plural.toLowerCase()}…`} bare rows={5}>
          {() => (rows.length === 0 ? (
            <EmptyState
              title={`No ${def.plural.toLowerCase()} here`}
              text={needle || from || to ? 'Nothing matches the search and dates. Clear them to see every document.'
                : `Nothing has been added yet${session.branch !== 'All branches' ? ` for ${session.branch}` : ''}.`}
              action={needle || from || to
                ? <button type="button" className="btn2" onClick={() => { setSearch(''); setFrom(''); setTo(''); }}>Clear search and dates</button>
                : addButton}
            />
          ) : (
            <>
              <TableBox>
                <table>
                  <thead>
                    <tr>
                      <th>No. ↓</th><th>{dateLabel}</th>
                      {isTransfer ? <><th>From</th><th>To</th></> : <th>Warehouse</th>}
                      <th>Branch</th><th>{about.label}</th><th>Items</th>
                      {hasValue && <th className="r">Value</th>}
                      {isCounting && <><th className="r">Differed</th><th className="r">Value of differences</th></>}
                      <th>Added by</th><th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((d) => {
                      const first = d.lines[0];
                      const text = about.of(d);
                      return (
                        <tr key={d.docNum}>
                          <td><Link to={invDocView(type, d.docNum)} style={{ fontWeight: 600 }}>{d.docNum}</Link></td>
                          <td>{fmtDate(d.postingDate)}</td>
                          {isTransfer ? <><td>{d.warehouse}</td><td>{d.toWarehouse || '–'}</td></> : <td>{d.warehouse}</td>}
                          <td>{d.branch}</td>
                          <td style={{ whiteSpace: 'normal', maxWidth: 260 }}>{text || <span style={{ color: 'var(--faint)' }}>–</span>}</td>
                          <td>
                            {first ? (
                              <>
                                <div style={{ fontWeight: 600 }}>{first.description || first.itemCode}</div>
                                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                                  {d.lines.length > 1 ? `and ${d.lines.length - 1} more` : `${qty(isCounting ? first.countedQty : first.qty)} ${first.uom}${isCounting ? ' counted' : ''}`}
                                </div>
                              </>
                            ) : '–'}
                          </td>
                          {hasValue && <td className="r">{inr(d.total)}</td>}
                          {isCounting && (
                            <>
                              <td className="r">{differing(d)} of {d.lines.length}</td>
                              <td className="r" style={d.total < 0 ? { color: 'var(--danger-ink)' } : undefined}>{d.total < 0 ? `– ${inr2(-d.total)}` : inr2(d.total)}</td>
                            </>
                          )}
                          <td>{d.createdBy || '–'}</td>
                          <td><StatusTag k={d.status} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TableBox>
              {all.length >= SERVER_LIMIT && <FootNote>Only the latest {SERVER_LIMIT} are listed. Set the From and To dates to see older ones.</FootNote>}
            </>
          ))}
        </Async>

        {list.data && <Pager page={page} limit={limit} total={rows.length} onPage={setPage} onLimit={setLimit} />}
      </section>
          {fromProduction && <ReceiptFromProduction onClose={() => setFromProduction(false)} />}
    </>
  );
}
