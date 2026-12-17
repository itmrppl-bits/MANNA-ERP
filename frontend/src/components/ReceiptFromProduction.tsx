import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import { Async, EmptyState, ErrorBox, Field, useToast } from './ui';
import { qty, todayYmd } from '../format';
import { useAction, useApi } from '../hooks';
import { invDocView } from '../docs';

interface Order { jobCard?: string; docNum: number; itemCode: string; itemName: string; uom: string; plannedQty: number; completedQty: number; warehouse: string; customerName?: string; kind?: string }

/**
 * SAP's "Receipt from Production": a goods receipt made from a released production order. It is the same as
 * Report completion on the order: the product comes in, the components go out (Issue for Production), and both
 * are linked to the order. A plain goods receipt cannot be linked to an order afterwards (as in SAP).
 */
export default function ReceiptFromProduction({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const navigate = useNavigate();
  const orders = useApi<{ rows: Order[] }>('/production-orders?status=Released');
  const [pick, setPick] = useState<number | null>(null);
  const [done, setDone] = useState('');
  const [date, setDate] = useState(todayYmd());
  const [error, setError] = useState<ApiError | null>(null);
  // a retread tyre's own order closes from its job card, not here
  const open = (orders.data?.rows ?? []).filter((o) => o.completedQty < o.plannedQty && !o.jobCard);
  const chosen = open.find((o) => o.docNum === pick);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const [save, saving] = useAction(async () => {
    if (!chosen) return;
    setError(null);
    const res = await api.post<{ order: { postings: { goodsReceipt: number; goodsIssue?: number }[] } }>(`/production-orders/${chosen.docNum}/complete`, { qty: done, postingDate: date || undefined });
    const last = res.order.postings[res.order.postings.length - 1];
    toast.ok(`Goods Receipt ${last.goodsReceipt} made from Production Order ${chosen.docNum}${last.goodsIssue ? `; Goods Issue ${last.goodsIssue} took the components` : ''}.`);
    navigate(invDocView('goodsReceipt', last.goodsReceipt));
  }, setError);

  return (
    <div className="dlg-wrap no-print">
      <div className="dlg-backdrop" aria-hidden="true" onClick={onClose} />
      <div className="dlg" role="dialog" aria-modal="true" aria-label="Receipt from Production" style={{ width: 'min(720px, 100%)', maxHeight: '86vh' }}>
        <div className="dlg-head"><h2>Receipt from Production</h2><button type="button" className="tb" aria-label="Close" onClick={onClose}>✕</button></div>
        <div className="dlg-body">
          <div style={{ fontSize: 13, color: 'var(--muted)' }}>Choose a released production order. Its product comes into stock and its components go out, both linked to the order, as SAP&apos;s Receipt from Production.</div>
          <Async state={orders} label="Loading released production orders…" bare rows={3}>
            {() => (open.length === 0 ? <EmptyState title="No released production orders" text="Release a production order first, under Production › Production Orders." /> : (
              <div style={{ border: '1px solid var(--line)', borderRadius: 8, overflow: 'auto', maxHeight: 260 }}>
                <table>
                  <thead><tr><th /><th>Order</th><th>Product</th><th className="r">Left to receive</th><th>Into</th></tr></thead>
                  <tbody>
                    {open.map((o) => {
                      const left = Math.round((o.plannedQty - o.completedQty) * 100) / 100;
                      return (
                        <tr key={o.docNum} className="click" onClick={() => { setPick(o.docNum); setDone(String(left)); setError(null); }}>
                          <td><input type="radio" name="rfp" checked={pick === o.docNum} onChange={() => { setPick(o.docNum); setDone(String(left)); }} aria-label={`Production Order ${o.docNum}`} /></td>
                          <td>{o.docNum}{o.kind === 'Special' ? <span style={{ color: 'var(--muted)' }}> · special</span> : ''}</td>
                          <td><b>{o.itemName}</b><div style={{ fontSize: 12, color: 'var(--muted)' }}>{o.itemCode}{o.customerName ? ` · ${o.customerName}` : ''}</div></td>
                          <td className="r">{qty(left)} {o.uom}</td>
                          <td>{o.warehouse}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}
          </Async>
          {chosen && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
              <Field label={`Quantity received (${chosen.uom})`} htmlFor="rq" error={error?.details?.field === 'qty' ? error.message : undefined}>
                <input id="rq" className="in" style={{ width: 160, textAlign: 'right' }} inputMode="decimal" value={done} onChange={(e) => { setError(null); setDone(e.target.value); }} />
              </Field>
              <Field label="Date" htmlFor="rd"><input id="rd" className="in" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
              <button type="button" className="btn" disabled={saving || !(Number(done) > 0)} onClick={() => { void save(); }}>{saving ? 'Posting…' : 'Add Receipt from Production'}</button>
            </div>
          )}
          {error && error.details?.field !== 'qty' && <ErrorBox title="Not posted." error={error} />}
        </div>
      </div>
    </div>
  );
}
