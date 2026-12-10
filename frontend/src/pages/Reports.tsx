import { Fragment, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { query } from '../api';
import { DocLink, docLabelOf } from '../components/banking-live';
import { Async, Banner, EmptyState, PageHeader, TableBox, Tag, downloadCsv } from '../components/ui';
import { fmtDate, inr, qty, todayYmd, ymd } from '../format';
import { useApi, useDebounced } from '../hooks';
import { PATHS, rtInvoice } from '../paths';
import { useSession } from '../session';

/** /reports/sales and /reports/aging */
export default function Reports() {
  const { view } = useParams();
  if (view === 'sales') return <SalesAnalysis />;
  if (view === 'aging') return <Aging />;
  return <Navigate to={PATHS.Reports} replace />;
}

const crumbs = (title: string) => [{ label: 'Home', to: '/' }, { label: 'Reports' }, { label: title }];
const dash = (n: number) => (n ? inr(n) : '–');

/* ------------------------------------------------------------ Sales Analysis */

type GroupBy = 'customer' | 'item' | 'month' | 'employee';

const GROUPS: [GroupBy, string][] = [['customer', 'Customer'], ['item', 'Item'], ['month', 'Month'], ['employee', 'Sales employee']];

interface SalesRow { key: string; name: string; invoices: number; qty: number | null; uom: string | null; sales: number; grossProfit: number }
interface SalesResponse {
  groupBy: GroupBy; from: string; to: string; rows: SalesRow[];
  total: { invoices: number; sales: number; grossProfit: number };
}

/** 1 April of the financial year we are in. */
function financialYearStart(): string {
  const now = new Date();
  const year = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return `${year}-04-01`;
}

const share = (part: number, whole: number) => (whole > 0 ? `${((part / whole) * 100).toFixed(1)}%` : '–');
const BARS = 8;

function SalesAnalysis() {
  const [by, setBy] = useState<GroupBy>('customer');
  const [from, setFrom] = useState(financialYearStart);
  const [to, setTo] = useState(todayYmd);
  const dFrom = useDebounced(from, 400);
  const dTo = useDebounced(to, 400);
  const wrongWay = !!dFrom && !!dTo && dFrom > dTo;
  const report = useApi<SalesResponse>(wrongWay ? null : `/reports/sales${query({ groupBy: by, from: dFrom, to: dTo })}`);
  const byLabel = GROUPS.find(([id]) => id === by)?.[1] ?? 'Customer';
  const withCode = by === 'customer' || by === 'item';
  const data = report.data;

  function exportCsv() {
    if (!data) return;
    const head = [...(withCode ? ['Code'] : []), byLabel, 'Invoices', ...(by === 'item' ? ['Quantity', 'Unit'] : []), 'Sales before tax', 'Share %', 'Gross profit'];
    const line = (code: string, name: string, invoices: number, q: number | null, uom: string | null, sales: number, gp: number) => [
      ...(withCode ? [code] : []), name, invoices, ...(by === 'item' ? [q, uom] : []), sales,
      data.total.sales > 0 ? ((sales / data.total.sales) * 100).toFixed(1) : '', gp,
    ];
    downloadCsv(`Sales Analysis by ${byLabel.toLowerCase()} ${ymd(data.from)} to ${ymd(data.to)}.csv`, head, [
      ...data.rows.map((r) => line(r.key, r.name, r.invoices, r.qty, r.uom, r.sales, r.grossProfit)),
      line('', 'Total', data.total.invoices, null, null, data.total.sales, data.total.grossProfit),
    ]);
  }

  return (
    <>
      <PageHeader
        title="Sales Analysis"
        crumbs={crumbs('Sales Analysis')}
        actions={<>
          <button className="btn2" type="button" disabled={!data || data.rows.length === 0} onClick={exportCsv}>Export CSV</button>
          <button className="btn2" type="button" onClick={() => window.print()}>Print</button>
        </>}
      />

      <section className="card" style={{ overflow: 'hidden' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 14, padding: '16px 20px', borderBottom: '1px solid var(--line)' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18 }}>Sales Analysis by {byLabel.toLowerCase()}</h2>
            <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>
              A/R invoices, before tax{data && <> · {fmtDate(data.from)} to {fmtDate(data.to)}</>}
            </div>
          </div>
          <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
            <div role="tablist" aria-label="Group by" style={{ display: 'flex', flexWrap: 'wrap', gap: 4, background: 'var(--line-soft)', borderRadius: 10, padding: 4 }}>
              {GROUPS.map(([id, label]) => {
                const on = by === id;
                return (
                  <button key={id} type="button" role="tab" aria-selected={on} onClick={() => setBy(id)}
                    style={{ height: 32, padding: '0 12px', border: 0, borderRadius: 7, font: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'pointer',
                      ...(on ? { background: 'var(--accent)', color: 'var(--on-accent)' } : { background: 'transparent', color: 'var(--text-2)' }) }}>
                    {label}
                  </button>
                );
              })}
            </div>
            <div><label className="lbl" htmlFor="d1">From</label><input id="d1" className="in" type="date" style={{ width: 150, height: 36 }} value={from} max={to || undefined} aria-invalid={wrongWay || undefined} onChange={(e) => setFrom(e.target.value)} /></div>
            <div><label className="lbl" htmlFor="d2">To</label><input id="d2" className="in" type="date" style={{ width: 150, height: 36 }} value={to} min={from || undefined} aria-invalid={wrongWay || undefined} onChange={(e) => setTo(e.target.value)} /></div>
          </div>
        </div>

        {wrongWay ? (
          <div style={{ padding: 16 }}><Banner tone="error">The From date is after the To date. Change one of them to see the report.</Banner></div>
        ) : (
          <Async state={report} label="Loading the sales analysis…" bare rows={5}>
            {(d) => (d.rows.length === 0 ? (
              <EmptyState title="No invoices in these dates" text={`No A/R invoice was posted from ${fmtDate(d.from)} to ${fmtDate(d.to)}. Try earlier dates.`} />
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 0 }}>
                <div style={{ flex: '1 1 320px', minWidth: 0, padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 12, borderRight: '1px solid var(--line-soft)' }}>
                  <SalesBars rows={d.rows} totalSales={d.total.sales} newestFirst={by === 'month'} />
                </div>
                <div style={{ flex: '2 1 520px', minWidth: 0, overflowX: 'auto' }}>
                  <table>
                    <thead>
                      <tr>
                        <th>{byLabel}</th><th className="r">Invoices</th>{by === 'item' && <th className="r">Quantity</th>}
                        <th className="r">Sales before tax</th><th className="r">Share</th><th className="r">Gross profit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.rows.map((r) => (
                        <tr key={r.key}>
                          <td>
                            <div style={{ fontWeight: 600 }}>{r.name}</div>
                            {withCode && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{r.key}</div>}
                          </td>
                          <td className="r">{r.invoices}</td>
                          {by === 'item' && <td className="r">{qty(r.qty)}{r.uom ? ` ${r.uom}` : ''}</td>}
                          <td className="r">{inr(r.sales)}</td>
                          <td className="r">{share(r.sales, d.total.sales)}</td>
                          <td className="r" style={{ color: r.grossProfit < 0 ? '#B91C1C' : '#166534', fontWeight: 600 }}>{inr(r.grossProfit)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr style={{ fontWeight: 700, background: 'var(--th-bg)' }}>
                        <td>Total</td><td className="r">{d.total.invoices}</td>{by === 'item' && <td />}
                        <td className="r">{inr(d.total.sales)}</td><td className="r">100%</td>
                        <td className="r" style={{ color: d.total.grossProfit < 0 ? '#B91C1C' : undefined }}>{inr(d.total.grossProfit)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            ))}
          </Async>
        )}
        {data && by === 'item' && data.rows.length > 0 && (
          <div style={{ padding: '10px 20px', fontSize: 12, color: 'var(--muted)' }}>An invoice with several items is counted once for each item, and once in the total.</div>
        )}
      </section>
    </>
  );
}

/** The biggest rows as bars: each bar is that row's sales against the largest one. */
function SalesBars({ rows, totalSales, newestFirst }: { rows: SalesRow[]; totalSales: number; newestFirst: boolean }) {
  const top = Math.max(0, ...rows.map((r) => r.sales));
  const shown = rows.slice(0, BARS);
  return (
    <>
      {shown.map((r) => (
        <div key={r.key} title={`${r.name}: ${inr(r.sales)}`}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, marginBottom: 5 }}>
            <span style={{ fontWeight: 600, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.name}</span>
            <span style={{ color: 'var(--label)', whiteSpace: 'nowrap' }}>{share(r.sales, totalSales)}</span>
          </div>
          <div aria-hidden="true" style={{ height: 10, background: 'var(--line-soft)', borderRadius: 99 }}>
            <div style={{ height: 10, borderRadius: 99, background: 'var(--accent)', width: `${top > 0 ? Math.max(0, Math.round((r.sales / top) * 100)) : 0}%` }} />
          </div>
        </div>
      ))}
      {rows.length > shown.length && (
        <div style={{ fontSize: 12, color: 'var(--muted)' }}>
          The {newestFirst ? 'newest' : 'top'} {shown.length} of {rows.length}. All of them are in the table.
        </div>
      )}
    </>
  );
}

/* --------------------------------------------------------- Receivables Aging */

type BucketKey = 'notDue' | 'd30' | 'd60' | 'd90' | 'over90';
type AgingBuckets = Record<BucketKey | 'total', number>;

interface AgingInvoice { docType: string; docNum: number; retreadNo?: string; dueDate?: string; balance: number; daysLate: number }
interface AgingRow extends AgingBuckets { code: string; customer: string; invoices: AgingInvoice[]; creditLimit: number }
interface AgingResponse { asOf: string; buckets: AgingBuckets; rows: AgingRow[] }

const BUCKETS: { key: BucketKey; label: string; short: string; bg: string; fg: string }[] = [
  { key: 'notDue', label: 'Not due', short: 'Not due', bg: '#ECFDEE', fg: '#14532D' },
  { key: 'd30', label: '1–30 days', short: '1–30', bg: '#FEF9C3', fg: '#713F12' },
  { key: 'd60', label: '31–60 days', short: '31–60', bg: '#FFEDD5', fg: '#7C2D12' },
  { key: 'd90', label: '61–90 days', short: '61–90', bg: '#FEE2E2', fg: '#7F1D1D' },
  { key: 'over90', label: '90+ days', short: '90+', bg: '#FECACA', fg: '#7F1D1D' },
];

function Aging() {
  const session = useSession();
  const today = todayYmd();
  const [asOf, setAsOf] = useState(today);
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const dAsOf = useDebounced(asOf, 400);
  const report = useApi<AgingResponse>(`/reports/aging${query({ asOf: dAsOf && dAsOf !== today ? dAsOf : '' })}`);
  const data = report.data;

  const toggle = (code: string) => setOpen((old) => {
    const next = new Set(old);
    if (next.has(code)) next.delete(code); else next.add(code);
    return next;
  });
  const allOpen = !!data && data.rows.length > 0 && data.rows.every((r) => open.has(r.code));

  function exportCsv() {
    if (!data) return;
    downloadCsv(`Receivables Aging ${ymd(data.asOf)}.csv`,
      ['Code', 'Customer', ...BUCKETS.map((b) => b.label), 'Total', 'Credit limit'],
      [
        ...data.rows.map((r) => [r.code, r.customer, ...BUCKETS.map((b) => r[b.key]), r.total, r.creditLimit]),
        ['', 'Total', ...BUCKETS.map((b) => data.buckets[b.key]), data.buckets.total, ''],
      ]);
  }

  return (
    <>
      <PageHeader
        title="Receivables Aging"
        crumbs={crumbs('Receivables Aging')}
        actions={<>
          <button className="btn2" type="button" disabled={!data || data.rows.length === 0} onClick={exportCsv}>Export CSV</button>
          <button className="btn2" type="button" onClick={() => window.print()}>Print</button>
        </>}
      />

      <section className="card" style={{ overflow: 'hidden' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 14, padding: '16px 20px', borderBottom: '1px solid var(--line)' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18 }}>Receivables Aging</h2>
            <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>
              Invoices open now, by days past the due date{data && <> · counted to {fmtDate(data.asOf)}</>}{session.branch !== 'All branches' && <> · {session.branch}</>}
            </div>
          </div>
          <div className="no-print">
            <label className="lbl" htmlFor="asat">Count days late to</label>
            <input id="asat" className="in" type="date" style={{ width: 160, height: 36 }} value={asOf} onChange={(e) => setAsOf(e.target.value)} />
          </div>
        </div>

        <Async state={report} label="Loading the aging report…" bare rows={5}>
          {(d) => (d.rows.length === 0 ? (
            <EmptyState title="Nothing to collect" text={`No invoice is open${session.branch !== 'All branches' ? ` for ${session.branch}` : ''}. Every customer has paid in full.`} />
          ) : (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, padding: '16px 20px' }}>
                {BUCKETS.map((b) => (
                  <div key={b.key} style={{ flex: '1 1 150px', background: b.bg, borderRadius: 10, padding: '12px 14px' }}>
                    <div style={{ fontSize: 12, color: b.fg, fontWeight: 600 }}>{b.label}</div>
                    <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>{inr(d.buckets[b.key])}</div>
                  </div>
                ))}
                <div style={{ flex: '1 1 150px', background: 'var(--line-soft)', borderRadius: 10, padding: '12px 14px' }}>
                  <div style={{ fontSize: 12, color: 'var(--text-2)', fontWeight: 600 }}>Total to collect</div>
                  <div style={{ fontSize: 20, fontWeight: 700, marginTop: 4 }}>{inr(d.buckets.total)}</div>
                </div>
              </div>

              <TableBox>
                <table>
                  <thead>
                    <tr>
                      <th>Customer</th>
                      {BUCKETS.map((b) => <th key={b.key} className="r">{b.short}</th>)}
                      <th className="r">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.rows.map((r) => {
                      const isOpen = open.has(r.code);
                      const over = r.creditLimit > 0 && r.total > r.creditLimit;
                      return (
                        <Fragment key={r.code}>
                          <tr className="click" onClick={() => toggle(r.code)}>
                            <td>
                              <button type="button" aria-expanded={isOpen} aria-controls={`inv-${r.code}`}
                                style={{ display: 'flex', alignItems: 'baseline', gap: 8, border: 0, background: 'none', padding: 0, font: 'inherit', fontWeight: 600, color: 'var(--ink)', cursor: 'pointer', textAlign: 'left' }}>
                                <span aria-hidden="true" style={{ color: 'var(--muted)', width: 12 }}>{isOpen ? '▾' : '▸'}</span>
                                <span>{r.customer}</span>
                              </button>
                              <div style={{ fontSize: 12, color: 'var(--muted)', marginLeft: 20 }}>
                                {r.code} · {r.invoices.length} invoice{r.invoices.length === 1 ? '' : 's'}
                                {r.creditLimit > 0 && <> · credit limit {inr(r.creditLimit)}</>}
                                {over && <Tag tone="red" style={{ marginLeft: 8, padding: '1px 8px', fontSize: 11 }}>Over limit</Tag>}
                              </div>
                            </td>
                            {BUCKETS.map((b) => (
                              <td key={b.key} className="r" style={b.key === 'over90' && r[b.key] > 0 ? { color: 'var(--danger-ink)', fontWeight: 600 } : undefined}>{dash(r[b.key])}</td>
                            ))}
                            <td className="r" style={{ fontWeight: 700 }}>{inr(r.total)}</td>
                          </tr>
                          {isOpen && (
                            <tr id={`inv-${r.code}`}>
                              <td colSpan={BUCKETS.length + 2} style={{ background: 'var(--th-bg)', padding: '10px 14px 14px 34px' }}>
                                <table aria-label={`Open invoices of ${r.customer}`} style={{ background: '#fff', border: '1px solid var(--line)', maxWidth: 760 }}>
                                  <thead><tr><th>Invoice</th><th>Due date</th><th className="r">Days late</th><th className="r">Balance due</th></tr></thead>
                                  <tbody>
                                    {r.invoices.map((v) => (
                                      <tr key={`${v.docType}-${v.docNum}`}>
                                        <td>
                                          <DocLink docType={v.docType} docNum={v.docNum} style={{ fontWeight: 600 }}>{docLabelOf(v.docType, v.docNum)}</DocLink>
                                          {v.retreadNo && (
                                            <span style={{ fontSize: 12, color: 'var(--muted)', marginLeft: 8 }}>
                                              {session.can('rt', 'View') ? <Link to={rtInvoice(v.retreadNo)} style={{ color: 'var(--muted)' }}>{v.retreadNo}</Link> : v.retreadNo}
                                            </span>
                                          )}
                                        </td>
                                        <td>{fmtDate(v.dueDate)}</td>
                                        <td className="r" style={v.daysLate > 0 ? { color: 'var(--danger-ink)', fontWeight: 600 } : undefined}>{v.daysLate > 0 ? v.daysLate : 'Not due'}</td>
                                        <td className="r">{inr(v.balance)}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr style={{ fontWeight: 700, background: 'var(--th-bg)' }}>
                      <td>Total</td>
                      {BUCKETS.map((b) => <td key={b.key} className="r">{dash(d.buckets[b.key])}</td>)}
                      <td className="r">{inr(d.buckets.total)}</td>
                    </tr>
                  </tfoot>
                </table>
              </TableBox>

              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '10px 20px', fontSize: 12, color: 'var(--muted)' }}>
                <span>{d.rows.length} customer{d.rows.length === 1 ? '' : 's'} with open invoices. Click a customer to see the invoices.</span>
                <button type="button" className="link-btn no-print" style={{ fontSize: 12 }}
                  onClick={() => setOpen(allOpen ? new Set() : new Set(d.rows.map((r) => r.code)))}>
                  {allOpen ? 'Close all' : 'Open all'}
                </button>
              </div>
            </>
          ))}
        </Async>
      </section>
    </>
  );
}
