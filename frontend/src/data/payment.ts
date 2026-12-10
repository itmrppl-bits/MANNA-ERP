// Sample data for the Incoming Payment form (design/Payment.dc.html). Replace with SAP reads later.

export interface OpenInvoice { id: string; no: string; pd: string; dd: string; tot: number; bal: number; late?: boolean }

export const paymentHead = {
  customer: 'C10033 – Trivandrum Distributors',
  branch: 'Kerala',
  series: 'Kerala (201)',
  no: '20100087',
  postingDate: '2026-12-08',
  cashAccount: 'Cash in Hand – Kerala',
  bankAccount: 'Federal Bank – Current',
  transferDate: '2026-12-08',
  reference: 'FDRLH26342019871',
};

export const openInvoices: OpenInvoice[] = [
  { id: 'a', no: '18910218', pd: '08-12-2026', dd: '07-01-2027', tot: 41300, bal: 41300 },
  { id: 'b', no: '18910196', pd: '12-11-2026', dd: '12-12-2026', tot: 72000, bal: 22000 },
  { id: 'c', no: '18910171', pd: '25-10-2026', dd: '24-11-2026 · Overdue', tot: 18880, bal: 18880, late: true },
];

/** Starting form state: which invoices are ticked, amounts typed, cash and transfer. */
export const paymentStart: { on: Record<string, boolean>; amt: Record<string, string>; cash: string; transfer: string } = {
  on: { a: true, b: true, c: false },
  amt: { a: '41300', b: '22000', c: '18880' },
  cash: '0',
  transfer: '50000',
};
