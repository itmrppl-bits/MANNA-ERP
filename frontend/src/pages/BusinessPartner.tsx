import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { Banner, ConfirmBar, ErrorBox, Field, FieldGrid, Loading, PageHeader, TableBox, Tabs, Tag, fieldLabel, useToast } from '../components/ui';
import { Check, GST_STATES, PARTNER_TYPE, checkGstin, fieldErr, mono, parseAmount, type Partner, type PartnerType } from '../components/master-live';
import { docList } from '../docs';
import { inr, inr2 } from '../format';
import { useAction, useApi } from '../hooks';
import { PATHS, businessPartner } from '../paths';
import { useSession } from '../session';

type Section = 'general' | 'contacts' | 'address' | 'payment' | 'tax';

interface ContactRow { key: number; name: string; position: string; mobile: string; email: string; isDefault: boolean }

interface Form {
  type: PartnerType; name: string; group: string; branch: string; active: boolean;
  phone: string; email: string; salesEmployee: string; remarks: string;
  contacts: ContactRow[];
  billTo: string; shipTo: string; sameShip: boolean; state: string;
  paymentTerms: string; priceList: string; creditLimit: string;
  gstin: string; pan: string;
}

const TERMS = ['Cash', 'Net 7 days', 'Net 15 days', 'Net 30 days', 'Net 45 days', 'Net 60 days'];
const SERIES: Record<PartnerType, string> = { customer: 'C', vendor: 'V', lead: 'L' };
/** Which tab holds a field, so a refusal from the server opens the right one. */
const TAB_OF: Record<string, Section> = {
  phone: 'general', email: 'general', salesEmployee: 'general', remarks: 'general',
  billTo: 'address', shipTo: 'address', state: 'address',
  paymentTerms: 'payment', termsDays: 'payment', priceList: 'payment', creditLimit: 'payment',
  gstin: 'tax', pan: 'tax',
};

const h36: CSSProperties = { height: 36 };
const sumRow: CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 16 };
const panel: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: '16px 20px', padding: '20px 24px' };
const plain: CSSProperties = { border: 0, padding: 0, margin: 0, minWidth: 0 };

function toForm(p: Partner | null, defaults: { branch: string; priceList: string }): Form {
  return {
    type: p?.type ?? 'customer', name: p?.name ?? '', group: p?.group ?? '', branch: p ? p.branch ?? '' : defaults.branch, active: p?.active ?? true,
    phone: p?.phone ?? '', email: p?.email ?? '', salesEmployee: p?.salesEmployee ?? '', remarks: p?.remarks ?? '',
    contacts: (p?.contacts ?? []).map((c, i) => ({ key: i + 1, name: c.name ?? '', position: c.position ?? '', mobile: c.mobile ?? '', email: c.email ?? '', isDefault: !!c.isDefault })),
    billTo: p?.billTo ?? '', shipTo: p?.shipTo ?? '', sameShip: p ? (p.shipTo ?? '') === (p.billTo ?? '') : true, state: p?.state ?? '',
    paymentTerms: p?.paymentTerms ?? 'Net 30 days', priceList: p?.priceList ?? defaults.priceList, creditLimit: String(p?.creditLimit ?? 0),
    gstin: p?.gstin ?? '', pan: p?.pan ?? '',
  };
}

const termDays = (terms: string) => { const m = /(\d+)/.exec(terms); return m ? Number(m[1]) : 0; };

/** The contact rows as they are sent: rows without a name are left out. */
const cleanContacts = (list: ContactRow[]) => list.filter((c) => c.name.trim())
  .map((c) => ({ name: c.name.trim(), position: c.position.trim(), mobile: c.mobile.trim(), email: c.email.trim(), isDefault: c.isDefault }));

/** Add a business partner, or open one to look at it and change it. */
export default function BusinessPartner() {
  const { code } = useParams();
  return code ? <OpenPartner key={code} code={code} /> : <PartnerForm key="new" partner={null} />;
}

function OpenPartner({ code }: { code: string }) {
  const q = useApi<{ partner: Partner }>(`/business-partners/${encodeURIComponent(code)}`);
  if (!q.data) {
    return (
      <>
        <PageHeader title={`Business Partner ${code}`} crumbs={[{ label: 'Home', to: '/' }, { label: 'Master Data' }, { label: 'Business Partners', to: PATHS.BusinessPartners }, { label: code }]} />
        {q.error ? (
          <>
            <ErrorBox error={q.error} onRetry={q.error.status === 404 || q.error.status === 403 ? undefined : q.reload} />
            <div><Link className="btn2" to={PATHS.BusinessPartners}>Back to Business Partners</Link></div>
          </>
        ) : <Loading label="Loading the business partner…" />}
      </>
    );
  }
  return <PartnerForm partner={q.data.partner} />;
}

function PartnerForm({ partner }: { partner: Partner | null }) {
  const session = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const defaults = {
    branch: session.user.branch !== 'All branches' ? session.user.branch : session.branch !== 'All branches' ? session.branch : '',
    priceList: session.meta.priceLists[0] ?? '',
  };
  const [saved, setSaved] = useState<Partner | null>(partner);
  const [form, setForm] = useState<Form>(() => toForm(partner, defaults));
  const [tab, setTab] = useState<Section>('general');
  const [error, setError] = useState<ApiError | null>(null);
  const [confirmCustomer, setConfirmCustomer] = useState(false);
  const seq = useRef(1000);

  const people = useApi<{ rows: { name: string }[] }>('/lookup/people');
  const others = useApi<{ rows: Partner[] }>('/business-partners?allBranches=true');
  const groups = useMemo(() => [...new Set((others.data?.rows ?? []).map((p) => p.group ?? '').filter(Boolean))].sort(), [others.data]);

  const isNew = !saved;
  const mayWrite = isNew ? session.can('cust', 'Add') : session.can('cust', 'Update');
  const ro = !mayWrite;
  const set = (patch: Partial<Form>) => { setError(null); setForm((f) => ({ ...f, ...patch })); };
  const fe = (field: string) => fieldErr(error, field);

  const gst = checkGstin(form.gstin, form.state);
  const isVendor = form.type === 'vendor';
  const dirty = isNew || JSON.stringify(form) !== JSON.stringify(toForm(saved, defaults));
  const crumbs = [{ label: 'Home', to: '/' }, { label: 'Master Data' }, { label: 'Business Partners', to: PATHS.BusinessPartners }, { label: saved ? saved.code : 'Add' }];

  /** Show a problem beside its field and open the tab it is on. */
  const refuse = (e: ApiError) => {
    setError(e);
    const t = e.details?.field ? TAB_OF[e.details.field] : undefined;
    if (t) setTab(t);
  };

  const [save, busy] = useAction(async () => {
    setError(null);
    const limit = parseAmount(form.creditLimit);
    if (!form.name.trim()) throw new ApiError(400, 'Type the partner name', { field: 'name' });
    if (!form.branch && !isVendor) throw new ApiError(400, 'Choose a branch', { field: 'branch' });
    if (!form.state) throw new ApiError(400, 'Choose the state. GST (CGST + SGST or IGST) depends on it', { field: 'state' });
    if (!gst.ok) throw new ApiError(400, gst.text, { field: 'gstin' });
    if (limit === null) throw new ApiError(400, 'Credit limit must be 0 or more', { field: 'creditLimit' });
    const contacts = cleanContacts(form.contacts);
    const contactsChanged = !saved || JSON.stringify(contacts) !== JSON.stringify(cleanContacts(toForm(saved, defaults).contacts));
    const body = {
      name: form.name.trim(), group: form.group.trim(), branch: form.branch, state: form.state, active: form.active,
      phone: form.phone.trim(), email: form.email.trim(), remarks: form.remarks.trim(),
      billTo: form.billTo.trim(), shipTo: (form.sameShip ? form.billTo : form.shipTo).trim(),
      paymentTerms: form.paymentTerms, termsDays: termDays(form.paymentTerms),
      gstin: form.gstin.trim().toUpperCase(), pan: (gst.pan || form.pan).trim().toUpperCase(),
      // contacts go only when they changed, so the audit trail does not say "changed contacts" on every save
      ...(contactsChanged ? { contacts } : {}),
      // purchase documents use the item's last cost, so a vendor has no price list, credit limit or sales employee
      ...(isVendor ? {} : { salesEmployee: form.salesEmployee, priceList: form.priceList, creditLimit: limit }),
    };
    if (!saved) {
      const res = await api.post<{ partner: Partner }>('/business-partners', { ...body, type: form.type });
      toast.ok(`Business Partner ${res.partner.code} added.`);
      navigate(businessPartner(res.partner.code));
    } else {
      const res = await api.put<{ partner: Partner }>(`/business-partners/${encodeURIComponent(saved.code)}`, body);
      toast.ok(`Business Partner ${res.partner.code} saved.`);
      setSaved(res.partner);
      setForm(toForm(res.partner, defaults));
    }
  }, refuse);

  const [makeCustomer, converting] = useAction(async () => {
    if (!saved) return;
    setError(null);
    const res = await api.put<{ partner: Partner }>(`/business-partners/${encodeURIComponent(saved.code)}`, { type: 'customer' });
    toast.ok(`${res.partner.code} ${res.partner.name} is now a customer.`);
    setConfirmCustomer(false);
    setSaved(res.partner);
    setForm((f) => ({ ...f, type: res.partner.type }));
  }, (e) => { setConfirmCustomer(false); refuse(e); });

  const setContact = (key: number, patch: Partial<ContactRow>) => set({ contacts: form.contacts.map((c) => (c.key === key ? { ...c, ...patch } : c)) });
  const addContact = () => { seq.current += 1; set({ contacts: [...form.contacts, { key: seq.current, name: '', position: '', mobile: '', email: '', isDefault: form.contacts.length === 0 }] }); };

  if (isNew && !mayWrite) {
    return (
      <>
        <PageHeader title="Business Partner – Add" crumbs={crumbs} />
        <Banner tone="error">Your role ({session.user.role}) may not add business partners. Ask an administrator for “Add” on Master Data.</Banner>
      </>
    );
  }

  const peopleNames = (people.data?.rows ?? []).map((p) => p.name);
  const termOptions = TERMS.includes(form.paymentTerms) || !form.paymentTerms ? TERMS : [form.paymentTerms, ...TERMS];
  const priceLists = session.meta.priceLists.includes(form.priceList) || !form.priceList ? session.meta.priceLists : [form.priceList, ...session.meta.priceLists];
  const stateKnown = GST_STATES.some((s) => s.name === form.state);
  const taxRule = form.state
    ? session.meta.branches.map((b) => `${b.state === form.state ? 'CGST + SGST' : 'IGST'} for the ${b.name} branch`).join(', ')
    : 'choose the state first';
  const balance = saved?.balance ?? 0;
  const days = termDays(form.paymentTerms);
  const under = (message: string | undefined): ReactNode => (message ? <div className="field-err">{message}</div> : null);

  return (
    <>
      <PageHeader
        title={saved ? saved.name : 'Business Partner – Add'}
        tag={saved ? <><Tag tone={PARTNER_TYPE[saved.type].tone}>{PARTNER_TYPE[saved.type].label}</Tag>{!saved.active && <Tag tone="gray">Inactive</Tag>}</> : undefined}
        crumbs={crumbs}
        actions={saved && saved.type === 'lead' && mayWrite && !confirmCustomer
          ? <button type="button" className="btn2" onClick={() => setConfirmCustomer(true)}>Make customer</button> : undefined}
      />

      {confirmCustomer && saved && (
        <ConfirmBar title="Turn this lead into a customer?" yes="Make customer" no="Keep as lead" busy={converting}
          text={`${saved.name} keeps the code ${saved.code} and can then be used on sales orders, deliveries and invoices. A customer cannot be turned back into a lead.`}
          onYes={() => void makeCustomer()} onNo={() => setConfirmCustomer(false)} />
      )}
      {saved && ro && <Banner tone="note">Your role ({session.user.role}) can look at business partners but not change them.</Banner>}
      {saved && !saved.active && <Banner tone="warn">This partner is switched off: it cannot be picked on new documents. {mayWrite ? 'Tick Active and save to switch it back on.' : ''}</Banner>}

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
        <fieldset disabled={ro} style={{ ...plain, flex: '1 1 440px' }}>
          <FieldGrid style={{ alignItems: 'start' }}>
            <label htmlFor="bp-type" style={{ ...fieldLabel, paddingTop: 8 }}>Type</label>
            {saved ? <span style={{ paddingTop: 8 }}>{PARTNER_TYPE[form.type].label}</span> : (
              <div>
                <select id="bp-type" className="in" style={h36} value={form.type} aria-invalid={fe('type') ? true : undefined} onChange={(e) => set({ type: e.target.value as PartnerType })}>
                  <option value="customer">Customer</option><option value="vendor">Vendor</option><option value="lead">Lead</option>
                </select>
                {under(fe('type'))}
              </div>
            )}
            <span style={{ ...fieldLabel, paddingTop: 8 }}>Code</span>
            {saved ? <span style={{ ...mono, paddingTop: 8 }}>{saved.code}</span>
              : <span style={{ fontSize: 13, color: 'var(--muted)', paddingTop: 8 }}>Given when you press Add: the next number in series {SERIES[form.type]}…</span>}
            <label htmlFor="bp-name" style={{ ...fieldLabel, paddingTop: 8 }}>Name</label>
            <div>
              <input id="bp-name" className="in" style={h36} value={form.name} maxLength={100} aria-invalid={fe('name') ? true : undefined} onChange={(e) => set({ name: e.target.value })} />
              {under(fe('name'))}
            </div>
            <label htmlFor="bp-group" style={{ ...fieldLabel, paddingTop: 8 }}>Group</label>
            <div>
              <input id="bp-group" className="in" style={h36} list="bp-groups" value={form.group} maxLength={40} placeholder="Like Dealers, Distributors, Suppliers" onChange={(e) => set({ group: e.target.value })} />
              <datalist id="bp-groups">{groups.map((g) => <option key={g} value={g} />)}</datalist>
              {under(fe('group'))}
            </div>
            <label htmlFor="bp-branch" style={{ ...fieldLabel, paddingTop: 8 }}>Branch</label>
            <div>
              <select id="bp-branch" className="in" style={h36} value={form.branch} aria-invalid={fe('branch') ? true : undefined} onChange={(e) => set({ branch: e.target.value })}>
                <option value="">{isVendor ? 'All branches' : 'Choose…'}</option>
                {form.branch && !session.meta.branches.some((b) => b.name === form.branch) && <option value={form.branch}>{form.branch}</option>}
                {session.meta.branches.map((b) => <option key={b.code} value={b.name}>{b.name}</option>)}
              </select>
              {under(fe('branch'))}
            </div>
          </FieldGrid>
        </fieldset>

        <div style={{ flex: '1 1 300px', background: 'var(--th-bg)', border: '1px solid var(--line)', borderRadius: 10, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14, alignSelf: 'flex-start' }}>
          {saved ? (
            <>
              {saved.type !== 'lead' && (
                <div style={sumRow}>
                  <span style={{ color: 'var(--label)' }}>{saved.type === 'vendor' ? 'You owe them' : 'Account balance'}</span><b>{inr2(balance)}</b>
                </div>
              )}
              {saved.type !== 'vendor' && (
                <div style={sumRow}><span style={{ color: 'var(--label)' }}>Credit limit</span><span>{saved.creditLimit ? inr(saved.creditLimit) : 'No limit'}</span></div>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px', fontSize: 13 }}>
                {saved.type === 'customer' && <Link to={`${PATHS.Customers}?customer=${encodeURIComponent(saved.code)}`}>Credit and open documents</Link>}
                {saved.type === 'customer' && session.can('inv', 'View') && <Link to={`${docList('arInvoice')}?bp=${encodeURIComponent(saved.code)}`}>Open invoices</Link>}
                {saved.type !== 'vendor' && session.can('so', 'View') && <Link to={`${docList(saved.type === 'lead' ? 'quotation' : 'salesOrder')}?bp=${encodeURIComponent(saved.code)}`}>{saved.type === 'lead' ? 'Open quotations' : 'Open sales orders'}</Link>}
                {saved.type === 'vendor' && session.can('buy', 'View') && <Link to={`${docList('apInvoice')}?bp=${encodeURIComponent(saved.code)}`}>Open A/P invoices</Link>}
                {saved.type === 'vendor' && session.can('buy', 'View') && <Link to={`${docList('purchaseOrder')}?bp=${encodeURIComponent(saved.code)}`}>Open purchase orders</Link>}
              </div>
            </>
          ) : <div style={{ color: 'var(--label)' }}>The balance and the open documents show here once the partner is added.</div>}
          <Check checked={form.active} disabled={ro} onChange={(on) => set({ active: on })} style={{ marginTop: 6, height: 'auto', color: 'var(--ink)' }}>Active</Check>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>Untick Active to switch the partner off. It stays on old documents but cannot be picked on new ones.</div>
        </div>
      </section>

      <section className="card" style={{ overflow: 'hidden' }}>
        <Tabs label="Business partner sections" value={tab} onChange={setTab}
          tabs={[['general', 'General'], ['contacts', `Contact Persons${form.contacts.length ? ` (${form.contacts.length})` : ''}`], ['address', 'Addresses'], ['payment', 'Payment Terms'], ['tax', 'Accounting & GST']]} />

        <fieldset disabled={ro} style={plain}>
          {tab === 'general' && (
            <div style={panel}>
              <Field label="Phone" htmlFor="bp-phone" error={fe('phone')} style={{ flex: '1 1 220px' }}>
                <input id="bp-phone" className="in" type="tel" value={form.phone} maxLength={30} onChange={(e) => set({ phone: e.target.value })} />
              </Field>
              <Field label="E-mail" htmlFor="bp-email" error={fe('email')} style={{ flex: '1 1 260px' }}>
                <input id="bp-email" className="in" type="email" value={form.email} maxLength={100} onChange={(e) => set({ email: e.target.value })} />
              </Field>
              {!isVendor && (
                <Field label="Sales employee" htmlFor="bp-emp" error={fe('salesEmployee')} style={{ flex: '1 1 220px' }}>
                  <select id="bp-emp" className="in" value={form.salesEmployee} onChange={(e) => set({ salesEmployee: e.target.value })}>
                    <option value="">Nobody</option>
                    {form.salesEmployee && !peopleNames.includes(form.salesEmployee) && <option value={form.salesEmployee}>{form.salesEmployee}</option>}
                    {peopleNames.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </Field>
              )}
              <Field label="Remarks" htmlFor="bp-remarks" error={fe('remarks')} style={{ flex: '1 1 100%' }}>
                <textarea id="bp-remarks" className="in" rows={2} style={{ height: 'auto', resize: 'vertical' }} value={form.remarks} maxLength={500} onChange={(e) => set({ remarks: e.target.value })} />
              </Field>
            </div>
          )}

          {tab === 'contacts' && (
            <>
              {form.contacts.length === 0 ? (
                <div style={{ padding: '20px 24px', fontSize: 14, color: 'var(--label)' }}>No contact persons yet.{ro ? '' : ' Add the people you talk to at this partner.'}</div>
              ) : (
                <TableBox>
                  <table>
                    <thead><tr><th>Contact</th><th>Position</th><th>Mobile</th><th>E-mail</th><th>Default</th>{!ro && <th aria-label="Remove" />}</tr></thead>
                    <tbody>
                      {form.contacts.map((c, i) => (ro ? (
                        <tr key={c.key}>
                          <td style={{ fontWeight: 600 }}>{c.name}</td><td>{c.position || '–'}</td><td>{c.mobile || '–'}</td><td>{c.email || '–'}</td>
                          <td>{c.isDefault && <Tag tone="green">Default</Tag>}</td>
                        </tr>
                      ) : (
                        <tr key={c.key}>
                          <td><input className="in" style={{ ...h36, minWidth: 180 }} aria-label={`Contact ${i + 1} name`} placeholder="Name" value={c.name} maxLength={80} onChange={(e) => setContact(c.key, { name: e.target.value })} /></td>
                          <td><input className="in" style={{ ...h36, minWidth: 150 }} aria-label={`Contact ${i + 1} position`} value={c.position} maxLength={60} onChange={(e) => setContact(c.key, { position: e.target.value })} /></td>
                          <td><input className="in" style={{ ...h36, minWidth: 140 }} type="tel" aria-label={`Contact ${i + 1} mobile`} value={c.mobile} maxLength={30} onChange={(e) => setContact(c.key, { mobile: e.target.value })} /></td>
                          <td><input className="in" style={{ ...h36, minWidth: 200 }} type="email" aria-label={`Contact ${i + 1} e-mail`} value={c.email} maxLength={100} onChange={(e) => setContact(c.key, { email: e.target.value })} /></td>
                          <td>
                            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                              <input type="radio" name="bp-default-contact" checked={c.isDefault} onChange={() => set({ contacts: form.contacts.map((x) => ({ ...x, isDefault: x.key === c.key })) })} />
                              Default
                            </label>
                          </td>
                          <td><button type="button" className="tb" style={{ width: 34, height: 34 }} aria-label={`Remove contact ${i + 1}`} title="Remove this contact" onClick={() => set({ contacts: form.contacts.filter((x) => x.key !== c.key) })}>✕</button></td>
                        </tr>
                      )))}
                    </tbody>
                  </table>
                </TableBox>
              )}
              {!ro && (
                <div style={{ padding: '12px 20px', display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
                  <button type="button" className="btn2" onClick={addContact}>+ Add contact person</button>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>A row without a name is left out when you save.</span>
                </div>
              )}
            </>
          )}

          {tab === 'address' && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20, padding: '20px 24px' }}>
              <div style={{ flex: '1 1 360px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontWeight: 700 }}>Bill to</div>
                <Field label="Address" htmlFor="bp-bill" error={fe('billTo')}>
                  <textarea id="bp-bill" className="in" rows={3} style={{ height: 'auto', resize: 'vertical' }} placeholder="Street, city and PIN" value={form.billTo} maxLength={250} onChange={(e) => set({ billTo: e.target.value })} />
                </Field>
                <Field label="State" htmlFor="bp-state" error={fe('state')}>
                  <select id="bp-state" className="in" value={form.state} aria-invalid={fe('state') ? true : undefined} onChange={(e) => set({ state: e.target.value })}>
                    <option value="">Choose…</option>
                    {form.state && !stateKnown && <option value={form.state}>{form.state}</option>}
                    {GST_STATES.map((s) => <option key={s.code} value={s.name}>{s.code} – {s.name}</option>)}
                  </select>
                </Field>
              </div>
              <div style={{ flex: '1 1 360px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontWeight: 700 }}>Ship to</div>
                <Check checked={form.sameShip} onChange={(on) => set({ sameShip: on, shipTo: form.shipTo || form.billTo })} style={{ height: 'auto', fontWeight: 400, color: 'var(--ink)' }}>Same as bill to</Check>
                {!form.sameShip && (
                  <Field label="Address" htmlFor="bp-ship" error={fe('shipTo')}>
                    <textarea id="bp-ship" className="in" rows={3} style={{ height: 'auto', resize: 'vertical' }} placeholder="Where the goods go" value={form.shipTo} maxLength={250} onChange={(e) => set({ shipTo: e.target.value })} />
                  </Field>
                )}
                <div style={{ fontSize: 13, color: 'var(--label)', background: 'var(--ground)', borderRadius: 8, padding: '10px 12px' }}>
                  Tax on documents: <b>{taxRule}</b>. It is worked out from this state and the branch's state.
                </div>
              </div>
            </div>
          )}

          {tab === 'payment' && (
            <div style={panel}>
              <Field label="Payment terms" htmlFor="bp-terms" error={fe('paymentTerms')} style={{ flex: '1 1 200px' }}
                hint={days ? `Invoices fall due ${days} days after their posting date.` : 'Invoices fall due on their posting date.'}>
                <select id="bp-terms" className="in" value={form.paymentTerms} onChange={(e) => set({ paymentTerms: e.target.value })}>
                  {termOptions.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </Field>
              {isVendor ? (
                <div style={{ flex: '2 1 300px', fontSize: 13, color: 'var(--label)', background: 'var(--ground)', borderRadius: 8, padding: '10px 12px', alignSelf: 'flex-start', marginTop: 20 }}>
                  A vendor has no price list or credit limit: purchase documents start from each item's last cost.
                </div>
              ) : (
                <>
                  <Field label="Price list" htmlFor="bp-list" error={fe('priceList')} style={{ flex: '1 1 200px' }} hint="Prices on sales documents come from this list.">
                    <select id="bp-list" className="in" value={form.priceList} onChange={(e) => set({ priceList: e.target.value })}>
                      {priceLists.map((p) => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </Field>
                  <Field label="Credit limit (₹)" htmlFor="bp-limit" error={fe('creditLimit')} style={{ flex: '1 1 200px' }} hint="0 means no limit.">
                    <input id="bp-limit" className="in" style={{ textAlign: 'right' }} inputMode="decimal" value={form.creditLimit} aria-invalid={fe('creditLimit') ? true : undefined} onChange={(e) => set({ creditLimit: e.target.value })} />
                  </Field>
                  <div style={{ flex: '1 1 100%', fontSize: 12, color: 'var(--muted)' }}>A sales order that takes balance + open orders over the credit limit is saved as a draft and goes for approval.</div>
                </>
              )}
            </div>
          )}

          {tab === 'tax' && (
            <div style={panel}>
              <div style={{ flex: '2 1 300px' }}>
                <label className="lbl" htmlFor="bp-gstin">GSTIN</label>
                <input id="bp-gstin" className="in" style={{ fontFamily: 'ui-monospace,monospace', textTransform: 'uppercase' }} value={form.gstin} maxLength={15}
                  aria-invalid={!gst.ok || fe('gstin') ? true : undefined} onChange={(e) => set({ gstin: e.target.value })} />
                <div style={{ fontSize: 12, marginTop: 5, fontWeight: 600, color: !gst.ok || fe('gstin') ? '#B91C1C' : form.gstin.trim() ? '#166534' : 'var(--muted)' }}>{fe('gstin') ?? gst.text}</div>
              </div>
              {gst.pan ? (
                <div style={{ flex: '1 1 200px' }}><span className="lbl">PAN (from GSTIN)</span><div style={{ height: 40, display: 'flex', alignItems: 'center', fontFamily: 'ui-monospace,monospace', fontSize: 14 }}>{gst.pan}</div></div>
              ) : (
                <Field label="PAN" htmlFor="bp-pan" error={fe('pan')} style={{ flex: '1 1 200px' }} hint="Filled from the GSTIN when there is one.">
                  <input id="bp-pan" className="in" style={{ fontFamily: 'ui-monospace,monospace', textTransform: 'uppercase' }} value={form.pan} maxLength={10} onChange={(e) => set({ pan: e.target.value })} />
                </Field>
              )}
              <div style={{ flex: '1 1 240px' }}>
                <span className="lbl">Control account</span>
                <div style={{ height: 40, display: 'flex', alignItems: 'center', fontSize: 14 }}>{isVendor ? '210100 · what you owe vendors' : '120100 · what customers owe you'}</div>
              </div>
            </div>
          )}
        </fieldset>
      </section>

      {error && <ErrorBox title={isNew ? 'Not added.' : 'Not saved.'} error={error} />}

      {mayWrite && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="btn" disabled={busy || converting || !dirty || !gst.ok} onClick={() => void save()}>{busy ? 'Saving…' : isNew ? 'Add' : 'Save'}</button>
            <Link className="btn2" to={PATHS.BusinessPartners}>{isNew || dirty ? 'Cancel' : 'Back to the list'}</Link>
          </div>
          <div style={{ fontSize: 13, color: 'var(--muted)' }}>
            {!gst.ok ? 'Fix the GSTIN on the Accounting & GST tab first.' : !dirty ? 'No changes to save.' : `Checked on ${isNew ? 'Add' : 'Save'}: name, branch and state filled · valid GSTIN for its state`}
          </div>
        </div>
      )}
    </>
  );
}
