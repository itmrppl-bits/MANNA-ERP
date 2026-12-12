import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import { Banner, ErrorBox, FieldGrid, Loading, PageHeader, Picker, Tag, fieldLabel, useToast } from '../components/ui';
import { CardHead, amount, parseAmount, type GlAccountsResponse, type JournalEntryDoc, type PostingPeriodsResponse } from '../components/master-live';
import { fmtDate, inr, todayYmd } from '../format';
import { useAction, useApi } from '../hooks';
import { PATHS, journalEntry } from '../paths';
import { useSession } from '../session';

interface Row { key: number; account: string; debit: string; credit: string; vehicle?: string }
type RowErrors = Record<string, string>;

const round2 = (n: number) => Math.round(n * 100) / 100;
const cell: CSSProperties = { height: 34, padding: '0 8px', fontSize: 13 };
const top: CSSProperties = { verticalAlign: 'top' };
const sumRow: CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 16 };
const CRUMBS = [{ label: 'Home', to: '/' }, { label: 'Financials' }, { label: 'Journal Entries', to: PATHS.JournalEntries }, { label: 'Add' }];

const hasAmount = (text: string) => (parseAmount(text) ?? 0) > 0;
const isFilled = (r: Row) => !!r.account || r.debit.trim() !== '' || r.credit.trim() !== '';

/** What is wrong with one row before it is sent. */
function checkRow(r: Row): RowErrors {
  const e: RowErrors = {};
  const debit = parseAmount(r.debit);
  const credit = parseAmount(r.credit);
  if (debit === null) e.debit = 'Type an amount, like 2500.00';
  if (credit === null) e.credit = 'Type an amount, like 2500.00';
  if (debit && credit) e.credit = 'Type either a debit or a credit, not both';
  if (!r.account && (debit || credit)) e.account = 'Choose an account';
  return e;
}

/** Row errors the server sent: details.rows, or a message that starts with "Row 2: …". */
function serverRowErrors(error: ApiError | null): Record<string, RowErrors> {
  if (!error) return {};
  if (error.details?.rows) return error.details.rows;
  const m = /^Row (\d+): (.+)$/.exec(error.message);
  return m ? { [m[1]]: { row: m[2].charAt(0).toUpperCase() + m[2].slice(1) } } : {};
}

/** Add a manual journal entry: rows of account + debit or credit, which must balance. */
export default function JournalEntry() {
  const session = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const accounts = useApi<GlAccountsResponse>('/gl-accounts');
  const periods = useApi<PostingPeriodsResponse>('/posting-periods');
  const vehicles = useApi<{ rows: { number: string; name?: string; active: boolean }[] }>('/vehicles');

  const [postingDate, setPostingDate] = useState(todayYmd());
  const [branch, setBranch] = useState(session.branch === 'All branches' ? '' : session.branch);
  const [remarks, setRemarks] = useState('');
  const seq = useRef(2);
  const [rows, setRows] = useState<Row[]>([{ key: 1, account: '', debit: '', credit: '' }, { key: 2, account: '', debit: '', credit: '' }]);
  const [error, setError] = useState<ApiError | null>(null);

  const blank = (): Row => { seq.current += 1; return { key: seq.current, account: '', debit: '', credit: '' }; };
  /** Keep at least two rows, and always an empty one at the end to type into. */
  const tidy = (list: Row[]): Row[] => {
    const next = [...list];
    while (next.length < 2 || isFilled(next[next.length - 1])) next.push(blank());
    return next;
  };
  const setRow = (key: number, patch: Partial<Row>) => { setError(null); setRows((list) => tidy(list.map((r) => (r.key === key ? { ...r, ...patch } : r)))); };
  const removeRow = (key: number) => { setError(null); setRows((list) => tidy(list.filter((r) => r.key !== key))); };

  const active = useMemo(() => (accounts.data?.rows ?? []).filter((a) => a.type === 'Active'), [accounts.data]);
  const accountOptions = useMemo(() => active.map((a) => ({ value: a.code, label: a.name })), [active]);
  const accountName = useMemo(() => new Map(active.map((a) => [a.code, a.name])), [active]);

  const filled = rows.filter(isFilled);
  const debit = round2(filled.reduce((t, r) => t + (parseAmount(r.debit) ?? 0), 0));
  const credit = round2(filled.reduce((t, r) => t + (parseAmount(r.credit) ?? 0), 0));
  const diff = round2(debit - credit);
  const withAmounts = filled.filter((r) => hasAmount(r.debit) || hasAmount(r.credit)).length;
  const rowProblems = filled.some((r) => Object.keys(checkRow(r)).length > 0);
  // a row with an account but no amount would be left out without a word, so it must be finished or removed first
  const noAmountRow = rows.findIndex((r) => !!r.account && parseAmount(r.debit) === 0 && parseAmount(r.credit) === 0) + 1;
  const fromServer = serverRowErrors(error);

  // the period the date falls in: undefined = not known, null = no period covers the date
  const period = useMemo(() => {
    const list = periods.data?.rows;
    if (!list || list.length === 0 || !postingDate) return undefined;
    return list.find((p) => p.from.slice(0, 10) <= postingDate && postingDate <= p.to.slice(0, 10)) ?? null;
  }, [periods.data, postingDate]);
  const periodProblem = period === null ? `No posting period covers ${fmtDate(postingDate)}. Add the period under Posting Periods, or choose another date.`
    : period && period.status !== 'Unlocked' ? `Posting period ${period.period} is ${period.status.toLowerCase()}. Choose a date in an unlocked period.`
      : null;

  const why = !postingDate ? 'Choose a posting date.'
    : periodProblem ? periodProblem
      : rowProblems ? 'Fix the rows marked in red.'
        : noAmountRow ? `Row ${noAmountRow} has an account but no amount. Type a debit or a credit, or remove the row.`
          : withAmounts < 2 ? 'Type at least two rows with amounts.'
            : diff !== 0 ? `Out of balance by ${inr(Math.abs(diff), 2)}. Debits must equal credits.`
              : null;

  const [add, busy] = useAction(async () => {
    setError(null);
    const res = await api.post<{ entry: JournalEntryDoc }>('/journal-entries', {
      postingDate, remarks: remarks.trim(), branch: branch || undefined,
      lines: filled.map((r) => ({ account: r.account, debit: parseAmount(r.debit) ?? 0, credit: parseAmount(r.credit) ?? 0, vehicle: r.vehicle || undefined })),
    });
    toast.ok(`Journal Entry ${res.entry.number} added.`);
    navigate(journalEntry(res.entry.number));
  }, (e) => { setError(e); window.scrollTo({ top: 0, behavior: 'smooth' }); });

  if (!session.can('fin', 'Add')) {
    return (
      <>
        <PageHeader title="Journal Entry" crumbs={CRUMBS} />
        <Banner tone="error">Your role ({session.user.role}) may not add journal entries. Ask an administrator for “Add” on Financials.</Banner>
      </>
    );
  }
  if (accounts.error) {
    return (
      <>
        <PageHeader title="Journal Entry" crumbs={CRUMBS} />
        <ErrorBox error={accounts.error} onRetry={accounts.reload} />
      </>
    );
  }
  if (!accounts.data) {
    return (
      <>
        <PageHeader title="Journal Entry" crumbs={CRUMBS} />
        <Loading label="Getting the accounts…" />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Journal Entry" crumbs={CRUMBS} tag={<Tag tone="gray">New</Tag>} />

      {error && (
        <ErrorBox title="Could not add the Journal Entry."
          error={Object.keys(fromServer).length ? 'Fix the rows marked in red, then press Add again. Nothing was saved.' : `${error.message}${/[.!?]$/.test(error.message) ? '' : '.'} Nothing was saved.`} />
      )}
      {active.length === 0 && (
        <Banner tone="warn" action={<Link className="btn2" to={PATHS.GLAccounts}>Chart of Accounts</Link>}>
          There are no active accounts to post to yet. Add them in the Chart of Accounts first.
        </Banner>
      )}

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
        <FieldGrid style={{ flex: '1 1 400px', gridTemplateColumns: '160px minmax(0,1fr)', gap: '12px 14px', alignItems: 'start' }}>
          <label htmlFor="je-date" style={{ ...fieldLabel, paddingTop: 8 }}>Posting Date</label>
          <div>
            <input id="je-date" className="in" type="date" style={{ height: 32, width: 180 }} value={postingDate} aria-invalid={!postingDate || periodProblem ? true : undefined}
              onChange={(e) => { setError(null); setPostingDate(e.target.value); }} />
            {periodProblem ? <div className="field-err">{periodProblem}</div>
              : period ? <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>Posting period {period.period} · {period.status}</div> : null}
          </div>
          <label htmlFor="je-branch" style={{ ...fieldLabel, paddingTop: 8 }}>Branch</label>
          {session.branchLocked ? <span style={{ paddingTop: 8 }}>{session.user.branch}</span> : (
            <div>
              <select id="je-branch" className="in" style={{ height: 32, width: 220 }} value={branch} onChange={(e) => { setError(null); setBranch(e.target.value); }}>
                <option value="">No branch</option>
                {session.meta.branches.map((b) => <option key={b.code} value={b.name}>{b.name}</option>)}
              </select>
              {!branch && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>An entry without a branch shows only when the top bar is on All branches.</div>}
            </div>
          )}
        </FieldGrid>
        <FieldGrid style={{ flex: '1 1 400px', gridTemplateColumns: '160px minmax(0,1fr)', gap: '12px 14px', alignItems: 'start' }}>
          <label htmlFor="je-remarks" style={{ ...fieldLabel, paddingTop: 8 }}>Remarks</label>
          <div>
            <textarea id="je-remarks" className="in" rows={3} style={{ height: 'auto', resize: 'vertical' }} maxLength={250} placeholder="What this entry is for, like: Salaries for November"
              value={remarks} onChange={(e) => { setError(null); setRemarks(e.target.value); }} />
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>Shown in the list of journal entries and in the audit trail.</div>
          </div>
        </FieldGrid>
      </section>

      <section className="card" style={{ overflow: 'visible' }}>
        <CardHead title="Lines" note="Debit must equal credit" />
        <table style={{ fontSize: 13 }}>
          <thead>
            <tr><th scope="col">#</th><th scope="col">G/L account</th><th scope="col">Name</th><th scope="col">Vehicle</th><th scope="col" className="r">Debit (₹)</th><th scope="col" className="r">Credit (₹)</th><th aria-label="Remove" /></tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const num = i + 1;
              const empty = !isFilled(r);
              const mine = empty ? {} : checkRow(r);
              const sent = empty ? {} : fromServer[String(filled.indexOf(r) + 1)] ?? {};
              const errs: RowErrors = { ...sent, ...mine };
              const other = Object.entries(sent).filter(([k]) => !['account', 'debit', 'credit'].includes(k)).map(([, v]) => v).join(' ');
              const bad = Object.keys(errs).length > 0;
              return (
                <tr key={r.key} style={bad ? { background: '#FEF2F2' } : undefined}>
                  <td style={{ ...top, paddingTop: 18, ...(empty ? { color: 'var(--faint)' } : {}) }}>{num}</td>
                  <td style={top}>
                    <Picker value={r.account} options={accountOptions} onPick={(v) => setRow(r.key, { account: v })} placeholder="Code or name" ariaLabel={`Row ${num} account`}
                      width={150} height={34} invalid={!!errs.account} />
                    {errs.account && <div className="field-err" style={{ maxWidth: 150 }}>{errs.account}</div>}
                    {other && <div className="field-err" style={{ maxWidth: 150 }}>{other}</div>}
                  </td>
                  <td style={{ ...top, paddingTop: 18, whiteSpace: 'normal', minWidth: 120 }}>
                    {r.account ? <b>{accountName.get(r.account) ?? '–'}</b>
                      : <span style={{ color: 'var(--faint)' }}>{i === 0 ? 'Type an account code or part of its name.' : ''}</span>}
                  </td>
                  <td style={top}>
                    <select className="in" style={{ ...cell, width: 140 }} aria-label={`Row ${num} vehicle`} value={r.vehicle ?? ''} onChange={(e) => setRow(r.key, { vehicle: e.target.value })}>
                      <option value="">–</option>
                      {(vehicles.data?.rows ?? []).filter((v) => v.active || v.number === r.vehicle).map((v) => <option key={v.number} value={v.number}>{v.number}{v.name ? ` · ${v.name}` : ''}</option>)}
                    </select>
                  </td>
                  <td className="r" style={top}>
                    <input className="in" style={{ ...cell, width: 130, textAlign: 'right' }} inputMode="decimal" placeholder="0.00" value={r.debit} aria-label={`Row ${num} debit`}
                      aria-invalid={errs.debit ? true : undefined} onChange={(e) => setRow(r.key, e.target.value.trim() ? { debit: e.target.value, credit: '' } : { debit: e.target.value })} />
                    {errs.debit && <div className="field-err" style={{ maxWidth: 130, marginLeft: 'auto' }}>{errs.debit}</div>}
                  </td>
                  <td className="r" style={top}>
                    <input className="in" style={{ ...cell, width: 130, textAlign: 'right' }} inputMode="decimal" placeholder="0.00" value={r.credit} aria-label={`Row ${num} credit`}
                      aria-invalid={errs.credit ? true : undefined} onChange={(e) => setRow(r.key, e.target.value.trim() ? { credit: e.target.value, debit: '' } : { credit: e.target.value })} />
                    {errs.credit && <div className="field-err" style={{ maxWidth: 130, marginLeft: 'auto' }}>{errs.credit}</div>}
                  </td>
                  <td style={{ ...top, width: 48 }}>
                    {!empty && <button type="button" className="tb" style={{ width: 34, height: 34 }} aria-label={`Remove row ${num}`} title="Remove this row" onClick={() => removeRow(r.key)}>✕</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr style={{ fontWeight: 700, background: 'var(--th-bg)' }}>
              <td></td><td></td><td>Total</td><td></td><td className="r">{amount(debit, 2)}</td><td className="r">{amount(credit, 2)}</td><td></td>
            </tr>
          </tfoot>
        </table>
        <div style={{ padding: '10px 20px', fontSize: 12, color: 'var(--muted)' }}>
          A new empty row appears as you fill the last one. Typing a debit clears the credit of that row, and the other way round.
        </div>
      </section>

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px', alignItems: 'center' }}>
        <div style={{ flex: '1 1 400px', fontSize: 14, color: 'var(--text-2)', lineHeight: 1.6 }}>
          {withAmounts === 0 ? (
            <div role="status" style={{ background: 'var(--line-soft)', borderRadius: 8, padding: '10px 12px', fontWeight: 600, display: 'inline-block' }}>
              Nothing typed yet. Give each row an account and a debit or a credit.
            </div>
          ) : diff !== 0 ? (
            <div role="status" style={{ background: '#FEF2F2', color: 'var(--danger-ink)', borderRadius: 8, padding: '10px 12px', fontWeight: 600, display: 'inline-block' }}>
              Out of balance by {inr(Math.abs(diff), 2)}: {diff > 0 ? 'the debit side is more. Add it as a credit.' : 'the credit side is more. Add it as a debit.'}
            </div>
          ) : (
            <div role="status" style={{ background: '#E4F5E9', color: '#166534', borderRadius: 8, padding: '10px 12px', fontWeight: 600, display: 'inline-block' }}>
              Balanced: debit {inr(debit, 2)} = credit {inr(credit, 2)}
            </div>
          )}
        </div>
        <div style={{ flex: '1 1 320px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14 }}>
          <div style={sumRow}><span style={{ color: 'var(--label)' }}>Total debit</span><span>{inr(debit, 2)}</span></div>
          <div style={sumRow}><span style={{ color: 'var(--label)' }}>Total credit</span><span>{inr(credit, 2)}</span></div>
          <div style={{ ...sumRow, fontWeight: 700, borderTop: '1px solid var(--line)', paddingTop: 8, color: diff !== 0 ? 'var(--danger-ink)' : '#166534' }}>
            <span>Out of balance by</span><span>{inr(Math.abs(diff), 2)}</span>
          </div>
        </div>
      </section>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" className="btn" disabled={busy || !!why} onClick={() => void add()}>{busy ? 'Adding…' : 'Add'}</button>
          <Link className="btn2" to={PATHS.JournalEntries}>Cancel</Link>
        </div>
        <div style={{ fontSize: 13, color: 'var(--muted)', flex: '1 1 320px', textAlign: 'right' }}>
          {why ?? 'Ready to add. The account balances change as soon as it is added, and it cannot be changed afterwards.'}
        </div>
      </div>
    </>
  );
}
