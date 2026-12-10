// Sample data for the A/R Invoices list (design/Invoices.dc.html). Replace with SAP reads later.

export type InvoiceStatus = 'open' | 'overdue' | 'closed' | 'cancelled' | 'draft';

export interface InvoiceRow { no: string; cust: string; br: string; pd: string; dd: string; tot: string; bal: string; k: InvoiceStatus }

export const invoiceKpis = { open: '₹27,40,000', overdue: '₹6,85,000', drafts: '1' };

export const invoiceRows: InvoiceRow[] = [
  { no: '18910218', cust: 'Trivandrum Distributors', br: 'Kerala', pd: '08-12-2026', dd: '07-01-2027', tot: '₹41,300', bal: '₹41,300', k: 'open' },
  { no: '18910217', cust: 'Malabar Agencies', br: 'Kerala', pd: '07-12-2026', dd: '06-01-2027', tot: '₹2,36,000', bal: '₹2,36,000', k: 'open' },
  { no: '18910202', cust: 'Kochi Traders', br: 'Kerala', pd: '20-11-2026', dd: '20-12-2026', tot: '₹6,20,000', bal: '₹6,20,000', k: 'open' },
  { no: '18910196', cust: 'Trivandrum Distributors', br: 'Kerala', pd: '12-11-2026', dd: '12-12-2026', tot: '₹72,000', bal: '₹22,000', k: 'open' },
  { no: '18910171', cust: 'Trivandrum Distributors', br: 'Kerala', pd: '25-10-2026', dd: '24-11-2026', tot: '₹18,880', bal: '₹18,880', k: 'overdue' },
  { no: '19010101', cust: 'Vadodara Tiles Centre', br: 'Gujarat', pd: '20-08-2026', dd: '04-09-2026', tot: '₹62,000', bal: '₹62,000', k: 'overdue' },
  { no: '19010122', cust: 'Rajkot Hardware', br: 'Gujarat', pd: '04-12-2026', dd: '19-12-2026', tot: '₹88,500', bal: '₹0', k: 'closed' },
  { no: 'Draft 1207', cust: 'Ahmedabad Polymers', br: 'Gujarat', pd: '08-12-2026', dd: '–', tot: '₹1,12,100', bal: '–', k: 'draft' },
  { no: '19010120', cust: 'Ahmedabad Polymers', br: 'Gujarat', pd: '01-12-2026', dd: '16-12-2026', tot: '₹54,280', bal: '₹0', k: 'cancelled' },
];

/** "New A/R Invoice – Copy From Sales Order" panel. */
export const copyFromCustomer = 'C10033 – Trivandrum Distributors';
export const copyFromOrders: string[] = ['SO 18900450 · ₹41,300 open'];
