import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, query } from '../api';
import { Async, Banner, ConfirmBar, ErrorBox, Loading, PageHeader, Picker, Tag, useToast } from '../components/ui';
import { CardHead, OrderTag, Workflow, mono, type Process, type RtOrder } from '../components/retread';
import { addDaysYmd, inr2, todayYmd, ymd } from '../format';
import { useApi } from '../hooks';
import { PATHS, rtCollect, rtDelivery, rtInvoice, rtJobCard, rtOrder } from '../paths';
import { useSession } from '../session';
import type { LookupPartner } from './DocForm';
import { useStockItems, useWarehouses } from '../components/inventory-live';
import { docView, invDocView } from '../docs';

interface Line { key: number; size: string; brand: string; serial: string; pattern: string; process: Process }
interface OrderResponse {
  order: RtOrder;
  jobCards: { jobNo: string; stage: number; status: string; serial: string; deliveryNo?: string | null }[];
  deliveries: { deliveryNo: string; status: string; invoiceNo?: string; date: string }[];
}

/** Retread service is taxed at 18%; the invoice takes the rate from the service item. */
const GST_PCT = 18;
const SIZES = ['295/80 R22.5', '10.00 R20', '10.00-20', '11R22.5', '9.00-20', '8.25 R16', '7.50 R16'];
const PATTERNS = ['Rib – highway', 'Lug – mixed', 'Semi-lug', 'Block – off road'];

let seq = 0;
const blank = (): Line => ({ key: ++seq, size: '', brand: '', serial: '', pattern: '', process: 'Cold' });

/** The Order Form: add a new one, or open one. It can be changed until the tyres are collected. */
export default function RTOrderPage() {
  const { orderNo } = useParams();
  const saved = useApi<OrderResponse>(orderNo ? `/retread/orders/${orderNo}` : null);
  if (!orderNo) return <OrderForm />;
  return (
    <Async state={saved} label={`Opening order ${orderNo}…`}>
      {(d) => <OrderForm key={d.order.orderNo + d.order.status} saved={d} onChanged={saved.reload} />}
    </Async>
  );
}

function OrderForm({ saved, onChanged }: { saved?: OrderResponse; onChanged?: () => void }) {
  const session = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const o = saved?.order;
  const editable = !o ? session.can('rt', 'Add') : (o.status === 'Planned' || o.status === 'Draft') && session.can('rt', 'Update');

  const customers = useApi<{ rows: LookupPartner[] }>(editable ? '/lookup/partners?type=sales' : null);
  const [forStock, setForStock] = useState(!!o?.forStock);
  const [stockItem, setStockItem] = useState(o?.stockItem ?? '');
  const [stockWarehouse, setStockWarehouse] = useState(o?.stockWarehouse ?? '');
  const stockItems = useStockItems(editable && forStock);
  const warehouses = useWarehouses(editable && forStock);
  const [customerCode, setCustomerCode] = useState(o?.customerCode ?? '');
  const [phone, setPhone] = useState(o?.phone ?? '');
  const [orderDate, setOrderDate] = useState(o ? ymd(o.orderDate) : todayYmd());
  const [promisedDate, setPromisedDate] = useState(o ? ymd(o.promisedDate) : addDaysYmd(todayYmd(), 3));
  const [collectBy, setCollectBy] = useState<'pickup' | 'walkin'>(o?.collectBy ?? 'pickup');
  const [pickupAddress, setPickupAddress] = useState(o?.pickupAddress ?? '');
  const [instructions, setInstructions] = useState(o?.instructions ?? '');
  const [lines, setLines] = useState<Line[]>(() => (o ? o.tyres.map((t) => ({ key: ++seq, size: t.size, brand: t.brand, serial: t.serial, pattern: t.pattern, process: t.process })) : [blank()]));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const rates = useApi<{ rates: Record<Process, number> }>(`/retread/rates${query({ customer: customerCode })}`);
  const bp = customers.data?.rows.find((c) => c.code === customerCode);
  const branchInfo = session.meta.branches.find((b) => b.name === (o?.branch ?? bp?.branch));
  const igst = !!bp?.state && !!branchInfo && bp.state !== branchInfo.state;

  // choosing the customer fills the phone and the pick-up address they usually use
  useEffect(() => {
    if (!bp || o) return;
    setPhone((v) => v || bp.phone || '');
    setPickupAddress((v) => v || bp.shipTo || '');
  }, [bp, o]);

  const rateOf = (l: Line, i: number) => (forStock ? 0 : (editable && !o?.salesOrder ? rates.data?.rates[l.process] : o?.tyres[i]?.rate) ?? 0);
  // a driver's order keeps tyres whose size is still to be read at collection
  const filled = lines.filter((l) => l.size.trim() || (o?.driver?.name && (l.brand.trim() || l.serial.trim())));
  const cold = filled.filter((l) => l.process === 'Cold').length;
  const sub = lines.reduce((t, l, i) => (l.size.trim() ? t + rateOf(l, i) : t), 0);
  const tax = sub * GST_PCT / 100;

  const setLine = (key: number, patch: Partial<Line>) => setLines((list) => list.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const fieldError = (f: string) => (error?.details?.field === f ? error.message : undefined);

  async function save(then: 'collect' | 'stay') {
    if (busy) return;
    setBusy(true);
    setError(null);
    const body = { forStock, stockItem, stockWarehouse, customerCode, phone, orderDate, promisedDate, collectBy, pickupAddress, instructions, tyres: filled.map(({ size, brand, serial, pattern, process }) => ({ size, brand, serial, pattern, process })) };
    try {
      const res = o ? await api.put<{ order: RtOrder }>(`/retread/orders/${o.orderNo}`, body) : await api.post<{ order: RtOrder }>('/retread/orders', body);
      toast.ok(o ? `Order ${res.order.orderNo} saved.` : `Order ${res.order.orderNo} added. ${res.order.tyres.length} tyres to collect.`);
      if (then === 'collect') navigate(rtCollect(res.order.orderNo));
      else if (!o) navigate(rtOrder(res.order.orderNo));
      else onChanged?.();
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, 'Something went wrong. Nothing was saved; try again.'));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  }

  async function cancelOrder() {
    if (!o) return;
    setBusy(true);
    try {
      await api.post(`/retread/orders/${o.orderNo}/cancel`);
      toast.ok(`Order ${o.orderNo} cancelled.`);
      setConfirmCancel(false);
      onChanged?.();
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, 'Something went wrong. Try again.'));
      setConfirmCancel(false);
    } finally {
      setBusy(false);
    }
  }

  const title = o ? `Order Form ${o.orderNo}` : 'Order Form';
  const crumbs = [{ label: 'Home', to: '/' }, { label: 'Retreading' }, { label: 'Orders', to: PATHS.RTOrders }, { label: o ? o.orderNo : 'Add' }];

  if (!o && !session.can('rt', 'Add')) {
    return (<><PageHeader title={title} crumbs={crumbs} /><Banner tone="error">Your role ({session.user.role}) may not add retread orders.</Banner></>);
  }
  if (editable && customers.error) {
    return (<><PageHeader title={title} crumbs={crumbs} /><ErrorBox error={customers.error} onRetry={customers.reload} /></>);
  }
  if (editable && !customers.data) {
    return (<><PageHeader title={title} crumbs={crumbs} /><Loading label="Getting customers…" /></>);
  }

  const toStock = !!o?.forStock && !!saved && session.can('rt', 'Update') && saved.jobCards.some((j) => (j.status === 'Ready' || j.status === 'Rejected') && !j.deliveryNo);

  async function receiveToStock() {
    if (!o || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ goodsReceipt?: number }>(`/retread/orders/${o.orderNo}/to-stock`);
      toast.ok(res.goodsReceipt ? `Received into ${o.stockWarehouse} on Goods Receipt ${res.goodsReceipt}.` : 'Rejected casings closed. Nothing went into stock.');
      onChanged?.();
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, 'Something went wrong. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  const toCollect = !!o && o.status !== 'Cancelled' && o.tyres.some((t) => !t.received) && session.can('rt', 'Update');

  return (
    <>
      <PageHeader
        title={title}
        tag={o ? <OrderTag status={o.status} /> : <Tag tone="gray">New</Tag>}
        crumbs={crumbs}
        actions={<>
          {o && <button className="btn2" type="button" onClick={() => window.print()}>Print order form</button>}
          {o && editable && <button className="btn2" type="button" style={{ color: 'var(--danger-ink)' }} disabled={busy} onClick={() => setConfirmCancel(true)}>Cancel order</button>}
          {o && editable && <button className="btn2" type="button" disabled={busy} onClick={() => save('stay')}>{busy ? 'Saving…' : 'Save changes'}</button>}
          {!o && <button className="btn" type="button" disabled={busy || (forStock ? !stockItem || !stockWarehouse : !customerCode) || filled.length === 0} onClick={() => save('collect')}>{busy ? 'Saving…' : 'Save and plan collection'}</button>}
          {toStock && <button className="btn" type="button" disabled={busy} onClick={receiveToStock}>{busy ? 'Working…' : 'Receive into stock'}</button>}
          {toCollect && <Link className="btn" to={rtCollect(o.orderNo)}>{o.slip?.no ? 'Receive the rest' : 'Move to Collection'}</Link>}
        </>}
      />
      <Workflow at="order" />

      {error && !error.details?.field && <ErrorBox title="Could not save the order." error={error} />}
      {confirmCancel && o && (
        <ConfirmBar danger busy={busy} title={`Cancel order ${o.orderNo}?`} text="No tyres are collected yet, so nothing else changes. A cancelled order cannot be reopened." yes="Yes, cancel it" no="Keep it" onYes={cancelOrder} onNo={() => setConfirmCancel(false)} />
      )}
      {o?.salesOrder && (
        <Banner tone="info" action={<Link className="btn2" to={docView('salesOrder', o.salesOrder)}>Sales Order {o.salesOrder}</Link>}>
          {editable ? <>Made from <b>Sales Order {o.salesOrder}</b>. The tyres, their process and price come from it. Type each tyre's size, brand and serial here.</>
            : <>Charged on <b>Sales Order {[...new Set([o.salesOrder, ...o.tyres.map((t) => t.so).filter(Boolean)])].join(', ')}</b>. The invoice is copied from it after delivery.</>}
        </Banner>
      )}
      {o && !editable && o.status !== 'Cancelled' && (
        <Banner tone="info">The tyres of this order are collected, so the order form can no longer be changed. Each tyre now has its own Job Card.</Banner>
      )}

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '16px 20px' }}>
        <div style={{ flex: '1 1 100%' }}>
          <span className="lbl">Retread for</span>
          <div role="group" aria-label="Retread for" style={{ display: 'inline-flex', gap: 2, background: 'var(--line-soft)', borderRadius: 7, padding: 2 }}>
            {([[false, 'A customer'], [true, 'Our own stock']] as [boolean, string][]).map(([v, label]) => (
              <button key={label} type="button" aria-pressed={forStock === v} disabled={!editable || (!!o && o.forStock !== v)} onClick={() => setForStock(v)}
                style={{ height: 32, padding: '0 14px', border: 0, borderRadius: 5, font: 'inherit', fontSize: 13, fontWeight: 600, cursor: editable && !o ? 'pointer' : 'default',
                  ...(forStock === v ? { background: 'var(--accent)', color: 'var(--on-accent)' } : { background: 'transparent', color: 'var(--label)' }) }}>{label}</button>
            ))}
          </div>
        </div>
        {forStock && (
          <>
            <div style={{ flex: '2 1 280px' }}>
              <label className="lbl" htmlFor="si">Goes into stock as item</label>
              {editable && stockItems.data ? (
                <Picker id="si" value={stockItem} height={40} invalid={!!fieldError('stockItem')} placeholder="Retreaded tyre item"
                  options={stockItems.data.rows.map((i) => ({ value: i.code, label: i.name, note: i.code }))} onPick={setStockItem} />
              ) : <div className="in" style={{ display: 'flex', alignItems: 'center', background: 'var(--ground)' }}>{o?.stockItem || '…'}</div>}
              {fieldError('stockItem') && <div className="field-err">{fieldError('stockItem')}</div>}
            </div>
            <div style={{ flex: '1 1 200px' }}>
              <label className="lbl" htmlFor="sw">Into warehouse</label>
              <select id="sw" className="in" value={stockWarehouse} disabled={!editable} aria-invalid={!!fieldError('stockWarehouse') || undefined} onChange={(e) => setStockWarehouse(e.target.value)}>
                <option value="">Choose…</option>
                {(warehouses.data?.rows ?? (o?.stockWarehouse ? [{ code: o.stockWarehouse, name: '', branch: '' }] : [])).filter((w) => w.active !== false).map((w) => <option key={w.code} value={w.code}>{w.code}{w.name ? ` – ${w.name}` : ''}</option>)}
              </select>
              {fieldError('stockWarehouse') && <div className="field-err">{fieldError('stockWarehouse')}</div>}
            </div>
            {o?.stockReceipt?.length ? (
              <div style={{ flex: '1 1 200px', fontSize: 14 }}>
                <span className="lbl">Received on</span>
                {o.stockReceipt.map((n) => <div key={n}><Link to={invDocView('goodsReceipt', n)} style={{ fontWeight: 600 }}>Goods Receipt {n}</Link></div>)}
              </div>
            ) : null}
          </>
        )}
        {!forStock && <>
        <div style={{ flex: '2 1 280px' }}>
          <label className="lbl" htmlFor="cu">Customer</label>
          {editable && customers.data && !o?.salesOrder ? (
            <Picker id="cu" value={customerCode} height={40} invalid={!!fieldError('customerCode')} placeholder="Type a name or code"
              options={customers.data.rows.map((c) => ({ value: c.code, label: c.name, note: c.type === 'lead' ? 'Lead – becomes a customer' : c.branch }))} onPick={setCustomerCode} />
          ) : <div className="in" style={{ display: 'flex', alignItems: 'center', background: 'var(--ground)' }}>{o?.customerCode} – {o?.customerName}</div>}
          {fieldError('customerCode') && <div className="field-err">{fieldError('customerCode')}</div>}
        </div>
        <div style={{ flex: '1 1 180px' }}><label className="lbl" htmlFor="ph">Contact phone</label><input id="ph" className="in" value={phone} readOnly={!editable} onChange={(e) => setPhone(e.target.value)} /></div>
        <div style={{ flex: '1 1 160px' }}><label className="lbl" htmlFor="od">Order date</label><input id="od" className="in" type="date" value={orderDate} readOnly={!editable} onChange={(e) => setOrderDate(e.target.value)} /></div>
        <div style={{ flex: '1 1 160px' }}>
          <label className="lbl" htmlFor="pd">Promised delivery</label>
          <input id="pd" className="in" type="date" value={promisedDate} min={orderDate} readOnly={!editable} aria-invalid={!!fieldError('promisedDate') || undefined} onChange={(e) => setPromisedDate(e.target.value)} />
          {fieldError('promisedDate') && <div className="field-err">{fieldError('promisedDate')}</div>}
        </div>
        <div style={{ flex: '1 1 200px' }}>
          <label className="lbl" htmlFor="cl">Collection</label>
          <select id="cl" className="in" value={collectBy} disabled={!editable} onChange={(e) => setCollectBy(e.target.value === 'walkin' ? 'walkin' : 'pickup')}>
            <option value="pickup">We pick up</option><option value="walkin">Customer brings tyres</option>
          </select>
        </div>
        {collectBy === 'pickup' && (
          <div style={{ flex: '2 1 320px' }}>
            <label className="lbl" htmlFor="pa">Pick-up address</label>
            <input id="pa" className="in" value={pickupAddress} readOnly={!editable} aria-invalid={!!fieldError('pickupAddress') || undefined} onChange={(e) => setPickupAddress(e.target.value)} />
            {fieldError('pickupAddress') && <div className="field-err">{fieldError('pickupAddress')}</div>}
          </div>
        )}
        </>}
        {forStock && (
          <>
            <div style={{ flex: '1 1 160px' }}><label className="lbl" htmlFor="od">Order date</label><input id="od" className="in" type="date" value={orderDate} readOnly={!editable} onChange={(e) => setOrderDate(e.target.value)} /></div>
            <div style={{ flex: '1 1 160px' }}><label className="lbl" htmlFor="pd">Wanted by</label><input id="pd" className="in" type="date" value={promisedDate} min={orderDate} readOnly={!editable} onChange={(e) => setPromisedDate(e.target.value)} /></div>
          </>
        )}
      </section>

      <section className="card" style={{ overflow: 'hidden' }}>
        <CardHead title="Tyres" note="One line per tyre. Each tyre gets its own Job Card when it is received." />
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead><tr><th>#</th><th>Tyre size</th><th>Brand</th><th>Tyre serial no.</th><th>Tread pattern</th><th>Process</th><th className="r">Rate</th><th>{editable ? '' : 'Job Card'}</th></tr></thead>
            <tbody>
              {lines.map((l, i) => {
                const t = o?.tyres[i];
                return (
                  <tr key={l.key}>
                    <td>{i + 1}</td>
                    {editable ? (
                      <>
                        <td><input className="in" style={{ height: 32, width: 150, fontWeight: 600 }} list="rt-sizes" placeholder="e.g. 10.00-20" aria-label={`Tyre ${i + 1} size`} value={l.size} onChange={(e) => setLine(l.key, { size: e.target.value })} /></td>
                        <td><input className="in" style={{ height: 32, width: 130 }} aria-label={`Tyre ${i + 1} brand`} value={l.brand} onChange={(e) => setLine(l.key, { brand: e.target.value })} /></td>
                        <td><input className="in" style={{ height: 32, width: 170, ...mono }} placeholder="Or type at collection" aria-label={`Tyre ${i + 1} serial number`} value={l.serial} onChange={(e) => setLine(l.key, { serial: e.target.value })} /></td>
                        <td><input className="in" style={{ height: 32, width: 160 }} list="rt-patterns" aria-label={`Tyre ${i + 1} tread pattern`} value={l.pattern} onChange={(e) => setLine(l.key, { pattern: e.target.value })} /></td>
                      </>
                    ) : (
                      <>
                        <td style={{ fontWeight: 600 }}>{l.size}</td><td>{l.brand || '–'}</td><td style={mono}>{l.serial || '–'}</td><td>{l.pattern || '–'}</td>
                      </>
                    )}
                    <td>
                      <div role="group" aria-label={`Tyre ${i + 1} process`} style={{ display: 'inline-flex', gap: 2, background: 'var(--line-soft)', borderRadius: 7, padding: 2 }}>
                        {(['Cold', 'Hot'] as Process[]).map((p) => (
                          <button key={p} type="button" aria-pressed={l.process === p} disabled={!editable || !!o?.salesOrder} onClick={() => setLine(l.key, { process: p })}
                            style={{ height: 28, padding: '0 10px', border: 0, borderRadius: 5, font: 'inherit', fontSize: 12, fontWeight: 600, cursor: editable ? 'pointer' : 'default',
                              ...(l.process === p ? { background: 'var(--accent)', color: 'var(--on-accent)' } : { background: 'transparent', color: 'var(--label)' }) }}>{p}</button>
                        ))}
                      </div>
                    </td>
                    <td className="r">{l.size.trim() || !editable ? inr2(rateOf(l, i)) : '–'}</td>
                    <td>
                      {editable && !o?.salesOrder
                        ? <button type="button" className="tb" aria-label={`Remove tyre ${i + 1}`} style={{ width: 32, height: 32 }} onClick={() => setLines((list) => (list.length > 1 ? list.filter((x) => x.key !== l.key) : [blank()]))}>✕</button>
                        : t?.jobCard ? <Link to={rtJobCard(t.jobCard)} style={{ fontWeight: 600 }}>{t.jobCard}</Link> : <span style={{ color: 'var(--muted)' }}>{o?.status === 'Cancelled' ? '–' : 'Not received'}</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {editable && !o?.salesOrder && (
          <div style={{ padding: '12px 20px' }}>
            <button type="button" className="btn2" onClick={() => setLines((list) => [...list, { ...blank(), size: list[list.length - 1]?.size ?? '', brand: list[list.length - 1]?.brand ?? '', pattern: list[list.length - 1]?.pattern ?? '', process: list[list.length - 1]?.process ?? 'Cold' }])}>+ Add tyre</button>
          </div>
        )}
        <datalist id="rt-sizes">{SIZES.map((s) => <option key={s} value={s} />)}</datalist>
        <datalist id="rt-patterns">{PATTERNS.map((s) => <option key={s} value={s} />)}</datalist>
      </section>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'flex-start' }}>
        <section className="card" style={{ flex: '1 1 400px', padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div>
            <label className="lbl" htmlFor="rm">Customer instructions</label>
            <textarea id="rm" className="in" style={{ height: 80, padding: '10px 12px', resize: 'vertical' }} value={instructions} readOnly={!editable} onChange={(e) => setInstructions(e.target.value)} />
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>Rates are per tyre from the customer's price list. Tyres rejected at inspection are not charged.</div>
          {saved && saved.deliveries.length > 0 && (
            <div style={{ fontSize: 14 }}>
              <span className="lbl">Sent back on</span>
              {saved.deliveries.map((d) => (
                <div key={d.deliveryNo}><Link to={rtDelivery(d.deliveryNo)} style={{ fontWeight: 600 }}>{d.deliveryNo}</Link> · {d.status}{d.invoiceNo && <> · invoice <Link to={rtInvoice(d.invoiceNo)}>{d.invoiceNo}</Link></>}</div>
              ))}
            </div>
          )}
        </section>
        <section className="card" style={{ flex: '1 1 320px', padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 9, fontSize: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--label)' }}>Tyres</span><span>{filled.length} ({cold} cold, {filled.length - cold} hot)</span></div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--label)' }}>Taxable value</span><span className="r">{inr2(sub)}</span></div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}><span style={{ color: 'var(--label)' }}>GST {GST_PCT}% ({igst ? 'IGST' : 'CGST + SGST'})</span><span className="r">{inr2(tax)}</span></div>
          <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--line)', paddingTop: 10, fontSize: 18, fontWeight: 700 }}><span>Estimated total</span><span className="r">{inr2(Math.round(sub + tax))}</span></div>
        </section>
      </div>
    </>
  );
}
