import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const userSchema = new Schema({
  username: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, required: true },
  /** 'All branches' or one branch name */
  branch: { type: String, default: 'All branches' },
  active: { type: Boolean, default: true },
  lastSignIn: Date,
}, { timestamps: true });

/** permissions: screen key → list of actions ticked. The Administrator role always has everything. */
const roleSchema = new Schema({
  name: { type: String, required: true, unique: true },
  isAdmin: { type: Boolean, default: false },
  permissions: { type: Schema.Types.Mixed, default: {} },
}, { timestamps: true, minimize: false });

const auditLogSchema = new Schema({
  at: { type: Date, default: Date.now, index: true },
  who: String,
  action: { type: String, index: true },
  document: String,
  /** what the screen needs to link to it: { kind, type, id } */
  ref: Schema.Types.Mixed,
  what: String,
  branch: String,
});

const approvalSchema = new Schema({
  docType: String,
  docNum: Number,
  kind: String,
  doc: String,
  customer: String,
  bpCode: String,
  amount: Number,
  branch: String,
  template: String,
  why: String,
  by: String,
  byRole: String,
  status: { type: String, enum: ['pending', 'approved', 'rejected', 'withdrawn'], default: 'pending', index: true },
  reason: String,
  remark: String,
  decidedBy: String,
  decidedAt: Date,
}, { timestamps: true });

export const User = model('User', userSchema);
export const Role = model('Role', roleSchema);
export const AuditLog = model('AuditLog', auditLogSchema);
export const Approval = model('Approval', approvalSchema);

/** Screens and the actions that apply to each. This is the permission grid in Users & Roles. */
export const PERMISSION_SCREENS = [
  { key: 'dash', screen: 'Dashboard', actions: ['View'] },
  { key: 'rt', screen: 'Retreading', actions: ['View', 'Add', 'Update'] },
  { key: 'so', screen: 'Quotations & Sales Orders', actions: ['View', 'Add', 'Update', 'Close', 'Cancel'] },
  { key: 'dlv', screen: 'Deliveries & Returns', actions: ['View', 'Add', 'Cancel'] },
  { key: 'inv', screen: 'A/R Invoices', actions: ['View', 'Add', 'Cancel'] },
  { key: 'pay', screen: 'Incoming Payments', actions: ['View', 'Add', 'Cancel'] },
  { key: 'buy', screen: 'Purchasing', actions: ['View', 'Add', 'Update', 'Close', 'Cancel'] },
  { key: 'vpay', screen: 'Outgoing Payments', actions: ['View', 'Add', 'Cancel'] },
  { key: 'stock', screen: 'Inventory', actions: ['View', 'Add'] },
  { key: 'prod', screen: 'Production', actions: ['View', 'Add', 'Update'] },
  { key: 'fin', screen: 'Financials', actions: ['View', 'Add', 'Manage'] },
  { key: 'appr', screen: 'Approval Requests', actions: ['View', 'Approve'] },
  { key: 'cust', screen: 'Master Data', actions: ['View', 'Add', 'Update'] },
  { key: 'rep', screen: 'Reports', actions: ['View'] },
  { key: 'users', screen: 'Users & Roles', actions: ['View', 'Manage'] },
  { key: 'audit', screen: 'Audit Trail', actions: ['View', 'Reset'] },
];
export const PERMISSION_COLUMNS = ['View', 'Add', 'Update', 'Close', 'Cancel', 'Approve', 'Manage', 'Reset'];
