import { useState, type CSSProperties } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Async, EmptyState, PageHeader, TableBox, Tag, downloadCsv } from '../components/ui';
import { Check, mono } from '../components/master-live';
import { docNew, docView } from '../docs';
import { inr } from '../format';
import { useApi } from '../hooks';
import { PATHS, businessPartner, rtInvoice } from '../paths';
import { useSession } from '../session';

interface CustomerDoc { docType: string; docNum: number; retreadNo?: string; label: string; amount: number }
interface Customer {
  code: string; name: string; group?: string; state?: string; branch?: string; salesEmployee?: string; priceList?: string; terms?: string;
  creditLimit: number; balance: number; openOrders: number; active: boolean; phone?: string; gstin?: string; shipTo?: string; docs: CustomerDoc[];
}

const sumRow: CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 16 };

/** How far a customer is from the credit limit. A limit of 0 means there is none. */
function credit(c: Customer) {
  const limit = c.creditLimit || 0;
  const used = (c.balance || 0) + (c.openOrders || 0);
  const diff = limit - used;
  const over = limit > 0 && diff < 0;
  return {
    limit, over, hasLimit: limit > 0,
    short: limit <= 0 ? 'No limit' : over ? `+${inr(-diff)} over` : `${inr(diff)} left`,
    long: limit <= 0 ? 'No credit limit is set for this customer' : over ? `${inr(-diff)} over the credit limit` : `${inr(diff)} left before the credit limit`,
    color: limit <= 0 ? 'var(--muted)' : over ? '#991B1B' : '#166534',
    usePct: limit > 0 ? Math.min(100, Math.max(0, Math.round((used / limit) * 100))) : 0,
    bar: over ? 'var(--danger)' : 'var(--accent)',
  };
}

/** Each customer with the credit limit, the balance, the open orders and the documents behind them. */
export default function Customers() {
  const session = useSession();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('All');
  const [overOnly, setOverOnly] = useState(false);
  // every customer comes in one read, so the search box filters on the screen without reading again
  const list = useApi<{ rows: Customer[] }>('/customers');
  const q = search.trim().toLowerCase();
  const wanted = params.get('customer') || '';

  const pick = (code: string) => {
    const next = new URLSearchParams(params);
    next.set('customer', code);
    setParams(next, { replace: true });
  };

  const groups = [...new Set((list.data?.rows ?? []).map((c) => c.group ?? '').filter(Boolean))].sort();
  // a group picked for one branch may not exist in the next one
  const inGroup = groups.includes(group) ? group : 'All';
  const filterRows = (rows: Customer[]) => rows.filter((c) => (inGroup === 'All' || c.group === inGroup) && (!overOnly || credit(c).over)
    && (!q || c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)));

  const exportCsv = () => {
    if (!list.data) return;
    downloadCsv('Customers.csv',
      ['Code', 'Customer', 'Group', 'State', 'Branch', 'Sales employee', 'Price list', 'Payment terms', 'Credit limit', 'Balance', 'Open orders', 'Left before the limit', 'Status'],
      filterRows(list.data.rows).map((c) => [c.code, c.name, c.group, c.state, c.branch, c.salesEmployee, c.priceList, c.terms, c.creditLimit, c.balance, c.openOrders,
        c.creditLimit > 0 ? c.creditLimit - c.balance - c.openOrders : '', c.active ? 'Active' : 'Inactive']));
  };

  return (
    <>
      <PageHeader
        title="Customers"
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Master Data' }, { label: 'Customers' }]}
        actions={<>
          <button className="btn2" type="button" onClick={exportCsv} disabled={!list.data || filterRows(list.data.rows).length === 0}>Export CSV</button>
          <button className="btn2" type="button" onClick={() => window.print()}>Print</button>
        </>}
      />

      <Async state={list} label="Loading customers…" rows={6}>
        {(data) => {
          const rows = filterRows(data.rows);
          const s = rows.find((c) => c.code === wanted) ?? rows[0];
          const sc = s ? credit(s) : null;
          return (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'flex-start' }}>
              <section className="card" style={{ flex: '3 1 560px', minWidth: 0, overflow: 'hidden' }}>
                <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 14, padding: '14px 20px', borderBottom: '1px solid var(--line)', alignItems: 'flex-end' }}>
                  <div style={{ flex: '2 1 200px' }}><label className="lbl" htmlFor="cu-q">Search</label><input id="cu-q" className="in" placeholder="Code or name" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
                  <div style={{ flex: '1 1 160px' }}>
                    <label className="lbl" htmlFor="cu-g">Group</label>
                    <select id="cu-g" className="in" value={inGroup} onChange={(e) => setGroup(e.target.value)}>
                      <option value="All">All groups</option>
                      {groups.map((g) => <option key={g} value={g}>{g}</option>)}
                    </select>
                  </div>
                  <Check checked={overOnly} onChange={setOverOnly}>Over credit limit</Check>
                </div>
                {rows.length === 0 ? (
                  <EmptyState
                    title="No customers here"
                    text={q || inGroup !== 'All' || overOnly ? 'No customers match these filters.' : `No customers have been added yet${session.branch !== 'All branches' ? ` for ${session.branch}` : ''}. Add them under Business Partners.`}
                    action={q || inGroup !== 'All' || overOnly
                      ? <button type="button" className="btn2" onClick={() => { setSearch(''); setGroup('All'); setOverOnly(false); }}>Clear the filters</button>
                      : session.can('cust', 'Add') ? <Link className="btn" to={PATHS.BusinessPartner}>+ Add Business Partner</Link> : undefined}
                  />
                ) : (
                  <TableBox>
                    <table>
                      <thead><tr><th>Customer</th><th>Group</th><th>State</th><th className="r">Balance</th><th className="r">Credit limit</th><th className="r">Over / under</th></tr></thead>
                      <tbody>
                        {rows.map((c) => {
                          const cr = credit(c);
                          return (
                            <tr key={c.code} style={s && c.code === s.code ? { background: 'var(--accent-soft)' } : undefined}>
                              <td>
                                <button type="button" onClick={() => pick(c.code)} aria-pressed={!!s && c.code === s.code}
                                  style={{ border: 0, background: 'none', padding: 0, font: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
                                  <div style={{ fontWeight: 600, color: 'var(--link)' }}>{c.name}</div>
                                  <div style={{ fontSize: 12, color: 'var(--muted)' }}>{c.code}{c.active ? '' : ' · inactive'}</div>
                                </button>
                              </td>
                              <td>{c.group || '–'}</td>
                              <td>{c.state || '–'}</td>
                              <td className="r">{inr(c.balance)}</td>
                              <td className="r">{cr.hasLimit ? inr(cr.limit) : 'No limit'}</td>
                              <td className="r" style={{ color: cr.color }}>{cr.hasLimit ? cr.short : '–'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </TableBox>
                )}
              </section>

              {s && sc && (
                <section className="card" aria-label={`Customer ${s.name}`} style={{ flex: '2 1 380px', minWidth: 0, padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <div>
                    <div style={{ fontSize: 13, color: 'var(--muted)' }}>{s.code}{s.group ? ` · ${s.group}` : ''}</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                      <h2 style={{ margin: '2px 0 0', fontSize: 22 }}>{s.name}</h2>
                      {!s.active && <Tag tone="gray">Inactive</Tag>}
                    </div>
                  </div>
                  <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    {s.active && session.can('so', 'Add') && <Link className="btn" to={`${docNew('salesOrder')}?bp=${encodeURIComponent(s.code)}`}>+ Sales Order</Link>}
                    {s.active && session.can('pay', 'Add') && <Link className="btn2" to={`${PATHS.Payment}?bp=${encodeURIComponent(s.code)}`}>+ Incoming Payment</Link>}
                    <Link className="btn2" to={businessPartner(s.code)}>{session.can('cust', 'Update') ? 'Open / change' : 'Open'}</Link>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: '12px 20px', fontSize: 14 }}>
                    <div><div className="lbl">State</div>{s.state || '–'}</div>
                    <div><div className="lbl">Sales employee</div>{s.salesEmployee || '–'}</div>
                    <div><div className="lbl">Price list</div>{s.priceList || '–'}</div>
                    <div><div className="lbl">Payment terms</div>{s.terms || '–'}</div>
                    <div><div className="lbl">Phone</div>{s.phone || '–'}</div>
                    <div><div className="lbl">GSTIN</div><span style={mono}>{s.gstin || '–'}</span></div>
                  </div>
                  <div style={{ background: 'var(--th-bg)', border: '1px solid var(--line)', borderRadius: 10, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14 }}>
                    <div style={sumRow}><span style={{ color: 'var(--label)' }}>Credit limit</span><b>{sc.hasLimit ? inr(sc.limit) : 'No limit'}</b></div>
                    <div style={sumRow}><span style={{ color: 'var(--label)' }}>Balance</span><span>{inr(s.balance)}</span></div>
                    <div style={sumRow}><span style={{ color: 'var(--label)' }}>Open orders</span><span>{inr(s.openOrders)}</span></div>
                    {sc.hasLimit && (
                      <div role="img" aria-label={`${sc.usePct}% of the credit limit used`} style={{ height: 10, background: 'var(--line)', borderRadius: 99, overflow: 'hidden', marginTop: 4 }}>
                        <div style={{ height: 10, width: `${sc.usePct}%`, background: sc.bar }} />
                      </div>
                    )}
                    <div style={{ fontWeight: 700, color: sc.color }}>{sc.long}</div>
                  </div>
                  <div>
                    <div className="lbl">Open documents</div>
                    {s.docs.map((d) => (
                      <div key={`${d.docType}:${d.docNum}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 14, padding: '8px 0', borderBottom: '1px solid var(--line-soft)' }}>
                        <span>
                          <Link to={docView(d.docType, d.docNum)}>{d.label}</Link>
                          {d.retreadNo && <> · <Link to={rtInvoice(d.retreadNo)} style={{ color: 'var(--muted)', fontSize: 13 }}>{d.retreadNo}</Link></>}
                        </span>
                        <span style={{ color: 'var(--label)' }}>{inr(d.amount)}</span>
                      </div>
                    ))}
                    {s.docs.length === 0 && <div style={{ fontSize: 14, color: 'var(--muted)', padding: '8px 0' }}>No open orders or invoices.</div>}
                  </div>
                </section>
              )}
            </div>
          );
        }}
      </Async>
    </>
  );
}
