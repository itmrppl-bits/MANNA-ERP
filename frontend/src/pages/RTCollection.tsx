import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, errorText } from '../api';
import { Async, Banner, ErrorBox, PageHeader, TableBox } from '../components/ui';
import { CardHead, Pairs, TickStatus, Workflow, mono, pairLabel, tick, type RtOrder } from '../components/retread';
import { fmtDateTime } from '../format';
import { useApi } from '../hooks';
import { PATHS, rtJobCard, rtOrder } from '../paths';
import { useSession } from '../session';
import { useToast } from '../components/ui';

/** a detail the driver did not fill in */
const amber = { background: '#FFFBEB', borderColor: '#F59E0B' };

interface Tick { received: boolean; serial: string; damage: string; size: string; brand: string; pattern: string }

/** Receive the tyres of one order. Each tyre ticked gets its own Job Card and waits for inspection. */
export default function RTCollection() {
  const { orderNo } = useParams();
  const state = useApi<{ order: RtOrder }>(`/retread/orders/${orderNo}`);
  return (
    <Async state={state} label={`Opening the collection of ${orderNo}…`}>
      {(d) => <Slip key={d.order.orderNo + d.order.tyres.filter((t) => t.received).length} order={d.order} onSaved={state.reload} />}
    </Async>
  );
}

function Slip({ order, onSaved }: { order: RtOrder; onSaved: () => void }) {
  const session = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const slip = order.slip?.no ? order.slip : null;
  const [ticks, setTicks] = useState<Record<number, Tick>>(() => Object.fromEntries(order.tyres.map((t) => [t.n, { received: t.received, serial: t.serial || '', damage: t.damage && t.damage !== 'None' ? t.damage : '', size: t.size || '', brand: t.brand || '', pattern: t.pattern || '' }])));
  const [from, setFrom] = useState(order.pickupAddress || '');
  // the driver who wrote the order in the Manna Driver app brings the tyres on that vehicle
  const [vehicle, setVehicle] = useState(order.driver?.vehicle || '');
  const [driver, setDriver] = useState(order.driver?.name || '');
  const [receivedBy, setReceivedBy] = useState(session.user.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = order.status === 'Planned' || order.status === 'In production' || order.status === 'Collected';
  const canWork = open && session.can('rt', 'Update') && order.tyres.some((t) => !t.received);
  const total = order.tyres.length;
  const got = order.tyres.filter((t) => ticks[t.n]?.received).length;
  const fresh = order.tyres.filter((t) => !t.received && ticks[t.n]?.received);
  const noSerial = fresh.filter((t) => !ticks[t.n].serial.trim() || !ticks[t.n].size.trim());
  // what the driver left out, on tyres still to receive
  const missing = order.tyres.filter((t) => !t.received).reduce((n, t) => n + ['size', 'brand', 'serial'].filter((k) => !ticks[t.n][k as 'size' | 'brand' | 'serial'].trim()).length, 0);
  const setTick = (n: number, patch: Partial<Tick>) => setTicks((all) => ({ ...all, [n]: { ...all[n], ...patch } }));

  async function send() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.post(`/retread/orders/${order.orderNo}/collect`, {
        from, vehicle, driver, receivedBy,
        tyres: order.tyres.filter((t) => !t.received).map((t) => ({ n: t.n, received: ticks[t.n].received, serial: ticks[t.n].serial, damage: ticks[t.n].damage, size: ticks[t.n].size, brand: ticks[t.n].brand, pattern: ticks[t.n].pattern })),
      });
      toast.ok(`${fresh.length} ${fresh.length === 1 ? 'tyre' : 'tyres'} received. ${fresh.length === 1 ? 'A job card is' : 'Job cards are'} open for inspection.`);
      if (got === total) navigate(`${PATHS.RTJobCards}?order=${order.orderNo}`);
      else onSaved();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Collection"
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Retreading' }, { label: 'Collection', to: PATHS.RTCollection }, { label: slip?.no || order.orderNo }]}
        actions={<>
          {slip && <button className="btn2" type="button" onClick={() => window.print()}>Print collection slip</button>}
          {canWork && <button className="btn" type="button" disabled={busy || fresh.length === 0 || noSerial.length > 0} onClick={send}>{busy ? 'Saving…' : 'Send to inspection'}</button>}
          {!canWork && slip && <Link className="btn" to={`${PATHS.RTJobCards}?order=${order.orderNo}`}>Job Cards</Link>}
        </>}
      />
      <Workflow at="collection" />

      {error && <ErrorBox title="Could not save the collection." error={error} />}
      {order.status === 'Cancelled' && <Banner tone="note">Order {order.orderNo} is cancelled; nothing is collected for it.</Banner>}
      {order.driver?.name && canWork && (
        <Banner tone="info">
          Written by driver <b>{order.driver.name}</b>{order.driver.vehicle ? ` on ${order.driver.vehicle}` : ''}: {total} tyre{total > 1 ? 's' : ''} on the Order Form.
          {missing ? ` ${missing} detail${missing > 1 ? 's are' : ' is'} missing (marked in amber); type ${missing > 1 ? 'them' : 'it'} in below.` : ' Check the details and tick each tyre that arrived.'}
        </Banner>
      )}

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px', fontSize: 14 }}>
        <Pairs style={{ flex: '1 1 400px' }}>
          <span style={pairLabel}>Order</span><Link to={rtOrder(order.orderNo)} style={{ fontWeight: 600 }}>{order.orderNo} · {order.customerName}</Link>
          <label htmlFor="cf" style={pairLabel}>Collected from</label>
          {slip || !canWork ? <span>{slip?.from || order.pickupAddress || 'Brought in by customer'}</span>
            : <input id="cf" className="in" style={{ height: 32 }} value={from} placeholder={order.collectBy === 'walkin' ? 'Brought in by customer' : ''} onChange={(e) => setFrom(e.target.value)} />}
          <label htmlFor="cv" style={pairLabel}>Pick-up vehicle</label>
          {slip || !canWork ? <span>{[slip?.vehicle, slip?.driver && `driver ${slip.driver}`].filter(Boolean).join(' · ') || '–'}</span> : (
            <div style={{ display: 'flex', gap: 8 }}>
              <input id="cv" className="in" style={{ height: 32 }} placeholder="Vehicle no." value={vehicle} onChange={(e) => setVehicle(e.target.value)} />
              <input className="in" style={{ height: 32 }} placeholder="Driver" aria-label="Driver" value={driver} onChange={(e) => setDriver(e.target.value)} />
            </div>
          )}
        </Pairs>
        <Pairs style={{ flex: '1 1 300px' }}>
          <span style={pairLabel}>Collection no.</span><span>{slip?.no || <span style={{ color: 'var(--muted)' }}>Given when the first tyre is received</span>}</span>
          <span style={pairLabel}>Date and time</span><span>{slip?.at ? fmtDateTime(slip.at) : '–'}</span>
          <label htmlFor="rb" style={pairLabel}>Received by</label>
          {slip || !canWork ? <span>{slip?.receivedBy || '–'}</span> : <input id="rb" className="in" style={{ height: 32 }} value={receivedBy} onChange={(e) => setReceivedBy(e.target.value)} />}
        </Pairs>
      </section>

      <section className="card" style={{ overflow: 'hidden' }}>
        <CardHead title="Tyres received" note={canWork ? 'Tick each tyre as it comes off the vehicle' : undefined} />
        <TableBox>
          <table>
            <thead><tr><th>Received</th><th>#</th><th>Tyre size</th><th>Brand</th><th>Serial no.</th><th>Visible damage</th><th>Job Card</th></tr></thead>
            <tbody>
              {order.tyres.map((t) => {
                const k = ticks[t.n];
                const locked = t.received || !canWork;
                return (
                  <tr key={t.n}>
                    <td><input type="checkbox" style={tick} checked={k.received} disabled={locked} aria-label={`Received tyre ${t.n}${k.serial ? ` ${k.serial}` : ''}`} onChange={(e) => setTick(t.n, { received: e.target.checked })} /></td>
                    <td>{t.n}</td>
                    <td style={{ fontWeight: 600 }}>{locked ? t.size : <input className="in" style={{ height: 34, width: 130, fontWeight: 600, ...(k.size.trim() ? {} : amber) }} value={k.size} placeholder="Size" aria-label={`Tyre ${t.n} size`} aria-invalid={k.received && !k.size.trim() ? true : undefined} onChange={(e) => setTick(t.n, { size: e.target.value })} />}</td>
                    <td>{locked ? (t.brand || '–') : <input className="in" style={{ height: 34, width: 120, ...(k.brand.trim() ? {} : amber) }} value={k.brand} placeholder="Brand" aria-label={`Tyre ${t.n} brand`} onChange={(e) => setTick(t.n, { brand: e.target.value })} />}</td>
                    <td style={mono}>
                      {locked ? (k.serial || '–') : (
                        <>
                          <input className="in" style={{ height: 34, width: 170, ...mono, ...(k.serial.trim() ? {} : amber) }} value={k.serial} placeholder="Read it off the sidewall" aria-label={`Tyre ${t.n} serial number`}
                            aria-invalid={k.received && !k.serial.trim() ? true : undefined} onChange={(e) => setTick(t.n, { serial: e.target.value })} />
                          {k.received && (!k.serial.trim() || !k.size.trim()) && <div className="field-err" style={{ fontFamily: 'inherit' }}>{!k.size.trim() ? 'Type the size' : 'Type the serial number'}</div>}
                        </>
                      )}
                    </td>
                    <td>{locked ? (t.damage || (t.received ? 'None' : '–')) : <input className="in" style={{ height: 34, width: 200 }} value={k.damage} placeholder="None" aria-label={`Tyre ${t.n} visible damage`} onChange={(e) => setTick(t.n, { damage: e.target.value })} />}</td>
                    <td>{t.jobCard ? <Link to={rtJobCard(t.jobCard)} style={{ fontWeight: 600 }}>{t.jobCard}</Link> : '–'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableBox>
      </section>

      {order.status !== 'Cancelled' && (
        <TickStatus done={got === total}>
          {got === total ? `All ${total} tyres received. ${canWork ? 'Press Send to inspection.' : 'Ready for inspection.'}` : `${got} of ${total} tyres received. Tick the rest, or send these to inspection and receive the others later.`}
        </TickStatus>
      )}

      <section className="card" style={{ padding: '18px 22px', display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end' }}>
        <div style={{ flex: '1 1 260px' }}>
          <span className="lbl">Customer / driver signature</span>
          <div style={{ height: 64, border: '1px dashed var(--faint)', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, color: 'var(--muted)' }}>Sign on the printed slip</div>
        </div>
        <div style={{ flex: '2 1 360px', fontSize: 13, color: 'var(--label)', lineHeight: 1.5 }}>The collection slip lists every tyre with its serial number. The customer keeps one copy; it is matched at delivery.</div>
      </section>
    </>
  );
}
