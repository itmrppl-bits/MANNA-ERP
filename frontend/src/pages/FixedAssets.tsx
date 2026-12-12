import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, query } from '../api';
import { Async, EmptyState, ErrorBox, Field, PageHeader, StatusTabs, TableBox, Tabs, Tag, downloadCsv, useToast } from '../components/ui';
import { fieldErr } from '../components/master-live';
import { fmtDate, inr2, todayYmd } from '../format';
import { useAction, useApi } from '../hooks';
import { journalEntry } from '../paths';
import { useSession } from '../session';

interface Asset {
  code: string; name: string; assetClass: string; branch?: string; location?: string; vehicle?: string; serialNo?: string; vendor?: string;
  purchaseDate: string; inUseDate?: string; cost: number; salvage: number; method: 'SLM' | 'WDV'; rate: number; openingDep: number; accDep: number;
  totalDep: number; bookValue: number; nextMonthDep: number; depreciatedTo?: string; status: 'Active' | 'Disposed';
  history: { month: string; amount: number; journal: number }[];
  disposal?: { date: string; proceeds: number; gainLoss: number; journal?: number }; purchaseJournal?: number; notes?: string;
}
interface Account { code: string; name: string; type: string }
interface Plan { month: string; total: number; rows: { code: string; name: string; amount: number }[] }

type Tab = 'assets' | 'depreciation';
const thisMonth = () => todayYmd().slice(0, 7);

/** A pop-up over the page; Escape or a click outside closes it. */
function Popup({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="dlg-wrap no-print">
      <div className="dlg-backdrop" aria-hidden="true" onClick={onClose} />
      <div className="dlg" role="dialog" aria-modal="true" aria-label={title} style={{ width: 'min(760px, 100%)', maxHeight: '86vh' }}>
        <div className="dlg-head"><h2>{title}</h2><button type="button" className="tb" aria-label="Close" onClick={onClose}>✕</button></div>
        <div className="dlg-body">{children}</div>
      </div>
    </div>
  );
}

function AddAsset({ classes, onClose, onAdded }: { classes: string[]; onClose: () => void; onAdded: (code: string) => void }) {
  const toast = useToast();
  const accounts = useApi<{ rows: Account[] }>('/gl-accounts');
  const vendors = useApi<{ rows: { code: string; name: string }[] }>('/lookup/partners?type=vendor');
  const vehicles = useApi<{ rows: { number: string; name?: string }[] }>('/vehicles');
  const [f, setF] = useState({ name: '', assetClass: 'Plant and machinery', location: '', vehicle: '', serialNo: '', purchaseDate: todayYmd(), inUseDate: '',
    cost: '', salvage: '', method: 'SLM', rate: '', openingDep: '', notes: '' });
  const [post, setPost] = useState<'none' | 'account' | 'vendor'>('none');
  const [paidFrom, setPaidFrom] = useState('110200');
  const [bpCode, setBpCode] = useState('');
  const [error, setError] = useState<ApiError | null>(null);
  const set = (p: Partial<typeof f>) => { setError(null); setF((x) => ({ ...x, ...p })); };
  const fe = (k: string) => fieldErr(error, k);
  const [save, saving] = useAction(async () => {
    setError(null);
    const res = await api.post<{ asset: { code: string } }>('/fixed-assets', {
      ...f, vehicle: f.vehicle || undefined, inUseDate: f.inUseDate || undefined,
      paidFrom: post === 'account' ? paidFrom : undefined, bpCode: post === 'vendor' ? bpCode : undefined,
    });
    toast.ok(`Fixed asset ${res.asset.code} added.`);
    onAdded(res.asset.code);
  }, setError);
  const known = ['name', 'cost', 'salvage', 'rate', 'purchaseDate', 'openingDep', 'vehicle', 'bpCode'].includes(error?.details?.field ?? '');
  const cash = (accounts.data?.rows ?? []).filter((a) => a.type === 'Active' && a.code.startsWith('11'));
  return (
    <Popup title="Add a fixed asset" onClose={onClose}>
      <div className="uf-cols">
        <Field label="Name *" htmlFor="an" error={fe('name')}><input id="an" className="in" value={f.name} autoFocus onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Class" htmlFor="ac"><select id="ac" className="in" value={f.assetClass} onChange={(e) => set({ assetClass: e.target.value })}>{classes.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Location" htmlFor="al"><input id="al" className="in" value={f.location} onChange={(e) => set({ location: e.target.value })} /></Field>
        <Field label="Serial / reg. no." htmlFor="as"><input id="as" className="in" value={f.serialNo} onChange={(e) => set({ serialNo: e.target.value })} /></Field>
        {f.assetClass === 'Vehicles' && (
          <Field label="Vehicle" htmlFor="av" error={fe('vehicle')} hint="Its depreciation is tagged to the vehicle">
            <select id="av" className="in" value={f.vehicle} onChange={(e) => set({ vehicle: e.target.value })}>
              <option value="">–</option>{(vehicles.data?.rows ?? []).map((v) => <option key={v.number} value={v.number}>{v.number}{v.name ? ` · ${v.name}` : ''}</option>)}
            </select>
          </Field>
        )}
        <Field label="Purchase date *" htmlFor="apd" error={fe('purchaseDate')}><input id="apd" className="in" type="date" value={f.purchaseDate} onChange={(e) => set({ purchaseDate: e.target.value })} /></Field>
        <Field label="In use from" htmlFor="aud" hint="Depreciation starts that month. Empty: the purchase date."><input id="aud" className="in" type="date" value={f.inUseDate} onChange={(e) => set({ inUseDate: e.target.value })} /></Field>
        <Field label="Cost (₹) *" htmlFor="aco" error={fe('cost')}><input id="aco" className="in" inputMode="decimal" value={f.cost} onChange={(e) => set({ cost: e.target.value })} /></Field>
        <Field label="Salvage value (₹)" htmlFor="asa" error={fe('salvage')} hint="Left at the end of its life"><input id="asa" className="in" inputMode="decimal" value={f.salvage} onChange={(e) => set({ salvage: e.target.value })} /></Field>
        <Field label="Method" htmlFor="am">
          <select id="am" className="in" value={f.method} onChange={(e) => set({ method: e.target.value })}>
            <option value="SLM">Straight line (on cost)</option><option value="WDV">Written-down value</option>
          </select>
        </Field>
        <Field label="Rate % a year *" htmlFor="ar" error={fe('rate')} hint="e.g. 15 for plant, 40 for computers (WDV)"><input id="ar" className="in" inputMode="decimal" value={f.rate} onChange={(e) => set({ rate: e.target.value })} /></Field>
        <Field label="Depreciation before (₹)" htmlFor="aod" error={fe('openingDep')} hint="Already written off before this system"><input id="aod" className="in" inputMode="decimal" value={f.openingDep} onChange={(e) => set({ openingDep: e.target.value })} /></Field>
      </div>
      <Field label="The purchase" htmlFor="ap">
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <select id="ap" className="in" style={{ flex: '0 0 230px' }} value={post} onChange={(e) => setPost(e.target.value as typeof post)}>
            <option value="none">Already in the books – only register it</option>
            <option value="account">Post it: paid from cash / bank</option>
            <option value="vendor">Post it: bought on credit from a vendor</option>
          </select>
          {post === 'account' && <select className="in" style={{ flex: 1 }} aria-label="Paid from" value={paidFrom} onChange={(e) => setPaidFrom(e.target.value)}>{cash.map((a) => <option key={a.code} value={a.code}>{a.code} · {a.name}</option>)}</select>}
          {post === 'vendor' && (
            <select className="in" style={{ flex: 1 }} aria-label="Vendor" value={bpCode} onChange={(e) => setBpCode(e.target.value)}>
              <option value="">Choose the vendor…</option>{(vendors.data?.rows ?? []).map((v) => <option key={v.code} value={v.code}>{v.name} ({v.code})</option>)}
            </select>
          )}
        </div>
      </Field>
      {error && !known && <ErrorBox title="Not added." error={error} />}
      <div><button type="button" className="btn" disabled={saving || !f.name.trim() || !f.cost || !f.rate || (post === 'vendor' && !bpCode)} onClick={() => { void save(); }}>{saving ? 'Saving…' : 'Save'}</button></div>
    </Popup>
  );
}

function AssetDetail({ code, onClose, onChanged }: { code: string; onClose: () => void; onChanged: () => void }) {
  const session = useSession();
  const toast = useToast();
  const data = useApi<{ asset: Asset }>(`/fixed-assets/${encodeURIComponent(code)}`);
  const accounts = useApi<{ rows: Account[] }>('/gl-accounts');
  const [disposing, setDisposing] = useState(false);
  const [date, setDate] = useState(todayYmd());
  const [proceeds, setProceeds] = useState('');
  const [paidTo, setPaidTo] = useState('110200');
  const [error, setError] = useState<ApiError | null>(null);
  const [dispose, busy] = useAction(async () => {
    setError(null);
    await api.post(`/fixed-assets/${code}/dispose`, { date, proceeds: proceeds || 0, paidTo: Number(proceeds) > 0 ? paidTo : undefined });
    toast.ok(`${code} disposed.`);
    setDisposing(false);
    data.reload(); onChanged();
  }, setError);
  return (
    <Popup title={`Fixed Asset ${code}`} onClose={onClose}>
      <Async state={data} label="Loading the asset…" bare rows={3}>
        {({ asset: a }) => (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0, fontSize: 18 }}>{a.name}</h3>
              <Tag tone={a.status === 'Active' ? 'green' : 'gray'}>{a.status}</Tag>
              <span style={{ color: 'var(--muted)' }}>{a.assetClass}{a.location ? ` · ${a.location}` : ''}{a.vehicle ? ` · ${a.vehicle}` : ''}</span>
            </div>
            <dl className="uf-facts" style={{ gridTemplateColumns: 'auto 1fr auto 1fr' }}>
              <dt>Purchased</dt><dd>{fmtDate(a.purchaseDate)}{a.purchaseJournal ? <> · <Link to={journalEntry(a.purchaseJournal)}>JE {a.purchaseJournal}</Link></> : ''}</dd>
              <dt>Method</dt><dd>{a.method === 'SLM' ? 'Straight line' : 'Written-down value'}, {a.rate}% a year</dd>
              <dt>Cost</dt><dd>{inr2(a.cost)}</dd>
              <dt>Salvage</dt><dd>{inr2(a.salvage)}</dd>
              <dt>Depreciation</dt><dd>{inr2(a.totalDep)}{a.openingDep ? ` (${inr2(a.openingDep)} before)` : ''}</dd>
              <dt>Book value</dt><dd><b>{inr2(a.bookValue)}</b></dd>
              <dt>Depreciated to</dt><dd>{a.history.length ? a.depreciatedTo : 'not yet'}</dd>
              <dt>Next month</dt><dd>{a.status === 'Active' ? inr2(a.nextMonthDep) : '–'}</dd>
              {a.serialNo && <><dt>Serial / reg.</dt><dd>{a.serialNo}</dd></>}
            </dl>
            {a.disposal && (
              <div style={{ fontSize: 13 }}>Disposed on {fmtDate(a.disposal.date)}: received {inr2(a.disposal.proceeds)}, {a.disposal.gainLoss >= 0 ? 'gain' : 'loss'} {inr2(Math.abs(a.disposal.gainLoss))}{a.disposal.journal ? <> · <Link to={journalEntry(a.disposal.journal)}>JE {a.disposal.journal}</Link></> : ''}.</div>
            )}
            {a.history.length > 0 && (
              <div style={{ border: '1px solid var(--line)', borderRadius: 8, overflow: 'auto', maxHeight: 220 }}>
                <table>
                  <thead><tr><th>Month</th><th className="r">Depreciation</th><th>Journal</th></tr></thead>
                  <tbody>{[...a.history].reverse().map((h) => <tr key={h.month}><td>{h.month}</td><td className="r">{inr2(h.amount)}</td><td><Link to={journalEntry(h.journal)}>JE {h.journal}</Link></td></tr>)}</tbody>
                </table>
              </div>
            )}
            {a.status === 'Active' && session.can('fin', 'Manage') && (disposing ? (
              <div className="card" style={{ padding: 14, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
                <Field label="Date" htmlFor="dd"><input id="dd" className="in" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
                <Field label="Received (₹)" htmlFor="dp" hint="0 when scrapped" error={fieldErr(error, 'proceeds')}><input id="dp" className="in" inputMode="decimal" value={proceeds} onChange={(e) => setProceeds(e.target.value)} /></Field>
                {Number(proceeds) > 0 && (
                  <Field label="Into" htmlFor="dt" error={fieldErr(error, 'paidTo')}>
                    <select id="dt" className="in" value={paidTo} onChange={(e) => setPaidTo(e.target.value)}>
                      {(accounts.data?.rows ?? []).filter((x) => x.type === 'Active' && x.code.startsWith('11')).map((x) => <option key={x.code} value={x.code}>{x.code} · {x.name}</option>)}
                    </select>
                  </Field>
                )}
                <button type="button" className="btn" disabled={busy} onClick={() => { void dispose(); }}>{busy ? 'Posting…' : 'Dispose'}</button>
                <button type="button" className="btn2" onClick={() => setDisposing(false)}>Cancel</button>
                {error && !fieldErr(error, 'proceeds') && !fieldErr(error, 'paidTo') && <ErrorBox error={error} />}
              </div>
            ) : (
              <div><button type="button" className="btn2" onClick={() => setDisposing(true)}>Sell or scrap…</button></div>
            ))}
          </>
        )}
      </Async>
    </Popup>
  );
}

/** Depreciation up to a month: preview, then post one journal entry per month. */
function Depreciation({ onPosted }: { onPosted: () => void }) {
  const session = useSession();
  const toast = useToast();
  const [upTo, setUpTo] = useState(thisMonth());
  const plan = useApi<{ plan: Plan[]; total: number }>(`/depreciation${query({ upTo })}`);
  const [error, setError] = useState<ApiError | null>(null);
  const [post, posting] = useAction(async () => {
    setError(null);
    const res = await api.post<{ posted: { month: string; journal: number }[]; total: number }>('/depreciation', { upTo });
    toast.ok(res.posted.length ? `Depreciation posted: ${res.posted.map((p) => `${p.month} (JE ${p.journal})`).join(', ')}.` : 'Nothing to post.');
    plan.reload(); onPosted();
  }, setError);
  return (
    <>
      <div className="no-print" style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div><label className="lbl" htmlFor="du">Depreciate up to the end of</label><input id="du" className="in" type="month" value={upTo} onChange={(e) => setUpTo(e.target.value)} /></div>
        {session.can('fin', 'Manage') && <button type="button" className="btn" disabled={posting || !plan.data?.plan.length} onClick={() => { void post(); }}>{posting ? 'Posting…' : `Post depreciation${plan.data?.total ? ` ${inr2(plan.data.total)}` : ''}`}</button>}
      </div>
      {error && <ErrorBox title="Not posted." error={error} />}
      <section className="card" style={{ overflow: 'hidden' }}>
        <Async state={plan} label="Working out depreciation…" bare rows={3}>
          {(d) => (d.plan.length === 0 ? <EmptyState title="Nothing to depreciate" text="Every active asset is depreciated up to this month." /> : (
            <TableBox>
              <table>
                <thead><tr><th>Month</th><th>Asset</th><th className="r">Depreciation</th></tr></thead>
                <tbody>
                  {d.plan.flatMap((p) => p.rows.map((r, i) => (
                    <tr key={`${p.month}-${r.code}`}><td>{i === 0 ? <b>{p.month}</b> : ''}</td><td>{r.code} · {r.name}</td><td className="r">{inr2(r.amount)}</td></tr>
                  )))}
                </tbody>
                <tfoot><tr><td>Total</td><td /><td className="r">{inr2(d.total)}</td></tr></tfoot>
              </table>
            </TableBox>
          ))}
        </Async>
      </section>
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>One journal entry per month: Depreciation against Accumulated depreciation. A vehicle&apos;s depreciation is tagged to the vehicle.</div>
    </>
  );
}

/** Fixed assets: the register, and the monthly depreciation run. */
export default function FixedAssets() {
  const session = useSession();
  const [tab, setTab] = useState<Tab>('assets');
  const [status, setStatus] = useState<'Active' | 'Disposed' | 'all'>('Active');
  const list = useApi<{ rows: Asset[]; classes: string[] }>(`/fixed-assets${query({ status })}`);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const exportCsv = () => list.data && downloadCsv('Fixed assets.csv', ['Code', 'Name', 'Class', 'Purchased', 'Cost', 'Depreciation', 'Book value', 'Method', 'Rate %', 'Status'],
    list.data.rows.map((a) => [a.code, a.name, a.assetClass, a.purchaseDate?.slice(0, 10), a.cost, a.totalDep, a.bookValue, a.method, a.rate, a.status]));
  return (
    <>
      <PageHeader title="Fixed Assets" crumbs={[{ label: 'Home', to: '/' }, { label: 'Financials' }, { label: 'Fixed Assets' }]}
        actions={<>
          <button type="button" className="btn2" onClick={exportCsv} disabled={!list.data?.rows.length}>Export CSV</button>
          {session.can('fin', 'Add') && <button type="button" className="btn" onClick={() => setAdding(true)}>+ Add asset</button>}
        </>} />
      <section className="card" style={{ overflow: 'hidden' }}>
        <Tabs label="Fixed assets" value={tab} onChange={setTab} tabs={[['assets', 'Asset Register'], ['depreciation', 'Depreciation']]} />
      </section>
      {tab === 'assets' ? (
        <>
          <StatusTabs value={status} onChange={setStatus} tabs={[{ id: 'Active', label: 'Active' }, { id: 'Disposed', label: 'Disposed' }, { id: 'all', label: 'All' }]} />
          <section className="card" style={{ overflow: 'hidden' }}>
            <Async state={list} label="Loading fixed assets…" bare rows={4}>
              {(d) => (d.rows.length === 0 ? <EmptyState title="No fixed assets here" text="Add the company's buildings, machines, vehicles and computers." /> : (
                <TableBox>
                  <table>
                    <thead><tr><th>Asset</th><th>Class</th><th>Purchased</th><th className="r">Cost</th><th className="r">Depreciation</th><th className="r">Book value</th><th>Method</th><th>Status</th></tr></thead>
                    <tbody>
                      {d.rows.map((a) => (
                        <tr key={a.code} className="click" onClick={() => setOpen(a.code)}>
                          <td><button type="button" className="link-btn" style={{ textDecoration: 'none', fontWeight: 600 }} onClick={(e) => { e.stopPropagation(); setOpen(a.code); }}>{a.name}</button><div style={{ fontSize: 12, color: 'var(--muted)' }}>{a.code}{a.location ? ` · ${a.location}` : ''}</div></td>
                          <td>{a.assetClass}</td><td>{fmtDate(a.purchaseDate)}</td>
                          <td className="r">{inr2(a.cost)}</td><td className="r">{inr2(a.totalDep)}</td><td className="r"><b>{inr2(a.bookValue)}</b></td>
                          <td>{a.method} {a.rate}%</td><td><Tag tone={a.status === 'Active' ? 'green' : 'gray'}>{a.status}</Tag></td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot><tr><td>Total</td><td /><td /><td className="r">{inr2(d.rows.reduce((t, a) => t + a.cost, 0))}</td><td className="r">{inr2(d.rows.reduce((t, a) => t + a.totalDep, 0))}</td><td className="r">{inr2(d.rows.reduce((t, a) => t + a.bookValue, 0))}</td><td /><td /></tr></tfoot>
                  </table>
                </TableBox>
              ))}
            </Async>
          </section>
        </>
      ) : <Depreciation onPosted={list.reload} />}
      {adding && list.data && <AddAsset classes={list.data.classes} onClose={() => setAdding(false)} onAdded={(code) => { setAdding(false); list.reload(); setOpen(code); }} />}
      {open && <AssetDetail code={open} onClose={() => setOpen(null)} onChanged={list.reload} />}
    </>
  );
}
