import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { query } from '../api';
import { FootNote } from '../components/inventory-live';
import { Async, EmptyState, PageHeader, StatusTabs, TableBox, Tag, downloadCsv } from '../components/ui';
import { docNew, invDocDef, refPath } from '../docs';
import { fmtDate, inr, qty } from '../format';
import { useApi } from '../hooks';
import { businessPartner } from '../paths';
import { useSession } from '../session';

interface StockLine {
  code: string; name: string; uom: string; cost: number; wh: string;
  inStock: number; committed: number; ordered: number; reorderAt: number; vendor: string;
}

interface StockMove {
  _id: string; postingDate: string; itemCode: string; itemName: string; warehouse: string;
  qtyIn: number; qtyOut: number; balance: number; doc: string;
  ref?: { kind?: string; type?: string; id?: string | number } | null;
}

interface StockResponse {
  kpis: { value: number; committed: number; ordered: number };
  lines: StockLine[];
  movements: StockMove[];
}

type View = 'wh' | 'mov' | 'low';

const MOVE_STEPS = [30, 100, 200];

const kpiCard = { flex: '1 1 200px', padding: '16px 20px' };
const kpiLabel = { fontSize: 13, color: 'var(--muted)', fontWeight: 500 };
const kpiValue = { fontSize: 20, fontWeight: 600, marginTop: 6 };

/** What is in each warehouse, what is promised and on its way, and the latest stock movements. */
export default function Stock() {
  const session = useSession();
  const [tab, setTab] = useState<View>('wh');
  const [wh, setWh] = useState('all');
  const [search, setSearch] = useState('');
  const [moves, setMoves] = useState(MOVE_STEPS[0]);

  // the warehouses of the branch chosen in the top bar
  const warehouses = session.meta.warehouses.filter((w) => session.branch === 'All branches' || w.branch === session.branch);
  const whKnown = wh === 'all' || warehouses.some((w) => w.code === wh);
  useEffect(() => { if (!whKnown) setWh('all'); }, [whKnown]);

  const stock = useApi<StockResponse>(`/stock${query({ warehouse: whKnown && wh !== 'all' ? wh : '', moves })}`);
  const data = stock.data;

  const all = (data?.lines ?? []).map((l) => {
    const available = l.inStock - l.committed + l.ordered;
    const low = l.reorderAt > 0 && available <= l.reorderAt;
    return { ...l, available, low, buy: Math.max(0, l.reorderAt * 2 - available) };
  });
  const needle = search.trim().toLowerCase();
  const matches = (r: { code: string; name: string }) => !needle || r.code.toLowerCase().includes(needle) || r.name.toLowerCase().includes(needle);
  const rows = all.filter(matches);
  const lowsAll = all.filter((r) => r.low);
  const lows = lowsAll.filter(matches);
  const movements = data?.movements ?? [];

  const canAdd = session.can('stock', 'Add');
  const canSeeMaster = session.can('cust', 'View');
  const canBuy = session.can('buy', 'Add');
  const whText = wh === 'all' ? (session.branch === 'All branches' ? 'all warehouses' : `the ${session.branch} warehouses`) : wh;

  function exportCsv() {
    if (tab === 'wh') {
      downloadCsv('Stock.csv',
        ['Item No.', 'Item', 'UoM', 'Warehouse', 'In stock', 'Committed', 'Ordered', 'Available', 'Reorder at', 'Value', 'Status'],
        rows.map((r) => [r.code, r.name, r.uom, r.wh, r.inStock, r.committed, r.ordered, r.available, r.reorderAt || '', Math.round(r.inStock * r.cost), r.low ? 'Reorder' : 'OK']));
    } else if (tab === 'mov') {
      downloadCsv('Stock movements.csv',
        ['Date', 'Document', 'Item No.', 'Item', 'Warehouse', 'In', 'Out', 'Balance'],
        movements.map((m) => [fmtDate(m.postingDate), m.doc, m.itemCode, m.itemName, m.warehouse, m.qtyIn || '', m.qtyOut || '', m.balance]));
    } else {
      downloadCsv('Stock to reorder.csv',
        ['Item No.', 'Item', 'UoM', 'Warehouse', 'Available', 'Reorder at', 'Suggested to buy', 'Usual vendor'],
        lows.map((r) => [r.code, r.name, r.uom, r.wh, r.available, r.reorderAt, r.buy, r.vendor]));
    }
  }

  const itemName = (code: string, name: string) => {
    const to = canSeeMaster ? refPath({ kind: 'item', id: code }) : null;
    return to ? <Link to={to} style={{ fontWeight: 600 }}>{name}</Link> : <span style={{ fontWeight: 600 }}>{name}</span>;
  };

  return (
    <>
      <PageHeader
        title="Stock"
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Inventory' }, { label: 'Stock' }]}
        actions={<>
          <button className="btn2" type="button" disabled={!data} onClick={exportCsv}>Export CSV</button>
          <button className="btn2" type="button" onClick={() => window.print()}>Print</button>
          {canAdd && <Link className="btn2" to={`${invDocDef('transfer').path}/new`}>Transfer</Link>}
          {canAdd && <Link className="btn" to={`${invDocDef('goodsReceipt').path}/new`}>+ Goods Receipt</Link>}
        </>}
      />

      <section aria-label="Key numbers" style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
        <div className="card" style={kpiCard}>
          <div style={kpiLabel}>Stock value</div>
          <div style={kpiValue}>{data ? inr(data.kpis.value) : '–'}</div>
        </div>
        <div className="card" style={kpiCard}>
          <div style={kpiLabel}>Committed to orders</div>
          <div style={kpiValue}>{data ? inr(data.kpis.committed) : '–'}</div>
        </div>
        <div className="card" style={kpiCard}>
          <div style={kpiLabel}>Ordered from vendors</div>
          <div style={kpiValue}>{data ? inr(data.kpis.ordered) : '–'}</div>
        </div>
        <div className="card" style={kpiCard}>
          <div style={kpiLabel}>At or below reorder level</div>
          <div style={{ ...kpiValue, ...(lowsAll.length ? { color: 'var(--danger-ink)' } : {}) }}>{data ? lowsAll.length : '–'}</div>
        </div>
      </section>

      <section className="card" style={{ overflow: 'hidden' }}>
        <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 14, padding: '14px 20px', borderBottom: '1px solid var(--line)', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <StatusTabs label="Stock view" value={tab} onChange={setTab}
            tabs={[{ id: 'wh', label: 'By warehouse' }, { id: 'mov', label: 'Movements' }, { id: 'low', label: 'At or below reorder level', count: data ? lowsAll.length : undefined }]} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
            {tab !== 'mov' && (
              <div><label className="lbl" htmlFor="q">Search</label><input id="q" className="in" style={{ width: 220 }} placeholder="Item name or number" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
            )}
            <div>
              <label className="lbl" htmlFor="wh">Warehouse</label>
              <select id="wh" className="in" style={{ width: 260 }} value={whKnown ? wh : 'all'} onChange={(e) => setWh(e.target.value)}>
                <option value="all">All warehouses</option>
                {warehouses.map((w) => <option key={w.code} value={w.code}>{w.code} – {w.name}</option>)}
              </select>
            </div>
          </div>
        </div>

        <Async state={stock} label="Loading stock…" bare rows={5}>
          {() => (
            <>
              {tab === 'wh' && (rows.length === 0 ? (
                <EmptyState
                  title={needle ? `Nothing matches “${search.trim()}”` : 'No stock here'}
                  text={needle ? 'Check the spelling, or clear the search to see every item.' : `There is no stock in ${whText}. Stock comes in with a Goods Receipt PO or a Goods Receipt.`}
                  action={needle ? <button type="button" className="btn2" onClick={() => setSearch('')}>Clear search</button> : undefined}
                />
              ) : (
                <>
                  <TableBox>
                    <table>
                      <thead><tr><th>Item</th><th>Warehouse</th><th className="r">In stock</th><th className="r">Committed</th><th className="r">Ordered</th><th className="r">Available</th><th className="r">Reorder at</th><th className="r">Value</th><th>Status</th></tr></thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr key={`${r.code}-${r.wh}`}>
                            <td>
                              {itemName(r.code, r.name)}
                              <div style={{ fontSize: 12, color: 'var(--muted)' }}>{r.code} · {r.uom}</div>
                            </td>
                            <td>{r.wh}</td>
                            <td className="r">{qty(r.inStock)}</td>
                            <td className="r">{qty(r.committed)}</td>
                            <td className="r">{qty(r.ordered)}</td>
                            <td className="r" style={{ fontWeight: 700, ...(r.low ? { color: 'var(--danger-ink)' } : {}) }}>{qty(r.available)}</td>
                            <td className="r">{r.reorderAt ? qty(r.reorderAt) : '–'}</td>
                            <td className="r">{inr(r.inStock * r.cost)}</td>
                            <td>{r.low ? <Tag tone="red">Reorder</Tag> : <Tag tone="green">OK</Tag>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </TableBox>
                  <FootNote>Available = in stock – committed + ordered. “Reorder” shows when the available quantity is at or below the reorder level. Value is at the last cost.</FootNote>
                </>
              ))}

              {tab === 'mov' && (movements.length === 0 ? (
                <EmptyState title="No stock movements yet" text={`Nothing has gone in or out of ${whText}.`} />
              ) : (
                <>
                  <TableBox>
                    <table>
                      <thead><tr><th>Date</th><th>Document</th><th>Item</th><th>Warehouse</th><th className="r">In</th><th className="r">Out</th><th className="r">Balance</th></tr></thead>
                      <tbody>
                        {movements.map((m) => {
                          const to = refPath(m.ref);
                          return (
                            <tr key={m._id}>
                              <td>{fmtDate(m.postingDate)}</td>
                              <td>{to ? <Link to={to}>{m.doc}</Link> : m.doc}</td>
                              <td>{m.itemName}<div style={{ fontSize: 12, color: 'var(--muted)' }}>{m.itemCode}</div></td>
                              <td>{m.warehouse}</td>
                              <td className="r" style={m.qtyIn ? { color: '#166534' } : undefined}>{m.qtyIn ? qty(m.qtyIn) : ''}</td>
                              <td className="r" style={m.qtyOut ? { color: 'var(--danger-ink)' } : undefined}>{m.qtyOut ? qty(m.qtyOut) : ''}</td>
                              <td className="r">{qty(m.balance)}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </TableBox>
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '10px 20px', fontSize: 12, color: 'var(--muted)' }}>
                    <span>The latest {movements.length} stock changes in {whText}, newest first. Balance is what was left in that warehouse.</span>
                    {movements.length >= moves && moves < MOVE_STEPS[MOVE_STEPS.length - 1] && (
                      <button type="button" className="btn2 no-print" style={{ height: 32, fontSize: 13 }} onClick={() => setMoves(MOVE_STEPS[MOVE_STEPS.indexOf(moves) + 1] ?? 200)}>Show more</button>
                    )}
                  </div>
                </>
              ))}

              {tab === 'low' && (lows.length === 0 ? (
                <EmptyState
                  title={needle && lowsAll.length ? `Nothing matches “${search.trim()}”` : 'Nothing needs reordering'}
                  text={needle && lowsAll.length ? 'Clear the search to see every item that needs reordering.' : `Every item in ${whText} is above its reorder level.`}
                  action={needle && lowsAll.length ? <button type="button" className="btn2" onClick={() => setSearch('')}>Clear search</button> : undefined}
                />
              ) : (
                <>
                  <TableBox>
                    <table>
                      <thead><tr><th>Item</th><th>Warehouse</th><th className="r">Available</th><th className="r">Reorder at</th><th className="r">Suggested to buy</th><th>Usual vendor</th>{canBuy && <th aria-label="Buy" />}</tr></thead>
                      <tbody>
                        {lows.map((r) => (
                          <tr key={`${r.code}-${r.wh}`}>
                            <td>
                              {itemName(r.code, r.name)}
                              <div style={{ fontSize: 12, color: 'var(--muted)' }}>{r.code}</div>
                            </td>
                            <td>{r.wh}</td>
                            <td className="r" style={{ color: 'var(--danger-ink)', fontWeight: 700 }}>{qty(r.available)}</td>
                            <td className="r">{qty(r.reorderAt)}</td>
                            <td className="r" style={{ fontWeight: 600 }}>{qty(r.buy)} {r.uom}</td>
                            <td>{r.vendor ? (canSeeMaster ? <Link to={businessPartner(r.vendor)}>{r.vendor}</Link> : r.vendor) : '–'}</td>
                            {canBuy && (
                              <td><Link className="btn2 no-print" to={`${docNew('purchaseOrder')}${query({ bp: r.vendor })}`} style={{ height: 32, fontSize: 13 }}>Add Purchase Order</Link></td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </TableBox>
                  <FootNote>Suggested to buy brings the available quantity up to twice the reorder level.</FootNote>
                </>
              ))}
            </>
          )}
        </Async>
      </section>
    </>
  );
}
