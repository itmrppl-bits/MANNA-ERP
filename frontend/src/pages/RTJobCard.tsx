import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { Async, Banner, ErrorBox, PageHeader, TableBox, Tag, useToast } from '../components/ui';
import { CardHead, Pairs, ProcTag, STAGE, Workflow, cardState, mono, pairLabel, tick, type Inspection, type JobCard } from '../components/retread';
import { fmtDate, fmtDateTime, inr } from '../format';
import { useApi } from '../hooks';
import { PATHS, rtCollect, rtDelivery, rtInvoice, rtOrder } from '../paths';
import { useSession } from '../session';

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
  const [operator, setOperator] = useState(session.user.name);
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
    () => api.post(`/retread/job-cards/${card.jobNo}/advance`, { detail, operator }),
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
          <span style={pairLabel}>Tyre</span><span>{card.size} · {card.brand || '–'} · serial <span style={mono}>{card.serial}</span></span>
        </Pairs>
        <Pairs style={{ flex: '1 1 300px' }}>
          <span style={pairLabel}>Tread pattern</span><span>{card.pattern || '–'}</span>
          <span style={pairLabel}>Promised</span><span>{fmtDate(card.promisedDate)}</span>
          <span style={pairLabel}>Rate</span><span>{card.status === 'Rejected' ? 'Not charged' : `${inr(card.rate)} + GST`}</span>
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
                        : isCurrent && canWork ? <input className="in" style={{ height: 34 }} value={detail} placeholder={HINT[name]} aria-label={`${name} details`} onChange={(e) => setDetail(e.target.value)} />
                        : '–'}
                    </td>
                    <td>{log ? (log.operator || '–') : isCurrent && !isCuring && canWork ? <input className="in" style={{ height: 34, width: 140 }} value={operator} aria-label={`${name} operator`} onChange={(e) => setOperator(e.target.value)} /> : '–'}</td>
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
    </>
  );
}
