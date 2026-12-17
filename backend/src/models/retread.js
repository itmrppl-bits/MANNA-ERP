import mongoose from 'mongoose';
import { tenantModel } from '../lib/tenant.js';

const { Schema } = mongoose;
const model = tenantModel;

/**
 * Retreading: Order Form → Collection → Inspection (Job Card) → Buffing → Skiving → Cementing →
 * Filling → Building → Curing (cold / hot chamber) → Delivery → Invoice + Delivery Form.
 */
export const RT_STAGES = ['Collected', 'Inspection', 'Buffing', 'Skiving', 'Cementing', 'Filling', 'Building', 'Curing', 'Ready for delivery'];
export const RT_STAGE = { collected: 0, inspection: 1, buffing: 2, skiving: 3, cementing: 4, filling: 5, building: 6, curing: 7, ready: 8, delivered: 99 };
export const RT_PROCESSES = ['Cold', 'Hot'];
export const RT_BATCH_SIZE = 12;
/** heat-up 2½ h + cure 3 h */
export const RT_CYCLE_MINUTES = 330;

const orderTyreSchema = new Schema({
  n: Number,
  size: String,
  brand: String,
  serial: String,
  pattern: String,
  process: { type: String, enum: RT_PROCESSES, default: 'Cold' },
  rate: { type: Number, default: 0 },
  received: { type: Boolean, default: false },
  damage: String,
  jobCard: String,
  /** the Sales Order (and its row) this tyre is charged on */
  so: Number,
  soLine: Number,
}, { _id: false });

const retreadOrderSchema = new Schema({
  orderNo: { type: String, required: true, unique: true },
  branch: String,
  status: { type: String, enum: ['Draft', 'Planned', 'Collected', 'In production', 'Delivered', 'Invoiced', 'Cancelled'], default: 'Planned', index: true },
  /** retreaded for our own stock, not for a customer: goes into a warehouse at the end */
  forStock: { type: Boolean, default: false },
  /** the Sales Order this work is charged on (Quotation → Sales Order → Retread Order → … → A/R Invoice) */
  salesOrder: { type: Number, index: true },
  stockItem: String,
  stockWarehouse: String,
  stockReceipt: [Number],
  customerCode: { type: String, required: true },
  customerName: String,
  phone: String,
  orderDate: Date,
  promisedDate: Date,
  collectBy: { type: String, enum: ['pickup', 'walkin'], default: 'pickup' },
  pickupAddress: String,
  instructions: String,
  tyres: [orderTyreSchema],
  /** written by a driver in the Manna Driver app: who, and the vehicle the tyres will come on */
  driver: { name: String, vehicle: String },
  slip: {
    no: String, at: Date, from: String, vehicle: String, driver: String, receivedBy: String,
  },
  createdBy: String,
}, { timestamps: true });

const jobCardSchema = new Schema({
  jobNo: { type: String, required: true, unique: true },
  branch: String,
  orderNo: { type: String, index: true },
  collectionNo: String,
  customerCode: String,
  customerName: String,
  size: String,
  brand: String,
  serial: String,
  pattern: String,
  process: { type: String, enum: RT_PROCESSES },
  rate: Number,
  promisedDate: Date,
  /** index into RT_STAGES; 99 = delivered */
  stage: { type: Number, default: RT_STAGE.inspection, index: true },
  status: { type: String, enum: ['Open', 'Rejected', 'Ready', 'Delivered'], default: 'Open', index: true },
  inspection: {
    dot: String,
    timesRetreaded: Number,
    treadLeft: Number,
    injuries: Number,
    checks: { bead: Boolean, side: Boolean, belt: Boolean, sep: Boolean, ply: Boolean },
    notes: String,
    decision: { type: String, enum: ['accept', 'repair', 'reject', null], default: null },
    rejectReason: String,
    by: String,
    at: Date,
  },
  /** measured at buffing, with who did it */
  buffing: {
    circumference: Number, width: Number, radius: Number, texture: String, by: String, at: Date,
  },
  /** material used on this tyre; each save is posted as a goods issue */
  materials: [{
    _id: false, itemCode: String, description: String, uom: String, qty: Number, warehouse: String, goodsIssue: Number, by: String, at: Date,
    /** issued, or waiting for a production order to make it (no stock when it was booked) */
    status: { type: String, enum: ['issued', 'waiting'], default: 'issued' },
    productionOrder: Number,
  }],
  /** one row per finished shop-floor stage */
  stageLog: [{ _id: false, stage: String, detail: String, operator: String, at: Date }],
  curingBatch: String,
  /** the special Production Order this tyre is made on, opened at collection */
  productionOrder: Number,
  deliveryNo: String,
  invoiceNo: String,
}, { timestamps: true });

const curingBatchSchema = new Schema({
  batchNo: { type: String, required: true, unique: true },
  process: { type: String, enum: RT_PROCESSES, required: true },
  status: { type: String, enum: ['Loading', 'Curing', 'Done'], default: 'Loading', index: true },
  jobCards: [String],
  startedAt: Date,
  readyAt: Date,
  finishedAt: Date,
  startedBy: String,
}, { timestamps: true });

const retreadDeliverySchema = new Schema({
  deliveryNo: { type: String, required: true, unique: true },
  branch: String,
  orderNo: String,
  collectionNo: String,
  customerCode: String,
  customerName: String,
  deliverTo: String,
  date: Date,
  vehicle: String,
  promisedDate: Date,
  status: { type: String, enum: ['Loading', 'Dispatched'], default: 'Loading' },
  dispatchedAt: Date,
  dispatchedBy: String,
  tyres: [{
    _id: false,
    jobNo: String, size: String, brand: String, serial: String, pattern: String,
    result: String, process: String, rate: Number,
    rejected: Boolean,
    loaded: { type: Boolean, default: false },
  }],
  /** RI-0904, and the A/R invoice number behind it */
  invoiceNo: String,
  invoiceDocNum: Number,
  createdBy: String,
}, { timestamps: true });

export const RetreadOrder = model('RetreadOrder', retreadOrderSchema);
export const JobCard = model('JobCard', jobCardSchema);
export const CuringBatch = model('CuringBatch', curingBatchSchema);
export const RetreadDelivery = model('RetreadDelivery', retreadDeliverySchema);
