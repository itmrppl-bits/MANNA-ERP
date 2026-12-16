import { useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { ErrorBox, Picker, Spinner, useToast } from '../components/ui';
import type { Process, RtOrder, RtOrderRow } from '../components/retread';
import { fmtDate, todayYmd } from '../format';
import { useApi } from '../hooks';
import { useSession } from '../session';
import type { LookupPartner } from './DocForm';

/**
 * Manna Driver: the phone app for pick-up drivers. A driver only writes the Order Form at the customer's
 * yard (tyres, serials, damage seen, driver and vehicle). The office does the Collection in the ERP,
 * where the driver's details are already filled in.
 */

const ME_KEY = 'manna-driver';
const SIZES = ['295/80 R22.5', '10.00 R20', '10.00-20', '11R22.5', '9.00-20', '8.25 R16', '7.50 R16'];
const big = { height: 56, fontSize: 18, borderRadius: 12 } as const;
const ghost = { height: 40, padding: '0 14px', borderRadius: 10, border: '1px solid var(--field-edge)', background: 'transparent', font: 'inherit', fontSize: 14, fontWeight: 600, cursor: 'pointer' } as const;
const card = { background: '#fff', border: '1px solid var(--line)', borderRadius: 14, padding: 16 } as const;

interface Me { name: string; vehicle: string }
interface Tyre { key: number; size: string; brand: string; serial: string; process: Process; damage: string }
let seq = 0;
const blank = (from?: Tyre): Tyre => ({ key: ++seq, size: from?.size ?? '', brand: from?.brand ?? '', serial: '', process: from?.process ?? 'Cold', damage: '' });

function useAppShell() {
  useEffect(() => {
    const link = document.createElement('link');
    link.rel = 'manifest';
    link.href = '/driver.webmanifest';
    document.head.appendChild(link);
    const theme = document.createElement('meta');
    theme.name = 'theme-color';
    theme.content = '#1E4FC2';
    document.head.appendChild(theme);
    const title = document.title;
    document.title = 'Manna Driver';
    return () => { link.remove(); theme.remove(); document.title = title; };
  }, []);
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div style={{ minHeight: '100vh', background: 'var(--ground)', maxWidth: 720, margin: '0 auto' }}>{children}</div>;
}

function Bar({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <header style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', background: '#fff', borderBottom: '1px solid var(--line)', position: 'sticky', top: 0, zIndex: 2 }}>
      <button type="button" onClick={onBack} style={{ ...ghost, height: 44 }} aria-label="Back">‹ Back</button>
      <div style={{ fontSize: 19, fontWeight: 700 }}>{title}</div>
    </header>
  );
}

export default function DriverApp() {
  useAppShell();
  const session = useSession();
  const [me, setMe] = useState<Me | null>(() => { try { return JSON.parse(localStorage.getItem(ME_KEY) || 'null'); } catch { return null; } });
  const [writing, setWriting] = useState(false);
  const recent = useApi<{ rows: RtOrderRow[] }>(me ? '/retread/orders' : null);

  if (!me) return <AskMe onDone={(m) => { localStorage.setItem(ME_KEY, JSON.stringify(m)); setMe(m); }} />;
  const home = () => { setWriting(false); recent.reload(); };
  if (writing) return <NewOrderForm me={me} onBack={home} onSaved={home} />;

  // the order forms this driver wrote; the office collects them in the ERP
  const mine = (recent.data?.rows ?? []).filter((o) => o.driver?.name === me.name).slice(0, 30);
  return (
    <Shell>
      <header style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', background: 'var(--accent)', color: '#fff' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 20, fontWeight: 700, whiteSpace: 'nowrap' }}>Manna Driver</div>
          <div style={{ fontSize: 14, opacity: 0.9 }}>{me.name}{me.vehicle ? ` · ${me.vehicle}` : ''}</div>
        </div>
        <button type="button" onClick={() => { localStorage.removeItem(ME_KEY); setMe(null); }} style={{ ...ghost, color: '#fff', borderColor: 'rgba(255,255,255,.5)' }}>Change</button>
        <button type="button" onClick={session.signOut} style={{ ...ghost, color: '#fff', borderColor: 'rgba(255,255,255,.5)' }}>Sign out</button>
      </header>
      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <button type="button" className="btn" style={{ ...big, height: 64, fontSize: 20 }} onClick={() => setWriting(true)}>+ New order form</button>

        <h2 style={{ margin: '8px 0 0', fontSize: 18 }}>My order forms</h2>
        {recent.error && <ErrorBox error={recent.error} onRetry={recent.reload} />}
        {!recent.data && !recent.error && <div style={{ display: 'flex', gap: 10 }}><Spinner /> Getting order forms…</div>}
        {recent.data && !mine.length && <div style={{ color: 'var(--muted)', fontSize: 16 }}>None yet.</div>}
        {mine.map((o) => (
          <div key={o.orderNo} style={{ ...card, display: 'flex', gap: 12, alignItems: 'center' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 18, fontWeight: 700 }}>{o.customerName}</div>
              <div style={{ fontSize: 15, color: 'var(--text-2)' }}>{o.orderNo} · {o.tyres} tyre{o.tyres > 1 ? 's' : ''}</div>
              <div style={{ fontSize: 14, color: 'var(--muted)' }}>{fmtDate(o.orderDate)}</div>
            </div>
            <span className="tag" style={o.status === 'Planned' ? { background: '#FEF3C7', color: '#92400E' } : { background: '#DCFCE7', color: '#166534' }}>
              {o.status === 'Planned' ? 'Waiting for collection' : o.status === 'Cancelled' ? 'Cancelled' : `Collected ${o.received} of ${o.tyres}`}
            </span>
          </div>
        ))}
        <button type="button" onClick={recent.reload} style={{ ...ghost, height: 48, alignSelf: 'center' }}>Refresh</button>
      </div>
    </Shell>
  );
}

function AskMe({ onDone }: { onDone: (m: Me) => void }) {
  const [name, setName] = useState('');
  const [vehicle, setVehicle] = useState('');
  return (
    <Shell>
      <form style={{ padding: '48px 20px', display: 'flex', flexDirection: 'column', gap: 14 }} onSubmit={(e) => { e.preventDefault(); if (name.trim()) onDone({ name: name.trim(), vehicle: vehicle.trim().toUpperCase() }); }}>
        <h1 style={{ margin: 0, fontSize: 26 }}>Manna Driver</h1>
        <label style={{ fontSize: 16 }}>Your name
          <input className="in" style={{ ...big, marginTop: 4 }} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label style={{ fontSize: 16 }}>Vehicle number
          <input className="in" style={{ ...big, marginTop: 4 }} placeholder="KL 07 CB 2231" value={vehicle} onChange={(e) => setVehicle(e.target.value)} />
        </label>
        <button className="btn" type="submit" style={big} disabled={!name.trim()}>Start</button>
      </form>
    </Shell>
  );
}

/* ------------------------------------------------------- tyre rows (shared) */

function TyreRows({ tyres, setTyres, needSerial, fixed }: { tyres: Tyre[]; setTyres: (t: Tyre[]) => void; needSerial: boolean; fixed?: boolean }) {
  const set = (key: number, patch: Partial<Tyre>) => setTyres(tyres.map((t) => (t.key === key ? { ...t, ...patch } : t)));
  return (
    <>
      {tyres.map((t, i) => (
        <div key={t.key} style={{ ...card, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <b style={{ flex: 1, fontSize: 17 }}>Tyre {i + 1}</b>
            {!fixed && tyres.length > 1 && <button type="button" style={{ ...ghost, height: 36 }} onClick={() => setTyres(tyres.filter((x) => x.key !== t.key))}>Remove</button>}
          </div>
          <input className="in" style={big} list="drv-sizes" placeholder="Size, e.g. 10.00 R20" aria-label={`Tyre ${i + 1} size`} value={t.size} readOnly={fixed} onChange={(e) => set(t.key, { size: e.target.value })} />
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <input className="in" style={big} placeholder="Brand" aria-label={`Tyre ${i + 1} brand`} value={t.brand} onChange={(e) => set(t.key, { brand: e.target.value })} />
            <input className="in" style={big} placeholder={needSerial ? 'Serial no. *' : 'Serial no.'} aria-label={`Tyre ${i + 1} serial number`} autoCapitalize="characters" value={t.serial} onChange={(e) => set(t.key, { serial: e.target.value.toUpperCase() })} />
          </div>
          {!fixed && (
            <div role="group" aria-label={`Tyre ${i + 1} process`} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {(['Cold', 'Hot'] as Process[]).map((p) => (
                <button key={p} type="button" aria-pressed={t.process === p} onClick={() => set(t.key, { process: p })}
                  style={{ height: 48, borderRadius: 10, font: 'inherit', fontSize: 16, fontWeight: 600, cursor: 'pointer', ...(t.process === p ? { background: 'var(--accent)', color: '#fff', border: '2px solid var(--accent)' } : { background: '#fff', color: 'var(--text)', border: '1px solid var(--field-edge)' }) }}>{p} cure</button>
              ))}
            </div>
          )}
          <input className="in" style={big} placeholder="Damage seen (if any)" aria-label={`Tyre ${i + 1} damage seen`} value={t.damage} onChange={(e) => set(t.key, { damage: e.target.value })} />
        </div>
      ))}
      <datalist id="drv-sizes">{SIZES.map((s) => <option key={s} value={s} />)}</datalist>
    </>
  );
}

/* --------------------------------------------------------- new pick-up order */

function NewOrderForm({ me, onBack, onSaved }: { me: Me; onBack: () => void; onSaved: () => void }) {
  const toast = useToast();
  const customers = useApi<{ rows: LookupPartner[] }>('/lookup/partners?type=sales');
  const [customer, setCustomer] = useState('');
  const [address, setAddress] = useState('');
  const [promised, setPromised] = useState(() => { const d = new Date(); d.setDate(d.getDate() + 3); return d.toISOString().slice(0, 10); });
  const [notes, setNotes] = useState('');
  const [tyres, setTyres] = useState<Tyre[]>([blank()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const bp = customers.data?.rows.find((c) => c.code === customer);
  useEffect(() => { if (bp) setAddress((a) => a || bp.shipTo || bp.billTo || ''); }, [bp]);
  // every tyre with anything typed counts; a size not read off the tyre is filled in at collection
  const filled = tyres.filter((t) => [t.size, t.brand, t.serial, t.damage].some((v) => v.trim()));

  async function save() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ order: RtOrder }>('/retread/orders', {
        customerCode: customer, orderDate: todayYmd(), promisedDate: promised, collectBy: 'pickup', pickupAddress: address,
        instructions: notes.trim() || undefined, driver: { name: me.name, vehicle: me.vehicle },
        tyres: filled.map((t) => ({ size: t.size, brand: t.brand, serial: t.serial, process: t.process, damage: t.damage })),
      });
      toast.ok(`Order form ${res.order.orderNo} saved: ${filled.length} tyre${filled.length > 1 ? 's' : ''}. The office collects ${filled.length > 1 ? 'them' : 'it'} in the ERP.`);
      onSaved();
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, 'No connection. Nothing was saved; try again.'));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell>
      <Bar title="New order form" onBack={onBack} />
      <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {error && <ErrorBox error={error} />}
        <label style={{ fontSize: 15 }}>Customer</label>
        {customers.data ? <Picker value={customer} height={56} ariaLabel="Customer" placeholder="Type the customer's name" options={customers.data.rows.map((c) => ({ value: c.code, label: c.name, note: c.type === 'lead' ? 'New customer (lead)' : c.phone || c.branch }))} onPick={setCustomer} />
          : customers.error ? <ErrorBox error={customers.error} onRetry={customers.reload} /> : <div style={{ display: 'flex', gap: 8 }}><Spinner /> Getting customers…</div>}
        <label style={{ fontSize: 15 }}>Pick-up address
          <textarea className="in" style={{ height: 80, marginTop: 4, padding: '10px 14px', fontSize: 16 }} value={address} onChange={(e) => setAddress(e.target.value)} />
        </label>
        <label style={{ fontSize: 15 }}>Promised back by
          <input className="in" style={{ ...big, marginTop: 4 }} type="date" min={todayYmd()} value={promised} onChange={(e) => setPromised(e.target.value)} />
        </label>

        <h2 style={{ margin: '6px 0 0', fontSize: 18 }}>Tyres ({filled.length})</h2>
        <TyreRows tyres={tyres} setTyres={setTyres} needSerial={false} />
        <button type="button" className="btn2" style={big} onClick={() => setTyres([...tyres, blank(tyres[tyres.length - 1])])}>+ Add another tyre</button>

        <label style={{ fontSize: 15 }}>Customer's instructions
          <textarea className="in" style={{ height: 70, marginTop: 4, padding: '10px 14px', fontSize: 16 }} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </label>

        <button type="button" className="btn" style={{ ...big, height: 64 }} disabled={busy || !customer || !filled.length} onClick={save}>
          {busy ? 'Saving…' : `Save order form (${filled.length} tyre${filled.length === 1 ? '' : 's'})`}
        </button>
      </div>
    </Shell>
  );
}


