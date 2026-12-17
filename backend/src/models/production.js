import mongoose from 'mongoose';
import { tenantModel } from '../lib/tenant.js';

const { Schema } = mongoose;
const model = tenantModel;

const bomSchema = new Schema({
  itemCode: { type: String, required: true, unique: true },
  itemName: String,
  type: { type: String, default: 'Production BOM' },
  quantity: { type: Number, default: 1 },
  uom: String,
  warehouse: String,
  priceList: { type: String, default: 'Last purchase price' },
  distributionRule: String,
  remarks: String,
  lines: [{
    _id: false,
    type: { type: String, enum: ['Item', 'Resource'], default: 'Item' },
    itemCode: String, description: String,
    qty: Number, uom: String, unitCost: Number,
    warehouse: String,
    issue: { type: String, default: 'Backflush' },
  }],
}, { timestamps: true });

const productionOrderSchema = new Schema({
  docNum: { type: Number, required: true, unique: true },
  branch: String,
  itemCode: { type: String, required: true },
  itemName: String,
  uom: String,
  plannedQty: { type: Number, required: true },
  completedQty: { type: Number, default: 0 },
  warehouse: String,
  status: { type: String, enum: ['Planned', 'Released', 'Closed', 'Cancelled'], default: 'Planned', index: true },
  orderDate: Date,
  dueDate: Date,
  salesOrder: Number,
  /** Standard: components from the product's Bill of Materials. Special: components typed for this order (SAP's special production order). */
  kind: { type: String, enum: ['Standard', 'Special'], default: 'Standard' },
  customer: String,
  customerName: String,
  /** a retread tyre's own order (SAP: a special production order per retread line) */
  jobCard: { type: String, index: true },
  remarks: String,
  components: [{
    _id: false,
    itemCode: String, description: String, uom: String,
    baseQty: Number, plannedQty: Number,
    issuedQty: { type: Number, default: 0 },
    warehouse: String,
  }],
  /** each report of completion: the goods issue of the components and the goods receipt of the product it posted */
  postings: [{ _id: false, qty: Number, postingDate: Date, goodsIssue: Number, goodsReceipt: Number, cost: Number }],
  createdBy: String,
}, { timestamps: true });

export const Bom = model('Bom', bomSchema);
export const ProductionOrder = model('ProductionOrder', productionOrderSchema);
