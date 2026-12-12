import { useEffect, useState, type CSSProperties } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError, query } from '../api';
import { Async, EmptyState, ErrorBox, Field, Loading, PageHeader, TableBox, Tag, downloadCsv, useToast } from '../components/ui';
import { Check, fieldErr, mono, parseAmount } from '../components/master-live';
import { inr, qty } from '../format';
import { useAction, useApi, useDebounced } from '../hooks';
import { businessPartner } from '../paths';
import { useSession } from '../session';

type ManagedBy = 'none' | 'batch' | 'serial';
interface StockRow { warehouse: string; inStock: number; committed: number; ordered: number; reorderAt: number }
interface Item {
  code: string; name: string; group?: string; uom?: string; hsn?: string; gstPct: number; lastCost: number;
  prices?: Record<string, number>; inventoryItem: boolean; salesItem: boolean; purchaseItem: boolean;
  managedBy?: ManagedBy; preferredVendor?: string; stock?: StockRow[]; active: boolean;
  totals?: { inStock: number; committed: number; ordered: number; available: number };
}
interface Vendor { code: string; name: string }

interface FormState {
  code: string; name: string; group: string; uom: string; hsn: string; gstPct: string; lastCost: string;
  prices: Record<string, string>; inventoryItem: boolean; salesItem: boolean; purchaseItem: boolean;
  managedBy: ManagedBy; preferredVendor: string; active: boolean; reorder: Record<string, string>;
}

const money = (n: number) => inr(n, 2);
const available = (s: StockRow) => s.inStock - s.committed + s.ordered;
const pickBtn: CSSProperties = { border: 0, background: 'none', padding: 0, font: 'inherit', textAlign: 'left', cursor: 'pointer' };
const panelCard: CSSProperties = { flex: '2 1 420px', minWidth: 0, padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 16 };

function toForm(item: Item | null, priceLists: string[]): FormState {
  return {
    code: item?.code ?? '', name: item?.name ?? '', group: item?.group ?? '', uom: item?.uom ?? 'Nos', hsn: item?.hsn ?? '',
    gstPct: String(item?.gstPct ?? 18), lastCost: String(item?.lastCost ?? 0),
    prices: Object.fromEntries(priceLists.map((p) => [p, String(item?.prices?.[p] ?? '')])),
    inventoryItem: item?.inventoryItem ?? true, salesItem: item?.salesItem ?? true, purchaseItem: item?.purchaseItem ?? true,
    managedBy: item?.managedBy ?? 'none', preferredVendor: item?.preferredVendor ?? '', active: item?.active ?? true,
    reorder: Object.fromEntries((item?.stock ?? []).map((s) => [s.warehouse, String(s.reorderAt ?? 0)])),
  };
}

/** Add an item, or change one. Item No., "inventory item" and batch/serial tracking are fixed once the item exists. */
function ItemForm({ item, vendors, onDone, onCancel }: { item: Item | null; vendors: Vendor[]; onDone: (code: string) => void; onCancel: () => void }) {
  const session = useSession();
  const toast = useToast();
  const priceLists = [...new Set([...session.meta.priceLists, ...Object.keys(item?.prices ?? {})])];
  const [f, setF] = useState<FormState>(() => toForm(item, priceLists));
  const [error, setError] = useState<ApiError | null>(null);
  const set = (patch: Partial<FormState>) => { setError(null); setF((x) => ({ ...x, ...patch })); };
  const fe = (field: string) => fieldErr(error, field);
  const warehouseName = (code: string) => session.meta.warehouses.find((w) => w.code === code)?.name;

  const [save, busy] = useAction(async () => {
    setError(null);
    if (!item && !f.code.trim()) throw new ApiError(400, 'Type the Item No., like ITM-1001', { field: 'code' });
    if (!f.name.trim()) throw new ApiError(400, 'Type the item description', { field: 'name' });
    const gst = Number(f.gstPct);
    if (f.gstPct.trim() === '' || !(gst >= 0 && gst <= 100)) throw new ApiError(400, 'GST % must be between 0 and 100', { field: 'gstPct' });
    const cost = parseAmount(f.lastCost);
    if (cost === null) throw new ApiError(400, 'Last cost must be 0 or more', { field: 'lastCost' });
    const prices: Record<string, number> = {};
    for (const p of priceLists) {
      const typed = (f.prices[p] ?? '').trim();
      const v = parseAmount(typed);
      if (v === null) throw new ApiError(400, `The ${p} price must be 0 or more`, { field: `price:${p}` });
      // a list left empty gets no price, unless the item had one there and it was cleared
      if (typed !== '' || item?.prices?.[p] !== undefined) prices[p] = v;
    }
    const reorder: { warehouse: string; reorderAt: number }[] = [];
    for (const s of item?.stock ?? []) {
      const v = parseAmount(f.reorder[s.warehouse] ?? '');
      if (v === null) throw new ApiError(400, `The reorder level for ${s.warehouse} must be 0 or more`, { field: `reorder:${s.warehouse}` });
      if (v !== (s.reorderAt ?? 0)) reorder.push({ warehouse: s.warehouse, reorderAt: v });
    }
    const body = {
      name: f.name.trim(), group: f.group.trim(), uom: f.uom.trim(), hsn: f.hsn.trim(), gstPct: gst, lastCost: cost, prices,
      salesItem: f.salesItem, purchaseItem: f.purchaseItem, preferredVendor: f.preferredVendor, active: f.active,
    };
    if (!item) {
      const res = await api.post<{ item: Item }>('/items', { ...body, code: f.code.trim().toUpperCase(), inventoryItem: f.inventoryItem, managedBy: f.inventoryItem ? f.managedBy : 'none' });
      toast.ok(`Item ${res.item.code} added.`);
      onDone(res.item.code);
    } else {
      const res = await api.put<{ item: Item }>(`/items/${encodeURIComponent(item.code)}`, { ...body, ...(reorder.length ? { reorder } : {}) });
      toast.ok(`Item ${res.item.code} saved.`);
      onDone(res.item.code);
    }
  }, setError);

  const knownField = !!error?.details?.field && (['code', 'name', 'gstPct', 'lastCost'].includes(error.details.field) || /^(price|reorder):/.test(error.details.field));
  const row: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: '14px 16px' };

  return (
    <section className="card" aria-label={item ? `Change item ${item.code}` : 'Add an item'} style={panelCard}>
      <div>
        {item && <div style={{ fontSize: 13, color: 'var(--muted)' }}>{item.code}</div>}
        <h2 style={{ margin: '2px 0 0', fontSize: 22 }}>{item ? 'Change item' : 'Add an item'}</h2>
      </div>
      <form onSubmit={(e) => { e.preventDefault(); void save(); }} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={row}>
          {!item && (
            <Field label="Item No." htmlFor="it-code" error={fe('code')} hint="2–20 letters, digits or dashes. It cannot change later." style={{ flex: '1 1 160px' }}>
              <input id="it-code" className="in" style={{ ...mono, textTransform: 'uppercase' }} value={f.code} maxLength={20} aria-invalid={fe('code') ? true : undefined} onChange={(e) => set({ code: e.target.value })} />
            </Field>
          )}
          <Field label="Item group" htmlFor="it-group" style={{ flex: '1 1 160px' }}>
            <input id="it-group" className="in" list="it-groups" value={f.group} maxLength={40} onChange={(e) => set({ group: e.target.value })} />
            <datalist id="it-groups">{session.meta.itemGroups.map((g) => <option key={g} value={g} />)}</datalist>
          </Field>
        </div>
        <Field label="Description" htmlFor="it-name" error={fe('name')}>
          <input id="it-name" className="in" value={f.name} maxLength={120} aria-invalid={fe('name') ? true : undefined} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <div style={row}>
          <Field label="UoM" htmlFor="it-uom" style={{ flex: '1 1 90px' }}><input id="it-uom" className="in" value={f.uom} maxLength={12} onChange={(e) => set({ uom: e.target.value })} /></Field>
          <Field label="HSN" htmlFor="it-hsn" style={{ flex: '1 1 90px' }}><input id="it-hsn" className="in" value={f.hsn} maxLength={10} onChange={(e) => set({ hsn: e.target.value })} /></Field>
          <Field label="GST %" htmlFor="it-gst" error={fe('gstPct')} style={{ flex: '1 1 90px' }}>
            <input id="it-gst" className="in" style={{ textAlign: 'right' }} inputMode="decimal" value={f.gstPct} aria-invalid={fe('gstPct') ? true : undefined} onChange={(e) => set({ gstPct: e.target.value })} />
          </Field>
          <Field label="Last cost (₹)" htmlFor="it-cost" error={fe('lastCost')} style={{ flex: '1 1 110px' }}>
            <input id="it-cost" className="in" style={{ textAlign: 'right' }} inputMode="decimal" value={f.lastCost} aria-invalid={fe('lastCost') ? true : undefined} onChange={(e) => set({ lastCost: e.target.value })} />
          </Field>
        </div>

        <div>
          <div className="lbl">Price per price list (₹)</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 8 }}>
            {priceLists.map((p) => (
              <div key={p}>
                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, background: 'var(--th-bg)', border: '1px solid var(--line)', borderRadius: 8, padding: '6px 8px 6px 12px', fontSize: 14 }}>
                  <span style={{ color: 'var(--label)' }}>{p}</span>
                  <input className="in" style={{ height: 32, width: 110, textAlign: 'right' }} inputMode="decimal" placeholder="0.00" value={f.prices[p] ?? ''} aria-invalid={fe(`price:${p}`) ? true : undefined}
                    onChange={(e) => set({ prices: { ...f.prices, [p]: e.target.value } })} />
                </label>
                {fe(`price:${p}`) && <div className="field-err">{fe(`price:${p}`)}</div>}
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0 20px' }}>
          {!item && <Check checked={f.inventoryItem} onChange={(on) => set({ inventoryItem: on })}>Inventory item</Check>}
          <Check checked={f.salesItem} onChange={(on) => set({ salesItem: on })}>Sales item</Check>
          <Check checked={f.purchaseItem} onChange={(on) => set({ purchaseItem: on })}>Purchase item</Check>
          <Check checked={f.active} onChange={(on) => set({ active: on })}>Active</Check>
        </div>

        <div style={row}>
          {!item && f.inventoryItem && (
            <Field label="Stock is tracked by" htmlFor="it-managed" hint="This cannot change once the item is added." style={{ flex: '1 1 160px' }}>
              <select id="it-managed" className="in" value={f.managedBy} onChange={(e) => set({ managedBy: e.target.value as ManagedBy })}>
                <option value="none">Quantity only</option><option value="batch">Batches</option><option value="serial">Serial numbers</option>
              </select>
            </Field>
          )}
          <Field label="Preferred vendor" htmlFor="it-vendor" style={{ flex: '1 1 200px' }}>
            <select id="it-vendor" className="in" value={f.preferredVendor} onChange={(e) => set({ preferredVendor: e.target.value })}>
              <option value="">None</option>
              {f.preferredVendor && !vendors.some((v) => v.code === f.preferredVendor) && <option value={f.preferredVendor}>{f.preferredVendor}</option>}
              {vendors.map((v) => <option key={v.code} value={v.code}>{v.code} – {v.name}</option>)}
            </select>
          </Field>
        </div>

        {item && (item.stock ?? []).length > 0 && (
          <div>
            <div className="lbl">Reorder level by warehouse ({item.uom})</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 8 }}>
              {(item.stock ?? []).map((s) => (
                <div key={s.warehouse}>
                  <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, background: 'var(--th-bg)', border: '1px solid var(--line)', borderRadius: 8, padding: '6px 8px 6px 12px', fontSize: 14 }}>
                    <span style={{ color: 'var(--label)' }} title={warehouseName(s.warehouse)}>{s.warehouse}</span>
                    <input className="in" style={{ height: 32, width: 100, textAlign: 'right' }} inputMode="decimal" value={f.reorder[s.warehouse] ?? ''} aria-invalid={fe(`reorder:${s.warehouse}`) ? true : undefined}
                      onChange={(e) => set({ reorder: { ...f.reorder, [s.warehouse]: e.target.value } })} />
                  </label>
                  {fe(`reorder:${s.warehouse}`) && <div className="field-err">{fe(`reorder:${s.warehouse}`)}</div>}
                </div>
              ))}
            </div>
          </div>
        )}
        {!item && (
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>
            {f.inventoryItem ? 'An inventory item starts with 0 in every warehouse. Stock comes in with a Goods Receipt or a Goods Receipt PO.' : 'No stock is kept for an item that is not an inventory item (a service, for example).'}
          </div>
        )}

        {error && !knownField && <ErrorBox title={item ? 'Not saved.' : 'Not added.'} error={error} />}
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="submit" className="btn" disabled={busy}>{busy ? 'Saving…' : item ? 'Save' : 'Add item'}</button>
          <button type="button" className="btn2" disabled={busy} onClick={onCancel}>Cancel</button>
        </div>
      </form>
    </section>
  );
}

function ItemView({ item, vendors, onChange }: { item: Item; vendors: Vendor[]; onChange?: () => void }) {
  const session = useSession();
  const stock = item.stock ?? [];
  const priceLists = [...new Set([...session.meta.priceLists, ...Object.keys(item.prices ?? {})])];
  const warehouseName = (code: string) => session.meta.warehouses.find((w) => w.code === code)?.name;
  const vendor = vendors.find((v) => v.code === item.preferredVendor);
  const tags = [item.inventoryItem && 'Inventory item', item.salesItem && 'Sales item', item.purchaseItem && 'Purchase item',
    item.managedBy === 'batch' && 'Tracked by batch', item.managedBy === 'serial' && 'Tracked by serial number'].filter((t): t is string => !!t);

  return (
    <section className="card" aria-label={`Item ${item.code}`} style={panelCard}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13, color: 'var(--muted)' }}>{item.code}{item.group ? ` · ${item.group}` : ''}</div>
          <h2 style={{ margin: '2px 0 0', fontSize: 22 }}>{item.name}</h2>
        </div>
        {onChange && <button type="button" className="btn2 no-print" onClick={onChange}>Change</button>}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {tags.map((t) => <span key={t} className="tag" style={{ background: '#E4F5E9', color: '#166534' }}>{t}</span>)}
        {!item.active && <Tag tone="gray">Inactive</Tag>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: '12px 20px', fontSize: 14 }}>
        <div><div className="lbl">UoM</div>{item.uom || '–'}</div>
        <div><div className="lbl">GST rate</div>{item.gstPct}%</div>
        <div><div className="lbl">Last cost</div>{money(item.lastCost)}</div>
        <div><div className="lbl">HSN</div>{item.hsn || '–'}</div>
        <div style={{ gridColumn: 'span 2' }}>
          <div className="lbl">Preferred vendor</div>
          {item.preferredVendor ? <Link to={businessPartner(item.preferredVendor)}>{vendor ? `${vendor.name} (${vendor.code})` : item.preferredVendor}</Link> : '–'}
        </div>
      </div>
      <div>
        <div className="lbl">Price per price list</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 8 }}>
          {priceLists.map((p) => (
            <div key={p} style={{ display: 'flex', justifyContent: 'space-between', background: 'var(--th-bg)', border: '1px solid var(--line)', borderRadius: 8, padding: '8px 12px', fontSize: 14 }}>
              <span style={{ color: 'var(--label)' }}>{p}</span>
              {item.prices?.[p] ? <b>{money(item.prices[p])}</b> : <span style={{ color: 'var(--muted)' }}>No price</span>}
            </div>
          ))}
        </div>
      </div>
      <div>
        <div className="lbl">Stock by warehouse</div>
        {!item.inventoryItem ? (
          <div style={{ fontSize: 14, color: 'var(--muted)' }}>Not an inventory item: no stock is kept for it.</div>
        ) : stock.length === 0 ? (
          <div style={{ fontSize: 14, color: 'var(--muted)' }}>No warehouse holds this item yet.</div>
        ) : (
          <>
            <div style={{ overflowX: 'auto', border: '1px solid var(--line)', borderRadius: 10 }}>
              <table style={{ fontSize: 13 }}>
                <thead><tr><th>Warehouse</th><th className="r">In stock</th><th className="r">Committed</th><th className="r">Ordered</th><th className="r">Available</th><th className="r">Reorder at</th></tr></thead>
                <tbody>
                  {stock.map((s) => (
                    <tr key={s.warehouse}>
                      <td title={warehouseName(s.warehouse)}>{s.warehouse}</td>
                      <td className="r">{qty(s.inStock)}</td><td className="r">{qty(s.committed)}</td><td className="r">{qty(s.ordered)}</td>
                      <td className="r" style={{ fontWeight: 700, ...(available(s) <= 0 ? { color: '#991B1B' } : {}) }}>{qty(available(s))}</td>
                      <td className="r" style={s.reorderAt > 0 && s.inStock <= s.reorderAt ? { color: '#B45309', fontWeight: 600 } : undefined}>{s.reorderAt ? qty(s.reorderAt) : '–'}</td>
                    </tr>
                  ))}
                </tbody>
                {item.totals && stock.length > 1 && (
                  <tfoot>
                    <tr style={{ fontWeight: 700, background: 'var(--th-bg)' }}>
                      <td>All</td><td className="r">{qty(item.totals.inStock)}</td><td className="r">{qty(item.totals.committed)}</td><td className="r">{qty(item.totals.ordered)}</td>
                      <td className="r">{qty(item.totals.available)}</td><td></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>Available = in stock – committed + ordered. A reorder level in amber means the stock is at or below it.</div>
          </>
        )}
      </div>
    </section>
  );
}

/** Items: what is sold, bought and kept in stock, with prices per price list and stock per warehouse. */
export default function Items() {
  const session = useSession();
  const [params, setParams] = useSearchParams();
  const wanted = params.get('item') || '';
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('');
  const [inactive, setInactive] = useState(false);
  const [mode, setMode] = useState<'view' | 'edit' | 'add'>('view');
  const q = useDebounced(search.trim());

  const filters = { q, group, active: inactive ? '' : 'true' };
  const list = useApi<{ rows: Item[] }>(`/items${query(filters)}`);
  // an item opens in a pop-up when it is clicked; nothing is open until then
  const sel = wanted;
  const detail = useApi<{ item: Item }>(sel && mode !== 'add' ? `/items/${encodeURIComponent(sel)}` : null);
  const vendorList = useApi<{ rows: Vendor[] }>('/lookup/partners?type=vendor');
  const vendors = vendorList.data?.rows ?? [];
  const groups = [...new Set([...session.meta.itemGroups, ...(list.data?.rows ?? []).map((i) => i.group ?? ''), group].filter(Boolean))].sort();
  const narrowed = !!q || !!group;

  const pick = (code: string) => {
    const next = new URLSearchParams(params);
    next.set('item', code);
    setParams(next, { replace: true });
    setMode('view');
  };

  const close = () => {
    const next = new URLSearchParams(params);
    next.delete('item');
    setParams(next, { replace: true });
    setMode('view');
  };
  const popupOpen = mode === 'add' || !!sel;
  useEffect(() => {
    if (!popupOpen) return undefined;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [popupOpen, params]);

  const exportCsv = () => {
    if (!list.data) return;
    const lists = session.meta.priceLists;
    downloadCsv('Items.csv',
      ['Item No.', 'Description', 'Group', 'UoM', 'HSN', 'GST %', 'Last cost', ...lists.map((p) => `Price ${p}`), 'In stock', 'Committed', 'Ordered', 'Available', 'Status'],
      list.data.rows.map((i) => [i.code, i.name, i.group, i.uom, i.hsn, i.gstPct, i.lastCost, ...lists.map((p) => i.prices?.[p]),
        i.totals?.inStock, i.totals?.committed, i.totals?.ordered, i.totals?.available, i.active ? 'Active' : 'Inactive']));
  };

  return (
    <>
      <PageHeader
        title="Items"
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Master Data' }, { label: 'Items' }]}
        actions={<>
          <button className="btn2" type="button" onClick={exportCsv} disabled={!list.data || list.data.rows.length === 0}>Export CSV</button>
          <button className="btn2" type="button" onClick={() => window.print()}>Print</button>
          {session.can('cust', 'Add') && mode !== 'add' && <button className="btn" type="button" onClick={() => setMode('add')}>+ Add item</button>}
        </>}
      />

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'flex-start' }}>
        <section className="card" style={{ flex: '3 1 520px', minWidth: 0, overflow: 'hidden' }}>
          <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 14, padding: '14px 20px', borderBottom: '1px solid var(--line)', alignItems: 'flex-end' }}>
            <div style={{ flex: '2 1 200px' }}><label className="lbl" htmlFor="it-q">Search</label><input id="it-q" className="in" placeholder="Item No. or description" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
            <div style={{ flex: '1 1 160px' }}>
              <label className="lbl" htmlFor="it-g">Item group</label>
              <select id="it-g" className="in" value={group} onChange={(e) => setGroup(e.target.value)}>
                <option value="">All groups</option>
                {groups.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
            <Check checked={inactive} onChange={setInactive}>Show inactive</Check>
          </div>
          <Async state={list} label="Loading items…" bare rows={6}>
            {(data) => (data.rows.length === 0 ? (
              <EmptyState
                title="No items here"
                text={narrowed ? 'Nothing matches the search and group.' : `No items have been added yet.${inactive ? '' : ' Tick “Show inactive” to see the ones switched off.'}`}
                action={narrowed ? <button type="button" className="btn2" onClick={() => { setSearch(''); setGroup(''); }}>Clear the filters</button>
                  : session.can('cust', 'Add') && mode !== 'add' ? <button type="button" className="btn" onClick={() => setMode('add')}>+ Add item</button> : undefined}
              />
            ) : (
              <TableBox>
                <table>
                  <thead><tr><th>Item</th><th>Group</th><th>UoM</th><th className="r">GST</th><th className="r">Available (all)</th></tr></thead>
                  <tbody>
                    {data.rows.map((i) => {
                      const on = mode !== 'add' && i.code === sel;
                      const avail = i.totals?.available ?? 0;
                      return (
                        <tr key={i.code} style={on ? { background: 'var(--accent-soft)' } : undefined}>
                          <td>
                            <button type="button" onClick={() => pick(i.code)} aria-pressed={on} style={pickBtn}>
                              <div style={{ fontWeight: 600, color: 'var(--link)' }}>{i.name}</div>
                              <div style={{ fontSize: 12, color: 'var(--muted)' }}>{i.code}{i.active ? '' : ' · inactive'}</div>
                            </button>
                          </td>
                          <td>{i.group || '–'}</td>
                          <td>{i.uom || '–'}</td>
                          <td className="r">{i.gstPct}%</td>
                          <td className="r" style={i.inventoryItem && avail <= 0 ? { color: '#991B1B', fontWeight: 600 } : undefined}>{i.inventoryItem ? `${qty(avail)} ${i.uom ?? ''}` : '–'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TableBox>
            ))}
          </Async>
        </section>

        {popupOpen && (
        <div className="dlg-wrap no-print">
          <div className="dlg-backdrop" aria-hidden="true" onClick={close} />
          <div className="dlg item-dlg" role="dialog" aria-modal="true" aria-label={mode === 'add' ? 'Add an item' : `Item ${sel}`}>
            <button type="button" className="tb item-dlg-close" aria-label="Close" onClick={close}>✕</button>
        {mode === 'add' ? (
          <ItemForm key="new" item={null} vendors={vendors} onCancel={() => setMode('view')}
            onDone={(code) => { pick(code); list.reload(); }} />
        ) : !sel ? null : detail.data ? (
          mode === 'edit' && session.can('cust', 'Update') ? (
            <ItemForm key={detail.data.item.code} item={detail.data.item} vendors={vendors} onCancel={() => setMode('view')}
              onDone={() => { setMode('view'); detail.reload(); list.reload(); }} />
          ) : (
            <ItemView item={detail.data.item} vendors={vendors} onChange={session.can('cust', 'Update') ? () => setMode('edit') : undefined} />
          )
        ) : (
          <section className="card" style={panelCard}>
            {detail.error
              ? <ErrorBox error={detail.error} onRetry={detail.error.status === 404 || detail.error.status === 403 ? undefined : detail.reload} />
              : <Loading label="Loading the item…" bare />}
          </section>
        )}
          </div>
        </div>
        )}
      </div>
    </>
  );
}
