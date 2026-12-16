import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { Async, Banner, ConfirmBar, ErrorBox, FieldGrid, fieldLabel, PageHeader, StatusTag, TableBox, Tag, useToast } from '../components/ui';
import { SumRow, TotalRow } from '../components/sales-core';
import { parseAmount, type MoneyAccount } from '../components/banking-live';
import CopyMenu from '../components/CopyMenu';
import InvoicePrint from '../components/InvoicePrint';
import SalesRetread from '../components/SalesRetread';
import { docCopy, docDef, docList, docView, paymentView } from '../docs';
import { fmtDate, fmtDateTime, inr, inr2, qty, todayYmd, ymd } from '../format';
import { useApi } from '../hooks';
import { PATHS, businessPartner, journalEntry, productionOrder, rtInvoice } from '../paths';
import { useSession } from '../session';

interface DocLine {
  lineNum: number; itemCode: string; description: string; qty: number; openQty: number; uom: string; price: number; discPct: number;
  taxCode: string; taxPct: number; lineTotal: number; warehouse?: string; freeText?: string; baseType?: string; baseDocNum?: number;
}
interface Logistics { dispatchThrough?: string; destination?: string; vehicleNo?: string; eWayBill?: string }
interface Doc {
  docType: string; docNum: number; branch: string; status: string; approval: string; bpCode: string; bpName: string; bpRef?: string;
  postingDate: string; dueDate: string; docDate?: string; salesEmployee?: string; owner?: string; paymentTerms?: string;
  placeOfSupply?: string; taxType?: string; shipTo?: string; logistics?: Logistics; reason?: string; remarks?: string;
  lines: DocLine[]; totalBeforeDiscount: number; discountPct: number; discountAmt: number; taxAmt: number; rounding: number; total: number;
  paidToDate: number; grossProfit?: number; source?: string; sourceRef?: { invoiceNo?: string } | null; createdBy?: string; createdAt?: string;
}
interface Related { relation: 'base' | 'target' | 'payment'; docType?: string; kind?: string; docNum: number; label: string; postingDate: string; total: number; balanceDue: number; status: string }
interface DocResponse {
  doc: Doc; label: string;
  meta: { label: string; side: string; dueLabel: string; copyTo: { type: string; label: string }[]; closable: boolean };
  k: string;
  partner: { code: string; name: string; balance: number; creditLimit: number; gstin?: string; phone?: string; billTo?: string; shipTo?: string; state?: string; stateCode?: string; openOrders: number } | null;
  /** item code → HSN, for the printed tax invoice */
  hsn?: Record<string, string>;
  related: Related[]; journal: number[]; openAmount: number; balanceDue: number; block: string; stock: DocStock;
  /** production orders made for this sales order */
  production: ProductionRef[];
  approval: { status: string; template: string; why: string; reason?: string; remark?: string; by: string; decidedBy?: string; decidedAt?: string } | null;
  can: { update: boolean; cancel: boolean; close: boolean; copy: boolean };
}
export interface ProductionRef { docNum: number; itemCode: string; itemName: string; uom: string; plannedQty: number; completedQty: number; status: string; dueDate: string }
const PRODUCTION_TONE: Record<string, 'amber' | 'blue' | 'green' | 'gray'> = { Planned: 'amber', Released: 'blue', Closed: 'green', Cancelled: 'gray' };

interface StockMove {
  at: string; postingDate: string; itemCode: string; itemName: string; warehouse: string; qtyIn: number; qtyOut: number;
  balance: number | null; doc: string; onBase: { docType: string; docNum: number } | null;
}
/** What the document did to stock: moved it in or out, reserved it on an order, or nothing. */
interface DocStock {
  effect: 'in' | 'out' | 'committed' | 'ordered' | 'none';
  moves: StockMove[];
  /** base documents whose rows moved the stock instead of this one (return → credit memo, …) */
  copiedFrom: { docType: string; docNum: number; label: string }[];
}
interface Edit { dueDate: string; bpRef: string; salesEmployee: string; remarks: string; shipTo: string; logistics: Logistics }

const RELATION: Record<Related['relation'], string> = { base: 'Made from', target: 'Copied to', payment: 'Payment' };

/**
 * The Stock section: where the goods of this document went. Shows the stock moves it made and, for rows
 * copied from a delivery, return or goods receipt, the move made on that document instead (so a credit
 * memo copied from a return points at the return that brought the stock back).
 */
function StockSection({ d, label }: { d: DocResponse; label: string }) {
  const { doc, stock } = d;
  const uom = (code: string) => doc.lines.find((l) => l.itemCode === code)?.uom ?? '';
  const ownMoves = stock.moves.filter((m) => !m.onBase);
  const showBalance = stock.moves.some((m) => m.balance !== null);
  const notes: ReactNode[] = [];

  if (stock.effect === 'none') {
    notes.push(`A ${label} does not move stock.`);
  } else if (stock.effect === 'committed' || stock.effect === 'ordered') {
    const word = stock.effect === 'committed' ? 'committed to this customer' : 'on order from this vendor';
    const open = doc.lines.filter((l) => l.openQty > 0 && l.warehouse);
    if (doc.status === 'draft') notes.push('Nothing is reserved until the draft is approved and added.');
    else if (doc.status !== 'open' || !open.length) notes.push(`Nothing is ${word} any more.`);
    else notes.push(<>Stock does not move yet: {open.map((l, i) => <span key={l.lineNum}>{i ? ', ' : ''}<b>{qty(l.openQty)} {l.uom}</b> of {l.itemCode} in {l.warehouse}</span>)} {open.length === 1 ? 'is' : 'are'} {word} until {stock.effect === 'committed' ? 'delivered' : 'received'}.</>);
  } else {
    const verb = stock.effect === 'in' ? 'came in' : 'left the warehouse';
    for (const b of stock.copiedFrom) {
      notes.push(<>Rows copied from <Link to={docView(b.docType, b.docNum)} style={{ fontWeight: 600 }}>{b.label}</Link>: the stock {verb} on that document, so this {label} does not move it again.</>);
    }
    if (doc.status === 'draft') notes.push('Stock moves when the draft is approved and added.');
    else if (!stock.moves.length) notes.push('No stock moved: the items on this document are not kept in stock.');
    else if (ownMoves.length && doc.status === 'cancelled') notes.push('The document was cancelled, so its stock moves were reversed.');
  }

  return (
    <section className="card no-print" style={{ overflow: 'hidden' }}>
      <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--line)', fontWeight: 700 }}>Stock</div>
      {notes.length > 0 && (
        <div style={{ padding: '12px 20px', display: 'flex', flexDirection: 'column', gap: 6, fontSize: 14, color: 'var(--text-2)', borderBottom: stock.moves.length ? '1px solid var(--line-soft)' : 0 }}>
          {notes.map((n, i) => <div key={i}>{n}</div>)}
        </div>
      )}
      {stock.moves.length > 0 && (
        <TableBox>
          <table style={{ fontSize: 13 }}>
            <thead><tr><th>Date</th><th>Moved by</th><th>Item</th><th>Warehouse</th><th className="r">In</th><th className="r">Out</th>{showBalance && <th className="r">Stock after</th>}</tr></thead>
            <tbody>
              {stock.moves.map((m, i) => (
                <tr key={i}>
                  <td>{fmtDate(m.postingDate || m.at)}</td>
                  <td>{m.onBase ? <Link to={docView(m.onBase.docType, m.onBase.docNum)} style={{ fontWeight: 600 }}>{m.doc}</Link> : <span style={{ fontWeight: 600 }}>{m.doc}</span>}</td>
                  <td><span style={{ fontWeight: 600 }}>{m.itemCode}</span> <span style={{ color: 'var(--muted)' }}>{m.itemName}</span></td>
                  <td>{m.warehouse}</td>
                  <td className="r" style={{ color: m.qtyIn ? '#166534' : undefined, fontWeight: m.qtyIn ? 600 : undefined }}>{m.qtyIn ? `+ ${qty(m.qtyIn)} ${uom(m.itemCode)}` : ''}</td>
                  <td className="r" style={{ color: m.qtyOut ? 'var(--danger-ink)' : undefined, fontWeight: m.qtyOut ? 600 : undefined }}>{m.qtyOut ? `− ${qty(m.qtyOut)} ${uom(m.itemCode)}` : ''}</td>
                  {showBalance && <td className="r">{m.balance === null ? '–' : qty(m.balance)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </TableBox>
      )}
    </section>
  );
}

/**
 * Pay the customer back the credit left on an A/R credit memo (cash or bank transfer). The server adds
 * an Outgoing Payment marked as a refund; the credit memo closes when no credit is left.
 */
function RefundForm({ d, onDone, onClose }: { d: DocResponse; onDone: (paymentNo: number) => void; onClose: () => void }) {
  const accounts = useApi<{ rows: MoneyAccount[] }>('/lookup/money-accounts');
  const [amount, setAmount] = useState(String(d.balanceDue));
  const [means, setMeans] = useState<'cash' | 'bank'>('cash');
  const [account, setAccount] = useState('');
  const [reference, setReference] = useState('');
  const [postingDate, setPostingDate] = useState(todayYmd());
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const list = (accounts.data?.rows ?? []).filter((a) => a.kind === means);
  const accountValue = account && list.some((a) => a.code === account) ? account : list[0]?.code || '';
  const n = parseAmount(amount);
  const problem = n === null ? 'Type a number' : n <= 0 ? 'Type the amount to pay back' : n > d.balanceDue + 0.005 ? `More than the ${inr2(d.balanceDue)} credit left` : '';
  const field = (f: string) => (error?.details?.field === f ? error.message : undefined);

  async function submit() {
    if (problem || (means === 'bank' && !reference.trim())) {
      setError(new ApiError(400, problem || 'Type the bank reference / UTR of the transfer.', { field: problem ? 'amount' : 'reference' }));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ payment: { docNum: number } }>(`/credit-memos/${d.doc.docNum}/refund`, {
        postingDate, cash: means === 'cash' ? n : 0, transfer: means === 'bank' ? n : 0,
        cashAccount: means === 'cash' ? accountValue || undefined : undefined,
        bankAccount: means === 'bank' ? accountValue || undefined : undefined,
        reference: reference.trim() || undefined, remarks: remarks.trim() || undefined,
      });
      onDone(res.payment.docNum);
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, 'Something went wrong. Nothing was paid; try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card no-print" style={{ padding: '18px 24px', display: 'flex', flexDirection: 'column', gap: 14, borderColor: 'var(--line)' }}>
      <div>
        <div style={{ fontWeight: 700, fontSize: 16 }}>Refund the credit to {d.doc.bpName}</div>
        <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>
          Records the money paid back as an Outgoing Payment. The customer's balance goes back up by the amount, and the credit memo closes when no credit is left.
        </div>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-start' }}>
        <div style={{ flex: '1 1 150px' }}>
          <label className="lbl" htmlFor="rf-amt">Amount</label>
          <input id="rf-amt" className="in" inputMode="decimal" style={{ textAlign: 'right' }} value={amount} disabled={busy} aria-invalid={problem || field('amount') ? true : undefined}
            onChange={(e) => setAmount(e.target.value)} />
          <div style={{ fontSize: 12, color: problem ? '#b91c1c' : 'var(--muted)', marginTop: 4, fontWeight: problem ? 600 : 400 }}>{problem || `Credit left ${inr2(d.balanceDue)}`}</div>
        </div>
        <div style={{ flex: '1 1 150px' }}>
          <span className="lbl">Paid by</span>
          <div style={{ display: 'flex', gap: 14, height: 40, alignItems: 'center', fontSize: 14 }}>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="radio" name="rf-means" checked={means === 'cash'} disabled={busy} onChange={() => setMeans('cash')} /> Cash</label>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="radio" name="rf-means" checked={means === 'bank'} disabled={busy} onChange={() => setMeans('bank')} /> Bank transfer</label>
          </div>
        </div>
        <div style={{ flex: '1 1 200px' }}>
          <label className="lbl" htmlFor="rf-acc">{means === 'cash' ? 'Cash account' : 'Bank account'}</label>
          <select id="rf-acc" className="in" value={accountValue} disabled={busy || list.length === 0} onChange={(e) => setAccount(e.target.value)}>
            {list.length === 0 && <option value="">{accounts.loading ? 'Loading…' : 'The usual account'}</option>}
            {list.map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}
          </select>
        </div>
        {means === 'bank' && (
          <div style={{ flex: '1 1 160px' }}>
            <label className="lbl" htmlFor="rf-ref">Reference / UTR</label>
            <input id="rf-ref" className="in" value={reference} maxLength={60} disabled={busy} aria-invalid={field('reference') ? true : undefined} onChange={(e) => setReference(e.target.value)} />
          </div>
        )}
        <div style={{ flex: '1 1 150px' }}>
          <label className="lbl" htmlFor="rf-date">Posting Date</label>
          <input id="rf-date" className="in" type="date" value={postingDate} disabled={busy} onChange={(e) => setPostingDate(e.target.value)} />
        </div>
      </div>
      <div>
        <label className="lbl" htmlFor="rf-rm">Remarks</label>
        <input id="rf-rm" className="in" value={remarks} maxLength={300} disabled={busy} placeholder={`Refund of A/R Credit Memo ${d.doc.docNum}`} onChange={(e) => setRemarks(e.target.value)} />
      </div>
      {error && <ErrorBox title="Not refunded." error={error} />}
      <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
        <button type="button" className="btn2" disabled={busy} onClick={onClose}>Close</button>
        <button type="button" className="btn" disabled={busy || !!problem} onClick={() => void submit()}>{busy ? 'Refunding…' : `Refund ${n && !problem ? inr2(n) : ''}`}</button>
      </div>
    </section>
  );
}

/** One saved document, with what can still be done to it: update the header, copy to the next document, cancel, close. */
export default function DocView({ type }: { type: string }) {
  const def = docDef(type);
  const { docNum } = useParams();
  const session = useSession();
  const toast = useToast();
  const state = useApi<DocResponse>(`/docs/${type}/${docNum}`);
  const [confirm, setConfirm] = useState<'cancel' | 'close' | null>(null);
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [refunding, setRefunding] = useState(false);
  const isSales = def.side === 'sales';
  const partnerWord = isSales ? 'Customer' : 'Vendor';

  async function act(what: 'cancel' | 'close', label: string) {
    setBusy(true);
    setError(null);
    try {
      await api.post(`/docs/${type}/${docNum}/${what}`);
      toast.ok(what === 'cancel' ? `${label} cancelled.` : `${label} closed.`);
      setConfirm(null);
      session.refreshApprovals();
      state.reload();
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, 'Something went wrong. Nothing was changed; try again.'));
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  }

  async function update(label: string) {
    if (!edit) return;
    setBusy(true);
    setError(null);
    try {
      await api.put(`/docs/${type}/${docNum}`, edit);
      toast.ok(`${label} updated.`);
      setEdit(null);
      state.reload();
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, 'Something went wrong. Nothing was changed; try again.'));
    } finally {
      setBusy(false);
    }
  }

  const crumbs = [{ label: 'Home', to: '/' }, { label: def.group }, { label: def.plural, to: docList(type) }, { label: String(docNum) }];

  return (
    <Async state={state} label={`Opening ${def.label} ${docNum}…`}>
      {(d) => {
        const { doc, partner, approval } = d;
        const payKind = isSales ? 'incoming' : 'outgoing';
        const canPay = def.payable && doc.status === 'open' && d.balanceDue > 0 && type !== 'arCreditMemo' && session.can(isSales ? 'pay' : 'vpay', 'Add');
        const payTo = `${isSales ? PATHS.Payment : PATHS.OutgoingPayment}?bp=${encodeURIComponent(doc.bpCode)}&doc=${type}:${doc.docNum}`;
        // an open credit memo is closed by using its credit against an invoice, or by paying it back
        const creditLeft = type === 'arCreditMemo' && doc.status === 'open' && d.balanceDue > 0;
        const canUseCredit = creditLeft && session.can('pay', 'Add');
        const canRefund = creditLeft && session.can('vpay', 'Add');
        const canProduce = type === 'salesOrder' && doc.status === 'open' && session.can('prod', 'Add');
        // the server says when copying is allowed (a closed A/R Invoice can still become a credit memo)
        const copyTargets = d.can.copy ? d.meta.copyTo.filter((t) => session.can(docDef(t.type).screen, 'Add')) : [];
        // "Open Qty" is what can still be copied to the next document, so a document that copies to nothing (a credit memo) has none
        const showOpen = !def.payable && d.meta.copyTo.length > 0 && doc.status !== 'cancelled' && doc.status !== 'draft';
        const fieldError = (f: string) => (error?.details?.field === f ? error.message : undefined);
        const retreadNo = doc.source === 'retread' ? doc.sourceRef?.invoiceNo : undefined;
        const startEdit = () => setEdit({ dueDate: ymd(doc.dueDate), bpRef: doc.bpRef || '', salesEmployee: doc.salesEmployee || '', remarks: doc.remarks || '', shipTo: doc.shipTo || '', logistics: { ...doc.logistics } });
        const lg = (edit?.logistics ?? doc.logistics) || {};
        // A/R invoices and credit memos print in the SAP tax-invoice layout; other documents print the screen
        const printable = type === 'arInvoice' || type === 'arCreditMemo';
        const branchInfo = session.meta.branches.find((b) => b.name === doc.branch);

        return (
          <>
            <div className={printable ? 'print-hide' : undefined}>
            <PageHeader
              title={d.label}
              tag={<StatusTag k={d.k} approval={doc.approval} />}
              crumbs={crumbs}
              actions={edit ? (
                <>
                  <button type="button" className="btn2" disabled={busy} onClick={() => { setEdit(null); setError(null); }}>Discard changes</button>
                  <button type="button" className="btn" disabled={busy} onClick={() => update(d.label)}>{busy ? 'Updating…' : 'Update'}</button>
                </>
              ) : (
                <>
                  <button type="button" className="btn2" onClick={() => window.print()}>Print</button>
                  {d.can.update && <button type="button" className="btn2" onClick={startEdit}>Edit</button>}
                  {d.can.close && d.meta.closable && doc.status === 'open' && <button type="button" className="btn2" onClick={() => setConfirm('close')}>Close</button>}
                  {d.can.cancel && <button type="button" className="btn2" style={{ color: 'var(--danger-ink)' }} onClick={() => setConfirm('cancel')}>Cancel document</button>}
                  {canPay && <Link className="btn" to={payTo}>{isSales ? 'Receive payment' : 'Pay vendor'}</Link>}
                  {canUseCredit && <Link className="btn2" to={`${PATHS.Payment}?bp=${encodeURIComponent(doc.bpCode)}&doc=arCreditMemo:${doc.docNum}`}>Use against invoice</Link>}
                  {canRefund && <button type="button" className="btn" disabled={refunding} onClick={() => setRefunding(true)}>Refund</button>}
                  <CopyMenu targets={[
                    ...copyTargets.map((t) => ({ label: `Copy to ${t.label}`, to: docCopy(t.type, type, doc.docNum) })),
                    ...(canProduce ? [
                      { label: 'Copy to Production Order', to: `${PATHS.ProductionOrder}?salesOrder=${doc.docNum}`, note: 'Make the items that have a Bill of Materials' },
                      { label: 'Copy to Special Production Orders', to: `${PATHS.ProductionOrder}?salesOrder=${doc.docNum}&kind=Special`, note: 'One order per row, components typed per job (as in SAP)' },
                    ] : []),
                  ]} />
                </>
              )}
            />

            {error && !error.details?.field && <ErrorBox error={error} />}

            {refunding && canRefund && (
              <RefundForm d={d} onClose={() => setRefunding(false)}
                onDone={(n) => { setRefunding(false); toast.ok(`Refund added as Outgoing Payment ${n}.`); state.reload(); }} />
            )}

            {confirm === 'cancel' && (
              <ConfirmBar danger busy={busy} title={`Cancel ${d.label}?`} yes="Yes, cancel it" no="Keep it" onYes={() => act('cancel', d.label)} onNo={() => setConfirm(null)}
                text={doc.status === 'draft' ? 'The draft and its approval request are withdrawn.' : `${def.stockNote} are reversed, and so is its journal entry. This cannot be undone; the number is not used again.`} />
            )}
            {confirm === 'close' && (
              <ConfirmBar busy={busy} title={`Close ${d.label}?`} yes="Yes, close it" no="Keep it open" onYes={() => act('close', d.label)} onNo={() => setConfirm(null)}
                text={`The open quantity (${inr(d.openAmount)}) will no longer wait to be ${isSales ? 'delivered' : 'received'}. A closed document cannot be reopened.`} />
            )}

            {approval?.status === 'pending' && (
              <Banner tone="warn" action={session.can('appr', 'View') ? <Link className="btn2" to={PATHS.Approvals}>Approval Requests</Link> : undefined}>
                <b>Waiting for approval – {approval.template}.</b> {approval.why} Asked by {approval.by}. Nothing is posted until an approver decides.
              </Banner>
            )}
            {approval?.status === 'rejected' && (
              <Banner tone="error"><b>Rejected by {approval.decidedBy}{approval.decidedAt ? ` on ${fmtDateTime(approval.decidedAt)}` : ''}.</b> {approval.reason} This draft was not posted; add a new document with the changes asked for.</Banner>
            )}
            {approval?.status === 'approved' && (
              <Banner tone="success"><b>Approved by {approval.decidedBy}{approval.decidedAt ? ` on ${fmtDateTime(approval.decidedAt)}` : ''}</b> ({approval.template}).{approval.remark ? ` ${approval.remark}` : ''}</Banner>
            )}
            {doc.status === 'cancelled' && <Banner tone="note">This document is cancelled. Its stock and accounting effects were reversed.</Banner>}
            {doc.status === 'open' && d.block && !edit && <Banner tone="info"><b>It cannot be cancelled.</b> {d.block}</Banner>}
            {retreadNo && <Banner tone="info" action={session.can('rt', 'View') ? <Link className="btn2" to={rtInvoice(retreadNo)}>Open {retreadNo}</Link> : undefined}>Made by the retreading workflow as <b>{retreadNo}</b>. The tyre details are on the retread invoice.</Banner>}

            <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
              <FieldGrid style={{ flex: '1 1 420px' }}>
                <span style={fieldLabel}>{partnerWord}</span>
                <span>{session.can('cust', 'View') ? <Link to={businessPartner(doc.bpCode)} style={{ fontWeight: 600 }}>{doc.bpCode}</Link> : <b>{doc.bpCode}</b>}</span>
                <span style={fieldLabel}>Name</span><span style={{ fontWeight: 600 }}>{doc.bpName}</span>
                {partner && (
                  <>
                    <span style={fieldLabel}>{isSales ? 'Balance / Credit limit' : 'We owe'}</span>
                    <span>{isSales ? <><b style={partner.creditLimit && partner.balance > partner.creditLimit ? { color: 'var(--danger-ink)' } : undefined}>{inr(partner.balance)}</b> / {partner.creditLimit ? inr(partner.creditLimit) : 'no limit'}</> : inr(partner.balance)}</span>
                    {partner.gstin && <><span style={fieldLabel}>GSTIN</span><span>{partner.gstin}</span></>}
                  </>
                )}
                <label htmlFor="ref" style={fieldLabel}>{partnerWord} Ref. No.</label>
                {edit ? <input id="ref" className="in" style={{ height: 32 }} value={edit.bpRef} onChange={(e) => setEdit({ ...edit, bpRef: e.target.value })} /> : <span>{doc.bpRef || '–'}</span>}
                <span style={fieldLabel}>Branch</span><span>{doc.branch}{doc.placeOfSupply && doc.placeOfSupply !== partner?.state ? ` · place of supply ${doc.placeOfSupply}` : ''}</span>
                <label htmlFor="st" style={fieldLabel}>Ship To</label>
                {edit ? <textarea id="st" className="in" style={{ height: 56, resize: 'vertical' }} value={edit.shipTo} onChange={(e) => setEdit({ ...edit, shipTo: e.target.value })} /> : <span>{doc.shipTo || partner?.shipTo || '–'}</span>}
              </FieldGrid>
              <FieldGrid style={{ flex: '1 1 360px' }}>
                <span style={fieldLabel}>No.</span><span style={{ fontWeight: 600 }}>{doc.docNum}</span>
                <span style={fieldLabel}>Posting Date</span><span>{fmtDate(doc.postingDate)}</span>
                <label htmlFor="dd" style={fieldLabel}>{d.meta.dueLabel}</label>
                {edit ? (
                  <div>
                    <input id="dd" className="in" style={{ height: 32 }} type="date" value={edit.dueDate} min={ymd(doc.postingDate)} aria-invalid={!!fieldError('dueDate') || undefined} onChange={(e) => setEdit({ ...edit, dueDate: e.target.value })} />
                    {fieldError('dueDate') && <div className="field-err">{fieldError('dueDate')}</div>}
                  </div>
                ) : <span style={d.k === 'overdue' ? { color: '#B91C1C', fontWeight: 600 } : undefined}>{fmtDate(doc.dueDate)}{d.k === 'overdue' ? ' · overdue' : ''}</span>}
                <span style={fieldLabel}>Document Date</span><span>{fmtDate(doc.docDate || doc.postingDate)}</span>
                {isSales && (
                  <>
                    <label htmlFor="se" style={fieldLabel}>Sales Employee</label>
                    {edit ? <input id="se" className="in" style={{ height: 32 }} value={edit.salesEmployee} onChange={(e) => setEdit({ ...edit, salesEmployee: e.target.value })} /> : <span>{doc.salesEmployee || '–'}</span>}
                  </>
                )}
                <span style={fieldLabel}>Payment Terms</span><span>{doc.paymentTerms || '–'}</span>
                <span style={fieldLabel}>Added by</span><span>{doc.createdBy || doc.owner || '–'}{doc.createdAt ? ` · ${fmtDateTime(doc.createdAt)}` : ''}</span>
              </FieldGrid>
            </section>

            <section className="card" style={{ overflow: 'hidden' }}>
              <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--line)', fontWeight: 700 }}>Contents</div>
              <TableBox>
                <table style={{ fontSize: 13 }}>
                  <thead><tr><th>#</th><th>Item No.</th><th>Description</th><th className="r">Quantity</th>{showOpen && <th className="r">Open Qty</th>}<th>UoM</th><th className="r">Unit Price</th><th className="r">Disc. %</th><th>Tax Code</th><th className="r">Total</th><th>Warehouse</th><th>From</th></tr></thead>
                  <tbody>
                    {doc.lines.map((l) => (
                      <tr key={l.lineNum}>
                        <td>{l.lineNum}</td>
                        <td style={{ fontWeight: 600 }}>{l.itemCode}</td>
                        <td>{l.description}{l.freeText && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{l.freeText}</div>}</td>
                        <td className="r">{qty(l.qty)}</td>
                        {showOpen && <td className="r" style={l.openQty > 0 ? { fontWeight: 600 } : { color: 'var(--muted)' }}>{qty(l.openQty)}</td>}
                        <td>{l.uom}</td>
                        <td className="r">{inr2(l.price)}</td>
                        <td className="r">{l.discPct ? l.discPct : '–'}</td>
                        <td>{l.taxCode}</td>
                        <td className="r">{inr2(l.lineTotal)}</td>
                        <td>{l.warehouse || '–'}</td>
                        <td>{l.baseType && l.baseDocNum ? <Link to={docView(l.baseType, l.baseDocNum)}>{l.baseDocNum}</Link> : '–'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableBox>
            </section>

            <StockSection d={d} label={def.label} />

            {(def.logistics || edit) && (edit || lg.dispatchThrough || lg.destination || lg.vehicleNo || lg.eWayBill) && (
              <section className="card" style={{ padding: '18px 24px' }}>
                <div style={{ fontWeight: 700, marginBottom: 12 }}>Logistics</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px 20px', fontSize: 14 }}>
                  {([['dispatchThrough', 'Dispatch Through'], ['destination', 'Destination'], ['vehicleNo', 'Vehicle No.'], ['eWayBill', 'e-Way Bill No.']] as [keyof Logistics, string][]).map(([key, label]) => (
                    <div key={key} style={{ flex: '1 1 200px' }}>
                      <label className="lbl" htmlFor={`lg-${key}`}>{label}</label>
                      {edit ? <input id={`lg-${key}`} className="in" value={edit.logistics[key] || ''} onChange={(e) => setEdit({ ...edit, logistics: { ...edit.logistics, [key]: e.target.value } })} /> : <div id={`lg-${key}`}>{lg[key] || '–'}</div>}
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
              <div style={{ flex: '1 1 420px', display: 'flex', flexDirection: 'column', gap: 14, fontSize: 14 }}>
                {doc.reason && <div><span className="lbl">{def.reason || 'Reason'}</span><div>{doc.reason}</div></div>}
                <div>
                  <label className="lbl" htmlFor="rm">Remarks</label>
                  {edit ? <textarea id="rm" className="in" style={{ height: 72, resize: 'vertical' }} value={edit.remarks} onChange={(e) => setEdit({ ...edit, remarks: e.target.value })} /> : <div id="rm" style={{ whiteSpace: 'pre-wrap' }}>{doc.remarks || '–'}</div>}
                </div>
                {isSales && doc.grossProfit !== undefined && session.can('rep', 'View') && (
                  <div className="no-print"><span className="lbl">Gross Profit</span><div style={{ fontWeight: 700, color: doc.grossProfit < 0 ? 'var(--danger-ink)' : '#166534' }}>{inr(doc.grossProfit)}</div></div>
                )}
              </div>
              <div style={{ flex: '1 1 320px', display: 'flex', flexDirection: 'column', gap: 9, fontSize: 14 }}>
                <SumRow label="Total Before Discount" value={inr2(doc.totalBeforeDiscount)} />
                {doc.discountAmt > 0 && <SumRow label={`Discount ${doc.discountPct}%`} value={`− ${inr2(doc.discountAmt)}`} />}
                <SumRow label={doc.taxType === 'IGST' ? 'Tax (IGST)' : 'Tax (CGST + SGST)'} value={inr2(doc.taxAmt)} />
                {doc.rounding !== 0 && <SumRow label="Rounding" value={inr2(doc.rounding)} />}
                <TotalRow value={inr(doc.total)} style={{ marginTop: 2 }} />
                {def.payable && doc.status !== 'draft' && doc.status !== 'cancelled' && (
                  <>
                    <SumRow label={type === 'arCreditMemo' ? 'Applied' : 'Paid to date'} value={inr2(doc.paidToDate)} />
                    <SumRow label="Balance due" value={<b style={d.balanceDue > 0 && d.k === 'overdue' ? { color: '#B91C1C' } : undefined}>{inr2(d.balanceDue)}</b>} />
                  </>
                )}
                {showOpen && doc.status === 'open' && <SumRow label={def.openLabel} value={<b>{inr(d.openAmount)}</b>} />}
                {type === 'arCreditMemo' && doc.status !== 'draft' && doc.status !== 'cancelled' && (
                  <>
                    {doc.paidToDate > 0 && <SumRow label="Used / refunded" value={inr2(doc.paidToDate)} />}
                    <SumRow label={def.openLabel} value={<b>{inr2(d.balanceDue)}</b>} />
                    {doc.status === 'open' && (
                      <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.5 }}>
                        Open means credit is left on it. The customer's balance is already lower by it. It closes when the credit is used against an invoice (Use against invoice) or paid back (Refund).
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>

            {type === 'salesOrder' && doc.status !== 'cancelled' && doc.status !== 'draft' && session.can('rt', 'View') && <SalesRetread docNum={doc.docNum} open={doc.status === 'open'} />}

            {(d.related.length > 0 || d.journal.length > 0 || (d.production?.length ?? 0) > 0) && (
              <section className="card no-print" style={{ overflow: 'hidden' }}>
                <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--line)', fontWeight: 700 }}>Related documents</div>
                <TableBox>
                  <table style={{ fontSize: 13 }}>
                    <thead><tr><th>Link</th><th>Document</th><th>Posting date</th><th className="r">Amount</th><th>Status</th></tr></thead>
                    <tbody>
                      {d.related.map((r) => (
                        <tr key={`${r.relation}:${r.docType ?? r.kind}:${r.docNum}`}>
                          <td style={{ color: 'var(--label)' }}>{RELATION[r.relation]}</td>
                          <td><Link to={r.relation === 'payment' ? paymentView(r.kind || payKind, r.docNum) : docView(r.docType || type, r.docNum)} style={{ fontWeight: 600 }}>{r.label}</Link></td>
                          <td>{fmtDate(r.postingDate)}</td>
                          <td className="r">{inr(r.total)}</td>
                          <td>{r.relation === 'payment' ? <Tag tone={r.status === 'cancelled' ? 'gray' : 'green'}>{r.status === 'cancelled' ? 'Cancelled' : 'Posted'}</Tag> : <StatusTag k={r.status} />}</td>
                        </tr>
                      ))}
                      {(d.production ?? []).map((p) => (
                        <tr key={`po:${p.docNum}`}>
                          <td style={{ color: 'var(--label)' }}>Production</td>
                          <td>
                            <Link to={productionOrder(p.docNum)} style={{ fontWeight: 600 }}>Production Order {p.docNum}</Link>
                            <div style={{ fontSize: 12, color: 'var(--muted)' }}>{p.itemCode} · {p.itemName}</div>
                          </td>
                          <td>Due {fmtDate(p.dueDate)}</td>
                          <td className="r">{qty(p.completedQty)} of {qty(p.plannedQty)} {p.uom} made</td>
                          <td><Tag tone={PRODUCTION_TONE[p.status] ?? 'gray'}>{p.status}</Tag></td>
                        </tr>
                      ))}
                      {session.can('fin', 'View') && d.journal.map((num) => (
                        <tr key={`je:${num}`}>
                          <td style={{ color: 'var(--label)' }}>Accounting</td>
                          <td><Link to={journalEntry(num)} style={{ fontWeight: 600 }}>Journal Entry {num}</Link></td>
                          <td colSpan={3} style={{ color: 'var(--muted)' }}>Made by the system when this document was posted{doc.status === 'cancelled' ? ' or cancelled' : ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TableBox>
              </section>
            )}
            </div>
            {printable && (
              <div className="print-only">
                <InvoicePrint
                  doc={doc}
                  company={session.meta.company}
                  party={partner}
                  hsn={d.hsn || {}}
                  branch={branchInfo ? { state: branchInfo.state, stateCode: branchInfo.stateCode } : undefined}
                  bases={d.related.filter((r) => r.relation === 'base').map((r) => ({ docType: r.docType || '', docNum: r.docNum }))}
                />
              </div>
            )}
          </>
        );
      }}
    </Async>
  );
}
