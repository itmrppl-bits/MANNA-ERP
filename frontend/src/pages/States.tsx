import { useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../components/ui';
import { PATHS } from '../paths';

const card: CSSProperties = { flex: '1 1 460px', minWidth: 0, padding: '20px 22px', display: 'flex', flexDirection: 'column', gap: 12 };
const kicker: CSSProperties = { fontSize: 12, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: 'var(--muted)' };
const skeletonRow: CSSProperties = { height: 40, background: '#F3F5F3', borderRadius: 8 };

function Row({ children }: { children: ReactNode }) {
  return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'flex-start' }}>{children}</div>;
}

/** Reference page: how loading, empty, error, message and no-access states look on every screen. */
export default function States() {
  const [refusalOpen, setRefusalOpen] = useState(true);

  return (
    <>
      <PageHeader title="On every screen" crumbs={[{ label: 'Loading, empty, error, messages and refused access' }]} />

      <Row>
        <section className="card" style={card} aria-label="Loading">
          <div style={kicker}>Loading</div>
          <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, color: 'var(--text-2)' }}>
            <span style={{ width: 18, height: 18, borderRadius: '50%', border: '3px solid var(--line)', borderTopColor: 'var(--link)', boxSizing: 'border-box' }} />
            Loading sales orders…
          </div>
          <div style={{ height: 14, width: '60%', background: '#EEF2EE', borderRadius: 6 }} />
          <div style={skeletonRow} />
          <div style={skeletonRow} />
          <div style={skeletonRow} />
        </section>
        <section className="card" style={card} aria-label="Empty">
          <div style={kicker}>Empty</div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 10, padding: '26px 10px' }}>
            <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" />
            </svg>
            <div style={{ fontSize: 16, fontWeight: 700 }}>No open invoices for Gujarat</div>
            <div style={{ fontSize: 14, color: 'var(--label)', maxWidth: 360 }}>Nothing is waiting to be paid in this branch. Pick All branches, or look in Closed.</div>
            <Link className="btn2" to={PATHS.Invoices}>Show all invoices</Link>
          </div>
        </section>
      </Row>

      <Row>
        <section className="card" style={card} aria-label="Error">
          <div style={kicker}>Error – nothing half-saved</div>
          <div role="alert" style={{ background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 10, padding: '14px 16px', fontSize: 14, color: 'var(--danger-ink)', lineHeight: 1.5 }}>
            <b>Could not add the Sales Order.</b> The connection dropped before saving finished. Nothing was saved – press Add again.
          </div>
          <div style={{ ...kicker, marginTop: 6 }}>Field and row problems</div>
          <div>
            <label className="lbl" htmlFor="dd">Delivery Date</label>
            <input id="dd" className="in" style={{ borderColor: 'var(--danger)' }} defaultValue="05-12-2026" aria-invalid="true" aria-describedby="dd-err" />
            <div id="dd-err" style={{ fontSize: 12, color: '#B91C1C', fontWeight: 600, marginTop: 4 }}>Delivery date cannot be before the posting date (08-12-2026).</div>
          </div>
          <div style={{ fontSize: 13, color: '#B91C1C', background: '#FEF2F2', borderRadius: 8, padding: '8px 12px' }}>Row 2: warehouse GJ-MAIN does not belong to branch Kerala.</div>
        </section>
        <section className="card" style={card} aria-label="Messages">
          <div style={kicker}>Messages</div>
          <div role="status" style={{ display: 'flex', gap: 12, alignItems: 'center', background: 'var(--ink)', color: '#fff', borderRadius: 10, padding: '12px 16px', fontSize: 14, boxShadow: '0 6px 18px rgba(15,23,42,.18)' }}>
            <span style={{ width: 22, height: 22, borderRadius: '50%', background: 'var(--accent)', color: 'var(--on-accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 13, flex: 'none' }}>✓</span>
            <span>Sales Order 18900453 added.</span>
            <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--field-edge)' }}>goes by itself</span>
          </div>
          {refusalOpen && (
            <div role="alert" style={{ display: 'flex', gap: 12, alignItems: 'flex-start', background: '#fff', border: '1px solid #FCA5A5', color: '#7F1D1D', borderRadius: 10, padding: '12px 16px', fontSize: 14, boxShadow: '0 6px 18px rgba(15,23,42,.10)' }}>
              <span style={{ flex: 1, lineHeight: 1.5 }}><b>Cannot cancel A/R Invoice 18910196.</b> Payment 20100084 is applied to it. Cancel that payment first.</span>
              <button type="button" className="tb" aria-label="Close message" style={{ width: 32, height: 32 }} onClick={() => setRefusalOpen(false)}>✕</button>
            </div>
          )}
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>Refusals stay until closed and say what to fix.</div>
        </section>
      </Row>

      <section className="card" style={{ padding: 28, display: 'flex', flexWrap: 'wrap', gap: 20, alignItems: 'center' }} aria-label="No access">
        <div style={{ width: 56, height: 56, borderRadius: 14, background: 'var(--line-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#475569" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
        </div>
        <div style={{ flex: '1 1 400px' }}>
          <div style={{ fontSize: 18, fontWeight: 700 }}>You don't have access to Audit Trail</div>
          <div style={{ fontSize: 14, color: 'var(--label)', marginTop: 4 }}>Your role (Sales Executive) cannot open this page, even by typing its address. Ask an administrator if you need it.</div>
        </div>
        <Link className="btn" to={PATHS.Main}>Go to Dashboard</Link>
      </section>
    </>
  );
}
