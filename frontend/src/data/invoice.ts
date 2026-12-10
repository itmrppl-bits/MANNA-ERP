// Sample data for A/R Invoice (design/Invoice.dc.html). Replace with SAP reads later.
import type { DocTotals } from '../components/sales-docs';

export const invoice = {
  no: '18910218',
  status: 'Open',
  customerCode: 'C10033',
  name: 'Trivandrum Distributors',
  customerRef: 'TD/2026/558',
  branch: 'Kerala',
  copiedFrom: 'Sales Order 18900450',
  postingDate: '08-12-2026',
  dueDate: '07-01-2027',
  documentDate: '08-12-2026',
  paymentTerms: 'Net 30 days',
  remarks: 'Based on Sales Order 18900450.',
  grossProfit: '₹4,250',
  paidToDate: '₹0.00',
  balanceDue: '₹41,300.00',
};

export interface InvoiceLine {
  item: string; desc: string; baseDoc: string; openOnOrder: string; qty: string; uom: string;
  price: string; disc: string; tax: string; total: string; whs: string;
}

export const invoiceLines: InvoiceLine[] = [
  { item: 'ITM-1001', desc: 'Cement OPC 53, 50 kg bag', baseDoc: 'SO 18900450', openOnOrder: '50', qty: '50', uom: 'Bag', price: '380.00', disc: '0', tax: 'CSGST18', total: '19,000.00', whs: 'KL-MAIN' },
  { item: 'ITM-4410', desc: 'PVC Pipe 4 inch, 6 m', baseDoc: 'SO 18900450', openOnOrder: '40', qty: '40', uom: 'Nos', price: '400.00', disc: '0', tax: 'CSGST18', total: '16,000.00', whs: 'KL-MAIN' },
];

export const invoiceTotals: DocTotals = {
  rows: [['Total Before Discount', '₹35,000.00'], ['Discount', '₹0.00'], ['Rounding', '₹0.00'], ['Tax (CGST 9% + SGST 9%)', '₹6,300.00']],
  total: '₹41,300.00',
};

/** Earlier invoice on the same order, shown under Related documents. */
export const invoiceRelated = { doc: 'A/R Invoice 18910209', note: '₹55,460 · Closed' };
