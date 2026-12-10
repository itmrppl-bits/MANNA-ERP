// Sample data for the Dashboard (design/Main.dc.html). Replace with SAP reads later.
import type { TagTone } from '../components/ui';
import { PATHS } from '../paths';

export const kpis = [
  { label: 'Sales orders', value: '₹1,42,60,000', note: '128 orders · 24 open', to: PATHS.SalesOrders },
  { label: 'Invoiced', value: '₹98,60,000', note: '96 invoices', to: PATHS.Invoices },
  { label: 'Collected', value: '₹71,20,000', note: '72% of invoiced', noteColor: '#047A0F', to: PATHS.Payments },
  { label: 'Receivables', value: '₹27,40,000', note: '₹6,85,000 overdue', noteColor: '#991B1B', to: PATHS.ReportsAging },
];

/** Invoiced by month, ₹ lakh */
export const invoicedByMonth: [string, number][] = [
  ['Jul', 14.2], ['Aug', 16.8], ['Sep', 15.1], ['Oct', 19.4], ['Nov', 17.6], ['Dec', 15.5],
];

/** Top customers, ₹ lakh */
export const topCustomers: [string, number][] = [
  ['Kochi Traders', 18.4], ['Surat Builders Supply', 14.9], ['Malabar Agencies', 12.2], ['Rajkot Hardware', 9.6], ['Trivandrum Distributors', 7.1],
];

export interface LatestDoc { doc: string; to: string; customer: string; branch: string; total: string; status: string; tone: TagTone }

export const latestDocs: LatestDoc[] = [
  { doc: 'A/R Invoice 18910217', to: PATHS.Invoice, customer: 'Malabar Agencies', branch: 'Kerala', total: '₹2,36,000', status: 'Open', tone: 'amber' },
  { doc: 'Sales Order 18900452', to: PATHS.SalesOrderView, customer: 'Kochi Traders', branch: 'Kerala', total: '₹4,13,000', status: 'Draft · approval', tone: 'violet' },
  { doc: 'Sales Order 19000318', to: '/sales/orders/19000318', customer: 'Surat Builders Supply', branch: 'Gujarat', total: '₹1,77,000', status: 'Open', tone: 'blue' },
  { doc: 'A/R Invoice 19010122', to: PATHS.Invoice, customer: 'Rajkot Hardware', branch: 'Gujarat', total: '₹88,500', status: 'Closed', tone: 'green' },
];
