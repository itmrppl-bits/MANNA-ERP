import mongoose from 'mongoose';
import { tenantModel } from '../lib/tenant.js';

const { Schema } = mongoose;
const model = tenantModel;

/** level 0 = top title, 1 = sub-title, 2 = active (postable). balance is debit-positive. */
const glAccountSchema = new Schema({
  code: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  level: { type: Number, default: 2 },
  type: { type: String, enum: ['Title', 'Active'], default: 'Active' },
  balance: { type: Number, default: 0 },
}, { timestamps: true });

const journalEntrySchema = new Schema({
  number: { type: Number, required: true, unique: true },
  branch: String,
  postingDate: { type: Date, required: true, index: true },
  dueDate: Date,
  remarks: String,
  /** the document that made it, or null for a manual entry */
  origin: { label: String, kind: String, type: { type: String }, id: Schema.Types.Mixed },
  manual: { type: Boolean, default: false },
  lines: [{
    _id: false,
    account: String, name: String,
    bpCode: String, bpName: String,
    /** the vehicle this row's cost or income belongs to (SAP: a vehicle number as profit centre) */
    vehicle: String,
    debit: { type: Number, default: 0 },
    credit: { type: Number, default: 0 },
  }],
  total: Number,
  /** set on an entry made by a Fuel Entry */
  fuel: { _id: false, vehicle: String, litres: Number, rate: Number, odometer: Number },
  createdBy: String,
}, { timestamps: true });

/** A company vehicle: costs (fuel above all) are tagged to it on journal lines. */
const vehicleSchema = new Schema({
  number: { type: String, required: true, unique: true },
  name: String,
  fuelType: { type: String, enum: ['Diesel', 'Petrol', 'CNG', 'Electric'], default: 'Diesel' },
  branch: String,
  active: { type: Boolean, default: true },
  notes: String,
}, { timestamps: true });

export const PERIOD_STATUSES = ['Unlocked', 'Locked except sales', 'Locked', 'Closed'];

const postingPeriodSchema = new Schema({
  period: { type: String, required: true, unique: true },
  from: { type: Date, required: true },
  to: { type: Date, required: true },
  status: { type: String, enum: PERIOD_STATUSES, default: 'Unlocked' },
  note: String,
  fiscalYear: String,
}, { timestamps: true });

export const GLAccount = model('GLAccount', glAccountSchema);
export const JournalEntry = model('JournalEntry', journalEntrySchema);
export const PostingPeriod = model('PostingPeriod', postingPeriodSchema);
export const Vehicle = model('Vehicle', vehicleSchema);
