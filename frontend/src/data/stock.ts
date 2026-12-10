// Sample data for Stock (design/Stock.dc.html). Replace with SAP reads (OITW, OINM) later.
import { PATHS } from '../paths';

export const stockKpis = [
  { label: 'Stock value', value: '₹14,82,600' },
  { label: 'Committed to orders', value: '₹3,41,200' },
  { label: 'Ordered from vendors', value: '₹2,96,400' },
];

export const warehouses: [string, string][] = [
  ['all', 'All warehouses'],
  ['KL-MAIN', 'KL-MAIN – Kochi godown'],
  ['KL-SITE', 'KL-SITE – Kakkanad site'],
  ['KL-PROD', 'KL-PROD – Kochi plant'],
  ['KL-DAMAGE', 'KL-DAMAGE – Damage store'],
  ['GJ-MAIN', 'GJ-MAIN – Ahmedabad godown'],
];

/** One item in one warehouse. Quantities in the item's UoM; reorderAt 0 = no reorder level. */
export interface StockLine {
  code: string; name: string; uom: string; cost: number; wh: string;
  inStock: number; committed: number; ordered: number; reorderAt: number; vendor: string;
}

export const stockLines: StockLine[] = [
  { code: 'ITM-1001', name: 'Cement OPC 53, 50 kg bag', uom: 'Bag', cost: 342, wh: 'KL-MAIN', inStock: 1346, committed: 550, ordered: 0, reorderAt: 1500, vendor: 'Bharat Cement Ltd' },
  { code: 'ITM-1001', name: 'Cement OPC 53, 50 kg bag', uom: 'Bag', cost: 342, wh: 'KL-SITE', inStock: 200, committed: 200, ordered: 0, reorderAt: 0, vendor: '' },
  { code: 'ITM-1001', name: 'Cement OPC 53, 50 kg bag', uom: 'Bag', cost: 342, wh: 'GJ-MAIN', inStock: 2400, committed: 300, ordered: 1000, reorderAt: 800, vendor: 'Bharat Cement Ltd' },
  { code: 'ITM-2040', name: 'TMT Bar 12 mm Fe550', uom: 'Kg', cost: 55.4, wh: 'KL-MAIN', inStock: 13180, committed: 1000, ordered: 20, reorderAt: 5000, vendor: 'Kerala Steels' },
  { code: 'ITM-3105', name: 'Vitrified Tile 600×600', uom: 'Box', cost: 640, wh: 'KL-MAIN', inStock: 123, committed: 0, ordered: 200, reorderAt: 150, vendor: 'Morbi Ceramics' },
  { code: 'ITM-4410', name: 'PVC Pipe 4 inch, 6 m', uom: 'Nos', cost: 352, wh: 'KL-MAIN', inStock: 60, committed: 40, ordered: 0, reorderAt: 100, vendor: 'Supreme Pipes' },
  { code: 'RM-POL05', name: 'Polymer additive', uom: 'Kg', cost: 185, wh: 'KL-PROD', inStock: 180, committed: 350, ordered: 0, reorderAt: 500, vendor: 'Chem Polymers' },
  { code: 'FG-ADH20', name: 'Tile Adhesive 20 kg bag', uom: 'Bag', cost: 196.3, wh: 'KL-PROD', inStock: 1250, committed: 0, ordered: 750, reorderAt: 300, vendor: '' },
];

/** Warehouse journal, newest first. inQty/outQty are display strings ('' when none). */
export interface StockMovement { date: string; doc: string; to: string; item: string; wh: string; inQty: string; outQty: string; balance: string }

export const stockMovements: StockMovement[] = [
  { date: '10-12-2026', doc: 'Goods Issue 6000027', to: PATHS.GoodsIssue, item: 'Cement OPC 53', wh: 'KL-DAMAGE', inQty: '', outQty: '12', balance: '0' },
  { date: '09-12-2026', doc: 'Delivery 15000310', to: PATHS.Delivery, item: 'Cement OPC 53', wh: 'KL-MAIN', inQty: '', outQty: '500', balance: '1,346' },
  { date: '08-12-2026', doc: 'GRPO 20000232', to: PATHS.GoodsReceiptPO, item: 'Cement OPC 53', wh: 'KL-MAIN', inQty: '400', outQty: '', balance: '1,846' },
  { date: '08-12-2026', doc: 'Counting 6500005', to: PATHS.InventoryCounting, item: 'Cement OPC 53', wh: 'KL-MAIN', inQty: '', outQty: '4', balance: '1,446' },
  { date: '07-12-2026', doc: 'Transfer 6700058', to: PATHS.InventoryTransfer, item: 'Cement OPC 53', wh: 'KL-MAIN → KL-SITE', inQty: '', outQty: '200', balance: '1,450' },
  { date: '06-12-2026', doc: 'Production 202000041', to: PATHS.ProductionOrder, item: 'Cement OPC 53', wh: 'KL-MAIN', inQty: '', outQty: '250', balance: '1,650' },
];
