import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError, query } from '../api';
import { FootNote, GridField, LinesCard, SumLine, round2, stockIn, toNum, useStockItems, useWarehouses, whOptions } from '../components/inventory-live';
import { Banner, EmptyState, ErrorBox, FieldGrid, Loading, PageHeader, Picker, Segmented, TableBox, Tag, useToast } from '../components/ui';
import { SpecialComponents, compPayload, type CompRow } from '../components/special-components';
import { docView } from '../docs';
import { fmtDate, inr2, qty, todayYmd, ymd } from '../format';
import { useAction, useApi } from '../hooks';
import { PATHS, productionOrder } from '../paths';
import { useSession } from '../session';

interface BomLine { type: string; itemCode: string; description: string; qty: number; uom: string; warehouse?: string }
interface Bom { itemCode: string; itemName: string; quantity: number; uom: string; warehouse?: string; lines: BomLine[]; unitCost: number }

const KNOWN_FIELDS = ['itemCode', 'plannedQty', 'warehouse', 'dueDate', 'salesOrder'];

/** The sales order a production order is made for, as the document API answers it. */
interface SalesOrderInfo {
  doc: {
    docNum: number; bpCode: string; bpName: string; dueDate: string; status: string;
    lines: { lineNum: number; itemCode: string; description: string; qty: number; uom: string }[];
  };
  production?: { docNum: number; itemCode: string; plannedQty: number; status: string }[];
}

/** Plan a production order: a product that has a Bill of Materials, how many, by when, into which warehouse. */
export default function ProductionOrderNew() {
  const session = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const boms = useApi<{ rows: Bom[] }>('/boms');
  const whs = useWarehouses();
  const items = useStockItems();

  /** Standard: from the Bill of Materials. Special: components typed for this order (SAP's special production order). */
  const [kind, setKind] = useState<'Standard' | 'Special'>(params.get('kind') === 'Special' ? 'Special' : 'Standard');
  const [comps, setComps] = useState<CompRow[]>([]);
  const [fromWh, setFromWh] = useState('');
  const [itemCode, setItemCode] = useState(params.get('item') || '');
  const [plannedQty, setPlannedQty] = useState('');
  const [orderDate, setOrderDate] = useState(todayYmd());
  const [dueDate, setDueDate] = useState(todayYmd());
  const [warehouse, setWarehouse] = useState('');
  /** ?salesOrder=… when opened from a sales order's "Production Order" button */
  const forSO = (params.get('salesOrder') || '').replace(/\D/g, '');
  const [salesOrder, setSalesOrder] = useState(forSO);
  const so = useApi<SalesOrderInfo>(forSO && session.can('so', 'View') ? `/docs/salesOrder/${forSO}` : null);
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState<ApiError | null>(null);

  // the product is received in a warehouse of the branch chosen in the top bar
  const allowed = useMemo(
    () => (whs.data?.rows ?? []).filter((w) => w.active !== false && (session.branch === 'All branches' || w.branch === session.branch)),
    [whs.data, session.branch],
  );
  const branchDefault = session.meta.branches.find((b) => b.name === session.branch)?.defaultWarehouse;
  const special = kind === 'Special';
  const bom = special ? undefined : boms.data?.rows.find((b) => b.itemCode === itemCode);
  const chosenWh = allowed.some((w) => w.code === warehouse) ? warehouse : '';

  // a newly chosen product brings the warehouse of its Bill of Materials
  const appliedFor = useRef('');
  useEffect(() => {
    if (!bom || !whs.data || appliedFor.current === bom.itemCode) return;
    appliedFor.current = bom.itemCode;
    const ok = (code?: string) => !!code && allowed.some((w) => w.code === code);
    setWarehouse((cur) => (ok(bom.warehouse) ? bom.warehouse ?? '' : ok(cur) ? cur : ok(branchDefault) ? branchDefault ?? '' : ''));
  }, [bom, whs.data, allowed, branchDefault]);

  /** each row of the sales order: how much is already planned in production orders, and what is left to make */
  const soLines = useMemo(() => {
    if (!so.data) return [];
    const made = (so.data.production ?? []).filter((p) => p.status !== 'Cancelled');
    return so.data.doc.lines.map((l) => {
      const already = round2(made.filter((p) => p.itemCode === l.itemCode).reduce((t, p) => t + p.plannedQty, 0));
      return { ...l, already, toMake: Math.max(0, round2(l.qty - already)), hasBom: !!boms.data?.rows.some((b) => b.itemCode === l.itemCode) };
    });
  }, [so.data, boms.data]);

  const pickLine = (l: (typeof soLines)[number]) => {
    setItemCode(l.itemCode);
    setPlannedQty(String(l.toMake || l.qty));
    // made in time for the sales order's delivery date, unless that has passed
    const due = so.data ? ymd(so.data.doc.dueDate) : '';
    if (due && due >= todayYmd()) setDueDate(due);
  };
  // one row left to make: pick it straight away
  const autoPicked = useRef(false);
  useEffect(() => {
    if (autoPicked.current || !so.data || !boms.data || itemCode) return;
    autoPicked.current = true;
    const makeable = soLines.filter((l) => l.hasBom && l.toMake > 0);
    if (makeable.length === 1) pickLine(makeable[0]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [so.data, boms.data, soLines, itemCode]);

  const itemMap = useMemo(() => new Map((items.data?.rows ?? []).map((i) => [i.code, i])), [items.data]);
  const planned = toNum(plannedQty);
  const components = (bom?.lines ?? []).filter((l) => l.type === 'Item').map((l) => {
    const perUnit = l.qty / (bom?.quantity || 1);
    const from = l.warehouse || chosenWh;
    const needed = round2(perUnit * planned);
    const inStock = from ? stockIn(itemMap.get(l.itemCode), from) : 0;
    return { ...l, base: round2(perUnit), needed, from, inStock, shortBy: from && planned > 0 ? Math.max(0, round2(needed - inStock)) : 0 };
  });
  const anyShort = components.some((c) => c.shortBy > 0);

  const [add, busy] = useAction(async () => {
    setError(null);
    const res = await api.post<{ order: { docNum: number } }>('/production-orders', {
      kind, itemCode, plannedQty: toNum(plannedQty), warehouse: chosenWh, orderDate: orderDate || undefined, dueDate: dueDate || undefined,
      salesOrder: salesOrder.trim() ? toNum(salesOrder) : undefined, remarks: remarks.trim() || undefined,
      components: special ? compPayload(comps) : undefined,
    });
    toast.ok(`Production Order ${res.order.docNum} added.`);
    navigate(productionOrder(res.order.docNum));
  }, (e) => {
    setError(e);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // SAP's way: one special order per sales-order row, each starting with that row's item (the customer's tyre) from a warehouse
  const [makeAll, makingAll] = useAction(async () => {
    setError(null);
    const res = await api.post<{ made: number[] }>(`/production-orders/from-sales-order/${forSO}`, { fromWarehouse: fromWh || undefined, warehouse: chosenWh || undefined });
    toast.ok(`${res.made.length} special production order${res.made.length === 1 ? '' : 's'} added: ${res.made.join(', ')}. Add the materials on each before releasing it.`);
    navigate(res.made.length === 1 ? productionOrder(res.made[0]) : PATHS.ProductionOrders);
  }, setError);

  const fieldError = (f: string) => (error?.details?.field === f ? error.message : undefined);
  const beside = !!error?.details?.field && KNOWN_FIELDS.includes(error.details.field);
  const crumbs = [{ label: 'Home', to: '/' }, { label: 'Production' }, { label: 'Production Orders', to: PATHS.ProductionOrders }, { label: 'Add' }];
  const backTo = forSO ? docView('salesOrder', forSO) : PATHS.ProductionOrders;
  const back = <Link className="btn2" to={backTo}>{forSO ? `Back to Sales Order ${forSO}` : 'Back to Production Orders'}</Link>;

  if (!session.can('prod', 'Add')) {
    return (
      <>
        <PageHeader title="Production Order" crumbs={crumbs} />
        <Banner tone="error" action={back}>Your role ({session.user.role}) may not add production orders. Ask an administrator for “Add” on Production.</Banner>
      </>
    );
  }
  const readError = boms.error ?? whs.error ?? items.error;
  if (readError) {
    return (
      <>
        <PageHeader title="Production Order" crumbs={crumbs} />
        <ErrorBox error={readError} onRetry={() => { boms.reload(); whs.reload(); items.reload(); }} />
      </>
    );
  }
  if (!boms.data || !whs.data || !items.data) {
    return (
      <>
        <PageHeader title="Production Order" crumbs={crumbs} />
        <Loading label="Getting products, warehouses and stock…" />
      </>
    );
  }
  if (boms.data.rows.length === 0 && !special) {
    return (
      <>
        <PageHeader title="Production Order" crumbs={crumbs} />
        <Banner tone="warn" action={<><button type="button" className="btn" onClick={() => setKind('Special')}>Make a special order</button><Link className="btn2" to={PATHS.BOM}>Open Bill of Materials</Link></>}>
          No product has a Bill of Materials yet. Add one, or make a special order with its components typed for the job.
        </Banner>
      </>
    );
  }

  const productError = fieldError('itemCode') ?? (!special && itemCode && !bom ? `${itemCode} has no Bill of Materials. Choose another product, make a special order, or add its Bill of Materials first.` : undefined);
  const product = items.data.rows.find((i) => i.code === itemCode);

  return (
    <>
      <PageHeader title="Production Order" crumbs={crumbs} tag={<Tag tone="gray">New</Tag>}
        actions={<Segmented label="Kind of order" value={kind} onChange={(k) => { setError(null); setKind(k); }} options={[['Standard', 'Standard (Bill of Materials)'], ['Special', 'Special (components typed)']]} />} />

      {error && !beside && <ErrorBox title="Could not add the Production Order." error={error} />}

      {forSO && so.error && <ErrorBox title={`Could not read Sales Order ${forSO}.`} error={so.error} onRetry={so.reload} />}
      {so.data && (
        <LinesCard title={`For Sales Order ${so.data.doc.docNum}`}
          note={<><Link to={docView('salesOrder', so.data.doc.docNum)}>{so.data.doc.bpName}</Link> · delivery {fmtDate(so.data.doc.dueDate)}{so.data.doc.status !== 'open' ? ` · ${so.data.doc.status}` : ''}</>}>
          {so.data.doc.status !== 'open' && (
            <div style={{ padding: '10px 20px', fontSize: 13, color: 'var(--danger-ink)', fontWeight: 600 }}>This sales order is {so.data.doc.status}. You can still plan production for it.</div>
          )}
          <TableBox>
            <table>
              <thead><tr><th scope="col">Item No.</th><th scope="col">Description</th><th scope="col" className="r">Ordered</th><th scope="col" className="r">Already planned</th><th scope="col" className="r">To make</th><th scope="col" /></tr></thead>
              <tbody>
                {soLines.map((l) => (
                  <tr key={l.lineNum} style={itemCode === l.itemCode ? { background: 'var(--accent-soft)' } : undefined}>
                    <td>{l.itemCode}</td>
                    <td><b>{l.description}</b></td>
                    <td className="r">{qty(l.qty)} {l.uom}</td>
                    <td className="r">{l.already ? `${qty(l.already)} ${l.uom}` : '–'}</td>
                    <td className="r">{l.toMake ? <b>{qty(l.toMake)} {l.uom}</b> : <span style={{ color: 'var(--muted)' }}>All planned</span>}</td>
                    <td className="r">
                      {!l.hasBom && !special ? <span style={{ fontSize: 12, color: 'var(--muted)' }}>No Bill of Materials – make it as a special order</span>
                        : itemCode === l.itemCode ? <Tag tone="green">Chosen</Tag>
                          : <button type="button" className="btn2" style={{ height: 32 }} onClick={() => pickLine(l)}>Make this</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableBox>
          {!soLines.some((l) => l.hasBom) && !special && <FootNote>None of these items has a Bill of Materials. Switch to Special to make them with components typed for each job.</FootNote>}
          {special && session.can('prod', 'Add') && (
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', gap: 10, padding: '12px 16px', borderTop: '1px solid var(--line)' }}>
              <div>
                <label className="lbl" htmlFor="pfw">Take each row&apos;s item from</label>
                <select id="pfw" className="in" style={{ width: 220 }} value={fromWh} onChange={(e) => setFromWh(e.target.value)}>
                  <option value="">Nothing (type components later)</option>
                  {whOptions(whs.data.rows.filter((w) => w.active !== false))}
                </select>
              </div>
              <button type="button" className="btn" disabled={makingAll} onClick={() => { void makeAll(); }}>{makingAll ? 'Adding…' : 'Make a special order for every row'}</button>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>As in SAP: one order per row, e.g. the customer&apos;s tyre from CUSTIN. Add the materials on each order, then release it.</span>
            </div>
          )}
        </LinesCard>
      )}

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
        <FieldGrid style={{ alignItems: 'start' }}>
          <GridField label="Product" htmlFor="pp" error={productError} hint={special ? (product?.name ?? 'Any stock item, e.g. RETREADING CHARGES 155*12') : bom ? bom.itemName : 'Only products with a Bill of Materials are listed'}>
            <Picker id="pp" value={itemCode} placeholder="Type a name or number" invalid={!!productError}
              options={special ? items.data.rows.map((i) => ({ value: i.code, label: i.name, note: i.uom }))
                : boms.data.rows.map((b) => ({ value: b.itemCode, label: b.itemName, note: `${inr2(b.unitCost)} per ${b.uom}` }))} onPick={setItemCode} />
          </GridField>
          <GridField label="Planned quantity" htmlFor="pq" error={fieldError('plannedQty')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input id="pq" className="in" style={{ height: 32, width: 140, textAlign: 'right' }} inputMode="decimal" value={plannedQty} aria-invalid={fieldError('plannedQty') ? true : undefined} onChange={(e) => setPlannedQty(e.target.value)} />
              <span>{bom?.uom ?? product?.uom}</span>
            </div>
          </GridField>
          <GridField label="Warehouse" htmlFor="pw" error={fieldError('warehouse')} hint="Where the finished product is received">
            <select id="pw" className="in" style={{ height: 32 }} value={chosenWh} aria-invalid={fieldError('warehouse') ? true : undefined} onChange={(e) => setWarehouse(e.target.value)}>
              <option value="">Choose…</option>
              {whOptions(allowed)}
            </select>
          </GridField>
        </FieldGrid>
        <FieldGrid style={{ alignItems: 'start' }}>
          <GridField label="Order Date" htmlFor="po" hint={orderDate ? undefined : 'Left empty, today is used.'}>
            <input id="po" className="in" style={{ height: 32 }} type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} />
          </GridField>
          <GridField label="Due Date" htmlFor="pd" error={fieldError('dueDate')} hint={dueDate ? undefined : 'Left empty, the order date is used.'}>
            <input id="pd" className="in" style={{ height: 32 }} type="date" value={dueDate} min={orderDate || undefined} aria-invalid={fieldError('dueDate') ? true : undefined} onChange={(e) => setDueDate(e.target.value)} />
          </GridField>
          <GridField label="For Sales Order" htmlFor="ps" error={fieldError('salesOrder')} hint="Optional: the number of the sales order this is made for">
            <input id="ps" className="in" style={{ height: 32, width: 180 }} inputMode="numeric" value={salesOrder} aria-invalid={fieldError('salesOrder') ? true : undefined} onChange={(e) => setSalesOrder(e.target.value.replace(/\D/g, ''))} />
          </GridField>
        </FieldGrid>
      </section>

      {special ? (
        <LinesCard title="Components" note="Typed for this order">
          <SpecialComponents rows={comps} onChange={setComps} items={items.data.rows} warehouses={whs.data.rows.filter((w) => w.active !== false)} planned={planned}
            rowErrors={error?.details?.rows as Record<string, Record<string, string>> | undefined} />
        </LinesCard>
      ) : (
      <LinesCard title="Components needed"
        note={bom ? <>From the <Link to={`${PATHS.BOM}${query({ item: bom.itemCode })}`}>Bill of Materials</Link> of {bom.itemCode}</> : undefined}>
        {!bom ? (
          <EmptyState title="Choose a product" text="Its components, and whether there is enough of each in stock, show here." />
        ) : components.length === 0 ? (
          <EmptyState title="This Bill of Materials has no item components" text="Nothing will be taken from stock when the product is made." />
        ) : (
          <>
            <TableBox>
              <table>
                <thead><tr><th scope="col">Item No.</th><th scope="col">Description</th><th scope="col" className="r">Base qty</th><th scope="col" className="r">Needed</th><th scope="col" className="r">In stock</th><th scope="col" className="r">Short by</th><th scope="col">Warehouse</th></tr></thead>
                <tbody>
                  {components.map((c, i) => (
                    <tr key={i}>
                      <td>{c.itemCode}</td>
                      <td><b>{c.description}</b></td>
                      <td className="r">{qty(c.base)}</td>
                      <td className="r">{planned > 0 ? `${qty(c.needed)} ${c.uom}` : '–'}</td>
                      <td className="r">{c.from ? qty(c.inStock) : '–'}</td>
                      <td className="r">{c.shortBy > 0 ? <b style={{ color: 'var(--danger-ink)' }}>{qty(c.shortBy)} {c.uom}</b> : '–'}</td>
                      <td>{c.from || <span style={{ color: 'var(--faint)' }}>The order’s warehouse</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableBox>
            <FootNote>
              {anyShort
                ? 'You can still add and release the order. Completion can only be reported for what the stock covers, so bring in the short items first.'
                : 'Base qty is what one unit needs. Components are reserved when the order is released and taken from stock when completion is reported.'}
            </FootNote>
          </>
        )}
      </LinesCard>
      )}

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
        <div style={{ flex: '1 1 400px' }}>
          <label className="lbl" htmlFor="pr">Remarks</label>
          <textarea id="pr" className="in" style={{ height: 72, resize: 'vertical' }} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
        </div>
        <div style={{ flex: '1 1 320px', display: 'flex', flexDirection: 'column', gap: 9, fontSize: 14 }}>
          {bom && <SumLine label={`Cost per ${bom.uom}, from the Bill of Materials`} value={inr2(bom.unitCost)} />}
          {bom && <SumLine strong label="Estimated cost" value={inr2(round2(bom.unitCost * planned))} />}
        </div>
      </section>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" className="btn" disabled={busy || (special ? !itemCode : !bom) || !chosenWh} onClick={() => { void add(); }}>{busy ? 'Adding…' : 'Add'}</button>
          <Link className="btn2" to={backTo}>Cancel</Link>
        </div>
        <div style={{ fontSize: 13, color: 'var(--muted)', alignSelf: 'center' }}>
          The order is added as Planned. Nothing is reserved or moved until you release it.
        </div>
      </div>
    </>
  );
}
