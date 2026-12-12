import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { DOCS, docView, INV_DOCS, invDocView } from '../docs';
import { PATHS } from '../paths';
import { useSession } from '../session';

/* Shared by the banking screens (payments list, add form, open payment) and by the
   dashboard, approvals and reports pages for links to documents. */

export type PayKind = 'incoming' | 'outgoing';

export interface PaymentApplied { docType: string; docNum: number; amount: number }

/** A payment as the API stores it. */
export interface PaymentDoc {
  kind: PayKind; docNum: number; branch: string; bpCode: string; bpName: string; postingDate: string;
  cash: number; transfer: number; transferDate?: string; reference?: string;
  cashAccount?: string; bankAccount?: string;
  amount: number; applied: PaymentApplied[]; onAccount: number; remarks?: string;
  status: 'posted' | 'cancelled'; createdBy?: string; createdAt?: string;
  /** an outgoing payment that pays a customer back the credit of an A/R credit memo */
  refund?: boolean;
}

export interface MoneyAccount { code: string; name: string; kind: 'cash' | 'bank' }

/** The words and the permission screen of each kind of payment. */
export interface PayKindDef {
  label: string; plural: string;
  /** permission screen key, as in Users & Roles */
  screen: 'pay' | 'vpay';
  partner: 'Customer' | 'Vendor';
  partnerType: 'customer' | 'vendor';
  /** "received" for money coming in, "paid" for money going out */
  verb: 'received' | 'paid';
  listPath: string; addPath: string;
  /** what the open documents are called on the add form */
  invoicesTitle: string;
}

export const PAY_KIND: Record<PayKind, PayKindDef> = {
  incoming: {
    label: 'Incoming Payment', plural: 'Incoming Payments', screen: 'pay', partner: 'Customer', partnerType: 'customer', verb: 'received',
    listPath: PATHS.Payments, addPath: PATHS.Payment, invoicesTitle: 'Open invoices',
  },
  outgoing: {
    label: 'Outgoing Payment', plural: 'Outgoing Payments', screen: 'vpay', partner: 'Vendor', partnerType: 'vendor', verb: 'paid',
    listPath: PATHS.OutgoingPayments, addPath: PATHS.OutgoingPayment, invoicesTitle: 'Open vendor invoices',
  },
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** "Received" / "Paid" */
export const verbTitle = (kind: PayKind) => cap(PAY_KIND[kind].verb);

/** How the money moved: "Cash", "Bank transfer · UTR…", or both. */
export function meansText(p: { cash: number; transfer: number; reference?: string }): string {
  const bank = `Bank transfer${p.reference ? ` · ${p.reference}` : ''}`;
  if (p.cash > 0 && p.transfer > 0) return `Cash + ${bank}`;
  if (p.cash > 0) return 'Cash';
  return bank;
}

/** "A/R Invoice 18910877" from the type and number the API gives. */
export function docLabelOf(docType: string, docNum: number | string): string {
  const def = DOCS.find((d) => d.type === docType);
  return `${def ? def.label : docType} ${docNum}`;
}

/** A link to a sales or purchasing document; plain text when the role may not open that screen. */
export function DocLink({ docType, docNum, children, style }: { docType: string; docNum: number | string; children?: ReactNode; style?: CSSProperties }) {
  const session = useSession();
  const def = DOCS.find((d) => d.type === docType);
  const text = children ?? docLabelOf(docType, docNum);
  // a goods issue / receipt (e.g. one waiting for approval)
  if (!def && INV_DOCS.some((d) => d.type === docType)) {
    return session.can('stock', 'View') ? <Link to={invDocView(docType, docNum)} style={style}>{text}</Link> : <span style={style}>{text}</span>;
  }
  if (!def || !session.can(def.screen, 'View')) return <span style={style}>{text}</span>;
  return <Link to={docView(docType, docNum)} style={style}>{text}</Link>;
}

/**
 * What a typed amount is worth: "1,25,000.50" → 125000.5, "" → 0.
 * null when it is not a number, or is below zero.
 */
export function parseAmount(text: string): number | null {
  const s = text.replace(/[₹,\s]/g, '');
  if (s === '') return 0;
  if (!/^(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  return Math.round(Number(s) * 100) / 100;
}

/** Add money without the 0.1 + 0.2 surprise. */
export const addMoney = (a: number, b: number) => Math.round((a + b) * 100) / 100;

const PRINT_CSS = '.print-only{display:none}@media print{.print-only{display:block}}';

/** A company detail that was really filled in (not left as "[YOUR ADDRESS]"). */
const filled = (v: string | undefined) => (v && !/^\s*\[.*\]\s*$/.test(v) ? v : '');

/** The company name and the document title, on paper only (the screen already shows the page header). */
export function PrintHead({ title, sub }: { title: string; sub?: string }) {
  const { company } = useSession().meta;
  const address = filled(company.address);
  const gstin = filled(company.gstin);
  return (
    <div className="print-only">
      <style>{PRINT_CSS}</style>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 24, alignItems: 'flex-start', paddingBottom: 14, borderBottom: '1px solid #CBD5E1' }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 700 }}>{company.name}</div>
          {address && <div style={{ fontSize: 12, color: '#334155', marginTop: 2 }}>{address}</div>}
          {gstin && <div style={{ fontSize: 12, color: '#334155' }}>GSTIN {gstin}</div>}
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 18, fontWeight: 700 }}>{title}</div>
          {sub && <div style={{ fontSize: 12, color: '#334155', marginTop: 2 }}>{sub}</div>}
        </div>
      </div>
    </div>
  );
}
