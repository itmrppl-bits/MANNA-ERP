// Sample data for Returns (design/Returns.dc.html). Replace with SAP reads later.
import type { DocLine, DocTotals } from '../components/sales-docs';

export const returnDoc = {
  no: '16000021',
  status: 'Open',
  customer: 'C10021 – Kochi Traders',
  copiedFrom: 'Delivery 15000310',
  branch: 'Kerala',
  postingDate: '10-12-2026',
  returnWarehouse: 'KL-DAMAGE',
  remarks: 'Photos received on WhatsApp.',
};

export const returnLines: DocLine[] = [
  { item: 'ITM-1001', desc: 'Cement OPC 53, 50 kg bag', qty: '12', uom: 'Bag', price: '380.00', disc: '0', tax: 'CSGST18', total: '4,560.00', whs: 'KL-MAIN', reason: 'Bags torn in transit' },
];

export const returnTotals: DocTotals = {
  rows: [['Total Before Discount', '₹4,560.00'], ['Rounding', '₹0.20'], ['Tax (CGST 9% + SGST 9%)', '₹820.80']],
  total: '₹5,381.00',
};
