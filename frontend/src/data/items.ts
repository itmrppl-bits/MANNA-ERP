// Sample data for Items (design/Items.dc.html). Replace with SAP reads (OITM, ITM1, OITW) later.

export interface ItemWarehouse { warehouse: string; inStock: number; committed: number; ordered: number }

export interface Item {
  code: string; name: string; group: string; uom: string; gstPct: number; lastCost: number;
  /** Dealer, Distributor, Contractor, Retail */
  prices: [number, number, number, number];
  warehouses: ItemWarehouse[];
}

export const priceListNames = ['Dealer', 'Distributor', 'Contractor', 'Retail'];

export const itemTypes = ['Inventory item', 'Sales item', 'Purchase item'];

const wh = (warehouse: string, inStock: number, committed: number, ordered: number): ItemWarehouse => ({ warehouse, inStock, committed, ordered });

export const items: Item[] = [
  { code: 'ITM-1001', name: 'Cement OPC 53, 50 kg bag', group: 'Cement', uom: 'Bag', gstPct: 18, lastCost: 342, prices: [380, 372, 375, 395], warehouses: [wh('KL-MAIN', 1850, 550, 0), wh('GJ-MAIN', 2400, 300, 1000)] },
  { code: 'ITM-2040', name: 'TMT Bar 12 mm Fe550', group: 'Steel', uom: 'Kg', gstPct: 18, lastCost: 55.4, prices: [62, 60.5, 61, 65], warehouses: [wh('KL-MAIN', 8200, 1000, 0), wh('GJ-MAIN', 5600, 0, 4000)] },
  { code: 'ITM-3105', name: 'Vitrified Tile 600×600', group: 'Tiles', uom: 'Box', gstPct: 18, lastCost: 640, prices: [720, 700, 710, 760], warehouses: [wh('KL-MAIN', 120, 0, 200), wh('GJ-MAIN', 340, 80, 0)] },
  { code: 'ITM-4410', name: 'PVC Pipe 4 inch, 6 m', group: 'Plumbing', uom: 'Nos', gstPct: 18, lastCost: 352, prices: [400, 390, 395, 420], warehouses: [wh('KL-MAIN', 60, 40, 0), wh('GJ-MAIN', 210, 0, 0)] },
  { code: 'ITM-4502', name: 'CPVC Elbow 1 inch', group: 'Plumbing', uom: 'Nos', gstPct: 18, lastCost: 21.5, prices: [28, 25, 27, 30], warehouses: [wh('KL-MAIN', 0, 0, 500), wh('GJ-MAIN', 0, 0, 0)] },
];
