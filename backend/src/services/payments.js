import { Branch, BusinessPartner, Document, GLAccount, Payment } from '../models/index.js';
import { bad, inr, notFound, num, round2, toDate, today } from '../lib/util.js';
import { nextDocNum } from './numbering.js';
import { audit } from './audit.js';
import { ACC, assertPeriodOpen, postJournal, reverseJournals } from './finance.js';
import { docLabel } from './documents.js';

const KIND = {
  incoming: { label: 'Incoming Payment', series: 'incomingPayment', partner: 'customer', invoiceTypes: ['arInvoice', 'arDownPayment'] },
  outgoing: { label: 'Outgoing Payment', series: 'outgoingPayment', partner: 'vendor', invoiceTypes: ['apInvoice'] },
};
export const paymentLabel = (kind, docNum) => `${KIND[kind].label} ${docNum}`;
const paymentRef = (kind, docNum) => ({ kind: 'payment', type: kind, id: docNum });

/** Open invoices of a partner with what is still due on each. */
export async function openInvoices(kind, bpCode) {
  const docs = await Document.find({ docType: { $in: KIND[kind].invoiceTypes }, bpCode, status: 'open' }).sort({ dueDate: 1 }).lean();
  const now = today();
  return docs.map((d) => ({
    docType: d.docType, docNum: d.docNum, label: docLabel(d.docType, d.docNum), bpRef: d.bpRef,
    postingDate: d.postingDate, dueDate: d.dueDate, total: d.total,
    balance: round2(d.total - d.paidToDate), overdue: !!d.dueDate && d.dueDate < now,
    retreadNo: d.sourceRef?.invoiceNo,
  })).filter((d) => d.balance > 0);
}

export async function createPayment(kind, input, req) {
  const k = KIND[kind];
  if (!k) throw bad('Unknown payment kind');
  const bp = await BusinessPartner.findOne({ code: String(input.bpCode || '').trim() });
  if (!bp || bp.type !== k.partner) throw bad(`Choose a ${k.partner}`, { field: 'bpCode' });

  const branchName = req.user.branch !== 'All branches' ? req.user.branch : (input.branch || bp.branch);
  const branch = await Branch.findOne({ name: branchName }).lean();
  if (!branch) throw bad('Choose a branch', { field: 'branch' });

  const postingDate = toDate(input.postingDate, 'Posting date') || today();
  await assertPeriodOpen(postingDate, kind === 'incoming' ? 'sales' : 'other');

  const cash = round2(num(input.cash));
  const transfer = round2(num(input.transfer));
  if (cash < 0 || transfer < 0) throw bad('Amounts cannot be negative');
  const amount = round2(cash + transfer);
  if (!(amount > 0)) throw bad('Type the cash or bank transfer amount received', { field: 'amount' });
  if (transfer > 0 && !String(input.reference || '').trim()) throw bad('Type the bank reference / UTR for the transfer', { field: 'reference' });

  const cashAccount = input.cashAccount || ACC.cash;
  const bankAccount = input.bankAccount || ACC.bank;
  for (const code of [cash > 0 ? cashAccount : null, transfer > 0 ? bankAccount : null].filter(Boolean)) {
    const acc = await GLAccount.findOne({ code, type: 'Active' }).lean();
    if (!acc) throw bad(`G/L account ${code} does not exist`);
  }

  // what the money settles
  const wanted = (Array.isArray(input.applied) ? input.applied : []).map((a) => ({ docType: a.docType || k.invoiceTypes[0], docNum: num(a.docNum), amount: round2(num(a.amount)) })).filter((a) => a.amount > 0);
  const invoices = [];
  let appliedTotal = 0;
  for (const a of wanted) {
    if (!k.invoiceTypes.includes(a.docType)) throw bad(`${a.docType} cannot be paid here`);
    const inv = await Document.findOne({ docType: a.docType, docNum: a.docNum });
    const label = docLabel(a.docType, a.docNum);
    if (!inv) throw bad(`${label} not found`);
    if (inv.bpCode !== bp.code) throw bad(`${label} belongs to another partner`);
    if (inv.status !== 'open') throw bad(`${label} is ${inv.status}`);
    const due = round2(inv.total - inv.paidToDate);
    if (a.amount > due + 0.005) throw bad(`${label}: ${inr(a.amount, 2)} is more than the ${inr(due, 2)} still due`);
    invoices.push({ inv, amount: a.amount });
    appliedTotal = round2(appliedTotal + a.amount);
  }
  if (appliedTotal > amount + 0.005) {
    throw bad(`Applied ${inr(appliedTotal, 2)} is more than the ${inr(amount, 2)} ${kind === 'incoming' ? 'received' : 'paid'}`);
  }

  const docNum = await nextDocNum(k.series, branch.name);
  const payment = await Payment.create({
    kind, docNum, branch: branch.name, bpCode: bp.code, bpName: bp.name, postingDate,
    cash, transfer, transferDate: toDate(input.transferDate, 'Transfer date') || (transfer > 0 ? postingDate : undefined),
    reference: input.reference || undefined, cashAccount, bankAccount, amount,
    applied: invoices.map(({ inv, amount: a }) => ({ docType: inv.docType, docNum: inv.docNum, amount: a })),
    onAccount: round2(amount - appliedTotal), remarks: input.remarks || undefined, createdBy: req.user.username,
  });

  let closed = 0;
  for (const { inv, amount: a } of invoices) {
    inv.paidToDate = round2(inv.paidToDate + a);
    if (inv.paidToDate >= inv.total - 0.005) { inv.status = 'closed'; closed += 1; }
    await inv.save();
  }
  bp.balance = round2(bp.balance - amount);
  await bp.save();

  const label = paymentLabel(kind, docNum);
  const partner = { bpCode: bp.code, bpName: bp.name };
  const lines = kind === 'incoming'
    ? [{ account: cashAccount, debit: cash }, { account: bankAccount, debit: transfer }, { account: ACC.receivable, credit: amount, ...partner }]
    : [{ account: ACC.payable, debit: amount, ...partner }, { account: cashAccount, credit: cash }, { account: bankAccount, credit: transfer }];
  await postJournal({
    postingDate, branch: branch.name, remarks: `${k.label}s - ${bp.code}`,
    origin: { label, kind: 'payment', type: kind, id: docNum }, lines, createdBy: req.user.username,
  });

  const means = cash > 0 && transfer > 0 ? 'cash + bank transfer' : cash > 0 ? 'cash' : 'bank transfer';
  const where = invoices.length ? `applied to ${invoices.length} invoice${invoices.length > 1 ? 's' : ''} of ${bp.name}` : `on account for ${bp.name}`;
  await audit(req, 'Add', label, `${inr(amount)} ${means} ${where}.${closed ? ` ${closed} invoice${closed > 1 ? 's' : ''} closed.` : ''}`, paymentRef(kind, docNum), branch.name);
  return payment;
}

export async function cancelPayment(kind, docNum, req) {
  const k = KIND[kind];
  if (!k) throw bad('Unknown payment kind');
  const payment = await Payment.findOne({ kind, docNum: num(docNum) });
  const label = paymentLabel(kind, docNum);
  if (!payment) throw notFound(label);
  if (payment.status === 'cancelled') throw bad(`${label} is already cancelled`);
  await assertPeriodOpen(today(), kind === 'incoming' ? 'sales' : 'other');

  for (const a of payment.applied) {
    const inv = await Document.findOne({ docType: a.docType, docNum: a.docNum });
    if (!inv) continue;
    inv.paidToDate = round2(Math.max(0, inv.paidToDate - a.amount));
    if (inv.status === 'closed' && inv.paidToDate < inv.total - 0.005) inv.status = 'open';
    await inv.save();
  }
  await BusinessPartner.updateOne({ code: payment.bpCode }, { $inc: { balance: payment.amount } });
  await reverseJournals({ label, kind: 'payment', type: kind, id: payment.docNum }, { createdBy: req.user.username, postingDate: today() });
  payment.status = 'cancelled';
  await payment.save();
  await audit(req, 'Cancel', label, `Cancelled. ${inr(payment.amount)} is due again from the invoices it paid.`, paymentRef(kind, payment.docNum), payment.branch);
  return payment;
}
