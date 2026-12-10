import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { query } from '../api';
import { Async, EmptyState, PageHeader, StatusTabs, TableBox, Tag, downloadCsv } from '../components/ui';
import { Check, PARTNER_TYPE, mono, type Partner, type PartnerType } from '../components/master-live';
import { inr } from '../format';
import { useApi, useDebounced } from '../hooks';
import { PATHS, businessPartner } from '../paths';
import { useSession } from '../session';

type TabId = 'all' | PartnerType;
const TAB_IDS: TabId[] = ['all', 'customer', 'vendor', 'lead'];

/** Customers owe us (shown as it is); we owe vendors (shown with –); a lead has no balance. */
function balanceText(p: Partner): string {
  if (p.type === 'lead') return '–';
  const b = p.balance ?? 0;
  if (p.type === 'vendor') return b > 0 ? `– ${inr(b)}` : inr(Math.abs(b));
  return b < 0 ? `– ${inr(Math.abs(b))}` : inr(b);
}

/** Customers, vendors and leads in one list. */
export default function BusinessPartners() {
  const session = useSession();
  const [params, setParams] = useSearchParams();
  const wanted = params.get('type') as TabId | null;
  const tab: TabId = wanted && TAB_IDS.includes(wanted) ? wanted : 'all';
  const [search, setSearch] = useState(params.get('q') || '');
  const [inactive, setInactive] = useState(false);
  const q = useDebounced(search.trim());

  // one read for every type, so the tabs can show how many there are of each
  const list = useApi<{ rows: Partner[] }>(`/business-partners${query({ q, active: inactive ? '' : 'true' })}`);
  const all = list.data?.rows;
  const count = (id: TabId) => (all ? all.filter((p) => id === 'all' || p.type === id).length : undefined);

  const setTab = (id: TabId) => {
    const next = new URLSearchParams(params);
    if (id === 'all') next.delete('type'); else next.set('type', id);
    setParams(next, { replace: true });
  };

  const rowsOf = (rows: Partner[]) => rows.filter((p) => tab === 'all' || p.type === tab);

  const exportCsv = () => {
    if (!all) return;
    downloadCsv('Business Partners.csv',
      ['Code', 'Name', 'Type', 'Group', 'Branch', 'State', 'GSTIN', 'Phone', 'E-mail', 'Payment terms', 'Credit limit', 'Balance', 'Status'],
      rowsOf(all).map((p) => [p.code, p.name, PARTNER_TYPE[p.type].label, p.group, p.branch, p.state, p.gstin, p.phone, p.email, p.paymentTerms, p.creditLimit, p.balance, p.active ? 'Active' : 'Inactive']));
  };

  return (
    <>
      <PageHeader
        title="Business Partners"
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Master Data' }, { label: 'Business Partners' }]}
        actions={<>
          <button className="btn2" type="button" onClick={exportCsv} disabled={!all || rowsOf(all).length === 0}>Export CSV</button>
          <button className="btn2" type="button" onClick={() => window.print()}>Print</button>
          {session.can('cust', 'Add') && <Link className="btn" to={PATHS.BusinessPartner}>+ Add Business Partner</Link>}
        </>}
      />

      <section className="card" style={{ overflow: 'hidden' }}>
        <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 14, padding: '14px 20px', borderBottom: '1px solid var(--line)', alignItems: 'flex-end', justifyContent: 'space-between' }}>
          <StatusTabs label="Type" value={tab} onChange={setTab}
            tabs={[
              { id: 'all', label: 'All', count: count('all') },
              { id: 'customer', label: 'Customers', count: count('customer') },
              { id: 'vendor', label: 'Vendors', count: count('vendor') },
              { id: 'lead', label: 'Leads', count: count('lead') },
            ]} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
            <div><label className="lbl" htmlFor="bp-q">Search</label><input id="bp-q" className="in" style={{ width: 240 }} placeholder="Code, name, GSTIN or phone" value={search} onChange={(e) => setSearch(e.target.value)} /></div>
            <Check checked={inactive} onChange={setInactive}>Show inactive</Check>
          </div>
        </div>

        <Async state={list} label="Loading business partners…" bare rows={6}>
          {(data) => {
            const rows = rowsOf(data.rows);
            if (rows.length === 0) {
              const narrowed = !!q || tab !== 'all';
              return (
                <EmptyState
                  title="No business partners here"
                  text={narrowed ? 'No business partners match. Clear the search or pick All.'
                    : `No business partners have been added yet${session.branch !== 'All branches' ? ` for ${session.branch}` : ''}.${inactive ? '' : ' Tick “Show inactive” to see the ones switched off.'}`}
                  action={narrowed ? <button type="button" className="btn2" onClick={() => { setSearch(''); setTab('all'); }}>Show all</button>
                    : session.can('cust', 'Add') ? <Link className="btn" to={PATHS.BusinessPartner}>+ Add Business Partner</Link> : undefined}
                />
              );
            }
            return (
              <TableBox>
                <table>
                  <thead><tr><th>Code</th><th>Name</th><th>Type</th><th>Group</th><th>State</th><th>GSTIN</th><th>Phone</th><th className="r">Balance</th><th>Status</th></tr></thead>
                  <tbody>
                    {rows.map((p) => (
                      <tr key={p.code}>
                        <td style={mono}>{p.code}</td>
                        <td><Link to={businessPartner(p.code)} style={{ fontWeight: 600 }}>{p.name}</Link></td>
                        <td><Tag tone={PARTNER_TYPE[p.type].tone}>{PARTNER_TYPE[p.type].label}</Tag></td>
                        <td>{p.group || '–'}</td>
                        <td>{p.state || '–'}</td>
                        <td style={mono}>{p.gstin || '–'}</td>
                        <td>{p.phone || '–'}</td>
                        <td className="r">{balanceText(p)}</td>
                        <td style={p.active ? { color: '#166534', fontWeight: 600 } : { color: 'var(--muted)' }}>{p.active ? 'Active' : 'Inactive'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableBox>
            );
          }}
        </Async>

        <div style={{ padding: '10px 20px', fontSize: 12, color: 'var(--muted)' }}>Customer balance is what they owe you. Vendor balance (shown with –) is what you owe them.</div>
      </section>
    </>
  );
}
