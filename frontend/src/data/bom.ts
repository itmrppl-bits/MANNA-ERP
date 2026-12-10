// Sample data for Bill of Materials (design/BOM.dc.html). Replace with SAP reads (OITT) later.
import type { DocField } from '../components/inventory';

export const bomDoc = {
  name: 'Tile Adhesive 20 kg',
  type: 'Production BOM',
  costPerBag: '196.30',
  remarks: 'Selling price (Dealer list): ₹265 per bag. Margin ₹68.70.',
};

export const bomFieldsLeft: DocField[] = [
  { label: 'Parent item', bold: 'FG-ADH20 – Tile Adhesive 20 kg bag' },
  { label: 'Quantity', value: '1 Bag' },
  { label: 'Warehouse', value: 'KL-PROD' },
];

export const bomFieldsRight: DocField[] = [
  { label: 'Price list', value: 'Last purchase price' },
  { label: 'Distribution rule', value: 'Kerala plant' },
];

export interface BomLine { type: 'Item' | 'Resource'; item: string; description: string; qty: string; uom: string; unitCost: string; total: string; issue: string }

export const bomLines: BomLine[] = [
  { type: 'Item', item: 'ITM-1001', description: 'Cement OPC 53', qty: '0.20', uom: 'Bag', unitCost: '342.00', total: '68.40', issue: 'Backflush' },
  { type: 'Item', item: 'RM-SND01', description: 'Fine sand, washed', qty: '12.00', uom: 'Kg', unitCost: '1.20', total: '14.40', issue: 'Backflush' },
  { type: 'Item', item: 'RM-POL05', description: 'Polymer additive', qty: '0.40', uom: 'Kg', unitCost: '185.00', total: '74.00', issue: 'Manual' },
  { type: 'Item', item: 'PK-BAG20', description: 'Printed bag 20 kg', qty: '1.00', uom: 'Nos', unitCost: '9.50', total: '9.50', issue: 'Backflush' },
  { type: 'Resource', item: 'RS-MIX1', description: 'Mixer line 1', qty: '0.05', uom: 'Hour', unitCost: '600.00', total: '30.00', issue: '–' },
];
