/**
 * npm run seed          – fill an empty database with the starting data
 * npm run seed:reset    – empty the main database (MONGODB_URI) and every company's database first, then fill them
 *
 * Makes two companies, each in its own database: the first with sample documents in every module,
 * the second with its starting setup only.
 *
 * Masters are inserted as they are. Everything that moves stock or money is posted through the same
 * services the screens use, so stock, partner balances and journal entries agree with the documents.
 */
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import {
  Approval, AuditLog, Company, Batch, Branch, BusinessPartner, Counter, CuringBatch, Document, GLAccount, InventoryDoc, Item, JobCard,
  JournalEntry, Payment, PostingPeriod, RetreadOrder, Role, StockMove, User, Warehouse,
} from '../models/index.js';
import { addDays, round2, today, ymd } from '../lib/util.js';
import { sessionOf } from '../middleware/auth.js';
import { audit } from '../services/audit.js';
import { createDocument, decideApproval } from '../services/documents.js';
import { createPayment } from '../services/payments.js';
import { createInventoryDoc } from '../services/inventory.js';
import { completeProduction, createProductionOrder, endProductionOrder, releaseProductionOrder, saveBom } from '../services/production.js';
import { postJournal } from '../services/finance.js';
import {
  addToBatch, advanceJobCard, collectOrder, createDelivery, finishBatch, invoiceDelivery, saveInspection, saveOrder, startBatch, updateDelivery,
} from '../services/retread.js';
import { buildCompanyIndexes, dropCompanyDatabase, runInCompany } from '../lib/tenant.js';
import { createCompany, dbNameFor, fiscalPeriods } from '../services/companies.js';
import * as data from './data.js';

const reset = process.argv.includes('--reset');
const T = today();
const ago = (n) => addDays(T, -n);

/* ------------------------------------------------------------------ masters */

async function insertMasters() {
  await Branch.insertMany(data.branches);
  await Warehouse.insertMany(data.warehouses);
  await Role.insertMany(data.roles);
  await BusinessPartner.insertMany(data.partners);
  await Item.insertMany(data.items);
  await GLAccount.insertMany(data.glAccounts);
  await Counter.insertMany(Object.entries(data.counters).map(([_id, seq]) => ({ _id, seq })));
  await Batch.insertMany(data.batches.map(({ mfgAgo, receivedAgo, expiresIn, ...b }) => ({
    ...b, mfgDate: ago(mfgAgo), receivedDate: ago(receivedAgo), expiryDate: expiresIn ? addDays(T, expiresIn) : undefined,
  })));
}

/** Last and this fiscal year (April–March), one period a month. All unlocked while the seed posts. */
async function insertPeriods() {
  await PostingPeriod.insertMany(fiscalPeriods(T));
}

/** Months long gone are closed, the last two are locked step by step, this month and later stay open. */
async function lockOldPeriods() {
  const monthsBack = (p) => (T.getUTCFullYear() - p.from.getUTCFullYear()) * 12 + T.getUTCMonth() - p.from.getUTCMonth();
  for (const p of await PostingPeriod.find({})) {
    const back = monthsBack(p);
    if (back >= 3) { p.status = 'Closed'; p.note = 'Books closed.'; }
    else if (back === 2) { p.status = 'Locked'; p.note = 'Locked after GST filing.'; }
    else if (back === 1) { p.status = 'Locked except sales'; p.note = 'Sales may still post until GST is filed.'; }
    else continue;
    await p.save();
  }
}

/* ------------------------------------------------------------ seed helpers */

const sessions = {};
const as = (username) => ({ user: sessions[username] });

const timeline = [];
/** Schedule one step `n` days ago. Steps run oldest first. */
const at = (n, run) => timeline.push({ n, run });

const copyLines = (doc, qtyOf) => doc.lines
  .map((l) => ({
    itemCode: l.itemCode, qty: qtyOf ? qtyOf(l) : l.openQty, price: l.price, discPct: l.discPct, warehouse: l.warehouse,
    baseType: doc.docType, baseDocNum: doc.docNum, baseLine: l.lineNum,
  }))
  .filter((l) => l.qty > 0);

const fresh = (doc) => Document.findOne({ docType: doc.docType, docNum: doc.docNum });
const utr = (n) => `UTR${String(260000000 + n * 7919).slice(0, 12)}`;
let utrSeq = 1;

/** Give everything written since `from` the day it belongs to, so lists and the audit trail read in order. */
async function stamp(from, day, minute) {
  if (day.getTime() >= T.getTime()) return;
  const when = new Date(day.getTime() + (9 * 60 + 30 + (minute % 420)) * 60000);
  const since = { $gte: from };
  await AuditLog.updateMany({ at: since }, { $set: { at: when } });
  await StockMove.updateMany({ at: since }, { $set: { at: when } });
  for (const M of [Document, Payment, InventoryDoc, JournalEntry, Approval]) {
    await M.collection.updateMany({ createdAt: since }, { $set: { createdAt: when, updatedAt: when } });
  }
  await Approval.collection.updateMany({ decidedAt: since }, { $set: { decidedAt: when } });
}

async function pay(kind, by, doc, date, { amount, cash = false, remarks } = {}) {
  const d = await fresh(doc);
  const due = round2(d.total - d.paidToDate);
  const value = amount ? Math.min(amount, due) : due;
  return createPayment(kind, {
    bpCode: d.bpCode, branch: d.branch, postingDate: ymd(date), ...(cash ? { cash: value } : { transfer: value, reference: utr(utrSeq++) }),
    applied: [{ docType: d.docType, docNum: d.docNum, amount: value }], remarks,
  }, as(by));
}

/* ------------------------------------------------------------- the business */

const L = (itemCode, qty, more = {}) => ({ itemCode, qty, ...more });

/** Order → delivery and invoice the next day → paid `paidAfter` days later (or left open). */
function sale(n, bpCode, lines, { by, paidAfter, part, cash, bpRef } = {}) {
  const s = {};
  at(n, async (date) => {
    s.order = await createDocument('salesOrder', { bpCode, postingDate: date, dueDate: addDays(date, 3), bpRef, lines }, as(by), { skipApproval: true });
  });
  at(n - 1, async (date) => {
    s.delivery = await createDocument('delivery', {
      bpCode, postingDate: date, lines: copyLines(s.order), logistics: { dispatchThrough: 'Own vehicle', vehicleNo: by === 'ravi' ? 'GJ 05 BT 4471' : 'KL 07 CB 2231' },
    }, as(by));
    s.invoice = await createDocument('arInvoice', { bpCode, postingDate: date, bpRef, lines: copyLines(s.delivery) }, as('priya'), { skipApproval: true });
  });
  if (paidAfter !== undefined) {
    at(n - 1 - paidAfter, async (date) => {
      await pay('incoming', 'priya', s.invoice, date, { amount: part, cash });
    });
  }
  return s;
}

function plan() {
  /* opening balances */
  at(180, async (date) => {
    let value = 0;
    for (const [code, warehouse, qty, reorderAt] of data.openingStock) {
      const item = await Item.findOne({ code });
      item.stock.push({ warehouse, inStock: qty, committed: 0, ordered: 0, reorderAt });
      await item.save();
      value += qty * item.lastCost;
      await StockMove.create({
        at: new Date(), postingDate: date, itemCode: code, itemName: item.name, warehouse, qtyIn: qty, qtyOut: 0, balance: qty,
        doc: 'Opening balance', branch: warehouse.startsWith('GJ') ? 'Gujarat' : 'Kerala',
      });
    }
    await postJournal({
      postingDate: date, branch: 'Kerala', remarks: 'Opening balances', manual: true, createdBy: 'admin',
      lines: [
        { account: '130100', debit: round2(value) }, { account: '110200', debit: 2500000 }, { account: '110100', debit: 150000 },
        { account: '110300', debit: 900000 }, { account: '310100', credit: round2(value + 3550000) },
      ],
    });
    await audit(as('admin'), 'Add', 'Opening balances', `Opening stock for ${data.openingStock.length} item rows, cash and bank balances.`, { kind: 'je' }, 'Kerala');
  });

  /* purchasing */
  const p1 = {};
  at(170, async (date) => { p1.po = await createDocument('purchaseOrder', { bpCode: 'V30011', postingDate: date, dueDate: addDays(date, 5), lines: [L('ITM-1001', 3000, { price: 342 })] }, as('priya')); });
  at(165, async (date) => { p1.grn = await createDocument('goodsReceiptPO', { bpCode: 'V30011', postingDate: date, bpRef: 'DC 44172', lines: copyLines(p1.po) }, as('priya')); });
  at(164, async (date) => { p1.inv = await createDocument('apInvoice', { bpCode: 'V30011', postingDate: date, bpRef: 'BCL/26-27/8841', lines: copyLines(p1.grn) }, as('priya')); });
  at(135, async (date) => { await pay('outgoing', 'priya', p1.inv, date); });

  const p2 = {};
  at(92, async (date) => { p2.po = await createDocument('purchaseOrder', { bpCode: 'V30018', postingDate: date, dueDate: addDays(date, 4), lines: [L('ITM-2040', 30000, { price: 55.4 })] }, as('priya')); });
  at(88, async (date) => { p2.grn = await createDocument('goodsReceiptPO', { bpCode: 'V30018', postingDate: date, bpRef: 'KSL-DC-2291', lines: copyLines(p2.po) }, as('priya')); });
  at(87, async (date) => { p2.inv = await createDocument('apInvoice', { bpCode: 'V30018', postingDate: date, bpRef: 'KSL/2291', lines: copyLines(p2.grn) }, as('priya')); });
  at(50, async (date) => { await pay('outgoing', 'priya', p2.inv, date, { amount: 1000000, remarks: 'Part payment as agreed.' }); });

  const p3 = {};
  at(30, async (date) => { p3.po = await createDocument('purchaseOrder', { bpCode: 'V30024', postingDate: date, dueDate: addDays(date, 5), lines: [L('RM-POL05', 1000, { price: 96, warehouse: 'KL-PROD' })] }, as('priya')); });
  at(25, async (date) => { await createDocument('goodsReceiptPO', { bpCode: 'V30024', postingDate: date, bpRef: 'CP-7712', lines: copyLines(p3.po) }, as('priya')); });
  at(15, async (date) => { await createDocument('apInvoice', { bpCode: 'V30024', postingDate: date, bpRef: 'CP/INV/3390', lines: [L('PK-BAG20', 2000, { price: 9.5, warehouse: 'KL-PROD' })] }, as('priya')); });
  at(6, async (date) => { await createDocument('purchaseOrder', { bpCode: 'V30011', postingDate: date, dueDate: addDays(date, 8), lines: [L('ITM-1001', 2000, { price: 342 })], remarks: 'Deliver to Kochi main warehouse before the 18th.' }, as('priya')); });
  at(1, async (date) => { await createDocument('purchaseOrder', { bpCode: 'V30018', postingDate: date, dueDate: addDays(date, 6), lines: [L('ITM-2040', 20000, { price: 55.4 }), L('ITM-4410', 300, { price: 352 })] }, as('priya')); });

  /* sales, both branches */
  sale(160, 'C10021', [L('ITM-1001', 500), L('ITM-2040', 4000)], { by: 'anil', paidAfter: 24 });
  sale(150, 'C20007', [L('ITM-2040', 6000), L('ITM-3105', 150)], { by: 'ravi', paidAfter: 28 });
  sale(140, 'C10014', [L('ITM-3105', 200), L('ITM-4410', 150)], { by: 'meera', paidAfter: 30 });
  sale(128, 'C20012', [L('ITM-1001', 400)], { by: 'ravi', paidAfter: 21, cash: true });
  sale(120, 'C10033', [L('ITM-4410', 200), L('ITM-4502', 800)], { by: 'anil', paidAfter: 35 });
  sale(110, 'C20019', [L('ITM-3105', 300)], { by: 'ravi', paidAfter: 27 });
  sale(100, 'C10021', [L('ITM-2040', 5000)], { by: 'anil', paidAfter: 29 });
  sale(95, 'C20007', [L('ITM-1001', 600), L('ITM-4410', 100)], { by: 'ravi', paidAfter: 30 });
  const credited = sale(84, 'C10014', [L('ITM-1001', 350), L('ITM-2040', 2500)], { by: 'meera', paidAfter: 26 });
  sale(75, 'C10033', [L('ITM-3105', 120)], { by: 'anil' });
  sale(70, 'C20012', [L('ITM-2040', 3000)], { by: 'ravi', paidAfter: 30, part: 100000 });
  sale(62, 'C20019', [L('ITM-3105', 250), L('ITM-4502', 500)], { by: 'ravi', paidAfter: 25 });
  sale(55, 'C10021', [L('ITM-1001', 450), L('ITM-3105', 100)], { by: 'anil', bpRef: 'KT/PO/1187' });
  sale(48, 'C20007', [L('ITM-2040', 7000)], { by: 'ravi', paidAfter: 22 });
  sale(40, 'C10014', [L('ITM-4410', 250)], { by: 'meera' });
  sale(33, 'C20012', [L('ITM-1001', 300)], { by: 'ravi' });
  sale(26, 'C10021', [L('ITM-2040', 4500)], { by: 'anil', bpRef: 'KT/PO/1204' });
  sale(20, 'C20019', [L('ITM-3105', 280)], { by: 'ravi' });
  sale(14, 'C10033', [L('ITM-1001', 250), L('ITM-4502', 600)], { by: 'anil' });
  sale(9, 'C20007', [L('ITM-3105', 200), L('ITM-4410', 120)], { by: 'ravi' });
  sale(5, 'C10014', [L('ITM-2040', 3000)], { by: 'meera' });

  // 10 bags came back damaged: credit memo against the invoice, before the customer paid the rest
  at(80, async (date) => {
    await createDocument('arCreditMemo', {
      bpCode: 'C10014', postingDate: date, reason: 'Bags damaged by rain on arrival',
      lines: copyLines(credited.invoice, (l) => (l.itemCode === 'ITM-1001' ? 10 : 0)).map((l) => ({ ...l, warehouse: 'KL-DAMAGE' })),
    }, as('priya'));
  });

  /* quotations */
  const q = {};
  at(19, async (date) => { q.doc = await createDocument('quotation', { bpCode: 'C20019', postingDate: date, dueDate: addDays(date, 15), lines: [L('ITM-3105', 400), L('ITM-4502', 1000)] }, as('ravi')); });
  at(12, async (date) => { await createDocument('quotation', { bpCode: 'C10014', postingDate: date, dueDate: addDays(date, 15), lines: [L('ITM-3105', 150), L('FG-ADH20', 80)] }, as('meera')); });
  at(6, async (date) => {
    await createDocument('quotation', {
      bpCode: 'L40003', postingDate: date, dueDate: addDays(date, 20), discountPct: 2,
      lines: [L('ITM-1001', 800), L('ITM-2040', 10000), L('ITM-3105', 300)], remarks: 'Housing project, phase 1. Prices hold for 20 days.',
    }, as('meera'));
  });

  /* approvals that are already decided */
  at(18, async (date) => {
    q.order = await createDocument('salesOrder', { bpCode: 'C20019', postingDate: date, dueDate: addDays(date, 6), lines: copyLines(q.doc), requestApproval: true }, as('ravi'));
  });
  at(17, async () => {
    const a = await Approval.findOne({ docType: 'salesOrder', docNum: q.order.docNum });
    await decideApproval(a._id, 'approve', 'Cheque for the last two invoices received. OK to supply.', as('deepa'));
  });
  const rejected = {};
  at(7, async (date) => {
    rejected.order = await createDocument('salesOrder', { bpCode: 'C10033', postingDate: date, dueDate: addDays(date, 4), lines: [L('ITM-3105', 260)], requestApproval: true }, as('anil'));
  });
  at(6, async () => {
    const a = await Approval.findOne({ docType: 'salesOrder', docNum: rejected.order.docNum });
    await decideApproval(a._id, 'reject', 'An invoice is more than 30 days overdue. Collect that first, then send the order again.', as('deepa'));
  });

  /* open orders: one partly delivered with a return, one with a down payment */
  const open1 = {};
  at(4, async (date) => { open1.order = await createDocument('salesOrder', { bpCode: 'C10021', postingDate: date, dueDate: addDays(date, 7), bpRef: 'KT/PO/1219', lines: [L('ITM-1001', 300), L('ITM-4410', 60)] }, as('anil'), { skipApproval: true }); });
  at(3, async (date) => {
    open1.delivery = await createDocument('delivery', {
      bpCode: 'C10021', postingDate: date, lines: copyLines(open1.order, (l) => (l.itemCode === 'ITM-1001' ? 100 : 0)),
      logistics: { dispatchThrough: 'Own vehicle', vehicleNo: 'KL 07 CB 2231' }, remarks: 'First load. Balance to follow.',
    }, as('anil'));
  });
  at(1, async (date) => {
    await createDocument('return', { bpCode: 'C10021', postingDate: date, reason: 'Bags torn in transit', lines: copyLines(open1.delivery, () => 10).map((l) => ({ ...l, warehouse: 'KL-DAMAGE' })) }, as('anil'));
  });
  const open2 = {};
  at(3, async (date) => { open2.order = await createDocument('salesOrder', { bpCode: 'C20007', postingDate: date, dueDate: addDays(date, 10), lines: [L('ITM-2040', 8000), L('ITM-3105', 100)] }, as('ravi'), { skipApproval: true }); });
  at(2, async (date) => {
    open2.dp = await createDocument('arDownPayment', { bpCode: 'C20007', postingDate: date, dueDate: addDays(date, 3), lines: copyLines(open2.order, (l) => (l.itemCode === 'ITM-2040' ? 2000 : 0)), remarks: '25% advance before dispatch.' }, as('priya'));
  });
  at(1, async (date) => { await pay('incoming', 'priya', open2.dp, date); });

  /* waiting for an approver today */
  at(0, async (date) => {
    await createDocument('salesOrder', { bpCode: 'C10021', postingDate: date, dueDate: addDays(date, 5), bpRef: 'KT/PO/1226', lines: [L('ITM-2040', 5000), L('ITM-3105', 60)] }, as('anil'));
    await createDocument('salesOrder', { bpCode: 'C20012', postingDate: date, dueDate: addDays(date, 6), lines: [L('ITM-2040', 4000)] }, as('ravi'));
    await createDocument('arInvoice', { bpCode: 'C10033', postingDate: date, lines: [L('ITM-3105', 50, { price: 600 })], remarks: 'Clearance price agreed on phone.' }, as('priya'));
  });

  /* warehouse */
  at(60, async (date) => { await createInventoryDoc('goodsReceipt', { warehouse: 'GJ-MAIN', postingDate: date, reference: 'Stock check', lines: [{ itemCode: 'ITM-4410', qty: 50, unitCost: 352 }], remarks: 'Found during the quarterly stock check.' }, as('priya')); });
  at(45, async (date) => { await createInventoryDoc('goodsIssue', { warehouse: 'KL-MAIN', postingDate: date, reason: 'Damaged in handling', lines: [{ itemCode: 'ITM-3105', qty: 6 }] }, as('priya')); });
  at(44, async (date) => { await createInventoryDoc('transfer', { warehouse: 'KL-MAIN', toWarehouse: 'KL-DAMAGE', postingDate: date, lines: [{ itemCode: 'ITM-3105', qty: 4 }], remarks: 'Chipped boxes kept aside for the supplier.' }, as('priya')); });
  at(20, async (date) => { await createInventoryDoc('transfer', { warehouse: 'KL-MAIN', toWarehouse: 'KL-SITE', postingDate: date, lines: [{ itemCode: 'ITM-1001', qty: 200 }, { itemCode: 'ITM-4410', qty: 50 }] }, as('priya')); });
  at(12, async (date) => {
    const have = async (code) => (await Item.findOne({ code }).lean()).stock.find((s) => s.warehouse === 'KL-MAIN')?.inStock || 0;
    await createInventoryDoc('counting', {
      warehouse: 'KL-MAIN', postingDate: date, countedBy: 'Biju Thomas',
      lines: [{ itemCode: 'ITM-4502', countedQty: (await have('ITM-4502')) - 12 }, { itemCode: 'ITM-4410', countedQty: await have('ITM-4410') }, { itemCode: 'ITM-3105', countedQty: await have('ITM-3105') }],
    }, as('priya'));
  });

  /* production */
  at(170, async () => {
    await saveBom({
      itemCode: 'FG-ADH20', quantity: 1, warehouse: 'KL-MAIN', remarks: 'Standard recipe, 20 kg bag.',
      lines: [
        { itemCode: 'RM-POL05', qty: 1.2, warehouse: 'KL-PROD' }, { itemCode: 'RM-SND01', qty: 18.8, warehouse: 'KL-PROD' },
        { itemCode: 'PK-BAG20', qty: 1, warehouse: 'KL-PROD' },
        { type: 'Resource', itemCode: 'LAB-MIX', description: 'Mixing and bagging labour', qty: 0.05, uom: 'Hour', unitCost: 400 },
      ],
    }, as('admin'));
  });
  const made = {};
  at(40, async (date) => { made.a = await createProductionOrder({ itemCode: 'FG-ADH20', plannedQty: 200, orderDate: date, dueDate: addDays(date, 2) }, as('biju')); await releaseProductionOrder(made.a.docNum, as('biju')); });
  at(38, async (date) => { await completeProduction(made.a.docNum, { qty: 200, postingDate: date }, as('biju')); await endProductionOrder(made.a.docNum, 'close', as('biju')); });
  at(8, async (date) => { made.b = await createProductionOrder({ itemCode: 'FG-ADH20', plannedQty: 300, orderDate: date, dueDate: addDays(date, 9) }, as('biju')); await releaseProductionOrder(made.b.docNum, as('biju')); });
  at(4, async (date) => { await completeProduction(made.b.docNum, { qty: 120, postingDate: date }, as('biju')); });
  at(0, async (date) => { await createProductionOrder({ itemCode: 'FG-ADH20', plannedQty: 150, orderDate: date, dueDate: addDays(date, 12), remarks: 'For the Kannur housing project quotation, if it is won.' }, as('biju')); });

  /* a few journal entries typed by hand */
  const manual = (n, remarks, debit, credit, amount) => at(n, async (date) => {
    const je = await postJournal({ postingDate: date, branch: 'Kerala', remarks, manual: true, createdBy: 'priya', lines: [{ account: debit, debit: amount }, { account: credit, credit: amount }] });
    await audit(as('priya'), 'Add', `Journal Entry ${je.number}`, `Manual entry, 2 rows, ₹${amount.toLocaleString('en-IN')}. ${remarks}`, { kind: 'je', id: je.number }, 'Kerala');
  });
  manual(69, 'Salaries and wages', '520100', '110200', 240000);
  manual(39, 'Salaries and wages', '520100', '110200', 240000);
  manual(22, 'Freight outward, Kozhikode loads', '520200', '110100', 12400);
  manual(10, 'Electricity bill, curing chambers', '520300', '110200', 38500);
  manual(9, 'Salaries and wages', '520100', '110200', 246000);
}

/* --------------------------------------------------------------- retreading */

const SIZES = ['10.00 R20', '295/80 R22.5', '11 R22.5', '9.00 R20', '10.00 R20', '8.25 R16'];
const BRANDS = ['MRF', 'Apollo', 'JK Tyre', 'CEAT', 'Bridgestone', 'Michelin'];
const PATTERN = { Cold: ['MR-Lug', 'HT-Rib', 'Semi-Lug'], Hot: ['Lug', 'Rib'] };
let serialSeq = 4100;
const tyre = (i, process) => ({
  size: SIZES[i % SIZES.length], brand: BRANDS[(i * 5 + 1) % BRANDS.length], serial: `${BRANDS[(i * 5 + 1) % BRANDS.length].slice(0, 2).toUpperCase()}${serialSeq++}${'KTXW'[i % 4]}`,
  pattern: PATTERN[process][i % PATTERN[process].length], process,
});
let tyreSeq = 0;
const tyres = (procs) => procs.split('').map((p) => tyre(tyreSeq++, p === 'C' ? 'Cold' : 'Hot'));

const STAGE_NOTE = {
  Buffing: ['Buffed to 2 mm undertread, RMA 4 texture', 'Buffed, crown radius checked'],
  Skiving: ['2 nail holes skived clean', 'No injuries to skive', '1 shoulder cut skived'],
  Cementing: ['One coat, dried 20 min', 'One coat, dried 25 min'],
  Filling: ['Skives filled with cushion gum', 'Nothing to fill'],
  Building: { Cold: ['Precured tread 220 mm applied, stitched', 'Precured tread 230 mm applied, stitched'], Hot: ['Camelback applied, 14 kg', 'Camelback applied, 15 kg'] },
};
const OPERATORS = ['Biju', 'Shaji', 'Rajan', 'Vinod'];

/** Take a job card from collection up to `upTo` (0 Collected … 7 waiting to cure). */
async function work(jobNo, upTo, { reject, repair } = {}) {
  const req = as('biju');
  const k = Number(jobNo.slice(-2));
  if (upTo < 1) return;
  await advanceJobCard(jobNo, {}, req);
  if (upTo < 2 && !reject) return;
  await saveInspection(jobNo, {
    dot: `${String(10 + (k % 40)).padStart(2, '0')}${21 + (k % 3)}`, timesRetreaded: k % 3, treadLeft: 2 + (k % 3), injuries: reject ? 4 : k % 3,
    checks: { bead: !reject, side: !reject, belt: true, sep: !reject, ply: !repair },
    notes: reject ? 'Sidewall separation found on spreading.' : repair ? 'One through-injury, patch repair needed.' : 'Casing sound.',
    decision: reject ? 'reject' : repair ? 'repair' : 'accept', rejectReason: reject,
  }, req);
  if (reject) return;
  const card = await JobCard.findOne({ jobNo }).lean();
  for (let s = 2; s < upTo; s += 1) {
    const stage = ['Buffing', 'Skiving', 'Cementing', 'Filling', 'Building'][s - 2];
    const notes = stage === 'Building' ? STAGE_NOTE.Building[card.process] : STAGE_NOTE[stage];
    await advanceJobCard(jobNo, { detail: notes[k % notes.length], operator: OPERATORS[(k + s) % OPERATORS.length] }, req);
  }
}

async function order(customerCode, orderedAgo, promisedIn, procs, { by = 'meera', pickup = true, instructions } = {}) {
  const bp = await BusinessPartner.findOne({ code: customerCode }).lean();
  return saveOrder({
    customerCode, orderDate: ago(orderedAgo), promisedDate: addDays(T, promisedIn), collectBy: pickup ? 'pickup' : 'walkin',
    pickupAddress: pickup ? bp.shipTo : undefined, instructions, tyres: tyres(procs),
  }, as(by));
}

async function collect(o, { skip = [], vehicle = 'KL 07 CB 2231', driver = 'Sunil', damage = {} } = {}) {
  const done = await collectOrder(o.orderNo, {
    tyres: o.tyres.map((t) => ({ n: t.n, received: !skip.includes(t.n), damage: damage[t.n] || 'None' })),
    vehicle, driver, receivedBy: 'Biju Thomas',
  }, as('biju'));
  return done.tyres.filter((t) => t.jobCard).map((t) => t.jobCard);
}

/** Move the dates of finished shop-floor work back, so old orders do not look as if done this minute. */
async function age(jobNos, days) {
  const back = (d) => (d ? new Date(d.getTime() - days * 86400000) : d);
  for (const jc of await JobCard.find({ jobNo: { $in: jobNos } })) {
    if (jc.inspection?.at) jc.inspection.at = back(jc.inspection.at);
    jc.stageLog.forEach((s) => { s.at = back(s.at); });
    await jc.save();
  }
}

async function backdateInvoice(docNum, date, termsDays = 15) {
  await Document.updateOne({ docType: 'arInvoice', docNum }, { $set: { postingDate: date, docDate: date, dueDate: addDays(date, termsDays) } });
  await JournalEntry.updateOne({ 'origin.kind': 'doc', 'origin.type': 'arInvoice', 'origin.id': docNum }, { $set: { postingDate: date, dueDate: addDays(date, termsDays) } });
}

async function retreading() {
  const shop = as('biju');
  // three orders that have been through the whole shop
  const a = await order('C10055', 16, -9, 'CCHH', { by: 'anil' });
  const b = await order('C10054', 13, -4, 'CCH', { by: 'anil', pickup: false });
  const c = await order('C10053', 9, 0, 'CCCHH');
  const ja = await collect(a, { vehicle: 'KL 08 AX 9120', driver: 'Manoj' });
  const jb = await collect(b, { vehicle: 'Customer vehicle', driver: 'Customer' });
  const jc = await collect(c, { damage: { 5: 'Sidewall cut' } });
  for (const j of ja) await work(j, 7);
  await work(jb[0], 7); await work(jb[1], 7, { repair: true });
  await work(jb[2], 7, { reject: 'Bead wire exposed, casing not fit to retread' });
  for (const j of jc.slice(0, 4)) await work(j, 7);
  await work(jc[4], 7, { reject: 'Sidewall separation' });

  const cured = [...ja, jb[0], jb[1], ...jc.slice(0, 4)];
  for (const jobNo of cured) {
    const card = await JobCard.findOne({ jobNo }).lean();
    await addToBatch(card.process, jobNo, shop);
  }
  for (const process of ['Cold', 'Hot']) {
    await startBatch(process, shop);
    await finishBatch(process, { force: true }, shop);
  }
  await age([...ja, ...jb], 8);
  await age(jc, 2);
  await CuringBatch.updateMany({ status: 'Done' }, { $set: { startedAt: new Date(Date.now() - 2 * 86400000 - 6 * 3600000), readyAt: new Date(Date.now() - 2 * 86400000 - 30 * 60000), finishedAt: new Date(Date.now() - 2 * 86400000) } });
  await RetreadOrder.updateOne({ orderNo: a.orderNo }, { $set: { 'slip.at': new Date(Date.now() - 15 * 86400000) } });
  await RetreadOrder.updateOne({ orderNo: b.orderNo }, { $set: { 'slip.at': new Date(Date.now() - 12 * 86400000) } });
  await RetreadOrder.updateOne({ orderNo: c.orderNo }, { $set: { 'slip.at': new Date(Date.now() - 8 * 86400000) } });

  // the first two went back to their customers and were invoiced; the third waits on the Deliveries screen
  for (const [o, deliveredAgo, paid] of [[a, 9, true], [b, 4, false]]) {
    const d = await createDelivery({ orderNo: o.orderNo, vehicle: 'KL 07 CB 2231', date: ymd(ago(deliveredAgo)) }, as('meera'));
    await updateDelivery(d.deliveryNo, { loaded: Object.fromEntries(d.tyres.map((t) => [t.jobNo, true])) });
    const { invoice } = await invoiceDelivery(d.deliveryNo, as('priya'));
    await backdateInvoice(invoice.docNum, ago(deliveredAgo));
    if (paid) {
      await pay('incoming', 'priya', invoice, ago(deliveredAgo), { cash: true, remarks: 'Paid by the driver on delivery.' });
    }
  }

  // in the shop now
  const d = await order('C10052', 5, 3, 'CCCCHH', { instructions: 'Two front-axle tyres first, if possible.' });
  const jd = await collect(d);
  await work(jd[0], 7); await work(jd[1], 6); await work(jd[2], 5); await work(jd[3], 4, { repair: true }); await work(jd[4], 3); await work(jd[5], 2);
  const e = await order('C10055', 4, 2, 'CCHH', { by: 'anil' });
  const je = await collect(e, { vehicle: 'KL 08 AX 9120', driver: 'Manoj' });
  await work(je[0], 7); await work(je[1], 7); await work(je[2], 7); await work(je[3], 6);
  for (const jobNo of je.slice(0, 3)) await addToBatch((await JobCard.findOne({ jobNo }).lean()).process, jobNo, shop);
  const f = await order('C10054', 1, 6, 'CHCC', { by: 'anil' });
  const jf = await collect(f, { skip: [4], damage: { 2: 'Nail in tread' } });
  await work(jf[0], 1); await work(jf[1], 1);
  // booked, lorry goes out tomorrow
  await order('C10052', 0, 7, 'CCHC', { instructions: 'Collect from Depot 3 after 4 pm.' });
}

/* --------------------------------------------------------------------- run */

/** The first company: every module with sample documents, posted through the services. */
async function fillFirstCompany(company) {
  await buildCompanyIndexes();
  console.log(`${company.name} (${company.dbName}): branches, warehouses, roles, partners, items, accounts …`);
  await insertMasters();
  await insertPeriods();
  for (const u of await User.find({ 'access.company': company.code })) {
    sessions[u.username] = await sessionOf(u, u.access.find((a) => a.company === company.code), company);
  }

  console.log('Documents: purchasing, sales, payments, stock, production …');
  plan();
  const steps = timeline.map((s, i) => ({ ...s, i })).sort((x, y) => y.n - x.n || x.i - y.i);
  let minute = 0;
  for (const step of steps) {
    const from = new Date();
    await step.run(ago(step.n));
    minute += 11;
    await stamp(from, ago(step.n), minute);
  }

  console.log('Retreading: orders, job cards, curing batches, deliveries, invoices …');
  await retreading();
  await lockOldPeriods();

  const [docs, jes, cards, pending] = await Promise.all([
    Document.countDocuments(), JournalEntry.countDocuments(), JobCard.countDocuments(), Approval.countDocuments({ status: 'pending' }),
  ]);
  console.log(`  ${docs} documents, ${jes} journal entries, ${cards} job cards, ${pending} approvals waiting.`);
}

/** The second company starts empty: its own branches, chart and periods, plus two customers to try it with. */
async function fillSecondCompany(company) {
  await BusinessPartner.insertMany(data.secondCompany.partners);
  await Counter.insertMany(Object.entries(data.secondCompany.counters).map(([_id, seq]) => ({ _id, seq })));
  console.log(`${company.name} (${company.dbName}): starting setup only – ${data.secondCompany.branches.map((b) => b.name).join(', ')}.`);
}

async function main() {
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 8000 });
  const mainDb = mongoose.connection.name;
  const hasData = (await User.estimatedDocumentCount()) > 0 || (await Company.estimatedDocumentCount()) > 0;
  if (hasData && !reset) {
    console.log(`Database "${mainDb}" already has data. Nothing was changed.\nTo empty it and start again: npm run seed:reset`);
    return;
  }
  if (reset) {
    // each company's own database first, then the main one (which may also hold data from before companies)
    for (const c of await Company.find({}).lean()) {
      console.log(`Emptying company database "${c.dbName}" …`);
      await dropCompanyDatabase(c.dbName);
    }
    console.log(`Emptying main database "${mainDb}" …`);
    await mongoose.connection.dropDatabase();
  }
  await Company.createIndexes();
  await User.createIndexes();

  // the first company, with the sample users working in it
  const first = (await Company.create({ ...config.company, state: String(config.company.state || '').replace(/^d+s*[–-]s*/, ''), dbName: dbNameFor(config.company.code), active: true, createdBy: 'seed' })).toObject();
  await dropCompanyDatabase(first.dbName);
  const passwordHash = await bcrypt.hash(config.seedPassword, 10);
  await User.insertMany(data.users.map(({ role, branch, active, ...u }) => ({
    ...u, passwordHash, platformAdmin: u.username === 'admin',
    access: [{ company: first.code, role, branch, active: active !== false }],
  })));
  await runInCompany(first, () => fillFirstCompany(first));

  // the second company: added the way the Companies screen adds one
  const two = data.secondCompany;
  await dropCompanyDatabase(dbNameFor(two.code));
  const admin = await User.findOne({ username: 'admin' });
  const second = await createCompany({ code: two.code, name: two.name, state: two.state, branches: two.branches }, { id: String(admin._id), username: 'seed' });
  for (const [username, role] of Object.entries(two.users)) {
    await User.updateOne({ username, 'access.company': { $ne: second.code } }, { $push: { access: { company: second.code, role, branch: 'All branches', active: true } } });
  }
  await runInCompany(second, () => fillSecondCompany(second));

  console.log('Done.');
  console.log(`Users: ${data.users.filter((u) => u.active !== false).map((u) => u.username).join(', ')} (password: the SEED_PASSWORD in backend/.env).`);
  console.log(`In both companies: admin, ${Object.keys(two.users).filter((u) => u !== 'admin').join(', ')}.`);
}

main()
  .catch((err) => {
    console.error('Seed failed:', err.message);
    if (err.details) console.error(JSON.stringify(err.details));
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
