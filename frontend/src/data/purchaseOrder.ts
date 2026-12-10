// Sample data for Purchase Order (design/PurchaseOrder.dc.html). Replace with SAP reads (OPOR) later.
import type { DocField, DocLine, TotalsLine } from '../components/ap-docs';

export const purchaseOrder = {
  docNum: '22000184',
  receivedNote: '600 Bag already received on GRPO 20000231',
  remarks: 'Unload at Kochi yard. Supplier delivers in two loads.',
  left: [
    { label: 'Vendor', value: 'V30011 – Bharat Cement Ltd', bold: true },
    { label: 'Vendor Ref. No.', value: 'BCL/SO/40921' },
    { label: 'Branch', value: 'Kerala' },
    { label: 'Place of supply', value: '29 – Karnataka → IGST' },
  ] as DocField[],
  right: [
    { label: 'No.', value: 'Kerala · 22000184' },
    { label: 'Posting Date', value: '01-12-2026' },
    { label: 'Delivery Date', value: '10-12-2026' },
    { label: 'Buyer', value: 'Suresh Shah' },
  ] as DocField[],
  lines: [
    { item: 'ITM-1001', description: 'Cement OPC 53, 50 kg bag', qty: '1,000', openQty: '400', uom: 'Bag', price: '310.00', disc: '0', taxCode: 'IGST18', total: '3,10,000.00', warehouse: 'KL-MAIN' },
    { item: 'ITM-2040', description: 'TMT Bar 12 mm Fe550', qty: '5,000', openQty: '5,000', uom: 'Kg', price: '52.00', disc: '1', taxCode: 'IGST18', total: '2,57,400.00', warehouse: 'KL-MAIN' },
  ] as DocLine[],
  totals: [
    { label: 'Total Before Discount', value: '₹5,67,400.00' },
    { label: 'Rounding', value: '₹0.00' },
    { label: 'Tax (IGST 18%)', value: '₹1,02,132.00' },
  ] as TotalsLine[],
  total: '₹6,69,532.00',
};
