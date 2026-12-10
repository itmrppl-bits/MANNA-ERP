/** How dates, money and quantities are shown everywhere. Dates from the API are ISO strings at UTC midnight. */

/** Indian grouping: ₹1,42,60,000 (a negative amount reads −₹390) */
export function inr(n: number | null | undefined, decimals = 0): string {
  const v = Number(n || 0);
  return (v < 0 ? '−' : '') + '₹' + Math.abs(v).toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** Money on a document row: paise shown only when there are any. */
export function inr2(n: number | null | undefined): string {
  const v = Number(n || 0);
  return inr(v, Number.isInteger(v) ? 0 : 2);
}

export function qty(n: number | null | undefined, decimals = 3): string {
  return Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: decimals });
}

/** 08-12-2026 */
export function fmtDate(value: string | Date | null | undefined): string {
  if (!value) return '–';
  const s = typeof value === 'string' ? value : value.toISOString();
  return `${s.slice(8, 10)}-${s.slice(5, 7)}-${s.slice(0, 4)}`;
}

/** 08-12-2026 14:05, in the browser's time zone (for things that happen at a moment: audit rows, stage finished). */
export function fmtDateTime(value: string | Date | null | undefined): string {
  if (!value) return '–';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '–';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 20:28, in the browser's time zone */
export function fmtTime(value: string | Date | null | undefined): string {
  if (!value) return '–';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '–';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** The value a <input type="date"> wants: 2026-12-08 */
export function ymd(value: string | Date | null | undefined): string {
  if (!value) return '';
  if (typeof value === 'string') return value.slice(0, 10);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${value.getFullYear()}-${p(value.getMonth() + 1)}-${p(value.getDate())}`;
}

export const todayYmd = () => ymd(new Date());

export function addDaysYmd(from: string, days: number): string {
  const d = new Date(`${from}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole days from today to the date (negative = in the past). */
export function daysFromToday(value: string | Date | null | undefined): number {
  if (!value) return 0;
  const day = ymd(typeof value === 'string' ? value : value.toISOString());
  return Math.round((Date.parse(`${day}T00:00:00.000Z`) - Date.parse(`${todayYmd()}T00:00:00.000Z`)) / 86400000);
}

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const below100 = (n: number): string => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`);
const below1000 = (n: number): string => (n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${below100(n % 100)}` : ''}` : below100(n));

/** "Rupees Twenty Four Thousand Seven Hundred Eighty Only" – whole rupees, Indian system. */
export function rupeesInWords(amount: number): string {
  let n = Math.round(Math.abs(amount));
  if (n === 0) return 'Rupees Zero Only';
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000); n %= 10000000;
  const lakh = Math.floor(n / 100000); n %= 100000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  if (crore) parts.push(`${below1000(crore)} Crore`);
  if (lakh) parts.push(`${below100(lakh)} Lakh`);
  if (thousand) parts.push(`${below100(thousand)} Thousand`);
  if (n) parts.push(below1000(n));
  return `Rupees ${parts.join(' ')} Only`;
}
