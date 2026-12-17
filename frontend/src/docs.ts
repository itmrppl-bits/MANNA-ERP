/**
 * The ten marketing documents share three screens (list, add, open). This table says how each one
 * differs: its URL, its words, and which permission screen guards it (the same key the API checks).
 */
export type DocType =
  | 'quotation' | 'salesOrder' | 'delivery' | 'return' | 'arDownPayment' | 'arInvoice' | 'arCreditMemo'
  | 'purchaseRequest' | 'purchaseOrder' | 'goodsReceiptPO' | 'apInvoice';

export interface DocDef {
  type: DocType;
  path: string;
  label: string;
  plural: string;
  group: 'Sales – A/R' | 'Purchasing – A/P';
  side: 'sales' | 'purchase';
  /** permission screen key, as in Users & Roles */
  screen: string;
  /** label of the second date */
  dueLabel: string;
  /** heading of the "what is left" column in the list */
  openLabel: string;
  /** money is collected or paid against it */
  payable: boolean;
  /** what happens to stock, shown under the rows while adding */
  stockNote: string;
  /** label of the reason box, for documents that need one */
  reason?: string;
  logistics?: boolean;
}

export const DOCS: DocDef[] = [
  { type: 'quotation', path: '/sales/quotations', label: 'Sales Quotation', plural: 'Sales Quotations', group: 'Sales – A/R', side: 'sales', screen: 'so', dueLabel: 'Valid Until', openLabel: 'Open to order', payable: false, stockNote: 'A quotation reserves nothing. Copy it to a Sales Order when the customer agrees.' },
  { type: 'salesOrder', path: '/sales/orders', label: 'Sales Order', plural: 'Sales Orders', group: 'Sales – A/R', side: 'sales', screen: 'so', dueLabel: 'Delivery Date', openLabel: 'Open to deliver', payable: false, stockNote: 'The quantities are committed in the warehouse until they are delivered or the order is closed.', logistics: true },
  { type: 'delivery', path: '/sales/deliveries', label: 'Delivery', plural: 'Deliveries', group: 'Sales – A/R', side: 'sales', screen: 'dlv', dueLabel: 'Delivery Date', openLabel: 'Open to invoice', payable: false, stockNote: 'Stock leaves the warehouse when the delivery is added.', logistics: true },
  { type: 'return', path: '/sales/returns', label: 'Return', plural: 'Returns', group: 'Sales – A/R', side: 'sales', screen: 'dlv', dueLabel: 'Return Date', openLabel: 'Open to credit', payable: false, stockNote: 'Stock comes back into the warehouse when the return is added.', reason: 'Reason for return' },
  { type: 'arDownPayment', path: '/sales/down-payments', label: 'A/R Down Payment', plural: 'A/R Down Payments', group: 'Sales – A/R', side: 'sales', screen: 'inv', dueLabel: 'Due Date', openLabel: 'Balance due', payable: true, stockNote: 'A down payment asks for money in advance. It does not move stock or use up the order.' },
  { type: 'arInvoice', path: '/sales/invoices', label: 'A/R Invoice', plural: 'A/R Invoices', group: 'Sales – A/R', side: 'sales', screen: 'inv', dueLabel: 'Due Date', openLabel: 'Balance due', payable: true, stockNote: 'Rows copied from a delivery only bill. Other rows also take the stock out.', logistics: true },
  { type: 'arCreditMemo', path: '/sales/credit-memos', label: 'A/R Credit Memo', plural: 'A/R Credit Memos', group: 'Sales – A/R', side: 'sales', screen: 'inv', dueLabel: 'Due Date', openLabel: 'Credit left', payable: false, stockNote: 'Rows copied from a return only credit. Other rows also take the stock back in.', reason: 'Reason for credit' },
  { type: 'purchaseRequest', path: '/purchasing/requests', label: 'Purchase Request', plural: 'Purchase Requests', group: 'Purchasing – A/P', side: 'purchase', screen: 'buy', dueLabel: 'Required Date', openLabel: 'Open to order', payable: false, stockNote: 'A request does not move stock. Copy it to a Purchase Order to buy.' },
  { type: 'purchaseOrder', path: '/purchasing/orders', label: 'Purchase Order', plural: 'Purchase Orders', group: 'Purchasing – A/P', side: 'purchase', screen: 'buy', dueLabel: 'Delivery Date', openLabel: 'Open to receive', payable: false, stockNote: 'The quantities show as ordered in the warehouse until they are received.' },
  { type: 'goodsReceiptPO', path: '/purchasing/goods-receipt-po', label: 'Goods Receipt PO', plural: 'Goods Receipt POs', group: 'Purchasing – A/P', side: 'purchase', screen: 'buy', dueLabel: 'Due Date', openLabel: 'Open to invoice', payable: false, stockNote: 'Stock comes into the warehouse when the receipt is added.' },
  { type: 'apInvoice', path: '/purchasing/invoices', label: 'A/P Invoice', plural: 'A/P Invoices', group: 'Purchasing – A/P', side: 'purchase', screen: 'buy', dueLabel: 'Due Date', openLabel: 'Balance due', payable: true, stockNote: 'Rows copied from a goods receipt only bill. Other rows also take the stock in.' },
];

const BY_TYPE = new Map(DOCS.map((d) => [d.type as string, d]));

export function docDef(type: string): DocDef {
  const d = BY_TYPE.get(type);
  if (!d) throw new Error(`Unknown document type ${type}`);
  return d;
}

export const docList = (type: string) => docDef(type).path;
export const docNew = (type: string) => `${docDef(type).path}/new`;
export const docView = (type: string, docNum: number | string) => `${docDef(type).path}/${docNum}`;

/** Start a new document from the open rows of another: /sales/deliveries/new?from=salesOrder:18900445 */
export const docCopy = (target: string, fromType: string, fromNum: number | string) => `${docNew(target)}?from=${fromType}:${fromNum}`;

/** The four warehouse documents share screens the same way. */
export type InvDocType = 'transfer' | 'goodsReceipt' | 'goodsIssue' | 'counting';

export interface InvDocDef { type: InvDocType; path: string; label: string; plural: string }

export const INV_DOCS: InvDocDef[] = [
  { type: 'transfer', path: '/inventory/transfer', label: 'Inventory Transfer', plural: 'Inventory Transfers' },
  { type: 'goodsReceipt', path: '/inventory/goods-receipt', label: 'Goods Receipt', plural: 'Goods Receipts' },
  { type: 'goodsIssue', path: '/inventory/goods-issue', label: 'Goods Issue', plural: 'Goods Issues' },
  { type: 'counting', path: '/inventory/counting', label: 'Inventory Counting', plural: 'Inventory Countings' },
];

export function invDocDef(type: string): InvDocDef {
  const d = INV_DOCS.find((x) => x.type === type);
  if (!d) throw new Error(`Unknown inventory document ${type}`);
  return d;
}
export const invDocView = (type: string, docNum: number | string) => `${invDocDef(type).path}/${docNum}`;

/** Where a payment opens. */
export const paymentPath = (kind: 'incoming' | 'outgoing') => `/banking/${kind}`;
export const paymentView = (kind: string, docNum: number | string) => `/banking/${kind === 'outgoing' ? 'outgoing' : 'incoming'}/${docNum}`;

/** A link target for a row of the audit trail or a "related document" list: { kind, type, id } from the API. */
export function refPath(ref: { kind?: string; type?: string; id?: string | number } | null | undefined): string | null {
  if (!ref || ref.id === undefined || ref.id === null) return null;
  switch (ref.kind) {
    case 'doc': return ref.type && BY_TYPE.has(ref.type) ? docView(ref.type, ref.id) : null;
    case 'payment': return paymentView(ref.type || 'incoming', ref.id);
    case 'inventory': return ref.type && INV_DOCS.some((d) => d.type === ref.type) ? invDocView(ref.type, ref.id) : null;
    case 'production': return `/production/orders/${ref.id}`;
    case 'bom': return `/production/bom?item=${encodeURIComponent(String(ref.id))}`;
    case 'je': return `/financials/journal-entries/${ref.id}`;
    case 'bp': return `/master/business-partners/${ref.id}`;
    case 'item': return `/master/items?item=${encodeURIComponent(String(ref.id))}`;
    case 'gl': return '/financials/accounts';
    case 'period': return '/financials/posting-periods';
    case 'user': case 'role': return '/admin/users';
    case 'rt-order': return `/retread/orders/${ref.id}`;
    case 'rt-job': return `/retread/job-cards/${ref.id}`;
    case 'rt-curing': return '/retread/curing';
    case 'rt-delivery': return `/retread/deliveries/${ref.id}`;
    default: return null;
  }
}
