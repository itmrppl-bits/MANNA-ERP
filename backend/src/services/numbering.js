import { Branch, Counter } from '../models/index.js';
import { bad } from '../lib/util.js';

/** First part of each document number. Number = base + branch.seriesOffset + running number. */
export const SERIES_BASE = {
  quotation: 23000000,
  salesOrder: 18900000,
  delivery: 15000000,
  return: 16000000,
  arDownPayment: 20300000,
  arInvoice: 18910000,
  arCreditMemo: 14000000,
  purchaseRequest: 21500000,
  purchaseOrder: 22000000,
  goodsReceiptPO: 20000000,
  apInvoice: 18000000,
  incomingPayment: 20100000,
  outgoingPayment: 21000000,
  goodsReceipt: 5900000,
  goodsIssue: 6000000,
  transfer: 6700000,
  counting: 6500000,
  productionOrder: 202000000,
};

async function bump(key) {
  const c = await Counter.findOneAndUpdate({ _id: key }, { $inc: { seq: 1 } }, { upsert: true, new: true });
  return c.seq;
}

export async function nextDocNum(type, branchName) {
  const base = SERIES_BASE[type];
  if (base === undefined) throw bad(`No number series for ${type}`);
  const br = await Branch.findOne({ name: branchName }).lean();
  if (!br) throw bad(`Branch "${branchName}" does not exist`);
  const seq = await bump(`${type}:${br.code}`);
  return base + (br.seriesOffset || 0) + seq;
}

/** Journal entries share one series across branches. */
export async function nextJournalNumber() {
  return 30000000 + (await bump('journalEntry'));
}

/** RO-1042, CL-0871, JC-0235, DL-0655, RI-0904, CB-207, HB-118 */
export async function nextSlip(prefix, pad = 4) {
  const seq = await bump(`rt:${prefix}`);
  return `${prefix}-${String(seq).padStart(pad, '0')}`;
}

/** C10041, V30025, L40004 */
export async function nextPartnerCode(type) {
  const letter = { customer: 'C', vendor: 'V', lead: 'L' }[type];
  if (!letter) throw bad('Unknown partner type');
  return letter + (await bump(`bp:${letter}`));
}
