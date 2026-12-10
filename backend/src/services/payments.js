import { Branch, BusinessPartner, Document, GLAccount, Payment } from '../models/index.js';
import { bad, inr, notFound, num, round2, toDate, today } from '../lib/util.js';
import { nextDocNum } from './numbering.js';
import { audit } from './audit.js';
import { ACC, assertPeriodOpen, postJournal, reverseJournals } from './finance.js';
import { docLabel } from './documents.js';

const KIND = {
  // creditTypes: documents whose credit can be set against the invoices in the same payment
  incoming: { label: 'Incoming Payment', series: 'incomingPayment', partner: 'customer', invoiceTypes: ['arInvoice', 'arDownPayment'], creditTypes: ['arCreditMemo'] },
  outgoing: { label: 'Outgoing Payment', series: 'outgoingPayment', partner: 'vendor', invoiceTypes: ['apInvoice'], creditTypes: [] },
};
export const paymentLabel = (kind, docNum) => `${KIND[kind].label} ${docNum}`;
const paymentRef = (kind, docNum) => ({ kind: 'payment', type: kind, id: docNum });

/**
 * Open invoices of a partner with what is still due on each, then (incoming only) the open A/R credit
 * memos with the credit still left on each, marked credit: true.
 */
export async function openInvoices(kind, bpCode) {
  const k = KIND[kind];
  const docs = await Document.find({ docType: { $in: [...k.invoiceTypes, ...k.creditTypes] }, bpCode, status: 'open' }).sort({ dueDate: 1 }).lean();
  const now = today();
  const rows = docs.map((d) => {
    const credit = k.creditTypes.includes(d.docType);
    return {
      docType: d.docType, docNum: d.docNum, label: docLabel(d.docType, d.docNum), bpRef: d.bpRef,
      postingDate: d.postingDate, dueDate: d.dueDate, total: d.total,
      balance: round2(d.total - d.paidToDate), overdue: !credit && !!d.dueDate && d.dueDate < now,
      retreadNo: d.sourceRef?.invoiceNo, credit,
    };
  }).filter((d) => d.balance > 0);
  return [...rows.filter((r) => !r.credit), ...rows.filter((r) => r.credit)];
}

/** Check the cash and bank accounts named for a payment exist. */
async function assertMoneyAccounts(cash, transfer, cashAccount, bankAccount) {
  for (const code of [cash > 0 ? cashAccount : null, transfer > 0 ? bankAccount : null].filter(Boolean)) {
    const acc = await GLAccount.findOne({ code, type: 'Active' }).lean();
    if (!acc) throw bad(`G/L account ${code} does not exist`);
  }
}

/** Add to what is settled on an invoice or used up on a credit memo; closes it when nothing is left. */
async function settle(doc, amount) {
  doc.paidToDate = round2(doc.paidToDate + amount);
  const closed = doc.paidToDate >= doc.total - 0.005;
  if (closed) doc.status = 'closed';
  await doc.save();
  return closed;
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
  if (transfer > 0 && !String(input.reference || '').trim()) throw bad('Type the bank reference / UTR for the transfer', { field: 'reference' });

  const cashAccount = input.cashAccount || ACC.cash;
  const bankAccount = input.bankAccount || ACC.bank;
  await assertMoneyAccounts(cash, transfer, cashAccount, bankAccount);

  // what the money (and any credit memo used) settles
  const wanted = (Array.isArray(input.applied) ? input.applied : []).map((a) => ({ docType: a.docType || k.invoiceTypes[0], docNum: num(a.docNum), amount: round2(num(a.amount)) })).filter((a) => a.amount > 0);
  const invoices = [];
  const credits = [];
  let appliedTotal = 0;
  let creditTotal = 0;
  for (const a of wanted) {
    if (k.creditTypes.includes(a.docType)) {
      const cm = await Document.findOne({ docType: a.docType, docNum: a.docNum });
      const label = docLabel(a.docType, a.docNum);
      if (!cm) throw bad(`${label} not found`);
      if (cm.bpCode !== bp.code) throw bad(`${label} belongs to another partner`);
      if (cm.status !== 'open') throw bad(`${label} is ${cm.status}`);
      const left = round2(cm.total - cm.paidToDate);
      if (a.amount > left + 0.005) throw bad(`${label}: ${inr(a.amount, 2)} is more than the ${inr(left, 2)} credit left`);
      credits.push({ inv: cm, amount: a.amount });
      creditTotal = round2(creditTotal + a.amount);
      continue;
    }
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
  if (credits.length && !invoices.length) throw bad('A credit memo is used against an invoice: tick the invoice too, or refund the credit from the credit memo');
  if (creditTotal > appliedTotal + 0.005) throw bad(`Credit used ${inr(creditTotal, 2)} is more than the ${inr(appliedTotal, 2)} applied to invoices`);
  if (!(amount > 0) && !credits.length) throw bad(`Type the cash or bank transfer amount ${kind === 'incoming' ? 'received' : 'paid'}`, { field: 'amount' });
  // the invoices are settled by the money plus the credit used
  if (appliedTotal > round2(amount + creditTotal) + 0.005) {
    throw bad(`Applied ${inr(appliedTotal, 2)} is more than the ${inr(round2(amount + creditTotal), 2)} ${kind === 'incoming' ? 'received' : 'paid'}${creditTotal ? ' and credited' : ''}`);
  }

  const docNum = await nextDocNum(k.series, branch.name);
  const payment = await Payment.create({
    kind, docNum, branch: branch.name, bpCode: bp.code, bpName: bp.name, postingDate,
    cash, transfer, transferDate: toDate(input.transferDate, 'Transfer date') || (transfer > 0 ? postingDate : undefined),
    reference: input.reference || undefined, cashAccount, bankAccount, amount,
    applied: [...invoices, ...credits].map(({ inv, amount: a }) => ({ docType: inv.docType, docNum: inv.docNum, amount: a })),
    onAccount: round2(amount + creditTotal - appliedTotal), remarks: input.remarks || undefined, createdBy: req.user.username,
  });

  let closed = 0;
  for (const { inv, amount: a } of [...invoices, ...credits]) if (await settle(inv, a)) closed += 1;
  // the credit memo already lowered the balance when it was added; only the money moves it now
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

  const means = cash > 0 && transfer > 0 ? 'cash + bank transfer' : cash > 0 ? 'cash' : transfer > 0 ? 'bank transfer' : 'no money';
  const where = invoices.length ? `applied to ${invoices.length} invoice${invoices.length > 1 ? 's' : ''} of ${bp.name}` : `on account for ${bp.name}`;
  const used = credits.length ? ` ${inr(creditTotal)} credit used from ${credits.map(({ inv }) => docLabel(inv.docType, inv.docNum)).join(', ')}.` : '';
  await audit(req, 'Add', label, `${inr(amount)} ${means} ${where}.${used}${closed ? ` ${closed} document${closed > 1 ? 's' : ''} closed.` : ''}`, paymentRef(kind, docNum), branch.name);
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
  // a refund raised the customer's balance; any other payment lowered it
  await BusinessPartner.updateOne({ code: payment.bpCode }, { $inc: { balance: payment.refund ? -payment.amount : payment.amount } });
  await reverseJournals({ label, kind: 'payment', type: kind, id: payment.docNum }, { createdBy: req.user.username, postingDate: today() });
  payment.status = 'cancelled';
  await payment.save();
  const what = payment.refund ? `The credit is open again on ${payment.applied.map((a) => docLabel(a.docType, a.docNum)).join(', ')}.` : `${inr(payment.amount)} is due again from the invoices it paid.`;
  await audit(req, 'Cancel', label, `Cancelled. ${what}`, paymentRef(kind, payment.docNum), payment.branch);
  return payment;
}

/**
 * Pay a customer back the credit left on an A/R credit memo, in cash or by bank transfer. It is an
 * Outgoing Payment marked refund: the credit memo closes when nothing is left, the customer's balance
 * goes back up, and the journal moves the money out of cash / bank against receivables.
 */
export async function refundCreditMemo(docNum, input, req) {
  const cm = await Document.findOne({ docType: 'arCreditMemo', docNum: num(docNum) });
  const cmLabel = docLabel('arCreditMemo', docNum);
  if (!cm) throw notFound(cmLabel);
  if (cm.status !== 'open') throw bad(`${cmLabel} is ${cm.status}`);
  if (req.user.branch !== 'All branches' && cm.branch !== req.user.branch) throw bad(`${cmLabel} belongs to the ${cm.branch} branch`);
  const bp = await BusinessPartner.findOne({ code: cm.bpCode });
  if (!bp) throw bad(`Customer ${cm.bpCode} not found`);

  const postingDate = toDate(input.postingDate, 'Posting date') || today();
  await assertPeriodOpen(postingDate, 'sales');
  const cash = round2(num(input.cash));
  const transfer = round2(num(input.transfer));
  if (cash < 0 || transfer < 0) throw bad('Amounts cannot be negative');
  const amount = round2(cash + transfer);
  if (!(amount > 0)) throw bad('Type the cash or bank transfer amount paid back', { field: 'amount' });
  const left = round2(cm.total - cm.paidToDate);
  if (amount > left + 0.005) throw bad(`${inr(amount, 2)} is more than the ${inr(left, 2)} credit left`, { field: 'amount' });
  if (transfer > 0 && !String(input.reference || '').trim()) throw bad('Type the bank reference / UTR for the transfer', { field: 'reference' });
  const cashAccount = input.cashAccount || ACC.cash;
  const bankAccount = input.bankAccount || ACC.bank;
  await assertMoneyAccounts(cash, transfer, cashAccount, bankAccount);

  const k = KIND.outgoing;
  const docNumOut = await nextDocNum(k.series, cm.branch);
  const payment = await Payment.create({
    kind: 'outgoing', docNum: docNumOut, branch: cm.branch, bpCode: bp.code, bpName: bp.name, postingDate,
    cash, transfer, transferDate: toDate(input.transferDate, 'Transfer date') || (transfer > 0 ? postingDate : undefined),
    reference: input.reference || undefined, cashAccount, bankAccount, amount, refund: true,
    applied: [{ docType: 'arCreditMemo', docNum: cm.docNum, amount }], onAccount: 0,
    remarks: input.remarks || `Refund of ${cmLabel}`, createdBy: req.user.username,
  });
  const closed = await settle(cm, amount);
  bp.balance = round2(bp.balance + amount);
  await bp.save();

  const label = paymentLabel('outgoing', docNumOut);
  await postJournal({
    postingDate, branch: cm.branch, remarks: `Refund of ${cmLabel} - ${bp.code}`,
    origin: { label, kind: 'payment', type: 'outgoing', id: docNumOut },
    lines: [{ account: ACC.receivable, debit: amount, bpCode: bp.code, bpName: bp.name }, { account: cashAccount, credit: cash }, { account: bankAccount, credit: transfer }],
    createdBy: req.user.username,
  });
  await audit(req, 'Add', label, `Refund of ${inr(amount)} to ${bp.name} for ${cmLabel}.${closed ? ` ${cmLabel} closed.` : ''}`, paymentRef('outgoing', docNumOut), cm.branch);
  return payment;
}
