// Sample data for Inventory Transfer (design/InventoryTransfer.dc.html). Replace with SAP reads (OWTR) later.
import type { DocField } from '../components/inventory';

export const transferDoc = { number: '6700058', status: 'Added', remarks: 'For Kochi Traders site work.' };

export const transferFieldsLeft: DocField[] = [
  { label: 'From warehouse', bold: 'KL-MAIN', value: ' – Kochi main godown' },
  { label: 'To warehouse', bold: 'KL-SITE', value: ' – Kakkanad site store' },
  { label: 'Branch', value: 'Kerala' },
];

export const transferFieldsRight: DocField[] = [
  { label: 'Posting Date', value: '07-12-2026' },
  { label: 'Vehicle No.', value: 'KL 07 CD 4521' },
];

export interface TransferLine { item: string; description: string; qty: string; uom: string; fromBefore: string; fromAfter: string; toAfter: string }

export const transferLines: TransferLine[] = [
  { item: 'ITM-1001', description: 'Cement OPC 53, 50 kg bag', qty: '200', uom: 'Bag', fromBefore: '2,050', fromAfter: '1,850', toAfter: '200' },
  { item: 'ITM-4410', description: 'PVC Pipe 4 inch, 6 m', qty: '40', uom: 'Nos', fromBefore: '100', fromAfter: '60', toAfter: '40' },
];
