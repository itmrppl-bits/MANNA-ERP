// Sample data for Outgoing Payment (design/OutgoingPayment.dc.html). Replace with SAP reads (OVPM) later.
import type { DocField } from '../components/ap-docs';
import { PATHS } from '../paths';

export interface OpenVendorInvoice {
  pay: boolean; docNum: string; to?: string; vendorRef: string; dueDate: string; overdue?: boolean;
  balanceDue: string; amountToPay: string;
}

export const outgoingPayment = {
  left: [
    { label: 'Vendor', value: 'V30011 – Bharat Cement Ltd', bold: true },
    { label: 'Branch', value: 'Kerala' },
    { label: 'Means', value: 'Bank transfer – Federal Bank Current' },
  ] as DocField[],
  right: [
    { label: 'No.', value: 'Kerala · 21000093' },
    { label: 'Posting Date', value: '08-12-2026' },
    { label: 'Reference / UTR', value: 'FDRLH26342020455' },
  ] as DocField[],
  totalBalanceDue: '7,04,897.00',
  totalToPay: '5,48,837.00',
  applied: '₹5,48,837.00',
  paid: '₹5,48,837.00',
};

export const openVendorInvoices: OpenVendorInvoice[] = [
  { pay: true, docNum: '18000412', to: PATHS.APInvoice, vendorRef: 'BCL/INV/26-3318', dueDate: '22-12-2026', balanceDue: '4,48,837.00', amountToPay: '4,48,837.00' },
  { pay: true, docNum: '18000398', vendorRef: 'BCL/INV/26-3207', dueDate: '01-12-2026', overdue: true, balanceDue: '1,82,900.00', amountToPay: '1,00,000.00' },
  { pay: false, docNum: '18000377', vendorRef: 'BCL/INV/26-3119', dueDate: '15-12-2026', balanceDue: '73,160.00', amountToPay: '–' },
];
