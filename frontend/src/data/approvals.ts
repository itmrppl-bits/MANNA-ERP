// Sample data for Approval Requests (design/Approvals.dc.html). Replace with SAP approval reads later.

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface ApprovalRequest {
  id: string; kind: string; doc: string; customer: string; amount: string; template: string;
  by: string; when: string; mine: boolean; status: ApprovalStatus; why: string; reason?: string;
}

export const approvalRequests: ApprovalRequest[] = [
  { id: 'r1', kind: 'Sales Order draft', doc: 'Sales Order 18900453', customer: 'Kochi Traders (C10021)', amount: '₹2,95,897', template: 'SO-CrAmt_Exceed', by: 'anil · Sales Executive', when: '08 Dec, 11:40', mine: false, status: 'pending', why: 'Balance ₹6,20,000 + open orders ₹1,05,000 + this order ₹2,95,897 = ₹10,20,897, more than the credit limit of ₹10,00,000.' },
  { id: 'r2', kind: 'A/R Invoice draft', doc: 'A/R Invoice draft 1207', customer: 'Ahmedabad Polymers (C20003)', amount: '₹1,12,100', template: 'Negative GP', by: 'priya · Accounts', when: '08 Dec, 10:05', mine: false, status: 'pending', why: 'Selling below cost: gross profit is – ₹3,400 on this invoice.' },
  { id: 'r3', kind: 'Sales Order draft', doc: 'Sales Order 19000319', customer: 'Surat Builders Supply (C20007)', amount: '₹64,900', template: 'SO-CrDays_Exceed', by: 'ravi · Sales Executive', when: '07 Dec, 17:22', mine: false, status: 'pending', why: 'Approval was set to Yes on the Accounting tab.' },
  { id: 'r4', kind: 'Sales Order draft', doc: 'Sales Order draft 1198', customer: 'Malabar Agencies (C10014)', amount: '₹1,41,600', template: 'SO-CrAmt_Exceed', by: 'admin · Administrator', when: '06 Dec, 15:10', mine: true, status: 'approved', why: 'Order would take the customer ₹41,600 over the credit limit.' },
  { id: 'r5', kind: 'Sales Order draft', doc: 'Sales Order draft 1195', customer: 'Vadodara Tiles Centre (C20019)', amount: '₹2,06,500', template: 'SO-CrAmt_Exceed', by: 'admin · Administrator', when: '05 Dec, 12:30', mine: true, status: 'rejected', reason: 'Customer has two invoices more than 90 days overdue. Collect first.', why: 'Order would take the customer ₹1,06,500 over the credit limit.' },
];
