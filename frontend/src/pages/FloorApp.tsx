import { useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../api';
import { ErrorBox, Picker, Spinner, useToast } from '../components/ui';
import { STAGE, type JobCard } from '../components/retread';
import { useStockItems, useWarehouses } from '../components/inventory-live';
import { useApi } from '../hooks';
import { useSession } from '../session';

/**
 * Manna Floor: the phone app for plant workers. No menus: pick your stage, pick the tyre,
 * do the work, press Done. Installable from the browser ("Add to home screen").
 */

interface BoardCard { jobNo: string; size: string; brand?: string; customerName: string; process: string; stage: number; status: string; promisedDate?: string; curingBatch?: string | null }

const NAME_KEY = 'manna-floor-name';
const STAGES: [number, string][] = [
  [STAGE.inspection, 'Inspection'], [2, 'Buffing'], [3, 'Skiving'], [4, 'Cementing'], [5, 'Filling'], [6, 'Building'], [STAGE.curing, 'Curing'],
];

const big = { height: 56, fontSize: 18, borderRadius: 12 } as const;

export default function FloorApp() {
  const session = useSession();
  const [name, setName] = useState(() => localStorage.getItem(NAME_KEY) || '');
  const [stage, setStage] = useState<number>(2);
  const [open, setOpen] = useState<string | null>(null);
  const [find, setFind] = useState('');
  const board = useApi<{ cards: BoardCard[] }>('/retread/board');

  // installable as its own app on the phone
  useEffect(() => {
    const link = document.createElement('link');
    link.rel = 'manifest';
    link.href = '/floor.webmanifest';
    document.head.appendChild(link);
    const theme = document.createElement('meta');
    theme.name = 'theme-color';
    theme.content = '#1E4FC2';
    document.head.appendChild(theme);
    const title = document.title;
    document.title = 'Manna Floor';
    return () => { link.remove(); theme.remove(); document.title = title; };
  }, []);

  const cards = board.data?.cards.filter((c) => c.status === 'Open') ?? [];
  const count = (s: number) => cards.filter((c) => c.stage === s || (s === STAGE.inspection && c.stage === STAGE.collected)).length;
  const needle = find.trim().toLowerCase();
  const list = needle
    ? cards.filter((c) => c.jobNo.toLowerCase().includes(needle) || c.customerName.toLowerCase().includes(needle) || c.size.toLowerCase().includes(needle))
    : cards.filter((c) => c.stage === stage || (stage === STAGE.inspection && c.stage === STAGE.collected));

  if (!name) return <AskName onName={(n) => { localStorage.setItem(NAME_KEY, n); setName(n); }} />;
  if (open) return <Job jobNo={open} name={name} onBack={() => { setOpen(null); board.reload(); }} />;

  return (
    <Shell>
      <header style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', background: 'var(--accent)', color: '#fff' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 20, fontWeight: 700 }}>Manna Floor</div>
          <div style={{ fontSize: 14, opacity: 0.9 }}>{name} · {session.user.branch}</div>
        </div>
        <button type="button" onClick={() => { localStorage.removeItem(NAME_KEY); setName(''); }} style={{ ...ghost, color: '#fff', borderColor: 'rgba(255,255,255,.5)' }}>Change name</button>
        <button type="button" onClick={session.signOut} style={{ ...ghost, color: '#fff', borderColor: 'rgba(255,255,255,.5)' }}>Sign out</button>
      </header>

      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <input className="in" style={{ ...big, padding: '0 16px' }} type="search" inputMode="search" placeholder="Job card no., customer or size" aria-label="Find a tyre" value={find} onChange={(e) => setFind(e.target.value)} />

        {!needle && (
          <div role="tablist" aria-label="Stage" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(104px, 1fr))', gap: 8 }}>
            {STAGES.map(([s, label]) => (
              <button key={s} type="button" role="tab" aria-selected={stage === s} onClick={() => setStage(s)}
                style={{ height: 64, borderRadius: 12, font: 'inherit', fontSize: 15, fontWeight: 600, cursor: 'pointer', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2,
                  ...(stage === s ? { background: 'var(--accent)', color: '#fff', border: '2px solid var(--accent)' } : { background: '#fff', color: 'var(--text)', border: '1px solid var(--field-edge)' }) }}>
                {label}<span style={{ fontSize: 13, fontWeight: 500, opacity: 0.85 }}>{board.data ? count(s) : '…'}</span>
              </button>
            ))}
          </div>
        )}

        {board.error && <ErrorBox error={board.error} onRetry={board.reload} />}
        {!board.data && !board.error && <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: 20 }}><Spinner /> Getting the tyres…</div>}
        {board.data && !list.length && (
          <div style={{ padding: '28px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 16 }}>{needle ? 'No tyre matches.' : 'No tyres waiting here.'}</div>
        )}
        {list.map((c) => (
          <button key={c.jobNo} type="button" onClick={() => setOpen(c.jobNo)}
            style={{ textAlign: 'left', background: '#fff', border: '1px solid var(--line)', borderRadius: 14, padding: '14px 16px', font: 'inherit', cursor: 'pointer', display: 'flex', gap: 12, alignItems: 'center' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 18, fontWeight: 700 }}>{c.jobNo}</div>
              <div style={{ fontSize: 15, color: 'var(--text-2)' }}>{c.size}{c.brand ? ` · ${c.brand}` : ''}</div>
              <div style={{ fontSize: 14, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.customerName}</div>
            </div>
            <span className="tag" style={c.process === 'Hot' ? { background: '#FFEDD5', color: '#7C2D12' } : { background: '#DBEAFE', color: '#1E40AF' }}>{c.process}</span>
            <span aria-hidden style={{ fontSize: 22, color: 'var(--muted)' }}>›</span>
          </button>
        ))}
        <button type="button" onClick={board.reload} style={{ ...ghost, height: 48, alignSelf: 'center' }}>Refresh</button>
      </div>
    </Shell>
  );
}

const ghost = { height: 40, padding: '0 14px', borderRadius: 10, border: '1px solid var(--field-edge)', background: 'transparent', font: 'inherit', fontSize: 14, fontWeight: 600, cursor: 'pointer' } as const;

function Shell({ children }: { children: React.ReactNode }) {
  return <div style={{ minHeight: '100vh', background: 'var(--ground)', maxWidth: 720, margin: '0 auto' }}>{children}</div>;
}

function AskName({ onName }: { onName: (n: string) => void }) {
  const [v, setV] = useState('');
  return (
    <Shell>
      <form style={{ padding: '48px 20px', display: 'flex', flexDirection: 'column', gap: 16 }} onSubmit={(e) => { e.preventDefault(); if (v.trim()) onName(v.trim()); }}>
        <h1 style={{ margin: 0, fontSize: 26 }}>Manna Floor</h1>
        <label htmlFor="nm" style={{ fontSize: 17 }}>Your name. It is written on every stage you finish.</label>
        <input id="nm" className="in" style={{ ...big, padding: '0 16px' }} autoComplete="name" value={v} onChange={(e) => setV(e.target.value)} />
        <button className="btn" type="submit" style={big} disabled={!v.trim()}>Start</button>
      </form>
    </Shell>
  );
}

/* ---------------------------------------------------------------- one tyre */

function Job({ jobNo, name, onBack }: { jobNo: string; name: string; onBack: () => void }) {
  const state = useApi<{ card: JobCard; stages: string[] }>(`/retread/job-cards/${jobNo}`);
  return (
    <Shell>
      <header style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', background: '#fff', borderBottom: '1px solid var(--line)', position: 'sticky', top: 0, zIndex: 1 }}>
        <button type="button" onClick={onBack} style={{ ...ghost, height: 44 }} aria-label="Back to the list">‹ Back</button>
        <div style={{ fontSize: 19, fontWeight: 700 }}>{jobNo}</div>
      </header>
      {state.error && <div style={{ padding: 16 }}><ErrorBox error={state.error} onRetry={state.reload} /></div>}
      {!state.data && !state.error && <div style={{ display: 'flex', gap: 10, padding: 20 }}><Spinner /> Opening…</div>}
      {state.data && <JobBody key={`${state.data.card.stage}:${state.data.card.status}:${state.data.card.materials?.length ?? 0}`} card={state.data.card} stages={state.data.stages} name={name} reload={state.reload} onDone={onBack} />}
    </Shell>
  );
}

function JobBody({ card, stages, name, reload, onDone }: { card: JobCard; stages: string[]; name: string; reload: () => void; onDone: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [buff, setBuff] = useState({ circumference: '', width: '', radius: '', texture: '' });
  const [reject, setReject] = useState<string | null>(null);
  const [tread, setTread] = useState('');
  const stageName = card.stage === STAGE.collected ? 'Inspection' : stages[card.stage] ?? card.status;
  const onFloor = card.status === 'Open' && card.stage >= STAGE.buffing && card.stage <= STAGE.building;
  const inspecting = card.status === 'Open' && card.stage <= STAGE.inspection;
  const fieldErr = (f: string) => (error?.details?.field === f ? error.message : undefined);

  async function run(fn: () => Promise<unknown>, ok: string, back = true) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
      toast.ok(ok);
      if (back) onDone(); else reload();
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, 'No connection. Nothing was saved; try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function inspect(decision: 'accept' | 'repair' | 'reject') {
    await run(async () => {
      if (card.stage === STAGE.collected) await api.post(`/retread/job-cards/${card.jobNo}/advance`);
      await api.put(`/retread/job-cards/${card.jobNo}/inspection`, { decision, treadLeft: tread, rejectReason: reject ?? undefined, checks: {} });
    }, decision === 'reject' ? `${card.jobNo} rejected.` : `${card.jobNo} sent to Buffing.`);
  }

  return (
    <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 16 }}>
      <section style={{ background: '#fff', borderRadius: 14, border: '1px solid var(--line)', padding: 16, fontSize: 16, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 14px' }}>
        <span style={{ color: 'var(--label)' }}>Tyre</span><b>{card.size}{card.brand ? ` · ${card.brand}` : ''}</b>
        <span style={{ color: 'var(--label)' }}>Serial</span><span>{card.serial}</span>
        <span style={{ color: 'var(--label)' }}>Pattern</span><span>{card.pattern || '–'}</span>
        <span style={{ color: 'var(--label)' }}>Process</span><span>{card.process} cure</span>
        <span style={{ color: 'var(--label)' }}>Customer</span><span>{card.customerName}</span>
        <span style={{ color: 'var(--label)' }}>Now at</span><b style={{ color: 'var(--accent)' }}>{stageName}</b>
      </section>

      {error && !error.details?.field && <ErrorBox error={error} />}

      {inspecting && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 20 }}>Inspection</h2>
          {card.inspection?.notes && <div style={{ fontSize: 15, color: 'var(--text-2)' }}>{card.inspection.notes}</div>}
          <label style={{ fontSize: 15 }}>Tread left (mm)
            <input className="in" style={{ ...big, marginTop: 4 }} inputMode="decimal" value={tread} onChange={(e) => setTread(e.target.value)} />
          </label>
          {reject === null ? (
            <>
              <button type="button" className="btn" style={{ ...big, background: '#15803D', borderColor: '#15803D' }} disabled={busy} onClick={() => inspect('accept')}>Accept</button>
              <button type="button" className="btn" style={{ ...big, background: '#B45309', borderColor: '#B45309' }} disabled={busy} onClick={() => inspect('repair')}>Accept with repair</button>
              <button type="button" className="btn2" style={{ ...big, color: '#B91C1C', borderColor: '#B91C1C' }} disabled={busy} onClick={() => setReject('')}>Reject…</button>
            </>
          ) : (
            <>
              <label style={{ fontSize: 15 }}>Why is it rejected?
                <input className="in" style={{ ...big, marginTop: 4 }} value={reject} autoFocus aria-invalid={!!fieldErr('rejectReason') || undefined} placeholder="e.g. belt separation" onChange={(e) => setReject(e.target.value)} />
              </label>
              {fieldErr('rejectReason') && <div className="field-err">{fieldErr('rejectReason')}</div>}
              <button type="button" className="btn" style={{ ...big, background: '#B91C1C', borderColor: '#B91C1C' }} disabled={busy || !reject.trim()} onClick={() => inspect('reject')}>Reject the tyre</button>
              <button type="button" className="btn2" style={big} onClick={() => setReject(null)}>Cancel</button>
            </>
          )}
        </section>
      )}

      {onFloor && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 20 }}>{stageName}</h2>
          {card.stage === STAGE.buffing && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              {([['circumference', 'Circumference (mm)'], ['width', 'Crown width (mm)'], ['radius', 'Radius (mm)'], ['texture', 'Texture (1–6)']] as const).map(([k, label]) => (
                <label key={k} style={{ fontSize: 14 }}>{label}
                  <input className="in" style={{ ...big, marginTop: 4 }} inputMode={k === 'texture' ? 'text' : 'decimal'} value={buff[k]} aria-invalid={!!fieldErr(`buffing.${k}`) || undefined} onChange={(e) => setBuff({ ...buff, [k]: e.target.value })} />
                  {fieldErr(`buffing.${k}`) && <div className="field-err">{fieldErr(`buffing.${k}`)}</div>}
                </label>
              ))}
            </div>
          )}
          <button type="button" className="btn" style={{ ...big, height: 64, fontSize: 20 }} disabled={busy}
            onClick={() => run(() => api.post(`/retread/job-cards/${card.jobNo}/advance`, { operator: name, ...(card.stage === STAGE.buffing ? { buffing: buff } : {}) }), `${stageName} done by ${name}.`)}>
            {busy ? 'Saving…' : `${stageName} done`}
          </button>
          <div style={{ fontSize: 14, color: 'var(--muted)', textAlign: 'center' }}>Saved with your name: {name}</div>
        </section>
      )}

      {card.status === 'Open' && card.stage === STAGE.curing && (
        <div style={{ background: '#fff', borderRadius: 14, border: '1px solid var(--line)', padding: 16, fontSize: 16 }}>
          {card.curingBatch ? `In the ${card.process.toLowerCase()} chamber, batch ${card.curingBatch}.` : `Built. Waiting to be loaded into the ${card.process.toLowerCase()} chamber.`}
        </div>
      )}
      {card.status !== 'Open' && (
        <div style={{ background: '#fff', borderRadius: 14, border: '1px solid var(--line)', padding: 16, fontSize: 16 }}>This tyre is {card.status.toLowerCase()}. Nothing to do here.</div>
      )}

      {card.status === 'Open' && card.stage >= STAGE.buffing && <Material card={card} busy={busy} run={run} />}

      {(card.stageLog?.length ?? 0) > 0 && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <h2 style={{ margin: 0, fontSize: 17 }}>Done so far</h2>
          {card.stageLog!.map((l, i) => (
            <div key={i} style={{ fontSize: 15, background: '#fff', borderRadius: 10, padding: '10px 14px', border: '1px solid var(--line)' }}>
              <b>{l.stage}</b> · {l.operator || '–'}{l.detail ? <div style={{ color: 'var(--text-2)', fontSize: 14 }}>{l.detail}</div> : null}
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

function Material({ card, busy, run }: { card: JobCard; busy: boolean; run: (fn: () => Promise<unknown>, ok: string, back?: boolean) => Promise<void> }) {
  const [show, setShow] = useState(false);
  const [item, setItem] = useState('');
  const [qty, setQty] = useState('');
  const items = useStockItems(show);
  const warehouses = useWarehouses(show);
  const wh = useMemo(() => {
    const list = warehouses.data?.rows.filter((w) => w.active !== false && (!card.branch || w.branch === card.branch)) ?? [];
    return (list.find((w) => /PROD/i.test(w.code)) ?? list.find((w) => /MAIN/i.test(w.code)) ?? list[0])?.code ?? '';
  }, [warehouses.data, card.branch]);
  const used = card.materials ?? [];

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <h2 style={{ margin: 0, fontSize: 17 }}>Material used</h2>
      {used.map((m, i) => (
        <div key={i} style={{ fontSize: 15 }}>{m.qty} {m.uom} · {m.description || m.itemCode}
          {m.status === 'waiting' && <div style={{ color: '#92400E', fontWeight: 600 }}>Waiting – being made on Production Order {m.productionOrder}</div>}
        </div>
      ))}
      {!used.length && !show && <div style={{ fontSize: 15, color: 'var(--muted)' }}>None booked yet.</div>}
      {!show && <button type="button" className="btn2" style={big} onClick={() => setShow(true)}>+ Book material</button>}
      {show && (
        <>
          {items.data ? <Picker value={item} height={56} ariaLabel="Material" placeholder="Material (type to search)" options={items.data.rows.map((i) => ({ value: i.code, label: i.name, note: i.uom }))} onPick={setItem} /> : <div style={{ display: 'flex', gap: 8 }}><Spinner /> Getting items…</div>}
          <input className="in" style={big} inputMode="decimal" placeholder="Quantity" aria-label="Quantity" value={qty} onChange={(e) => setQty(e.target.value)} />
          <div style={{ fontSize: 14, color: 'var(--muted)' }}>Taken from the store that has it{wh ? ` (production floor first: ${wh})` : ''}</div>
          <button type="button" className="btn" style={big} disabled={busy || !item || !qty}
            onClick={() => run(() => api.post(`/retread/job-cards/${card.jobNo}/materials`, { lines: [{ itemCode: item, qty }] }), 'Material booked. If there was no stock, a production order is making it.', false)}>
            Book material
          </button>
        </>
      )}
    </section>
  );
}
