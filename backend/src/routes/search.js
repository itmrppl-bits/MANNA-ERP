import { Router } from 'express';
import {
  BusinessPartner, DOC_META, Document, GLAccount, Item, JobCard, JournalEntry, Payment, ProductionOrder,
  RetreadDelivery, RetreadOrder,
} from '../models/index.js';
import { allowed, branchScope } from '../middleware/auth.js';
import { escapeRe, wrap } from '../lib/util.js';

const router = Router();

/** How many hits each kind of record may add, so one busy kind does not push the others out. */
const PER_KIND = 6;

/** Front-end URL of each document type (the same paths as frontend/src/docs.ts). */
const DOC_PATH = {
  quotation: '/sales/quotations', salesOrder: '/sales/orders', delivery: '/sales/deliveries', return: '/sales/returns',
  arDownPayment: '/sales/down-payments', arInvoice: '/sales/invoices', arCreditMemo: '/sales/credit-memos',
  purchaseOrder: '/purchasing/orders', goodsReceiptPO: '/purchasing/goods-receipt-po', apInvoice: '/purchasing/invoices',
};

const day = (d) => (d ? new Date(d).toISOString().slice(0, 10).split('-').reverse().join('-') : '');
const enc = encodeURIComponent;

/**
 * The search box in the top bar: records of the company the user is in whose number, code or name
 * matches. Only kinds the role may view are searched, and a one-branch user sees only their branch.
 * Answers { rows: [{ kind, title, sub, to }] }, at most PER_KIND of each kind.
 */
router.get('/search', wrap(async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60);
  if (q.length < 2) return res.json({ rows: [] });
  const re = new RegExp(escapeRe(q), 'i');
  const n = /^\d+$/.test(q) ? Number(q) : null;
  const scope = branchScope(req);
  const inBranch = scope ? { branch: scope } : {};
  const may = (screen) => allowed(req.user, screen, 'View');
  const jobs = [];

  if (may('cust')) {
    jobs.push(Item.find({ $or: [{ code: re }, { name: re }, { hsn: re }] }).select('code name group stock active').sort({ code: 1 }).limit(PER_KIND).lean()
      .then((rows) => rows.map((i) => ({
        kind: 'Item', title: `${i.code} – ${i.name}`,
        sub: [i.group, `${(i.stock || []).reduce((s, w) => s + (w.inStock || 0), 0)} in stock`, i.active === false ? 'inactive' : ''].filter(Boolean).join(' · '),
        to: `/master/items?item=${enc(i.code)}`,
      }))));
    const bpBranch = scope ? { $or: [{ branch: scope }, { branch: null }, { branch: '' }] } : {};
    jobs.push(BusinessPartner.find({ $and: [bpBranch, { $or: [{ code: re }, { name: re }, { gstin: re }, { phone: re }] }] })
      .select('code name type state phone').sort({ code: 1 }).limit(PER_KIND).lean()
      .then((rows) => rows.map((b) => ({
        kind: 'Business partner', title: `${b.code} – ${b.name}`,
        sub: [b.type.charAt(0).toUpperCase() + b.type.slice(1), b.state, b.phone].filter(Boolean).join(' · '),
        to: `/master/business-partners/${enc(b.code)}`,
      }))));
  }

  const docTypes = Object.keys(DOC_META).filter((t) => may(DOC_META[t].screen));
  if (docTypes.length) {
    const or = [{ bpName: re }, { bpCode: re }, { bpRef: re }];
    if (n !== null) or.push({ docNum: n });
    jobs.push(Document.find({ ...inBranch, docType: { $in: docTypes }, $or: or })
      .select('docType docNum bpName postingDate status').sort({ postingDate: -1, docNum: -1 }).limit(PER_KIND * 2).lean()
      .then((rows) => rows.map((d) => ({
        kind: DOC_META[d.docType].label, title: `${DOC_META[d.docType].label} ${d.docNum}`,
        sub: [d.bpName, day(d.postingDate), d.status].filter(Boolean).join(' · '),
        to: `${DOC_PATH[d.docType]}/${d.docNum}`,
      }))));
  }

  const kinds = ['incoming', 'outgoing'].filter((k) => may(k === 'incoming' ? 'pay' : 'vpay'));
  if (kinds.length) {
    const or = [{ bpName: re }, { bpCode: re }, { reference: re }];
    if (n !== null) or.push({ docNum: n });
    jobs.push(Payment.find({ ...inBranch, kind: { $in: kinds }, $or: or }).select('kind docNum bpName postingDate amount')
      .sort({ postingDate: -1 }).limit(PER_KIND).lean()
      .then((rows) => rows.map((p) => {
        const label = p.kind === 'incoming' ? 'Incoming Payment' : 'Outgoing Payment';
        return { kind: label, title: `${label} ${p.docNum}`, sub: [p.bpName, day(p.postingDate), `₹${Math.round(p.amount).toLocaleString('en-IN')}`].filter(Boolean).join(' · '), to: `/banking/${p.kind}/${p.docNum}` };
      })));
  }

  if (may('rt')) {
    jobs.push(RetreadOrder.find({ ...inBranch, $or: [{ orderNo: re }, { customerName: re }, { customerCode: re }] })
      .select('orderNo customerName status').sort({ createdAt: -1 }).limit(PER_KIND).lean()
      .then((rows) => rows.map((o) => ({ kind: 'Retread order', title: `Order ${o.orderNo}`, sub: [o.customerName, o.status].filter(Boolean).join(' · '), to: `/retread/orders/${enc(o.orderNo)}` }))));
    jobs.push(JobCard.find({ ...inBranch, $or: [{ jobNo: re }, { serial: re }, { customerName: re }, { orderNo: re }] })
      .select('jobNo customerName size serial status').sort({ createdAt: -1 }).limit(PER_KIND).lean()
      .then((rows) => rows.map((j) => ({ kind: 'Job card', title: `Job card ${j.jobNo}`, sub: [j.customerName, j.size, j.serial && `Sr. ${j.serial}`, j.status].filter(Boolean).join(' · '), to: `/retread/job-cards/${enc(j.jobNo)}` }))));
    jobs.push(RetreadDelivery.find({ ...inBranch, $or: [{ deliveryNo: re }, { customerName: re }, { orderNo: re }] })
      .select('deliveryNo customerName status').sort({ createdAt: -1 }).limit(PER_KIND).lean()
      .then((rows) => rows.map((d) => ({ kind: 'Retread delivery', title: `Delivery ${d.deliveryNo}`, sub: [d.customerName, d.status].filter(Boolean).join(' · '), to: `/retread/deliveries/${enc(d.deliveryNo)}` }))));
  }

  if (may('prod')) {
    const or = [{ itemCode: re }, { itemName: re }];
    if (n !== null) or.push({ docNum: n });
    jobs.push(ProductionOrder.find({ ...inBranch, $or: or }).select('docNum itemCode itemName status').sort({ docNum: -1 }).limit(PER_KIND).lean()
      .then((rows) => rows.map((p) => ({ kind: 'Production order', title: `Production order ${p.docNum}`, sub: [p.itemCode, p.itemName, p.status].filter(Boolean).join(' · '), to: `/production/orders/${p.docNum}` }))));
  }

  if (may('fin')) {
    const or = [{ remarks: re }, { 'lines.bpName': re }];
    if (n !== null) or.push({ number: n });
    jobs.push(JournalEntry.find({ ...inBranch, $or: or }).select('number remarks postingDate').sort({ number: -1 }).limit(PER_KIND).lean()
      .then((rows) => rows.map((j) => ({ kind: 'Journal entry', title: `Journal entry ${j.number}`, sub: [j.remarks, day(j.postingDate)].filter(Boolean).join(' · '), to: `/financials/journal-entries/${j.number}` }))));
    jobs.push(GLAccount.find({ $or: [{ code: re }, { name: re }] }).select('code name').sort({ code: 1 }).limit(PER_KIND).lean()
      .then((rows) => rows.map((a) => ({ kind: 'G/L account', title: `${a.code} – ${a.name}`, sub: 'Chart of Accounts', to: '/financials/accounts' }))));
  }

  const rows = (await Promise.all(jobs)).flat();
  res.json({ rows });
}));

export default router;
