import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { Async, Banner, ConfirmBar, ErrorBox, FieldGrid, fieldLabel, PageHeader, StatusTag, TableBox, Tag, useToast } from '../components/ui';
import { SumRow, TotalRow } from '../components/sales-core';
import { docCopy, docDef, docList, docView, paymentView } from '../docs';
import { fmtDate, fmtDateTime, inr, inr2, qty, ymd } from '../format';
import { useApi } from '../hooks';
import { PATHS, businessPartner, journalEntry, rtInvoice } from '../paths';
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
  partner: { code: string; name: string; balance: number; creditLimit: number; gstin?: string; phone?: string; billTo?: string; shipTo?: string; state?: string; openOrders: number } | null;
  related: Related[]; journal: number[]; openAmount: number; balanceDue: number; block: string;
  approval: { status: string; template: string; why: string; reason?: string; remark?: string; by: string; decidedBy?: string; decidedAt?: string } | null;
  can: { update: boolean; cancel: boolean; close: boolean; copy: boolean };
}
interface Edit { dueDate: string; bpRef: string; salesEmployee: string; remarks: string; shipTo: string; logistics: Logistics }

const RELATION: Record<Related['relation'], string> = { base: 'Made from', target: 'Copied to', payment: 'Payment' };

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
        const copyTargets = d.can.copy && doc.status === 'open' ? d.meta.copyTo.filter((t) => session.can(docDef(t.type).screen, 'Add')) : [];
        const showOpen = !def.payable && doc.status !== 'cancelled' && doc.status !== 'draft';
        const fieldError = (f: string) => (error?.details?.field === f ? error.message : undefined);
        const retreadNo = doc.source === 'retread' ? doc.sourceRef?.invoiceNo : undefined;
        const startEdit = () => setEdit({ dueDate: ymd(doc.dueDate), bpRef: doc.bpRef || '', salesEmployee: doc.salesEmployee || '', remarks: doc.remarks || '', shipTo: doc.shipTo || '', logistics: { ...doc.logistics } });
        const lg = (edit?.logistics ?? doc.logistics) || {};

        return (
          <>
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
                  {copyTargets.map((t, i) => <Link key={t.type} className={canPay || i > 0 ? 'btn2' : 'btn'} to={docCopy(t.type, type, doc.docNum)}>Copy to {t.label}</Link>)}
                </>
              )}
            />

            {error && !error.details?.field && <ErrorBox error={error} />}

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
                {edit ? <input id="ref" className="in" style={{ height: 36 }} value={edit.bpRef} onChange={(e) => setEdit({ ...edit, bpRef: e.target.value })} /> : <span>{doc.bpRef || '–'}</span>}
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
                    <input id="dd" className="in" style={{ height: 36 }} type="date" value={edit.dueDate} min={ymd(doc.postingDate)} aria-invalid={!!fieldError('dueDate') || undefined} onChange={(e) => setEdit({ ...edit, dueDate: e.target.value })} />
                    {fieldError('dueDate') && <div className="field-err">{fieldError('dueDate')}</div>}
                  </div>
                ) : <span style={d.k === 'overdue' ? { color: '#B91C1C', fontWeight: 600 } : undefined}>{fmtDate(doc.dueDate)}{d.k === 'overdue' ? ' · overdue' : ''}</span>}
                <span style={fieldLabel}>Document Date</span><span>{fmtDate(doc.docDate || doc.postingDate)}</span>
                {isSales && (
                  <>
                    <label htmlFor="se" style={fieldLabel}>Sales Employee</label>
                    {edit ? <input id="se" className="in" style={{ height: 36 }} value={edit.salesEmployee} onChange={(e) => setEdit({ ...edit, salesEmployee: e.target.value })} /> : <span>{doc.salesEmployee || '–'}</span>}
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
              </div>
            </section>

            {(d.related.length > 0 || d.journal.length > 0) && (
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
          </>
        );
      }}
    </Async>
  );
}
