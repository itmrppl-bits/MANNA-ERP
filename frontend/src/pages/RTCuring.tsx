import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, errorText } from '../api';
import { Async, ConfirmBar, PageHeader, TableBox, useToast } from '../components/ui';
import { CardHead, ProcTag, Workflow, type Process } from '../components/retread';
import { fmtDate, fmtTime } from '../format';
import { useApi } from '../hooks';
import { PATHS, rtJobCard } from '../paths';
import { useSession } from '../session';

interface Chamber {
  process: Process; name: string; batchNo: string; kind: string; status: 'Loading' | 'Curing';
  startedAt?: string; readyAt?: string;
  tyres: { jobNo: string; size?: string; customerName?: string; brand?: string }[];
}
interface CuringState {
  chambers: Chamber[];
  waiting: { jobNo: string; size: string; customerName: string; process: Process; promisedDate: string; brand?: string }[];
  capacity: number; cycleMinutes: number;
}

const SLOT: Record<Process, string> = { Hot: '#FDBA74', Cold: '#93C5FD' };

/** The two curing chambers. A batch is loaded, started, and taken out when the cycle is over. */
export default function RTCuring() {
  const session = useSession();
  const toast = useToast();
  const state = useApi<CuringState>('/retread/curing');
  const [busy, setBusy] = useState<string | null>(null);
  const [early, setEarly] = useState<{ process: Process; text: string } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const canWork = session.can('rt', 'Update');
  const curing = state.data?.chambers.some((c) => c.status === 'Curing');

  // keep the clock and the chambers fresh while a batch is in
  useEffect(() => {
    const id = window.setInterval(() => { setNow(Date.now()); if (curing) state.reload(); }, 60000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [curing]);

  async function act(process: Process, action: 'add' | 'remove' | 'start' | 'finish', body: { jobNo?: string; force?: boolean }, okText: string) {
    const key = `${process}:${action}:${body.jobNo ?? ''}`;
    if (busy) return;
    setBusy(key);
    try {
      await api.post(`/retread/curing/${process}/${action}`, body);
      toast.ok(okText);
      setEarly(null);
      state.reload();
    } catch (e) {
      if (e instanceof ApiError && e.details?.early) setEarly({ process, text: e.message });
      else toast.fail(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader
        title="Curing"
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Retreading' }, { label: `Curing · ${state.data?.capacity ?? 12} tyres a batch · 2½ h + 3 h = 5½ h a cycle` }]}
        actions={<Link className="btn2" to={PATHS.RTBoard}>Production board</Link>}
      />
      <Workflow at="curing" />

      {early && (
        <ConfirmBar title="Take the batch out early?" text={`${early.text} Tyres taken out before the cycle is over may be under-cured.`} yes="Yes, finish now" no="Leave it in" busy={!!busy}
          onYes={() => act(early.process, 'finish', { force: true }, `${early.process} batch taken out. Its tyres are ready for delivery.`)} onNo={() => setEarly(null)} />
      )}

      <Async state={state} label="Loading the chambers…">
        {(data) => {
          const mins = data.cycleMinutes;
          return (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'flex-start' }}>
                {data.chambers.map((c) => {
                  const n = c.tyres.length;
                  const running = c.status === 'Curing';
                  const ready = running && c.readyAt ? new Date(c.readyAt).getTime() <= now : false;
                  const left = running && c.readyAt ? Math.max(0, Math.round((new Date(c.readyAt).getTime() - now) / 60000)) : 0;
                  return (
                    <section key={c.process} className="card" aria-label={c.name} style={{ flex: '1 1 480px', minWidth: 0, padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                        <div>
                          <h2 style={{ margin: 0, fontSize: 18 }}>{c.name}</h2>
                          <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 2 }}>Batch {c.batchNo} · {c.kind}</div>
                        </div>
                        <span className="tag" style={running ? { background: 'var(--accent)', color: 'var(--on-accent)' } : { background: 'var(--line-soft)', color: 'var(--text-2)' }}>{running ? (ready ? 'Cycle over' : 'Curing') : n ? 'Loading' : 'Empty'}</span>
                      </div>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}><span style={{ fontWeight: 600 }}>Loaded</span><span>{n} / {data.capacity} tyres</span></div>
                        <div role="img" aria-label={`${n} of ${data.capacity} places filled`} style={{ display: 'grid', gridTemplateColumns: `repeat(${data.capacity}, minmax(0,1fr))`, gap: 4 }}>
                          {Array.from({ length: data.capacity }, (_, i) => (
                            <div key={i} style={{ height: 22, borderRadius: 5, boxSizing: 'border-box', ...(i < n ? { background: SLOT[c.process] } : { background: 'var(--line-soft)', border: '1px dashed var(--field-edge)' }) }} />
                          ))}
                        </div>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 10, fontSize: 13 }}>
                        <div style={{ background: 'var(--th-bg)', borderRadius: 8, padding: 10 }}><div style={{ color: 'var(--muted)' }}>Heat-up</div><b>2½ h</b></div>
                        <div style={{ background: 'var(--th-bg)', borderRadius: 8, padding: 10 }}><div style={{ color: 'var(--muted)' }}>Cure</div><b>3 h</b></div>
                        <div style={{ background: 'var(--th-bg)', borderRadius: 8, padding: 10 }}>
                          <div style={{ color: 'var(--muted)' }}>{running ? 'Ready at' : 'If started now'}</div>
                          <b>{running ? fmtTime(c.readyAt) : fmtTime(new Date(now + mins * 60000))}</b>
                          {running && !ready && <span style={{ color: 'var(--muted)' }}> · {left >= 60 ? `${Math.floor(left / 60)} h ${left % 60} min` : `${left} min`} left</span>}
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <span className="lbl" style={{ margin: 0 }}>In this batch</span>
                        {n === 0 && <div style={{ fontSize: 13, color: 'var(--muted)', padding: '6px 0' }}>Nothing loaded. Add built tyres from the list below.</div>}
                        {c.tyres.map((t) => (
                          <div key={t.jobNo} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 13, padding: '6px 10px', background: 'var(--th-bg)', borderRadius: 8 }}>
                            <span><Link to={rtJobCard(t.jobNo)} style={{ fontWeight: 700 }}>{t.jobNo}</Link> · {t.size} · {t.customerName}</span>
                            {!running && canWork && (
                              <button type="button" className="tb" style={{ width: 28, height: 28 }} aria-label={`Take ${t.jobNo} out of the batch`} disabled={!!busy}
                                onClick={() => act(c.process, 'remove', { jobNo: t.jobNo }, `${t.jobNo} taken out of batch ${c.batchNo}.`)}>✕</button>
                            )}
                          </div>
                        ))}
                      </div>
                      {canWork && !running && (
                        <button type="button" className="btn" style={{ justifyContent: 'center', ...(n === 0 ? { opacity: 0.45, cursor: 'not-allowed' } : null) }} disabled={n === 0 || !!busy}
                          onClick={() => act(c.process, 'start', {}, `Batch ${c.batchNo} started with ${n} ${n === 1 ? 'tyre' : 'tyres'}.`)}>{busy === `${c.process}:start:` ? 'Starting…' : 'Start batch now'}</button>
                      )}
                      {canWork && running && (
                        <button type="button" className={ready ? 'btn' : 'btn2'} style={{ justifyContent: 'center' }} disabled={!!busy}
                          onClick={() => act(c.process, 'finish', {}, `Batch ${c.batchNo} taken out. ${n} ${n === 1 ? 'tyre is' : 'tyres are'} ready for delivery.`)}>{busy === `${c.process}:finish:` ? 'Finishing…' : 'Finish batch – tyres are out'}</button>
                      )}
                    </section>
                  );
                })}
              </div>

              <section className="card" style={{ overflow: 'hidden' }}>
                <CardHead title="Built tyres waiting to cure" note="Add each to its chamber; cold and hot can't mix" />
                {data.waiting.length === 0 ? (
                  <div style={{ padding: 24, textAlign: 'center', fontSize: 14, color: 'var(--label)' }}>Nothing waiting. Tyres appear here when Building is done.</div>
                ) : (
                  <TableBox>
                    <table>
                      <thead><tr><th>Job Card</th><th>Tyre</th><th>Customer</th><th>Process</th><th>Promised</th><th /></tr></thead>
                      <tbody>
                        {data.waiting.map((w) => {
                          const ch = data.chambers.find((c) => c.process === w.process);
                          const full = !ch || ch.status === 'Curing' || ch.tyres.length >= data.capacity;
                          return (
                            <tr key={w.jobNo}>
                              <td><Link to={rtJobCard(w.jobNo)} style={{ fontWeight: 600 }}>{w.jobNo}</Link></td>
                              <td>{w.size}</td><td>{w.customerName}</td>
                              <td><ProcTag process={w.process} /></td>
                              <td>{fmtDate(w.promisedDate)}</td>
                              <td style={{ textAlign: 'right' }}>
                                {canWork && (
                                  <button type="button" className="btn2" style={{ height: 32, fontSize: 13 }} disabled={full || !!busy}
                                    title={full ? (ch?.status === 'Curing' ? `The ${w.process.toLowerCase()} chamber is curing. Wait until that batch is out.` : 'The batch is full.') : undefined}
                                    onClick={() => act(w.process, 'add', { jobNo: w.jobNo }, `${w.jobNo} added to the ${w.process.toLowerCase()} batch.`)}>Add to {w.process} batch</button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </TableBox>
                )}
              </section>
            </>
          );
        }}
      </Async>
    </>
  );
}
