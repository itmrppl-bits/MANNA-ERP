import { Bom, Document, Item, JobCard, ProductionOrder, Warehouse } from '../models/index.js';
import { num, qtyText } from '../lib/util.js';
import { audit } from './audit.js';
import { addIssuedToProduction, createProductionOrder, releaseProductionOrder } from './production.js';
import { createInventoryDoc } from './inventory.js';
import { createDocument } from './documents.js';

/**
 * Make-to-stock for materials that have a Bill of Materials:
 * - a goods issue that finds too little stock starts a Production Order for the shortfall,
 *   and the issue waits on it (see the job card's "waiting" materials);
 * - any goods issue that leaves stock below the item's minimum (reorder level) starts a
 *   Production Order to fill it up again.
 * Only one open order per item and warehouse is kept; it is created Released, so it runs at once.
 */

const ref = (n) => ({ kind: 'production', id: n });

export const stockOf = (item, warehouse) => item?.stock?.find((s) => s.warehouse === warehouse) || { inStock: 0, reorderAt: 0 };

export async function hasBom(itemCode) {
  return !!(await Bom.exists({ itemCode }));
}

/** The open (planned or released) production order making this item into this warehouse, with something left to make. */
export async function openProductionFor(itemCode, warehouse) {
  const orders = await ProductionOrder.find({ itemCode, warehouse, status: { $in: ['Planned', 'Released'] } }).sort({ docNum: 1 });
  return orders.find((o) => o.completedQty < o.plannedQty) || null;
}

/** Start (create and release) a production order for `qty` of the item into the warehouse. */
export async function startProduction(itemCode, warehouse, qty, why, req) {
  const order = await createProductionOrder({ itemCode, warehouse, plannedQty: Math.ceil(qty * 100) / 100, remarks: why }, req);
  await releaseProductionOrder(order.docNum, req);
  await audit(req, 'Add', `Production Order ${order.docNum}`, `Started by the system: ${why}`, ref(order.docNum), order.branch);
  return order;
}

/** After stock went out: below the minimum, and the item can be made here → make enough to be at twice the minimum. */
export async function refillIfLow(itemCode, warehouse, req) {
  try {
    const item = await Item.findOne({ code: itemCode }).lean();
    if (!item?.inventoryItem) return null;
    const s = stockOf(item, warehouse);
    if (!(s.reorderAt > 0) || s.inStock >= s.reorderAt) return null;
    if (!(await hasBom(itemCode))) return await requestPurchase(item, warehouse, s, req);
    if (await openProductionFor(itemCode, warehouse)) return null;
    const qty = Math.max(s.reorderAt * 2 - s.inStock, s.reorderAt);
    return await startProduction(itemCode, warehouse, qty,
      `${item.name} in ${warehouse} is ${qtyText(s.inStock)} ${item.uom}, below the minimum of ${qtyText(s.reorderAt)}.`, req);
  } catch (e) {
    // a refill that cannot start (no BOM components, a locked period…) never stops the issue that triggered it
    console.warn(`refill ${itemCode} ${warehouse}: ${e.message}`);
    return null;
  }
}

/** After a production order received product: issue the job card materials that were waiting for it. */
export async function issueWaitingMaterials(itemCode, warehouse, req) {
  const cards = await JobCard.find({ materials: { $elemMatch: { itemCode, warehouse, status: 'waiting' } } }).sort({ createdAt: 1 });
  const done = [];
  for (const jc of cards) {
    for (const m of jc.materials) {
      if (m.itemCode !== itemCode || m.warehouse !== warehouse || m.status !== 'waiting') continue;
      const item = await Item.findOne({ code: itemCode }).lean();
      if (stockOf(item, warehouse).inStock < num(m.qty)) return done;
      const gi = await createInventoryDoc('goodsIssue', {
        warehouse, reason: `Material for retread Job Card ${jc.jobNo}`, reference: jc.jobNo,
        remarks: `Was waiting for Production Order ${m.productionOrder}`, lines: [{ itemCode, qty: m.qty }],
      }, req);
      m.status = 'issued';
      m.goodsIssue = gi.docNum;
      await addIssuedToProduction(jc.productionOrder, gi);
      m.at = new Date();
      jc.markModified('materials');
      await jc.save();
      await audit(req, 'Update', `Job Card ${jc.jobNo}`, `${qtyText(m.qty)} ${m.uom || ''} ${itemCode} issued on Goods Issue ${gi.docNum} after Production Order ${m.productionOrder}.`.replace(/  +/g, ' '), { kind: 'rt-job', id: jc.jobNo }, jc.branch);
      done.push({ jobNo: jc.jobNo, goodsIssue: gi.docNum });
    }
  }
  return done;
}

/**
 * A bought material below its minimum: a Purchase Request to its usual vendor for enough to be at twice
 * the minimum, unless a request or purchase order for it into this warehouse is still open.
 */
export async function requestPurchase(item, warehouse, s, req) {
  if (!item.purchaseItem || !item.preferredVendor) return null;
  const open = await Document.exists({
    docType: { $in: ['purchaseRequest', 'purchaseOrder'] }, status: { $in: ['open', 'draft'] },
    lines: { $elemMatch: { itemCode: item.code, warehouse, openQty: { $gt: 0 } } },
  });
  if (open) return null;
  const wh = await Warehouse.findOne({ code: warehouse }).lean();
  const qty = Math.ceil(Math.max(s.reorderAt * 2 - s.inStock, s.reorderAt));
  const due = new Date(); due.setDate(due.getDate() + 3);
  return createDocument('purchaseRequest', {
    bpCode: item.preferredVendor, branch: wh?.branch, dueDate: due,
    remarks: `${item.name} in ${warehouse} is ${qtyText(s.inStock)} ${item.uom}, below the minimum of ${qtyText(s.reorderAt)}. Made by the system.`,
    lines: [{ itemCode: item.code, qty, warehouse, price: num(item.lastCost) }],
  }, req, { skipApproval: true });
}
