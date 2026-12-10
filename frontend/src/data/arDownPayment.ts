// Sample data for A/R Down Payment (design/ARDownPayment.dc.html). Replace with SAP reads (ODPI) later.
import type { DocField, DocLine, TotalsLine } from '../components/ap-docs';
import { PATHS } from '../paths';

export const downPayment = {
  docNum: '20300014',
  remarks: 'Advance received by RTGS.',
  left: [
    { label: 'Customer', value: 'C20007 – Surat Builders Supply', bold: true },
    { label: 'Based on', value: 'Sales Order 19000318', to: PATHS.SalesOrders },
    { label: 'Branch', value: 'Gujarat' },
  ] as DocField[],
  right: [
    { label: 'Type', value: 'Down payment invoice' },
    { label: 'Down payment %', value: '40%' },
    { label: 'Posting Date', value: '03-12-2026' },
  ] as DocField[],
  lines: [
    { item: 'ITM-3105', description: 'Vitrified Tile 600×600 – advance', qty: '1', uom: 'Lot', price: '1,20,000.00', disc: '0', taxCode: 'CSGST18', total: '1,20,000.00' },
  ] as DocLine[],
  totals: [
    { label: 'Total Before Discount', value: '₹1,20,000.00' },
    { label: 'Rounding', value: '₹0.00' },
    { label: 'Tax (CGST 9% + SGST 9%)', value: '₹21,600.00' },
  ] as TotalsLine[],
  total: '₹1,41,600.00',
  paidToDate: '₹1,41,600.00',
  balanceDue: '₹0.00',
};
