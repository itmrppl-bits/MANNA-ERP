import mongoose from 'mongoose';
import { tenantModel } from '../lib/tenant.js';

const { Schema } = mongoose;
const model = tenantModel;

/** A branch is also a number series: document number = type base + seriesOffset + running number. */
const branchSchema = new Schema({
  code: { type: String, required: true, unique: true, trim: true },
  name: { type: String, required: true, unique: true, trim: true },
  state: { type: String, required: true },
  stateCode: String,
  seriesOffset: { type: Number, default: 0 },
  defaultWarehouse: String,
  active: { type: Boolean, default: true },
}, { timestamps: true });

const warehouseSchema = new Schema({
  code: { type: String, required: true, unique: true, trim: true },
  name: { type: String, required: true },
  branch: { type: String, required: true },
  active: { type: Boolean, default: true },
}, { timestamps: true });

const contactSchema = new Schema({
  name: String, position: String, mobile: String, email: String, isDefault: Boolean,
}, { _id: false });

/** Customers (C), vendors (V) and leads (L). balance: customers owe us, we owe vendors. */
const businessPartnerSchema = new Schema({
  code: { type: String, required: true, unique: true, trim: true },
  name: { type: String, required: true, trim: true },
  type: { type: String, enum: ['customer', 'vendor', 'lead'], required: true, index: true },
  group: String,
  branch: String,
  state: String,
  gstin: String,
  pan: String,
  phone: String,
  email: String,
  salesEmployee: String,
  priceList: { type: String, default: 'Dealer' },
  paymentTerms: { type: String, default: 'Net 30 days' },
  termsDays: { type: Number, default: 30 },
  creditLimit: { type: Number, default: 0 },
  balance: { type: Number, default: 0 },
  billTo: String,
  shipTo: String,
  contacts: [contactSchema],
  remarks: String,
  active: { type: Boolean, default: true },
}, { timestamps: true });

const itemStockSchema = new Schema({
  warehouse: { type: String, required: true },
  inStock: { type: Number, default: 0 },
  committed: { type: Number, default: 0 },
  ordered: { type: Number, default: 0 },
  reorderAt: { type: Number, default: 0 },
}, { _id: false });

const itemSchema = new Schema({
  code: { type: String, required: true, unique: true, trim: true },
  name: { type: String, required: true, trim: true },
  group: String,
  uom: { type: String, default: 'Nos' },
  hsn: String,
  gstPct: { type: Number, default: 18 },
  lastCost: { type: Number, default: 0 },
  /** price list name → price */
  prices: { type: Schema.Types.Mixed, default: {} },
  inventoryItem: { type: Boolean, default: true },
  salesItem: { type: Boolean, default: true },
  purchaseItem: { type: Boolean, default: true },
  managedBy: { type: String, enum: ['none', 'batch', 'serial'], default: 'none' },
  preferredVendor: String,
  stock: [itemStockSchema],
  active: { type: Boolean, default: true },
}, { timestamps: true, minimize: false });

/** Running numbers: document series, partner codes, retread slips. */
const counterSchema = new Schema({ _id: String, seq: { type: Number, default: 0 } });

export const Branch = model('Branch', branchSchema);
export const Warehouse = model('Warehouse', warehouseSchema);
export const BusinessPartner = model('BusinessPartner', businessPartnerSchema);
export const Item = model('Item', itemSchema);
export const Counter = model('Counter', counterSchema);
