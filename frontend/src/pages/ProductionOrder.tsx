import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError, query } from '../api';
import { FootNote, InfoCard, LinesCard, ProdStatusTag, RemarksCard, prodIsOpen, round2, toNum, useStockItems, useWarehouses, whLabel } from '../components/inventory-live';
import { SpecialComponents, compPayload, type CompRow } from '../components/special-components';
import { Banner, ConfirmBar, EmptyState, ErrorBox, Loading, PageHeader, TableBox, useToast } from '../components/ui';
import { docNew, docView, invDocView } from '../docs';
import { daysFromToday, fmtDate, fmtDateTime, inr2, qty, todayYmd } from '../format';
import { useAction, useApi } from '../hooks';
import { PATHS, rtJobCard } from '../paths';
import { useSession } from '../session';

interface Component {
  itemCode: string; description: string; uom: string; baseQty: number; plannedQty: number; issuedQty: number; warehouse: string;
  available: number; stillNeeded: number; short: boolean; behind: boolean;
}

interface Order {
  /** set on a retread tyre's own order */
  jobCard?: string;
  docNum: number; branch: string; itemCode: string; itemName: string; uom: string; plannedQty: number; completedQty: number;
  warehouse: string; status: string; orderDate: string; dueDate: string; salesOrder?: number; remarks?: string;
  components: Component[]; createdBy?: string; createdAt?: string;
  kind?: 'Standard' | 'Special'; customer?: string; customerName?: string;
  postings?: { qty: number; postingDate: string; goodsIssue?: number; goodsReceipt: number; cost: number }[];
}

type Action = 'release' | 'complete' | 'close' | 'cancel';

/** One production order: what it needs, what is done, and the steps Release → Report completion → Close. */
export default function ProductionOrder() {
  const session = useSession();
  const toast = useToast();
  const { docNum = '' } = useParams();
  const state = useApi<{ order: Order }>(`/production-orders/${encodeURIComponent(docNum)}`);
  const order = state.data?.order;

  const [asking, setAsking] = useState<Action | null>(null);
  const [doneQty, setDoneQty] = useState('');
  const [doneDate, setDoneDate] = useState(todayYmd());
  const [error, setError] = useState<ApiError | null>(null);
  /** a special order's typed components, while it is planned and being edited */
  const [editing, setEditing] = useState<CompRow[] | null>(null);
  const editable = !!order && order.kind === 'Special' && order.status === 'Planned' && session.can('prod', 'Update');
  const stockItems = useStockItems(editable);
  const whs = useWarehouses(editable);
  useEffect(() => { setEditing(null); }, [order]);

  const [saveComps, savingComps] = useAction(async (rows: CompRow[], o: Order) => {
    setError(null);
    await api.put(`/production-orders/${o.docNum}/components`, { components: compPayload(rows) });
    toast.ok(`Components of Production Order ${o.docNum} saved.`);
    state.reload();
  }, setError);

  const [run, busy] = useAction(async (action: Action, o: Order) => {
    setError(null);
    const done = toNum(doneQty);
    await api.post<{ order: { docNum: number } }>(`/production-orders/${o.docNum}/${action}`, action === 'complete' ? { qty: done, postingDate: doneDate || undefined } : {});
    toast.ok(action === 'release' ? `Production Order ${o.docNum} released. Its components are reserved.`
      : action === 'complete' ? `${qty(done)} ${o.uom} reported complete on Production Order ${o.docNum}. A goods issue took the components out and a goods receipt put the product in.`
        : action === 'close' ? `Production Order ${o.docNum} closed.`
          : `Production Order ${o.docNum} cancelled.`);
    setAsking(null);
    state.reload();
  }, setError);

  const ask = (action: Action, o: Order) => {
    setError(null);
    if (action === 'complete') {
      setDoneQty(String(round2(o.plannedQty - o.completedQty)));
      setDoneDate(todayYmd());
    }
    setAsking(action);
  };

  const crumbs = [{ label: 'Home', to: '/' }, { label: 'Production' }, { label: 'Production Orders', to: PATHS.ProductionOrders }, { label: docNum }];

  if (!order) {
    return (
      <>
        <PageHeader title={`Production Order ${docNum}`} crumbs={crumbs} />
        {state.error ? (
          <>
            <ErrorBox error={state.error} onRetry={state.error.status === 404 || state.error.status === 403 ? undefined : state.reload} />
            {state.error.status === 404 && (
              <section className="card">
                <EmptyState title={`Production Order ${docNum} is not here`} text="Check the number, or find the order in the list."
                  action={<Link className="btn2" to={PATHS.ProductionOrders}>Open Production Orders</Link>} />
              </section>
            )}
          </>
        ) : <Loading label={`Opening Production Order ${docNum}…`} />}
      </>
    );
  }

  const canUpdate = session.can('prod', 'Update');
  const open = prodIsOpen(order.status);
  const left = round2(order.plannedQty - order.completedQty);
  const pct = order.plannedQty ? Math.round(order.completedQty / order.plannedQty * 100) : 0;
  const shorts = open ? order.components.filter((c) => c.short && c.stillNeeded > 0) : [];
  const late = open && daysFromToday(order.dueDate) < 0;
  const qtyError = error?.details?.field === 'qty' ? error.message : undefined;
  const warehouses = session.meta.warehouses;
  const flow = order.status === 'Cancelled' ? ['Planned', 'Cancelled'] : ['Planned', 'Released', 'Closed'];
  const canBuy = session.can('buy', 'Add');

  return (
    <>
      <PageHeader
        title={`Production Order ${order.docNum}`}
        tag={<ProdStatusTag status={order.status} />}
        crumbs={crumbs}
        actions={<>
          <button className="btn2" type="button" onClick={() => window.print()}>Print</button>
          {canUpdate && order.status === 'Planned' && <button className="btn" type="button" disabled={busy} onClick={() => ask('release', order)}>Release</button>}
          {order.jobCard && <Link className="btn" to={rtJobCard(order.jobCard)}>Job Card {order.jobCard}</Link>}
          {canUpdate && !order.jobCard && order.status === 'Released' && left > 0 && <button className="btn" type="button" disabled={busy} onClick={() => ask('complete', order)}>Report completion</button>}
          {canUpdate && !order.jobCard && order.status === 'Released' && <button className={left > 0 ? 'btn2' : 'btn'} type="button" disabled={busy} onClick={() => ask('close', order)}>Close</button>}
          {canUpdate && !order.jobCard && open && order.completedQty === 0 && <button className="btn2" type="button" disabled={busy} style={{ color: 'var(--danger-ink)' }} onClick={() => ask('cancel', order)}>Cancel order</button>}
        </>}
      />

      {error && !(asking === 'complete' && qtyError) && <ErrorBox title="That did not go through." error={error} />}

      {asking === 'release' && (
        <ConfirmBar title="Release this order to the shop floor?" yes="Release" no="Not yet" busy={busy} onYes={() => { void run('release', order); }} onNo={() => setAsking(null)}
          text={`Its components are reserved in their warehouses and ${qty(order.plannedQty)} ${order.uom} of ${order.itemName} shows as on order. An order cannot go back to Planned; it can still be cancelled while nothing is made.`} />
      )}
      {asking === 'complete' && (
        <ConfirmBar title="Report completion." yes="Report completion" no="Not now" busy={busy} onYes={() => { void run('complete', order); }} onNo={() => setAsking(null)}
          text={`The finished quantity goes into ${order.warehouse} and its components are taken from stock. This cannot be undone.`}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 16px', marginTop: 12, alignItems: 'flex-start' }}>
            <div>
              <label className="lbl" htmlFor="dq">Quantity completed ({order.uom})</label>
              <input id="dq" className="in" style={{ width: 160, textAlign: 'right' }} inputMode="decimal" value={doneQty} aria-invalid={qtyError ? true : undefined} onChange={(e) => setDoneQty(e.target.value)} />
              {qtyError ? <div className="field-err">{qtyError}</div> : <div style={{ fontSize: 12, marginTop: 4 }}>{qty(left)} {order.uom} left on this order</div>}
            </div>
            <div>
              <label className="lbl" htmlFor="dd">Date</label>
              <input id="dd" className="in" style={{ width: 170 }} type="date" value={doneDate} onChange={(e) => setDoneDate(e.target.value)} />
              {!doneDate && <div style={{ fontSize: 12, marginTop: 4 }}>Left empty, today is used.</div>}
            </div>
          </div>
        </ConfirmBar>
      )}
      {asking === 'close' && (
        <ConfirmBar title="Close this order?" yes="Close order" busy={busy} onYes={() => { void run('close', order); }} onNo={() => setAsking(null)}
          text={`${left > 0 ? `It closes at ${qty(order.completedQty)} of ${qty(order.plannedQty)} ${order.uom}; the ${qty(left)} ${order.uom} not made will no longer be planned, and the components still reserved are freed.` : `All ${qty(order.plannedQty)} ${order.uom} are made.`} A closed order cannot be opened again.`} />
      )}
      {asking === 'cancel' && (
        <ConfirmBar danger title="Cancel this order?" yes="Cancel order" busy={busy} onYes={() => { void run('cancel', order); }} onNo={() => setAsking(null)}
          text={`Nothing has been made on it.${order.status === 'Released' ? ' The reserved components are freed.' : ''} A cancelled order cannot be opened again.`} />
      )}

      {order.status === 'Released' && left <= 0 && asking === null && (
        <Banner tone="success" action={canUpdate ? <button type="button" className="btn2" disabled={busy} onClick={() => ask('close', order)}>Close order</button> : undefined}>
          All {qty(order.plannedQty)} {order.uom} are made. Close the order to finish it.
        </Banner>
      )}
      {shorts.length > 0 && (
        <div role="status" style={{ background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 10, padding: '12px 16px', fontSize: 14, color: 'var(--danger-ink)', lineHeight: 1.5 }}>
          {shorts.map((c, i) => <div key={i}>{c.description}: {qty(c.available)} {c.uom} in {c.warehouse}, {qty(c.stillNeeded)} {c.uom} still needed.</div>)}
        </div>
      )}

      <InfoCard
        left={[
          ['Product', order.kind === 'Special' ? <b>{order.itemCode} – {order.itemName}</b> : <b><Link to={`${PATHS.BOM}${query({ item: order.itemCode })}`} title="Open its Bill of Materials">{order.itemCode}</Link> – {order.itemName}</b>],
          ['Type', order.kind === 'Special' ? 'Special: components typed for this order' : 'Standard: from the Bill of Materials'],
          !!order.customerName && ['Customer', order.customerName],
          ['Planned quantity', `${qty(order.plannedQty)} ${order.uom}`],
          ['Completed', <><b>{qty(order.completedQty)} {order.uom}</b> ({pct}%)</>],
          ['Warehouse', whLabel(order.warehouse, warehouses)],
          ['Branch', order.branch],
        ]}
        right={[
          ['No.', <b>{order.docNum}</b>],
          ['Order Date', fmtDate(order.orderDate)],
          ['Due Date', late ? <b style={{ color: '#B91C1C' }}>{fmtDate(order.dueDate)} · late</b> : fmtDate(order.dueDate)],
          !!order.jobCard && ['Retread tyre', <span><Link to={rtJobCard(order.jobCard)}>Job Card {order.jobCard}</Link> – material booked on the job card is issued here; the order closes when the tyre is cured</span>],
          !!order.salesOrder && ['Linked to', session.can('so', 'View') ? <Link to={docView('salesOrder', order.salesOrder)}>Sales Order {order.salesOrder}</Link> : `Sales Order ${order.salesOrder}`],
          ['Status flow', <>{flow.map((s, i) => <span key={s}>{i > 0 && ' → '}{s === order.status ? <b>{s}</b> : s}</span>)}</>],
          !!order.createdBy && ['Added by', <>{order.createdBy}{order.createdAt ? <span style={{ color: 'var(--muted)' }}> · {fmtDateTime(order.createdAt)}</span> : null}</>],
        ]}
      />

      {editable && editing && stockItems.data && whs.data ? (
        <LinesCard title="Components" note="Typed for this order: change them, then save">
          <SpecialComponents rows={editing} onChange={setEditing} items={stockItems.data.rows} warehouses={whs.data.rows.filter((w) => w.active !== false)} planned={order.plannedQty}
            rowErrors={error?.details?.rows as Record<string, Record<string, string>> | undefined} />
          <div style={{ display: 'flex', gap: 8, padding: '0 16px 14px' }}>
            <button type="button" className="btn" disabled={savingComps} onClick={() => { void saveComps(editing, order); }}>{savingComps ? 'Saving…' : 'Save components'}</button>
            <button type="button" className="btn2" disabled={savingComps} onClick={() => { setError(null); setEditing(null); }}>Cancel</button>
          </div>
        </LinesCard>
      ) : (
      <LinesCard title="Components" note={editable ? <button type="button" className="btn2" onClick={() => setEditing(order.components.map((c) => ({ itemCode: c.itemCode, qty: String(c.baseQty), warehouse: c.warehouse })))}>{order.components.length ? 'Change components' : 'Add components'}</button> : 'Components are taken from stock when completion is reported'}>
        {order.components.length === 0 ? <EmptyState title="This order has no components" text={order.kind === 'Special' ? 'Add the customer’s tyre and the materials this job takes before releasing it.' : 'Its Bill of Materials had no item rows when the order was added.'} /> : (
          <TableBox>
            <table>
              <thead>
                <tr>
                  <th scope="col">Item No.</th><th scope="col">Description</th><th scope="col" className="r">Base qty</th><th scope="col" className="r">Planned</th><th scope="col" className="r">Issued</th>
                  <th scope="col" className="r">Still needed</th><th scope="col" className="r">Available</th><th scope="col" className="r">Short by</th><th scope="col">Warehouse</th>
                </tr>
              </thead>
              <tbody>
                {order.components.map((c, i) => {
                  const shortBy = open ? Math.max(0, round2(c.stillNeeded - c.available)) : 0;
                  return (
                    <tr key={i}>
                      <td>{c.itemCode}</td>
                      <td><b>{c.description}</b></td>
                      <td className="r">{qty(c.baseQty)}</td>
                      <td className="r">{qty(c.plannedQty)} {c.uom}</td>
                      <td className="r">{c.behind ? <b style={{ color: '#92400E' }}>{qty(c.issuedQty)} {c.uom}</b> : `${qty(c.issuedQty)} ${c.uom}`}</td>
                      <td className="r">{open ? `${qty(c.stillNeeded)} ${c.uom}` : '–'}</td>
                      <td className="r">{shortBy > 0 ? <b style={{ color: 'var(--danger-ink)' }}>{qty(c.available)}</b> : qty(c.available)}</td>
                      <td className="r">{shortBy > 0 ? <b style={{ color: 'var(--danger-ink)' }}>{qty(shortBy)} {c.uom}</b> : '–'}</td>
                      <td>{c.warehouse}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableBox>
        )}
        <FootNote>Base qty is what one {order.uom} needs. Available is what is in that warehouse now. Short by is what is missing to finish the order.</FootNote>
      </LinesCard>
      )}

      {(order.postings?.length ?? 0) > 0 && (
        <LinesCard title="Stock postings" note="Each report of completion posted a goods issue of the components and a goods receipt of the product">
          <TableBox>
            <table>
              <thead><tr><th scope="col">Date</th><th scope="col" className="r">Quantity</th><th scope="col">Goods Issue</th><th scope="col">Goods Receipt</th><th scope="col" className="r">Cost</th></tr></thead>
              <tbody>
                {order.postings!.map((p, i) => (
                  <tr key={i}>
                    <td>{fmtDate(p.postingDate)}</td>
                    <td className="r">{qty(p.qty)} {order.uom}</td>
                    <td>{p.goodsIssue ? <Link to={invDocView('goodsIssue', p.goodsIssue)}>Goods Issue {p.goodsIssue}</Link> : '–'}</td>
                    <td><Link to={invDocView('goodsReceipt', p.goodsReceipt)}>Goods Receipt {p.goodsReceipt}</Link></td>
                    <td className="r">{inr2(p.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableBox>
        </LinesCard>
      )}

      <RemarksCard>
        {order.remarks || (shorts.length === 0 && <span style={{ color: 'var(--faint)' }}>None</span>)}
        {shorts.map((c, i) => (
          <div key={i}>
            {c.description} is short by {qty(Math.max(0, round2(c.stillNeeded - c.available)))} {c.uom} for the rest of the order.
          </div>
        ))}
        {shorts.length > 0 && canBuy && <div><Link to={docNew('purchaseOrder')}>Add a purchase order</Link> to bring in what is short.</div>}
      </RemarksCard>
    </>
  );
}
