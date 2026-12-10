// Sample data for A/R Credit Memo (design/ARCreditMemo.dc.html). Replace with SAP reads (ORIN) later.
import type { DocField, DocLine, TotalsLine } from '../components/ap-docs';
import { PATHS } from '../paths';

export const creditMemo = {
  docNum: '14000009',
  remarks: 'Credit note for 12 torn bags.',
  left: [
    { label: 'Customer', value: 'C10021 – Kochi Traders', bold: true },
    { label: 'Copied from', value: 'Returns 16000021', to: PATHS.Returns },
    { label: 'Against invoice', value: 'A/R Invoice 18910226', to: PATHS.Invoice },
  ] as DocField[],
  right: [
    { label: 'Posting Date', value: '10-12-2026' },
    { label: 'Reason', value: 'Damaged goods returned' },
  ] as DocField[],
  lines: [
    { item: 'ITM-1001', description: 'Cement OPC 53, 50 kg bag', qty: '12', uom: 'Bag', price: '380.00', disc: '0', taxCode: 'CSGST18', total: '4,560.00', warehouse: 'KL-MAIN' },
  ] as DocLine[],
  totals: [
    { label: 'Total Before Discount', value: '₹4,560.00' },
    { label: 'Rounding', value: '₹0.20' },
    { label: 'Tax (CGST 9% + SGST 9%)', value: '₹820.80' },
  ] as TotalsLine[],
  total: '₹5,381.00',
};
