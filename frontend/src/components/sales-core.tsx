import type { CSSProperties, ReactNode } from 'react';

/** One line of a document's totals block: label on the left, amount on the right. */
export function SumRow({ label, value, style }: { label: ReactNode; value: ReactNode; style?: CSSProperties }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', ...style }}>
      <span style={{ color: 'var(--label)' }}>{label}</span><span className="r">{value}</span>
    </div>
  );
}

/** The bold "Total" line under a ruled border. */
export function TotalRow({ value, style }: { value: ReactNode; style?: CSSProperties }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--line)', paddingTop: 10, fontSize: 18, fontWeight: 700, ...style }}>
      <span>Total</span><span className="r">{value}</span>
    </div>
  );
}
