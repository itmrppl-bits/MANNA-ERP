import { Router } from 'express';
import { Approval, BusinessPartner, Document, DOC_META, Item, JournalEntry, Payment, ProductionOrder, StockMove } from '../models/index.js';
import { GST_STATES } from '../services/companies.js';
import { allowed, branchScope, can, ownBranchOnly } from '../middleware/auth.js';
import { bad, escapeRe, forbidden, notFound, num, round2, toDate, today, wrap } from '../lib/util.js';
import {
  cancelDocument, changeBlock, CLOSABLE, closeDocument, copyDraft, createDocument, decideApproval, docLabel,
  liveTargets, openAmount, openOrdersTotal, previewDocument, updateDocument,
} from '../services/documents.js';
import { cancelPayment, createPayment, openInvoices, paymentLabel, refundCreditMemo } from '../services/payments.js';

const router = Router();

/** What each document does to stock (the same rules as postEffects in services/documents.js). */
const STOCK_EFFECT = {
  quotation: 'none', arDownPayment: 'none', salesOrder: 'committed', purchaseOrder: 'ordered', purchaseRequest: 'none',
  delivery: 'out', arInvoice: 'out', return: 'in', arCreditMemo: 'in', goodsReceiptPO: 'in', apInvoice: 'in',
};
/** Rows copied from this base type moved their stock on the base document, not on this one. */
const STOCK_MOVED_ON_BASE = { arInvoice: 'delivery', arCreditMemo: 'return', apInvoice: 'goodsReceiptPO' };

/**
 * The stock a document moved, for the Stock section of its screen: its own moves (and their reversal
 * if it was cancelled), plus — for rows copied from a delivery, return or goods receipt — the moves
 * made on that base document. "Stock after" is shown only to roles that may view Inventory.
 */
async function stockOfDocument(doc, user) {
  const type = doc.docType;
  const viaType = STOCK_MOVED_ON_BASE[type];
  const viaLines = viaType ? doc.lines.filter((l) => l.baseType === viaType && l.baseDocNum) : [];
  const [own, via] = await Promise.all([
    StockMove.find({ 'ref.kind': 'doc', 'ref.type': type, 'ref.id': doc.docNum }).sort({ at: 1 }).lean(),
    viaLines.length ? StockMove.find({
      'ref.kind': 'doc', 'ref.type': viaType,
      'ref.id': { $in: [...new Set(viaLines.map((l) => l.baseDocNum))] },
      itemCode: { $in: [...new Set(viaLines.map((l) => l.itemCode))] },
    }).sort({ at: 1 }).lean() : [],
  ]);
  const seeBalance = allowed(user, 'stock', 'View');
  const shape = (m, onBase) => ({
    at: m.at, postingDate: m.postingDate, itemCode: m.itemCode, itemName: m.itemName, warehouse: m.warehouse,
    qtyIn: m.qtyIn, qtyOut: m.qtyOut, balance: seeBalance ? m.balance : null, doc: m.doc,
    onBase: onBase ? { docType: m.ref.type, docNum: m.ref.id } : null,
  });
  return {
    effect: STOCK_EFFECT[type],
    moves: [...own.map((m) => shape(m, false)), ...via.map((m) => shape(m, true))].sort((a, b) => new Date(a.at) - new Date(b.at)),
    copiedFrom: viaType ? [...new Set(viaLines.map((l) => l.baseDocNum))].map((n) => ({ docType: viaType, docNum: n, label: docLabel(viaType, n) })) : [],
  };
}

// payments (/payments/:kind/:docNum) and marketing documents (/docs/:type/:docNum…)
router.param('docNum', ownBranchOnly(async (req) => {
  const docNum = num(req.params.docNum);
  const found = req.params.kind
    ? await Payment.findOne({ kind: req.params.kind, docNum }).select('branch').lean()
    : await Document.findOne({ docType: req.params.type, docNum }).select('branch').lean();
  return found?.branch;
}));

/** Guard by the screen that owns the document type in the URL. */
const docCan = (action) => (req, _res, next) => {
  const meta = DOC_META[req.params.type];
  if (!meta) return next(bad('Unknown document type'));
  return allowed(req.user, meta.screen, action) ? next() : next(forbidden(`Your role (${req.user.role}) may not ${action.toLowerCase()} ${meta.label}s.`));
};

/** open | overdue | closed | cancelled | draft – what the status tag shows. */
function statusKey(d, now) {
  if (d.status !== 'open') return d.status;
  const payable = ['arInvoice', 'apInvoice', 'arDownPayment'].includes(d.docType);
  return payable && d.dueDate && d.dueDate < now && d.total - d.paidToDate > 0 ? 'overdue' : 'open';
}

function row(d, now) {
  const payable = ['arInvoice', 'apInvoice', 'arDownPayment', 'arCreditMemo'].includes(d.docType);
  return {
    docType: d.docType, docNum: d.docNum, bpCode: d.bpCode, bpName: d.bpName, bpRef: d.bpRef, branch: d.branch,
    postingDate: d.postingDate, dueDate: d.dueDate, total: d.total,
    open: payable ? round2(d.total - d.paidToDate) : openAmount(d),
    status: d.status, k: statusKey(d, now), approval: d.approval,
    partly: d.status === 'open' && d.lines.some((l) => l.openQty < l.qty),
    retreadNo: d.sourceRef?.invoiceNo, salesEmployee: d.salesEmployee,
  };
}

/* -------------------------------------------------------------- approvals */

router.get('/approvals', can('appr', 'View'), wrap(async (req, res) => {
  const f = {};
  const scope = branchScope(req);
  if (scope) f.branch = scope;
  const all = await Approval.find({ ...f, status: { $ne: 'withdrawn' } }).sort({ createdAt: -1 }).limit(300).lean();
  res.json({
    rows: all.map((a) => ({
      id: String(a._id), kind: a.kind, inventory: !!a.inventory, doc: a.doc, docType: a.docType, docNum: a.docNum, customer: a.customer, amount: a.amount,
      template: a.template, by: a.by, byRole: a.byRole, when: a.createdAt, mine: a.by === req.user.username, status: a.status,
      why: a.why, reason: a.reason, remark: a.remark, decidedBy: a.decidedBy, decidedAt: a.decidedAt, branch: a.branch,
    })),
    canApprove: allowed(req.user, 'appr', 'Approve'),
  });
}));

router.post('/approvals/:id/:decision', can('appr', 'Approve'), wrap(async (req, res) => {
  const a = await decideApproval(req.params.id, req.params.decision, req.body?.text, req);
  res.json({ approval: a });
}));

/* --------------------------------------------------------------- payments */

const payScreen = (kind) => (kind === 'incoming' ? 'pay' : 'vpay');
const payCan = (action) => (req, _res, next) => {
  if (!['incoming', 'outgoing'].includes(req.params.kind)) return next(bad('Unknown payment kind'));
  return allowed(req.user, payScreen(req.params.kind), action) ? next() : next(forbidden());
};

router.get('/payments/:kind', payCan('View'), wrap(async (req, res) => {
  const f = { kind: req.params.kind };
  const scope = branchScope(req);
  if (scope) f.branch = scope;
  if (req.query.bp) f.bpCode = req.query.bp;
  const from = toDate(req.query.from, 'From');
  const to = toDate(req.query.to, 'To');
  if (from || to) f.postingDate = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  if (req.query.q) {
    const re = new RegExp(escapeRe(req.query.q), 'i');
    f.$or = [{ bpName: re }, { bpCode: re }, { reference: re }, { $expr: { $regexMatch: { input: { $toString: '$docNum' }, regex: escapeRe(req.query.q) } } }];
  }
  const rows = await Payment.find(f).sort({ postingDate: -1, docNum: -1 }).limit(500).lean();
  res.json({ rows, total: round2(rows.filter((r) => r.status === 'posted').reduce((t, r) => t + r.amount, 0)) });
}));

router.get('/payments/:kind/open-invoices', payCan('View'), wrap(async (req, res) => {
  const bp = await BusinessPartner.findOne({ code: String(req.query.bp || '') }).lean();
  if (!bp) throw bad('Choose a partner');
  res.json({ partner: { code: bp.code, name: bp.name, branch: bp.branch, balance: round2(bp.balance) }, invoices: await openInvoices(req.params.kind, bp.code) });
}));

router.get('/payments/:kind/:docNum', payCan('View'), wrap(async (req, res) => {
  const p = await Payment.findOne({ kind: req.params.kind, docNum: num(req.params.docNum) }).lean();
  if (!p) throw notFound(paymentLabel(req.params.kind, req.params.docNum));
  const journal = await JournalEntry.find({ 'origin.kind': 'payment', 'origin.type': p.kind, 'origin.id': p.docNum }).select('number').lean();
  res.json({ payment: p, journal: journal.map((j) => j.number) });
}));

router.post('/payments/:kind', payCan('Add'), wrap(async (req, res) => {
  res.status(201).json({ payment: await createPayment(req.params.kind, req.body || {}, req) });
}));

router.post('/payments/:kind/:docNum/cancel', payCan('Cancel'), wrap(async (req, res) => {
  res.json({ payment: await cancelPayment(req.params.kind, req.params.docNum, req) });
}));

/** Pay a customer back the credit left on an A/R credit memo: money goes out, so it needs Outgoing Payments › Add. */
router.post('/credit-memos/:docNum/refund', wrap(async (req, res) => {
  if (!allowed(req.user, 'vpay', 'Add')) throw forbidden(`Your role (${req.user.role}) may not pay money out. Ask an administrator for "Add" on Outgoing Payments.`);
  res.status(201).json({ payment: await refundCreditMemo(req.params.docNum, req.body || {}, req) });
}));

/* -------------------------------------------------------------- documents */

router.get('/docs/:type', docCan('View'), wrap(async (req, res) => {
  const type = req.params.type;
  const f = { docType: type };
  const scope = branchScope(req);
  if (scope) f.branch = scope;
  if (req.query.bp) f.bpCode = String(req.query.bp);
  if (req.query.source) f.source = String(req.query.source);
  const from = toDate(req.query.from, 'From');
  const to = toDate(req.query.to, 'To');
  if (from || to) f.postingDate = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  if (req.query.q) {
    const q = String(req.query.q).trim();
    const re = new RegExp(escapeRe(q), 'i');
    f.$or = [{ bpName: re }, { bpCode: re }, { bpRef: re }, { 'sourceRef.invoiceNo': re }, { $expr: { $regexMatch: { input: { $toString: '$docNum' }, regex: escapeRe(q) } } }];
  }
  const now = today();
  const all = (await Document.find(f).sort({ postingDate: -1, docNum: -1 }).limit(3000).lean()).map((d) => row(d, now));

  const counts = { open: 0, overdue: 0, closed: 0, cancelled: 0, draft: 0, all: all.length };
  let openBalance = 0; let overdueBalance = 0;
  for (const r of all) {
    if (r.k === 'overdue') { counts.overdue += 1; counts.open += 1; overdueBalance += r.open; openBalance += r.open; }
    else { counts[r.k] += 1; if (r.k === 'open') openBalance += r.open; }
  }
  const status = String(req.query.status || 'all');
  const filtered = all.filter((r) => status === 'all' || r.k === status || (status === 'open' && r.k === 'overdue'));
  const limit = Math.min(200, Math.max(1, num(req.query.limit, 20)));
  const page = Math.max(1, num(req.query.page, 1));
  res.json({
    rows: filtered.slice((page - 1) * limit, page * limit), total: filtered.length, page, limit, counts,
    kpis: { openBalance: round2(openBalance), overdueBalance: round2(overdueBalance), drafts: counts.draft },
  });
}));

/** Totals, tax codes and the approval warning for a form that is not saved yet. */
router.post('/docs/:type/preview', docCan('Add'), wrap(async (req, res) => {
  res.json({ preview: await previewDocument(req.params.type, req.body || {}, req) });
}));

router.post('/docs/:type', docCan('Add'), wrap(async (req, res) => {
  const doc = await createDocument(req.params.type, req.body || {}, req);
  res.status(201).json({ doc, label: docLabel(doc.docType, doc.docNum) });
}));

router.get('/docs/:type/:docNum', docCan('View'), wrap(async (req, res) => {
  const type = req.params.type;
  const doc = await Document.findOne({ docType: type, docNum: num(req.params.docNum) }).lean();
  if (!doc) throw notFound(docLabel(type, req.params.docNum));
  const scope = req.user.branch !== 'All branches' ? req.user.branch : null;
  if (scope && doc.branch !== scope) throw forbidden(`${docLabel(type, doc.docNum)} belongs to the ${doc.branch} branch`);

  const now = today();
  const [bp, targets, bases, payments, journal, approval, stock, production, lineItems] = await Promise.all([
    BusinessPartner.findOne({ code: doc.bpCode }).lean(),
    liveTargets(type, doc.docNum),
    doc.base.length ? Document.find({ $or: doc.base.map((b) => ({ docType: b.docType, docNum: b.docNum })) }).select('docType docNum postingDate total paidToDate status dueDate lines').lean() : [],
    Payment.find({ applied: { $elemMatch: { docType: type, docNum: doc.docNum } } }).select('kind docNum postingDate amount applied status').lean(),
    JournalEntry.find({ 'origin.kind': 'doc', 'origin.type': type, 'origin.id': doc.docNum }).select('number remarks').lean(),
    Approval.findOne({ docType: type, docNum: doc.docNum }).sort({ createdAt: -1 }).lean(),
    stockOfDocument(doc, req.user),
    // production orders made for a sales order (Production › View only)
    type === 'salesOrder' && allowed(req.user, 'prod', 'View')
      ? ProductionOrder.find({ salesOrder: doc.docNum }).sort({ docNum: 1 })
        .select('docNum itemCode itemName uom plannedQty completedQty status dueDate').lean()
      : [],
    // the HSN code of each item, for the printed tax invoice
    Item.find({ code: { $in: [...new Set(doc.lines.map((l) => l.itemCode))] } }).select('code hsn').lean(),
  ]);
  const related = [
    ...bases.map((d) => ({ relation: 'base', docType: d.docType, docNum: d.docNum, label: docLabel(d.docType, d.docNum), postingDate: d.postingDate, total: d.total, balanceDue: round2(d.total - d.paidToDate), status: d.status })),
    ...targets.map((d) => ({ relation: 'target', docType: d.docType, docNum: d.docNum, label: docLabel(d.docType, d.docNum), postingDate: d.postingDate, total: d.total, balanceDue: round2(d.total - d.paidToDate), status: d.status })),
    ...payments.map((p) => ({ relation: 'payment', kind: p.kind, docNum: p.docNum, label: paymentLabel(p.kind, p.docNum), postingDate: p.postingDate, total: p.applied.find((a) => a.docType === type && a.docNum === doc.docNum)?.amount || 0, balanceDue: 0, status: p.status })),
  ];
  const meta = DOC_META[type];
  const block = doc.status === 'draft' ? '' : await changeBlock(doc);
  res.json({
    doc, label: docLabel(type, doc.docNum),
    meta: { label: meta.label, side: meta.side, dueLabel: meta.dueLabel, copyTo: meta.copyTo.map((t) => ({ type: t, label: DOC_META[t].label })), closable: CLOSABLE.includes(type) },
    k: statusKey(doc, now),
    partner: bp ? {
      code: bp.code, name: bp.name, balance: round2(bp.balance), creditLimit: bp.creditLimit, gstin: bp.gstin, phone: bp.phone,
      billTo: bp.billTo, shipTo: bp.shipTo, state: bp.state, stateCode: GST_STATES[bp.state] || '', pan: bp.pan,
      openOrders: meta.side === 'sales' ? await openOrdersTotal(bp.code) : 0,
    } : null,
    hsn: Object.fromEntries(lineItems.map((i) => [i.code, i.hsn || ''])),
    related, journal: journal.map((j) => j.number), stock,
    production: production.map((p) => ({ docNum: p.docNum, itemCode: p.itemCode, itemName: p.itemName, uom: p.uom, plannedQty: p.plannedQty, completedQty: p.completedQty, status: p.status, dueDate: p.dueDate })),
    openAmount: openAmount(doc), balanceDue: round2(doc.total - doc.paidToDate),
    block,
    approval: approval ? { status: approval.status, template: approval.template, why: approval.why, reason: approval.reason, remark: approval.remark, by: approval.by, decidedBy: approval.decidedBy, decidedAt: approval.decidedAt } : null,
    can: {
      update: allowed(req.user, meta.screen, 'Update') && (doc.status === 'open' || doc.status === 'draft'),
      cancel: allowed(req.user, meta.screen, 'Cancel') && (doc.status === 'draft' || (doc.status === 'open' && !block)),
      close: CLOSABLE.includes(type) && allowed(req.user, meta.screen, 'Close') && doc.status === 'open',
      copy: allowed(req.user, meta.screen, 'Add') && (doc.status === 'open' || (type === 'arInvoice' && doc.status === 'closed')) && doc.lines.some((l) => l.openQty > 0),
    },
  });
}));

router.put('/docs/:type/:docNum', docCan('Update'), wrap(async (req, res) => {
  res.json({ doc: await updateDocument(req.params.type, req.params.docNum, req.body || {}, req) });
}));

router.post('/docs/:type/:docNum/cancel', docCan('Cancel'), wrap(async (req, res) => {
  res.json({ doc: await cancelDocument(req.params.type, req.params.docNum, req) });
}));

router.post('/docs/:type/:docNum/close', docCan('Close'), wrap(async (req, res) => {
  res.json({ doc: await closeDocument(req.params.type, req.params.docNum, req) });
}));

/** The start of the next document in the chain, filled from this one's open rows. Nothing is saved. */
router.get('/docs/:type/:docNum/copy-to/:target', docCan('View'), wrap(async (req, res) => {
  const target = DOC_META[req.params.target];
  if (!target) throw bad('Unknown target document');
  if (!allowed(req.user, target.screen, 'Add')) throw forbidden(`Your role (${req.user.role}) may not add ${target.label}s.`);
  res.json({ draft: await copyDraft(req.params.type, req.params.docNum, req.params.target) });
}));

/** Open documents of a partner that can be copied to `target` (the Copy From list). */
router.get('/copy-from/:target', wrap(async (req, res) => {
  const target = req.params.target;
  if (!DOC_META[target]) throw bad('Unknown target document');
  const sources = Object.keys(DOC_META).filter((t) => DOC_META[t].copyTo.includes(target));
  const f = { docType: { $in: sources }, status: 'open' };
  if (req.query.bp) f.bpCode = String(req.query.bp);
  const scope = branchScope(req);
  if (scope) f.branch = scope;
  const docs = await Document.find(f).sort({ postingDate: -1 }).limit(200).lean();
  res.json({
    rows: docs.filter((d) => d.lines.some((l) => l.openQty > 0)).map((d) => ({
      docType: d.docType, docNum: d.docNum, label: docLabel(d.docType, d.docNum), bpCode: d.bpCode, bpName: d.bpName,
      postingDate: d.postingDate, open: openAmount(d), total: d.total,
    })),
  });
}));

export default router;
