// Sample data for the Audit Trail (design/Audit.dc.html). Replace with the app's audit log later.
import type { TagTone } from '../components/ui';
import { PATHS } from '../paths';

export interface AuditEntry { when: string; who: string; action: string; tone: TagTone; document: string; to: string; what: string }

export const auditEntries: AuditEntry[] = [
  { when: '08 Dec, 11:52', who: 'deepa', action: 'Approve', tone: 'green', document: 'Sales Order 18900453', to: PATHS.Approvals, what: 'Approved SO-CrAmt_Exceed. Remark: customer paid ₹2 lakh today.' },
  { when: '08 Dec, 11:40', who: 'anil', action: 'Draft', tone: 'violet', document: 'Sales Order 18900453', to: PATHS.SalesOrder, what: 'Saved as draft and sent for approval (over credit limit).' },
  { when: '08 Dec, 11:05', who: 'priya', action: 'Add', tone: 'blue', document: 'A/R Invoice 18910218', to: PATHS.Invoice, what: 'Copied from Sales Order 18900450. Order closed.' },
  { when: '08 Dec, 10:31', who: 'priya', action: 'Add', tone: 'blue', document: 'Incoming Payment 20100086', to: PATHS.Payment, what: '₹1,86,000 bank transfer applied to 2 invoices of Malabar Agencies.' },
  { when: '07 Dec, 18:14', who: 'admin', action: 'Role change', tone: 'gray', document: 'Role: Approver', to: PATHS.Users, what: 'Ticked Audit Trail – View.' },
  { when: '07 Dec, 17:22', who: 'ravi', action: 'Draft', tone: 'violet', document: 'Sales Order 19000319', to: PATHS.Approvals, what: 'Approval set to Yes on the Accounting tab (SO-CrDays_Exceed).' },
  { when: '07 Dec, 16:48', who: 'anil', action: 'Update', tone: 'amber', document: 'Sales Order 18900449', to: PATHS.SalesOrders, what: 'Delivery date 06-12-2026 → 08-12-2026.' },
  { when: '05 Dec, 12:44', who: 'deepa', action: 'Reject', tone: 'red', document: 'Sales Order draft 1195', to: PATHS.Approvals, what: 'Reason: customer has two invoices more than 90 days overdue.' },
  { when: '04 Dec, 09:20', who: 'anil', action: 'Cancel', tone: 'gray', document: 'Sales Order 19000316', to: PATHS.SalesOrders, what: 'Cancelled before any invoice. Committed stock released.' },
  { when: '03 Dec, 15:02', who: 'admin', action: 'User change', tone: 'gray', document: 'User: suresh', to: PATHS.Users, what: 'Can sign in switched off.' },
];

export const auditTotal = 214;
