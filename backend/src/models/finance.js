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
    debit: { type: Number, default: 0 },
    credit: { type: Number, default: 0 },
  }],
  total: Number,
  createdBy: String,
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
