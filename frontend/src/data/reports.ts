// Sample data for Reports (design/Reports.dc.html). Replace with SAP reads (OINV/INV1, open A/R) later.

export type GroupBy = 'customer' | 'item' | 'month' | 'employee';

/** One row of Sales Analysis: name, invoices, quantity text, sales before tax, gross profit. */
export interface SalesRow { name: string; invoices: number; qty: string; sales: number; grossProfit: number }

const row = (name: string, invoices: number, qty: string, sales: number, grossProfit: number): SalesRow => ({ name, invoices, qty, sales, grossProfit });

export const salesAnalysis: Record<GroupBy, { label: string; rows: SalesRow[] }> = {
  customer: { label: 'Customer', rows: [
    row('Kochi Traders', 14, '–', 1840000, 212000), row('Surat Builders Supply', 11, '–', 1490000, 168000), row('Malabar Agencies', 9, '–', 1220000, 141000),
    row('Rajkot Hardware', 8, '–', 960000, 109000), row('Trivandrum Distributors', 7, '–', 710000, 82000)] },
  item: { label: 'Item', rows: [
    row('Cement OPC 53, 50 kg bag', 38, '8,450 Bag', 3210000, 320000), row('TMT Bar 12 mm Fe550', 27, '31,200 Kg', 1930000, 214000), row('Vitrified Tile 600×600', 18, '1,640 Box', 1180000, 160000),
    row('PVC Pipe 4 inch, 6 m', 15, '1,520 Nos', 608000, 72000), row('CPVC Elbow 1 inch', 9, '9,800 Nos', 274000, 51000)] },
  month: { label: 'Month', rows: [
    row('Oct 2026', 19, '–', 1650000, 190000), row('Nov 2026', 17, '–', 1500000, 171000), row('Sep 2026', 16, '–', 1280000, 147000),
    row('Aug 2026', 18, '–', 1420000, 163000), row('Dec 2026 (to date)', 11, '–', 1310000, 151000)] },
  employee: { label: 'Sales employee', rows: [
    row('Anil Kumar', 34, '–', 3120000, 356000), row('Ravi Patel', 31, '–', 2870000, 331000), row('Meera Nair', 19, '–', 1540000, 178000), row('Office (no employee)', 12, '–', 825900, 96000)] },
};

export const salesTotal = { invoices: 96, sales: 8355900, grossProfit: 961000 };

/** Aging buckets: label, amount, background, text colour. */
export const agingBuckets: { label: string; amount: string; bg: string; fg: string }[] = [
  { label: 'Not due', amount: '₹20,55,000', bg: '#ECFDEE', fg: '#14532D' },
  { label: '0–30 days', amount: '₹3,98,000', bg: '#FEF9C3', fg: '#713F12' },
  { label: '31–60 days', amount: '₹1,46,000', bg: '#FFEDD5', fg: '#7C2D12' },
  { label: '61–90 days', amount: '₹79,000', bg: '#FEE2E2', fg: '#7F1D1D' },
  { label: '90+ days', amount: '₹62,000', bg: '#FECACA', fg: '#7F1D1D' },
];

/** Customer aging: not due, 0–30, 31–60, 61–90, 90+, total ('–' = nothing). */
export interface AgingRow { customer: string; notDue: string; d30: string; d60: string; d90: string; over90: string; total: string }

export const agingRows: AgingRow[] = [
  { customer: 'Kochi Traders', notDue: '₹6,20,000', d30: '–', d60: '–', d90: '–', over90: '–', total: '₹6,20,000' },
  { customer: 'Malabar Agencies', notDue: '₹2,36,000', d30: '₹1,86,000', d60: '–', d90: '–', over90: '–', total: '₹4,22,000' },
  { customer: 'Surat Builders Supply', notDue: '₹1,77,000', d30: '₹1,33,000', d60: '–', d90: '–', over90: '–', total: '₹3,10,000' },
  { customer: 'Vadodara Tiles Centre', notDue: '–', d30: '–', d60: '₹5,000', d90: '₹79,000', over90: '₹62,000', total: '₹1,46,000' },
  { customer: 'Trivandrum Distributors', notDue: '₹63,300', d30: '₹18,880', d60: '–', d90: '–', over90: '–', total: '₹82,180' },
];

export const agingNote = 'Showing 5 of 41 customers with open invoices. Totals above are for all customers.';
