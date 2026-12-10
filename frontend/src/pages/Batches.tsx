import { useState } from 'react';
import { api, ApiError, query } from '../api';
import { LinesCard, cellIn, toNum, useStockItems } from '../components/inventory-live';
import { Async, EmptyState, ErrorBox, Field, PageHeader, Picker, Segmented, StatusTabs, TableBox, Tag, downloadCsv, useToast } from '../components/ui';
import { daysFromToday, fmtDate, qty, todayYmd } from '../format';
import { useAction, useApi, useDebounced } from '../hooks';
import { useSession } from '../session';

type Kind = 'batch' | 'serial';

interface BatchRow {
  _id: string; kind: Kind; number: string; itemCode: string; itemName?: string; warehouse?: string; qty: number;
  mfgDate?: string; expiryDate?: string; receivedDate?: string; soldTo?: string; status: string;
}

const word = (kind: Kind) => (kind === 'serial' ? 'Serial' : 'Batch');

/** Red when past its expiry date, amber in the last 30 days before it. */
function Expiry({ date }: { date?: string }) {
  if (!date) return <>–</>;
  const days = daysFromToday(date);
  if (days < 0) return <span style={{ color: 'var(--danger-ink)', fontWeight: 600 }}>{fmtDate(date)} · expired</span>;
  if (days <= 30) return <span style={{ color: '#92400E', fontWeight: 600 }}>{fmtDate(date)} · {days === 0 ? 'today' : `in ${days} ${days === 1 ? 'day' : 'days'}`}</span>;
  return <>{fmtDate(date)}</>;
}

/** Batch numbers (with quantity and expiry) and serial numbers (one piece each), with their status. */
export default function Batches() {
  const session = useSession();
  const toast = useToast();
  const canChange = session.can('stock', 'Add');

  /* ----- the list and its filters ----- */
  const [kind, setKind] = useState<'all' | Kind>('all');
  const [search, setSearch] = useState('');
  const [wh, setWh] = useState('all');
  const [status, setStatus] = useState('all');
  const q = useDebounced(search.trim());
  const list = useApi<{ rows: BatchRow[] }>(`/batches${query({ kind: kind === 'all' ? '' : kind, q })}`);

  const warehouses = session.meta.warehouses.filter((w) => session.branch === 'All branches' || w.branch === session.branch);
  const inBranch = (r: BatchRow) => session.branch === 'All branches' || !r.warehouse || warehouses.some((w) => w.code === r.warehouse);
  const rows = (list.data?.rows ?? []).filter((r) => inBranch(r) && (wh === 'all' || r.warehouse === wh) && (status === 'all' || r.status === status));
  const batches = rows.filter((r) => r.kind === 'batch');
  const serials = rows.filter((r) => r.kind === 'serial');
  const filtered = !!q || wh !== 'all' || status !== 'all';
  const clearFilters = () => { setSearch(''); setWh('all'); setStatus('all'); };

  /* ----- add a batch or a serial number ----- */
  const [adding, setAdding] = useState(false);
  const [fKind, setFKind] = useState<Kind>('batch');
  const [number, setNumber] = useState('');
  const [itemCode, setItemCode] = useState('');
  const [fWh, setFWh] = useState('');
  const [fQty, setFQty] = useState('');
  const [mfgDate, setMfgDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [receivedDate, setReceivedDate] = useState(todayYmd());
  const [formError, setFormError] = useState<ApiError | null>(null);
  const items = useStockItems(adding);

  const managed = (items.data?.rows ?? []).filter((i) => i.managedBy === fKind);
  const offered = managed.length ? managed : items.data?.rows ?? [];
  const picked = items.data?.rows.find((i) => i.code === itemCode);
  const fieldError = (f: string) => (formError?.details?.field === f ? formError.message : undefined);

  const openForm = () => {
    setNumber(''); setItemCode(''); setFWh(''); setFQty(''); setMfgDate(''); setExpiryDate(''); setReceivedDate(todayYmd());
    setFormError(null);
    setAdding(true);
  };

  const [add, addBusy] = useAction(async () => {
    setFormError(null);
    const batch = fKind === 'batch';
    const res = await api.post<{ row: BatchRow }>('/batches', {
      kind: fKind, number: number.trim(), itemCode, warehouse: fWh || undefined,
      qty: batch ? toNum(fQty) : undefined,
      mfgDate: batch ? mfgDate || undefined : undefined, expiryDate: batch ? expiryDate || undefined : undefined,
      receivedDate: receivedDate || undefined,
    });
    toast.ok(`${word(res.row.kind)} ${res.row.number} added.`);
    setAdding(false);
    list.reload();
  }, setFormError);

  /* ----- change the status of one row ----- */
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sellId, setSellId] = useState<string | null>(null);
  const [soldTo, setSoldTo] = useState('');
  const [actionError, setActionError] = useState<ApiError | null>(null);

  const [change] = useAction(async (row: BatchRow, next: string, buyer?: string) => {
    setActionError(null);
    setBusyId(row._id);
    try {
      await api.put<{ row: BatchRow }>(`/batches/${row._id}`, { status: next, ...(buyer !== undefined ? { soldTo: buyer } : {}) });
      toast.ok(`${word(row.kind)} ${row.number} is now ${next.toLowerCase()}.`);
      setSellId(null);
      list.reload();
    } finally {
      setBusyId(null);
    }
  }, setActionError);

  function exportCsv() {
    downloadCsv('Batches and serial numbers.csv',
      ['Kind', 'Number', 'Item No.', 'Item', 'Warehouse', 'Qty', 'Mfg date', 'Expiry', 'Received', 'Sold to', 'Status'],
      rows.map((r) => [word(r.kind), r.number, r.itemCode, r.itemName, r.warehouse, r.qty,
        r.mfgDate ? fmtDate(r.mfgDate) : '', r.expiryDate ? fmtDate(r.expiryDate) : '', r.receivedDate ? fmtDate(r.receivedDate) : '', r.soldTo, r.status]));
  }

  const itemCell = (r: BatchRow) => <td>{r.itemName || r.itemCode}<div style={{ fontSize: 12, color: 'var(--muted)' }}>{r.itemCode}</div></td>;
  const small = { height: 32, fontSize: 13 };
  const nothing = (what: string) => (
    <EmptyState
      title={`No ${what} here`}
      text={filtered ? 'Nothing matches the search and filters.' : canChange ? `Add one with “+ Add batch or serial”${what === 'batches' ? ', or type a batch number on a Goods Receipt row' : ''}.` : undefined}
      action={filtered ? <button type="button" className="btn2" onClick={clearFilters}>Clear search and filters</button> : undefined}
    />
  );

  return (
    <>
      <PageHeader
        title="Batches & Serial Numbers"
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Inventory' }, { label: 'Batches & Serials' }]}
        actions={<>
          <button className="btn2" type="button" disabled={!list.data} onClick={exportCsv}>Export CSV</button>
          <button className="btn2" type="button" onClick={() => window.print()}>Print</button>
          {canChange && !adding && <button className="btn" type="button" onClick={openForm}>+ Add batch or serial</button>}
        </>}
      />

      {adding && (
        <section className="card no-print" aria-label="Add a batch or serial number" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 16 }}>Add a {fKind === 'serial' ? 'serial number' : 'batch'}</h2>
            <Segmented label="Kind" value={fKind} onChange={(v) => { setFKind(v); setItemCode(''); setFormError(null); }} options={[['batch', 'Batch'], ['serial', 'Serial number']]} />
          </div>
          {formError && !formError.details?.field && <ErrorBox title="Could not add it." error={formError} />}
          {items.error && <ErrorBox title="Could not get the items." error={items.error} onRetry={items.reload} />}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px 20px' }}>
            <Field label={fKind === 'serial' ? 'Serial no.' : 'Batch no.'} htmlFor="bn" error={fieldError('number')} style={{ flex: '1 1 200px' }}>
              <input id="bn" className="in" value={number} aria-invalid={fieldError('number') ? true : undefined} onChange={(e) => setNumber(e.target.value)} />
            </Field>
            <Field label="Item" htmlFor="bi" error={fieldError('itemCode')}
              hint={picked ? picked.name : items.loading ? 'Getting the items…' : managed.length ? `Items managed by ${fKind === 'serial' ? 'serial number' : 'batch'}` : 'Type a name or number'} style={{ flex: '2 1 260px' }}>
              <Picker id="bi" value={itemCode} options={offered.map((i) => ({ value: i.code, label: i.name, note: i.uom }))} onPick={setItemCode}
                placeholder="Type a name or number" height={40} disabled={!items.data} invalid={!!fieldError('itemCode')} />
            </Field>
            <Field label="Warehouse" htmlFor="bw" error={fieldError('warehouse')} style={{ flex: '1 1 220px' }}>
              <select id="bw" className="in" value={fWh} aria-invalid={fieldError('warehouse') ? true : undefined} onChange={(e) => setFWh(e.target.value)}>
                <option value="">Not in a warehouse</option>
                {warehouses.map((w) => <option key={w.code} value={w.code}>{w.code} – {w.name}</option>)}
              </select>
            </Field>
            {fKind === 'batch' && (
              <>
                <Field label={`Quantity${picked ? ` (${picked.uom})` : ''}`} htmlFor="bq" error={fieldError('qty')} style={{ flex: '1 1 120px' }}>
                  <input id="bq" className="in" style={{ textAlign: 'right' }} inputMode="decimal" placeholder="0" value={fQty} onChange={(e) => setFQty(e.target.value)} />
                </Field>
                <Field label="Mfg date" htmlFor="bm" style={{ flex: '1 1 160px' }}>
                  <input id="bm" className="in" type="date" value={mfgDate} max={expiryDate || undefined} onChange={(e) => setMfgDate(e.target.value)} />
                </Field>
                <Field label="Expiry date" htmlFor="be" style={{ flex: '1 1 160px' }}>
                  <input id="be" className="in" type="date" value={expiryDate} min={mfgDate || undefined} onChange={(e) => setExpiryDate(e.target.value)} />
                </Field>
              </>
            )}
            <Field label="Received date" htmlFor="br" hint={receivedDate ? undefined : 'Left empty, today is used.'} style={{ flex: '1 1 160px' }}>
              <input id="br" className="in" type="date" value={receivedDate} onChange={(e) => setReceivedDate(e.target.value)} />
            </Field>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <button type="button" className="btn" disabled={addBusy} onClick={() => { void add(); }}>{addBusy ? 'Adding…' : 'Add'}</button>
            <button type="button" className="btn2" disabled={addBusy} onClick={() => setAdding(false)}>Cancel</button>
            <span style={{ fontSize: 13, color: 'var(--muted)', flex: '1 1 300px' }}>
              This records the number only; stock does not change. To bring stock in, add a Goods Receipt and type the batch number on its row.
            </span>
          </div>
        </section>
      )}

      <section className="card no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 14, padding: '16px 20px', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <StatusTabs label="Kind" value={kind} onChange={(v) => { setKind(v); setStatus('all'); }}
          tabs={[{ id: 'all', label: 'All' }, { id: 'batch', label: 'Batches' }, { id: 'serial', label: 'Serial numbers' }]} />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
          <div><label className="lbl" htmlFor="q">Search</label><input id="q" className="in" style={{ width: 220 }} placeholder="Number or item" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
          <div>
            <label className="lbl" htmlFor="fw">Warehouse</label>
            <select id="fw" className="in" style={{ width: 220 }} value={wh} onChange={(e) => setWh(e.target.value)}>
              <option value="all">All warehouses</option>
              {warehouses.map((w) => <option key={w.code} value={w.code}>{w.code} – {w.name}</option>)}
            </select>
          </div>
          <div>
            <label className="lbl" htmlFor="fs">Status</label>
            <select id="fs" className="in" style={{ width: 160 }} value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">All statuses</option>
              {kind !== 'serial' && <><option>Released</option><option>Locked</option></>}
              {kind !== 'batch' && <><option>In stock</option><option>Sold</option></>}
            </select>
          </div>
        </div>
      </section>

      {actionError && <ErrorBox title="Could not change the status." error={actionError} />}

      <Async state={list} label="Loading batches and serial numbers…" rows={5}>
        {() => (
          <>
            {kind !== 'serial' && (
              <LinesCard title="Batches" note={`${batches.length} ${batches.length === 1 ? 'batch' : 'batches'}`}>
                {batches.length === 0 ? nothing('batches') : (
                  <TableBox>
                    <table>
                      <thead><tr><th scope="col">Batch</th><th scope="col">Item</th><th scope="col">Warehouse</th><th scope="col">Mfg date</th><th scope="col">Expiry</th><th scope="col" className="r">Qty</th><th scope="col">Status</th>{canChange && <th scope="col" aria-label="Change status" />}</tr></thead>
                      <tbody>
                        {batches.map((b) => (
                          <tr key={b._id}>
                            <td><b>{b.number}</b></td>
                            {itemCell(b)}
                            <td>{b.warehouse || '–'}</td>
                            <td>{fmtDate(b.mfgDate)}</td>
                            <td><Expiry date={b.expiryDate} /></td>
                            <td className="r">{qty(b.qty)}</td>
                            <td><Tag tone={b.status === 'Locked' ? 'red' : 'green'}>{b.status}</Tag></td>
                            {canChange && (
                              <td className="no-print">
                                <button type="button" className="btn2" style={small} disabled={busyId === b._id}
                                  title={b.status === 'Locked' ? 'Mark this batch as released again' : 'Mark this batch as locked, so people know not to use it'}
                                  onClick={() => { void change(b, b.status === 'Locked' ? 'Released' : 'Locked'); }}>
                                  {busyId === b._id ? 'Saving…' : b.status === 'Locked' ? 'Release' : 'Lock'}
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </TableBox>
                )}
              </LinesCard>
            )}

            {kind !== 'batch' && (
              <LinesCard title="Serial numbers" note={`${serials.length} ${serials.length === 1 ? 'serial number' : 'serial numbers'}`}>
                {serials.length === 0 ? nothing('serial numbers') : (
                  <TableBox>
                    <table>
                      <thead><tr><th scope="col">Serial no.</th><th scope="col">Item</th><th scope="col">Warehouse</th><th scope="col">Received</th><th scope="col">Sold to</th><th scope="col">Status</th>{canChange && <th scope="col" aria-label="Change status" />}</tr></thead>
                      <tbody>
                        {serials.map((s) => {
                          const selling = sellId === s._id;
                          const busy = busyId === s._id;
                          return (
                            <tr key={s._id}>
                              <td><b>{s.number}</b></td>
                              {itemCell(s)}
                              <td>{s.warehouse || '–'}</td>
                              <td>{fmtDate(s.receivedDate)}</td>
                              <td>
                                {selling
                                  ? <input className="in" style={{ ...cellIn, width: 200 }} autoFocus placeholder="Customer name" aria-label={`Serial ${s.number} sold to`} value={soldTo} onChange={(e) => setSoldTo(e.target.value)} />
                                  : s.soldTo || '–'}
                              </td>
                              <td>{s.status === 'Sold' ? <Tag tone="gray">{s.status}</Tag> : <Tag tone="blue">{s.status}</Tag>}</td>
                              {canChange && (
                                <td className="no-print">
                                  {selling ? (
                                    <span style={{ display: 'inline-flex', gap: 8 }}>
                                      <button type="button" className="btn" style={small} disabled={busy} onClick={() => { void change(s, 'Sold', soldTo.trim()); }}>{busy ? 'Saving…' : 'Save as sold'}</button>
                                      <button type="button" className="btn2" style={small} disabled={busy} onClick={() => setSellId(null)}>Cancel</button>
                                    </span>
                                  ) : s.status === 'Sold' ? (
                                    <button type="button" className="btn2" style={small} disabled={busy} onClick={() => { void change(s, 'In stock', ''); }}>{busy ? 'Saving…' : 'Back in stock'}</button>
                                  ) : (
                                    <button type="button" className="btn2" style={small} disabled={busy} onClick={() => { setSellId(s._id); setSoldTo(''); setActionError(null); }}>Mark sold</button>
                                  )}
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </TableBox>
                )}
              </LinesCard>
            )}
          </>
        )}
      </Async>
    </>
  );
}
