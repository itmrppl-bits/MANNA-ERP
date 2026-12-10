// Sample data for Goods Receipt PO (design/GoodsReceiptPO.dc.html). Replace with SAP reads (OPDN) later.
import type { DocField, DocLine, TotalsLine } from '../components/ap-docs';
import { PATHS } from '../paths';

export const goodsReceiptPO = {
  shortNote: 'TMT bar: 4,980 Kg received of 5,000 ordered. The 20 Kg stays open on the purchase order.',
  remarks: '20 Kg TMT short – vendor informed.',
  left: [
    { label: 'Vendor', value: 'V30011 – Bharat Cement Ltd', bold: true },
    { label: 'Copied from', value: 'Purchase Order 22000184', to: PATHS.PurchaseOrder },
    { label: 'Vehicle No.', value: 'KA 05 MN 2280' },
    { label: 'Branch', value: 'Kerala' },
  ] as DocField[],
  right: [
    { label: 'No.', value: 'Kerala · 20000232' },
    { label: 'Posting Date', value: '08-12-2026' },
    { label: 'Vendor DC No.', value: 'BCL/DC/77120' },
  ] as DocField[],
  lines: [
    { item: 'ITM-1001', description: 'Cement OPC 53, 50 kg bag', qty: '400', openQty: '400', uom: 'Bag', price: '310.00', disc: '0', taxCode: 'IGST18', total: '1,24,000.00', warehouse: 'KL-MAIN' },
    { item: 'ITM-2040', description: 'TMT Bar 12 mm Fe550', qty: '4,980', openQty: '5,000', uom: 'Kg', price: '52.00', disc: '1', taxCode: 'IGST18', total: '2,56,370.40', warehouse: 'KL-MAIN' },
  ] as DocLine[],
  totals: [
    { label: 'Total Before Discount', value: '₹3,80,370.40' },
    { label: 'Rounding', value: '₹– 0.07' },
    { label: 'Tax (IGST 18%)', value: '₹68,466.67' },
  ] as TotalsLine[],
  total: '₹4,48,837.00',
};
