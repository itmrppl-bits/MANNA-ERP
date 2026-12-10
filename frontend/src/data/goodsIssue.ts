// Sample data for Goods Issue (design/GoodsIssue.dc.html). Replace with SAP reads (OIGE) later.
import type { DocField } from '../components/inventory';
import type { CostLine } from './goodsReceipt';

export const issueDoc = { number: '6000027', status: 'Added', total: '4,104.00', remarks: 'Torn bags from Returns 16000021.' };

export const issueFieldsLeft: DocField[] = [
  { label: 'Warehouse', value: 'KL-DAMAGE – Kochi damage store' },
  { label: 'Reason', value: 'Write-off – damaged' },
  { label: 'Branch', value: 'Kerala' },
];

export const issueFieldsRight: DocField[] = [
  { label: 'Posting Date', value: '10-12-2026' },
  { label: 'G/L account', value: '510400 – Stock write-off' },
];

export const issueLines: CostLine[] = [
  { item: 'ITM-1001', description: 'Cement OPC 53, 50 kg bag', qty: '12', uom: 'Bag', unitCost: '342.00', total: '4,104.00' },
];
