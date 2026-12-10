/** An error the API answers with a status and a message the screen can show. */
export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export const bad = (message, details) => new HttpError(400, message, details);
export const notFound = (what) => new HttpError(404, `${what} not found`);
export const forbidden = (message = 'Your role may not do this') => new HttpError(403, message);

/** Lets a route be an async function; a thrown error goes to the error handler. */
export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export const num = (v, fallback = 0) => {
  const n = typeof v === 'string' ? Number(v.replace(/,/g, '')) : Number(v);
  return Number.isFinite(n) ? n : fallback;
};

/** Dates are stored as UTC midnight of the calendar day, so 2026-12-08 stays the 8th everywhere. */
export function toDate(value, field = 'Date') {
  if (value === undefined || value === null || value === '') return null;
  const d = value instanceof Date ? value : new Date(String(value).length === 10 ? `${value}T00:00:00.000Z` : value);
  if (Number.isNaN(d.getTime())) throw bad(`${field} is not a valid date`);
  return d;
}

export function today() {
  const n = new Date();
  return new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()));
}

export const addDays = (d, days) => new Date(new Date(d).getTime() + days * 86400000);

export const ymd = (d) => new Date(d).toISOString().slice(0, 10);
export const dmy = (d) => { const s = ymd(d); return `${s.slice(8, 10)}-${s.slice(5, 7)}-${s.slice(0, 4)}`; };

export const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Indian grouping for messages: ₹10,20,897 */
export const inr = (n, decimals = 0) =>
  '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

export const qtyText = (n) => Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 3 });
