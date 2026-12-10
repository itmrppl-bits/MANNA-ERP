// Sample data for one Sales Order (design/SalesOrderView.dc.html). Replace with an SAP read by DocNum later.
import type { TagTone } from '../components/ui';

export const orderView: {
  status: string; statusTone: TagTone; customerCode: string; customerName: string; balance: string; creditLimit: string;
  customerRef: string; branch: string; series: string; postingDate: string; deliveryDate: string; salesEmployee: string;
  blockingInvoice: string; openSummary: string; remarks: string;
  totalBeforeDiscount: string; tax: string; total: string; stillToInvoice: string;
} = {
  status: 'Open · partly invoiced',
  statusTone: 'blue',
  customerCode: 'C10033',
  customerName: 'Trivandrum Distributors',
  balance: '₹82,180',
  creditLimit: '₹3,00,000',
  customerRef: 'TD/2026/558',
  branch: 'Kerala',
  series: 'Kerala (189)',
  postingDate: '06-12-2026',
  deliveryDate: '11-12-2026',
  salesEmployee: 'Meera Nair',
  blockingInvoice: '18910209',
  openSummary: "The open 50 Bag and 40 Nos will not be invoiced. ₹41,300 leaves the customer's open orders.",
  remarks: 'Deliver to Pettah godown. Elbows sent with first load.',
  totalBeforeDiscount: '₹82,000.00',
  tax: '₹14,760.00',
  total: '₹96,760.00',
  stillToInvoice: '₹41,300.00',
};

export interface OrderViewLine { item: string; description: string; quantity: number; openQty: number; uom: string; unitPrice: string; taxCode: string; total: string; warehouse: string }

export const orderViewLines: OrderViewLine[] = [
  { item: 'ITM-1001', description: 'Cement OPC 53, 50 kg bag', quantity: 150, openQty: 50, uom: 'Bag', unitPrice: '380.00', taxCode: 'CSGST18', total: '57,000.00', warehouse: 'KL-MAIN' },
  { item: 'ITM-4410', description: 'PVC Pipe 4 inch, 6 m', quantity: 40, openQty: 40, uom: 'Nos', unitPrice: '400.00', taxCode: 'CSGST18', total: '16,000.00', warehouse: 'KL-MAIN' },
  { item: 'ITM-4502', description: 'CPVC Elbow 1 inch', quantity: 360, openQty: 0, uom: 'Nos', unitPrice: '25.00', taxCode: 'CSGST18', total: '9,000.00', warehouse: 'KL-MAIN' },
];

export interface RelatedDoc { doc: string; postingDate: string; total: string; balanceDue: string; status: string; tone: TagTone }

export const orderViewRelated: RelatedDoc[] = [
  { doc: 'A/R Invoice 18910209', postingDate: '06-12-2026', total: '₹55,460', balanceDue: '₹0', status: 'Closed', tone: 'green' },
];
