import { Router } from 'express';
import { companyDetails } from '../services/companies.js';
import { BusinessPartner, Document, Item, JobCard, RetreadDelivery, RetreadOrder, RT_STAGE, RT_STAGES } from '../models/index.js';
import { branchScope, can, ownBranchOnly } from '../middleware/auth.js';
import { bad, escapeRe, notFound, round2, today, wrap } from '../lib/util.js';
import {
  addMaterials, addToBatch, orderFromSalesOrder, salesOrderRetreadState, advanceJobCard, dispatchDelivery, receiveToStock, cancelOrder, collectOrder, createDelivery, curingState, deliverableOrders, finishBatch,
  invoiceDelivery, removeFromBatch, retreadRates, saveInspection, saveOrder, startBatch, stepBackJobCard, updateDelivery,
} from '../services/retread.js';

const router = Router();
const scoped = (req) => { const b = branchScope(req); return b ? { branch: b } : {}; };

// a one-branch user cannot open or change another branch's order, job card, delivery or invoice by its number
router.param('orderNo', ownBranchOnly(async (req) => (await RetreadOrder.findOne({ orderNo: req.params.orderNo }).select('branch').lean())?.branch));
router.param('jobNo', ownBranchOnly(async (req) => (await JobCard.findOne({ jobNo: req.params.jobNo }).select('branch').lean())?.branch));
router.param('deliveryNo', ownBranchOnly(async (req) => (await RetreadDelivery.findOne({ deliveryNo: req.params.deliveryNo }).select('branch').lean())?.branch));
router.param('invoiceNo', ownBranchOnly(async (req) => (await Document.findOne({ docType: 'arInvoice', source: 'retread', 'sourceRef.invoiceNo': req.params.invoiceNo }).select('branch').lean())?.branch));

router.get('/rates', can('rt', 'View'), wrap(async (req, res) => {
  res.json({ rates: await retreadRates(req.query.customer ? String(req.query.customer) : null) });
}));

/* ----------------------------------------------------------------- orders */

router.get('/orders', can('rt', 'View'), wrap(async (req, res) => {
  const f = scoped(req);
  if (req.query.status && req.query.status !== 'all') f.status = String(req.query.status);
  if (req.query.q) {
    const re = new RegExp(escapeRe(req.query.q), 'i');
    f.$or = [{ orderNo: re }, { customerName: re }, { customerCode: re }, { 'tyres.serial': re }];
  }
  const rows = await RetreadOrder.find(f).sort({ createdAt: -1 }).limit(500).lean();
  res.json({
    rows: rows.map((o) => ({
      orderNo: o.orderNo, status: o.status, forStock: !!o.forStock, salesOrder: o.salesOrder, customerCode: o.customerCode, customerName: o.customerName, branch: o.branch,
      orderDate: o.orderDate, promisedDate: o.promisedDate, collectBy: o.collectBy, slipNo: o.slip?.no,
      tyres: o.tyres.length, received: o.tyres.filter((t) => t.received).length,
      cold: o.tyres.filter((t) => t.process === 'Cold').length,
      value: o.tyres.reduce((t, x) => t + (x.rate || 0), 0),
    })),
  });
}));

router.get('/orders/:orderNo', can('rt', 'View'), wrap(async (req, res) => {
  const order = await RetreadOrder.findOne({ orderNo: req.params.orderNo }).lean();
  if (!order) throw notFound(`Order ${req.params.orderNo}`);
  const [cards, deliveries] = await Promise.all([
    JobCard.find({ orderNo: order.orderNo }).select('jobNo stage status serial deliveryNo').lean(),
    RetreadDelivery.find({ orderNo: order.orderNo }).select('deliveryNo status invoiceNo date').lean(),
  ]);
  res.json({ order, jobCards: cards, deliveries });
}));

/** The retread side of a Sales Order: its retread rows, how many tyres are still to put on a retread order, and those orders. */
router.get('/sales-orders/:docNum', can('rt', 'View'), wrap(async (req, res) => {
  const st = await salesOrderRetreadState(req.params.docNum);
  if (!st) throw notFound(`Sales Order ${req.params.docNum}`);
  res.json({ rows: st.rows, orders: st.orders });
}));

router.post('/sales-orders/:docNum/order', can('rt', 'Add'), wrap(async (req, res) => {
  res.status(201).json({ order: await orderFromSalesOrder(req.params.docNum, req.body || {}, req) });
}));

router.post('/orders', can('rt', 'Add'), wrap(async (req, res) => {
  res.status(201).json({ order: await saveOrder(req.body || {}, req) });
}));

router.put('/orders/:orderNo', can('rt', 'Update'), wrap(async (req, res) => {
  res.json({ order: await saveOrder(req.body || {}, req, req.params.orderNo) });
}));

router.post('/orders/:orderNo/cancel', can('rt', 'Update'), wrap(async (req, res) => {
  res.json({ order: await cancelOrder(req.params.orderNo, req) });
}));

router.post('/orders/:orderNo/to-stock', can('rt', 'Update'), wrap(async (req, res) => {
  res.json(await receiveToStock(req.params.orderNo, req.body || {}, req));
}));

router.post('/orders/:orderNo/collect', can('rt', 'Update'), wrap(async (req, res) => {
  res.json({ order: await collectOrder(req.params.orderNo, req.body || {}, req) });
}));

/* -------------------------------------------------------------- job cards */

/** The production board: every tyre in the shop, by stage. */
router.get('/board', can('rt', 'View'), wrap(async (req, res) => {
  const f = { ...scoped(req), stage: { $lt: RT_STAGE.delivered }, status: { $in: ['Open', 'Ready', 'Rejected'] } };
  if (req.query.process === 'Cold' || req.query.process === 'Hot') f.process = req.query.process;
  const cards = await JobCard.find(f).select('jobNo size brand customerName process stage status promisedDate curingBatch deliveryNo orderNo').sort({ promisedDate: 1, jobNo: 1 }).lean();
  res.json({ stages: RT_STAGES, cards });
}));

router.get('/job-cards', can('rt', 'View'), wrap(async (req, res) => {
  const f = scoped(req);
  if (req.query.status && req.query.status !== 'all') f.status = String(req.query.status);
  if (req.query.order) f.orderNo = String(req.query.order);
  if (req.query.q) {
    const re = new RegExp(escapeRe(req.query.q), 'i');
    f.$or = [{ jobNo: re }, { serial: re }, { customerName: re }, { orderNo: re }];
  }
  const rows = await JobCard.find(f).select('-stageLog').sort({ createdAt: -1 }).limit(500).lean();
  res.json({ rows, stages: RT_STAGES });
}));

router.get('/job-cards/:jobNo', can('rt', 'View'), wrap(async (req, res) => {
  const card = await JobCard.findOne({ jobNo: req.params.jobNo }).lean();
  if (!card) throw notFound(`Job Card ${req.params.jobNo}`);
  res.json({ card, stages: RT_STAGES });
}));

router.put('/job-cards/:jobNo/inspection', can('rt', 'Update'), wrap(async (req, res) => {
  res.json({ card: await saveInspection(req.params.jobNo, req.body || {}, req) });
}));

router.post('/job-cards/:jobNo/advance', can('rt', 'Update'), wrap(async (req, res) => {
  res.json({ card: await advanceJobCard(req.params.jobNo, req.body || {}, req) });
}));

router.post('/job-cards/:jobNo/materials', can('rt', 'Update'), wrap(async (req, res) => {
  res.json({ card: await addMaterials(req.params.jobNo, req.body || {}, req) });
}));

router.post('/job-cards/:jobNo/back', can('rt', 'Update'), wrap(async (req, res) => {
  res.json({ card: await stepBackJobCard(req.params.jobNo, req) });
}));

/* ----------------------------------------------------------------- curing */

router.get('/curing', can('rt', 'View'), wrap(async (_req, res) => {
  res.json(await curingState());
}));

router.post('/curing/:process/:action', can('rt', 'Update'), wrap(async (req, res) => {
  const { process, action } = req.params;
  const jobNo = String(req.body?.jobNo || '');
  if (action === 'add') await addToBatch(process, jobNo, req);
  else if (action === 'remove') await removeFromBatch(process, jobNo, req);
  else if (action === 'start') await startBatch(process, req);
  else if (action === 'finish') await finishBatch(process, req.body || {}, req);
  else throw bad('Unknown action');
  res.json(await curingState());
}));

/* ------------------------------------------------------------- deliveries */

router.get('/deliveries', can('rt', 'View'), wrap(async (req, res) => {
  const scope = branchScope(req);
  const [ready, rows] = await Promise.all([
    deliverableOrders(scope),
    RetreadDelivery.find(scoped(req)).sort({ createdAt: -1 }).limit(300).lean(),
  ]);
  res.json({
    ready,
    rows: rows.map((d) => ({
      deliveryNo: d.deliveryNo, orderNo: d.orderNo, customerName: d.customerName, date: d.date, status: d.status, invoiceNo: d.invoiceNo,
      tyres: d.tyres.length, loaded: d.tyres.filter((t) => t.loaded).length, rejected: d.tyres.filter((t) => t.rejected).length,
    })),
  });
}));

router.post('/deliveries', can('rt', 'Add'), wrap(async (req, res) => {
  res.status(201).json({ delivery: await createDelivery(req.body || {}, req) });
}));

router.get('/deliveries/:deliveryNo', can('rt', 'View'), wrap(async (req, res) => {
  const delivery = await RetreadDelivery.findOne({ deliveryNo: req.params.deliveryNo }).lean();
  if (!delivery) throw notFound(`Delivery ${req.params.deliveryNo}`);
  const [order, cards] = await Promise.all([
    RetreadOrder.findOne({ orderNo: delivery.orderNo }).select('tyres slip').lean(),
    JobCard.find({ jobNo: { $in: delivery.tyres.map((t) => t.jobNo) } }).select('jobNo curingBatch process').lean(),
  ]);
  res.json({
    delivery, collected: order?.tyres.filter((t) => t.received).length || delivery.tyres.length,
    /** where each tyre was last: the curing batch it came out of, for the pick list */
    from: Object.fromEntries(cards.map((c) => [c.jobNo, c.curingBatch ? `${c.process} chamber, batch ${c.curingBatch}` : 'Rejected stack'])),
  });
}));

router.put('/deliveries/:deliveryNo', can('rt', 'Update'), wrap(async (req, res) => {
  res.json({ delivery: await updateDelivery(req.params.deliveryNo, req.body || {}) });
}));

router.post('/deliveries/:deliveryNo/dispatch', can('rt', 'Update'), wrap(async (req, res) => {
  res.json({ delivery: await dispatchDelivery(req.params.deliveryNo, req) });
}));

router.post('/deliveries/:deliveryNo/invoice', can('rt', 'Update'), wrap(async (req, res) => {
  const { delivery } = await invoiceDelivery(req.params.deliveryNo, req);
  res.json({ delivery });
}));

/* --------------------------------------------------------------- invoices */

const invoiceRow = (d, now) => ({
  invoiceNo: d.sourceRef?.invoiceNo, docNum: d.docNum, customerName: d.bpName, customerCode: d.bpCode, postingDate: d.postingDate, dueDate: d.dueDate,
  total: d.total, balance: round2(d.total - d.paidToDate), status: d.status,
  k: d.status === 'cancelled' ? 'cancelled' : d.total - d.paidToDate <= 0.005 ? 'paid' : d.paidToDate > 0 ? 'part' : d.dueDate && d.dueDate < now ? 'overdue' : 'unpaid',
  orderNo: d.sourceRef?.orderNo, deliveryNo: d.sourceRef?.deliveryNo,
});

router.get('/invoices', can('rt', 'View'), wrap(async (req, res) => {
  const docs = await Document.find({ ...scoped(req), docType: 'arInvoice', source: 'retread' }).sort({ createdAt: -1 }).limit(500).lean();
  const now = today();
  res.json({ rows: docs.map((d) => invoiceRow(d, now)) });
}));

router.get('/invoices/:invoiceNo', can('rt', 'View'), wrap(async (req, res) => {
  const doc = await Document.findOne({ docType: 'arInvoice', source: 'retread', 'sourceRef.invoiceNo': req.params.invoiceNo }).lean();
  if (!doc) throw notFound(`Invoice ${req.params.invoiceNo}`);
  const [bp, items] = await Promise.all([
    BusinessPartner.findOne({ code: doc.bpCode }).lean(),
    Item.find({ code: { $in: doc.lines.map((l) => l.itemCode) } }).select('code hsn').lean(),
  ]);
  res.json({
    invoice: doc, summary: invoiceRow(doc, today()), company: companyDetails(req.company),
    /** service accounting code per item, printed on the tax invoice */
    sac: Object.fromEntries(items.map((i) => [i.code, i.hsn || ''])),
    customer: bp ? { code: bp.code, name: bp.name, address: bp.billTo || bp.shipTo, gstin: bp.gstin, phone: bp.phone, terms: bp.paymentTerms } : null,
  });
}));

export default router;
