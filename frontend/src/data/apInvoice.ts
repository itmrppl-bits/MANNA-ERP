// Sample data for A/P Invoice (design/APInvoice.dc.html). Replace with SAP reads (OPCH) later.
import type { DocField, DocLine, TotalsLine } from '../components/ap-docs';
import { PATHS } from '../paths';

export const apInvoice = {
  docNum: '18000412',
  remarks: 'Input tax credit: IGST claimable.',
  left: [
    { label: 'Vendor', value: 'V30011 – Bharat Cement Ltd', bold: true },
    { label: 'Vendor invoice no.', value: 'BCL/INV/26-3318' },
    { label: 'Copied from', value: 'GRPO 20000232', to: PATHS.GoodsReceiptPO },
    { label: 'Branch', value: 'Kerala' },
  ] as DocField[],
  right: [
    { label: 'Posting Date', value: '08-12-2026' },
    { label: 'Due Date', value: '22-12-2026 (Net 14)' },
    { label: 'GSTIN of vendor', value: '29AABCB4412M1Z2' },
  ] as DocField[],
  lines: [
    { item: 'ITM-1001', description: 'Cement OPC 53, 50 kg bag', qty: '400', uom: 'Bag', price: '310.00', disc: '0', taxCode: 'IGST18', total: '1,24,000.00', warehouse: 'KL-MAIN' },
    { item: 'ITM-2040', description: 'TMT Bar 12 mm Fe550', qty: '4,980', uom: 'Kg', price: '52.00', disc: '1', taxCode: 'IGST18', total: '2,56,370.40', warehouse: 'KL-MAIN' },
  ] as DocLine[],
  totals: [
    { label: 'Total Before Discount', value: '₹3,80,370.40' },
    { label: 'Rounding', value: '₹– 0.07' },
    { label: 'Tax (IGST 18%)', value: '₹68,466.67' },
  ] as TotalsLine[],
  total: '₹4,48,837.00',
  paidToDate: '₹0.00',
  balanceDue: '₹4,48,837.00',
};
