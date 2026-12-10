import { Item, StockMove } from '../models/index.js';
import { bad, qtyText } from '../lib/util.js';

function row(item, warehouse) {
  let r = item.stock.find((s) => s.warehouse === warehouse);
  if (!r) {
    item.stock.push({ warehouse, inStock: 0, committed: 0, ordered: 0, reorderAt: 0 });
    r = item.stock[item.stock.length - 1];
  }
  return r;
}

/**
 * Check that every outgoing quantity is in stock before anything is written.
 * wants: [{ itemCode, warehouse, qty }] – quantities going OUT.
 */
export async function assertAvailable(wants) {
  const need = new Map();
  for (const w of wants) {
    if (!w.qty || w.qty <= 0) continue;
    const k = `${w.itemCode}\u0000${w.warehouse}`;
    need.set(k, (need.get(k) || 0) + w.qty);
  }
  if (!need.size) return;
  const codes = [...new Set(wants.map((w) => w.itemCode))];
  const items = await Item.find({ code: { $in: codes } }).lean();
  const byCode = new Map(items.map((i) => [i.code, i]));
  for (const [k, qty] of need) {
    const [code, wh] = k.split('\u0000');
    const item = byCode.get(code);
    if (!item || !item.inventoryItem) continue;
    const have = item.stock.find((s) => s.warehouse === wh)?.inStock || 0;
    if (have < qty) {
      throw bad(`Not enough stock of ${code} in ${wh}: ${qtyText(have)} ${item.uom} in stock, ${qtyText(qty)} needed.`);
    }
  }
}

/**
 * Move stock in (+qty) or out (−qty) of one warehouse and write the warehouse journal row.
 * Service items (inventoryItem false) are skipped.
 */
export async function moveStock({ itemCode, warehouse, qty, doc, ref, postingDate, branch, allowNegative = false }) {
  if (!qty) return null;
  const item = await Item.findOne({ code: itemCode });
  if (!item || !item.inventoryItem) return null;
  if (!warehouse) throw bad(`Item ${itemCode} needs a warehouse`);
  const r = row(item, warehouse);
  const after = r.inStock + qty;
  if (after < 0 && !allowNegative) {
    throw bad(`Not enough stock of ${itemCode} in ${warehouse}: ${qtyText(r.inStock)} ${item.uom} in stock, ${qtyText(-qty)} needed.`);
  }
  r.inStock = after;
  await item.save();
  await StockMove.create({
    at: new Date(), postingDate, itemCode, itemName: item.name, warehouse,
    qtyIn: qty > 0 ? qty : 0, qtyOut: qty < 0 ? -qty : 0, balance: after, doc, ref, branch,
  });
  return after;
}

/** Committed (to customers) and ordered (from vendors) never go below zero. */
export async function adjustPlanned(itemCode, warehouse, field, delta) {
  if (!delta) return;
  const item = await Item.findOne({ code: itemCode });
  if (!item || !item.inventoryItem || !warehouse) return;
  const r = row(item, warehouse);
  r[field] = Math.max(0, (r[field] || 0) + delta);
  await item.save();
}

export const adjustCommitted = (itemCode, warehouse, delta) => adjustPlanned(itemCode, warehouse, 'committed', delta);
export const adjustOrdered = (itemCode, warehouse, delta) => adjustPlanned(itemCode, warehouse, 'ordered', delta);

export async function setLastCost(itemCode, cost) {
  if (!(cost > 0)) return;
  await Item.updateOne({ code: itemCode }, { $set: { lastCost: cost } });
}
