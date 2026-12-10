import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError, query } from '../api';
import { FootNote, GridField, LinesCard, SumLine, round2, stockIn, toNum, useStockItems, useWarehouses, whOptions } from '../components/inventory-live';
import { Banner, EmptyState, ErrorBox, FieldGrid, Loading, PageHeader, Picker, TableBox, Tag, useToast } from '../components/ui';
import { inr2, qty, todayYmd } from '../format';
import { useAction, useApi } from '../hooks';
import { PATHS, productionOrder } from '../paths';
import { useSession } from '../session';

interface BomLine { type: string; itemCode: string; description: string; qty: number; uom: string; warehouse?: string }
interface Bom { itemCode: string; itemName: string; quantity: number; uom: string; warehouse?: string; lines: BomLine[]; unitCost: number }

const KNOWN_FIELDS = ['itemCode', 'plannedQty', 'warehouse', 'dueDate'];

/** Plan a production order: a product that has a Bill of Materials, how many, by when, into which warehouse. */
export default function ProductionOrderNew() {
  const session = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const boms = useApi<{ rows: Bom[] }>('/boms');
  const whs = useWarehouses();
  const items = useStockItems();

  const [itemCode, setItemCode] = useState(params.get('item') || '');
  const [plannedQty, setPlannedQty] = useState('');
  const [orderDate, setOrderDate] = useState(todayYmd());
  const [dueDate, setDueDate] = useState(todayYmd());
  const [warehouse, setWarehouse] = useState('');
  const [salesOrder, setSalesOrder] = useState('');
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState<ApiError | null>(null);

  // the product is received in a warehouse of the branch chosen in the top bar
  const allowed = useMemo(
    () => (whs.data?.rows ?? []).filter((w) => w.active !== false && (session.branch === 'All branches' || w.branch === session.branch)),
    [whs.data, session.branch],
  );
  const branchDefault = session.meta.branches.find((b) => b.name === session.branch)?.defaultWarehouse;
  const bom = boms.data?.rows.find((b) => b.itemCode === itemCode);
  const chosenWh = allowed.some((w) => w.code === warehouse) ? warehouse : '';

  // a newly chosen product brings the warehouse of its Bill of Materials
  const appliedFor = useRef('');
  useEffect(() => {
    if (!bom || !whs.data || appliedFor.current === bom.itemCode) return;
    appliedFor.current = bom.itemCode;
    const ok = (code?: string) => !!code && allowed.some((w) => w.code === code);
    setWarehouse((cur) => (ok(bom.warehouse) ? bom.warehouse ?? '' : ok(cur) ? cur : ok(branchDefault) ? branchDefault ?? '' : ''));
  }, [bom, whs.data, allowed, branchDefault]);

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
      itemCode, plannedQty: toNum(plannedQty), warehouse: chosenWh, orderDate: orderDate || undefined, dueDate: dueDate || undefined,
      salesOrder: salesOrder.trim() ? toNum(salesOrder) : undefined, remarks: remarks.trim() || undefined,
    });
    toast.ok(`Production Order ${res.order.docNum} added.`);
    navigate(productionOrder(res.order.docNum));
  }, (e) => {
    setError(e);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  const fieldError = (f: string) => (error?.details?.field === f ? error.message : undefined);
  const beside = !!error?.details?.field && KNOWN_FIELDS.includes(error.details.field);
  const crumbs = [{ label: 'Home', to: '/' }, { label: 'Production' }, { label: 'Production Orders', to: PATHS.ProductionOrders }, { label: 'Add' }];
  const back = <Link className="btn2" to={PATHS.ProductionOrders}>Back to Production Orders</Link>;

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
  if (boms.data.rows.length === 0) {
    return (
      <>
        <PageHeader title="Production Order" crumbs={crumbs} />
        <Banner tone="warn" action={<Link className="btn2" to={PATHS.BOM}>Open Bill of Materials</Link>}>
          No product has a Bill of Materials yet. Add one first; a production order is planned from it.
        </Banner>
      </>
    );
  }

  const productError = fieldError('itemCode') ?? (itemCode && !bom ? `${itemCode} has no Bill of Materials. Choose another product, or add its Bill of Materials first.` : undefined);

  return (
    <>
      <PageHeader title="Production Order" crumbs={crumbs} tag={<Tag tone="gray">New</Tag>} />

      {error && !beside && <ErrorBox title="Could not add the Production Order." error={error} />}

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
        <FieldGrid style={{ alignItems: 'start' }}>
          <GridField label="Product" htmlFor="pp" error={productError} hint={bom ? bom.itemName : 'Only products with a Bill of Materials are listed'}>
            <Picker id="pp" value={itemCode} placeholder="Type a name or number" invalid={!!productError}
              options={boms.data.rows.map((b) => ({ value: b.itemCode, label: b.itemName, note: `${inr2(b.unitCost)} per ${b.uom}` }))} onPick={setItemCode} />
          </GridField>
          <GridField label="Planned quantity" htmlFor="pq" error={fieldError('plannedQty')}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input id="pq" className="in" style={{ height: 36, width: 140, textAlign: 'right' }} inputMode="decimal" value={plannedQty} aria-invalid={fieldError('plannedQty') ? true : undefined} onChange={(e) => setPlannedQty(e.target.value)} />
              <span>{bom?.uom}</span>
            </div>
          </GridField>
          <GridField label="Warehouse" htmlFor="pw" error={fieldError('warehouse')} hint="Where the finished product is received">
            <select id="pw" className="in" style={{ height: 36 }} value={chosenWh} aria-invalid={fieldError('warehouse') ? true : undefined} onChange={(e) => setWarehouse(e.target.value)}>
              <option value="">Choose…</option>
              {whOptions(allowed)}
            </select>
          </GridField>
        </FieldGrid>
        <FieldGrid style={{ alignItems: 'start' }}>
          <GridField label="Order Date" htmlFor="po" hint={orderDate ? undefined : 'Left empty, today is used.'}>
            <input id="po" className="in" style={{ height: 36 }} type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} />
          </GridField>
          <GridField label="Due Date" htmlFor="pd" error={fieldError('dueDate')} hint={dueDate ? undefined : 'Left empty, the order date is used.'}>
            <input id="pd" className="in" style={{ height: 36 }} type="date" value={dueDate} min={orderDate || undefined} aria-invalid={fieldError('dueDate') ? true : undefined} onChange={(e) => setDueDate(e.target.value)} />
          </GridField>
          <GridField label="For Sales Order" htmlFor="ps" hint="Optional: the number of the sales order this is made for">
            <input id="ps" className="in" style={{ height: 36, width: 180 }} inputMode="numeric" value={salesOrder} onChange={(e) => setSalesOrder(e.target.value.replace(/\D/g, ''))} />
          </GridField>
        </FieldGrid>
      </section>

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
          <button type="button" className="btn" disabled={busy || !bom || !chosenWh} onClick={() => { void add(); }}>{busy ? 'Adding…' : 'Add'}</button>
          <Link className="btn2" to={PATHS.ProductionOrders}>Cancel</Link>
        </div>
        <div style={{ fontSize: 13, color: 'var(--muted)', alignSelf: 'center' }}>
          The order is added as Planned. Nothing is reserved or moved until you release it.
        </div>
      </div>
    </>
  );
}
