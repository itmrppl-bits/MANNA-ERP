/**
 * The two collections of the main database: the companies and the people who may sign in.
 * Everything else belongs to a company and lives in that company's own database (lib/tenant.js).
 */
import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const companySchema = new Schema({
  /** short code, also the last part of the database name: MANNA → <main>_manna */
  code: { type: String, required: true, unique: true, uppercase: true, trim: true },
  name: { type: String, required: true, trim: true },
  dbName: { type: String, required: true, unique: true },
  /** printed on invoices */
  address: String,
  gstin: String,
  state: String,
  /** printed at the foot of invoices, as on the SAP tax-invoice layout */
  pan: String,
  bank: { name: String, branch: String, accountNo: String, ifsc: String },
  jurisdiction: String,
  declaration: String,
  invoiceTerms: String,
  active: { type: Boolean, default: true },
  createdBy: String,
}, { timestamps: true });

/** What one user may do in one company. The role's ticks are kept in that company's database. */
const accessSchema = new Schema({
  company: { type: String, required: true },
  role: { type: String, required: true },
  /** 'All branches' or one branch name of that company */
  branch: { type: String, default: 'All branches' },
  active: { type: Boolean, default: true },
  /**
   * This user's own screen access in this company (screen key → actions), set on the user's form.
   * Not set: the user has exactly what the role has.
   */
  permissions: { type: Schema.Types.Mixed, default: undefined },
}, { _id: false });

const userSchema = new Schema({
  username: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true },
  passwordHash: { type: String, required: true, select: false },
  access: { type: [accessSchema], default: [] },
  /** may add companies and switch them on and off */
  platformAdmin: { type: Boolean, default: false },
  lastCompany: String,
  lastSignIn: Date,
}, { timestamps: true });

export const Company = model('Company', companySchema);
export const User = model('User', userSchema);
