// Sample data for Delivery (design/Delivery.dc.html). Replace with SAP reads later.
import type { DocLine, DocTotals } from '../components/sales-docs';

export const delivery = {
  no: '15000310',
  status: 'Open',
  customer: 'C10021 – Kochi Traders',
  copiedFrom: 'Sales Order 18900453',
  shipTo: 'Site gate 2, Kakkanad, Kochi',
  postingDate: '09-12-2026',
  vehicleNo: 'KL 07 CD 4521',
  eWayBill: 'Not connected yet',
  remarks: 'Received by: site supervisor.',
};

export const deliveryLines: DocLine[] = [
  { item: 'ITM-1001', desc: 'Cement OPC 53, 50 kg bag', qty: '500', uom: 'Bag', price: '380.00', disc: '0', tax: 'CSGST18', total: '1,90,000.00', whs: 'KL-MAIN' },
  { item: 'ITM-2040', desc: 'TMT Bar 12 mm Fe550', qty: '1,000', uom: 'Kg', price: '62.00', disc: '2', tax: 'CSGST18', total: '60,760.00', whs: 'KL-MAIN' },
];

export const deliveryTotals: DocTotals = {
  rows: [['Total Before Discount', '₹2,50,760.00'], ['Rounding', '₹0.20'], ['Tax (CGST 9% + SGST 9%)', '₹45,136.80']],
  total: '₹2,95,897.00',
};
