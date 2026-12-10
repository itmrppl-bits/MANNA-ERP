// Sample data for the Sales Orders list (design/SalesOrders.dc.html). Replace with SAP reads later.
import type { TagTone } from '../components/ui';

export type SalesOrderStatus = 'open' | 'closed' | 'cancelled' | 'draft';

export const salesOrderStatus: Record<SalesOrderStatus, { label: string; tone: TagTone }> = {
  open: { label: 'Open', tone: 'blue' },
  closed: { label: 'Closed', tone: 'green' },
  cancelled: { label: 'Cancelled', tone: 'gray' },
  draft: { label: 'Draft · waiting approval', tone: 'violet' },
};

export interface SalesOrderRow {
  no: string; customer: string; code: string; branch: string;
  postingDate: string; deliveryDate: string; total: string; openToInvoice: string; status: SalesOrderStatus;
}

export const salesOrders: SalesOrderRow[] = [
  { no: '18900452', customer: 'Kochi Traders', code: 'C10021', branch: 'Kerala', postingDate: '08-12-2026', deliveryDate: '15-12-2026', total: '₹4,13,000', openToInvoice: '₹4,13,000', status: 'draft' },
  { no: '19000318', customer: 'Surat Builders Supply', code: 'C20007', branch: 'Gujarat', postingDate: '08-12-2026', deliveryDate: '14-12-2026', total: '₹1,77,000', openToInvoice: '₹1,77,000', status: 'open' },
  { no: '18900451', customer: 'Malabar Agencies', code: 'C10014', branch: 'Kerala', postingDate: '07-12-2026', deliveryDate: '12-12-2026', total: '₹2,36,000', openToInvoice: '₹0', status: 'closed' },
  { no: '18900450', customer: 'Trivandrum Distributors', code: 'C10033', branch: 'Kerala', postingDate: '06-12-2026', deliveryDate: '11-12-2026', total: '₹96,760', openToInvoice: '₹41,300', status: 'open' },
  { no: '19000317', customer: 'Rajkot Hardware', code: 'C20012', branch: 'Gujarat', postingDate: '05-12-2026', deliveryDate: '09-12-2026', total: '₹88,500', openToInvoice: '₹0', status: 'closed' },
  { no: '19000316', customer: 'Ahmedabad Polymers', code: 'C20003', branch: 'Gujarat', postingDate: '04-12-2026', deliveryDate: '10-12-2026', total: '₹1,24,900', openToInvoice: '₹0', status: 'cancelled' },
  { no: '18900449', customer: 'Kozhikode Steel Mart', code: 'C10040', branch: 'Kerala', postingDate: '03-12-2026', deliveryDate: '08-12-2026', total: '₹3,05,620', openToInvoice: '₹3,05,620', status: 'open' },
  { no: '19000315', customer: 'Vadodara Tiles Centre', code: 'C20019', branch: 'Gujarat', postingDate: '02-12-2026', deliveryDate: '07-12-2026', total: '₹59,000', openToInvoice: '₹59,000', status: 'open' },
];
