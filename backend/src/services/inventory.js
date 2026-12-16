import { Approval, Batch, Branch, InventoryDoc, INVENTORY_META, Item, Warehouse } from '../models/index.js';
import { bad, num, qtyText, round2, toDate, today } from '../lib/util.js';
import { nextDocNum } from './numbering.js';
import { audit } from './audit.js';
import { assertAvailable, moveStock } from './stock.js';
import { ACC, assertPeriodOpen, postJournal } from './finance.js';
import { refillIfLow } from './replenish.js';

export const inventoryLabel = (type, docNum) => `${INVENTORY_META[type]?.label || type} ${docNum}`;

/**
 * Goods Receipt (+), Goods Issue (−), Inventory Transfer (from → to) and Inventory Counting
 * (stock is set to what was counted). All post as soon as they are added.
 */
export async function createInventoryDoc(type, input, req) {
  const meta = INVENTORY_META[type];
  if (!meta) throw bad('Unknown inventory document');

  const whCode = String(input.warehouse || '').trim();
  const wh = await Warehouse.findOne({ code: whCode, active: true }).lean();
  if (!wh) throw bad(type === 'transfer' ? 'Choose the warehouse to move from' : 'Choose a warehouse', { field: 'warehouse' });
  let toWh = null;
  if (type === 'transfer') {
    toWh = await Warehouse.findOne({ code: String(input.toWarehouse || '').trim(), active: true }).lean();
    if (!toWh) throw bad('Choose the warehouse to move to', { field: 'toWarehouse' });
    if (toWh.code === wh.code) throw bad('From and To warehouse are the same', { field: 'toWarehouse' });
  }
  if (req.user.branch !== 'All branches' && wh.branch !== req.user.branch) throw bad(`${wh.code} is not a ${req.user.branch} warehouse`);
  const branch = await Branch.findOne({ name: wh.branch }).lean();
  if (!branch) throw bad(`Warehouse ${wh.code} has no branch`);

  const postingDate = toDate(input.postingDate, 'Posting date') || today();
  await assertPeriodOpen(postingDate, 'other');
  if (type === 'goodsIssue' && !String(input.reason || '').trim()) throw bad('Say why the stock is going out', { field: 'reason' });

  const raw = (Array.isArray(input.lines) ? input.lines : []).filter((l) => l && String(l.itemCode || '').trim());
  if (!raw.length) throw bad('Add at least one row');
  const items = new Map((await Item.find({ code: { $in: raw.map((l) => String(l.itemCode).trim()) } })).map((i) => [i.code, i]));

  const rows = {};
  const fail = (n, field, message) => { rows[n] = { ...(rows[n] || {}), [field]: message }; };
  const seen = new Set();
  const lines = raw.map((r, i) => {
    const n = i + 1;
    const code = String(r.itemCode).trim();
    const item = items.get(code);
    if (!item) fail(n, 'itemCode', 'Item not found');
    else if (!item.inventoryItem) fail(n, 'itemCode', 'Not a stock item');
    if (seen.has(code) && type === 'counting') fail(n, 'itemCode', 'Item is on the count twice');
    seen.add(code);
    const base = { itemCode: code, description: item?.name || '', uom: item?.uom || '', unitCost: num(item?.lastCost), batch: r.batch || undefined };
    if (type === 'counting') {
      // a blank is "not counted", never zero: posting it would write the stock off
      const blank = r.countedQty === undefined || r.countedQty === null || String(r.countedQty).trim() === '';
      const counted = blank ? NaN : num(r.countedQty, NaN);
      if (!(counted >= 0)) fail(n, 'countedQty', 'Type the counted quantity');
      const system = item?.stock.find((s) => s.warehouse === wh.code)?.inStock || 0;
      return { ...base, systemQty: system, countedQty: counted, variance: round2(counted - system), qty: Math.abs(round2(counted - system)) };
    }
    const qty = num(r.qty);
    if (!(qty > 0)) fail(n, 'qty', 'Quantity must be above 0');
    if (type === 'goodsReceipt' && r.unitCost !== undefined && r.unitCost !== '') base.unitCost = num(r.unitCost);
    return { ...base, qty };
  });
  if (Object.keys(rows).length) throw bad('Fix the rows marked in red', { rows });

  if (type === 'goodsIssue' || type === 'transfer') {
    await assertAvailable(lines.map((l) => ({ itemCode: l.itemCode, warehouse: wh.code, qty: l.qty })));
  }

  const docNum = await nextDocNum(type, branch.name);
  const label = inventoryLabel(type, docNum);
  const ref = { kind: 'inventory', type, id: docNum };
  const total = round2(lines.reduce((t, l) => t + (type === 'counting' ? l.variance : l.qty) * l.unitCost, 0));
  const doc = await InventoryDoc.create({
    docType: type, docNum, branch: branch.name, postingDate, warehouse: wh.code, toWarehouse: toWh?.code,
    reason: input.reason || undefined, reference: input.reference || undefined, countedBy: input.countedBy || undefined,
    remarks: input.remarks || undefined, lines, total, createdBy: req.user.username,
  });

  // "Approve = Yes" (SAP's GI / GR approval): saved as a draft for an approver, nothing posted yet
  if (input.sendForApproval && (type === 'goodsIssue' || type === 'goodsReceipt')) {
    doc.status = 'draft';
    doc.approval = 'pending';
    await doc.save();
    await Approval.create({
      docType: type, docNum, inventory: true, kind: `${meta.label} draft`, doc: label,
      customer: `Warehouse ${wh.code}${input.reason ? ` · ${input.reason}` : ''}`, amount: total, branch: branch.name,
      template: type === 'goodsIssue' ? 'GI Approval' : 'GR Approval', why: 'Approval was set to Yes on the document.',
      by: req.user.username, byRole: req.user.role,
    });
    await audit(req, 'Draft', label, `Saved as draft and sent for approval: ${lines.map((l) => `${qtyText(l.qty)} ${l.uom} ${l.itemCode}`).join(', ')} ${type === 'goodsReceipt' ? 'into' : 'out of'} ${wh.code}.`, ref, branch.name);
    return doc;
  }
  await postInventoryEffects(doc, req);

  const what = type === 'transfer' ? `${lines.length} item${lines.length > 1 ? 's' : ''} moved ${wh.code} → ${toWh.code}.`
    : type === 'counting' ? `${lines.filter((l) => l.variance).length} of ${lines.length} items differed in ${wh.code}; stock set to the count.`
      : `${lines.map((l) => `${qtyText(l.qty)} ${l.uom} ${l.itemCode}`).join(', ')} ${type === 'goodsReceipt' ? 'into' : 'out of'} ${wh.code}.${input.reason ? ` Reason: ${input.reason}.` : ''}`;
  await audit(req, 'Add', label, what, ref, branch.name);
  return doc;
}

/**
 * What a goods issue / receipt / transfer / count does to stock and the ledger. Runs when it is added,
 * or when an approver approves its draft.
 */
export async function postInventoryEffects(doc, req) {
  const type = doc.docType;
  const meta = INVENTORY_META[type];
  const { lines, postingDate, docNum, total } = doc;
  const wh = { code: doc.warehouse };
  const toWh = doc.toWarehouse ? await Warehouse.findOne({ code: doc.toWarehouse }).lean() : null;
  const branch = { name: doc.branch };
  const label = inventoryLabel(type, docNum);
  const ref = { kind: 'inventory', type, id: docNum };
  const move = (l, warehouse, qty, allowNegative = false) => moveStock({ itemCode: l.itemCode, warehouse, qty, doc: label, ref, postingDate, branch: branch.name, allowNegative });
  for (const l of lines) {
    if (type === 'goodsReceipt') {
      await move(l, wh.code, l.qty);
      if (l.batch) {
        await Batch.findOneAndUpdate(
          { kind: 'batch', number: l.batch, itemCode: l.itemCode },
          { $inc: { qty: l.qty }, $setOnInsert: { itemName: l.description, warehouse: wh.code, receivedDate: postingDate, status: 'Released' } },
          { upsert: true },
        );
      }
    } else if (type === 'goodsIssue') {
      await move(l, wh.code, -l.qty);
    } else if (type === 'transfer') {
      await move(l, wh.code, -l.qty);
      await moveStock({ itemCode: l.itemCode, warehouse: toWh.code, qty: l.qty, doc: label, ref, postingDate, branch: toWh.branch });
    } else if (l.variance) {
      await move(l, wh.code, l.variance, true);
    }
  }

  // value of what moved, against the stock adjustment account (a transfer moves no value)
  if (type !== 'transfer' && total) {
    const value = type === 'goodsIssue' ? -total : total;
    await postJournal({
      postingDate, branch: branch.name, remarks: `${meta.label} - ${wh.code}`,
      origin: { label, kind: 'inventory', type, id: docNum },
      lines: value > 0
        ? [{ account: ACC.inventory, debit: value }, { account: ACC.writeOff, credit: value }]
        : [{ account: ACC.writeOff, debit: -value }, { account: ACC.inventory, credit: -value }],
      createdBy: req.user.username,
    });
  }

  // stock that went out and is now below its minimum is made again, when the item has a Bill of Materials
  if (type === 'goodsIssue' || type === 'transfer') {
    for (const code of new Set(lines.map((l) => l.itemCode))) await refillIfLow(code, wh.code, req);
  }

}
