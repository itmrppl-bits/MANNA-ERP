import { Bom, Document, GLAccount, InventoryDoc, Item, ProductionOrder, Warehouse } from '../models/index.js';
import { bad, notFound, num, qtyText, round2, toDate, today } from '../lib/util.js';
import { nextDocNum } from './numbering.js';
import { audit } from './audit.js';
import { adjustCommitted, adjustOrdered, assertAvailable, moveStock, setLastCost } from './stock.js';
import { ACC, assertPeriodOpen, postJournal } from './finance.js';
import { issueWaitingMaterials, refillIfLow } from './replenish.js';

const label = (n) => `Production Order ${n}`;
const ref = (n) => ({ kind: 'production', id: n });

export async function saveBom(input, req) {
  const parent = await Item.findOne({ code: String(input.itemCode || '').trim() }).lean();
  if (!parent) throw bad('Choose the item this BOM makes', { field: 'itemCode' });
  const raw = (Array.isArray(input.lines) ? input.lines : []).filter((l) => l && String(l.itemCode || '').trim());
  if (!raw.length) throw bad('Add at least one component');
  const items = new Map((await Item.find({ code: { $in: raw.map((l) => String(l.itemCode).trim()) } }).lean()).map((i) => [i.code, i]));
  const rows = {};
  const lines = raw.map((r, i) => {
    const code = String(r.itemCode).trim();
    const type = r.type === 'Resource' ? 'Resource' : 'Item';
    const item = items.get(code);
    const errs = {};
    if (type === 'Item' && !item) errs.itemCode = 'Item not found';
    if (code === parent.code) errs.itemCode = 'A BOM cannot contain its own product';
    const qty = num(r.qty);
    if (!(qty > 0)) errs.qty = 'Quantity must be above 0';
    if (Object.keys(errs).length) rows[i + 1] = errs;
    return {
      type, itemCode: code, description: r.description || item?.name || code, qty, uom: r.uom || item?.uom || '',
      unitCost: r.unitCost !== undefined && r.unitCost !== '' ? num(r.unitCost) : num(item?.lastCost),
      warehouse: type === 'Item' ? (r.warehouse || input.warehouse) : undefined,
      issue: type === 'Resource' ? '–' : (r.issue === 'Manual' ? 'Manual' : 'Backflush'),
    };
  });
  if (Object.keys(rows).length) throw bad('Fix the rows marked in red', { rows });
  const quantity = num(input.quantity, 1);
  if (!(quantity > 0)) throw bad('BOM quantity must be above 0', { field: 'quantity' });

  const existed = await Bom.exists({ itemCode: parent.code });
  const bom = await Bom.findOneAndUpdate(
    { itemCode: parent.code },
    { itemCode: parent.code, itemName: parent.name, type: input.type || 'Production BOM', quantity, uom: parent.uom,
      warehouse: input.warehouse, priceList: input.priceList || 'Last purchase price', distributionRule: input.distributionRule, remarks: input.remarks, lines },
    { upsert: true, new: true, runValidators: true },
  );
  await audit(req, existed ? 'Update' : 'Add', `BOM ${parent.code}`, `${lines.length} components for ${quantity} ${parent.uom} of ${parent.name}.`, { kind: 'bom', id: parent.code });
  return bom;
}

export const bomUnitCost = (bom) => round2(bom.lines.reduce((t, l) => t + l.qty * l.unitCost, 0) / (bom.quantity || 1));

/**
 * Components typed for a special order: [{ itemCode, qty (per unit of product), warehouse }].
 * Returns the stored rows, or throws with the rows marked.
 */
async function typedComponents(raw, plannedQty, productCode, defaultWarehouse) {
  const rowsIn = (Array.isArray(raw) ? raw : []).filter((l) => l && String(l.itemCode || '').trim());
  const items = new Map((await Item.find({ code: { $in: rowsIn.map((l) => String(l.itemCode).trim()) } }).lean()).map((i) => [i.code, i]));
  const whs = new Set((await Warehouse.find({ active: true }).select('code').lean()).map((w) => w.code));
  const rows = {};
  const out = rowsIn.map((r, i) => {
    const code = String(r.itemCode).trim();
    const item = items.get(code);
    const errs = {};
    if (!item) errs.itemCode = 'Item not found';
    else if (!item.inventoryItem) errs.itemCode = 'Not a stock item';
    const qty = num(r.qty);
    if (!(qty > 0)) errs.qty = 'Quantity must be above 0';
    const warehouse = String(r.warehouse || defaultWarehouse || '').trim();
    if (!whs.has(warehouse)) errs.warehouse = 'Choose a warehouse';
    if (code === productCode && warehouse === defaultWarehouse) errs.warehouse = 'Take the product from another warehouse than it goes into';
    if (Object.keys(errs).length) rows[i + 1] = errs;
    return { itemCode: code, description: item?.name || code, uom: item?.uom || '', baseQty: round2(qty), plannedQty: round2(qty * plannedQty), issuedQty: 0, warehouse };
  });
  if (Object.keys(rows).length) throw bad('Fix the component rows marked in red', { rows });
  return out;
}

/**
 * A production order. Standard: the product's Bill of Materials gives the components.
 * Special (as SAP's special production order): no BOM; the components are typed for this order,
 * e.g. a customer's tyre from CUSTIN and the tread rubber, gum and solution it takes.
 */
export async function createProductionOrder(input, req) {
  const kind = input.kind === 'Special' ? 'Special' : 'Standard';
  const code = String(input.itemCode || '').trim();
  const bom = kind === 'Standard' ? await Bom.findOne({ itemCode: code }).lean() : null;
  if (kind === 'Standard' && !bom) throw bad('Choose a product that has a Bill of Materials, or make a special order', { field: 'itemCode' });
  const product = await Item.findOne({ code }).lean();
  if (!product) throw bad('Choose the product to make', { field: 'itemCode' });
  const plannedQty = num(input.plannedQty);
  if (!(plannedQty > 0)) throw bad('Planned quantity must be above 0', { field: 'plannedQty' });
  const whCode = input.warehouse || bom?.warehouse;
  const wh = await Warehouse.findOne({ code: whCode, active: true }).lean();
  if (!wh) throw bad('Choose a warehouse', { field: 'warehouse' });
  if (req.user.branch !== 'All branches' && wh.branch !== req.user.branch) throw bad(`${wh.code} is not a ${req.user.branch} warehouse`, { field: 'warehouse' });
  const orderDate = toDate(input.orderDate, 'Order date') || today();
  const dueDate = toDate(input.dueDate, 'Due date') || orderDate;
  if (dueDate < orderDate) throw bad('Due date cannot be before the order date', { field: 'dueDate' });

  // the sales order it is made for must be a real, live one
  let salesOrder; let customer; let customerName;
  if (input.salesOrder) {
    salesOrder = num(input.salesOrder);
    const so = await Document.findOne({ docType: 'salesOrder', docNum: salesOrder }).select('status bpCode bpName').lean();
    if (!so) throw bad(`Sales Order ${salesOrder} does not exist`, { field: 'salesOrder' });
    if (so.status === 'draft' || so.status === 'cancelled') throw bad(`Sales Order ${salesOrder} is ${so.status === 'draft' ? 'still a draft' : 'cancelled'}`, { field: 'salesOrder' });
    customer = so.bpCode; customerName = so.bpName;
  }

  const components = kind === 'Special'
    ? await typedComponents(input.components, plannedQty, code, wh.code)
    : bom.lines.filter((l) => l.type === 'Item').map((l) => ({
      itemCode: l.itemCode, description: l.description, uom: l.uom,
      baseQty: round2(l.qty / (bom.quantity || 1)), plannedQty: round2(l.qty / (bom.quantity || 1) * plannedQty), issuedQty: 0,
      warehouse: l.warehouse || wh.code,
    }));

  const docNum = await nextDocNum('productionOrder', wh.branch);
  const order = await ProductionOrder.create({
    docNum, branch: wh.branch, kind, itemCode: product.code, itemName: product.name, uom: product.uom || bom?.uom, plannedQty, warehouse: wh.code,
    orderDate, dueDate, salesOrder, customer, customerName, remarks: input.remarks || undefined, components,
    createdBy: req.user.username,
  });
  await audit(req, 'Add', label(docNum), `${kind === 'Special' ? 'Special order: ' : 'Planned '}${qtyText(plannedQty)} ${order.uom} of ${order.itemName}${salesOrder ? ` for Sales Order ${salesOrder}` : ''}${kind === 'Special' ? `, ${components.length} components typed` : ''}.`, ref(docNum), wh.branch);
  return order;
}

/**
 * One special production order per row of a sales order (SAP: a special order per retread line),
 * each starting with the row's item taken from `fromWarehouse` (the customer's tyre in CUSTIN).
 * Materials are then added on each order before it is released.
 */
export async function productionOrdersFromSalesOrder(soNum, input, req) {
  const so = await Document.findOne({ docType: 'salesOrder', docNum: num(soNum) }).lean();
  if (!so) throw notFound(`Sales Order ${soNum}`);
  if (so.status !== 'open') throw bad(`Sales Order ${so.docNum} is ${so.status}`);
  const picked = new Set((Array.isArray(input.lines) ? input.lines : []).map((n) => num(n)));
  const rows = so.lines.map((l, i) => ({ l, n: i + 1 })).filter(({ n }) => !picked.size || picked.has(n));
  if (!rows.length) throw bad('Choose the rows to make');
  const fromWarehouse = String(input.fromWarehouse || '').trim();
  const made = [];
  for (const { l } of rows) {
    const order = await createProductionOrder({
      kind: 'Special', itemCode: l.itemCode, plannedQty: l.qty, warehouse: l.warehouse || input.warehouse, salesOrder: so.docNum,
      orderDate: input.orderDate, dueDate: so.dueDate,
      components: fromWarehouse ? [{ itemCode: l.itemCode, qty: 1, warehouse: fromWarehouse }] : [],
    }, req);
    made.push(order.docNum);
  }
  return made;
}

/** Change the typed components of a special order while it is still planned. */
export async function setComponents(docNum, input, req) {
  const order = await load(docNum);
  if (order.kind !== 'Special') throw bad('Only a special order has typed components; a standard order follows its Bill of Materials');
  if (order.status !== 'Planned') throw bad(`${label(order.docNum)} is ${order.status.toLowerCase()}; components can change only while it is planned`);
  order.components = await typedComponents(input.components, order.plannedQty, order.itemCode, order.warehouse);
  await order.save();
  await audit(req, 'Update', label(order.docNum), `Components set: ${order.components.map((c) => `${qtyText(c.baseQty)} ${c.uom} ${c.itemCode} (${c.warehouse})`).join(', ')} per ${order.uom}.`, ref(order.docNum), order.branch);
  return order;
}

async function load(docNum) {
  const order = await ProductionOrder.findOne({ docNum: num(docNum) });
  if (!order) throw notFound(label(docNum));
  return order;
}

/** Releasing reserves the components and shows the product as on order. */
export async function releaseProductionOrder(docNum, req) {
  const order = await load(docNum);
  if (order.status !== 'Planned') throw bad(`${label(order.docNum)} is ${order.status.toLowerCase()}`);
  for (const c of order.components) await adjustCommitted(c.itemCode, c.warehouse, c.plannedQty);
  await adjustOrdered(order.itemCode, order.warehouse, order.plannedQty);
  order.status = 'Released';
  await order.save();
  await audit(req, 'Update', label(order.docNum), 'Released to the shop floor. Components reserved.', ref(order.docNum), order.branch);
  return order;
}

/** Report finished quantity: components are issued (backflush) and the product is received. */
export async function completeProduction(docNum, input, req) {
  const order = await load(docNum);
  if (order.jobCard) throw bad(`${label(order.docNum)} is retread Job Card ${order.jobCard}'s own order. It closes by itself when the tyre comes out of curing.`);
  if (order.status !== 'Released') throw bad(`${label(order.docNum)} must be released before reporting completion`);
  const qty = num(input.qty);
  if (!(qty > 0)) throw bad('Completed quantity must be above 0', { field: 'qty' });
  const left = round2(order.plannedQty - order.completedQty);
  if (qty > left + 1e-9) throw bad(`Only ${qtyText(left)} ${order.uom} is left on this order`, { field: 'qty' });
  const postingDate = toDate(input.postingDate, 'Date') || today();
  await assertPeriodOpen(postingDate, 'other');

  const needs = order.components.map((c) => ({ c, qty: round2(c.baseQty * qty) }));
  await assertAvailable(needs.map(({ c, qty: q }) => ({ itemCode: c.itemCode, warehouse: c.warehouse, qty: q })));

  const doc = label(order.docNum);
  const anyComponent = needs.some(({ qty: q }) => q > 0);
  const giNum = anyComponent ? await nextDocNum('goodsIssue', order.branch) : undefined;
  const grNum = await nextDocNum('goodsReceipt', order.branch);
  const giLabel = `Goods Issue ${giNum}`;
  const grLabel = `Goods Receipt ${grNum}`;

  // the components out, as one goods issue for this production order (each row from its own warehouse)
  const giLines = [];
  let cost = 0;
  for (const { c, qty: q } of needs) {
    if (!(q > 0)) continue;
    const item = await Item.findOne({ code: c.itemCode }).lean();
    const unitCost = num(item?.lastCost);
    cost += unitCost * q;
    giLines.push({ itemCode: c.itemCode, description: c.description, uom: c.uom, qty: q, unitCost, warehouse: c.warehouse });
    await moveStock({ itemCode: c.itemCode, warehouse: c.warehouse, qty: -q, doc: giLabel, ref: { kind: 'inventory', type: 'goodsIssue', id: giNum }, postingDate, branch: order.branch });
    await adjustCommitted(c.itemCode, c.warehouse, -q);
    c.issuedQty = round2(c.issuedQty + q);
  }
  cost = round2(cost);
  const unit = qty ? round2(cost / qty) : 0;
  if (giNum) await InventoryDoc.create({
    docType: 'goodsIssue', docNum: giNum, branch: order.branch, postingDate, warehouse: giLines[0]?.warehouse || order.warehouse,
    reason: 'Issue for production', reference: doc, baseProduction: order.docNum, lines: giLines, total: cost, createdBy: req.user.username,
  });
  // the product in, as one goods receipt at the cost of what went into it
  await moveStock({ itemCode: order.itemCode, warehouse: order.warehouse, qty, doc: grLabel, ref: { kind: 'inventory', type: 'goodsReceipt', id: grNum }, postingDate, branch: order.branch });
  await InventoryDoc.create({
    docType: 'goodsReceipt', docNum: grNum, branch: order.branch, postingDate, warehouse: order.warehouse,
    reason: 'Receipt from production', reference: doc, baseProduction: order.docNum,
    lines: [{ itemCode: order.itemCode, description: order.itemName, uom: order.uom, qty, unitCost: unit }], total: cost, createdBy: req.user.username,
  });
  await adjustOrdered(order.itemCode, order.warehouse, -qty);
  if (cost > 0) {
    await setLastCost(order.itemCode, unit);
    // materials into work in progress, and out of it into the finished product
    // (a company set up before this account existed gets it on its first completion)
    await GLAccount.updateOne({ code: ACC.wip }, { $setOnInsert: { code: ACC.wip, name: 'Work in progress (production)', level: 2, type: 'Active', balance: 0 } }, { upsert: true });
    if (giNum) await postJournal({ postingDate, branch: order.branch, remarks: `${giLabel} - issue for ${doc}`, origin: { label: giLabel, kind: 'inventory', type: 'goodsIssue', id: giNum },
      lines: [{ account: ACC.wip, debit: cost }, { account: ACC.inventory, credit: cost }], createdBy: req.user.username });
    await postJournal({ postingDate, branch: order.branch, remarks: `${grLabel} - receipt from ${doc}`, origin: { label: grLabel, kind: 'inventory', type: 'goodsReceipt', id: grNum },
      lines: [{ account: ACC.inventory, debit: cost }, { account: ACC.wip, credit: cost }], createdBy: req.user.username });
  }
  order.completedQty = round2(order.completedQty + qty);
  order.postings.push({ qty, postingDate, goodsIssue: giNum, goodsReceipt: grNum, cost });
  await order.save();
  // the product is in: job cards waiting for it get their material; components now below minimum are made again
  await issueWaitingMaterials(order.itemCode, order.warehouse, req);
  for (const { c, qty: q } of needs) if (q > 0) await refillIfLow(c.itemCode, c.warehouse, req);
  await audit(req, 'Update', doc, `Completed ${qtyText(qty)} ${order.uom} (${qtyText(order.completedQty)} of ${qtyText(order.plannedQty)}). ${giNum ? `${giLabel} issued the components, ` : ''}${grLabel} received the product.`, ref(order.docNum), order.branch);
  return order;
}

/** Close (done) or cancel (nothing made): what is still reserved is released. */
export async function endProductionOrder(docNum, how, req) {
  const order = await load(docNum);
  if (order.jobCard && order.status === 'Released') throw bad(`${label(order.docNum)} belongs to retread Job Card ${order.jobCard}. It closes when the tyre is cured and is cancelled if the tyre is rejected.`);
  if (order.status === 'Closed' || order.status === 'Cancelled') throw bad(`${label(order.docNum)} is already ${order.status.toLowerCase()}`);
  if (how === 'cancel' && order.completedQty > 0) throw bad('Some quantity is already completed. Close the order instead.');
  if (order.status === 'Released') {
    for (const c of order.components) await adjustCommitted(c.itemCode, c.warehouse, -Math.max(0, c.plannedQty - c.issuedQty));
    await adjustOrdered(order.itemCode, order.warehouse, -Math.max(0, order.plannedQty - order.completedQty));
  }
  order.status = how === 'cancel' ? 'Cancelled' : 'Closed';
  await order.save();
  await audit(req, how === 'cancel' ? 'Cancel' : 'Close', label(order.docNum), how === 'cancel' ? 'Cancelled before anything was made.' : `Closed at ${qtyText(order.completedQty)} of ${qtyText(order.plannedQty)} ${order.uom}.`, ref(order.docNum), order.branch);
  return order;
}

/* ---------------------------------------------------------- retread tyres */

/**
 * A retread tyre's own special Production Order (SAP: one per retread line), opened at collection and
 * released at once. Its components are the material booked on the Job Card, already issued; it is
 * closed when the tyre comes out of curing and cancelled if the tyre is rejected at inspection.
 */
export async function retreadProductionOrder({ jobNo, itemCode, warehouse, branch, salesOrder, customer, customerName, size, promisedDate }, req) {
  const product = await Item.findOne({ code: itemCode }).lean();
  if (!product) throw bad(`Item ${itemCode} not found for the production order of ${jobNo}`);
  const docNum = await nextDocNum('productionOrder', branch);
  const order = await ProductionOrder.create({
    docNum, branch, kind: 'Special', itemCode, itemName: product.name, uom: product.uom, plannedQty: 1, warehouse,
    status: 'Released', orderDate: today(), dueDate: promisedDate && new Date(promisedDate) > today() ? promisedDate : today(),
    salesOrder, customer, customerName, jobCard: jobNo, remarks: `Retread of ${size || 'tyre'}, Job Card ${jobNo}.`, components: [],
    createdBy: req.user.username,
  });
  await audit(req, 'Add', label(docNum), `Special order for Job Card ${jobNo}${salesOrder ? `, Sales Order ${salesOrder}` : ''}. Released.`, ref(docNum), branch);
  return order;
}

/** Material issued on a Job Card goes on its production order as issued components. */
export async function addIssuedToProduction(docNum, gi) {
  if (!docNum || !gi) return;
  const order = await ProductionOrder.findOne({ docNum });
  if (!order || order.status !== 'Released') return;
  for (const l of gi.lines) {
    order.components.push({ itemCode: l.itemCode, description: l.description, uom: l.uom, baseQty: l.qty, plannedQty: l.qty, issuedQty: l.qty, warehouse: gi.warehouse });
  }
  await order.save();
  await InventoryDoc.updateOne({ docType: 'goodsIssue', docNum: gi.docNum }, { $set: { baseProduction: docNum, reason: 'Issue for production' } });
}

/** The tyre is cured (done) or rejected: its production order is closed or cancelled. */
export async function finishRetreadProduction(docNum, how, req) {
  if (!docNum) return;
  const order = await ProductionOrder.findOne({ docNum });
  if (!order || order.status !== 'Released') return;
  if (how === 'done') {
    const gis = await InventoryDoc.find({ docType: 'goodsIssue', baseProduction: docNum }).select('docNum total').lean();
    order.completedQty = order.plannedQty;
    order.postings.push({ qty: order.plannedQty, postingDate: today(), goodsIssue: gis[0]?.docNum, cost: round2(gis.reduce((t, g) => t + (g.total || 0), 0)) });
    order.status = 'Closed';
  } else {
    order.status = 'Cancelled';
  }
  await order.save();
  await audit(req, 'Update', label(docNum), how === 'done' ? `Job Card ${order.jobCard} cured. Closed.` : `Job Card ${order.jobCard} rejected at inspection. Cancelled.`, ref(docNum), order.branch);
}
