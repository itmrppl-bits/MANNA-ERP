// Shared bits for the Master Data / Administration / Financials / Reports pages.
import type { CSSProperties, ReactNode } from 'react';

/** Small monospace chip in the breadcrumb naming the SAP table (e.g. "SAP OCRD · object 2"). */
export function SapRef({ children }: { children: ReactNode }) {
  return (
    <span style={{ fontFamily: 'ui-monospace,monospace', fontSize: 12, background: 'var(--line-soft)', borderRadius: 4, padding: '1px 6px', color: 'var(--text-2)' }}>
      {children}
    </span>
  );
}

/** Page header whose breadcrumb line can hold links and chips (PageHeader only takes plain labels). */
export function Head({ title, crumb, actions, actionsStyle }: { title: ReactNode; crumb: ReactNode; actions?: ReactNode; actionsStyle?: CSSProperties }) {
  return (
    <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16 }}>
      <div>
        <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>{title}</h1>
        <div className="crumb">{crumb}</div>
      </div>
      {actions && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, ...actionsStyle }}>{actions}</div>}
    </header>
  );
}

/** Checkbox with its label, green tick, 18px box. */
export function Check({ checked, onChange, children, style, defaultChecked }: {
  checked?: boolean; defaultChecked?: boolean; onChange?: () => void; children: ReactNode; style?: CSSProperties;
}) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, height: 40, fontSize: 14, fontWeight: 600, color: 'var(--text-2)', ...style }}>
      <input type="checkbox" checked={checked} defaultChecked={defaultChecked} onChange={onChange} style={{ width: 18, height: 18, accentColor: '#047A0F' }} />
      {children}
    </label>
  );
}

export const mono: CSSProperties = { fontFamily: 'ui-monospace,monospace', fontSize: 13 };

/** Pill-style filter tabs (green when picked, grey otherwise). */
export function PillTabs<T extends string>({ tabs, value, onChange, label }: {
  tabs: { id: T; label: ReactNode; n?: number | string }[]; value: T; onChange: (v: T) => void; label: string;
}) {
  return (
    <div role="tablist" aria-label={label} style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {tabs.map((t) => {
        const on = t.id === value;
        return (
          <button key={t.id} type="button" role="tab" aria-selected={on} onClick={() => onChange(t.id)}
            style={{ height: 36, padding: '0 14px', borderRadius: 8, border: 0, font: 'inherit', fontSize: 14, fontWeight: 600, cursor: 'pointer',
              ...(on ? { background: 'var(--accent)', color: 'var(--on-accent)' } : { background: 'var(--line-soft)', color: 'var(--text-2)' }) }}>
            {t.label}{t.n !== undefined && <> <span style={{ opacity: 0.75, fontWeight: 500 }}>{t.n}</span></>}
          </button>
        );
      })}
    </div>
  );
}
