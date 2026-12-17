import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { PATHS } from '../paths';
import { Tag, type TagTone } from './ui';

/* ---------- what the retreading API answers ---------- */

export type Process = 'Cold' | 'Hot';

export interface RtTyre {
  n: number; size: string; brand: string; serial: string; pattern: string; process: Process; rate: number;
  received: boolean; damage?: string; jobCard?: string; so?: number; soLine?: number;
}
export interface RtOrder {
  salesOrder?: number; forStock?: boolean; driver?: { name?: string; vehicle?: string }; stockItem?: string; stockWarehouse?: string; stockReceipt?: number[];
  orderNo: string; branch: string; status: string; customerCode: string; customerName: string; phone?: string;
  orderDate: string; promisedDate: string; collectBy: 'pickup' | 'walkin'; pickupAddress?: string; instructions?: string;
  tyres: RtTyre[];
  slip?: { no?: string; at?: string; from?: string; vehicle?: string; driver?: string; receivedBy?: string };
  createdBy?: string;
}
export interface RtOrderRow {
  orderNo: string; status: string; customerCode: string; customerName: string; branch: string; orderDate: string; promisedDate: string;
  collectBy: string; slipNo?: string; tyres: number; received: number; cold: number; value: number; salesOrder?: number; forStock?: boolean; driver?: { name?: string; vehicle?: string };
}
export interface Inspection {
  dot?: string; timesRetreaded?: number; treadLeft?: number; injuries?: number;
  checks?: { bead?: boolean; side?: boolean; belt?: boolean; sep?: boolean; ply?: boolean };
  notes?: string; decision?: 'accept' | 'repair' | 'reject' | null; rejectReason?: string; by?: string; at?: string;
}
export interface JobCard {
  jobNo: string; branch: string; orderNo: string; collectionNo?: string; customerCode: string; customerName: string;
  size: string; brand: string; serial: string; pattern: string; process: Process; rate: number; promisedDate: string;
  stage: number; status: 'Open' | 'Rejected' | 'Ready' | 'Delivered';
  inspection?: Inspection;
  stageLog?: { stage: string; detail?: string; operator?: string; at: string }[];
  buffing?: { circumference?: number; width?: number; radius?: number; texture?: string; by?: string; at?: string };
  materials?: { itemCode: string; description?: string; uom?: string; qty: number; warehouse?: string; goodsIssue?: number; by?: string; at?: string; status?: 'issued' | 'waiting'; productionOrder?: number }[];
  curingBatch?: string | null; deliveryNo?: string | null; invoiceNo?: string | null; productionOrder?: number;
}
export interface RtDelivery {
  deliveryNo: string; branch: string; orderNo: string; collectionNo?: string; customerCode: string; customerName: string;
  deliverTo?: string; date: string; vehicle?: string; promisedDate?: string; status: 'Loading' | 'Dispatched'; dispatchedAt?: string; dispatchedBy?: string;
  tyres: { jobNo: string; size: string; brand: string; serial: string; pattern?: string; result: string; process: string; rate: number; rejected: boolean; loaded: boolean }[];
  invoiceNo?: string; invoiceDocNum?: number;
}

/** stage numbers, as the job card stores them */
export const STAGE = { collected: 0, inspection: 1, buffing: 2, building: 6, curing: 7, ready: 8, delivered: 99 } as const;

/* ---------- small pieces every retreading screen uses ---------- */

export const mono: CSSProperties = { fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: 13 };

const PROC_CSS: Record<string, CSSProperties> = {
  Hot: { background: '#FFEDD5', color: '#7C2D12' },
  Cold: { background: '#DBEAFE', color: '#1E40AF' },
};

export function ProcTag({ process, long, small }: { process: string; long?: boolean; small?: boolean }) {
  const css = PROC_CSS[process];
  if (!css) return <span style={{ color: 'var(--muted)' }}>–</span>;
  return <span className="tag" style={{ ...css, ...(small ? { fontSize: 11, padding: '2px 8px' } : null) }}>{process}{long ? ' cure' : ''}</span>;
}

const ORDER_TONE: Record<string, TagTone> = { Draft: 'gray', Planned: 'amber', Collected: 'blue', 'In production': 'blue', Delivered: 'green', Invoiced: 'green', Cancelled: 'gray' };
export const OrderTag = ({ status }: { status: string }) => <Tag tone={ORDER_TONE[status] ?? 'gray'}>{status}</Tag>;

/** What a job card is doing now, in words: “Buffing”, “Curing – batch HB-118”, “Ready for delivery” … */
export function cardState(c: Pick<JobCard, 'stage' | 'status' | 'curingBatch'>, stages: string[]): { label: string; tone: TagTone } {
  if (c.status === 'Rejected') return { label: 'Rejected', tone: 'red' };
  if (c.status === 'Delivered' || c.stage >= STAGE.delivered) return { label: 'Delivered', tone: 'gray' };
  if (c.status === 'Ready') return { label: 'Cured – ready', tone: 'green' };
  if (c.stage === STAGE.curing) return { label: c.curingBatch ? `Curing – ${c.curingBatch}` : 'Waiting to cure', tone: 'orange' };
  return { label: stages[c.stage] ?? 'In production', tone: c.stage <= STAGE.inspection ? 'amber' : 'blue' };
}

type Step = 'order' | 'collection' | 'jobcard' | 'floor' | 'curing' | 'delivery' | 'invoice';
const STEPS: { id: Step; label: string; to: string }[] = [
  { id: 'order', label: 'Order Form', to: PATHS.RTOrders },
  { id: 'collection', label: 'Collection', to: PATHS.RTCollection },
  { id: 'jobcard', label: 'Inspection · Job Card', to: PATHS.RTJobCards },
  { id: 'floor', label: 'Buffing → Skiving → Cementing → Filling → Building', to: PATHS.RTBoard },
  { id: 'curing', label: 'Curing (Cold / Hot)', to: PATHS.RTCuring },
  { id: 'delivery', label: 'Delivery', to: PATHS.RTDeliveries },
  { id: 'invoice', label: 'Invoice + Delivery Form', to: PATHS.RTInvoices },
];

/** The retreading steps in order, with the one this screen belongs to in green. */
export function Workflow({ at }: { at: Step }) {
  return (
    <nav aria-label="Workflow" className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', fontSize: 12, fontWeight: 600 }}>
      {STEPS.map((s, i) => (
        <span key={s.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          {i > 0 && <span aria-hidden="true" style={{ color: 'var(--faint)' }}>→</span>}
          {s.id === at
            ? <span className="tag" aria-current="step" style={{ background: 'var(--accent)', color: 'var(--on-accent)' }}>{s.label}</span>
            : <Link to={s.to} className="tag" style={{ background: 'var(--line-soft)', color: 'var(--text-2)', textDecoration: 'none' }}>{s.label}</Link>}
        </span>
      ))}
    </nav>
  );
}

/** Label / value pairs, as on the collection slip and the job card. */
export function Pairs({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <div style={{ display: 'grid', gridTemplateColumns: '150px minmax(0,1fr)', gap: '12px 14px', alignItems: 'center', ...style }}>{children}</div>;
}
export const pairLabel: CSSProperties = { color: 'var(--label)', fontWeight: 600 };

export function CardHead({ title, note }: { title: string; note?: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '14px 20px', borderBottom: '1px solid var(--line)' }}>
      <h2 style={{ margin: 0, fontSize: 16 }}>{title}</h2>
      {note && <span style={{ fontSize: 13, color: 'var(--muted)' }}>{note}</span>}
    </div>
  );
}

/** The green / amber line under a tick list: “All 4 tyres received.” */
export function TickStatus({ done, children }: { done: boolean; children: ReactNode }) {
  return (
    <div role="status" style={{ borderRadius: 10, padding: '12px 16px', fontSize: 14, fontWeight: 600, ...(done ? { background: '#E4F5E9', color: '#166534' } : { background: '#FEF3C7', color: '#713F12' }) }}>
      {children}
    </div>
  );
}

export const tick: CSSProperties = { width: 18, height: 18, accentColor: 'var(--link)' };
