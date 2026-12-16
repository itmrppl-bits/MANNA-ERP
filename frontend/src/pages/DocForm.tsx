import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError, query } from '../api';
import { Banner, ErrorBox, FieldGrid, fieldLabel, Loading, PageHeader, Picker, Tabs, Tag, useToast } from '../components/ui';
import { SumRow, TotalRow } from '../components/sales-core';
import { docDef, docList, docView } from '../docs';
import { addDaysYmd, fmtDate, inr, inr2, qty as fmtQty, todayYmd } from '../format';
import { useAction, useApi, useDebounced } from '../hooks';
import { businessPartner } from '../paths';
import { useSession } from '../session';

export interface LookupPartner {
  code: string; name: string; type: string; branch?: string; state?: string; priceList?: string; paymentTerms?: string; termsDays?: number;
  creditLimit?: number; balance?: number; shipTo?: string; billTo?: string; phone?: string; salesEmployee?: string; gstin?: string;
}
export interface LookupItem {
  code: string; name: string; group?: string; uom: string; gstPct: number; lastCost: number; prices: Record<string, number>;
  inventoryItem: boolean; salesItem: boolean; purchaseItem: boolean;
  stock: { warehouse: string; inStock: number; committed: number; ordered: number }[];
}

interface Row {
  key: number;
  itemCode: string; description: string; qty: string; uom: string; price: string; discPct: string; taxPct: number;
  warehouse: string; freeText: string;
  baseType?: string; baseDocNum?: number; baseLine?: number; baseOpen?: number;
}

interface CopyDraft {
  bpCode: string; branch: string; bpRef?: string; salesEmployee?: string; paymentTerms?: string; shipTo?: string; discountPct?: number;
  logistics?: Logistics; remarks?: string; copiedFrom: string;
  lines: { itemCode: string; description: string; qty: number; uom: string; price: number; discPct: number; taxPct: number; warehouse: string; freeText?: string; baseType: string; baseDocNum: number; baseLine: number }[];
}
interface Logistics { dispatchThrough?: string; destination?: string; vehicleNo?: string; eWayBill?: string }
interface CopySource { docType: string; docNum: number; label: string; open: number; postingDate: string }
interface Preview { approvalWarning: { template: string; text: string } | null }
type Section = 'contents' | 'logistics' | 'accounting';

const n = (s: string) => { const v = Number(String(s).replace(/,/g, '')); return Number.isFinite(v) ? v : 0; };
const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const cell = { height: 34 } as const;

let rowSeq = 0;
const blankRow = (warehouse: string): Row => ({ key: ++rowSeq, itemCode: '', description: '', qty: '', uom: '', price: '', discPct: '', taxPct: 0, warehouse, freeText: '' });

/** Add a document of one type. `?from=salesOrder:18900445` starts it from the open rows of another document. */
export default function DocForm({ type }: { type: string }) {
  const def = docDef(type);
  const session = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const from = params.get('from');
  const isSales = def.side === 'sales';
  const partnerWord = isSales ? 'Customer' : 'Vendor';

  const partners = useApi<{ rows: LookupPartner[] }>(`/lookup/partners${query({ type: type === 'quotation' || type === 'salesOrder' ? 'sales' : isSales ? 'customer' : 'vendor' })}`);
  const items = useApi<{ rows: LookupItem[] }>(`/lookup/items${query({ use: isSales ? 'sales' : 'purchase' })}`);
  const people = useApi<{ rows: { name: string }[] }>('/lookup/people');

  const [bpCode, setBpCode] = useState(params.get('bp') || '');
  const [branch, setBranch] = useState(session.branchLocked ? session.user.branch : (session.branch !== 'All branches' ? session.branch : ''));
  const [bpRef, setBpRef] = useState('');
  const [postingDate, setPostingDate] = useState(todayYmd());
  const [dueDate, setDueDate] = useState('');
  const [dueTouched, setDueTouched] = useState(false);
  const [docDate, setDocDate] = useState(todayYmd());
  const [salesEmployee, setSalesEmployee] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('');
  const [shipTo, setShipTo] = useState('');
  const [logistics, setLogistics] = useState<Logistics>({});
  const [reason, setReason] = useState('');
  const [remarks, setRemarks] = useState('');
  const [discountPct, setDiscountPct] = useState('');
  const [askApproval, setAskApproval] = useState('No');
  const [rows, setRows] = useState<Row[]>(() => [blankRow('')]);
  const [copiedFrom, setCopiedFrom] = useState<string | null>(null);
  const [tab, setTab] = useState<Section>('contents');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  // a lead's quotation copied to an order: turn the lead into a customer here, as SAP asks to
  const [makeCustomer, converting] = useAction(async (code: string) => {
    await api.put(`/business-partners/${encodeURIComponent(code)}`, { type: 'customer' });
    toast.ok(`${code} is now a customer. Press Add again.`);
    setError(null);
  }, setError);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [copying, setCopying] = useState(!!from);

  const bp = partners.data?.rows.find((p) => p.code === bpCode);
  const itemMap = useMemo(() => new Map((items.data?.rows ?? []).map((i) => [i.code, i])), [items.data]);
  const branchInfo = session.meta.branches.find((b) => b.name === branch);
  const warehouses = session.meta.warehouses.filter((w) => !branch || w.branch === branch);
  const defaultWh = branchInfo?.defaultWarehouse || warehouses[0]?.code || '';
  const taxType = bp?.state && branchInfo && bp.state !== branchInfo.state ? 'IGST' : 'CSGST';
  const locked = !!copiedFrom;

  // choosing the partner fills what follows from it
  const partnerApplied = useRef('');
  useEffect(() => {
    if (!bp || partnerApplied.current === bp.code) return;
    partnerApplied.current = bp.code;
    if (!session.branchLocked && bp.branch && !copiedFrom) setBranch(bp.branch);
    setSalesEmployee((v) => v || bp.salesEmployee || '');
    setPaymentTerms((v) => v || bp.paymentTerms || '');
    setShipTo((v) => v || bp.shipTo || '');
  }, [bp, session.branchLocked, copiedFrom]);

  // the second date follows the posting date until it is typed by hand
  useEffect(() => {
    if (dueTouched) return;
    const days = def.payable ? (bp?.termsDays ?? 0) : type === 'quotation' ? 15 : 0;
    setDueDate(addDaysYmd(postingDate, days));
  }, [postingDate, bp, def.payable, type, dueTouched]);

  // rows typed before a branch was known get that branch's warehouse
  useEffect(() => {
    if (!defaultWh) return;
    setRows((list) => list.map((r) => (r.baseType || (r.warehouse && warehouses.some((w) => w.code === r.warehouse)) ? r : { ...r, warehouse: defaultWh })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultWh]);

  function applyDraft(d: CopyDraft) {
    partnerApplied.current = d.bpCode;
    setBpCode(d.bpCode);
    if (!session.branchLocked) setBranch(d.branch);
    setBpRef(d.bpRef || '');
    setSalesEmployee(d.salesEmployee || '');
    setPaymentTerms(d.paymentTerms || '');
    setShipTo(d.shipTo || '');
    setLogistics(d.logistics || {});
    setDiscountPct(d.discountPct ? String(d.discountPct) : '');
    setRemarks(d.remarks || '');
    setCopiedFrom(d.copiedFrom);
    setRows(d.lines.map((l) => ({
      key: ++rowSeq, itemCode: l.itemCode, description: l.description, qty: String(l.qty), uom: l.uom, price: String(l.price),
      discPct: l.discPct ? String(l.discPct) : '', taxPct: l.taxPct, warehouse: l.warehouse, freeText: l.freeText || '',
      baseType: l.baseType, baseDocNum: l.baseDocNum, baseLine: l.baseLine, baseOpen: l.qty,
    })));
  }

  async function copyFrom(fromType: string, fromNum: string | number) {
    setCopying(true);
    setCopyError(null);
    try {
      const res = await api.get<{ draft: CopyDraft }>(`/docs/${fromType}/${fromNum}/copy-to/${type}`);
      applyDraft(res.draft);
    } catch (e) {
      setCopyError(e instanceof Error ? e.message : 'Could not copy that document.');
    } finally {
      setCopying(false);
    }
  }

  useEffect(() => {
    if (!from) return;
    const [fromType, fromNum] = from.split(':');
    if (fromType && fromNum) void copyFrom(fromType, fromNum); else setCopying(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from]);

  // other open documents of this partner that can be copied into this one
  const sources = useApi<{ rows: CopySource[] }>(bpCode && !copiedFrom ? `/copy-from/${type}${query({ bp: bpCode })}` : null);

  /* ----- rows ----- */
  const setRow = (key: number, patch: Partial<Row>) => setRows((list) => {
    const next = list.map((r) => (r.key === key ? { ...r, ...patch } : r));
    return locked || next[next.length - 1].itemCode === '' ? next : [...next, blankRow(defaultWh)];
  });
  const removeRow = (key: number) => setRows((list) => {
    const next = list.filter((r) => r.key !== key);
    return next.length ? next : [blankRow(defaultWh)];
  });
  const pickItem = (key: number, code: string) => {
    const item = itemMap.get(code);
    if (!item) return setRow(key, { itemCode: code, description: '', uom: '', price: '', taxPct: 0 });
    const price = isSales ? item.prices?.[bp?.priceList || ''] ?? 0 : item.lastCost;
    return setRow(key, { itemCode: code, description: item.name, uom: item.uom, price: String(price || 0), taxPct: item.gstPct, qty: rows.find((r) => r.key === key)?.qty || '1' });
  };

  // prices follow the customer's price list when the customer changes (rows typed by hand keep their item)
  const pricedFor = useRef('');
  useEffect(() => {
    if (!bp || !isSales || locked || pricedFor.current === bp.code) return;
    pricedFor.current = bp.code;
    setRows((list) => list.map((r) => {
      const item = itemMap.get(r.itemCode);
      return item ? { ...r, price: String(item.prices?.[bp.priceList || ''] ?? 0) } : r;
    }));
  }, [bp, isSales, locked, itemMap]);

  /* ----- totals, the same sums the server makes ----- */
  const filled = rows.filter((r) => r.itemCode);
  const disc = Math.min(100, Math.max(0, n(discountPct)));
  let before = 0; let tax = 0; let cost = 0;
  const lineTotals = new Map<number, number>();
  for (const r of filled) {
    const lt = round2(n(r.qty) * n(r.price) * (1 - n(r.discPct) / 100));
    lineTotals.set(r.key, lt);
    before += lt;
    tax += lt * (1 - disc / 100) * r.taxPct / 100;
    cost += (itemMap.get(r.itemCode)?.lastCost || 0) * n(r.qty);
  }
  before = round2(before);
  const discountAmt = round2(before * disc / 100);
  const taxAmt = round2(tax);
  const raw = round2(before - discountAmt + taxAmt);
  const total = Math.round(raw);
  const rounding = round2(total - raw);
  const grossProfit = round2(before - discountAmt - cost);

  const payload = () => ({
    bpCode, branch, bpRef, postingDate, dueDate, docDate, salesEmployee, paymentTerms, shipTo, logistics, reason, remarks,
    discountPct: disc, requestApproval: askApproval === 'Yes',
    lines: filled.map((r) => ({
      itemCode: r.itemCode, description: r.description, qty: n(r.qty), uom: r.uom, price: r.price === '' ? undefined : n(r.price), discPct: n(r.discPct),
      taxPct: r.taxPct, warehouse: r.warehouse, freeText: r.freeText || undefined,
      baseType: r.baseType, baseDocNum: r.baseDocNum, baseLine: r.baseLine,
    })),
  });

  // ask the server whether this would need an approver (credit limit, below cost)
  const wantsPreview = (type === 'salesOrder' || type === 'arInvoice') && !!bpCode && !!branch && filled.some((r) => n(r.qty) > 0);
  const previewKey = useDebounced(wantsPreview ? JSON.stringify(payload()) : '', 500);
  const [warning, setWarning] = useState<Preview['approvalWarning']>(null);
  useEffect(() => {
    if (!previewKey) { setWarning(null); return undefined; }
    let stale = false;
    // one more try if the server did not answer; the server checks again on Add either way
    const ask = (tries: number) => api.post<{ preview: Preview }>(`/docs/${type}/preview`, JSON.parse(previewKey))
      .then((r) => { if (!stale) setWarning(r.preview.approvalWarning); })
      .catch((e) => {
        if (stale) return;
        if (tries > 1 && !(e instanceof ApiError && e.status < 500)) window.setTimeout(() => { if (!stale) void ask(tries - 1); }, 1500);
        else setWarning(null);
      });
    void ask(2);
    return () => { stale = true; };
  }, [previewKey, type]);

  async function add() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ doc: { docNum: number; status: string }; label: string }>(`/docs/${type}`, payload());
      if (res.doc.status === 'draft') {
        toast.ok(`${res.label} saved as a draft and sent for approval.`);
        session.refreshApprovals();
      } else toast.ok(`${res.label} added.`);
      navigate(docView(type, res.doc.docNum));
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, 'Something went wrong. Nothing was saved; press Add again.');
      setError(err);
      if (err.details?.rows) setTab('contents');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  }

  const rowErrors = error?.details?.rows ?? {};
  const fieldError = (f: string) => (error?.details?.field === f ? error.message : undefined);
  const crumbs = [{ label: 'Home', to: '/' }, { label: def.group }, { label: def.plural, to: docList(type) }, { label: 'Add' }];

  if (!session.can(def.screen, 'Add')) {
    return (
      <>
        <PageHeader title={def.label} crumbs={crumbs} />
        <Banner tone="error">Your role ({session.user.role}) may not add {def.plural.toLowerCase()}. Ask an administrator for “Add” on this screen.</Banner>
      </>
    );
  }
  if (partners.error || items.error) {
    return (
      <>
        <PageHeader title={def.label} crumbs={crumbs} />
        <ErrorBox error={partners.error ?? items.error ?? 'Could not load the form.'} onRetry={() => { partners.reload(); items.reload(); }} />
      </>
    );
  }
  if (!partners.data || !items.data || copying) {
    return (
      <>
        <PageHeader title={def.label} crumbs={crumbs} />
        <Loading label={copying ? 'Copying the open rows…' : `Getting ${partnerWord.toLowerCase()}s and items…`} />
      </>
    );
  }

  const partnerOptions = partners.data.rows.map((p) => ({ value: p.code, label: p.name, note: p.type === 'lead' ? 'Lead' : p.branch }));
  const itemOptions = items.data.rows.map((i) => ({ value: i.code, label: i.name, note: i.uom }));
  const overLimit = isSales && bp && (bp.creditLimit ?? 0) > 0 && (bp.balance ?? 0) > (bp.creditLimit ?? 0);
  const tabs: [Section, string][] = [['contents', 'Contents'], ...(def.logistics ? [['logistics', 'Logistics'] as [Section, string]] : []), ['accounting', 'Accounting']];
  const addLabel = warning ? 'Add (send for approval)' : 'Add';

  return (
    <>
      <PageHeader title={def.label} crumbs={crumbs} tag={<Tag tone="gray">New</Tag>} />

      {error && !error.details?.field && <ErrorBox title={`Could not add the ${def.label}.`} error={error.details?.rows ? 'Fix the rows marked in red, then press Add again. Nothing was saved.' : error} />}
      {copyError && <ErrorBox error={copyError} />}
      {copiedFrom && (
        <Banner tone="info">
          Rows copied from <b>{copiedFrom}</b>. You can lower a quantity or remove a row to {isSales ? 'deliver or bill' : 'receive or bill'} part of it; the rest stays open there.
        </Banner>
      )}
      {warning && (
        <Banner tone="warn"><b>Approval needed – {warning.template}.</b> {warning.text} It will be saved as a draft until an approver decides.</Banner>
      )}

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
        <FieldGrid style={{ flex: '1 1 420px' }}>
          <label htmlFor="cc" style={fieldLabel}>{partnerWord}</label>
          <div>
            <div style={{ display: 'flex', gap: 8 }}>
              <Picker id="cc" value={bpCode} options={partnerOptions} onPick={(v) => { setBpCode(v); if (!v) partnerApplied.current = ''; }} placeholder="Type a name or code" disabled={locked} invalid={!!fieldError('bpCode')} />
              {bp && session.can('cust', 'View') && <Link className="tb" to={businessPartner(bp.code)} aria-label={`Open ${bp.name}`} style={{ width: 36, height: 32, border: '1px solid var(--field-edge)', flex: 'none' }}>→</Link>}
            </div>
            {fieldError('bpCode') && <div className="field-err">{fieldError('bpCode')}</div>}
            {error?.details?.lead && session.can('cust', 'Update') && (
              <button type="button" className="btn2" style={{ marginTop: 6 }} disabled={converting} onClick={() => { void makeCustomer(String(error.details?.lead)); }}>
                {converting ? 'Making customer…' : `Make ${error.details.lead} a customer`}
              </button>
            )}
          </div>
          <span style={fieldLabel}>Name</span><span style={{ fontWeight: 600 }}>{bp?.name ?? '–'}</span>
          {isSales ? (
            <>
              <span style={fieldLabel}>Balance / Credit limit</span>
              <span>{bp ? <><b style={overLimit ? { color: 'var(--danger-ink)' } : undefined}>{inr(bp.balance)}</b> / {bp.creditLimit ? inr(bp.creditLimit) : 'no limit'}</> : '–'}</span>
            </>
          ) : (
            <>
              <span style={fieldLabel}>We owe</span><span>{bp ? inr(bp.balance) : '–'}</span>
            </>
          )}
          <label htmlFor="ref" style={fieldLabel}>{partnerWord} Ref. No.</label>
          <input id="ref" className="in" style={{ height: 32 }} value={bpRef} onChange={(e) => setBpRef(e.target.value)} placeholder={isSales ? "The customer's PO number" : "The vendor's bill or challan number"} />
          <label htmlFor="br" style={fieldLabel}>Branch</label>
          <div>
            <select id="br" className="in" style={{ height: 32 }} value={branch} disabled={session.branchLocked || locked} aria-invalid={!!fieldError('branch') || undefined} onChange={(e) => setBranch(e.target.value)}>
              {!branch && <option value="">Choose…</option>}
              {session.meta.branches.map((b) => <option key={b.code}>{b.name}</option>)}
            </select>
            {fieldError('branch') && <div className="field-err">{fieldError('branch')}</div>}
          </div>
        </FieldGrid>
        <FieldGrid style={{ flex: '1 1 360px' }}>
          <span style={fieldLabel}>No.</span><span style={{ color: 'var(--muted)' }}>Given when you press Add{branchInfo ? ` (${branch} series)` : ''}</span>
          <span style={fieldLabel}>Status</span><span><Tag tone="blue">Open</Tag></span>
          <label htmlFor="pd" style={fieldLabel}>Posting Date</label>
          <div>
            <input id="pd" className="in" style={{ height: 32 }} type="date" value={postingDate} aria-invalid={!!fieldError('postingDate') || undefined} onChange={(e) => setPostingDate(e.target.value)} />
            {fieldError('postingDate') && <div className="field-err">{fieldError('postingDate')}</div>}
          </div>
          <label htmlFor="dd" style={fieldLabel}>{def.dueLabel}</label>
          <div>
            <input id="dd" className="in" style={{ height: 32 }} type="date" value={dueDate} min={postingDate} aria-invalid={!!fieldError('dueDate') || undefined} onChange={(e) => { setDueDate(e.target.value); setDueTouched(true); }} />
            {fieldError('dueDate') && <div className="field-err">{fieldError('dueDate')}</div>}
          </div>
          <label htmlFor="docd" style={fieldLabel}>Document Date</label>
          <input id="docd" className="in" style={{ height: 32 }} type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} />
        </FieldGrid>
      </section>

      {sources.data && sources.data.rows.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', background: 'var(--line-soft)', borderRadius: 10, padding: '12px 16px', fontSize: 13, color: 'var(--text-2)' }}>
          <span><b>Copy From:</b> {bp?.name} has open documents you can start from.</span>
          <select className="in" style={{ width: 'auto', height: 32, flex: '0 1 420px' }} value="" aria-label="Copy from an open document"
            onChange={(e) => { const [t, num] = e.target.value.split(':'); if (t && num) void copyFrom(t, num); }}>
            <option value="">Choose a document…</option>
            {sources.data.rows.map((s) => <option key={`${s.docType}:${s.docNum}`} value={`${s.docType}:${s.docNum}`}>{s.label} · {fmtDate(s.postingDate)} · open {inr(s.open)}</option>)}
          </select>
        </div>
      )}

      <section className="card" style={{ overflow: 'visible' }}>
        <Tabs label={`${def.label} sections`} value={tab} onChange={setTab} tabs={tabs} />

        {tab === 'contents' && (
          <>
            <div style={{ overflowX: 'auto', paddingBottom: 4 }}>
              <table style={{ fontSize: 13 }}>
                <thead><tr><th>#</th><th>Item No.</th><th>Description</th><th className="r">Quantity</th><th>UoM</th><th className="r">Unit Price</th><th className="r">Disc. %</th><th>Tax Code</th><th className="r">Gross Price</th><th className="r">Total</th><th>Warehouse</th><th>Free Text</th><th aria-label="Remove" /></tr></thead>
                <tbody>
                  {rows.map((r, i) => {
                    const num = i + 1;
                    const errs = rowErrors[String(filled.indexOf(r) + 1)] ?? {};
                    const bad = r.itemCode && Object.keys(errs).length > 0;
                    const item = itemMap.get(r.itemCode);
                    const st = item?.inventoryItem ? item.stock.find((s) => s.warehouse === r.warehouse) : undefined;
                    const empty = !r.itemCode;
                    return (
                      <tr key={r.key} style={bad ? { background: '#FEF2F2' } : undefined}>
                        <td style={empty ? { color: 'var(--faint)' } : undefined}>{num}</td>
                        <td>
                          <Picker value={r.itemCode} options={itemOptions} onPick={(v) => pickItem(r.key, v)} placeholder="Item No." ariaLabel={`Row ${num} item`} width={130} height={34} disabled={!!r.baseType} invalid={!!errs.itemCode} />
                          {errs.itemCode && <div className="field-err" style={{ maxWidth: 130 }}>{errs.itemCode}</div>}
                        </td>
                        {empty ? (
                          <td colSpan={11} style={{ color: 'var(--faint)' }}>{locked ? '' : 'Type an item number or name. A new empty row appears as you fill the last one.'}</td>
                        ) : (
                          <>
                            <td>
                              <input className="in" style={{ ...cell, width: 220 }} value={r.description} aria-label={`Row ${num} description`} onChange={(e) => setRow(r.key, { description: e.target.value })} />
                              {st && isSales && <div style={{ fontSize: 11, color: st.inStock - st.committed < n(r.qty) ? '#B45309' : 'var(--muted)', marginTop: 3 }}>{fmtQty(st.inStock)} in stock, {fmtQty(st.committed)} committed</div>}
                            </td>
                            <td className="r">
                              <input className="in" style={{ ...cell, width: 80, textAlign: 'right' }} inputMode="decimal" value={r.qty} aria-label={`Row ${num} quantity`} aria-invalid={errs.qty ? true : undefined} onChange={(e) => setRow(r.key, { qty: e.target.value })} />
                              {errs.qty ? <div className="field-err" style={{ maxWidth: 130, marginLeft: 'auto' }}>{errs.qty}</div>
                                : r.baseOpen !== undefined && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>of {fmtQty(r.baseOpen)} open</div>}
                            </td>
                            <td>{r.uom}</td>
                            <td className="r">
                              <input className="in" style={{ ...cell, width: 96, textAlign: 'right' }} inputMode="decimal" value={r.price} aria-label={`Row ${num} unit price`} aria-invalid={errs.price ? true : undefined} onChange={(e) => setRow(r.key, { price: e.target.value })} />
                              {errs.price && <div className="field-err">{errs.price}</div>}
                            </td>
                            <td className="r">
                              <input className="in" style={{ ...cell, width: 64, textAlign: 'right' }} inputMode="decimal" value={r.discPct} placeholder="0" aria-label={`Row ${num} discount %`} aria-invalid={errs.discPct ? true : undefined} onChange={(e) => setRow(r.key, { discPct: e.target.value })} />
                              {errs.discPct && <div className="field-err">{errs.discPct}</div>}
                            </td>
                            <td>{taxType}{r.taxPct}</td>
                            <td className="r">{inr2(round2(n(r.price) * (1 - n(r.discPct) / 100) * (1 + r.taxPct / 100)))}</td>
                            <td className="r">{inr2(lineTotals.get(r.key) ?? 0)}</td>
                            <td>
                              {item?.inventoryItem ? (
                                <select className="in" style={{ ...cell, width: 120 }} value={r.warehouse} disabled={!!r.baseType} aria-label={`Row ${num} warehouse`} aria-invalid={errs.warehouse ? true : undefined} onChange={(e) => setRow(r.key, { warehouse: e.target.value })}>
                                  {!warehouses.some((w) => w.code === r.warehouse) && <option value={r.warehouse}>{r.warehouse || 'Choose…'}</option>}
                                  {warehouses.map((w) => <option key={w.code} value={w.code}>{w.code}</option>)}
                                </select>
                              ) : <span style={{ color: 'var(--muted)' }}>Service</span>}
                              {errs.warehouse && <div className="field-err">{errs.warehouse}</div>}
                            </td>
                            <td><input className="in" style={{ ...cell, width: 150 }} value={r.freeText} aria-label={`Row ${num} free text`} onChange={(e) => setRow(r.key, { freeText: e.target.value })} /></td>
                            <td><button type="button" className="tb" style={{ width: 32, height: 32 }} aria-label={`Remove row ${num}`} title="Remove row" onClick={() => removeRow(r.key)}>✕</button></td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div style={{ padding: '10px 20px', fontSize: 12, color: 'var(--muted)' }}>
              {isSales ? `Price from the customer's price list${bp?.priceList ? ` (${bp.priceList})` : ''}` : 'Price from the last purchase'} · Tax {taxType === 'IGST' ? `IGST (${partnerWord.toLowerCase()} in ${bp?.state})` : `CGST + SGST${bp?.state ? ` (${partnerWord.toLowerCase()} in ${bp.state})` : ''}`} · {def.stockNote}
            </div>
          </>
        )}

        {tab === 'logistics' && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px 20px', padding: '20px 24px' }}>
            <div style={{ flex: '1 1 240px' }}><label className="lbl" htmlFor="dt">Dispatch Through</label><input id="dt" className="in" value={logistics.dispatchThrough || ''} onChange={(e) => setLogistics({ ...logistics, dispatchThrough: e.target.value })} /></div>
            <div style={{ flex: '1 1 240px' }}><label className="lbl" htmlFor="dst">Destination</label><input id="dst" className="in" value={logistics.destination || ''} onChange={(e) => setLogistics({ ...logistics, destination: e.target.value })} /></div>
            <div style={{ flex: '1 1 200px' }}><label className="lbl" htmlFor="vn">Vehicle No.</label><input id="vn" className="in" value={logistics.vehicleNo || ''} onChange={(e) => setLogistics({ ...logistics, vehicleNo: e.target.value })} /></div>
            <div style={{ flex: '1 1 200px' }}><label className="lbl" htmlFor="ewb">e-Way Bill No.</label><input id="ewb" className="in" value={logistics.eWayBill || ''} onChange={(e) => setLogistics({ ...logistics, eWayBill: e.target.value })} /></div>
            <div style={{ flex: '1 1 100%' }}><label className="lbl" htmlFor="st">Ship To</label><textarea id="st" className="in" style={{ height: 64, resize: 'vertical' }} value={shipTo} onChange={(e) => setShipTo(e.target.value)} /></div>
          </div>
        )}

        {tab === 'accounting' && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px 20px', padding: '20px 24px' }}>
            <div style={{ flex: '1 1 220px' }}><label className="lbl" htmlFor="pt">Payment Terms</label><input id="pt" className="in" value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} placeholder="Net 30 days" /></div>
            {type === 'salesOrder' && (
              <div style={{ flex: '1 1 160px' }}>
                <label className="lbl" htmlFor="ap">Approval</label>
                <select id="ap" className="in" value={askApproval} onChange={(e) => setAskApproval(e.target.value)}><option>No</option><option>Yes</option></select>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>Yes sends it for approval (SO-CrDays_Exceed)</div>
              </div>
            )}
            {isSales && (
              <div style={{ flex: '1 1 180px' }}>
                <span className="lbl">Gross Profit</span>
                <div style={{ height: 40, display: 'flex', alignItems: 'center', fontWeight: 700, color: grossProfit < 0 ? 'var(--danger-ink)' : '#166534' }}>{inr(grossProfit)}{before - discountAmt > 0 ? ` (${Math.round(grossProfit / (before - discountAmt) * 100)}%)` : ''}</div>
              </div>
            )}
            <div style={{ flex: '2 1 300px', fontSize: 13, color: 'var(--muted)', alignSelf: 'center' }}>
              The journal entry is made by the system when the document is added. You can open it from the document afterwards.
            </div>
          </div>
        )}
      </section>

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
        <div style={{ flex: '1 1 420px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
            {isSales && (
              <div style={{ flex: '1 1 180px' }}>
                <label className="lbl" htmlFor="se">Sales Employee</label>
                <select id="se" className="in" value={salesEmployee} onChange={(e) => setSalesEmployee(e.target.value)}>
                  <option value="">Office (no employee)</option>
                  {salesEmployee && !people.data?.rows.some((p) => p.name === salesEmployee) && <option>{salesEmployee}</option>}
                  {people.data?.rows.map((p) => <option key={p.name}>{p.name}</option>)}
                </select>
              </div>
            )}
            <div style={{ flex: '1 1 180px' }}><span className="lbl">Owner</span><div className="in" style={{ display: 'flex', alignItems: 'center', background: 'var(--ground)' }}>{session.user.name}</div></div>
          </div>
          {def.reason && (
            <div>
              <label className="lbl" htmlFor="rs">{def.reason}</label>
              <input id="rs" className="in" value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
          )}
          <div><label className="lbl" htmlFor="rm">Remarks</label><textarea id="rm" className="in" style={{ height: 72, resize: 'vertical' }} value={remarks} onChange={(e) => setRemarks(e.target.value)} /></div>
        </div>
        <div style={{ flex: '1 1 320px', display: 'flex', flexDirection: 'column', gap: 9, fontSize: 14 }}>
          <SumRow label="Total Before Discount" value={inr2(before)} />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <label htmlFor="dp" style={{ color: 'var(--label)' }}>Discount %</label>
            <input id="dp" className="in" style={{ width: 90, height: 32, textAlign: 'right' }} inputMode="decimal" placeholder="0" value={discountPct} aria-invalid={!!fieldError('discountPct') || undefined} onChange={(e) => setDiscountPct(e.target.value)} />
          </div>
          {fieldError('discountPct') && <div className="field-err" style={{ textAlign: 'right' }}>{fieldError('discountPct')}</div>}
          {discountAmt > 0 && <SumRow label="Discount" value={`− ${inr2(discountAmt)}`} />}
          <SumRow label={taxType === 'IGST' ? 'Tax (IGST)' : 'Tax (CGST + SGST)'} value={inr2(taxAmt)} />
          <SumRow label="Rounding" value={inr2(rounding)} />
          <TotalRow value={inr(total)} style={{ marginTop: 2 }} />
        </div>
      </section>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" className="btn" disabled={busy || !bpCode || filled.length === 0} onClick={add}>{busy ? 'Adding…' : addLabel}</button>
          <Link className="btn2" to={docList(type)}>Cancel</Link>
        </div>
        <div style={{ fontSize: 13, color: 'var(--muted)', alignSelf: 'center' }}>
          Checked on Add: active {partnerWord.toLowerCase()} · {def.dueLabel.toLowerCase()} not before posting date · at least one row · quantity above 0 · open posting period{isSales && type !== 'quotation' && type !== 'salesOrder' && type !== 'arDownPayment' ? ' · enough stock' : ''}
        </div>
      </div>
    </>
  );
}
