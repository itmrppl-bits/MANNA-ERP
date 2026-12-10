// Sample data for Goods Receipt (design/GoodsReceipt.dc.html). Replace with SAP reads (OIGN) later.
import type { DocField } from '../components/inventory';

export const receiptDoc = { number: '5900012', status: 'Added', total: '36,350.00', remarks: 'After inventory counting 6500004.' };

export const receiptFieldsLeft: DocField[] = [
  { label: 'Warehouse', value: 'GJ-MAIN – Ahmedabad godown' },
  { label: 'Reason', value: 'Opening stock found in count' },
  { label: 'Branch', value: 'Gujarat' },
];

export const receiptFieldsRight: DocField[] = [
  { label: 'Posting Date', value: '06-12-2026' },
  { label: 'Price source', value: 'Last purchase price' },
];

export interface CostLine { item: string; description: string; qty: string; uom: string; unitCost: string; total: string }

export const receiptLines: CostLine[] = [
  { item: 'ITM-3105', description: 'Vitrified Tile 600×600', qty: '40', uom: 'Box', unitCost: '640.00', total: '25,600.00' },
  { item: 'ITM-4502', description: 'CPVC Elbow 1 inch', qty: '500', uom: 'Nos', unitCost: '21.50', total: '10,750.00' },
];
