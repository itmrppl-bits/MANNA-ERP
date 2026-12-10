// Sample data for the Incoming Payments list (design/Payments.dc.html). Replace with SAP reads later.

export interface PaymentRow { no: string; cust: string; br: string; d: string; means: string; inv: string; amt: string }

export const paymentRows: PaymentRow[] = [
  { no: '20100086', cust: 'Malabar Agencies', br: 'Kerala', d: '08-12-2026', means: 'Bank · UTR FDRL…7712', inv: '18910205, 18910199', amt: '₹1,86,000' },
  { no: '20200041', cust: 'Rajkot Hardware', br: 'Gujarat', d: '06-12-2026', means: 'Cash', inv: '19010122', amt: '₹88,500' },
  { no: '20100085', cust: 'Kochi Traders', br: 'Kerala', d: '02-12-2026', means: 'Bank · UTR SBIN…0381', inv: '18910188', amt: '₹2,00,000' },
  { no: '20100084', cust: 'Trivandrum Distributors', br: 'Kerala', d: '01-12-2026', means: 'Cash + Bank', inv: '18910196 (part)', amt: '₹50,000' },
  { no: '20200040', cust: 'Surat Builders Supply', br: 'Gujarat', d: '01-12-2026', means: 'Bank · UTR HDFC…5521', inv: '19010117', amt: '₹1,20,000' },
];

/** Payment numbers already cancelled. */
export const cancelledPayments: string[] = ['20200040'];
