// Shared bits for the Financials, Master Data and Administration screens: small controls, number helpers
// and the shapes the API answers with (routes/finance.js, routes/master.js, routes/admin.js).
import type { CSSProperties, ReactNode } from 'react';
import type { ApiError } from '../api';
import type { TagTone } from './ui';

export const mono: CSSProperties = { fontFamily: 'ui-monospace,monospace', fontSize: 13 };

/** Checkbox with its label. */
export function Check({ checked, onChange, disabled, children, style }: {
  checked: boolean; onChange: (on: boolean) => void; disabled?: boolean; children: ReactNode; style?: CSSProperties;
}) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', gap: 8, height: 40, fontSize: 14, fontWeight: 600, color: 'var(--text-2)', ...style }}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {children}
    </label>
  );
}

/** On/off switch (Can sign in). */
export function Switch({ on, onChange, label, disabled }: { on: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}
      style={{ width: 44, height: 24, borderRadius: 12, border: 0, padding: 2, cursor: disabled ? 'not-allowed' : 'pointer', display: 'flex',
        ...(on ? { background: 'var(--primary)', justifyContent: 'flex-end' } : { background: 'var(--field-edge)', justifyContent: 'flex-start' }),
        ...(disabled ? { opacity: 0.6 } : {}) }}>
      <span style={{ width: 20, height: 20, borderRadius: '50%', background: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,.25)' }} />
    </button>
  );
}

/** The strip at the top of a card: a heading on the left, a note or controls on the right. */
export function CardHead({ title, note, children }: { title: ReactNode; note?: ReactNode; children?: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '14px 20px', borderBottom: '1px solid var(--line)' }}>
      <h2 style={{ margin: 0, fontSize: 16 }}>{title}</h2>
      {(note || children) && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
          {note && <span style={{ fontSize: 13, color: 'var(--muted)' }}>{note}</span>}
          {children}
        </div>
      )}
    </div>
  );
}

/** 12,34,567 or 12,34,567.50 without the ₹ sign; a credit balance shows as "– 1,234". */
export function amount(n: number | null | undefined, decimals?: number): string {
  const v = Number(n || 0);
  const d = decimals ?? (Number.isInteger(v) ? 0 : 2);
  const text = Math.abs(v).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
  return v < 0 ? `– ${text}` : text;
}

/** What was typed in a money box: '' is 0; null when it is not an amount of 0 or more. */
export function parseAmount(text: string): number | null {
  const t = text.replace(/,/g, '').trim();
  if (!t) return 0;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
}

/** The server's message when it is about this one field of the form. */
export const fieldErr = (e: ApiError | null, field: string): string | undefined => (e?.details?.field === field ? e.message : undefined);

/* ---------- financials ---------- */
export interface GlAccount { code: string; name: string; level: number; type: 'Title' | 'Active'; balance: number }
export interface GlAccountsResponse { rows: GlAccount[]; asAt: string }

/** What a journal entry or an audit row points to; docs.ts refPath() turns it into a link. */
export interface DocRef { label?: string; kind?: string; type?: string; id?: string | number }

export interface JournalLine { account: string; name?: string; bpCode?: string; bpName?: string; vehicle?: string; debit: number; credit: number }
export interface JournalEntryDoc {
  number: number; branch?: string; postingDate: string; dueDate?: string; remarks?: string;
  origin?: DocRef | null; manual: boolean; lines: JournalLine[]; total: number; createdBy?: string; createdAt?: string;
}

export interface PostingPeriod { _id: string; period: string; from: string; to: string; status: string; note?: string; fiscalYear?: string; current?: boolean }
export interface PostingPeriodsResponse { rows: PostingPeriod[]; fiscalYear: string; statuses: string[] }

export const PERIOD_TONE: Record<string, TagTone> = { Unlocked: 'green', 'Locked except sales': 'amber', Locked: 'red', Closed: 'gray' };

/* ---------- business partners ---------- */
export type PartnerType = 'customer' | 'vendor' | 'lead';
export interface PartnerContact { name: string; position?: string; mobile?: string; email?: string; isDefault?: boolean }
export interface Partner {
  code: string; name: string; type: PartnerType; group?: string; branch?: string; state?: string; gstin?: string; pan?: string;
  phone?: string; email?: string; salesEmployee?: string; priceList?: string; paymentTerms?: string; termsDays?: number;
  creditLimit?: number; balance?: number; billTo?: string; shipTo?: string; contacts?: PartnerContact[]; remarks?: string;
  active: boolean; updatedAt?: string;
}

export const PARTNER_TYPE: Record<PartnerType, { label: string; plural: string; tone: TagTone }> = {
  customer: { label: 'Customer', plural: 'Customers', tone: 'blue' },
  vendor: { label: 'Vendor', plural: 'Vendors', tone: 'amber' },
  lead: { label: 'Lead', plural: 'Leads', tone: 'violet' },
};

/** States and union territories with the two digits a GSTIN of that state starts with. */
export const GST_STATES: { code: string; name: string }[] = [
  { code: '37', name: 'Andhra Pradesh' }, { code: '12', name: 'Arunachal Pradesh' }, { code: '18', name: 'Assam' }, { code: '10', name: 'Bihar' },
  { code: '22', name: 'Chhattisgarh' }, { code: '30', name: 'Goa' }, { code: '24', name: 'Gujarat' }, { code: '06', name: 'Haryana' },
  { code: '02', name: 'Himachal Pradesh' }, { code: '20', name: 'Jharkhand' }, { code: '29', name: 'Karnataka' }, { code: '32', name: 'Kerala' },
  { code: '23', name: 'Madhya Pradesh' }, { code: '27', name: 'Maharashtra' }, { code: '14', name: 'Manipur' }, { code: '17', name: 'Meghalaya' },
  { code: '15', name: 'Mizoram' }, { code: '13', name: 'Nagaland' }, { code: '21', name: 'Odisha' }, { code: '03', name: 'Punjab' },
  { code: '08', name: 'Rajasthan' }, { code: '11', name: 'Sikkim' }, { code: '33', name: 'Tamil Nadu' }, { code: '36', name: 'Telangana' },
  { code: '16', name: 'Tripura' }, { code: '09', name: 'Uttar Pradesh' }, { code: '05', name: 'Uttarakhand' }, { code: '19', name: 'West Bengal' },
  { code: '35', name: 'Andaman and Nicobar Islands' }, { code: '04', name: 'Chandigarh' }, { code: '26', name: 'Dadra and Nagar Haveli and Daman and Diu' },
  { code: '07', name: 'Delhi' }, { code: '01', name: 'Jammu and Kashmir' }, { code: '38', name: 'Ladakh' }, { code: '31', name: 'Lakshadweep' },
  { code: '34', name: 'Puducherry' },
];

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Is the GSTIN well formed, and does it belong to the partner's state? Empty is allowed (unregistered). */
export function checkGstin(gstin: string, stateName: string): { ok: boolean; text: string; pan: string } {
  const g = gstin.trim().toUpperCase();
  if (!g) return { ok: true, text: 'Leave empty only when the partner is not registered for GST.', pan: '' };
  if (!GSTIN.test(g)) return { ok: false, text: 'GSTIN must be 15 characters, like 32AAKFK2231L1ZQ.', pan: '' };
  const pan = g.slice(2, 12);
  const state = GST_STATES.find((s) => s.name === stateName);
  if (state && g.slice(0, 2) !== state.code) {
    return { ok: false, text: `GSTIN starts with ${g.slice(0, 2)} but the state is ${state.name} (${state.code}). Change one of them.`, pan };
  }
  return { ok: true, text: state ? `Valid GSTIN for ${state.name} (${state.code}).` : 'The GSTIN is well formed.', pan };
}
