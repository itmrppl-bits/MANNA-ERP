import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError, query } from '../api';
import {
  CellError, FootNote, GridField, InfoCard, LinesCard, RemarksCard, RowsBox, SumLine, badRow, cellIn, round2, rowErrorsByKey, toNum,
  useStockItems, useWarehouses, whLabel, whOptions,
} from '../components/inventory-live';
import { Async, Banner, EmptyState, ErrorBox, FieldGrid, Loading, PageHeader, Picker, TableBox, Tag, useToast } from '../components/ui';
import { fmtDateTime, inr2, qty } from '../format';
import { useAction, useApi } from '../hooks';
import { PATHS } from '../paths';
import { useSession } from '../session';

type LineType = 'Item' | 'Resource';

interface BomLine { type: LineType; itemCode: string; description: string; qty: number; uom: string; unitCost: number; warehouse?: string; issue?: string }

interface Bom {
  itemCode: string; itemName: string; type?: string; quantity: number; uom: string; warehouse?: string;
  priceList?: string; distributionRule?: string; remarks?: string; lines: BomLine[]; unitCost: number; updatedAt?: string;
}

/** A row while it is being edited: what was typed, as text. */
interface DraftLine { key: number; type: LineType; itemCode: string; description: string; qty: string; uom: string; unitCost: string; warehouse: string; issue: string }

interface Draft {
  isNew: boolean; itemCode: string; itemName: string; uom: string; quantity: string; warehouse: string; remarks: string;
  bomType: string; priceList: string; distributionRule: string; lines: DraftLine[];
}

let lineSeq = 0;
const blankLine = (): DraftLine => ({ key: ++lineSeq, type: 'Item', itemCode: '', description: '', qty: '', uom: '', unitCost: '', warehouse: '', issue: 'Backflush' });
const isBlank = (l: DraftLine) => l.type === 'Item' && l.itemCode === '';
/** The last row is always an empty one, ready for the next component. */
const withBlank = (list: DraftLine[]) => (list.length && isBlank(list[list.length - 1]) ? list : [...list, blankLine()]);

const newDraft = (itemCode = ''): Draft => ({
  isNew: true, itemCode, itemName: '', uom: '', quantity: '1', warehouse: '', remarks: '',
  bomType: 'Production BOM', priceList: 'Last purchase price', distributionRule: '', lines: [],
});

const draftOf = (b: Bom): Draft => ({
  isNew: false, itemCode: b.itemCode, itemName: b.itemName, uom: b.uom, quantity: String(b.quantity ?? 1), warehouse: b.warehouse ?? '', remarks: b.remarks ?? '',
  bomType: b.type || 'Production BOM', priceList: b.priceList || 'Last purchase price', distributionRule: b.distributionRule ?? '',
  lines: b.lines.map((l) => ({
    key: ++lineSeq, type: l.type === 'Resource' ? 'Resource' : 'Item', itemCode: l.itemCode, description: l.description ?? '', qty: String(l.qty ?? ''),
    uom: l.uom ?? '', unitCost: String(l.unitCost ?? ''), warehouse: l.warehouse ?? '', issue: l.type === 'Resource' ? '–' : l.issue === 'Manual' ? 'Manual' : 'Backflush',
  })),
});

/** Bill of Materials: what goes into one product and what that costs. Choose a product, look, edit, save. */
export default function BOM() {
  const session = useSession();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [draft, setDraft] = useState<Draft | null>(null);
  const canEdit = session.can('prod', 'Add');

  const list = useApi<{ rows: Bom[] }>('/boms');
  const wanted = params.get('item') || '';
  const selected = wanted || list.data?.rows[0]?.itemCode || '';
  const current = list.data?.rows.find((b) => b.itemCode === selected);
  const detail = useApi<{ bom: Bom; prices: Record<string, number> }>(current ? `/boms/${encodeURIComponent(selected)}` : null);
  const bom = detail.data?.bom ?? current;

  const select = (code: string) => setParams(code ? { item: code } : {}, { replace: true });
  const crumbs = [{ label: 'Home', to: '/' }, { label: 'Production' }, { label: 'Bill of Materials' }];

  if (draft) {
    return (
      <>
        <PageHeader
          title={draft.isNew ? 'Bill of Materials' : `Bill of Materials – ${draft.itemName}`}
          tag={<Tag tone="gray">{draft.isNew ? 'New' : 'Editing'}</Tag>}
          crumbs={crumbs}
        />
        <BomEditor
          key={`${draft.isNew}-${draft.itemCode}`}
          start={draft}
          taken={(list.data?.rows ?? []).map((b) => b.itemCode)}
          onCancel={() => setDraft(null)}
          onSaved={(code) => {
            toast.ok(`Bill of Materials for ${code} saved.`);
            setDraft(null);
            select(code);
            list.reload();
            detail.reload();
          }}
        />
      </>
    );
  }

  const addButton = (code = '') => (canEdit ? <button className="btn2" type="button" onClick={() => setDraft(newDraft(code))}>+ Add BOM{code ? ` for ${code}` : ''}</button> : undefined);

  return (
    <>
      <PageHeader
        title={bom ? `Bill of Materials – ${bom.itemName}` : 'Bill of Materials'}
        tag={bom ? <Tag tone="blue">{bom.type || 'Production BOM'}</Tag> : undefined}
        crumbs={crumbs}
        actions={<>
          {bom && <button className="btn2" type="button" onClick={() => window.print()}>Print</button>}
          {addButton()}
          {bom && canEdit && <button className="btn2" type="button" onClick={() => setDraft(draftOf(bom))}>Edit</button>}
          {bom && canEdit && <Link className="btn" to={`${PATHS.ProductionOrder}${query({ item: bom.itemCode })}`}>Add Production Order</Link>}
        </>}
      />

      <Async state={list} label="Loading the Bills of Materials…">
        {(data) => (
          <>
            {data.rows.length > 0 && (
              <section className="card no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 20px', padding: '16px 20px', alignItems: 'flex-end' }}>
                <div style={{ flex: '0 1 300px' }}>
                  <label className="lbl" htmlFor="bom-product">Product</label>
                  <Picker id="bom-product" value={current ? selected : ''} height={40} placeholder="Type a name or number"
                    options={data.rows.map((b) => ({ value: b.itemCode, label: b.itemName, note: `${inr2(b.unitCost)} per ${b.uom}` }))}
                    onPick={(v) => { if (v) select(v); }} />
                </div>
                <div style={{ flex: '1 1 300px', fontSize: 14, color: 'var(--text-2)', paddingBottom: 10 }}>
                  {current ? <b>{current.itemName}</b> : null}
                  <div style={{ fontSize: 13, color: 'var(--muted)' }}>{data.rows.length} {data.rows.length === 1 ? 'product has' : 'products have'} a Bill of Materials. Type in the box to choose another.</div>
                </div>
              </section>
            )}

            {data.rows.length === 0 && !wanted && (
              <section className="card">
                <EmptyState title="No Bill of Materials yet"
                  text={canEdit ? 'Add one to say what goes into a product. Production orders are planned from it.' : 'Nothing has been set up yet. Your role cannot add one.'}
                  action={addButton()} />
              </section>
            )}

            {wanted && !current && (
              <section className="card">
                <EmptyState title={`No Bill of Materials for ${wanted}`}
                  text={data.rows.length ? `Choose another product above${canEdit ? ', or add one for this item' : ''}.` : canEdit ? 'Add one to say what goes into this product.' : undefined}
                  action={addButton(wanted)} />
              </section>
            )}

            {current && (
              <Async state={detail} label={`Opening the Bill of Materials for ${selected}…`}>
                {({ bom: b, prices }) => <BomView bom={b} prices={prices} hasBom={(code) => data.rows.some((x) => x.itemCode === code)} />}
              </Async>
            )}
          </>
        )}
      </Async>
    </>
  );
}

/* ------------------------------------------------------------------ read */

function BomView({ bom, prices, hasBom }: { bom: Bom; prices: Record<string, number>; hasBom: (code: string) => boolean }) {
  const session = useSession();
  const warehouses = session.meta.warehouses;
  const known = session.meta.priceLists.filter((p) => prices[p] !== undefined);
  const priceLists = [...known, ...Object.keys(prices).filter((p) => !known.includes(p))];
  const batchCost = round2(bom.lines.reduce((t, l) => t + l.qty * l.unitCost, 0));

  return (
    <>
      <InfoCard
        left={[
          ['Parent item', <b>{bom.itemCode} – {bom.itemName}</b>],
          ['Quantity', `${qty(bom.quantity)} ${bom.uom}`],
          ['Warehouse', whLabel(bom.warehouse, warehouses)],
        ]}
        right={[
          ['Price list', bom.priceList || '–'],
          !!bom.distributionRule && ['Distribution rule', bom.distributionRule],
          !!bom.updatedAt && ['Last changed', fmtDateTime(bom.updatedAt)],
        ]}
      />

      <LinesCard title="Components" note={`For ${qty(bom.quantity)} ${bom.uom}`}>
        {bom.lines.length === 0 ? <EmptyState title="This Bill of Materials has no components" /> : (
          <TableBox>
            <table>
              <thead>
                <tr>
                  <th scope="col">#</th><th scope="col">Type</th><th scope="col">Item No.</th><th scope="col">Description</th><th scope="col" className="r">Quantity</th><th scope="col">UoM</th>
                  <th scope="col" className="r">Unit cost</th><th scope="col" className="r">Total</th><th scope="col">Warehouse</th><th scope="col">Issue method</th>
                </tr>
              </thead>
              <tbody>
                {bom.lines.map((l, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td>{l.type}</td>
                    <td>{l.type === 'Item' && hasBom(l.itemCode) ? <Link to={`${PATHS.BOM}${query({ item: l.itemCode })}`} title="This component has its own Bill of Materials">{l.itemCode}</Link> : l.itemCode}</td>
                    <td><b>{l.description}</b></td>
                    <td className="r">{qty(l.qty)}</td>
                    <td>{l.uom}</td>
                    <td className="r">{inr2(l.unitCost)}</td>
                    <td className="r">{inr2(round2(l.qty * l.unitCost))}</td>
                    <td>{l.type === 'Item' ? l.warehouse || '–' : '–'}</td>
                    <td>{l.type === 'Item' ? l.issue || '–' : '–'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                {bom.quantity !== 1 && (
                  <tr style={{ fontWeight: 700, background: 'var(--th-bg)' }}>
                    <td /><td /><td /><td>Cost of {qty(bom.quantity)} {bom.uom}</td><td className="r" /><td /><td className="r" /><td className="r">{inr2(batchCost)}</td><td /><td />
                  </tr>
                )}
                <tr style={{ fontWeight: 700, background: 'var(--th-bg)' }}>
                  <td /><td /><td /><td>Cost per {bom.uom}</td><td className="r" /><td /><td className="r" /><td className="r">{inr2(bom.unitCost)}</td><td /><td />
                </tr>
              </tfoot>
            </table>
          </TableBox>
        )}
        <FootNote>Items are taken from their warehouse when a production order reports completion. Resources (labour, machine time) only add to the cost.</FootNote>
      </LinesCard>

      <RemarksCard
        side={<>
          <div className="lbl" style={{ marginBottom: 0 }}>Selling price per {bom.uom}, and what is left over the cost</div>
          {priceLists.length === 0 && <div style={{ color: 'var(--muted)' }}>This item has no selling prices.</div>}
          {priceLists.map((p) => {
            const margin = round2(prices[p] - bom.unitCost);
            return (
              <SumLine key={p} label={p}
                value={<>{inr2(prices[p])} <span style={{ color: margin < 0 ? 'var(--danger-ink)' : 'var(--muted)', fontWeight: margin < 0 ? 600 : 400 }}>· margin {margin < 0 ? `– ${inr2(-margin)}` : inr2(margin)}{prices[p] > 0 ? ` (${Math.round(margin / prices[p] * 100)}%)` : ''}</span></>} />
            );
          })}
        </>}
      >
        {bom.remarks || <span style={{ color: 'var(--faint)' }}>None</span>}
      </RemarksCard>
    </>
  );
}

/* ------------------------------------------------------------------ edit */

function BomEditor({ start, taken, onSaved, onCancel }: { start: Draft; taken: string[]; onSaved: (itemCode: string) => void; onCancel: () => void }) {
  const items = useStockItems();
  const whs = useWarehouses();
  const [itemCode, setItemCode] = useState(start.itemCode);
  const [quantity, setQuantity] = useState(start.quantity);
  const [warehouse, setWarehouse] = useState(start.warehouse);
  const [remarks, setRemarks] = useState(start.remarks);
  const [lines, setLines] = useState<DraftLine[]>(() => withBlank(start.lines));
  const [error, setError] = useState<ApiError | null>(null);
  const [localErrors, setLocalErrors] = useState<Record<number, Record<string, string>>>({});
  const [focusQty, setFocusQty] = useState<number | null>(null);
  const sentKeys = useRef<number[]>([]);

  useEffect(() => {
    if (focusQty === null) return;
    document.getElementById(`bq-${focusQty}`)?.focus();
    setFocusQty(null);
  }, [focusQty]);

  const itemMap = useMemo(() => new Map((items.data?.rows ?? []).map((i) => [i.code, i])), [items.data]);
  const active = useMemo(() => (whs.data?.rows ?? []).filter((w) => w.active !== false), [whs.data]);
  const product = itemMap.get(itemCode);
  const uom = product?.uom ?? start.uom;
  // a product cannot be its own component
  const componentOptions = useMemo(
    () => (items.data?.rows ?? []).filter((i) => i.code !== itemCode).map((i) => ({ value: i.code, label: i.name, note: `${inr2(i.lastCost)} per ${i.uom}` })),
    [items.data, itemCode],
  );
  const productOptions = useMemo(
    () => (items.data?.rows ?? []).filter((i) => !taken.includes(i.code)).map((i) => ({ value: i.code, label: i.name, note: i.uom })),
    [items.data, taken],
  );

  const setLine = (key: number, patch: Partial<DraftLine>) => setLines((list) => withBlank(list.map((l) => (l.key === key ? { ...l, ...patch } : l))));
  const removeLine = (key: number) => setLines((list) => withBlank(list.filter((l) => l.key !== key)));
  const pickItem = (key: number, code: string) => {
    const item = itemMap.get(code);
    setLine(key, item ? { itemCode: code, description: item.name, uom: item.uom, unitCost: String(item.lastCost ?? '') } : { itemCode: code, description: '', uom: '', unitCost: '' });
    if (item) setFocusQty(key);
  };
  const setType = (key: number, type: LineType) => setLine(key, {
    type, itemCode: '', description: '', uom: '', unitCost: '', warehouse: '', issue: type === 'Resource' ? '–' : 'Backflush',
  });

  const costOf = (l: DraftLine) => (l.unitCost.trim() === '' ? itemMap.get(l.itemCode)?.lastCost ?? 0 : toNum(l.unitCost));
  const filled = lines.filter((l) => l.itemCode.trim());
  const batchCost = round2(filled.reduce((t, l) => t + toNum(l.qty) * costOf(l), 0));
  const unitCost = round2(batchCost / (toNum(quantity) > 0 ? toNum(quantity) : 1));

  const [save, busy] = useAction(async () => {
    setError(null);
    // a resource without a code would be left out without a word, so it is caught here
    const local: Record<number, Record<string, string>> = {};
    for (const l of lines) {
      if (l.type === 'Resource' && !l.itemCode.trim() && (l.description.trim() || l.qty.trim() || l.unitCost.trim())) local[l.key] = { itemCode: 'Type a code for this resource' };
    }
    setLocalErrors(local);
    if (Object.keys(local).length) throw new ApiError(400, 'Fix the rows marked in red, then press Save again. Nothing was saved.');
    sentKeys.current = filled.map((l) => l.key);
    const res = await api.post<{ bom: { itemCode: string } }>('/boms', {
      itemCode, quantity: toNum(quantity), warehouse: warehouse || undefined, remarks: remarks.trim(),
      type: start.bomType, priceList: start.priceList, distributionRule: start.distributionRule || undefined,
      lines: filled.map((l) => ({
        type: l.type, itemCode: l.itemCode.trim(), description: l.description.trim() || undefined, qty: toNum(l.qty), uom: l.uom.trim() || undefined,
        unitCost: l.unitCost.trim() === '' ? undefined : toNum(l.unitCost),
        warehouse: l.type === 'Item' ? l.warehouse || undefined : undefined,
        issue: l.type === 'Item' ? l.issue : undefined,
      })),
    });
    onSaved(res.bom.itemCode);
  }, (e) => {
    setError(e);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  if (items.error || whs.error) return <ErrorBox error={items.error ?? whs.error ?? 'Could not load the form.'} onRetry={() => { items.reload(); whs.reload(); }} />;
  if (!items.data || !whs.data) return <Loading label="Getting items and warehouses…" />;

  const serverRows = rowErrorsByKey(error?.details?.rows, sentKeys.current);
  const fieldError = (f: string) => (error?.details?.field === f ? error.message : undefined);
  const beside = !!error?.details?.field && ['itemCode', 'quantity'].includes(error.details.field);

  return (
    <>
      {error && !beside && (
        <ErrorBox title="Could not save the Bill of Materials." error={error.details?.rows ? 'Fix the rows marked in red, then press Save again. Nothing was saved.' : error} />
      )}
      {!start.isNew && (
        <Banner tone="info">Saving changes this Bill of Materials for production orders added from now on. Orders that already exist keep the components they were planned with.</Banner>
      )}

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
        <FieldGrid style={{ alignItems: 'start' }}>
          <GridField label="Parent item" htmlFor={start.isNew ? 'bp' : undefined} error={fieldError('itemCode')} hint={start.isNew ? (product ? product.name : 'The product this Bill of Materials makes') : undefined}>
            {start.isNew
              ? <Picker id="bp" value={itemCode} options={productOptions} onPick={setItemCode} placeholder="Type a name or number" invalid={!!fieldError('itemCode')} />
              : <div style={{ minHeight: 36, display: 'flex', alignItems: 'center' }}><b>{start.itemCode} – {start.itemName}</b></div>}
          </GridField>
          <GridField label="Quantity" htmlFor="bqty" error={fieldError('quantity')} hint="The components below make this many">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input id="bqty" className="in" style={{ height: 32, width: 120, textAlign: 'right' }} inputMode="decimal" value={quantity} aria-invalid={fieldError('quantity') ? true : undefined} onChange={(e) => setQuantity(e.target.value)} />
              <span>{uom}</span>
            </div>
          </GridField>
          <GridField label="Warehouse" htmlFor="bwh" hint="Where the finished product is received, unless the production order says otherwise">
            <select id="bwh" className="in" style={{ height: 32 }} value={warehouse} onChange={(e) => setWarehouse(e.target.value)}>
              <option value="">Chosen on the production order</option>
              {warehouse && !active.some((w) => w.code === warehouse) && <option value={warehouse}>{warehouse}</option>}
              {whOptions(active)}
            </select>
          </GridField>
        </FieldGrid>
        <FieldGrid style={{ alignItems: 'start' }}>
          <GridField label="Type"><div style={{ minHeight: 36, display: 'flex', alignItems: 'center' }}>{start.bomType}</div></GridField>
          <GridField label="Price list"><div style={{ minHeight: 36, display: 'flex', alignItems: 'center' }}>{start.priceList}</div></GridField>
          {start.distributionRule && <GridField label="Distribution rule"><div style={{ minHeight: 36, display: 'flex', alignItems: 'center' }}>{start.distributionRule}</div></GridField>}
        </FieldGrid>
      </section>

      <LinesCard open title="Components" note={`For ${qty(toNum(quantity) > 0 ? toNum(quantity) : 1)} ${uom}`}>
        <RowsBox>
          <table style={{ fontSize: 13 }}>
            <thead>
              <tr>
                <th>#</th><th>Type</th><th>Item No.</th><th>Description</th><th className="r">Quantity</th><th>UoM</th>
                <th className="r">Unit cost</th><th className="r">Total</th><th>Warehouse</th><th>Issue method</th><th aria-label="Remove" />
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => {
                const num = i + 1;
                const errs = { ...(serverRows[l.key] ?? {}), ...(localErrors[l.key] ?? {}) };
                const bad = Object.keys(errs).length > 0;
                const empty = isBlank(l);
                const item = itemMap.get(l.itemCode);
                const typeSelect = (
                  <select className="in" style={{ ...cellIn, width: 110 }} value={l.type} aria-label={`Row ${num} type`} onChange={(e) => setType(l.key, e.target.value === 'Resource' ? 'Resource' : 'Item')}>
                    <option>Item</option><option>Resource</option>
                  </select>
                );
                return (
                  <tr key={l.key} style={bad ? badRow : undefined}>
                    <td style={empty ? { color: 'var(--faint)' } : undefined}>{num}</td>
                    <td>{typeSelect}</td>
                    <td>
                      {l.type === 'Item'
                        ? <Picker value={l.itemCode} options={componentOptions} onPick={(v) => pickItem(l.key, v)} placeholder="Item No." ariaLabel={`Row ${num} item`} width={140} height={34} invalid={!!errs.itemCode} />
                        : <input className="in" style={{ ...cellIn, width: 140 }} value={l.itemCode} placeholder="Code" aria-label={`Row ${num} resource code`} aria-invalid={errs.itemCode ? true : undefined} onChange={(e) => setLine(l.key, { itemCode: e.target.value })} />}
                      <CellError>{errs.itemCode}</CellError>
                    </td>
                    {empty ? (
                      <td colSpan={8} style={{ color: 'var(--faint)', whiteSpace: 'normal' }}>
                        Type an item number or name. For labour or machine time, set the type to Resource. A new empty row appears as you fill the last one.
                      </td>
                    ) : (
                      <>
                        <td style={{ whiteSpace: 'normal', minWidth: 180 }}>
                          {l.type === 'Item'
                            ? (item || l.description ? <b>{item?.name ?? l.description}</b> : <span style={{ color: 'var(--danger-ink)' }}>Not in the item list</span>)
                            : <input className="in" style={{ ...cellIn, width: 200 }} value={l.description} placeholder="What it is" aria-label={`Row ${num} description`} onChange={(e) => setLine(l.key, { description: e.target.value })} />}
                        </td>
                        <td className="r">
                          <input id={`bq-${l.key}`} className="in" style={{ ...cellIn, width: 90, textAlign: 'right' }} inputMode="decimal" value={l.qty} aria-label={`Row ${num} quantity`}
                            aria-invalid={errs.qty ? true : undefined} onChange={(e) => setLine(l.key, { qty: e.target.value })} />
                          <CellError right>{errs.qty}</CellError>
                        </td>
                        <td>
                          {l.type === 'Item' ? l.uom
                            : <input className="in" style={{ ...cellIn, width: 80 }} value={l.uom} placeholder="Hour" aria-label={`Row ${num} unit`} onChange={(e) => setLine(l.key, { uom: e.target.value })} />}
                        </td>
                        <td className="r">
                          <input className="in" style={{ ...cellIn, width: 100, textAlign: 'right' }} inputMode="decimal" value={l.unitCost} placeholder={l.type === 'Item' ? String(item?.lastCost ?? 0) : '0'}
                            aria-label={`Row ${num} unit cost`} aria-invalid={errs.unitCost ? true : undefined} onChange={(e) => setLine(l.key, { unitCost: e.target.value })} />
                          <CellError right>{errs.unitCost}</CellError>
                        </td>
                        <td className="r">{inr2(round2(toNum(l.qty) * costOf(l)))}</td>
                        <td>
                          {l.type === 'Item' ? (
                            <select className="in" style={{ ...cellIn, width: 130 }} value={l.warehouse} aria-label={`Row ${num} warehouse`} onChange={(e) => setLine(l.key, { warehouse: e.target.value })}>
                              <option value="">As the BOM</option>
                              {l.warehouse && !active.some((w) => w.code === l.warehouse) && <option value={l.warehouse}>{l.warehouse}</option>}
                              {active.map((w) => <option key={w.code} value={w.code}>{w.code}</option>)}
                            </select>
                          ) : <span style={{ color: 'var(--faint)' }}>–</span>}
                        </td>
                        <td>
                          {l.type === 'Item' ? (
                            <select className="in" style={{ ...cellIn, width: 120 }} value={l.issue} aria-label={`Row ${num} issue method`} onChange={(e) => setLine(l.key, { issue: e.target.value })}>
                              <option>Backflush</option><option>Manual</option>
                            </select>
                          ) : <span style={{ color: 'var(--faint)' }}>–</span>}
                        </td>
                        <td><button type="button" className="tb" style={{ width: 32, height: 32 }} aria-label={`Remove row ${num}`} title="Remove row" onClick={() => removeLine(l.key)}>✕</button></td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: 700, background: 'var(--th-bg)' }}>
                <td /><td /><td /><td>Cost per {uom || 'unit'}</td><td colSpan={3} /><td className="r">{inr2(unitCost)}</td><td colSpan={3} />
              </tr>
            </tfoot>
          </table>
        </RowsBox>
        <FootNote>
          Unit cost starts at the item’s last cost; leave it empty to take the last cost when you save. “As the BOM” issues the component from the warehouse chosen above.
        </FootNote>
      </LinesCard>

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
        <div style={{ flex: '1 1 400px' }}>
          <label className="lbl" htmlFor="brm">Remarks</label>
          <textarea id="brm" className="in" style={{ height: 72, resize: 'vertical' }} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
        </div>
        <div style={{ flex: '1 1 320px', display: 'flex', flexDirection: 'column', gap: 9, fontSize: 14 }}>
          <SumLine label="Components" value={filled.length} />
          <SumLine label={`Cost of ${qty(toNum(quantity) > 0 ? toNum(quantity) : 1)} ${uom}`} value={inr2(batchCost)} />
          <SumLine strong label={`Cost per ${uom || 'unit'}`} value={inr2(unitCost)} />
        </div>
      </section>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" className="btn" disabled={busy} onClick={() => { void save(); }}>{busy ? 'Saving…' : 'Save'}</button>
          <button type="button" className="btn2" disabled={busy} onClick={onCancel}>Cancel</button>
        </div>
        <div style={{ fontSize: 13, color: 'var(--muted)', alignSelf: 'center' }}>Checked on Save: a parent item · quantity above 0 · at least one component · every item exists · the product is not its own component</div>
      </div>
    </>
  );
}
