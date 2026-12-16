import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import { ErrorBox, TableBox, Tag, useToast } from './ui';
import { useApi } from '../hooks';
import { rtOrder } from '../paths';
import { useSession } from '../session';

interface State {
  rows: { lineNum: number; itemCode: string; description: string; freeText?: string; qty: number; toMake: number }[];
  orders: { orderNo: string; status: string }[];
}

/**
 * On a Sales Order: its retread rows and the Retread Orders made from them.
 * Sales Quotation → Sales Order → Retread Order → Collection → Job Cards → Delivery → A/R Invoice (from this order).
 */
export default function SalesRetread({ docNum, open }: { docNum: number; open: boolean }) {
  const session = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const state = useApi<State>(`/retread/sales-orders/${docNum}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const d = state.data;
  if (!d || (!d.rows.length && !d.orders.length)) return null;
  const toMake = d.rows.reduce((t, r) => t + r.toMake, 0);
  const canMake = open && toMake > 0 && session.can('rt', 'Add');

  async function make() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ order: { orderNo: string; tyres: unknown[] } }>(`/retread/sales-orders/${docNum}/order`, {});
      toast.ok(`Retread Order ${res.order.orderNo} made with ${res.order.tyres.length} tyres. Type their sizes and serials, then collect them.`);
      navigate(rtOrder(res.order.orderNo));
    } catch (e) {
      setError(e instanceof ApiError ? e : new ApiError(0, 'Something went wrong. Nothing was made; try again.'));
      setBusy(false);
    }
  }

  return (
    <section className="card no-print" style={{ overflow: 'hidden' }}>
      <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--line)', display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
        <div style={{ fontWeight: 700, flex: 1 }}>Retreading</div>
        <span style={{ fontSize: 13, color: 'var(--muted)' }}>{toMake ? `${toMake} tyre${toMake > 1 ? 's' : ''} not on a retread order yet` : 'Every tyre is on a retread order'}</span>
        {canMake && <button type="button" className="btn" disabled={busy} onClick={make}>{busy ? 'Making…' : 'Make Retread Order'}</button>}
      </div>
      {error && <div style={{ padding: '12px 20px' }}><ErrorBox error={error} /></div>}
      <TableBox>
        <table style={{ fontSize: 13 }}>
          <thead><tr><th>Row</th><th>Service</th><th className="r">Tyres</th><th className="r">Still to make</th></tr></thead>
          <tbody>
            {d.rows.map((r) => (
              <tr key={r.lineNum}>
                <td>{r.lineNum}</td>
                <td><b>{r.itemCode}</b> {r.description}{r.freeText ? ` · ${r.freeText}` : ''}</td>
                <td className="r">{r.qty}</td>
                <td className="r">{r.toMake}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableBox>
      {d.orders.length > 0 && (
        <div style={{ padding: '12px 20px', display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 14 }}>
          <span style={{ color: 'var(--label)' }}>Retread Orders</span>
          {d.orders.map((o) => <span key={o.orderNo}><Link to={rtOrder(o.orderNo)} style={{ fontWeight: 600 }}>{o.orderNo}</Link> <Tag tone="gray">{o.status}</Tag></span>)}
        </div>
      )}
    </section>
  );
}
