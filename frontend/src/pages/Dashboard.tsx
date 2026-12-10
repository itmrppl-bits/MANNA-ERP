import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { query } from '../api';
import { DocLink } from '../components/banking-live';
import { EmptyState, ErrorBox, Kpi, Loading, PageHeader, Segmented, Spinner, StatusTag, TableBox } from '../components/ui';
import { docList, docNew } from '../docs';
import { addDaysYmd, fmtDateTime, inr, todayYmd } from '../format';
import { useApi } from '../hooks';
import { PATHS, rtInvoice } from '../paths';
import { useSession } from '../session';

type Period = '30' | '90' | '365';

const PERIODS: [Period, string][] = [['30', 'Last 30 days'], ['90', '90 days'], ['365', '12 months']];
const PERIOD_WORDS: Record<Period, string> = { '30': 'the last 30 days', '90': 'the last 90 days', '365': 'the last 12 months' };

interface LatestDoc {
  docType: string; docNum: number; label: string; customer: string; branch: string; total: number;
  status: string; approval: string; retreadNo?: string; overdue: boolean;
}

interface DashboardData {
  period: number; asOf: string; approvalsWaiting: number; tyresInShop: number;
  kpis: {
    orders: { total: number; count: number; open: number };
    invoiced: { total: number; count: number };
    collected: { total: number; pct: number };
    receivables: { total: number; overdue: number };
  };
  months: { month: string; total: number }[];
  topCustomers: { code: string; name: string; total: number }[];
  latest: LatestDoc[];
}

/** ₹13,08,620 → "13.1" (lakh) */
const lakh = (n: number) => (n / 100000).toFixed(1);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default function Dashboard() {
  const session = useSession();
  const [period, setPeriod] = useState<Period>('30');
  const [monthsAsTable, setMonthsAsTable] = useState(false);
  const [topsAsTable, setTopsAsTable] = useState(false);

  const dash = useApi<DashboardData>(`/dashboard${query({ period })}`);
  // keep the last answer on screen (dimmed) while another period or branch is being read
  const [shown, setShown] = useState<DashboardData>();
  useEffect(() => { if (dash.data) setShown(dash.data); }, [dash.data]);
  const data = dash.data ?? (dash.error ? undefined : shown);
  const stale = !dash.data && !!data;

  const seeApprovals = session.can('appr', 'View');
  const seeTyres = session.can('rt', 'View');
  const waiting = data ? data.approvalsWaiting : session.approvalsWaiting;
  const since = addDaysYmd(todayYmd(), -Number(period));

  const quick: { label: string; to: string; show: boolean }[] = [
    { label: '+ Sales Order', to: docNew('salesOrder'), show: session.can('so', 'Add') },
    { label: '+ A/R Invoice', to: docNew('arInvoice'), show: session.can('inv', 'Add') },
    { label: '+ Payment', to: PATHS.Payment, show: session.can('pay', 'Add') },
    { label: 'Customers', to: PATHS.Customers, show: session.can('cust', 'View') },
    { label: 'Stock', to: PATHS.Stock, show: session.can('stock', 'View') },
    { label: 'Aging', to: PATHS.ReportsAging, show: session.can('rep', 'View') },
  ].filter((l) => l.show);

  return (
    <>
      <PageHeader
        title="Dashboard"
        crumbs={[{ label: 'Home' }, { label: 'Dashboard' }]}
        actions={<Segmented label="Period" value={period} onChange={setPeriod} options={PERIODS} />}
      />

      <section style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16, background: 'var(--accent-soft)', border: '1px solid var(--accent-soft-edge)', borderRadius: 12, padding: '18px 22px' }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 700 }}>Welcome back, {session.user.name}</div>
          <div style={{ fontSize: 14, color: 'var(--text-2)', marginTop: 4 }}>
            {session.meta.company.name} · {session.branch}
            {seeApprovals && <> · {waiting > 0 ? <b>{plural(waiting, 'approval')} waiting</b> : 'No approvals waiting'}</>}
            {data && <> · Figures read {fmtDateTime(data.asOf)}</>}
          </div>
        </div>
        {seeApprovals && waiting > 0 && <Link className="btn" to={PATHS.Approvals}>Open approvals</Link>}
      </section>

      {dash.error && <ErrorBox title="Could not read the dashboard." error={dash.error} onRetry={dash.error.status === 403 ? undefined : dash.reload} />}
      {!data && !dash.error && <Loading label="Loading the dashboard…" rows={4} />}

      {data && (
        <>
          {stale && <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, color: 'var(--text-2)' }}><Spinner />Reading the figures again…</div>}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 22, opacity: stale ? 0.55 : 1 }} aria-busy={stale}>
            <section aria-label={`Key numbers, ${PERIOD_WORDS[period]}`} style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
              <Kpi label="Sales orders" value={inr(data.kpis.orders.total)}
                note={`${plural(data.kpis.orders.count, 'order')} · ${data.kpis.orders.open} open`}
                to={session.can('so', 'View') ? `${docList('salesOrder')}${query({ status: 'all', from: since })}` : undefined} />
              <Kpi label="Invoiced" value={inr(data.kpis.invoiced.total)}
                note={plural(data.kpis.invoiced.count, 'invoice')}
                to={session.can('inv', 'View') ? `${docList('arInvoice')}${query({ status: 'all', from: since })}` : undefined} />
              <Kpi label="Collected" value={inr(data.kpis.collected.total)}
                note={data.kpis.invoiced.total > 0 ? `${data.kpis.collected.pct}% of invoiced` : 'Nothing invoiced in this period'}
                noteColor={data.kpis.invoiced.total > 0 ? 'var(--link)' : undefined}
                to={session.can('pay', 'View') ? `${PATHS.Payments}${query({ from: since })}` : undefined} />
              <Kpi label="Receivables" value={inr(data.kpis.receivables.total)}
                note={data.kpis.receivables.overdue > 0 ? `${inr(data.kpis.receivables.overdue)} overdue` : 'Nothing overdue'}
                noteColor={data.kpis.receivables.overdue > 0 ? 'var(--danger-ink)' : undefined}
                to={session.can('rep', 'View') ? PATHS.ReportsAging : undefined} />
            </section>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'stretch' }}>
              <section className="card" style={{ flex: '3 1 520px', minWidth: 0, padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <h2 style={{ margin: 0, fontSize: 16 }}>Invoiced by month (₹ lakh)</h2>
                  <button type="button" className="btn2 no-print" style={{ height: 32, fontSize: 13 }} aria-pressed={monthsAsTable} onClick={() => setMonthsAsTable(!monthsAsTable)}>{monthsAsTable ? 'Chart' : 'Table'}</button>
                </div>
                <MonthsChart months={data.months} asTable={monthsAsTable} />
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>The last six months, whatever period is chosen above.</div>
              </section>

              <section className="card" style={{ flex: '2 1 360px', minWidth: 0, padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <h2 style={{ margin: 0, fontSize: 16 }}>Top customers</h2>
                  {data.topCustomers.length > 0 && <button type="button" className="btn2 no-print" style={{ height: 32, fontSize: 13 }} aria-pressed={topsAsTable} onClick={() => setTopsAsTable(!topsAsTable)}>{topsAsTable ? 'Chart' : 'Table'}</button>}
                </div>
                <TopCustomers rows={data.topCustomers} asTable={topsAsTable} periodWords={PERIOD_WORDS[period]} />
              </section>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'flex-start' }}>
              <section className="card" style={{ flex: '3 1 520px', minWidth: 0, overflow: 'hidden' }}>
                <div style={{ padding: '16px 20px' }}><h2 style={{ margin: 0, fontSize: 16 }}>Latest documents</h2></div>
                {data.latest.length === 0 ? (
                  <EmptyState title="No documents yet" text={`No sales orders or invoices have been added${session.branch !== 'All branches' ? ` for ${session.branch}` : ''}.`} />
                ) : (
                  <TableBox>
                    <table>
                      <thead><tr><th>Document</th><th>Customer</th><th>Branch</th><th className="r">Total</th><th>Status</th></tr></thead>
                      <tbody>
                        {data.latest.map((d) => (
                          <tr key={`${d.docType}-${d.docNum}`}>
                            <td>
                              <DocLink docType={d.docType} docNum={d.docNum} style={{ fontWeight: 600 }}>{d.label}</DocLink>
                              {d.retreadNo && (
                                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                                  {session.can('rt', 'View') ? <Link to={rtInvoice(d.retreadNo)} style={{ color: 'var(--muted)' }}>{d.retreadNo}</Link> : d.retreadNo}
                                </div>
                              )}
                            </td>
                            <td>{d.customer}</td><td>{d.branch}</td><td className="r">{inr(d.total)}</td>
                            <td><StatusTag k={d.overdue ? 'overdue' : d.status} approval={d.approval} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </TableBox>
                )}
              </section>

              {(seeTyres || quick.length > 0) && (
                <div style={{ flex: '2 1 360px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 22 }}>
                  {seeTyres && (
                    <div style={{ display: 'flex' }}>
                      <Kpi label="Tyres in the shop" value={String(data.tyresInShop)}
                        note={data.tyresInShop > 0 ? 'On job cards, not delivered yet. Open the production board.' : 'No job cards are open.'}
                        to={PATHS.RTBoard} />
                    </div>
                  )}
                  {quick.length > 0 && (
                    <section className="card no-print" style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <h2 style={{ margin: 0, fontSize: 16 }}>Quick links</h2>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                        {quick.map((l, i) => <Link key={l.to} className={i === 0 ? 'btn' : 'btn2'} to={l.to}>{l.label}</Link>)}
                      </div>
                      <p style={{ margin: 0, fontSize: 12, color: 'var(--muted)' }}>Only the links your role may use are shown.</p>
                    </section>
                  )}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}

/** Bars drawn with plain boxes; the same numbers are one click away as a table. */
function MonthsChart({ months, asTable }: { months: { month: string; total: number }[]; asTable: boolean }) {
  const max = Math.max(0, ...months.map((m) => m.total));
  if (max === 0) return <EmptyState title="Nothing invoiced yet" text="The bars appear when A/R invoices are added." />;

  if (asTable) {
    return (
      <table>
        <thead><tr><th>Month</th><th className="r">Invoiced (₹ lakh)</th><th className="r">Invoiced (₹)</th></tr></thead>
        <tbody>{months.map((m) => <tr key={m.month}><td>{m.month}</td><td className="r">{lakh(m.total)}</td><td className="r">{inr(m.total)}</td></tr>)}</tbody>
      </table>
    );
  }

  const summary = months.map((m) => `${m.month} ${lakh(m.total)}`).join(', ');
  return (
    <>
      <div role="img" aria-label={`Bar chart of invoiced amount by month, in lakh rupees: ${summary}.`}
        style={{ display: 'flex', alignItems: 'flex-end', gap: 18, height: 200, paddingTop: 10, borderBottom: '1px solid var(--line)' }}>
        {months.map((m) => (
          <div key={m.month} title={`${m.month}: ${inr(m.total)}`} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%', gap: 6 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-2)' }}>{lakh(m.total)}</div>
            <div style={{ width: '100%', maxWidth: 56, borderRadius: '6px 6px 0 0', background: 'var(--accent)', border: m.total > 0 ? '1px solid var(--accent-edge)' : 0, height: `${Math.round((m.total / max) * 100)}%` }} />
          </div>
        ))}
      </div>
      <div aria-hidden="true" style={{ display: 'flex', gap: 18 }}>
        {months.map((m) => <div key={m.month} style={{ flex: 1, textAlign: 'center', fontSize: 12, color: 'var(--muted)' }}>{m.month}</div>)}
      </div>
    </>
  );
}

function TopCustomers({ rows, asTable, periodWords }: { rows: { code: string; name: string; total: number }[]; asTable: boolean; periodWords: string }) {
  if (rows.length === 0) return <EmptyState title="No invoices in this period" text={`Nothing was invoiced in ${periodWords}. Choose a longer period.`} />;
  const max = Math.max(...rows.map((c) => c.total));

  if (asTable) {
    return (
      <table>
        <thead><tr><th>Customer</th><th className="r">₹ lakh</th><th className="r">Invoiced (₹)</th></tr></thead>
        <tbody>{rows.map((c) => <tr key={c.code}><td>{c.name}</td><td className="r">{lakh(c.total)}</td><td className="r">{inr(c.total)}</td></tr>)}</tbody>
      </table>
    );
  }

  return (
    <>
      {rows.map((c) => (
        <div key={c.code} title={`${c.name}: ${inr(c.total)}`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, marginBottom: 5 }}>
            <span style={{ fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
            <span style={{ color: 'var(--label)', whiteSpace: 'nowrap' }}>₹{lakh(c.total)} L</span>
          </div>
          <div aria-hidden="true" style={{ height: 10, background: 'var(--line-soft)', borderRadius: 99 }}>
            <div style={{ height: 10, borderRadius: 99, background: 'var(--accent)', width: `${max > 0 ? Math.round((c.total / max) * 100) : 0}%` }} />
          </div>
        </div>
      ))}
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>Invoiced in {periodWords}.</div>
    </>
  );
}
