import mongoose from 'mongoose';
import { tenantModel } from '../lib/tenant.js';

const { Schema } = mongoose;
const model = tenantModel;

/**
 * Marketing documents. One collection for all ten types; `copyTo` is the chain the screens offer.
 * side: who the partner is. screen: the permission key that guards it.
 */
export const DOC_META = {
  quotation: { label: 'Sales Quotation', side: 'sales', screen: 'so', dueLabel: 'Valid Until', copyTo: ['salesOrder'] },
  salesOrder: { label: 'Sales Order', side: 'sales', screen: 'so', dueLabel: 'Delivery Date', copyTo: ['delivery', 'arDownPayment', 'arInvoice'] },
  delivery: { label: 'Delivery', side: 'sales', screen: 'dlv', dueLabel: 'Delivery Date', copyTo: ['return', 'arInvoice'] },
  return: { label: 'Return', side: 'sales', screen: 'dlv', dueLabel: 'Return Date', copyTo: ['arCreditMemo'] },
  arDownPayment: { label: 'A/R Down Payment', side: 'sales', screen: 'inv', dueLabel: 'Due Date', copyTo: [] },
  arInvoice: { label: 'A/R Invoice', side: 'sales', screen: 'inv', dueLabel: 'Due Date', copyTo: ['arCreditMemo'] },
  arCreditMemo: { label: 'A/R Credit Memo', side: 'sales', screen: 'inv', dueLabel: 'Due Date', copyTo: [] },
  // asked for by the shop or by the system when stock falls below its minimum; purchasing turns it into a Purchase Order
  purchaseRequest: { label: 'Purchase Request', side: 'purchase', screen: 'buy', dueLabel: 'Required Date', copyTo: ['purchaseOrder'] },
  purchaseOrder: { label: 'Purchase Order', side: 'purchase', screen: 'buy', dueLabel: 'Delivery Date', copyTo: ['goodsReceiptPO', 'apInvoice'] },
  goodsReceiptPO: { label: 'Goods Receipt PO', side: 'purchase', screen: 'buy', dueLabel: 'Due Date', copyTo: ['apInvoice'] },
  apInvoice: { label: 'A/P Invoice', side: 'purchase', screen: 'buy', dueLabel: 'Due Date', copyTo: [] },
};
export const DOC_TYPES = Object.keys(DOC_META);

const lineSchema = new Schema({
  lineNum: Number,
  itemCode: { type: String, required: true },
  description: String,
  qty: { type: Number, required: true },
  /** what is still open to copy to the next document */
  openQty: { type: Number, default: 0 },
  uom: String,
  price: { type: Number, default: 0 },
  discPct: { type: Number, default: 0 },
  taxCode: String,
  taxPct: { type: Number, default: 0 },
  lineTotal: { type: Number, default: 0 },
  warehouse: String,
  /** item cost when the document was added – used for gross profit */
  cost: { type: Number, default: 0 },
  freeText: String,
  baseType: String,
  baseDocNum: Number,
  baseLine: Number,
  /** retread service lines */
  jobCard: String,
  serial: String,
}, { _id: false });

const documentSchema = new Schema({
  docType: { type: String, enum: DOC_TYPES, required: true, index: true },
  docNum: { type: Number, required: true },
  branch: { type: String, required: true, index: true },
  status: { type: String, enum: ['draft', 'open', 'closed', 'cancelled'], default: 'open', index: true },
  approval: { type: String, enum: ['none', 'pending', 'approved', 'rejected'], default: 'none' },
  approvalTemplate: String,
  bpCode: { type: String, required: true, index: true },
  bpName: String,
  bpRef: String,
  postingDate: { type: Date, required: true, index: true },
  dueDate: Date,
  docDate: Date,
  salesEmployee: String,
  owner: String,
  paymentTerms: String,
  placeOfSupply: String,
  taxType: { type: String, enum: ['CSGST', 'IGST'], default: 'CSGST' },
  shipTo: String,
  logistics: { dispatchThrough: String, destination: String, vehicleNo: String, eWayBill: String },
  reason: String,
  remarks: String,
  journalRemark: String,
  lines: [lineSchema],
  totalBeforeDiscount: { type: Number, default: 0 },
  discountPct: { type: Number, default: 0 },
  discountAmt: { type: Number, default: 0 },
  taxAmt: { type: Number, default: 0 },
  rounding: { type: Number, default: 0 },
  total: { type: Number, default: 0 },
  paidToDate: { type: Number, default: 0 },
  grossProfit: { type: Number, default: 0 },
  /** documents this one was copied from */
  base: [{ _id: false, docType: String, docNum: Number }],
  /** 'retread' for invoices the retreading workflow makes */
  source: String,
  sourceRef: Schema.Types.Mixed,
  closedManually: Boolean,
  createdBy: String,
  updatedBy: String,
}, { timestamps: true });
documentSchema.index({ docType: 1, docNum: 1 }, { unique: true });

const paymentSchema = new Schema({
  kind: { type: String, enum: ['incoming', 'outgoing'], required: true, index: true },
  docNum: { type: Number, required: true },
  branch: { type: String, required: true },
  bpCode: { type: String, required: true, index: true },
  bpName: String,
  postingDate: { type: Date, required: true },
  cash: { type: Number, default: 0 },
  transfer: { type: Number, default: 0 },
  transferDate: Date,
  reference: String,
  cashAccount: String,
  bankAccount: String,
  amount: { type: Number, required: true },
  /** invoices settled (and, on an incoming payment, A/R credit memos used up against them) */
  applied: [{ _id: false, docType: String, docNum: Number, amount: Number }],
  /** an outgoing payment that pays a customer back the credit of an A/R credit memo */
  refund: { type: Boolean, default: false },
  onAccount: { type: Number, default: 0 },
  remarks: String,
  status: { type: String, enum: ['posted', 'cancelled'], default: 'posted' },
  createdBy: String,
}, { timestamps: true });
paymentSchema.index({ kind: 1, docNum: 1 }, { unique: true });

export const INVENTORY_META = {
  goodsReceipt: { label: 'Goods Receipt' },
  goodsIssue: { label: 'Goods Issue' },
  transfer: { label: 'Inventory Transfer' },
  counting: { label: 'Inventory Counting' },
};

const inventoryDocSchema = new Schema({
  docType: { type: String, enum: Object.keys(INVENTORY_META), required: true, index: true },
  docNum: { type: Number, required: true },
  branch: { type: String, required: true },
  postingDate: { type: Date, required: true },
  warehouse: String,
  toWarehouse: String,
  reason: String,
  reference: String,
  countedBy: String,
  remarks: String,
  lines: [{
    _id: false,
    itemCode: String, description: String, uom: String,
    qty: { type: Number, default: 0 },
    unitCost: { type: Number, default: 0 },
    batch: String,
    /** set when a row is in another warehouse than the header (issues for production) */
    warehouse: String,
    systemQty: Number, countedQty: Number, variance: Number,
  }],
  total: { type: Number, default: 0 },
  /** the production order this goods issue / receipt was posted for */
  baseProduction: Number,
  /** draft: sent for approval ("Approve = Yes", as SAP's GI / GR approval), nothing posted yet */
  status: { type: String, enum: ['draft', 'posted', 'cancelled'], default: 'posted' },
  approval: { type: String, enum: ['none', 'pending', 'approved', 'rejected'], default: 'none' },
  createdBy: String,
}, { timestamps: true });
inventoryDocSchema.index({ docType: 1, docNum: 1 }, { unique: true });

/** The warehouse journal: one row each time stock goes in or out. */
const stockMoveSchema = new Schema({
  at: { type: Date, default: Date.now, index: true },
  postingDate: Date,
  itemCode: { type: String, index: true },
  itemName: String,
  warehouse: { type: String, index: true },
  qtyIn: { type: Number, default: 0 },
  qtyOut: { type: Number, default: 0 },
  balance: Number,
  doc: String,
  ref: Schema.Types.Mixed,
  branch: String,
});

const batchSchema = new Schema({
  kind: { type: String, enum: ['batch', 'serial'], default: 'batch' },
  number: { type: String, required: true },
  itemCode: { type: String, required: true },
  itemName: String,
  warehouse: String,
  qty: { type: Number, default: 0 },
  mfgDate: Date,
  expiryDate: Date,
  receivedDate: Date,
  soldTo: String,
  status: { type: String, default: 'Released' },
}, { timestamps: true });
batchSchema.index({ kind: 1, number: 1, itemCode: 1 }, { unique: true });

export const Document = model('Document', documentSchema);
export const Payment = model('Payment', paymentSchema);
export const InventoryDoc = model('InventoryDoc', inventoryDocSchema);
export const StockMove = model('StockMove', stockMoveSchema);
export const Batch = model('Batch', batchSchema);
