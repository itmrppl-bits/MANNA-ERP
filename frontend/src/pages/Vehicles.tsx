import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, query } from '../api';
import { Async, EmptyState, ErrorBox, Field, PageHeader, TableBox, Tabs, Tag, downloadCsv, useToast } from '../components/ui';
import { fieldErr } from '../components/master-live';
import { fmtDate, inr2, qty, todayYmd } from '../format';
import { useAction, useApi } from '../hooks';
import { journalEntry } from '../paths';
import { useSession } from '../session';

interface Vehicle { number: string; name?: string; fuelType: string; branch?: string; active: boolean; notes?: string }
interface FuelRow { number: number; postingDate: string; remarks?: string; total: number; fuel: { vehicle: string; litres: number; rate: number; odometer?: number }; lines: { account: string; name?: string; bpName?: string; credit: number }[] }
interface CostRow { vehicle: string; name?: string; total: number; litres: number; entries: number; perLitre: number | null; accounts: Record<string, number> }
interface Account { code: string; name: string; type: string }
interface Partner { code: string; name: string }

type Tab = 'fuel' | 'costs' | 'vehicles';
const firstOfMonth = () => `${todayYmd().slice(0, 8)}01`;

/** Fuel Entry: a vehicle, litres × rate, paid from cash, bank or a pump on credit. Posts a journal entry tagged to the vehicle. */
function FuelEntry({ vehicles }: { vehicles: Vehicle[] }) {
  const session = useSession();
  const toast = useToast();
  const accounts = useApi<{ rows: Account[] }>('/gl-accounts');
  const vendors = useApi<{ rows: Partner[] }>('/lookup/partners?type=vendor');
  const recent = useApi<{ rows: FuelRow[] }>('/fuel-entries');
  const [vehicle, setVehicle] = useState('');
  const [date, setDate] = useState(todayYmd());
  const [litres, setLitres] = useState('');
  const [rate, setRate] = useState('');
  const [odometer, setOdometer] = useState('');
  const [paidBy, setPaidBy] = useState<'account' | 'vendor'>('account');
  const [paidFrom, setPaidFrom] = useState('110100');
  const [vendor, setVendor] = useState('');
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState<ApiError | null>(null);
  const fe = (f: string) => fieldErr(error, f);
  const amount = Math.round((Number(litres) || 0) * (Number(rate) || 0) * 100) / 100;
  // cash and bank accounts (11…) to pay from
  const payAccounts = (accounts.data?.rows ?? []).filter((a) => a.type === 'Active' && a.code.startsWith('11'));
  const canAdd = session.can('fin', 'Add');

  const [save, saving] = useAction(async () => {
    setError(null);
    const res = await api.post<{ entry: { number: number } }>('/fuel-entries', {
      vehicle, postingDate: date || undefined, litres, rate, odometer: odometer || undefined, remarks: remarks.trim() || undefined,
      paidFrom: paidBy === 'account' ? paidFrom : 'vendor', bpCode: paidBy === 'vendor' ? vendor : undefined,
    });
    toast.ok(`Fuel for ${vehicle} posted as Journal Entry ${res.entry.number}.`);
    setLitres(''); setRate(''); setOdometer(''); setRemarks('');
    recent.reload();
  }, setError);

  const known = ['vehicle', 'litres', 'rate', 'paidFrom', 'bpCode', 'amount'].includes(error?.details?.field ?? '');
  return (
    <>
      {canAdd && (
        <section className="card no-print" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <h2 style={{ margin: 0, fontSize: 14 }}>New fuel entry</h2>
          <div className="uf-cols">
            <Field label="Vehicle" htmlFor="fv" error={fe('vehicle')}>
              <select id="fv" className="in" value={vehicle} onChange={(e) => { setError(null); setVehicle(e.target.value); }}>
                <option value="">Choose…</option>
                {vehicles.filter((v) => v.active).map((v) => <option key={v.number} value={v.number}>{v.number}{v.name ? ` · ${v.name}` : ''}</option>)}
              </select>
            </Field>
            <Field label="Date" htmlFor="fd"><input id="fd" className="in" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Field label="Litres" htmlFor="fl" error={fe('litres')}><input id="fl" className="in" inputMode="decimal" value={litres} onChange={(e) => { setError(null); setLitres(e.target.value); }} /></Field>
            <Field label="Rate per litre (₹)" htmlFor="fr" error={fe('rate')}><input id="fr" className="in" inputMode="decimal" value={rate} onChange={(e) => { setError(null); setRate(e.target.value); }} /></Field>
            <Field label="Odometer (km)" htmlFor="fo" hint="Optional"><input id="fo" className="in" inputMode="numeric" value={odometer} onChange={(e) => setOdometer(e.target.value)} /></Field>
            <Field label="Paid from" htmlFor="fp" error={fe('paidFrom') ?? fe('bpCode')}>
              <div style={{ display: 'flex', gap: 6 }}>
                <select className="in" style={{ flex: '0 0 120px' }} aria-label="Paid by" value={paidBy} onChange={(e) => setPaidBy(e.target.value as 'account' | 'vendor')}>
                  <option value="account">Cash / bank</option><option value="vendor">Pump on credit</option>
                </select>
                {paidBy === 'account' ? (
                  <select id="fp" className="in" value={paidFrom} onChange={(e) => setPaidFrom(e.target.value)}>
                    {payAccounts.map((a) => <option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}
                  </select>
                ) : (
                  <select id="fp" className="in" value={vendor} onChange={(e) => setVendor(e.target.value)}>
                    <option value="">Choose the vendor…</option>
                    {(vendors.data?.rows ?? []).map((v) => <option key={v.code} value={v.code}>{v.name} ({v.code})</option>)}
                  </select>
                )}
              </div>
            </Field>
          </div>
          <Field label="Remarks" htmlFor="fm"><input id="fm" className="in" value={remarks} maxLength={120} onChange={(e) => setRemarks(e.target.value)} /></Field>
          {error && !known && <ErrorBox title="Not posted." error={error} />}
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <button type="button" className="btn" disabled={saving || !vehicle || !(amount > 0) || (paidBy === 'vendor' && !vendor)} onClick={() => { void save(); }}>{saving ? 'Posting…' : 'Post fuel entry'}</button>
            <span style={{ fontSize: 14 }}>Amount <b>{inr2(amount)}</b></span>
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>Debits Fuel – vehicles, tagged to the vehicle, against what it was paid from.</span>
          </div>
        </section>
      )}

      <section className="card" style={{ overflow: 'hidden' }}>
        <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--line)', fontWeight: 600 }}>Recent fuel entries</div>
        <Async state={recent} label="Loading fuel entries…" bare rows={4}>
          {(d) => (d.rows.length === 0 ? <EmptyState title="No fuel entries yet" text="Post the first one above." /> : (
            <TableBox>
              <table>
                <thead><tr><th>Date</th><th>Vehicle</th><th className="r">Litres</th><th className="r">Rate</th><th className="r">Amount</th><th>Paid from</th><th>Odometer</th><th>Journal</th></tr></thead>
                <tbody>
                  {d.rows.map((r) => {
                    const cr = r.lines.find((l) => l.credit > 0);
                    return (
                      <tr key={r.number}>
                        <td>{fmtDate(r.postingDate)}</td>
                        <td>{r.fuel.vehicle}</td>
                        <td className="r">{qty(r.fuel.litres)}</td>
                        <td className="r">{inr2(r.fuel.rate)}</td>
                        <td className="r">{inr2(r.total)}</td>
                        <td>{cr?.bpName ?? cr?.name ?? cr?.account}</td>
                        <td>{r.fuel.odometer ? `${qty(r.fuel.odometer)} km` : '–'}</td>
                        <td><Link to={journalEntry(r.number)}>JE {r.number}</Link></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </TableBox>
          ))}
        </Async>
      </section>
    </>
  );
}

/** What each vehicle cost in a period: fuel and every other journal row tagged to it. */
function VehicleCosts() {
  const [from, setFrom] = useState(firstOfMonth());
  const [to, setTo] = useState(todayYmd());
  const data = useApi<{ rows: CostRow[]; total: number }>(`/reports/vehicle-costs${query({ from, to })}`);
  const exportCsv = () => data.data && downloadCsv(`Vehicle costs ${from} to ${to}.csv`, ['Vehicle', 'Name', 'Litres', 'Fuel per litre', 'Total cost', 'Rows'],
    data.data.rows.map((r) => [r.vehicle, r.name, r.litres, r.perLitre, r.total, r.entries]));
  return (
    <>
      <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' }}>
        <div><label className="lbl" htmlFor="vf">From</label><input id="vf" className="in" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
        <div><label className="lbl" htmlFor="vt">To</label><input id="vt" className="in" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
        <button type="button" className="btn2" onClick={exportCsv} disabled={!data.data?.rows.length}>Export CSV</button>
      </div>
      <section className="card" style={{ overflow: 'hidden' }}>
        <Async state={data} label="Adding up vehicle costs…" bare rows={4}>
          {(d) => (d.rows.length === 0 ? <EmptyState title="No vehicle costs in these dates" text="Fuel entries and journal rows tagged to a vehicle show here." /> : (
            <TableBox>
              <table>
                <thead><tr><th>Vehicle</th><th className="r">Litres</th><th className="r">Fuel per litre</th><th>Costs by account</th><th className="r">Total</th></tr></thead>
                <tbody>
                  {d.rows.map((r) => (
                    <tr key={r.vehicle}>
                      <td><b>{r.vehicle}</b>{r.name && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{r.name}</div>}</td>
                      <td className="r">{r.litres ? qty(r.litres) : '–'}</td>
                      <td className="r">{r.perLitre ? inr2(r.perLitre) : '–'}</td>
                      <td style={{ whiteSpace: 'normal' }}>{Object.entries(r.accounts).map(([a, v]) => <div key={a} style={{ fontSize: 12 }}>{a}: {inr2(v)}</div>)}</td>
                      <td className="r"><b>{inr2(r.total)}</b></td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr><td>All vehicles</td><td /><td /><td /><td className="r">{inr2(d.total)}</td></tr></tfoot>
              </table>
            </TableBox>
          ))}
        </Async>
      </section>
    </>
  );
}

/** The company's vehicles: add one, or switch one off. */
function VehicleList({ vehicles, reload }: { vehicles: Vehicle[]; reload: () => void }) {
  const session = useSession();
  const toast = useToast();
  const canManage = session.can('fin', 'Manage');
  const [number, setNumber] = useState('');
  const [name, setName] = useState('');
  const [fuelType, setFuelType] = useState('Diesel');
  const [error, setError] = useState<ApiError | null>(null);
  const [add, adding] = useAction(async () => {
    setError(null);
    await api.post('/vehicles', { number, name, fuelType });
    toast.ok(`Vehicle ${number.toUpperCase()} added.`);
    setNumber(''); setName('');
    reload();
  }, setError);
  const toggle = async (v: Vehicle) => {
    try { await api.put(`/vehicles/${v.number}`, { active: !v.active }); reload(); } catch (e) { toast.fail(e instanceof Error ? e.message : 'Not changed.'); }
  };
  return (
    <>
      {canManage && (
        <section className="card no-print" style={{ padding: 16, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
          <Field label="Vehicle number" htmlFor="vn" error={fieldErr(error, 'number')}><input id="vn" className="in" placeholder="e.g. KL40N6936" value={number} onChange={(e) => { setError(null); setNumber(e.target.value.toUpperCase()); }} /></Field>
          <Field label="Name" htmlFor="vm"><input id="vm" className="in" placeholder="e.g. Dost pick-up" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Fuel" htmlFor="vfu">
            <select id="vfu" className="in" value={fuelType} onChange={(e) => setFuelType(e.target.value)}>{['Diesel', 'Petrol', 'CNG', 'Electric'].map((f) => <option key={f}>{f}</option>)}</select>
          </Field>
          <button type="button" className="btn" disabled={adding || !number.trim()} onClick={() => { void add(); }}>{adding ? 'Adding…' : '+ Add vehicle'}</button>
          {error && !fieldErr(error, 'number') && <ErrorBox title="Not added." error={error} />}
        </section>
      )}
      <section className="card" style={{ overflow: 'hidden' }}>
        {vehicles.length === 0 ? <EmptyState title="No vehicles yet" text="Add the company's vehicles to tag fuel and running costs to them." /> : (
          <TableBox>
            <table>
              <thead><tr><th>Vehicle</th><th>Name</th><th>Fuel</th><th>Status</th>{canManage && <th />}</tr></thead>
              <tbody>
                {vehicles.map((v) => (
                  <tr key={v.number}>
                    <td><b>{v.number}</b></td><td>{v.name || '–'}</td><td>{v.fuelType}</td>
                    <td><Tag tone={v.active ? 'green' : 'gray'}>{v.active ? 'Active' : 'Off'}</Tag></td>
                    {canManage && <td className="r"><button type="button" className="btn2" onClick={() => { void toggle(v); }}>{v.active ? 'Switch off' : 'Switch on'}</button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </TableBox>
        )}
      </section>
    </>
  );
}

/** Vehicles and fuel: post fuel per vehicle, see what each vehicle cost, keep the vehicle list. */
export default function Vehicles() {
  const [tab, setTab] = useState<Tab>('fuel');
  const vehicles = useApi<{ rows: Vehicle[] }>('/vehicles');
  return (
    <>
      <PageHeader title="Vehicles & Fuel" crumbs={[{ label: 'Home', to: '/' }, { label: 'Financials' }, { label: 'Vehicles & Fuel' }]} />
      <section className="card" style={{ overflow: 'hidden' }}>
        <Tabs label="Vehicles and fuel" value={tab} onChange={setTab} tabs={[['fuel', 'Fuel Entry'], ['costs', 'Vehicle Costs'], ['vehicles', 'Vehicles']]} />
      </section>
      <Async state={vehicles} label="Loading vehicles…" rows={3}>
        {(d) => (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {tab === 'fuel' && <FuelEntry vehicles={d.rows} />}
            {tab === 'costs' && <VehicleCosts />}
            {tab === 'vehicles' && <VehicleList vehicles={d.rows} reload={vehicles.reload} />}
          </div>
        )}
      </Async>
    </>
  );
}
