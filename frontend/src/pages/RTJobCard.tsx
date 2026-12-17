import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { Async, Banner, ErrorBox, PageHeader, TableBox, Tag, useToast } from '../components/ui';
import { CardHead, Pairs, ProcTag, STAGE, Workflow, cardState, mono, pairLabel, tick, type Inspection, type JobCard } from '../components/retread';
import { fmtDate, fmtDateTime, inr, qty } from '../format';
import { useApi } from '../hooks';
import { PATHS, productionOrder, rtCollect, rtDelivery, rtInvoice, rtOrder } from '../paths';
import { useSession } from '../session';
import { stockIn, toNum, useStockItems, useWarehouses, type LookupItem, type Warehouse } from '../components/inventory-live';
import { Picker } from '../components/ui';
import { invDocView } from '../docs';

type Decision = 'accept' | 'repair' | 'reject';
type CheckKey = 'bead' | 'side' | 'belt' | 'sep' | 'ply';

const CHECKS: [CheckKey, string][] = [['bead', 'Bead OK'], ['side', 'Sidewall OK'], ['belt', 'Belt / ply not exposed'], ['sep', 'No separation'], ['ply', 'Needs patch repair']];
const DECISIONS: [Decision, string, string, string][] = [['accept', 'Accept', '#DCFCE7', '#166534'], ['repair', 'Accept with repair', '#FEF3C7', '#92400E'], ['reject', 'Reject', '#FEE2E2', '#991B1B']];
const FLOOR = ['Buffing', 'Skiving', 'Cementing', 'Filling', 'Building', 'Curing'];
const HINT: Record<string, string> = {
  Buffing: 'e.g. buffed circumference and texture', Skiving: 'e.g. cuts and stone drills cleaned out', Cementing: 'e.g. cement sprayed, drying time',
  Filling: 'e.g. skived spots filled with cushion gum', Building: 'e.g. tread rubber weight and pattern',
};

/** One tyre's card: the inspection decision, then each shop-floor stage ticked as it is done. */
export default function RTJobCardPage() {
  const { jobNo } = useParams();
  const state = useApi<{ card: JobCard; stages: string[] }>(`/retread/job-cards/${jobNo}`);
  return (
    <Async state={state} label={`Opening Job Card ${jobNo}…`}>
      {(d) => <Card key={`${d.card.jobNo}:${d.card.stage}:${d.card.status}`} card={d.card} stages={d.stages} reload={state.reload} />}
    </Async>
  );
}

function Card({ card, stages, reload }: { card: JobCard; stages: string[]; reload: () => void }) {
  const session = useSession();
  const toast = useToast();
  const canWork = session.can('rt', 'Update');
  const ins: Inspection = card.inspection ?? {};
  const inspecting = card.status === 'Open' && card.stage <= STAGE.inspection;
  const canInspect = inspecting && canWork;

  const [form, setForm] = useState({
    dot: ins.dot ?? '', timesRetreaded: ins.timesRetreaded?.toString() ?? '', treadLeft: ins.treadLeft?.toString() ?? '', injuries: ins.injuries?.toString() ?? '',
    notes: ins.notes ?? '', rejectReason: ins.rejectReason ?? '',
  });
  const [checks, setChecks] = useState<Record<CheckKey, boolean>>({ bead: !!ins.checks?.bead, side: !!ins.checks?.side, belt: !!ins.checks?.belt, sep: !!ins.checks?.sep, ply: !!ins.checks?.ply });
  const [decision, setDecision] = useState<Decision | null>(ins.decision ?? null);
  const [detail, setDetail] = useState('');
  const [operator, setOperator] = useState('');
  const [buff, setBuff] = useState({ circumference: '', width: '', radius: '', texture: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const state = cardState(card, stages);
  const rejected = card.status === 'Rejected' || (inspecting && decision === 'reject');
  const done = new Map((card.stageLog ?? []).map((l) => [l.stage, l]));
  const current = card.status === 'Open' && card.stage >= STAGE.buffing && card.stage <= STAGE.curing ? stages[card.stage] : null;
  const lastDone = card.status === 'Open' && card.stage > STAGE.buffing && card.stage <= STAGE.curing && !card.curingBatch ? stages[card.stage - 1] : null;

  async function run(fn: () => Promise<unknown>, okText: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
      toast.ok(okText);
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, 'Something went wrong. Nothing was saved; try again.'));
    } finally {
      setBusy(false);
    }
  }

  const saveInspection = () => run(
    () => api.put(`/retread/job-cards/${card.jobNo}/inspection`, { ...form, checks, decision }),
    decision === 'reject' ? `${card.jobNo} rejected. It goes back to the customer uncharged.` : decision ? `${card.jobNo} accepted and sent to Buffing.` : 'Inspection details saved. Choose a decision to move the tyre on.',
  );
  const finishStage = () => run(
    () => api.post(`/retread/job-cards/${card.jobNo}/advance`, { detail, operator, ...(current === 'Buffing' ? { buffing: buff } : {}) }),
    `${current} done.`,
  );
  const undo = () => run(() => api.post(`/retread/job-cards/${card.jobNo}/back`), `${lastDone} un-ticked.`);
  const fieldError = (f: string) => (error?.details?.field === f ? error.message : undefined);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  return (
    <>
      <PageHeader
        title={`Job Card ${card.jobNo}`}
        tag={<><Tag tone={state.tone}>{state.label}</Tag> <ProcTag process={card.process} long /></>}
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Retreading' }, { label: 'Job Cards', to: PATHS.RTJobCards }, { label: card.jobNo }]}
        actions={<>
          <button className="btn2" type="button" onClick={() => window.print()}>Print job card</button>
          <Link className="btn2" to={PATHS.RTBoard}>Production board</Link>
        </>}
      />
      <Workflow at={card.stage <= STAGE.inspection ? 'jobcard' : card.stage === STAGE.curing ? 'curing' : card.stage >= STAGE.ready ? 'delivery' : 'floor'} />

      {error && !error.details?.field && <ErrorBox error={error} />}
      {card.status === 'Ready' && (
        <Banner tone="success" action={card.deliveryNo ? <Link className="btn2" to={rtDelivery(card.deliveryNo)}>Open {card.deliveryNo}</Link> : <Link className="btn2" to={PATHS.RTDeliveries}>Deliveries</Link>}>
          <b>Cured and ready.</b> {card.deliveryNo ? `It is on delivery form ${card.deliveryNo}.` : 'Make a delivery form to send it back to the customer.'}
        </Banner>
      )}
      {card.status === 'Delivered' && (
        <Banner tone="note" action={card.invoiceNo ? <Link className="btn2" to={rtInvoice(card.invoiceNo)}>Invoice {card.invoiceNo}</Link> : undefined}>
          Delivered{card.deliveryNo && <> on <Link to={rtDelivery(card.deliveryNo)}>{card.deliveryNo}</Link></>}.{card.invoiceNo ? '' : ' Not charged.'}
        </Banner>
      )}

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px', fontSize: 14 }}>
        <Pairs style={{ flex: '1 1 380px' }}>
          <span style={pairLabel}>Customer</span><span style={{ fontWeight: 600 }}>{card.customerName}</span>
          <span style={pairLabel}>Order / Collection</span><span><Link to={rtOrder(card.orderNo)}>{card.orderNo}</Link>{card.collectionNo && <> · <Link to={rtCollect(card.orderNo)}>{card.collectionNo}</Link></>}</span>
          {card.productionOrder && <><span style={pairLabel}>Production Order</span><span><Link to={productionOrder(card.productionOrder)}>{card.productionOrder}</Link></span></>}
          <span style={pairLabel}>Tyre</span><span>{card.size} · {card.brand || '–'} · serial <span style={mono}>{card.serial}</span></span>
        </Pairs>
        <Pairs style={{ flex: '1 1 300px' }}>
          <span style={pairLabel}>Tread pattern</span><span>{card.pattern || '–'}</span>
          <span style={pairLabel}>Promised</span><span>{fmtDate(card.promisedDate)}</span>
          <span style={pairLabel}>Rate</span><span>{card.customerCode === 'OWN-STOCK' ? 'Own stock' : card.status === 'Rejected' ? 'Not charged' : `${inr(card.rate)} + GST`}</span>
        </Pairs>
      </section>

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10, alignItems: 'baseline' }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>Initial inspection</h2>
          {ins.by && <span style={{ fontSize: 13, color: 'var(--muted)' }}>Recorded by {ins.by}{ins.at ? ` · ${fmtDateTime(ins.at)}` : ''}</span>}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px 20px' }}>
          <div style={{ flex: '1 1 150px' }}><label className="lbl" htmlFor="dot">Casing age (DOT week/year)</label><input id="dot" className="in" placeholder="19 / 2022" value={form.dot} readOnly={!canInspect} onChange={(e) => set({ dot: e.target.value })} /></div>
          <div style={{ flex: '1 1 150px' }}><label className="lbl" htmlFor="prev">Times retreaded before</label><input id="prev" className="in" inputMode="numeric" value={form.timesRetreaded} readOnly={!canInspect} onChange={(e) => set({ timesRetreaded: e.target.value })} /></div>
          <div style={{ flex: '1 1 150px' }}><label className="lbl" htmlFor="td">Tread left (mm)</label><input id="td" className="in" inputMode="decimal" value={form.treadLeft} readOnly={!canInspect} onChange={(e) => set({ treadLeft: e.target.value })} /></div>
          <div style={{ flex: '1 1 150px' }}><label className="lbl" htmlFor="inj">Injuries to repair</label><input id="inj" className="in" inputMode="numeric" value={form.injuries} readOnly={!canInspect} onChange={(e) => set({ injuries: e.target.value })} /></div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 24px', fontSize: 14 }}>
          {CHECKS.map(([k, label]) => (
            <label key={k} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input type="checkbox" style={tick} checked={checks[k]} disabled={!canInspect} onChange={(e) => setChecks({ ...checks, [k]: e.target.checked })} />{label}
            </label>
          ))}
        </div>
        <div><label className="lbl" htmlFor="nt">Inspector's notes</label><textarea id="nt" className="in" style={{ height: 60, padding: '10px 12px', resize: 'vertical' }} value={form.notes} readOnly={!canInspect} onChange={(e) => set({ notes: e.target.value })} /></div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <span className="lbl" style={{ margin: 0 }}>Decision</span>
          {DECISIONS.map(([id, label, bg, fg]) => (
            <button key={id} type="button" aria-pressed={decision === id} disabled={!canInspect} onClick={() => setDecision(decision === id ? null : id)}
              style={{ height: 38, padding: '0 16px', borderRadius: 8, font: 'inherit', fontSize: 14, fontWeight: 600, cursor: canInspect ? 'pointer' : 'default',
                ...(decision === id ? { background: bg, color: fg, border: `2px solid ${fg}` } : { background: '#fff', color: 'var(--text-2)', border: '1px solid var(--field-edge)', opacity: canInspect ? 1 : 0.55 }) }}>{label}</button>
          ))}
          {inspecting && !decision && <span style={{ fontSize: 13, color: 'var(--muted)' }}>Not decided yet</span>}
        </div>
        {rejected && (
          <>
            <div>
              <label className="lbl" htmlFor="rr">Why is it rejected? (printed on the delivery form)</label>
              <input id="rr" className="in" value={form.rejectReason} readOnly={!canInspect} aria-invalid={!!fieldError('rejectReason') || undefined} placeholder="e.g. belt separation" onChange={(e) => set({ rejectReason: e.target.value })} />
              {fieldError('rejectReason') && <div className="field-err">{fieldError('rejectReason')}</div>}
            </div>
            <div role="alert" style={{ background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 8, padding: '10px 14px', fontSize: 14, color: '#991B1B' }}>Rejected tyres are not charged. They go back to the customer on the delivery form with the reason.</div>
          </>
        )}
        {canInspect && (
          <div className="no-print">
            <button type="button" className="btn" disabled={busy} onClick={saveInspection}>
              {busy ? 'Saving…' : decision === 'reject' ? 'Save – reject the tyre' : decision ? 'Save – send to Buffing' : 'Save inspection'}
            </button>
          </div>
        )}
        {inspecting && !canWork && <div style={{ fontSize: 13, color: 'var(--muted)' }}>Your role may look at job cards but not change them.</div>}
      </section>

      <section className="card" style={{ overflow: 'hidden' }}>
        <CardHead title="Shop-floor stages" note={current && canWork ? 'Mark a stage done when it is finished; the next one opens' : undefined} />
        <TableBox>
          <table>
            <thead><tr><th>Done</th><th>Stage</th><th>Details</th><th>Operator</th><th>Finished at</th><th /></tr></thead>
            <tbody>
              {FLOOR.map((name) => {
                const log = done.get(name);
                const isCurrent = name === current;
                const isCuring = name === 'Curing';
                return (
                  <tr key={name} style={card.status === 'Rejected' ? { opacity: 0.4 } : isCurrent ? { background: 'var(--accent-soft)' } : undefined}>
                    <td><input type="checkbox" style={tick} checked={!!log} disabled aria-label={`Done: ${name}`} readOnly /></td>
                    <td style={{ fontWeight: 600 }}>{name}</td>
                    <td style={{ whiteSpace: 'normal', color: 'var(--text-2)', minWidth: 240 }}>
                      {log ? (log.detail || '–')
                        : isCurrent && isCuring ? (card.curingBatch ? `${card.process} chamber – batch ${card.curingBatch}` : 'Built and waiting. Add it to a batch on the Curing screen.')
                        : isCurrent && canWork && name === 'Buffing' ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                            {([['circumference', 'Circumference (mm)', 150], ['width', 'Crown width (mm)', 140], ['radius', 'Radius (mm)', 110], ['texture', 'Texture (RMA 1–6)', 130]] as const).map(([k, label, w]) => (
                              <label key={k} style={{ display: 'flex', flexDirection: 'column', fontSize: 12, color: 'var(--label)', gap: 2 }}>{label}
                                <input className="in" style={{ height: 34, width: w }} inputMode={k === 'texture' ? 'text' : 'decimal'} value={buff[k]} aria-invalid={!!fieldError(`buffing.${k}`) || undefined} onChange={(e) => setBuff({ ...buff, [k]: e.target.value })} />
                              </label>
                            ))}
                            {['circumference', 'width'].map((k) => fieldError(`buffing.${k}`) && <div key={k} className="field-err" style={{ flexBasis: '100%' }}>{fieldError(`buffing.${k}`)}</div>)}
                          </div>
                        )
                        : isCurrent && canWork ? <input className="in" style={{ height: 34 }} value={detail} placeholder={HINT[name]} aria-label={`${name} details`} onChange={(e) => setDetail(e.target.value)} />
                        : '–'}
                    </td>
                    <td>{log ? (log.operator || '–') : isCurrent && !isCuring && canWork ? <><input className="in" style={{ height: 34, width: 160 }} value={operator} placeholder="Staff name" aria-label={`${name} done by (staff name)`} aria-invalid={!!fieldError('operator') || undefined} onChange={(e) => setOperator(e.target.value)} />{fieldError('operator') && <div className="field-err">{fieldError('operator')}</div>}</> : '–'}</td>
                    <td>{log ? fmtDateTime(log.at) : '–'}</td>
                    <td style={{ textAlign: 'right' }} className="no-print">
                      {isCurrent && isCuring && <Link className="btn2" style={{ height: 32, fontSize: 13 }} to={PATHS.RTCuring}>Curing</Link>}
                      {isCurrent && !isCuring && canWork && <button type="button" className="btn" style={{ height: 32, fontSize: 13 }} disabled={busy} onClick={finishStage}>{busy ? 'Saving…' : 'Mark done'}</button>}
                      {name === lastDone && canWork && <button type="button" className="link-btn" style={{ fontSize: 13 }} disabled={busy} onClick={undo}>Undo</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableBox>
        {inspecting && <div style={{ padding: '12px 20px', fontSize: 13, color: 'var(--muted)' }}>The stages open once the tyre is accepted at inspection.</div>}
      </section>

      {card.status !== 'Rejected' && card.stage >= STAGE.buffing && <Materials card={card} canWork={canWork && card.status !== 'Delivered'} reload={reload} />}
    </>
  );
}

interface MatRow { key: number; itemCode: string; qty: string; warehouse: string }
let mseq = 0;
const blankRow = (): MatRow => ({ key: ++mseq, itemCode: '', qty: '', warehouse: '' });

/** Material is never taken for production from a damaged-goods store. */
const isDamaged = (w: Warehouse) => /DAMAGE|SCRAP|REJECT/i.test(`${w.code} ${w.name || ''}`);
const storeRank = (code: string) => { const i = [/PROD/i, /MAIN/i].findIndex((r) => r.test(code)); return i < 0 ? 2 : i; };

/** The store a row comes from unless one is chosen: production floor, then main store, then any other with enough stock (as the server picks). */
function autoStore(item: LookupItem | undefined, qty: number, stores: Warehouse[]): string {
  const has = (w: Warehouse) => stockIn(item, w.code);
  const need = qty > 0 ? qty : 1e-9; // before the quantity is typed: any store that has it
  return (stores.find((w) => has(w) >= need) || stores.find((w) => has(w) > 0) || stores[0])?.code || '';
}

/** Material used on this tyre. Each row comes from the store that has it; booking posts one goods issue per store. */
function Materials({ card, canWork, reload }: { card: JobCard; canWork: boolean; reload: () => void }) {
  const toast = useToast();
  const items = useStockItems(canWork);
  const warehouses = useWarehouses(canWork);
  const [rows, setRows] = useState<MatRow[]>([blankRow()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const used = card.materials ?? [];
  const stores = (warehouses.data?.rows ?? [])
    .filter((w) => w.active !== false && (!card.branch || w.branch === card.branch) && !isDamaged(w))
    .sort((a, b) => storeRank(a.code) - storeRank(b.code));
  const itemOf = (code: string) => items.data?.rows.find((i) => i.code === code);
  const storeOf = (r: MatRow) => r.warehouse || autoStore(itemOf(r.itemCode), toNum(r.qty), stores);
  const setRow = (key: number, patch: Partial<MatRow>) => setRows(rows.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  async function book() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ goodsIssues?: { docNum: number; warehouse: string }[]; waiting: number; started: number[] }>(`/retread/job-cards/${card.jobNo}/materials`, {
        lines: rows.filter((r) => r.itemCode).map((r) => ({ itemCode: r.itemCode, qty: r.qty, warehouse: storeOf(r) })),
      });
      const gis = (res.goodsIssues ?? []).map((g) => `Goods Issue ${g.docNum} (${g.warehouse})`).join(', ');
      toast.ok(res.waiting
        ? `${gis ? `${gis} made. ` : ''}Not enough stock for ${res.waiting} item${res.waiting > 1 ? 's' : ''}: ${res.started.length ? `Production Order ${res.started.join(', ')} started` : 'waiting for the production order already running'}. The tyre waits until it is made.`
        : `Material booked and taken out of stock: ${gis}.`);
      setRows([blankRow()]);
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, 'Something went wrong. Nothing was booked; try again.'));
    } finally {
      setBusy(false);
    }
  }
  const rowErr = (n: number, f: string) => (error?.details as { rows?: Record<number, Record<string, string>> } | undefined)?.rows?.[n]?.[f];

  return (
    <section className="card" style={{ overflow: 'hidden' }}>
      <CardHead title="Material used" note={canWork ? 'Tread rubber, cushion gum, cement, patches. Each row is taken from the store that has it.' : undefined} />
      {used.length > 0 && (
        <TableBox>
          <table>
            <thead><tr><th>Item</th><th className="r">Qty</th><th>Warehouse</th><th>Goods Issue</th><th>Booked by</th><th>At</th></tr></thead>
            <tbody>
              {used.map((m, i) => (
                <tr key={i}>
                  <td><b>{m.itemCode}</b> {m.description}</td>
                  <td className="r">{m.qty} {m.uom}</td>
                  <td>{m.warehouse || '–'}</td>
                  <td>{m.status === 'waiting'
                    ? <span className="tag" style={{ background: '#FEF3C7', color: '#92400E' }}>Waiting for <Link to={productionOrder(m.productionOrder!)} style={{ color: 'inherit' }}>Production Order {m.productionOrder}</Link></span>
                    : m.goodsIssue ? <Link to={invDocView('goodsIssue', m.goodsIssue)}>{m.goodsIssue}</Link> : '–'}</td>
                  <td>{m.by || '–'}</td>
                  <td>{m.at ? fmtDateTime(m.at) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableBox>
      )}
      {!used.length && !canWork && <div style={{ padding: '12px 20px', fontSize: 13, color: 'var(--muted)' }}>No material booked.</div>}
      {canWork && (
        <div className="no-print" style={{ padding: '14px 20px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {error && !error.details?.rows && <ErrorBox error={error} />}
          {rows.map((r, i) => {
            const item = itemOf(r.itemCode);
            const wh = storeOf(r);
            const have = item ? stockIn(item, wh) : 0;
            const want = toNum(r.qty);
            return (
              <div key={r.key} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 300px' }}>
                  {items.data ? <Picker id={`mi${r.key}`} value={r.itemCode} height={34} invalid={!!rowErr(i + 1, 'itemCode')} placeholder="Material item"
                    options={items.data.rows.map((it) => ({ value: it.code, label: it.name, note: `${it.code} · ${it.uom}` }))} onPick={(v) => setRow(r.key, { itemCode: v, warehouse: '' })} /> : <div className="in" style={{ height: 34 }}>Getting items…</div>}
                  {rowErr(i + 1, 'itemCode') && <div className="field-err">{rowErr(i + 1, 'itemCode')}</div>}
                </div>
                <div>
                  <input className="in" style={{ height: 34, width: 100 }} inputMode="decimal" placeholder="Qty" aria-label={`Material ${i + 1} quantity`} value={r.qty} aria-invalid={!!rowErr(i + 1, 'qty') || undefined} onChange={(e) => setRow(r.key, { qty: e.target.value })} />
                  {rowErr(i + 1, 'qty') && <div className="field-err">{rowErr(i + 1, 'qty')}</div>}
                </div>
                <div style={{ minWidth: 200 }}>
                  <select className="in" style={{ height: 34, width: 200 }} aria-label={`Material ${i + 1} from warehouse`} value={wh} onChange={(e) => setRow(r.key, { warehouse: e.target.value })}>
                    {stores.map((w) => <option key={w.code} value={w.code}>{w.code}{item ? ` – ${qty(stockIn(item, w.code))} ${item.uom}` : ` – ${w.name}`}</option>)}
                  </select>
                  {item && (
                    <div style={{ fontSize: 12, marginTop: 3, color: want > have ? '#B45309' : 'var(--muted)' }}>
                      {want > have ? `Only ${qty(have)} ${item.uom} in ${wh}` : `${qty(have)} ${item.uom} in ${wh}`}
                    </div>
                  )}
                  {rowErr(i + 1, 'warehouse') && <div className="field-err">{rowErr(i + 1, 'warehouse')}</div>}
                </div>
                <button type="button" className="tb" aria-label={`Remove material ${i + 1}`} style={{ width: 34, height: 34 }} onClick={() => setRows(rows.length > 1 ? rows.filter((x) => x.key !== r.key) : [blankRow()])}>✕</button>
              </div>
            );
          })}
          {error?.details?.rows && <div className="field-err">{error.message}</div>}
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="btn2" onClick={() => setRows([...rows, blankRow()])}>+ Add material</button>
            <button type="button" className="btn" disabled={busy || !stores.length || !rows.some((r) => r.itemCode)} onClick={book}>{busy ? 'Booking…' : 'Book material'}</button>
          </div>
        </div>
      )}
    </section>
  );
}
