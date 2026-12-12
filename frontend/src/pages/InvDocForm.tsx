import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import {
  CellError, Difference, FootNote, GridField, LinesCard, RowsBox, SumLine, badRow, cellIn, round2, rowErrorsByKey, stockIn, toNum,
  useStockItems, useWarehouses, whOptions,
} from '../components/inventory-live';
import { Banner, ConfirmBar, ErrorBox, FieldGrid, Loading, PageHeader, Picker, Tag, useToast } from '../components/ui';
import { invDocDef, invDocView } from '../docs';
import { inr2, qty, todayYmd } from '../format';
import { useAction } from '../hooks';
import { useSession } from '../session';

interface Row { key: number; itemCode: string; qty: string; unitCost: string; batch: string }

let rowSeq = 0;
const blankRow = (): Row => ({ key: ++rowSeq, itemCode: '', qty: '', unitCost: '', batch: '' });

/** The words that differ between the four documents. */
const WORDS: Record<string, { rows: string; note: string; foot: string; checks: string }> = {
  transfer: {
    rows: 'Items to move',
    note: 'Stock leaves the first warehouse and arrives in the second',
    foot: '“After” is what each warehouse will hold once the transfer is added. A transfer moves stock, not value.',
    checks: 'two different warehouses · at least one row · quantity above 0 · enough stock · open posting period',
  },
  goodsReceipt: {
    rows: 'Items received',
    note: 'For stock that does not come from a purchase order',
    foot: 'Unit cost starts at the item’s last cost; change it if this stock cost something else. The value is posted to the stock adjustment account.',
    checks: 'a warehouse · at least one row · quantity above 0 · open posting period',
  },
  goodsIssue: {
    rows: 'Items issued',
    note: 'Stock goes down; its cost goes to the stock adjustment account',
    foot: 'Unit cost is the item’s last cost.',
    checks: 'a warehouse · a reason · at least one row · quantity above 0 · enough stock · open posting period',
  },
  counting: {
    rows: 'Counted items',
    note: 'Stock is set to what you counted',
    foot: '“In stock” is what the system holds now; it is read again when you add the count. Items you leave off the count are not changed.',
    checks: 'a warehouse · at least one row · a counted quantity on every row · each item once · open posting period',
  },
};

/** Add one warehouse document: Inventory Transfer, Goods Receipt, Goods Issue or Inventory Counting. */
export default function InvDocForm({ type }: { type: string }) {
  const def = invDocDef(type);
  const words = WORDS[type];
  const session = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const items = useStockItems();
  const whs = useWarehouses();

  const isTransfer = type === 'transfer';
  const isReceipt = type === 'goodsReceipt';
  const isIssue = type === 'goodsIssue';
  const isCounting = type === 'counting';
  const goesOut = isTransfer || isIssue;

  const [warehouse, setWarehouse] = useState('');
  const [toWarehouse, setToWarehouse] = useState('');
  const [postingDate, setPostingDate] = useState(todayYmd());
  const [reason, setReason] = useState('');
  const [reference, setReference] = useState('');
  const [countedBy, setCountedBy] = useState(session.user.name);
  const [remarks, setRemarks] = useState('');
  /** SAP's "Approve = Yes" on a goods issue / receipt: saved as a draft for an approver */
  const [sendForApproval, setSendForApproval] = useState(false);
  const [rows, setRows] = useState<Row[]>(() => [blankRow()]);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [focusQty, setFocusQty] = useState<number | null>(null);

  // stock leaves (or is counted in) a warehouse of the branch chosen in the top bar; a transfer may arrive anywhere
  const active = useMemo(() => (whs.data?.rows ?? []).filter((w) => w.active !== false), [whs.data]);
  const fromList = useMemo(() => active.filter((w) => session.branch === 'All branches' || w.branch === session.branch), [active, session.branch]);
  const toList = active.filter((w) => w.code !== warehouse);
  const branchDefault = session.meta.branches.find((b) => b.name === session.branch)?.defaultWarehouse;

  useEffect(() => {
    if (!whs.data) return;
    setWarehouse((cur) => {
      if (cur && fromList.some((w) => w.code === cur)) return cur;
      if (branchDefault && fromList.some((w) => w.code === branchDefault)) return branchDefault;
      return fromList.length === 1 ? fromList[0].code : '';
    });
  }, [whs.data, fromList, branchDefault]);

  useEffect(() => { if (toWarehouse && toWarehouse === warehouse) setToWarehouse(''); }, [warehouse, toWarehouse]);

  // after an item is picked, go on to its quantity
  useEffect(() => {
    if (focusQty === null) return;
    document.getElementById(`qty-${focusQty}`)?.focus();
    setFocusQty(null);
  }, [focusQty]);

  const itemMap = useMemo(() => new Map((items.data?.rows ?? []).map((i) => [i.code, i])), [items.data]);
  const itemOptions = useMemo(
    () => (items.data?.rows ?? []).map((i) => ({ value: i.code, label: i.name, note: warehouse ? `${qty(stockIn(i, warehouse))} ${i.uom} in stock` : i.uom })),
    [items.data, warehouse],
  );

  /* ----- rows: the last one is always empty, ready for the next item ----- */
  const setRow = (key: number, patch: Partial<Row>) => {
    setAsking(false);
    setRows((list) => {
      const next = list.map((r) => (r.key === key ? { ...r, ...patch } : r));
      return next[next.length - 1].itemCode === '' ? next : [...next, blankRow()];
    });
  };
  const removeRow = (key: number) => {
    setAsking(false);
    setRows((list) => {
      const next = list.filter((r) => r.key !== key);
      return next.length && next[next.length - 1].itemCode === '' ? next : [...next, blankRow()];
    });
  };
  const pickItem = (key: number, code: string) => {
    const item = itemMap.get(code);
    setRow(key, { itemCode: code, unitCost: isReceipt && item ? String(item.lastCost ?? '') : '', ...(item?.managedBy === 'batch' ? {} : { batch: '' }) });
    if (item) setFocusQty(key);
  };

  const filled = rows.filter((r) => r.itemCode);
  const costOf = (r: Row) => {
    const last = itemMap.get(r.itemCode)?.lastCost ?? 0;
    return isReceipt && r.unitCost.trim() !== '' ? toNum(r.unitCost) : last;
  };
  // how much of each item the rows take out, to compare with what is in stock
  const need = new Map<string, number>();
  if (goesOut) for (const r of filled) need.set(r.itemCode, (need.get(r.itemCode) ?? 0) + Math.max(0, toNum(r.qty)));
  const totalValue = round2(filled.reduce((t, r) => t + toNum(r.qty) * costOf(r), 0));
  const counted = filled.filter((r) => r.qty.trim() !== '');
  const differing = counted.filter((r) => round2(toNum(r.qty) - stockIn(itemMap.get(r.itemCode), warehouse)) !== 0);
  const differenceValue = round2(counted.reduce((t, r) => t + (toNum(r.qty) - stockIn(itemMap.get(r.itemCode), warehouse)) * costOf(r), 0));

  /** For a count: one row for every item the system has in this warehouse, ready for the counted quantities. */
  const fillAll = () => {
    const have = new Set(filled.map((r) => r.itemCode));
    const more = (items.data?.rows ?? []).filter((i) => !have.has(i.code) && stockIn(i, warehouse) !== 0).map((i) => ({ ...blankRow(), itemCode: i.code }));
    setRows([...filled, ...more, blankRow()]);
    if (more.length === 0) toast.ok(`Every item in stock in ${warehouse} is already on the count.`);
  };

  const payload = () => ({
    warehouse,
    toWarehouse: isTransfer ? toWarehouse : undefined,
    postingDate: postingDate || undefined,
    reason: isIssue ? reason.trim() : undefined,
    reference: isCounting ? undefined : reference.trim() || undefined,
    countedBy: isCounting ? countedBy.trim() || undefined : undefined,
    remarks: remarks.trim() || undefined,
    sendForApproval: (isIssue || isReceipt) && sendForApproval ? true : undefined,
    lines: filled.map((r) => {
      const batch = itemMap.get(r.itemCode)?.managedBy === 'batch' ? r.batch.trim() || undefined : undefined;
      // a blank count is left out, so the server asks for it instead of reading it as zero
      if (isCounting) return { itemCode: r.itemCode, countedQty: r.qty.trim() === '' ? undefined : r.qty.trim(), batch };
      return { itemCode: r.itemCode, qty: toNum(r.qty), unitCost: isReceipt && r.unitCost.trim() !== '' ? toNum(r.unitCost) : undefined, batch };
    }),
  });

  const sentKeys = useRef<number[]>([]);
  const [add, busy] = useAction(async () => {
    setError(null);
    sentKeys.current = filled.map((r) => r.key);
    const res = await api.post<{ doc: { docNum: number }; label: string }>(`/inventory-docs/${type}`, payload());
    toast.ok(sendForApproval && (isIssue || isReceipt) ? `${res.label} saved as a draft and sent for approval. Stock moves when it is approved.` : `${res.label} added.`);
    navigate(invDocView(type, res.doc.docNum));
  }, (e) => {
    setError(e);
    setAsking(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  const rowErrors = rowErrorsByKey(error?.details?.rows, sentKeys.current);
  const fieldError = (f: string) => (error?.details?.field === f ? error.message : undefined);
  // a message for a box that is on this form goes beside that box; anything else goes on top
  const beside = !!error?.details?.field && ['warehouse', 'toWarehouse', 'reason'].includes(error.details.field) && (isTransfer || error.details.field !== 'toWarehouse') && (isIssue || error.details.field !== 'reason');
  const crumbs = [{ label: 'Home', to: '/' }, { label: 'Inventory' }, { label: def.plural, to: def.path }, { label: 'Add' }];

  if (!session.can('stock', 'Add')) {
    return (
      <>
        <PageHeader title={def.label} crumbs={crumbs} />
        <Banner tone="error" action={<Link className="btn2" to={def.path}>Back to {def.plural}</Link>}>
          Your role ({session.user.role}) may not add {def.plural.toLowerCase()}. Ask an administrator for “Add” on Stock.
        </Banner>
      </>
    );
  }
  if (items.error || whs.error) {
    return (
      <>
        <PageHeader title={def.label} crumbs={crumbs} />
        <ErrorBox error={items.error ?? whs.error ?? 'Could not load the form.'} onRetry={() => { items.reload(); whs.reload(); }} />
      </>
    );
  }
  if (!items.data || !whs.data) {
    return (
      <>
        <PageHeader title={def.label} crumbs={crumbs} />
        <Loading label="Getting warehouses and items…" />
      </>
    );
  }
  if (fromList.length === 0) {
    return (
      <>
        <PageHeader title={def.label} crumbs={crumbs} />
        <Banner tone="warn" action={<Link className="btn2" to={def.path}>Back to {def.plural}</Link>}>
          There is no active warehouse{session.branch !== 'All branches' ? ` for ${session.branch}` : ''}. Ask an administrator to add one, or choose another branch in the top bar.
        </Banner>
      </>
    );
  }

  const whBranch = fromList.find((w) => w.code === warehouse)?.branch;
  // cells after the item box: description, the columns of this document, batch, remove
  const restColumns = (isIssue || isTransfer ? 6 : 5) + 2;
  const confirmText = isTransfer ? `${filled.length} ${filled.length === 1 ? 'item moves' : 'items move'} from ${warehouse || '…'} to ${toWarehouse || '…'}.`
    : isCounting ? `Stock in ${warehouse || '…'} is set to the count for ${filled.length} ${filled.length === 1 ? 'item' : 'items'}; ${differing.length} of them ${differing.length === 1 ? 'differs' : 'differ'} from the system.`
      : `${filled.length} ${filled.length === 1 ? 'item goes' : 'items go'} ${isReceipt ? 'into' : 'out of'} ${warehouse || '…'}, worth ${inr2(totalValue)}.`;

  return (
    <>
      <PageHeader title={def.label} crumbs={crumbs} tag={<Tag tone="gray">New</Tag>} />

      {error && !beside && (
        <ErrorBox title={`Could not add the ${def.label}.`} error={error.details?.rows ? 'Fix the rows marked in red, then press Add again. Nothing was saved.' : error} />
      )}

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
        <FieldGrid style={{ alignItems: 'start' }}>
          <GridField label={isTransfer ? 'From warehouse' : 'Warehouse'} htmlFor="wh" error={fieldError('warehouse')}>
            <select id="wh" className="in" style={{ height: 32 }} value={warehouse} aria-invalid={fieldError('warehouse') ? true : undefined} onChange={(e) => { setWarehouse(e.target.value); setAsking(false); }}>
              <option value="">Choose…</option>
              {whOptions(fromList)}
            </select>
          </GridField>
          {isTransfer && (
            <GridField label="To warehouse" htmlFor="twh" error={fieldError('toWarehouse')}>
              <select id="twh" className="in" style={{ height: 32 }} value={toWarehouse} aria-invalid={fieldError('toWarehouse') ? true : undefined} onChange={(e) => { setToWarehouse(e.target.value); setAsking(false); }}>
                <option value="">Choose…</option>
                {whOptions(toList)}
              </select>
            </GridField>
          )}
          {isIssue && (
            <GridField label="Reason" htmlFor="rs" error={fieldError('reason')} hint="Needed. Say why the stock is going out, for example “Damaged in handling”.">
              <input id="rs" className="in" style={{ height: 32 }} value={reason} aria-invalid={fieldError('reason') ? true : undefined} onChange={(e) => setReason(e.target.value)} />
            </GridField>
          )}
          {isCounting && (
            <GridField label="Counted by" htmlFor="cb">
              <input id="cb" className="in" style={{ height: 32 }} value={countedBy} onChange={(e) => setCountedBy(e.target.value)} />
            </GridField>
          )}
          <GridField label="Branch">
            <div style={{ minHeight: 36, display: 'flex', alignItems: 'center' }}>{whBranch ?? <span style={{ color: 'var(--faint)' }}>From the warehouse</span>}</div>
          </GridField>
        </FieldGrid>
        <FieldGrid style={{ alignItems: 'start' }}>
          <GridField label={isCounting ? 'Count Date' : 'Posting Date'} htmlFor="pd" hint={postingDate ? undefined : 'Left empty, today is used.'}>
            <input id="pd" className="in" style={{ height: 32 }} type="date" value={postingDate} onChange={(e) => setPostingDate(e.target.value)} />
          </GridField>
          {!isCounting && (
            <GridField label="Reference" htmlFor="ref">
              <input id="ref" className="in" style={{ height: 32 }} value={reference} placeholder={isTransfer ? 'For example a site or request number' : 'For example a slip or check number'} onChange={(e) => setReference(e.target.value)} />
            </GridField>
          )}
          <GridField label="Added by">
            <div style={{ minHeight: 36, display: 'flex', alignItems: 'center' }}>{session.user.name}</div>
          </GridField>
        </FieldGrid>
      </section>

      <LinesCard open title={words.rows}
        note={isCounting && warehouse
          ? <>{words.note} · <button type="button" className="link-btn" onClick={fillAll}>List every item in stock in {warehouse}</button></>
          : words.note}>
        <RowsBox>
          <table style={{ fontSize: 13 }}>
            <thead>
              <tr>
                <th>#</th><th>Item No.</th><th>Description</th>
                {isTransfer && <><th className="r">Quantity</th><th>UoM</th><th className="r">From: now</th><th className="r">From: after</th><th className="r">To: after</th></>}
                {isReceipt && <><th className="r">Quantity</th><th>UoM</th><th className="r">Unit Cost</th><th className="r">Total</th></>}
                {isIssue && <><th className="r">In stock</th><th className="r">Quantity</th><th>UoM</th><th className="r">Unit Cost</th><th className="r">Total</th></>}
                {isCounting && <><th>UoM</th><th className="r">In stock</th><th className="r">Counted</th><th className="r">Difference</th></>}
                <th>Batch</th><th aria-label="Remove" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const num = i + 1;
                const errs = rowErrors[r.key] ?? {};
                const bad = !!r.itemCode && Object.keys(errs).length > 0;
                const item = itemMap.get(r.itemCode);
                const empty = !r.itemCode;
                const q = toNum(r.qty);
                const sys = stockIn(item, warehouse);
                const taken = need.get(r.itemCode) ?? 0;
                const short = goesOut && !!warehouse && q > 0 && taken > sys;
                const qtyErr = errs.qty || errs.countedQty;
                const uom = item?.uom ?? '';
                const qtyInput = (
                  <>
                    <input id={`qty-${r.key}`} className="in" style={{ ...cellIn, width: 90, textAlign: 'right' }} inputMode="decimal" value={r.qty}
                      aria-label={`Row ${num} ${isCounting ? 'counted quantity' : 'quantity'}`} aria-invalid={qtyErr ? true : undefined}
                      onChange={(e) => setRow(r.key, { qty: e.target.value })} />
                    {qtyErr ? <CellError right>{qtyErr}</CellError>
                      : short && <div style={{ fontSize: 11, color: '#B45309', fontWeight: 600, marginTop: 3, whiteSpace: 'normal', maxWidth: 150, marginLeft: 'auto' }}>Only {qty(sys)} {uom} in {warehouse}</div>}
                  </>
                );
                return (
                  <tr key={r.key} style={bad ? badRow : undefined}>
                    <td style={empty ? { color: 'var(--faint)' } : undefined}>{num}</td>
                    <td>
                      <Picker value={r.itemCode} options={itemOptions} onPick={(v) => pickItem(r.key, v)} placeholder="Item No." ariaLabel={`Row ${num} item`}
                        width={140} height={34} disabled={!warehouse} invalid={!!errs.itemCode} />
                      <CellError>{errs.itemCode}</CellError>
                    </td>
                    {empty ? (
                      <td colSpan={restColumns} style={{ color: 'var(--faint)', whiteSpace: 'normal' }}>
                        {warehouse ? 'Type an item number or name. A new empty row appears as you fill the last one.' : 'Choose the warehouse first.'}
                      </td>
                    ) : (
                      <>
                        <td style={{ whiteSpace: 'normal', minWidth: 180 }}>{item ? <b>{item.name}</b> : <span style={{ color: 'var(--danger-ink)' }}>Not in the item list</span>}</td>
                        {isTransfer && (
                          <>
                            <td className="r">{qtyInput}</td>
                            <td>{uom}</td>
                            <td className="r">{qty(sys)}</td>
                            <td className="r" style={sys - taken < 0 ? { color: 'var(--danger-ink)', fontWeight: 700 } : undefined}>{qty(sys - taken)}</td>
                            <td className="r">{toWarehouse ? qty(stockIn(item, toWarehouse) + taken) : '–'}</td>
                          </>
                        )}
                        {isReceipt && (
                          <>
                            <td className="r">{qtyInput}</td>
                            <td>{uom}</td>
                            <td className="r">
                              <input className="in" style={{ ...cellIn, width: 100, textAlign: 'right' }} inputMode="decimal" value={r.unitCost} placeholder={String(item?.lastCost ?? 0)}
                                aria-label={`Row ${num} unit cost`} aria-invalid={errs.unitCost ? true : undefined} onChange={(e) => setRow(r.key, { unitCost: e.target.value })} />
                              <CellError right>{errs.unitCost}</CellError>
                            </td>
                            <td className="r">{inr2(round2(q * costOf(r)))}</td>
                          </>
                        )}
                        {isIssue && (
                          <>
                            <td className="r">{qty(sys)}</td>
                            <td className="r">{qtyInput}</td>
                            <td>{uom}</td>
                            <td className="r">{inr2(costOf(r))}</td>
                            <td className="r">{inr2(round2(q * costOf(r)))}</td>
                          </>
                        )}
                        {isCounting && (
                          <>
                            <td>{uom}</td>
                            <td className="r">{qty(sys)}</td>
                            <td className="r">{qtyInput}</td>
                            <td className="r">{r.qty.trim() === '' ? <span style={{ color: 'var(--faint)' }}>–</span> : <Difference d={round2(q - sys)} />}</td>
                          </>
                        )}
                        <td>
                          {item?.managedBy === 'batch' ? (
                            <>
                              <input className="in" style={{ ...cellIn, width: 120 }} value={r.batch} placeholder="Batch No." aria-label={`Row ${num} batch`}
                                aria-invalid={errs.batch ? true : undefined} onChange={(e) => setRow(r.key, { batch: e.target.value })} />
                              <CellError>{errs.batch}</CellError>
                            </>
                          ) : <span style={{ color: 'var(--faint)' }}>–</span>}
                        </td>
                        <td><button type="button" className="tb" style={{ width: 32, height: 32 }} aria-label={`Remove row ${num}`} title="Remove row" onClick={() => removeRow(r.key)}>✕</button></td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
            {(isReceipt || isIssue) && filled.length > 0 && (
              <tfoot>
                <tr style={{ fontWeight: 700, background: 'var(--th-bg)' }}>
                  <td /><td /><td>Total</td>
                  <td colSpan={isIssue ? 4 : 3} />
                  <td className="r">{inr2(totalValue)}</td>
                  <td /><td />
                </tr>
              </tfoot>
            )}
          </table>
        </RowsBox>
        <FootNote>
          {words.foot}{isReceipt ? ' A batch number adds the quantity to that batch, or starts a new one.' : ''}
        </FootNote>
      </LinesCard>

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
        <div style={{ flex: '1 1 400px' }}>
          {(isIssue || isReceipt) && (
            <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13, cursor: 'pointer', marginBottom: 12 }}>
              <input type="checkbox" checked={sendForApproval} onChange={(e) => setSendForApproval(e.target.checked)} style={{ marginTop: 1 }} />
              <span><b>Approve: Yes</b> – send for approval first<br /><span style={{ color: 'var(--muted)' }}>Saved as a draft; stock and the journal move only when an approver approves it (as SAP&apos;s {isIssue ? 'GI' : 'GR'} approval).</span></span>
            </label>
          )}
          <label className="lbl" htmlFor="rm">Remarks</label>
          <textarea id="rm" className="in" style={{ height: 72, resize: 'vertical' }} value={remarks} onChange={(e) => setRemarks(e.target.value)} />
        </div>
        <div style={{ flex: '1 1 320px', display: 'flex', flexDirection: 'column', gap: 9, fontSize: 14 }}>
          <SumLine label="Rows" value={filled.length} />
          {isTransfer && <SumLine label="Moves" value={`${warehouse || '…'} → ${toWarehouse || '…'}`} />}
          {isCounting && <SumLine label="Rows that differ from the system" value={`${differing.length} of ${counted.length}`} />}
          {isCounting && <SumLine strong label="Value of differences" value={differenceValue < 0 ? `– ${inr2(-differenceValue)}` : inr2(differenceValue)} />}
          {(isReceipt || isIssue) && <SumLine strong label="Total" value={inr2(totalValue)} />}
        </div>
      </section>

      {asking ? (
        <ConfirmBar
          title={`Add this ${def.label}?`}
          text={`${confirmText} It is posted at once and cannot be changed or cancelled afterwards.`}
          yes={`Add ${def.label}`} no="Go back" busy={busy} onYes={() => { void add(); }} onNo={() => setAsking(false)}
        />
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="btn" disabled={busy || !warehouse || filled.length === 0} onClick={() => setAsking(true)}>Add</button>
            <Link className="btn2" to={def.path}>Cancel</Link>
          </div>
          <div style={{ fontSize: 13, color: 'var(--muted)', alignSelf: 'center' }}>Checked on Add: {words.checks}</div>
        </div>
      )}
    </>
  );
}
