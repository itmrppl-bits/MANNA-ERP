import { Link } from 'react-router-dom';
import { TableBox, Tag } from './ui';
import { useApi } from '../hooks';
import { rtOrder } from '../paths';

interface State {
  rows: { lineNum: number; itemCode: string; description: string; freeText?: string; qty: number }[];
  orders: { orderNo: string; status: string }[];
}

/**
 * On a Sales Order: its retread rows and the Order Form it came from.
 * The direction is one way: Order Form (driver app or office) → Collection → this Sales Order → … → A/R Invoice.
 */
export default function SalesRetread({ docNum }: { docNum: number }) {
  const state = useApi<State>(`/retread/sales-orders/${docNum}`);
  const d = state.data;
  if (!d || (!d.rows.length && !d.orders.length)) return null;
  return (
    <section className="card no-print" style={{ overflow: 'hidden' }}>
      <div style={{ padding: '14px 20px', borderBottom: '1px solid var(--line)', display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
        <div style={{ fontWeight: 700, flex: 1 }}>Retreading</div>
        {d.orders.length > 0
          ? <span style={{ fontSize: 14 }}>Made from {d.orders.map((o, i) => <span key={o.orderNo}>{i ? ', ' : ''}<Link to={rtOrder(o.orderNo)} style={{ fontWeight: 600 }}>Order Form {o.orderNo}</Link> <Tag tone="gray">{o.status}</Tag></span>)}</span>
          : <span style={{ fontSize: 13, color: 'var(--muted)' }}>Not from an Order Form. Retread work starts on an Order Form; its Sales Order is made at collection.</span>}
      </div>
      <TableBox>
        <table style={{ fontSize: 13 }}>
          <thead><tr><th>Row</th><th>Service</th><th className="r">Tyres</th></tr></thead>
          <tbody>
            {d.rows.map((r) => (
              <tr key={r.lineNum}>
                <td>{r.lineNum}</td>
                <td><b>{r.itemCode}</b> {r.description}{r.freeText ? ` · ${r.freeText}` : ''}</td>
                <td className="r">{r.qty}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableBox>
    </section>
  );
}
