// Sample data for Inventory Counting (design/InventoryCounting.dc.html). Replace with SAP reads (OINC) later.
import type { DocField } from '../components/inventory';

export const countingDoc = { number: '6500005', status: 'Open', remarks: 'Recount cement stack B before closing.' };

export const countingFieldsLeft: DocField[] = [
  { label: 'Warehouse', value: 'KL-MAIN – Kochi main godown' },
  { label: 'Counted by', value: 'Meera Nair' },
  { label: 'Branch', value: 'Kerala' },
];

export const countingFieldsRight: DocField[] = [
  { label: 'Count Date', value: '08-12-2026' },
  { label: 'Type', value: 'Single counter' },
];

/** The page shows the difference, counted minus in stock. */
export interface CountLine { item: string; description: string; uom: string; inStock: number; counted: number }

export const countingLines: CountLine[] = [
  { item: 'ITM-1001', description: 'Cement OPC 53, 50 kg bag', uom: 'Bag', inStock: 1850, counted: 1846 },
  { item: 'ITM-2040', description: 'TMT Bar 12 mm Fe550', uom: 'Kg', inStock: 8200, counted: 8200 },
  { item: 'ITM-3105', description: 'Vitrified Tile 600×600', uom: 'Box', inStock: 120, counted: 123 },
  { item: 'ITM-4410', description: 'PVC Pipe 4 inch, 6 m', uom: 'Nos', inStock: 60, counted: 60 },
];
