// Sample data for Posting Periods (design/PostingPeriods.dc.html). Replace with SAP reads (OFPR) later.
import type { TagTone } from '../components/ui';

export interface PostingPeriod { period: string; from: string; to: string; status: string; tone: TagTone; note: string }

export const fiscalYear = 'FY 2026-27';

export const postingPeriods: PostingPeriod[] = [
  { period: '2026-04 … 2026-09', from: '01-04-2026', to: '30-09-2026', status: 'Closed', tone: 'gray', note: 'Audited' },
  { period: '2026-10', from: '01-10-2026', to: '31-10-2026', status: 'Locked', tone: 'red', note: 'GSTR-3B filed' },
  { period: '2026-11', from: '01-11-2026', to: '30-11-2026', status: 'Locked except sales', tone: 'amber', note: 'GSTR-1 due 11 Dec' },
  { period: '2026-12', from: '01-12-2026', to: '31-12-2026', status: 'Unlocked', tone: 'green', note: 'Current' },
  { period: '2027-01 … 2027-03', from: '01-01-2027', to: '31-03-2027', status: 'Unlocked', tone: 'green', note: '' },
];
