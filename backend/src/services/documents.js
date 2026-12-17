import { Approval, Branch, BusinessPartner, Document, DOC_META, InventoryDoc, Item, Warehouse } from '../models/index.js';
import { postInventoryEffects } from './inventory.js';
import { addDays, bad, dmy, inr, notFound, num, qtyText, round2, toDate, today } from '../lib/util.js';
import { nextDocNum } from './numbering.js';
import { audit } from './audit.js';
import { adjustCommitted, adjustOrdered, assertAvailable, moveStock, setLastCost } from './stock.js';
import { ACC, assertPeriodOpen, postJournal, reverseJournals, salesAccount } from './finance.js';

export const docLabel = (type, docNum) => `${DOC_META[type]?.label || type} ${docNum}`;
export const docRef = (type, docNum) => ({ kind: 'doc', type, id: docNum });
const periodKind = (type) => (DOC_META[type].side === 'sales' ? 'sales' : 'other');

/* ------------------------------------------------------------------ totals */

/** Fills lineTotal on each line and returns the document totals. Total is rounded to the rupee. */
export function computeTotals(lines, discountPct = 0) {
  let before = 0; let tax = 0; let cost = 0;
  for (const l of lines) {
    l.lineTotal = round2(l.qty * l.price * (1 - (l.discPct || 0) / 100));
    before += l.lineTotal;
    tax += l.lineTotal * (1 - discountPct / 100) * (l.taxPct || 0) / 100;
    cost += (l.cost || 0) * l.qty;
  }
  before = round2(before);
  const discountAmt = round2(before * discountPct / 100);
  const taxAmt = round2(tax);
  const raw = round2(before - discountAmt + taxAmt);
  const total = Math.round(raw);
  return {
    totalBeforeDiscount: before, discountPct, discountAmt, taxAmt,
    rounding: round2(total - raw), total, grossProfit: round2(before - discountAmt - cost),
  };
}

/** Value, tax included, of what is still open on a document's rows. */
export function openAmount(doc) {
  let t = 0;
  for (const l of doc.lines) {
    if (!l.qty) continue;
    t += l.lineTotal * (l.openQty / l.qty) * (1 - (doc.discountPct || 0) / 100) * (1 + (l.taxPct || 0) / 100);
  }
  return Math.round(t);
}

export async function openOrdersTotal(bpCode) {
  const docs = await Document.find({ docType: 'salesOrder', bpCode, status: 'open' }).lean();
  return docs.reduce((t, d) => t + openAmount(d), 0);
}

const netOfLine = (doc, l) => round2(l.lineTotal * (1 - (doc.discountPct || 0) / 100));

/* ------------------------------------------------------------- validation */

/** Checks the input the way the Add button promises and returns the document ready to save. */
async function build(type, input, user) {
  const meta = DOC_META[type];
  if (!meta) throw bad('Unknown document type');
  const partnerWord = meta.side === 'sales' ? 'customer' : 'vendor';

  const bp = await BusinessPartner.findOne({ code: String(input.bpCode || '').trim() });
  if (!bp) throw bad(`Choose a ${partnerWord}`, { field: 'bpCode' });
  if (!bp.active) throw bad(`${bp.code} – ${bp.name} is switched off. Switch it on under Business Partners first.`, { field: 'bpCode' });
  // a lead may get a quotation, and its first sales order makes it a customer
  if (bp.type !== partnerWord && !(bp.type === 'lead' && (type === 'quotation' || type === 'salesOrder'))) {
    if (bp.type === 'lead' && partnerWord === 'customer') throw bad(`${bp.code} – ${bp.name} is a lead. Make it a customer to go on.`, { field: 'bpCode', lead: bp.code });
    throw bad(`${bp.code} – ${bp.name} is not a ${partnerWord}`, { field: 'bpCode' });
  }

  const branchName = user.branch && user.branch !== 'All branches' ? user.branch : (input.branch || bp.branch);
  const branch = await Branch.findOne({ name: branchName }).lean();
  if (!branch) throw bad('Choose a branch', { field: 'branch' });

  const postingDate = toDate(input.postingDate, 'Posting date') || today();
  const docDate = toDate(input.docDate, 'Document date') || postingDate;
  let dueDate = toDate(input.dueDate, meta.dueLabel);
  if (!dueDate) {
    dueDate = ['arInvoice', 'apInvoice', 'arDownPayment'].includes(type) ? addDays(postingDate, bp.termsDays || 0) : postingDate;
  }
  if (dueDate < postingDate) throw bad(`${meta.dueLabel} cannot be before the posting date`, { field: 'dueDate' });

  const discountPct = num(input.discountPct);
  if (discountPct < 0 || discountPct > 100) throw bad('Discount % must be between 0 and 100', { field: 'discountPct' });

  const raw = (Array.isArray(input.lines) ? input.lines : []).filter((l) => l && String(l.itemCode || '').trim());
  if (!raw.length) throw bad('Add at least one row');

  const codes = [...new Set(raw.map((l) => String(l.itemCode).trim()))];
  const items = new Map((await Item.find({ code: { $in: codes } }).lean()).map((i) => [i.code, i]));
  const warehouses = new Set((await Warehouse.find({ active: true }).lean()).map((w) => w.code));
  const taxType = bp.state && bp.state !== branch.state ? 'IGST' : 'CSGST';

  const rows = {};
  const fail = (n, field, message) => { rows[n] = { ...(rows[n] || {}), [field]: message }; };
  const lines = raw.map((r, i) => {
    const n = i + 1;
    const code = String(r.itemCode).trim();
    const item = items.get(code);
    if (!item) fail(n, 'itemCode', 'Item not found');
    else if (!item.active) fail(n, 'itemCode', 'Item is switched off');
    else if (meta.side === 'sales' && !item.salesItem) fail(n, 'itemCode', 'Not a sales item');
    else if (meta.side === 'purchase' && !item.purchaseItem) fail(n, 'itemCode', 'Not a purchase item');

    const qty = num(r.qty);
    if (!(qty > 0)) fail(n, 'qty', 'Quantity must be above 0');

    const listPrice = meta.side === 'sales' ? num(item?.prices?.[bp.priceList]) : num(item?.lastCost);
    const price = r.price === undefined || r.price === null || r.price === '' ? listPrice : num(r.price, NaN);
    if (!(price >= 0)) fail(n, 'price', 'Unit price is not a number');

    const discPct = num(r.discPct);
    if (discPct < 0 || discPct > 100) fail(n, 'discPct', 'Discount must be 0–100');

    const warehouse = String(r.warehouse || branch.defaultWarehouse || '').trim();
    if (item?.inventoryItem && !warehouses.has(warehouse)) fail(n, 'warehouse', 'Warehouse not found');

    const taxPct = r.taxPct === undefined || r.taxPct === null || r.taxPct === '' ? num(item?.gstPct) : num(r.taxPct);
    if (taxPct < 0 || taxPct > 100) fail(n, 'taxPct', 'Tax % is not valid');

    return {
      lineNum: n, itemCode: code,
      description: String(r.description || item?.name || '').trim(),
      qty, openQty: qty, uom: r.uom || item?.uom || '',
      price: round2(price || 0), discPct,
      taxPct, taxCode: `${taxType}${taxPct}`,
      warehouse: item?.inventoryItem ? warehouse : '',
      cost: num(item?.lastCost), freeText: r.freeText || undefined,
      baseType: r.baseType || undefined,
      baseDocNum: r.baseType ? num(r.baseDocNum) : undefined,
      baseLine: r.baseType ? num(r.baseLine) : undefined,
      jobCard: r.jobCard || undefined, serial: r.serial || undefined,
    };
  });

  // rows copied from another document: it must be open, same partner, and have that much open
  const baseKeys = new Map();
  for (const l of lines) if (l.baseType) baseKeys.set(`${l.baseType}:${l.baseDocNum}`, { docType: l.baseType, docNum: l.baseDocNum });
  const bases = new Map();
  for (const [key, b] of baseKeys) {
    if (!DOC_META[b.docType]?.copyTo.includes(type)) throw bad(`${DOC_META[b.docType]?.label || b.docType} cannot be copied to ${meta.label}`);
    const bd = await Document.findOne(b).lean();
    if (!bd) throw bad(`${docLabel(b.docType, b.docNum)} not found`);
    const copyable = bd.status === 'open' || (b.docType === 'arInvoice' && bd.status === 'closed');
    if (!copyable) throw bad(`${docLabel(b.docType, b.docNum)} is ${bd.status}; it cannot be copied`);
    if (bd.bpCode !== bp.code) throw bad(`${docLabel(b.docType, b.docNum)} belongs to another partner`);
    bases.set(key, bd);
  }
  const taken = new Map();
  for (const l of lines) {
    if (!l.baseType) continue;
    const bd = bases.get(`${l.baseType}:${l.baseDocNum}`);
    const bl = bd.lines.find((x) => x.lineNum === l.baseLine && x.itemCode === l.itemCode);
    if (!bl) { fail(l.lineNum, 'itemCode', `Not a row of ${docLabel(l.baseType, l.baseDocNum)}`); continue; }
    const k = `${l.baseType}:${l.baseDocNum}:${l.baseLine}`;
    const used = (taken.get(k) || 0) + l.qty;
    taken.set(k, used);
    if (type !== 'arDownPayment' && used > bl.openQty + 1e-9) fail(l.lineNum, 'qty', `Only ${qtyText(bl.openQty)} open on ${docLabel(l.baseType, l.baseDocNum)}`);
  }

  if (Object.keys(rows).length) throw bad('Fix the rows marked in red', { rows });

  const totals = computeTotals(lines, discountPct);
  const lg = input.logistics || {};
  return {
    bp,
    data: {
      docType: type, branch: branch.name,
      bpCode: bp.code, bpName: bp.name, bpRef: input.bpRef || undefined,
      postingDate, dueDate, docDate,
      salesEmployee: input.salesEmployee ?? bp.salesEmployee,
      owner: user.username,
      paymentTerms: input.paymentTerms || bp.paymentTerms,
      placeOfSupply: bp.state, taxType,
      shipTo: input.shipTo ?? bp.shipTo,
      logistics: { dispatchThrough: lg.dispatchThrough, destination: lg.destination, vehicleNo: lg.vehicleNo, eWayBill: lg.eWayBill },
      reason: input.reason || undefined,
      remarks: input.remarks || undefined,
      journalRemark: input.journalRemark || `${meta.label}s - ${bp.code}`,
      lines, ...totals,
      base: [...baseKeys.values()],
      source: input.source || undefined, sourceRef: input.sourceRef || undefined,
      createdBy: user.username,
    },
  };
}

/** Sales orders over the credit limit and invoices priced under cost are saved as drafts for an approver. */
async function approvalNeeded(type, data, bp, input) {
  if (type === 'salesOrder') {
    if (bp.creditLimit > 0) {
      const open = await openOrdersTotal(bp.code);
      const exposure = bp.balance + open + data.total;
      if (exposure > bp.creditLimit) {
        return {
          template: 'SO-CrAmt_Exceed', short: 'over credit limit',
          why: `Balance ${inr(bp.balance)} + open orders ${inr(open)} + this order ${inr(data.total)} = ${inr(exposure)}, which is more than the credit limit of ${inr(bp.creditLimit)}.`,
        };
      }
    }
    if (input.requestApproval === true || input.requestApproval === 'Yes') {
      return { template: 'SO-CrDays_Exceed', short: 'approval set to Yes', why: 'Approval was set to Yes on the Accounting tab.' };
    }
  }
  if (type === 'arInvoice') {
    let loss = 0; let count = 0;
    for (const l of data.lines) {
      const net = l.price * (1 - l.discPct / 100) * (1 - data.discountPct / 100);
      if (l.cost > 0 && net < l.cost) { loss += (l.cost - net) * l.qty; count += 1; }
    }
    if (count) {
      return {
        template: 'Negative GP', short: 'selling below cost',
        why: `Selling below cost: ${count} row${count > 1 ? 's are' : ' is'} priced under cost, ${inr(Math.round(loss))} below in all.`,
      };
    }
  }
  return null;
}

/** Rows whose stock leaves the warehouse when the document is added. */
function stockOut(type, lines) {
  if (type === 'delivery') return lines.map((l) => ({ itemCode: l.itemCode, warehouse: l.warehouse, qty: l.qty }));
  if (type === 'arInvoice') return lines.filter((l) => l.baseType !== 'delivery').map((l) => ({ itemCode: l.itemCode, warehouse: l.warehouse, qty: l.qty }));
  return [];
}

/** Rows whose stock came in, and must still be there to cancel the document. */
function stockIn(type, lines) {
  if (type === 'return' || type === 'goodsReceiptPO') return lines.map((l) => ({ itemCode: l.itemCode, warehouse: l.warehouse, qty: l.qty }));
  if (type === 'arCreditMemo') return lines.filter((l) => l.baseType !== 'return').map((l) => ({ itemCode: l.itemCode, warehouse: l.warehouse, qty: l.qty }));
  if (type === 'apInvoice') return lines.filter((l) => l.baseType !== 'goodsReceiptPO').map((l) => ({ itemCode: l.itemCode, warehouse: l.warehouse, qty: l.qty }));
  return [];
}

/* ------------------------------------------------------------ the effects */

/**
 * Take quantity off (sign +1) or give it back to (sign −1) the row this line was copied from.
 * A down payment asks for money against an order; it does not use up the order rows.
 */
async function consumeBase(line, sign) {
  const base = await Document.findOne({ docType: line.baseType, docNum: line.baseDocNum });
  if (!base) return;
  const bl = base.lines.find((x) => x.lineNum === line.baseLine);
  if (!bl) return;
  const reopen = sign < 0 && base.status === 'closed' && !base.closedManually && base.docType !== 'arInvoice';
  const live = base.status === 'open' || reopen;
  const before = bl.openQty;
  bl.openQty = Math.max(0, Math.min(bl.qty, bl.openQty - sign * line.qty));
  const consumed = before - bl.openQty;
  if (live) {
    if (base.docType === 'salesOrder') await adjustCommitted(bl.itemCode, bl.warehouse, -consumed);
    if (base.docType === 'purchaseOrder') await adjustOrdered(bl.itemCode, bl.warehouse, -consumed);
  }
  if (reopen) base.status = 'open';
  await base.save();
}

/** A base document with nothing left open is closed. Returns the labels that closed. */
async function closeFinishedBases(doc) {
  const closed = [];
  for (const b of doc.base) {
    if (b.docType === 'arInvoice') continue;
    const base = await Document.findOne({ docType: b.docType, docNum: b.docNum });
    if (base && base.status === 'open' && base.lines.every((l) => l.openQty <= 0)) {
      base.status = 'closed';
      await base.save();
      closed.push(docLabel(b.docType, b.docNum));
    }
  }
  return closed;
}

/** Partner balance: customers owe us for invoices, we owe vendors for theirs. */
async function postBalances(doc, sign) {
  const t = doc.docType;
  let delta = 0;
  if (t === 'arInvoice' || t === 'arDownPayment' || t === 'apInvoice') delta = doc.total;
  if (t === 'arCreditMemo') delta = -doc.total;
  if (!delta) return;
  await BusinessPartner.updateOne({ code: doc.bpCode }, { $inc: { balance: sign * delta } });

  // a credit memo copied from an invoice settles that invoice
  if (t !== 'arCreditMemo') return;
  const invBase = doc.base.find((b) => b.docType === 'arInvoice');
  if (!invBase) return;
  const inv = await Document.findOne({ docType: 'arInvoice', docNum: invBase.docNum });
  if (!inv) return;
  if (sign > 0) {
    const apply = round2(Math.max(0, Math.min(doc.total, inv.total - inv.paidToDate)));
    inv.paidToDate = round2(inv.paidToDate + apply);
    if (inv.status === 'open' && inv.paidToDate >= inv.total - 0.005) inv.status = 'closed';
    doc.sourceRef = { ...(doc.sourceRef || {}), appliedToInvoice: apply };
    doc.markModified('sourceRef');
    await doc.save();
  } else {
    inv.paidToDate = round2(Math.max(0, inv.paidToDate - (doc.sourceRef?.appliedToInvoice || 0)));
    if (inv.status === 'closed' && inv.paidToDate < inv.total - 0.005) inv.status = 'open';
  }
  await inv.save();
}

/** The journal entry the system makes for a document. */
async function postDocJournal(doc, { cogs = 0, received = 0 }, req) {
  const t = doc.docType;
  const lines = [];
  const dr = (account, amount, extra = {}) => {
    const a = round2(amount);
    if (!a) return;
    lines.push(a > 0 ? { account, debit: a, ...extra } : { account, credit: -a, ...extra });
  };
  const cr = (account, amount, extra) => dr(account, -amount, extra);
  const partner = { bpCode: doc.bpCode, bpName: doc.bpName };
  const net = round2(doc.totalBeforeDiscount - doc.discountAmt);
  const outputTax = (post) => {
    if (doc.taxType === 'IGST') { post(ACC.outputIgst, doc.taxAmt); return; }
    const half = round2(doc.taxAmt / 2);
    post(ACC.outputCgst, half);
    post(ACC.outputSgst, round2(doc.taxAmt - half));
  };
  const revenue = doc.source === 'retread' ? ACC.serviceIncome : salesAccount(doc.branch);

  if (t === 'arInvoice' || t === 'arDownPayment') {
    dr(ACC.receivable, doc.total, partner);
    cr(t === 'arDownPayment' ? ACC.advances : revenue, net);
    outputTax(cr);
    cr(ACC.rounding, doc.rounding);
  } else if (t === 'arCreditMemo') {
    cr(ACC.receivable, doc.total, partner);
    dr(revenue, net);
    outputTax(dr);
    dr(ACC.rounding, doc.rounding);
  } else if (t === 'apInvoice') {
    // goods already taken in on a GRPO clear "received, not invoiced"; the rest is stock or expense
    const viaGrpo = round2(doc.lines.filter((l) => l.baseType === 'goodsReceiptPO').reduce((s, l) => s + netOfLine(doc, l), 0));
    dr(ACC.grni, viaGrpo);
    dr(ACC.inventory, received);
    dr(ACC.purchases, round2(net - viaGrpo - received));
    dr(ACC.inputTax, doc.taxAmt);
    dr(ACC.rounding, doc.rounding);
    cr(ACC.payable, doc.total, partner);
  } else if (t === 'goodsReceiptPO') {
    dr(ACC.inventory, received);
    cr(ACC.grni, received);
  }
  // cost of goods that left (or came back to) the warehouse
  dr(ACC.cogs, cogs);
  cr(ACC.inventory, cogs);

  if (!lines.length) return;
  await postJournal({
    postingDate: doc.postingDate, dueDate: doc.dueDate, branch: doc.branch,
    remarks: doc.journalRemark || `${DOC_META[t].label}s - ${doc.bpCode}`,
    origin: { label: docLabel(t, doc.docNum), kind: 'doc', type: t, id: doc.docNum },
    lines, createdBy: req?.user?.username,
  });
}

/** Everything an added document does: base rows, stock, partner balance, journal. */
export async function postEffects(doc, req) {
  const type = doc.docType;
  const label = docLabel(type, doc.docNum);
  const move = (l, qty) => moveStock({
    itemCode: l.itemCode, warehouse: l.warehouse, qty, doc: label, ref: docRef(type, doc.docNum),
    postingDate: doc.postingDate, branch: doc.branch,
  });
  let cogs = 0; let received = 0;
  for (const l of doc.lines) {
    if (l.baseType && type !== 'arDownPayment') await consumeBase(l, +1);
    if (type === 'salesOrder') await adjustCommitted(l.itemCode, l.warehouse, l.qty);
    else if (type === 'purchaseOrder') await adjustOrdered(l.itemCode, l.warehouse, l.qty);
    else if (type === 'delivery' || (type === 'arInvoice' && l.baseType !== 'delivery')) {
      if ((await move(l, -l.qty)) !== null) cogs += l.cost * l.qty;
    } else if (type === 'return' || (type === 'arCreditMemo' && l.baseType !== 'return')) {
      if ((await move(l, l.qty)) !== null) cogs -= l.cost * l.qty;
    } else if (type === 'goodsReceiptPO' || (type === 'apInvoice' && l.baseType !== 'goodsReceiptPO')) {
      if ((await move(l, l.qty)) !== null) {
        received += netOfLine(doc, l);
        await setLastCost(l.itemCode, round2(netOfLine(doc, l) / l.qty));
      }
    }
  }
  const closed = await closeFinishedBases(doc);
  await postBalances(doc, +1);
  await postDocJournal(doc, { cogs: round2(cogs), received: round2(received) }, req);
  return { closed };
}

async function reverseEffects(doc, req) {
  const type = doc.docType;
  const label = `${docLabel(type, doc.docNum)} (cancelled)`;
  const move = (l, qty) => moveStock({
    itemCode: l.itemCode, warehouse: l.warehouse, qty, doc: label, ref: docRef(type, doc.docNum),
    postingDate: today(), branch: doc.branch,
  });
  for (const l of doc.lines) {
    if (l.baseType && type !== 'arDownPayment') await consumeBase(l, -1);
    if (type === 'salesOrder') await adjustCommitted(l.itemCode, l.warehouse, -l.openQty);
    else if (type === 'purchaseOrder') await adjustOrdered(l.itemCode, l.warehouse, -l.openQty);
    else if (type === 'delivery' || (type === 'arInvoice' && l.baseType !== 'delivery')) await move(l, l.qty);
    else if (type === 'return' || (type === 'arCreditMemo' && l.baseType !== 'return')) await move(l, -l.qty);
    else if (type === 'goodsReceiptPO' || (type === 'apInvoice' && l.baseType !== 'goodsReceiptPO')) await move(l, -l.qty);
  }
  await postBalances(doc, -1);
  await reverseJournals({ label: docLabel(type, doc.docNum), kind: 'doc', type, id: doc.docNum }, { createdBy: req?.user?.username });
}

/* ------------------------------------------------------------- operations */

/** What Add would do, without saving: totals, tax codes and whether it will need approval. */
export async function previewDocument(type, input, req) {
  const { bp, data } = await build(type, input, req.user);
  const approval = await approvalNeeded(type, data, bp, input);
  return { ...data, approvalWarning: approval ? { template: approval.template, text: approval.why } : null };
}

export async function createDocument(type, input, req, { skipApproval = false } = {}) {
  const meta = DOC_META[type];
  const { bp, data } = await build(type, input, req.user);
  await assertPeriodOpen(data.postingDate, periodKind(type));

  const approval = skipApproval ? null : await approvalNeeded(type, data, bp, input);
  if (!approval) await assertAvailable(stockOut(type, data.lines));

  data.docNum = await nextDocNum(type, data.branch);
  data.status = approval ? 'draft' : 'open';
  data.approval = approval ? 'pending' : 'none';
  data.approvalTemplate = approval?.template;
  const doc = await Document.create(data);
  const label = docLabel(type, doc.docNum);
  if (type === 'salesOrder' && bp.type === 'lead') await leadBecomesCustomer(bp.code, label, req);

  if (approval) {
    await Approval.create({
      docType: type, docNum: doc.docNum, kind: `${meta.label} draft`, doc: label,
      customer: `${bp.name} (${bp.code})`, bpCode: bp.code, amount: doc.total, branch: doc.branch,
      template: approval.template, why: approval.why, by: req.user.username, byRole: req.user.role,
    });
    await audit(req, 'Draft', label, `Saved as draft and sent for approval (${approval.short}).`, docRef(type, doc.docNum), doc.branch);
    return doc;
  }

  const { closed } = await postEffects(doc, req);
  const from = doc.base.length ? `Copied from ${doc.base.map((b) => docLabel(b.docType, b.docNum)).join(', ')}. ` : '';
  const shut = closed.length ? ` ${closed.join(', ')} closed.` : '';
  await audit(req, 'Add', label, `${from}${bp.name}, total ${inr(doc.total)}.${shut}`, docRef(type, doc.docNum), doc.branch);
  return doc;
}

/** A lead's first order makes it a customer (SAP: the lead is converted to a customer). */
export async function leadBecomesCustomer(code, firstOrder, req) {
  const bp = await BusinessPartner.findOneAndUpdate({ code, type: 'lead' }, { $set: { type: 'customer' } }, { new: true });
  if (bp) await audit(req, 'Update', `Partner: ${bp.code}`, `${bp.name} was a lead and is now a customer: first order ${firstOrder}.`, { kind: 'bp', id: bp.code }, bp.branch);
  return bp;
}

async function load(type, docNum) {
  if (!DOC_META[type]) throw bad('Unknown document type');
  const doc = await Document.findOne({ docType: type, docNum: num(docNum) });
  if (!doc) throw notFound(docLabel(type, docNum));
  return doc;
}

/** Documents made from this one that are still alive. */
export async function liveTargets(type, docNum) {
  return Document.find({ base: { $elemMatch: { docType: type, docNum } }, status: { $ne: 'cancelled' } })
    .select('docType docNum postingDate total paidToDate status approval').lean();
}

/** Why this document cannot be updated or cancelled, or '' when it can. */
export async function changeBlock(doc) {
  if (doc.status === 'cancelled') return 'It is cancelled.';
  if (doc.status === 'closed') return 'It is closed.';
  const targets = await liveTargets(doc.docType, doc.docNum);
  if (targets.length) return `${targets.map((t) => docLabel(t.docType, t.docNum)).join(', ')} was made from it.`;
  if (doc.paidToDate > 0) return 'A payment is applied to it. Cancel the payment first.';
  return '';
}

export async function cancelDocument(type, docNum, req) {
  const doc = await load(type, docNum);
  const label = docLabel(type, doc.docNum);
  if (doc.status === 'draft') {
    doc.status = 'cancelled';
    await doc.save();
    await Approval.updateMany({ docType: type, docNum: doc.docNum, status: 'pending' }, { $set: { status: 'withdrawn', decidedBy: req.user.username, decidedAt: new Date() } });
    await audit(req, 'Cancel', label, 'Draft cancelled before it was added.', docRef(type, doc.docNum), doc.branch);
    return doc;
  }
  const block = await changeBlock(doc);
  if (block) throw bad(`${label} cannot be cancelled. ${block}`);
  await assertPeriodOpen(today(), periodKind(type));
  await assertAvailable(stockIn(type, doc.lines));
  await reverseEffects(doc, req);
  doc.status = 'cancelled';
  doc.updatedBy = req.user.username;
  await doc.save();
  const note = type === 'salesOrder' ? ' Committed stock released.' : type === 'purchaseOrder' ? ' Ordered stock released.' : '';
  await audit(req, 'Cancel', label, `Cancelled.${note}`, docRef(type, doc.docNum), doc.branch);
  return doc;
}

export const CLOSABLE = ['quotation', 'salesOrder', 'purchaseRequest', 'purchaseOrder'];

export async function closeDocument(type, docNum, req) {
  if (!CLOSABLE.includes(type)) throw bad(`${DOC_META[type]?.label || type} cannot be closed by hand`);
  const doc = await load(type, docNum);
  const label = docLabel(type, doc.docNum);
  if (doc.status !== 'open') throw bad(`${label} is ${doc.status}; only an open document can be closed`);
  const released = openAmount(doc);
  for (const l of doc.lines) {
    if (type === 'salesOrder') await adjustCommitted(l.itemCode, l.warehouse, -l.openQty);
    if (type === 'purchaseOrder') await adjustOrdered(l.itemCode, l.warehouse, -l.openQty);
  }
  doc.status = 'closed';
  doc.closedManually = true;
  doc.updatedBy = req.user.username;
  await doc.save();
  const note = type === 'salesOrder' ? ` ${inr(released)} left open; committed stock released.`
    : type === 'purchaseOrder' ? ` ${inr(released)} left open; ordered stock released.` : '';
  await audit(req, 'Close', label, `Closed.${note}`, docRef(type, doc.docNum), doc.branch);
  return doc;
}

/** After Add only the header may change; rows are fixed (cancel and add again instead). */
export async function updateDocument(type, docNum, input, req) {
  const doc = await load(type, docNum);
  const meta = DOC_META[type];
  const label = docLabel(type, doc.docNum);
  if (doc.status !== 'open' && doc.status !== 'draft') throw bad(`${label} is ${doc.status} and cannot be updated`);
  const changes = [];
  const set = (field, value, name, show = (v) => v || '–') => {
    if (value === undefined) return;
    const before = doc.get(field);
    const same = before instanceof Date && value instanceof Date ? before.getTime() === value.getTime() : (before ?? '') === (value ?? '');
    if (same) return;
    changes.push(`${name} ${show(before)} → ${show(value)}`);
    doc.set(field, value);
  };
  if (input.dueDate !== undefined) {
    const due = toDate(input.dueDate, meta.dueLabel);
    if (due && due < doc.postingDate) throw bad(`${meta.dueLabel} cannot be before the posting date`, { field: 'dueDate' });
    set('dueDate', due, meta.dueLabel, (v) => (v ? dmy(v) : '–'));
  }
  set('bpRef', input.bpRef, 'Partner ref.');
  set('salesEmployee', input.salesEmployee, 'Sales employee');
  set('remarks', input.remarks, 'Remarks');
  set('shipTo', input.shipTo, 'Ship to');
  if (input.logistics) {
    set('logistics.dispatchThrough', input.logistics.dispatchThrough, 'Dispatch through');
    set('logistics.destination', input.logistics.destination, 'Destination');
    set('logistics.vehicleNo', input.logistics.vehicleNo, 'Vehicle no.');
    set('logistics.eWayBill', input.logistics.eWayBill, 'e-Way bill');
  }
  if (!changes.length) return doc;
  doc.updatedBy = req.user.username;
  await doc.save();
  await audit(req, 'Update', label, `${changes.join('. ')}.`, docRef(type, doc.docNum), doc.branch);
  return doc;
}

/** The open rows of a document, shaped as the start of the next document in the chain. */
export async function copyDraft(type, docNum, target) {
  const doc = await load(type, docNum);
  const label = docLabel(type, doc.docNum);
  if (!DOC_META[type].copyTo.includes(target)) throw bad(`${DOC_META[type].label} cannot be copied to ${DOC_META[target]?.label || target}`);
  const copyable = doc.status === 'open' || (type === 'arInvoice' && doc.status === 'closed');
  if (!copyable) throw bad(`${label} is ${doc.status}; it cannot be copied`);
  const lines = doc.lines.filter((l) => l.openQty > 0).map((l) => ({
    itemCode: l.itemCode, description: l.description, qty: l.openQty, uom: l.uom, price: l.price, discPct: l.discPct,
    taxPct: l.taxPct, warehouse: l.warehouse, freeText: l.freeText,
    baseType: type, baseDocNum: doc.docNum, baseLine: l.lineNum,
  }));
  if (!lines.length) throw bad(`Nothing is open on ${label}`);
  return {
    docType: target, bpCode: doc.bpCode, bpName: doc.bpName, branch: doc.branch, bpRef: doc.bpRef,
    salesEmployee: doc.salesEmployee, paymentTerms: doc.paymentTerms, shipTo: doc.shipTo,
    discountPct: doc.discountPct, logistics: doc.logistics,
    remarks: `Based On ${label}.`, lines, copiedFrom: label,
  };
}

/** A goods issue / receipt draft: approving posts it (stock and ledger), rejecting leaves it a draft. */
async function decideInventoryApproval(a, decision, text, req) {
  const doc = await InventoryDoc.findOne({ docType: a.docType, docNum: a.docNum });
  if (!doc || doc.status !== 'draft') {
    a.status = 'withdrawn';
    await a.save();
    throw bad('The draft behind this request no longer exists');
  }
  const note = String(text || '').trim();
  const ref = { kind: 'inventory', type: a.docType, id: a.docNum };
  if (decision === 'approve') {
    await assertPeriodOpen(doc.postingDate, 'other');
    if (doc.docType === 'goodsIssue') await assertAvailable(doc.lines.map((l) => ({ itemCode: l.itemCode, warehouse: l.warehouse || doc.warehouse, qty: l.qty })));
    await postInventoryEffects(doc, req);
    doc.status = 'posted';
    doc.approval = 'approved';
    await doc.save();
    a.status = 'approved';
    a.remark = note || undefined;
    await audit(req, 'Approve', a.doc, `Approved ${a.template}; stock and journal posted.${note ? ` Remark: ${note}` : ''}`, ref, a.branch);
  } else if (decision === 'reject') {
    if (!note) throw bad('Type a reason so the requester knows what to fix', { field: 'reason' });
    doc.approval = 'rejected';
    await doc.save();
    a.status = 'rejected';
    a.reason = note;
    await audit(req, 'Reject', a.doc, `Reason: ${note}`, ref, a.branch);
  } else {
    throw bad('Decision must be approve or reject');
  }
  a.decidedBy = req.user.username;
  a.decidedAt = new Date();
  await a.save();
  return a;
}

export async function decideApproval(id, decision, text, req) {
  const a = await Approval.findById(id).catch(() => null);
  if (!a) throw notFound('Approval request');
  if (a.status !== 'pending') throw bad(`This request was already ${a.status}`);
  if (a.inventory) return decideInventoryApproval(a, decision, text, req);
  const doc = await Document.findOne({ docType: a.docType, docNum: a.docNum });
  if (!doc || doc.status !== 'draft') {
    a.status = 'withdrawn';
    await a.save();
    throw bad('The draft behind this request no longer exists');
  }
  const note = String(text || '').trim();
  if (decision === 'approve') {
    await assertPeriodOpen(doc.postingDate, periodKind(doc.docType));
    await assertAvailable(stockOut(doc.docType, doc.lines));
    doc.status = 'open';
    doc.approval = 'approved';
    await doc.save();
    await postEffects(doc, req);
    a.status = 'approved';
    a.remark = note || undefined;
    await audit(req, 'Approve', a.doc, `Approved ${a.template}.${note ? ` Remark: ${note}` : ''}`, docRef(a.docType, a.docNum), a.branch);
  } else if (decision === 'reject') {
    if (!note) throw bad('Type a reason so the requester knows what to fix', { field: 'reason' });
    doc.approval = 'rejected';
    await doc.save();
    a.status = 'rejected';
    a.reason = note;
    await audit(req, 'Reject', a.doc, `Reason: ${note}`, docRef(a.docType, a.docNum), a.branch);
  } else {
    throw bad('Decision must be approve or reject');
  }
  a.decidedBy = req.user.username;
  a.decidedAt = new Date();
  await a.save();
  return a;
}
