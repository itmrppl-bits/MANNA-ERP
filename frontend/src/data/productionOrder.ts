// Sample data for Production Order (design/ProductionOrder.dc.html). Replace with SAP reads (OWOR) later.
import type { DocField } from '../components/inventory';

export const productionDoc = {
  number: '202000041',
  status: 'Released',
  shortage: 'Polymer additive: 180 Kg available, 350 Kg still needed.',
  linkedSalesOrder: '18900449',
  shortRemark: 'Polymer additive is short by 170 Kg for the rest of the order.',
};

export const productionFieldsLeft: DocField[] = [
  { label: 'Product', bold: 'FG-ADH20 – Tile Adhesive 20 kg bag' },
  { label: 'Planned quantity', value: '2,000 Bag' },
  { label: 'Completed', bold: '1,250 Bag', value: ' (62%)' },
  { label: 'Warehouse', value: 'KL-PROD' },
];

export const productionDates: DocField[] = [
  { label: 'Order Date', value: '02-12-2026' },
  { label: 'Due Date', value: '12-12-2026' },
];

/** behind: issued is behind plan (amber); short: not enough available (red). */
export interface ProductionComponent { item: string; description: string; baseQty: string; planned: string; issued: string; available: string; wh: string; behind?: boolean; short?: boolean }

export const productionComponents: ProductionComponent[] = [
  { item: 'ITM-1001', description: 'Cement OPC 53', baseQty: '0.20', planned: '400 Bag', issued: '250 Bag', available: '1,846', wh: 'KL-MAIN' },
  { item: 'RM-SND01', description: 'Fine sand, washed', baseQty: '12.00', planned: '24,000 Kg', issued: '15,000 Kg', available: '31,500', wh: 'KL-PROD' },
  { item: 'RM-POL05', description: 'Polymer additive', baseQty: '0.40', planned: '800 Kg', issued: '450 Kg', available: '180', wh: 'KL-PROD', behind: true, short: true },
  { item: 'PK-BAG20', description: 'Printed bag 20 kg', baseQty: '1.00', planned: '2,000 Nos', issued: '1,250 Nos', available: '3,400', wh: 'KL-PROD' },
];
