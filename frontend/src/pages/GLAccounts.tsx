import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../api';
import { Async, EmptyState, ErrorBox, Field, PageHeader, TableBox, downloadCsv, useToast } from '../components/ui';
import { CardHead, amount, fieldErr, mono, type GlAccount, type GlAccountsResponse } from '../components/master-live';
import { fmtDate } from '../format';
import { useAction, useApi } from '../hooks';
import { PATHS } from '../paths';
import { useSession } from '../session';

const CRUMBS = [{ label: 'Home', to: '/' }, { label: 'Financials' }, { label: 'Chart of Accounts' }];

/** Is `code` somewhere under the title account `title` in the tree? (its code starts with the title's code) */
const isUnder = (code: string, title: string) => code !== title && code.startsWith(title);

function AddAccount({ onAdded, onCancel }: { onAdded: () => void; onCancel: () => void }) {
  const toast = useToast();
  const [type, setType] = useState<'Active' | 'Title'>('Active');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<ApiError | null>(null);

  const [add, busy] = useAction(async () => {
    setError(null);
    const res = await api.post<{ account: GlAccount }>('/gl-accounts', { code: code.trim(), name: name.trim(), type });
    toast.ok(`G/L Account ${res.account.code} added.`);
    onAdded();
  }, setError);

  const ready = code.trim() !== '' && name.trim() !== '';
  const general = error && !fieldErr(error, 'code') && !fieldErr(error, 'name');

  return (
    <section className="card no-print" aria-label="Add an account" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <h2 style={{ margin: 0, fontSize: 16 }}>Add an account</h2>
      {general && <ErrorBox title="Could not add the account." error={error} />}
      <form onSubmit={(e) => { e.preventDefault(); if (ready) void add(); }} style={{ display: 'flex', flexWrap: 'wrap', gap: '14px 20px', alignItems: 'flex-start' }}>
        <Field label="Type" htmlFor="ga-type" style={{ flex: '1 1 220px' }}
          hint={type === 'Active' ? 'Documents and journal entries post to it.' : 'A heading. It shows the sum of the accounts under it.'}>
          <select id="ga-type" className="in" value={type} onChange={(e) => setType(e.target.value === 'Title' ? 'Title' : 'Active')}>
            <option value="Active">Active account</option>
            <option value="Title">Title</option>
          </select>
        </Field>
        <Field label="Code" htmlFor="ga-code" error={fieldErr(error, 'code')} style={{ flex: '1 1 160px' }}
          hint={type === 'Active' ? '6 digits, like 110300. It is listed under the title its code starts with.' : '1 to 8 digits, like 12.'}>
          <input id="ga-code" className="in" style={mono} inputMode="numeric" maxLength={8} value={code} aria-invalid={fieldErr(error, 'code') ? true : undefined}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
        </Field>
        <Field label="Account name" htmlFor="ga-name" error={fieldErr(error, 'name')} style={{ flex: '2 1 280px' }}>
          <input id="ga-name" className="in" value={name} maxLength={80} aria-invalid={fieldErr(error, 'name') ? true : undefined} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div style={{ display: 'flex', gap: 10, alignSelf: 'flex-start', marginTop: 20 }}>
          <button type="submit" className="btn" disabled={busy || !ready}>{busy ? 'Adding…' : 'Add account'}</button>
          <button type="button" className="btn2" disabled={busy} onClick={onCancel}>Cancel</button>
        </div>
      </form>
    </section>
  );
}

export default function GLAccounts() {
  const session = useSession();
  const canManage = session.can('fin', 'Manage');
  const list = useApi<GlAccountsResponse>('/gl-accounts');
  const [search, setSearch] = useState('');
  const [closed, setClosed] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);

  const rows = list.data?.rows;
  const needle = search.trim().toLowerCase();

  /** Rows on screen: when searching, the matches with the titles above them; otherwise everything not folded away. */
  const shown = useMemo(() => {
    if (!rows) return [];
    if (needle) {
      const hits = rows.filter((a) => a.code.includes(needle) || a.name.toLowerCase().includes(needle));
      return rows.filter((a) => hits.some((h) => h.code === a.code || (a.type === 'Title' && isUnder(h.code, a.code))));
    }
    return rows.filter((a) => !closed.some((c) => isUnder(a.code, c)));
  }, [rows, needle, closed]);

  const titlesWithRows = useMemo(() => (rows ?? []).filter((a) => a.type === 'Title' && (rows ?? []).some((r) => isUnder(r.code, a.code))).map((a) => a.code), [rows]);
  const toggle = (code: string) => setClosed((c) => (c.includes(code) ? c.filter((x) => x !== code) : [...c, code]));

  const exportCsv = () => {
    if (!rows) return;
    downloadCsv('Chart of Accounts.csv', ['Code', 'Account', 'Type', 'Balance'], rows.map((a) => [a.code, a.name, a.type, a.balance]));
  };

  return (
    <>
      <PageHeader
        title="Chart of Accounts"
        crumbs={CRUMBS}
        actions={<>
          <button className="btn2" type="button" onClick={exportCsv} disabled={!rows || rows.length === 0}>Export CSV</button>
          <button className="btn2" type="button" onClick={() => window.print()}>Print</button>
          {canManage && !adding && <button className="btn" type="button" onClick={() => setAdding(true)}>+ Add account</button>}
        </>}
      />

      {canManage && adding && <AddAccount onCancel={() => setAdding(false)} onAdded={() => { setAdding(false); list.reload(); }} />}

      <section className="card" style={{ overflow: 'hidden' }}>
        <CardHead title="G/L accounts" note={list.data ? `Balances as at ${fmtDate(list.data.asAt)}, all branches` : undefined}>
          <input className="in no-print" style={{ width: 220, height: 36 }} placeholder="Find a code or name" aria-label="Find an account" value={search} onChange={(e) => setSearch(e.target.value)} />
          {titlesWithRows.length > 0 && !needle && (
            <button type="button" className="btn2 no-print" style={{ height: 36 }} onClick={() => setClosed(closed.length ? [] : titlesWithRows)}>
              {closed.length ? 'Open all' : 'Fold all'}
            </button>
          )}
        </CardHead>

        <Async state={list} label="Loading the chart of accounts…" bare rows={6}>
          {(data) => (data.rows.length === 0 ? (
            <EmptyState title="No accounts yet"
              text={canManage ? 'Add the title accounts first (1 Assets, 2 Liabilities …), then the active accounts under them.' : 'An administrator has not added any G/L accounts yet.'}
              action={canManage && !adding ? <button type="button" className="btn" onClick={() => setAdding(true)}>+ Add account</button> : undefined} />
          ) : shown.length === 0 ? (
            <EmptyState title="No account matches" text={`Nothing has “${search.trim()}” in its code or name.`}
              action={<button type="button" className="btn2" onClick={() => setSearch('')}>Clear the search</button>} />
          ) : (
            <>
              <TableBox>
                <table>
                  <thead><tr><th scope="col">Code</th><th scope="col">Account</th><th scope="col">Type</th><th scope="col" className="r">Balance (₹)</th></tr></thead>
                  <tbody>
                    {shown.map((a) => {
                      const title = a.type === 'Title';
                      const folds = title && !needle && titlesWithRows.includes(a.code);
                      const open = !closed.includes(a.code);
                      return (
                        <tr key={a.code}>
                          <td>
                            {title ? <span style={mono}>{a.code}</span>
                              : <Link to={`${PATHS.JournalEntries}?account=${encodeURIComponent(a.code)}`} style={mono} title={`Journal entries of ${a.code}`}>{a.code}</Link>}
                          </td>
                          <td>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, paddingLeft: a.level * 16, ...(title ? { fontWeight: 700 } : {}) }}>
                              {folds ? (
                                <button type="button" className="no-print" aria-expanded={open} aria-label={`${open ? 'Fold' : 'Open'} ${a.name}`} onClick={() => toggle(a.code)}
                                  style={{ border: 0, background: 'none', padding: 0, width: 16, font: 'inherit', fontSize: 12, color: 'var(--muted)', cursor: 'pointer' }}>
                                  {open ? '▾' : '▸'}
                                </button>
                              ) : <span className="no-print" style={{ width: 16 }} />}
                              {a.name}
                            </span>
                          </td>
                          <td>{a.type}</td>
                          <td className="r" style={a.balance < 0 ? { color: 'var(--text-2)' } : undefined}>{amount(a.balance)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </TableBox>
              <div style={{ padding: '10px 20px', fontSize: 12, color: 'var(--muted)' }}>
                A title shows the sum of the accounts under it. A balance with – is a credit balance. Click an account code to see its journal entries.
              </div>
            </>
          ))}
        </Async>
      </section>
    </>
  );
}
