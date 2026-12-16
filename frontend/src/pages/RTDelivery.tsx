import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, errorText } from '../api';
import { Async, Banner, ErrorBox, PageHeader, TableBox, Tag, useToast } from '../components/ui';
import { CardHead, Pairs, TickStatus, Workflow, mono, pairLabel, tick, type RtDelivery } from '../components/retread';
import { fmtDate, ymd } from '../format';
import { useApi } from '../hooks';
import { PATHS, rtInvoice, rtJobCard, rtOrder } from '../paths';
import { useSession } from '../session';

/** One delivery form: tick each tyre as it is loaded, then dispatch and make the invoice. */
export default function RTDeliveryPage() {
  const { deliveryNo } = useParams();
  const state = useApi<{ delivery: RtDelivery; collected: number; from?: Record<string, string> }>(`/retread/deliveries/${deliveryNo}`);
  return (
    <Async state={state} label={`Opening delivery ${deliveryNo}…`}>
      {(d) => <Form key={d.delivery.deliveryNo + d.delivery.status + (d.delivery.invoiceNo || '')} delivery={d.delivery} collected={d.collected} from={d.from ?? {}} reload={state.reload} />}
    </Async>
  );
}

function Form({ delivery: d, collected, from, reload }: { delivery: RtDelivery; collected: number; from: Record<string, string>; reload: () => void }) {
  const [pick, setPick] = useState(false);
  const session = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const loading = d.status === 'Loading';
  const canWork = loading && session.can('rt', 'Update');
  const [loaded, setLoaded] = useState<Record<string, boolean>>(() => Object.fromEntries(d.tyres.map((t) => [t.jobNo, t.loaded])));
  const [head, setHead] = useState({ deliverTo: d.deliverTo || '', vehicle: d.vehicle || '', date: ymd(d.date) });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const total = d.tyres.length;
  const count = d.tyres.filter((t) => loaded[t.jobNo]).length;
  const all = count === total;
  const rejected = d.tyres.filter((t) => t.rejected).length;
  const late = d.promisedDate ? ymd(d.date) > ymd(d.promisedDate) : false;
  const slipNote = !d.collectionNo ? '' : collected === total ? ` Matches collection slip ${d.collectionNo}.` : ` Collection slip ${d.collectionNo} had ${collected} tyres; the others go back on another form.`;

  async function toggle(jobNo: string, on: boolean) {
    setLoaded((m) => ({ ...m, [jobNo]: on }));
    try {
      await api.put(`/retread/deliveries/${d.deliveryNo}`, { loaded: { [jobNo]: on } });
    } catch (e) {
      setLoaded((m) => ({ ...m, [jobNo]: !on }));
      toast.fail(errorText(e));
    }
  }

  async function saveHead(patch: Partial<typeof head>) {
    try {
      await api.put(`/retread/deliveries/${d.deliveryNo}`, patch);
    } catch (e) {
      toast.fail(errorText(e));
    }
  }

  async function dispatch() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.post(`/retread/deliveries/${d.deliveryNo}/dispatch`);
      toast.ok(rejected === total ? `${d.deliveryNo} dispatched. Nothing to invoice – every tyre on it was rejected.` : `${d.deliveryNo} dispatched. Make the invoice when you are ready.`);
      reload();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function invoice() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ delivery: RtDelivery }>(`/retread/deliveries/${d.deliveryNo}/invoice`);
      toast.ok(`Invoice ${res.delivery.invoiceNo} made for ${d.deliveryNo}.`);
      if (res.delivery.invoiceNo) navigate(rtInvoice(res.delivery.invoiceNo));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  const canInvoice = !loading && !d.invoiceNo && rejected < total && session.can('rt', 'Update');
  if (pick) return <PickList d={d} from={from} onBack={() => setPick(false)} />;

  return (
    <>
      <PageHeader
        title={`Delivery ${d.deliveryNo}`}
        tag={loading ? <Tag tone={all ? 'green' : 'amber'}>{all ? 'Ready to dispatch' : 'Loading'}</Tag> : <Tag tone="green">Dispatched</Tag>}
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Retreading' }, { label: 'Deliveries', to: PATHS.RTDeliveries }, { label: d.collectionNo ? `${d.deliveryNo} · matched against collection slip ${d.collectionNo}` : d.deliveryNo }]}
        actions={<>
          {loading && <button className="btn2" type="button" onClick={() => setPick(true)}>Pick list</button>}
          <button className="btn2" type="button" onClick={() => window.print()}>Print Delivery Form</button>
          {canWork && <button className="btn" type="button" disabled={!all || busy} style={all ? undefined : { opacity: 0.5 }} title={all ? undefined : 'Tick every tyre as loaded first'} onClick={dispatch}>{busy ? 'Working…' : 'Dispatch'}</button>}
          {canInvoice && <button className="btn" type="button" disabled={busy} onClick={invoice}>{busy ? 'Working…' : 'Create Invoice'}</button>}
          {d.invoiceNo && <Link className="btn" to={rtInvoice(d.invoiceNo)}>Invoice {d.invoiceNo}</Link>}
        </>}
      />
      <Workflow at="delivery" />

      {error && <ErrorBox title="Could not dispatch the delivery." error={error} />}
      {!loading && !d.invoiceNo && rejected === total && <Banner tone="note">Dispatched. Nothing was charged because every tyre on this form was rejected at inspection.</Banner>}
      {!loading && !d.invoiceNo && rejected < total && <Banner tone="info">Dispatched{d.dispatchedBy ? ` by ${d.dispatchedBy}` : ''}. Not invoiced yet: press <b>Create Invoice</b> to charge the {total - rejected} retreaded tyre{total - rejected > 1 ? 's' : ''}.</Banner>}

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px', fontSize: 14 }}>
        <Pairs style={{ flex: '1 1 400px' }}>
          <span style={pairLabel}>Customer</span><span style={{ fontWeight: 600 }}>{d.customerName}</span>
          <span style={pairLabel}>Order</span><Link to={rtOrder(d.orderNo)}>{d.orderNo}</Link>
          <label htmlFor="dt" style={pairLabel}>Deliver to</label>
          {canWork ? <input id="dt" className="in" style={{ height: 32 }} value={head.deliverTo} onChange={(e) => setHead({ ...head, deliverTo: e.target.value })} onBlur={() => saveHead({ deliverTo: head.deliverTo })} /> : <span>{d.deliverTo || '–'}</span>}
        </Pairs>
        <Pairs style={{ flex: '1 1 300px' }}>
          <label htmlFor="dd" style={pairLabel}>Date</label>
          {canWork ? <input id="dd" className="in" style={{ height: 32 }} type="date" value={head.date} onChange={(e) => { setHead({ ...head, date: e.target.value }); if (e.target.value) void saveHead({ date: e.target.value }); }} /> : <span>{fmtDate(d.date)}</span>}
          <label htmlFor="dv" style={pairLabel}>Vehicle</label>
          {canWork ? <input id="dv" className="in" style={{ height: 32 }} value={head.vehicle} placeholder="Vehicle no." onChange={(e) => setHead({ ...head, vehicle: e.target.value })} onBlur={() => saveHead({ vehicle: head.vehicle })} /> : <span>{d.vehicle || '–'}</span>}
          <span style={pairLabel}>Promised</span>
          <span style={{ color: late ? '#B91C1C' : '#166534', fontWeight: 600 }}>{d.promisedDate ? `${fmtDate(d.promisedDate)} · ${late ? 'late' : 'on time'}` : '–'}</span>
        </Pairs>
      </section>

      <section className="card" style={{ overflow: 'hidden' }}>
        <CardHead title="Tyres going back" note={canWork ? 'Tick each tyre as it is loaded' : undefined} />
        <TableBox>
          <table>
            <thead><tr><th>Loaded</th><th>Job Card</th><th>Tyre</th><th>Serial no.</th><th>Result</th><th>Process</th></tr></thead>
            <tbody>
              {d.tyres.map((t) => (
                <tr key={t.jobNo}>
                  <td><input type="checkbox" style={tick} checked={!!loaded[t.jobNo]} disabled={!canWork} aria-label={`Loaded ${t.jobNo}`} onChange={(e) => toggle(t.jobNo, e.target.checked)} /></td>
                  <td><Link to={rtJobCard(t.jobNo)} style={{ fontWeight: 600 }}>{t.jobNo}</Link></td>
                  <td>{t.size} · {t.brand || '–'}</td>
                  <td style={mono}>{t.serial}</td>
                  <td style={{ whiteSpace: 'normal' }}><span className="tag" style={t.rejected ? { background: '#FEE2E2', color: '#991B1B' } : { background: '#DCFCE7', color: '#166534' }}>{t.result}</span></td>
                  <td>{t.process}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableBox>
      </section>

      <TickStatus done={all}>
        {all
          ? `${total === 1 ? 'The tyre is' : `All ${total} tyres are`} loaded: ${total - rejected} retreaded${rejected ? `, ${rejected} rejected` : ''}.${slipNote}`
          : `${count} of ${total} tyres loaded.${d.collectionNo ? ` The collection slip had ${collected}.` : ''}`}
      </TickStatus>

      <section className="card" style={{ padding: '18px 22px', display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end' }}>
        <div style={{ flex: '1 1 260px' }}>
          <span className="lbl">Received by (customer)</span>
          <div style={{ height: 64, border: '1px dashed var(--faint)', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, color: 'var(--muted)' }}>Sign on the printed form</div>
        </div>
        <div style={{ flex: '2 1 360px', fontSize: 13, color: 'var(--label)', lineHeight: 1.5 }}>The Delivery Form goes with the tyres and lists each rejected tyre with its reason. The invoice is made after dispatch and charges only retreaded tyres.</div>
      </section>
    </>
  );
}

/** What the loader takes off the floor: each tyre, where it is, a box to tick. Printed and carried. */
function PickList({ d, from, onBack }: { d: RtDelivery; from: Record<string, string>; onBack: () => void }) {
  const rows = [...d.tyres].sort((a, b) => (from[a.jobNo] || '').localeCompare(from[b.jobNo] || '') || a.jobNo.localeCompare(b.jobNo));
  return (
    <>
      <PageHeader
        title={`Pick list for ${d.deliveryNo}`}
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Retreading' }, { label: 'Deliveries', to: PATHS.RTDeliveries }, { label: d.deliveryNo }, { label: 'Pick list' }]}
        actions={<>
          <button className="btn2" type="button" onClick={onBack}>Back to delivery</button>
          <button className="btn" type="button" onClick={() => window.print()}>Print pick list</button>
        </>}
      />
      <section className="card" style={{ padding: '16px 22px', display: 'flex', flexWrap: 'wrap', gap: '8px 40px', fontSize: 14 }}>
        <span><span style={pairLabel}>Customer</span> <b>{d.customerName}</b></span>
        <span><span style={pairLabel}>Order</span> {d.orderNo}</span>
        <span><span style={pairLabel}>Date</span> {fmtDate(d.date)}</span>
        <span><span style={pairLabel}>Vehicle</span> {d.vehicle || '–'}</span>
        <span><span style={pairLabel}>Tyres</span> {d.tyres.length} ({d.tyres.filter((t) => t.rejected).length} rejected)</span>
      </section>
      <section className="card" style={{ overflow: 'hidden' }}>
        <TableBox>
          <table>
            <thead><tr><th>Picked</th><th>Take from</th><th>Job Card</th><th>Tyre</th><th>Serial no.</th><th>Result</th></tr></thead>
            <tbody>
              {rows.map((t) => (
                <tr key={t.jobNo}>
                  <td><span style={{ display: 'inline-block', width: 18, height: 18, border: '2px solid var(--text-2)', borderRadius: 3 }} /></td>
                  <td>{from[t.jobNo] || '–'}</td>
                  <td style={{ fontWeight: 600 }}>{t.jobNo}</td>
                  <td>{t.size} · {t.brand || '–'}</td>
                  <td style={mono}>{t.serial}</td>
                  <td>{t.rejected ? 'Rejected – goes back unworked' : 'Retreaded'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableBox>
      </section>
      <section className="card" style={{ padding: '18px 22px', display: 'flex', flexWrap: 'wrap', gap: 24 }}>
        {['Picked by', 'Checked by'].map((x) => (
          <div key={x} style={{ flex: '1 1 240px' }}>
            <span className="lbl">{x}</span>
            <div style={{ height: 48, borderBottom: '1px solid var(--text-2)' }} />
          </div>
        ))}
      </section>
    </>
  );
}
