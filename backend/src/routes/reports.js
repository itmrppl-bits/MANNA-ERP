import { Router } from 'express';
import { Approval, BusinessPartner, Document, Item, JobCard, Payment } from '../models/index.js';
import { branchScope, can } from '../middleware/auth.js';
import { addDays, round2, toDate, today, wrap } from '../lib/util.js';
import { docLabel } from '../services/documents.js';

const router = Router();
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthKey = (d) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
const netOf = (doc) => round2(doc.totalBeforeDiscount - doc.discountAmt);

/* -------------------------------------------------------------- dashboard */

router.get('/dashboard', can('dash', 'View'), wrap(async (req, res) => {
  const days = [30, 90, 365].includes(Number(req.query.period)) ? Number(req.query.period) : 30;
  const now = today();
  const since = addDays(now, -days);
  const scope = branchScope(req);
  const br = scope ? { branch: scope } : {};

  const [orders, invoices, payments, openInvoices, approvals, latest, tyres] = await Promise.all([
    Document.find({ ...br, docType: 'salesOrder', postingDate: { $gte: since }, status: { $in: ['open', 'closed'] } }).select('total status').lean(),
    Document.find({ ...br, docType: 'arInvoice', postingDate: { $gte: since }, status: { $in: ['open', 'closed'] } }).select('total').lean(),
    Payment.find({ ...br, kind: 'incoming', status: 'posted', postingDate: { $gte: since } }).select('amount').lean(),
    Document.find({ ...br, docType: { $in: ['arInvoice', 'arDownPayment'] }, status: 'open' }).select('total paidToDate dueDate').lean(),
    Approval.countDocuments({ ...br, status: 'pending' }),
    Document.find({ ...br, docType: { $in: ['salesOrder', 'arInvoice'] }, status: { $ne: 'cancelled' } }).sort({ createdAt: -1 }).limit(6)
      .select('docType docNum bpName branch total status approval paidToDate dueDate sourceRef').lean(),
    JobCard.countDocuments({ ...br, status: { $in: ['Open', 'Ready'] } }),
  ]);

  const sum = (rows, f) => round2(rows.reduce((t, r) => t + f(r), 0));
  const invoiced = sum(invoices, (r) => r.total);
  const collected = sum(payments, (r) => r.amount);
  const receivables = sum(openInvoices, (r) => r.total - r.paidToDate);
  const overdue = sum(openInvoices.filter((r) => r.dueDate && r.dueDate < now), (r) => r.total - r.paidToDate);

  // invoiced by month, last six months including this one
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 5, 1));
  const monthly = await Document.aggregate([
    { $match: { ...br, docType: 'arInvoice', status: { $in: ['open', 'closed'] }, postingDate: { $gte: first } } },
    { $group: { _id: { y: { $year: '$postingDate' }, m: { $month: '$postingDate' } }, total: { $sum: '$total' } } },
  ]);
  const months = [];
  for (let i = 0; i < 6; i += 1) {
    const d = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + i, 1));
    const hit = monthly.find((x) => x._id.y === d.getUTCFullYear() && x._id.m === d.getUTCMonth() + 1);
    months.push({ month: MONTHS[d.getUTCMonth()], total: round2(hit?.total || 0) });
  }

  const top = await Document.aggregate([
    { $match: { ...br, docType: 'arInvoice', status: { $in: ['open', 'closed'] }, postingDate: { $gte: since } } },
    { $group: { _id: '$bpCode', name: { $first: '$bpName' }, total: { $sum: '$total' } } },
    { $sort: { total: -1 } }, { $limit: 5 },
  ]);

  res.json({
    period: days, asOf: new Date(), approvalsWaiting: approvals, tyresInShop: tyres,
    kpis: {
      orders: { total: sum(orders, (r) => r.total), count: orders.length, open: orders.filter((o) => o.status === 'open').length },
      invoiced: { total: invoiced, count: invoices.length },
      collected: { total: collected, pct: invoiced ? Math.round(collected / invoiced * 100) : 0 },
      receivables: { total: receivables, overdue },
    },
    months, topCustomers: top.map((t) => ({ code: t._id, name: t.name, total: round2(t.total) })),
    latest: latest.map((d) => ({
      docType: d.docType, docNum: d.docNum, label: docLabel(d.docType, d.docNum), customer: d.bpName, branch: d.branch, total: d.total,
      status: d.status, approval: d.approval, retreadNo: d.sourceRef?.invoiceNo,
      overdue: d.status === 'open' && d.docType === 'arInvoice' && d.dueDate && d.dueDate < now,
    })),
  });
}));

/* ----------------------------------------------------------------- reports */

/** Sales Analysis: invoices (before tax) and gross profit, grouped. */
router.get('/reports/sales', can('rep', 'View'), wrap(async (req, res) => {
  const groupBy = ['customer', 'item', 'month', 'employee'].includes(req.query.groupBy) ? req.query.groupBy : 'customer';
  const now = today();
  const from = toDate(req.query.from, 'From') || new Date(Date.UTC(now.getUTCMonth() >= 3 ? now.getUTCFullYear() : now.getUTCFullYear() - 1, 3, 1));
  const to = toDate(req.query.to, 'To') || now;
  const f = { docType: 'arInvoice', status: { $in: ['open', 'closed'] }, postingDate: { $gte: from, $lte: to } };
  const scope = branchScope(req);
  if (scope) f.branch = scope;
  const docs = await Document.find(f).lean();
  const uoms = groupBy === 'item' ? new Map((await Item.find({}).select('code uom').lean()).map((i) => [i.code, i.uom])) : null;

  const groups = new Map();
  const add = (key, name, docNum, qty, sales, cost, uom) => {
    const g = groups.get(key) || { key, name, docs: new Set(), qty: 0, uom, sales: 0, cost: 0 };
    g.docs.add(docNum); g.qty += qty; g.sales += sales; g.cost += cost;
    groups.set(key, g);
  };
  let invoices = 0; let sales = 0; let cost = 0;
  for (const d of docs) {
    invoices += 1;
    const factor = 1 - (d.discountPct || 0) / 100;
    const docCost = d.lines.reduce((t, l) => t + (l.cost || 0) * l.qty, 0);
    sales += netOf(d); cost += docCost;
    if (groupBy === 'item') {
      for (const l of d.lines) add(l.itemCode, l.description || l.itemCode, d.docNum, l.qty, l.lineTotal * factor, (l.cost || 0) * l.qty, uoms.get(l.itemCode) || l.uom);
    } else if (groupBy === 'customer') add(d.bpCode, d.bpName, d.docNum, 0, netOf(d), docCost);
    else if (groupBy === 'employee') add(d.salesEmployee || '', d.salesEmployee || 'Office (no employee)', d.docNum, 0, netOf(d), docCost);
    else { const k = monthKey(d.postingDate); add(k, `${MONTHS[d.postingDate.getUTCMonth()]} ${d.postingDate.getUTCFullYear()}`, d.docNum, 0, netOf(d), docCost); }
  }
  const rows = [...groups.values()].map((g) => ({
    key: g.key, name: g.name, invoices: g.docs.size, qty: groupBy === 'item' ? round2(g.qty) : null, uom: g.uom || null,
    sales: round2(g.sales), grossProfit: round2(g.sales - g.cost),
  })).sort((a, b) => (groupBy === 'month' ? b.key.localeCompare(a.key) : b.sales - a.sales));
  res.json({ groupBy, from, to, rows, total: { invoices, sales: round2(sales), grossProfit: round2(sales - cost) } });
}));

/** Receivables Aging: what each customer owes, by how late it is. */
router.get('/reports/aging', can('rep', 'View'), wrap(async (req, res) => {
  const asOf = toDate(req.query.asOf, 'As of') || today();
  const f = { docType: { $in: ['arInvoice', 'arDownPayment'] }, status: 'open' };
  const scope = branchScope(req);
  if (scope) f.branch = scope;
  const docs = await Document.find(f).select('docType docNum bpCode bpName total paidToDate dueDate postingDate sourceRef').lean();
  const blank = () => ({ notDue: 0, d30: 0, d60: 0, d90: 0, over90: 0, total: 0 });
  const buckets = blank();
  const byCustomer = new Map();
  for (const d of docs) {
    const due = round2(d.total - d.paidToDate);
    if (due <= 0) continue;
    const late = d.dueDate ? Math.floor((asOf - d.dueDate) / 86400000) : 0;
    const b = late <= 0 ? 'notDue' : late <= 30 ? 'd30' : late <= 60 ? 'd60' : late <= 90 ? 'd90' : 'over90';
    const row = byCustomer.get(d.bpCode) || { code: d.bpCode, customer: d.bpName, ...blank(), invoices: [] };
    row[b] += due; row.total += due; buckets[b] += due; buckets.total += due;
    row.invoices.push({ docType: d.docType, docNum: d.docNum, retreadNo: d.sourceRef?.invoiceNo, dueDate: d.dueDate, balance: due, daysLate: Math.max(0, late) });
    byCustomer.set(d.bpCode, row);
  }
  const rows = [...byCustomer.values()].sort((a, b) => b.total - a.total);
  const limits = new Map((await BusinessPartner.find({ code: { $in: rows.map((r) => r.code) } }).select('code creditLimit').lean()).map((p) => [p.code, p.creditLimit]));
  res.json({ asOf, buckets, rows: rows.map((r) => ({ ...r, creditLimit: limits.get(r.code) || 0 })) });
}));

export default router;
