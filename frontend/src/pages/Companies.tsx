import { useState } from 'react';
import { api, ApiError, errorText } from '../api';
import { Async, ErrorBox, Field, PageHeader, TableBox, Tag, useToast } from '../components/ui';
import { CardHead, Switch, fieldErr, mono } from '../components/master-live';
import { fmtDate } from '../format';
import { useAction, useApi } from '../hooks';
import { useSession } from '../session';

interface CompanyRow {
  code: string; name: string; address: string; gstin: string; state: string; active: boolean;
  database: string; users?: number; createdAt?: string; createdBy?: string;
  /** the invoice footer */
  pan: string; bank: Bank; jurisdiction: string; declaration: string; invoiceTerms: string;
}
interface Bank { name: string; branch: string; accountNo: string; ifsc: string }
interface CompaniesResponse { rows: CompanyRow[]; states: string[] }
interface BranchDraft { name: string; state: string }

function StateSelect({ id, value, states, onChange, blank }: { id: string; value: string; states: string[]; onChange: (v: string) => void; blank: string }) {
  return (
    <select id={id} className="in" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{blank}</option>
      {states.map((s) => <option key={s} value={s}>{s}</option>)}
    </select>
  );
}

/* ------------------------------------------------------------------ add */

function AddCompany({ states, onAdded }: { states: string[]; onAdded: () => void }) {
  const toast = useToast();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [gstin, setGstin] = useState('');
  const [address, setAddress] = useState('');
  const [branches, setBranches] = useState<BranchDraft[]>([{ name: '', state: '' }]);
  const [error, setError] = useState<ApiError | null>(null);
  const fe = (field: string) => fieldErr(error, field);

  const setBranch = (i: number, part: Partial<BranchDraft>) => { setError(null); setBranches((rows) => rows.map((r, n) => (n === i ? { ...r, ...part } : r))); };
  const filled = branches.filter((b) => b.name.trim() !== '');

  const [add, busy] = useAction(async () => {
    setError(null);
    await api.post('/companies', { code: code.trim(), name: name.trim(), gstin: gstin.trim(), address: address.trim(), state: filled[0]?.state, branches: filled });
    toast.ok(`${name.trim()} added. You are its administrator; pick it from Company in the top bar.`);
    setCode(''); setName(''); setGstin(''); setAddress(''); setBranches([{ name: '', state: '' }]);
    onAdded();
  }, setError);

  const known = !!error?.details?.field && ['code', 'name', 'gstin', 'state', 'branches'].includes(error.details.field);
  const ready = code.trim().length >= 2 && name.trim() !== '' && filled.length > 0 && filled.every((b) => b.state !== '');

  return (
    <section className="card no-print" style={{ flex: '2 1 360px', padding: '20px 24px' }}>
      <form onSubmit={(e) => { e.preventDefault(); if (ready) void add(); }} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <h2 style={{ margin: 0, fontSize: 16 }}>Add company</h2>
        <Field label="Company name" htmlFor="co-name" error={fe('name')} hint="As printed on invoices">
          <input id="co-name" className="in" value={name} maxLength={100} aria-invalid={fe('name') ? true : undefined} onChange={(e) => { setError(null); setName(e.target.value); }} />
        </Field>
        <Field label="Short code" htmlFor="co-code" error={fe('code')} hint="2–10 letters or digits · names the company's database · cannot change later">
          <input id="co-code" className="in" style={{ ...mono, width: 160 }} placeholder="e.g. HITECH" autoComplete="off" value={code} maxLength={10} aria-invalid={fe('code') ? true : undefined}
            onChange={(e) => { setError(null); setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '')); }} />
        </Field>
        <Field label="GSTIN" htmlFor="co-gstin" error={fe('gstin')} hint="Optional · 15 characters">
          <input id="co-gstin" className="in" style={mono} autoComplete="off" value={gstin} maxLength={15} aria-invalid={fe('gstin') ? true : undefined}
            onChange={(e) => { setError(null); setGstin(e.target.value.toUpperCase().replace(/\s/g, '')); }} />
        </Field>
        <Field label="Address" htmlFor="co-addr" hint="Optional · printed under the company name">
          <input id="co-addr" className="in" value={address} maxLength={200} onChange={(e) => { setError(null); setAddress(e.target.value); }} />
        </Field>

        <div>
          <div className="lbl">Branches</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {branches.map((b, i) => (
              // eslint-disable-next-line react/no-array-index-key
              <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input className="in" style={{ flex: '1 1 120px', minWidth: 0 }} placeholder="Branch name" aria-label={`Branch ${i + 1} name`} value={b.name} maxLength={40} onChange={(e) => setBranch(i, { name: e.target.value })} />
                <div style={{ flex: '1 1 130px', minWidth: 0 }}>
                  <StateSelect id={`co-br-${i}`} value={b.state} states={states} blank="State…" onChange={(v) => setBranch(i, { state: v })} />
                </div>
                {branches.length > 1 && (
                  <button type="button" className="btn2" style={{ height: 32, padding: '0 10px' }} aria-label={`Remove branch ${i + 1}`} onClick={() => { setError(null); setBranches((rows) => rows.filter((_, n) => n !== i)); }}>×</button>
                )}
              </div>
            ))}
          </div>
          {fe('branches') ? <div className="field-err">{fe('branches')}</div>
            : <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>Each branch gets its own document numbers and a main warehouse. The first branch's state is the company's state.</div>}
          <button type="button" className="btn2" style={{ height: 32, marginTop: 8 }} onClick={() => setBranches((rows) => [...rows, { name: '', state: '' }])}>Add another branch</button>
        </div>

        <div style={{ fontSize: 12, color: 'var(--label)', background: 'var(--ground)', borderRadius: 8, padding: '10px 12px', lineHeight: 1.5 }}>
          The company starts with the standard roles, chart of accounts, posting periods for last and this year, and the two retread services. It has no customers, items or documents yet.
        </div>
        {error && !known && <ErrorBox title="Not added." error={error} />}
        <button type="submit" className="btn" style={{ justifyContent: 'center' }} disabled={busy || !ready}>{busy ? 'Setting up the company…' : 'Add company'}</button>
      </form>
    </section>
  );
}

/* ------------------------------------------------------------------ edit */

function EditCompany({ row, states, onDone, onCancel }: { row: CompanyRow; states: string[]; onDone: () => void; onCancel: () => void }) {
  const toast = useToast();
  const [name, setName] = useState(row.name);
  const [gstin, setGstin] = useState(row.gstin);
  const [address, setAddress] = useState(row.address);
  const [state, setState] = useState(row.state);
  const [pan, setPan] = useState(row.pan || '');
  const [bank, setBank] = useState<Bank>({ name: row.bank?.name || '', branch: row.bank?.branch || '', accountNo: row.bank?.accountNo || '', ifsc: row.bank?.ifsc || '' });
  const [jurisdiction, setJurisdiction] = useState(row.jurisdiction || '');
  const [declaration, setDeclaration] = useState(row.declaration || '');
  const [invoiceTerms, setInvoiceTerms] = useState(row.invoiceTerms || '');
  const [error, setError] = useState<ApiError | null>(null);
  const fe = (field: string) => fieldErr(error, field);
  const setBankField = (k: keyof Bank, v: string) => { setError(null); setBank({ ...bank, [k]: v }); };

  const [save, busy] = useAction(async () => {
    setError(null);
    await api.put(`/companies/${row.code}`, {
      name: name.trim(), gstin: gstin.trim(), address: address.trim(), state,
      pan: pan.trim(), bank, jurisdiction: jurisdiction.trim(), declaration: declaration.trim(), invoiceTerms: invoiceTerms.trim(),
    });
    toast.ok(`${name.trim()} saved.`);
    onDone();
  }, setError);

  const known = !!error?.details?.field && ['name', 'gstin', 'state', 'pan', 'ifsc'].includes(error.details.field);
  const was = row.bank || { name: '', branch: '', accountNo: '', ifsc: '' };
  const dirty = name.trim() !== row.name || gstin.trim() !== row.gstin || address.trim() !== row.address || state !== row.state
    || pan.trim() !== (row.pan || '') || (Object.keys(bank) as (keyof Bank)[]).some((k) => bank[k].trim() !== (was[k] || ''))
    || jurisdiction.trim() !== (row.jurisdiction || '') || declaration.trim() !== (row.declaration || '') || invoiceTerms.trim() !== (row.invoiceTerms || '');

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (dirty && name.trim()) void save(); }} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <Field label="Company name" htmlFor={`ce-name-${row.code}`} error={fe('name')} style={{ flex: '2 1 240px' }}>
          <input id={`ce-name-${row.code}`} className="in" value={name} maxLength={100} aria-invalid={fe('name') ? true : undefined} onChange={(e) => { setError(null); setName(e.target.value); }} />
        </Field>
        <Field label="GSTIN" htmlFor={`ce-gstin-${row.code}`} error={fe('gstin')} style={{ flex: '1 1 180px' }}>
          <input id={`ce-gstin-${row.code}`} className="in" style={mono} value={gstin} maxLength={15} aria-invalid={fe('gstin') ? true : undefined} onChange={(e) => { setError(null); setGstin(e.target.value.toUpperCase().replace(/\s/g, '')); }} />
        </Field>
        <Field label="State" htmlFor={`ce-state-${row.code}`} error={fe('state')} style={{ flex: '1 1 180px' }}>
          <StateSelect id={`ce-state-${row.code}`} value={state} states={states} blank="Not set" onChange={(v) => { setError(null); setState(v); }} />
        </Field>
      </div>
      <Field label="Address" htmlFor={`ce-addr-${row.code}`}>
        <input id={`ce-addr-${row.code}`} className="in" value={address} maxLength={200} onChange={(e) => { setError(null); setAddress(e.target.value); }} />
      </Field>
      <div style={{ fontSize: 13, fontWeight: 700, marginTop: 4 }}>Invoice footer</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <Field label="PAN" htmlFor={`ce-pan-${row.code}`} error={fe('pan')} style={{ flex: '1 1 140px' }}>
          <input id={`ce-pan-${row.code}`} className="in" style={mono} value={pan} maxLength={10} aria-invalid={fe('pan') ? true : undefined} onChange={(e) => { setError(null); setPan(e.target.value.toUpperCase().replace(/\s/g, '')); }} />
        </Field>
        <Field label="Bank name" htmlFor={`ce-bank-${row.code}`} style={{ flex: '2 1 180px' }}>
          <input id={`ce-bank-${row.code}`} className="in" value={bank.name} maxLength={80} onChange={(e) => setBankField('name', e.target.value)} />
        </Field>
        <Field label="Bank branch" htmlFor={`ce-bbr-${row.code}`} style={{ flex: '2 1 180px' }}>
          <input id={`ce-bbr-${row.code}`} className="in" value={bank.branch} maxLength={80} onChange={(e) => setBankField('branch', e.target.value)} />
        </Field>
        <Field label="Account number" htmlFor={`ce-acc-${row.code}`} style={{ flex: '1 1 160px' }}>
          <input id={`ce-acc-${row.code}`} className="in" style={mono} value={bank.accountNo} maxLength={30} onChange={(e) => setBankField('accountNo', e.target.value.replace(/\s/g, ''))} />
        </Field>
        <Field label="IFSC" htmlFor={`ce-ifsc-${row.code}`} error={fe('ifsc')} style={{ flex: '1 1 120px' }}>
          <input id={`ce-ifsc-${row.code}`} className="in" style={mono} value={bank.ifsc} maxLength={11} aria-invalid={fe('ifsc') ? true : undefined} onChange={(e) => setBankField('ifsc', e.target.value.toUpperCase().replace(/\s/g, ''))} />
        </Field>
        <Field label="Jurisdiction" htmlFor={`ce-jur-${row.code}`} hint="e.g. Perumbavoor" style={{ flex: '1 1 160px' }}>
          <input id={`ce-jur-${row.code}`} className="in" value={jurisdiction} maxLength={60} onChange={(e) => { setError(null); setJurisdiction(e.target.value); }} />
        </Field>
      </div>
      <Field label="Declaration" htmlFor={`ce-dec-${row.code}`} hint="Empty: the standard declaration is printed">
        <input id={`ce-dec-${row.code}`} className="in" value={declaration} maxLength={500} onChange={(e) => { setError(null); setDeclaration(e.target.value); }} />
      </Field>
      <Field label="Terms and conditions" htmlFor={`ce-terms-${row.code}`} hint="e.g. interest on late payment">
        <textarea id={`ce-terms-${row.code}`} className="in" style={{ height: 56, padding: '8px 12px', resize: 'vertical' }} value={invoiceTerms} maxLength={500} onChange={(e) => { setError(null); setInvoiceTerms(e.target.value); }} />
      </Field>
      {error && !known && <ErrorBox title="Not saved." error={error} />}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="submit" className="btn" style={{ height: 32 }} disabled={busy || !dirty || !name.trim()}>{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" className="btn2" style={{ height: 32 }} disabled={busy} onClick={onCancel}>Cancel</button>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>These details are printed on this company's invoices.</span>
      </div>
    </form>
  );
}

/* ------------------------------------------------------------------ page */

/** The companies of the group. Each has its own database, numbers, branches, roles and users. */
export default function Companies() {
  const session = useSession();
  const toast = useToast();
  const data = useApi<CompaniesResponse>('/companies');
  const [editing, setEditing] = useState<string | null>(null);
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const here = session.user.company.code;

  async function setActive(row: CompanyRow, on: boolean) {
    if (busyCode) return;
    setBusyCode(row.code);
    try {
      await api.put(`/companies/${row.code}`, { active: on });
      toast.ok(on ? `${row.name} is switched on again.` : `${row.name} is switched off. Nobody can sign in to it; its data is kept.`);
      data.reload();
      session.refreshApprovals();
    } catch (e) {
      toast.fail(`${row.name} was not changed. ${errorText(e)}`);
    } finally {
      setBusyCode(null);
    }
  }

  // the company list in the top bar is read again; a new name of this company shows after the next page load
  const changed = () => { setEditing(null); data.reload(); session.refreshApprovals(); };

  return (
    <>
      <PageHeader title="Companies" crumbs={[{ label: 'Home', to: '/' }, { label: 'Administration' }, { label: 'Companies' }]} />
      <Async state={data} label="Loading companies…" rows={4}>
        {(d) => (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'flex-start' }}>
            <section className="card" style={{ flex: '3 1 560px', minWidth: 0, overflow: 'hidden' }}>
              <CardHead title="Companies" note={`${d.rows.length} · each keeps its data in its own database`} />
              <TableBox>
                <table>
                  <thead><tr><th>Company</th><th>Code</th><th>State</th><th>GSTIN</th><th className="r">Users</th><th>Added</th><th>Switched on</th><th className="no-print" /></tr></thead>
                  <tbody>
                    {d.rows.map((c) => [
                      <tr key={c.code}>
                        <td style={{ fontWeight: 600, whiteSpace: 'normal' }}>
                          {c.name} {c.code === here && <Tag tone="green">You are here</Tag>}
                          {c.address && <div style={{ fontWeight: 400, fontSize: 12, color: 'var(--muted)' }}>{c.address}</div>}
                        </td>
                        <td style={mono}>{c.code}<div style={{ fontSize: 11, color: 'var(--muted)' }}>{c.database}</div></td>
                        <td>{c.state || <span style={{ color: 'var(--muted)' }}>—</span>}</td>
                        <td style={mono}>{c.gstin || <span style={{ color: 'var(--muted)' }}>—</span>}</td>
                        <td className="r">{c.users ?? 0}</td>
                        <td>{c.createdAt ? fmtDate(c.createdAt) : '—'}</td>
                        <td>
                          <Switch on={c.active} label={`Switched on: ${c.name}`} disabled={!!busyCode || c.code === here} onChange={(on) => void setActive(c, on)} />
                          {c.code === here && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>Switch company first</div>}
                        </td>
                        <td className="no-print"><button type="button" className="btn2" style={{ height: 34 }} disabled={editing === c.code} onClick={() => setEditing(c.code)}>Edit</button></td>
                      </tr>,
                      editing === c.code ? (
                        <tr key={`${c.code}-edit`} className="no-print" style={{ background: 'var(--th-bg)' }}>
                          <td colSpan={8} style={{ whiteSpace: 'normal', padding: '16px 20px' }}>
                            <EditCompany row={c} states={d.states} onDone={changed} onCancel={() => setEditing(null)} />
                          </td>
                        </tr>
                      ) : null,
                    ])}
                  </tbody>
                </table>
              </TableBox>
              <div style={{ padding: '10px 20px', fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>
                People are given to a company under Users &amp; Roles of that company. A company that is switched off keeps all its data; nobody can sign in to it until it is switched on again.
              </div>
            </section>
            <AddCompany states={d.states} onAdded={changed} />
          </div>
        )}
      </Async>
    </>
  );
}
