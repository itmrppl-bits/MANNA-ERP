// Sample data for Sales Quotation (design/SalesQuotation.dc.html). Replace with SAP reads later.
import type { DocLine, DocTotals } from '../components/sales-docs';

export const quotation = {
  no: '23000067',
  status: 'Open',
  customer: 'C10040 – Kozhikode Steel Mart',
  contact: 'Faisal K, 98470 12345',
  branch: 'Kerala',
  postingDate: '05-12-2026',
  validUntil: '20-12-2026',
  salesEmployee: 'Anil Kumar',
  priceList: 'Contractor price list',
  remarks: 'Prices held until 20 Dec. Transport extra.',
};

export const quotationLines: DocLine[] = [
  { item: 'ITM-3105', desc: 'Vitrified Tile 600×600', qty: '300', uom: 'Box', price: '710.00', disc: '3', tax: 'CSGST18', total: '2,06,610.00', whs: 'KL-MAIN' },
  { item: 'ITM-1001', desc: 'Cement OPC 53, 50 kg bag', qty: '200', uom: 'Bag', price: '375.00', disc: '0', tax: 'CSGST18', total: '75,000.00', whs: 'KL-MAIN' },
];

export const quotationTotals: DocTotals = {
  rows: [['Total Before Discount', '₹2,81,610.00'], ['Rounding', '₹0.20'], ['Tax (CGST 9% + SGST 9%)', '₹50,689.80']],
  total: '₹3,32,300.00',
};
