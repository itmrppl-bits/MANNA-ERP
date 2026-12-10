// Sample data for Journal Entry (design/JournalEntry.dc.html). Replace with SAP reads (OJDT) later.
import type { DocField } from '../components/ap-docs';
import { PATHS } from '../paths';

export interface JournalLine { account: string; name: string; debit: string; credit: string }

export const journalEntry = {
  docNum: '30004417',
  left: [
    { label: 'Origin', value: 'A/R Invoice 18910218', to: PATHS.Invoice, after: ' (made by the system)' },
    { label: 'Branch', value: 'Kerala' },
    { label: 'Remarks', value: 'A/R Invoices – C10033' },
  ] as DocField[],
  right: [
    { label: 'Posting Date', value: '08-12-2026' },
    { label: 'Due Date', value: '07-01-2027' },
    { label: 'Tax Date', value: '08-12-2026' },
  ] as DocField[],
  totalDebit: '72,050.00',
  totalCredit: '72,050.00',
};

export const journalLines: JournalLine[] = [
  { account: 'C10033', name: 'Trivandrum Distributors', debit: '41,300.00', credit: '' },
  { account: '410100', name: 'Sales – Kerala', debit: '', credit: '35,000.00' },
  { account: '220310', name: 'Output CGST 9%', debit: '', credit: '3,150.00' },
  { account: '220320', name: 'Output SGST 9%', debit: '', credit: '3,150.00' },
  { account: '510100', name: 'Cost of goods sold', debit: '30,750.00', credit: '' },
  { account: '130100', name: 'Inventory – Trading goods', debit: '', credit: '30,750.00' },
];
