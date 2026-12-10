import { Bom, Document, Item, ProductionOrder, Warehouse } from '../models/index.js';
import { bad, notFound, num, qtyText, round2, toDate, today } from '../lib/util.js';
import { nextDocNum } from './numbering.js';
import { audit } from './audit.js';
import { adjustCommitted, adjustOrdered, assertAvailable, moveStock, setLastCost } from './stock.js';
import { assertPeriodOpen } from './finance.js';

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

export async function createProductionOrder(input, req) {
  const bom = await Bom.findOne({ itemCode: String(input.itemCode || '').trim() }).lean();
  if (!bom) throw bad('Choose a product that has a Bill of Materials', { field: 'itemCode' });
  const plannedQty = num(input.plannedQty);
  if (!(plannedQty > 0)) throw bad('Planned quantity must be above 0', { field: 'plannedQty' });
  const whCode = input.warehouse || bom.warehouse;
  const wh = await Warehouse.findOne({ code: whCode, active: true }).lean();
  if (!wh) throw bad('Choose a warehouse', { field: 'warehouse' });
  if (req.user.branch !== 'All branches' && wh.branch !== req.user.branch) throw bad(`${wh.code} is not a ${req.user.branch} warehouse`, { field: 'warehouse' });
  const orderDate = toDate(input.orderDate, 'Order date') || today();
  const dueDate = toDate(input.dueDate, 'Due date') || orderDate;
  if (dueDate < orderDate) throw bad('Due date cannot be before the order date', { field: 'dueDate' });

  // the sales order it is made for must be a real, live one
  let salesOrder;
  if (input.salesOrder) {
    salesOrder = num(input.salesOrder);
    const so = await Document.findOne({ docType: 'salesOrder', docNum: salesOrder }).select('status').lean();
    if (!so) throw bad(`Sales Order ${salesOrder} does not exist`, { field: 'salesOrder' });
    if (so.status === 'draft' || so.status === 'cancelled') throw bad(`Sales Order ${salesOrder} is ${so.status === 'draft' ? 'still a draft' : 'cancelled'}`, { field: 'salesOrder' });
  }

  const docNum = await nextDocNum('productionOrder', wh.branch);
  const order = await ProductionOrder.create({
    docNum, branch: wh.branch, itemCode: bom.itemCode, itemName: bom.itemName, uom: bom.uom, plannedQty, warehouse: wh.code,
    orderDate, dueDate, salesOrder, remarks: input.remarks || undefined,
    components: bom.lines.filter((l) => l.type === 'Item').map((l) => ({
      itemCode: l.itemCode, description: l.description, uom: l.uom,
      baseQty: round2(l.qty / (bom.quantity || 1)), plannedQty: round2(l.qty / (bom.quantity || 1) * plannedQty), issuedQty: 0,
      warehouse: l.warehouse || wh.code,
    })),
    createdBy: req.user.username,
  });
  await audit(req, 'Add', label(docNum), `Planned ${qtyText(plannedQty)} ${bom.uom} of ${bom.itemName}${salesOrder ? ` for Sales Order ${salesOrder}` : ''}.`, ref(docNum), wh.branch);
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
  let cost = 0;
  for (const { c, qty: q } of needs) {
    const item = await Item.findOne({ code: c.itemCode }).lean();
    cost += (item?.lastCost || 0) * q;
    await moveStock({ itemCode: c.itemCode, warehouse: c.warehouse, qty: -q, doc, ref: ref(order.docNum), postingDate, branch: order.branch });
    await adjustCommitted(c.itemCode, c.warehouse, -q);
    c.issuedQty = round2(c.issuedQty + q);
  }
  await moveStock({ itemCode: order.itemCode, warehouse: order.warehouse, qty, doc, ref: ref(order.docNum), postingDate, branch: order.branch });
  await adjustOrdered(order.itemCode, order.warehouse, -qty);
  if (cost > 0) await setLastCost(order.itemCode, round2(cost / qty));
  order.completedQty = round2(order.completedQty + qty);
  await order.save();
  await audit(req, 'Update', doc, `Completed ${qtyText(qty)} ${order.uom} (${qtyText(order.completedQty)} of ${qtyText(order.plannedQty)}). Components issued.`, ref(order.docNum), order.branch);
  return order;
}

/** Close (done) or cancel (nothing made): what is still reserved is released. */
export async function endProductionOrder(docNum, how, req) {
  const order = await load(docNum);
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
