// Sample data for the Chart of Accounts (design/GLAccounts.dc.html). Replace with SAP reads (OACT) later.

/** level 0 = top title, 1 = sub-title, 2 = active (postable) account. */
export interface GLAccount { code: string; name: string; level: 0 | 1 | 2; type: 'Title' | 'Active'; balance: string }

export const glBalancesAsAt = '08-12-2026';

export const glAccounts: GLAccount[] = [
  { code: '1', name: 'Assets', level: 0, type: 'Title', balance: '1,24,80,300' },
  { code: '11', name: 'Current assets', level: 1, type: 'Title', balance: '68,40,300' },
  { code: '110100', name: 'Cash in Hand – Kerala', level: 2, type: 'Active', balance: '1,84,100' },
  { code: '110200', name: 'Federal Bank – Current', level: 2, type: 'Active', balance: '6,10,000' },
  { code: '120100', name: 'Accounts Receivable', level: 2, type: 'Active', balance: '27,40,000' },
  { code: '130100', name: 'Inventory – Trading goods', level: 2, type: 'Active', balance: '14,82,600' },
  { code: '2', name: 'Liabilities', level: 0, type: 'Title', balance: '– 42,16,800' },
  { code: '210100', name: 'Accounts Payable', level: 2, type: 'Active', balance: '– 18,36,400' },
  { code: '220300', name: 'GST Output – CGST/SGST', level: 2, type: 'Active', balance: '– 3,22,480' },
  { code: '220400', name: 'GST Input credit', level: 2, type: 'Active', balance: '2,61,240' },
  { code: '4', name: 'Revenue', level: 0, type: 'Title', balance: '– 83,55,900' },
  { code: '410100', name: 'Sales – Kerala', level: 2, type: 'Active', balance: '– 47,10,500' },
  { code: '410200', name: 'Sales – Gujarat', level: 2, type: 'Active', balance: '– 36,45,400' },
  { code: '5', name: 'Expenses', level: 0, type: 'Title', balance: '73,94,900' },
  { code: '510100', name: 'Cost of goods sold', level: 2, type: 'Active', balance: '73,90,796' },
  { code: '510400', name: 'Stock write-off', level: 2, type: 'Active', balance: '4,104' },
];
