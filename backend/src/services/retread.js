import {
  BusinessPartner, CuringBatch, Document, InventoryDoc, Item, JobCard, Warehouse, RetreadDelivery, RetreadOrder,
  RT_BATCH_SIZE, RT_CYCLE_MINUTES, RT_PROCESSES, RT_STAGE, RT_STAGES,
} from '../models/index.js';
import { bad, notFound, num, qtyText, toDate, today } from '../lib/util.js';
import { nextSlip } from './numbering.js';
import { audit } from './audit.js';
import { copyDraft, createDocument, leadBecomesCustomer } from './documents.js';
import { createInventoryDoc } from './inventory.js';
import { hasBom, openProductionFor, startProduction, stockOf } from './replenish.js';
import { assertAvailable } from './stock.js';
import { addIssuedToProduction, finishRetreadProduction, retreadProductionOrder } from './production.js';

/** the customer code an own-stock order carries */
export const OWN_STOCK = 'OWN-STOCK';

export const SERVICE_ITEM = { Cold: 'SRV-RT-COLD', Hot: 'SRV-RT-HOT' };
const FALLBACK_RATE = { Cold: 4200, Hot: 3400 };
const ref = (kind, id) => ({ kind: `rt-${kind}`, id });

/** Rate per tyre for a customer, from the retread service items and the customer's price list. */
export async function retreadRates(customerCode) {
  const bp = customerCode ? await BusinessPartner.findOne({ code: customerCode }).lean() : null;
  const items = await Item.find({ code: { $in: Object.values(SERVICE_ITEM) } }).lean();
  const out = {};
  for (const p of RT_PROCESSES) {
    const item = items.find((i) => i.code === SERVICE_ITEM[p]);
    const price = num(item?.prices?.[bp?.priceList]) || num(Object.values(item?.prices || {})[0]);
    out[p] = price || FALLBACK_RATE[p];
  }
  return out;
}

/* ------------------------------------------------------------ order form */

export async function saveOrder(input, req, orderNo) {
  const linked = orderNo ? await RetreadOrder.findOne({ orderNo }).select('salesOrder customerCode forStock driver').lean() : null;
  if (linked?.salesOrder) input = { ...input, customerCode: linked.customerCode, forStock: false };
  const forStock = !!input.forStock;
  let bp;
  let stock = {};
  if (forStock) {
    const item = await Item.findOne({ code: String(input.stockItem || '').trim() }).lean();
    if (!item) throw bad('Choose the retreaded tyre item the tyres go into stock as', { field: 'stockItem' });
    if (!item.inventoryItem) throw bad(`${item.code} is not a stock item`, { field: 'stockItem' });
    const wh = await Warehouse.findOne({ code: String(input.stockWarehouse || '').trim(), active: true }).lean();
    if (!wh) throw bad('Choose the warehouse the tyres go into', { field: 'stockWarehouse' });
    bp = { code: OWN_STOCK, name: 'Own stock', active: true, branch: wh.branch };
    stock = { stockItem: item.code, stockWarehouse: wh.code };
  } else {
    bp = await BusinessPartner.findOne({ code: String(input.customerCode || '').trim(), type: { $in: ['customer', 'lead'] } }).lean();
    if (!bp) throw bad('Choose a customer', { field: 'customerCode' });
    if (!bp.active) throw bad(`${bp.code} – ${bp.name} is switched off`, { field: 'customerCode' });
  }
  const orderDate = toDate(input.orderDate, 'Order date') || today();
  const promisedDate = toDate(input.promisedDate, 'Promised delivery') || orderDate;
  if (promisedDate < orderDate) throw bad('Promised delivery cannot be before the order date', { field: 'promisedDate' });
  const collectBy = forStock || input.collectBy === 'walkin' ? 'walkin' : 'pickup';
  if (collectBy === 'pickup' && !String(input.pickupAddress || '').trim()) throw bad('Type the pick-up address', { field: 'pickupAddress' });

  // a driver counts every tyre taken, even one whose size he could not read; the office fills it in at collection
  const fromDriver = !!(input.driver?.name || linked?.driver?.name);
  const typed = (t) => t && ['size', 'brand', 'serial', 'damage'].some((k) => String(t[k] || '').trim());
  const raw = (Array.isArray(input.tyres) ? input.tyres : []).filter((t) => (fromDriver ? typed(t) : t && String(t.size || '').trim()));
  if (!raw.length) throw bad(fromDriver ? 'Add at least one tyre' : 'Add at least one tyre with its size');
  const rates = forStock ? { Cold: 0, Hot: 0 } : await retreadRates(bp.code);
  const tyres = raw.map((t, i) => {
    const process = t.process === 'Hot' ? 'Hot' : 'Cold';
    return {
      n: i + 1, size: String(t.size || '').trim(), brand: String(t.brand || '').trim(), serial: String(t.serial || '').trim(),
      pattern: String(t.pattern || '').trim(), process, rate: rates[process], received: false,
      damage: String(t.damage || '').trim() || undefined,
    };
  });

  const fields = {
    branch: req.user.branch !== 'All branches' ? req.user.branch : (input.branch || bp.branch),
    forStock, ...stock,
    customerCode: bp.code, customerName: bp.name, phone: forStock ? undefined : input.phone || bp.phone, orderDate, promisedDate, collectBy,
    pickupAddress: collectBy === 'pickup' ? String(input.pickupAddress).trim() : undefined,
    instructions: input.instructions || undefined, tyres,
    ...(input.driver?.name ? { driver: { name: String(input.driver.name).trim(), vehicle: String(input.driver.vehicle || '').trim() || undefined } } : {}),
  };

  if (orderNo) {
    const order = await RetreadOrder.findOne({ orderNo });
    if (!order) throw notFound(`Order ${orderNo}`);
    if (order.status !== 'Planned' && order.status !== 'Draft') throw bad(`Order ${orderNo} is already collected and cannot be changed`);
    if (order.salesOrder) {
      // the tyres, their process and price come from the Sales Order; only the tyre details change here
      if (tyres.length !== order.tyres.length) throw bad(`This order is from Sales Order ${order.salesOrder}: it has ${order.tyres.length} tyres. Change the number of tyres on the Sales Order.`);
      tyres.forEach((t, i) => { const was = order.tyres[i]; Object.assign(t, { process: was.process, rate: was.rate, so: was.so, soLine: was.soLine }); });
      Object.assign(fields, { customerCode: order.customerCode, customerName: order.customerName });
    }
    // damage the driver noted stays with its tyre when the office edits the order
    tyres.forEach((t, i) => { if (!t.damage && order.tyres[i]?.damage && order.tyres[i].size === t.size) t.damage = order.tyres[i].damage; });
    Object.assign(order, fields, { status: 'Planned' });
    await order.save();
    await audit(req, 'Update', `Retread Order ${orderNo}`, `${tyres.length} tyres for ${bp.name}.`, ref('order', orderNo), order.branch);
    return order;
  }
  const no = await nextSlip('RO');
  const order = await RetreadOrder.create({ orderNo: no, status: 'Planned', ...fields, createdBy: req.user.username });
  if (bp.type === 'lead') await leadBecomesCustomer(bp.code, `Retread Order ${no}`, req);
  const cold = tyres.filter((t) => t.process === 'Cold').length;
  await audit(req, 'Add', `Retread Order ${no}`, `${tyres.length} tyres for ${bp.name} (${cold} cold, ${tyres.length - cold} hot).`, ref('order', no), order.branch);
  return order;
}

export async function cancelOrder(orderNo, req) {
  const order = await RetreadOrder.findOne({ orderNo });
  if (!order) throw notFound(`Order ${orderNo}`);
  if (order.status !== 'Planned' && order.status !== 'Draft') throw bad('Tyres are already collected; the order cannot be cancelled');
  order.status = 'Cancelled';
  await order.save();
  await audit(req, 'Cancel', `Retread Order ${orderNo}`, 'Cancelled before collection.', ref('order', orderNo), order.branch);
  return order;
}

/* ------------------------------------------------- the sales order side */

const RT_ITEMS = Object.values(SERVICE_ITEM);

/** Retread rows of a Sales Order and how many tyres of each are not on a retread order yet. */
export async function salesOrderRetreadState(docNum) {
  const so = await Document.findOne({ docType: 'salesOrder', docNum: num(docNum) }).lean();
  if (!so) return null;
  const orders = await RetreadOrder.find({ $or: [{ salesOrder: so.docNum }, { 'tyres.so': so.docNum }], status: { $ne: 'Cancelled' } }).select('orderNo status salesOrder tyres.so tyres.soLine').lean();
  const rows = so.lines.filter((l) => RT_ITEMS.includes(l.itemCode)).map((l) => {
    const onOrders = orders.reduce((t, o) => t + o.tyres.filter((x) => (x.so || o.salesOrder) === so.docNum && x.soLine === l.lineNum).length, 0);
    return { lineNum: l.lineNum, itemCode: l.itemCode, description: l.description, freeText: l.freeText, qty: l.qty, toMake: Math.max(0, Math.round(l.qty) - onOrders) };
  });
  return { so, rows, orders: orders.map((o) => ({ orderNo: o.orderNo, status: o.status })) };
}

/* ------------------------------------------------------------ collection */

/** The branch's production floor store (where retread production orders run), else its main store. */
async function productionStore(order) {
  if (order.forStock && order.stockWarehouse) return order.stockWarehouse;
  const stores = await Warehouse.find({ active: true, branch: order.branch }).select('code').lean();
  const pick = (r) => stores.find((w) => r.test(w.code))?.code;
  return pick(/PROD/i) || pick(/MAIN/i) || stores[0]?.code;
}

/**
 * Order Form → Sales Order, made when the tyres are collected (the count is then known).
 * One row per process, size and rate; each tyre remembers its Sales Order and row, and the
 * invoice is later copied from it. Orders made from a Sales Order, and own-stock orders, need none.
 */
async function salesOrderAtCollection(order, arriving, req) {
  const need = arriving.filter((t) => !t.soLine);
  if (order.forStock || !need.length) return null;
  const groups = [];
  for (const t of need) {
    const g = groups.find((x) => x.process === t.process && x.size === t.size && x.rate === t.rate);
    if (g) g.tyres.push(t); else groups.push({ process: t.process, size: t.size, rate: t.rate, tyres: [t] });
  }
  const so = await createDocument('salesOrder', {
    bpCode: order.customerCode, branch: order.branch, postingDate: today(),
    dueDate: order.promisedDate && new Date(order.promisedDate) > today() ? order.promisedDate : today(),
    remarks: `Retread Order ${order.orderNo}, collection ${order.slip?.no || ''}.`.replace(' .', '.'),
    source: 'retread', sourceRef: { orderNo: order.orderNo, collectionNo: order.slip?.no },
    lines: groups.map((g) => ({ itemCode: SERVICE_ITEM[g.process], qty: g.tyres.length, price: g.rate, freeText: g.size })),
  }, req);
  groups.forEach((g, i) => { for (const t of g.tyres) { t.so = so.docNum; t.soLine = so.lines[i].lineNum; } });
  if (!order.salesOrder) order.salesOrder = so.docNum;
  return so;
}


/** Tick the tyres that came in. Each received tyre gets its own Job Card and waits for inspection. */
export async function collectOrder(orderNo, input, req) {
  const order = await RetreadOrder.findOne({ orderNo });
  if (!order) throw notFound(`Order ${orderNo}`);
  if (!['Planned', 'Collected', 'In production'].includes(order.status)) throw bad(`Order ${orderNo} is ${order.status.toLowerCase()}`);
  const ticks = new Map((Array.isArray(input.tyres) ? input.tyres : []).map((t) => [num(t.n), t]));

  if (!order.slip?.no) {
    order.slip = {
      no: await nextSlip('CL'), at: new Date(),
      from: input.from || order.pickupAddress || 'Brought in by customer',
      vehicle: input.vehicle || undefined, driver: input.driver || undefined,
      receivedBy: input.receivedBy || req.user.name,
    };
  }
  // tyres coming in now: their serials first, then the Sales Order they are charged on (made here, at collection)
  for (const t of order.tyres) {
    const tick = ticks.get(t.n);
    if (tick && !t.jobCard) {
      // the office fills in what the driver left out
      if (tick.serial) t.serial = String(tick.serial).trim();
      for (const k of ['size', 'brand', 'pattern']) if (tick[k] !== undefined && String(tick[k]).trim()) t[k] = String(tick[k]).trim();
    }
    if (tick?.received && !t.jobCard && !String(t.size || '').trim()) throw bad(`Tyre ${t.n}: type the tyre size before receiving it`);
    if (tick?.received && !t.jobCard && !t.serial) throw bad(`Tyre ${t.n}: type the serial number before receiving it`);
  }
  const arriving = order.tyres.filter((t) => ticks.get(t.n)?.received && !t.jobCard);
  const so = await salesOrderAtCollection(order, arriving, req);

  let made = 0;
  for (const t of order.tyres) {
    const tick = ticks.get(t.n);
    if (!tick) continue;
    if (tick.damage !== undefined) t.damage = String(tick.damage || '').trim() || 'None';
    if (!t.jobCard && tick.serial) t.serial = String(tick.serial).trim();
    if (tick.received && !t.jobCard) {
      if (!t.serial) throw bad(`Tyre ${t.n}: type the serial number before receiving it`);
      const jobNo = await nextSlip('JC');
      // each tyre is made on its own special Production Order (SAP), on the Sales Order it is charged on
      const po = await retreadProductionOrder({
        jobNo, itemCode: order.forStock ? order.stockItem : SERVICE_ITEM[t.process], warehouse: await productionStore(order),
        branch: order.branch, salesOrder: t.so || order.salesOrder, customer: order.forStock ? undefined : order.customerCode,
        customerName: order.customerName, size: t.size, promisedDate: order.promisedDate,
      }, req);
      await JobCard.create({
        jobNo, branch: order.branch, orderNo, collectionNo: order.slip.no, customerCode: order.customerCode, customerName: order.customerName,
        size: t.size, brand: t.brand, serial: t.serial, pattern: t.pattern, process: t.process, rate: t.rate,
        promisedDate: order.promisedDate, stage: RT_STAGE.collected, status: 'Open', productionOrder: po.docNum,
        inspection: { checks: { bead: false, side: false, belt: false, sep: false, ply: false }, notes: t.damage && t.damage !== 'None' ? `Seen at collection: ${t.damage}` : '' },
      });
      t.received = true;
      t.jobCard = jobNo;
      made += 1;
    }
  }
  const got = order.tyres.filter((t) => t.received).length;
  if (!got) throw bad('Tick at least one tyre as received');
  order.status = 'In production';
  await order.save();
  if (made) {
    await audit(req, 'Add', `Collection ${order.slip.no}`, `${got} of ${order.tyres.length} tyres of order ${orderNo} received. ${made} job card${made > 1 ? 's' : ''} opened.${so ? ` Sales Order ${so.docNum} made${so.status === 'draft' ? ' (waiting for approval)' : ''}.` : ''}`, ref('order', orderNo), order.branch);
  }
  return order;
}

/* -------------------------------------------------------------- job card */

async function loadCard(jobNo) {
  const jc = await JobCard.findOne({ jobNo });
  if (!jc) throw notFound(`Job Card ${jobNo}`);
  return jc;
}

export async function saveInspection(jobNo, input, req) {
  const jc = await loadCard(jobNo);
  if (jc.status !== 'Open' || jc.stage > RT_STAGE.inspection) {
    throw bad(`Job Card ${jobNo} has left inspection; its inspection can no longer be changed`);
  }
  const decision = ['accept', 'repair', 'reject'].includes(input.decision) ? input.decision : null;
  const c = input.checks || {};
  jc.inspection = {
    dot: input.dot || undefined,
    timesRetreaded: input.timesRetreaded === '' || input.timesRetreaded === undefined ? undefined : num(input.timesRetreaded),
    treadLeft: input.treadLeft === '' || input.treadLeft === undefined ? undefined : num(input.treadLeft),
    injuries: input.injuries === '' || input.injuries === undefined ? undefined : num(input.injuries),
    checks: { bead: !!c.bead, side: !!c.side, belt: !!c.belt, sep: !!c.sep, ply: !!c.ply },
    notes: input.notes || undefined,
    decision,
    rejectReason: decision === 'reject' ? String(input.rejectReason || '').trim() : undefined,
    by: req.user.name, at: new Date(),
  };
  if (decision === 'reject') {
    if (!jc.inspection.rejectReason) throw bad('Say why the tyre is rejected; the reason is printed on the delivery form', { field: 'rejectReason' });
    jc.status = 'Rejected';
    jc.stage = RT_STAGE.ready;
    await finishRetreadProduction(jc.productionOrder, 'rejected', req);
  } else if (decision) {
    jc.stage = RT_STAGE.buffing;
  } else {
    jc.stage = RT_STAGE.inspection;
  }
  await jc.save();
  const what = decision === 'reject' ? `Rejected at inspection: ${jc.inspection.rejectReason}. Not charged.`
    : decision ? `Inspection: ${decision === 'repair' ? 'accepted with repair' : 'accepted'}. Sent to Buffing.` : 'Inspection details saved.';
  await audit(req, decision === 'reject' ? 'Reject' : 'Update', `Job Card ${jobNo}`, what, ref('job', jobNo), jc.branch);
  return jc;
}

/** Finish the current stage and open the next one. */
export async function advanceJobCard(jobNo, input, req) {
  const jc = await loadCard(jobNo);
  if (jc.status !== 'Open') throw bad(`Job Card ${jobNo} is ${jc.status.toLowerCase()}`);
  if (jc.stage >= RT_STAGE.buffing) assertNoWaitingMaterial(jc);
  const s = jc.stage;
  if (s === RT_STAGE.collected) {
    jc.stage = RT_STAGE.inspection;
  } else if (s === RT_STAGE.inspection) {
    throw bad(`Open Job Card ${jobNo} and record the inspection decision first`);
  } else if (s >= RT_STAGE.buffing && s <= RT_STAGE.building) {
    const operator = String(input?.operator || '').trim();
    if (!operator) throw bad(`Type the name of the staff who did ${RT_STAGES[s].toLowerCase()}`, { field: 'operator' });
    let detail = input?.detail || undefined;
    if (s === RT_STAGE.buffing) {
      const m = input?.buffing || {};
      const measure = (k, label) => {
        const v = num(m[k], NaN);
        if (!(v > 0)) throw bad(`Type the buffed ${label}`, { field: `buffing.${k}` });
        return v;
      };
      jc.buffing = {
        circumference: measure('circumference', 'circumference (mm)'), width: measure('width', 'crown width (mm)'),
        radius: m.radius === '' || m.radius === undefined ? undefined : num(m.radius), texture: String(m.texture || '').trim() || undefined,
        by: operator, at: new Date(),
      };
      const b = jc.buffing;
      detail = [`Circumference ${b.circumference} mm`, `width ${b.width} mm`, b.radius ? `radius ${b.radius} mm` : '', b.texture ? `texture ${b.texture}` : '', detail].filter(Boolean).join(', ');
    }
    jc.stageLog.push({ stage: RT_STAGES[s], detail, operator, at: new Date() });
    jc.stage = s + 1;
  } else if (s === RT_STAGE.curing) {
    if (jc.curingBatch) throw bad(`Job Card ${jobNo} is in curing batch ${jc.curingBatch}. Finish the batch on the Curing screen.`);
    jc.stageLog.push({ stage: 'Curing', detail: input?.detail || `${jc.process} cure, no batch recorded`, operator: input?.operator || req.user.name, at: new Date() });
    jc.stage = RT_STAGE.ready;
    jc.status = 'Ready';
    await finishRetreadProduction(jc.productionOrder, 'done', req);
  } else {
    throw bad(`Job Card ${jobNo} is ready. Send it back to the customer from Deliveries.`);
  }
  await jc.save();
  await audit(req, 'Update', `Job Card ${jobNo}`, `${RT_STAGES[s]} done → ${RT_STAGES[jc.stage]}.`, ref('job', jobNo), jc.branch);
  return jc;
}

/** Undo the last finished shop-floor stage (ticked by mistake). */
export async function stepBackJobCard(jobNo, req) {
  const jc = await loadCard(jobNo);
  if (jc.status !== 'Open') throw bad(`Job Card ${jobNo} is ${jc.status.toLowerCase()}`);
  if (jc.stage <= RT_STAGE.buffing || jc.stage > RT_STAGE.curing) throw bad('There is no finished stage to undo');
  if (jc.curingBatch) throw bad(`Take the tyre out of curing batch ${jc.curingBatch} first`);
  jc.stageLog.pop();
  jc.stage -= 1;
  if (jc.stage === RT_STAGE.buffing) jc.buffing = undefined;
  await jc.save();
  await audit(req, 'Update', `Job Card ${jobNo}`, `Back to ${RT_STAGES[jc.stage]} (stage un-ticked).`, ref('job', jobNo), jc.branch);
  return jc;
}

/* ------------------------------------------------------------- materials */

/** Material used on a tyre (tread rubber, cushion gum, cement, patches). Posted at once as a goods issue. */
/** Warehouses material may come from: the job card's branch, never a damaged-goods store. */
const isDamaged = (w) => /DAMAGE|SCRAP|REJECT/i.test(`${w.code} ${w.name || ''}`);
const STORE_ORDER = [/PROD/i, /MAIN/i];
const storeRank = (code) => { const i = STORE_ORDER.findIndex((r) => r.test(code)); return i < 0 ? STORE_ORDER.length : i; };

/** The store a material row is taken from: the production floor first, then the main store, then any other with enough stock. */
export function pickStore(item, qty, warehouses) {
  const usable = warehouses.filter((w) => !isDamaged(w)).sort((a, b) => storeRank(a.code) - storeRank(b.code));
  const has = (w) => stockOf(item, w.code).inStock;
  const need = qty > 0 ? qty : 1e-9;
  return (usable.find((w) => has(w) >= need) || usable.find((w) => has(w) > 0) || usable[0])?.code || '';
}

export async function addMaterials(jobNo, input, req) {
  const jc = await loadCard(jobNo);
  if (jc.status === 'Delivered') throw bad(`Job Card ${jobNo} is delivered; its material can no longer be changed`);
  if (jc.status === 'Rejected') throw bad(`Job Card ${jobNo} was rejected at inspection; no material goes on it`);
  if (jc.stage < RT_STAGE.buffing) throw bad('Material is booked once the tyre has passed inspection');
  const raw = (Array.isArray(input.lines) ? input.lines : []).filter((l) => l && String(l.itemCode || '').trim());
  if (!raw.length) throw bad('Add at least one material row');

  const items = new Map((await Item.find({ code: { $in: raw.map((l) => String(l.itemCode).trim()) } }).lean()).map((i) => [i.code, i]));
  const stores = await Warehouse.find({ active: true, ...(jc.branch ? { branch: jc.branch } : {}) }).lean();
  const known = new Set(stores.map((w) => w.code));
  // each row from its own warehouse: the one typed, else the store that has it (the old single "warehouse" still works)
  const lines = raw.map((l, i) => {
    const itemCode = String(l.itemCode).trim();
    const qty = num(l.qty);
    const asked = String(l.warehouse || input.warehouse || '').trim();
    if (asked && !known.has(asked)) throw bad(`Row ${i + 1}: ${asked} is not a ${jc.branch || ''} warehouse`.replace('  ', ' '), { rows: { [i + 1]: { warehouse: 'Choose a warehouse of this branch' } } });
    const store = stores.find((w) => w.code === asked);
    if (store && isDamaged(store)) throw bad(`Row ${i + 1}: material for production cannot come from ${store.code} (${store.name || 'damaged goods'})`, { rows: { [i + 1]: { warehouse: 'Not from damaged goods' } } });
    return { itemCode, qty, warehouse: asked || pickStore(items.get(itemCode), qty, stores) };
  });

  // a row with too little stock, of an item made here, waits for a production order instead of failing
  const enough = (l) => !(l.qty > 0) || !items.get(l.itemCode)?.inventoryItem || stockOf(items.get(l.itemCode), l.warehouse).inStock >= l.qty;
  const now = [];
  const wait = [];
  for (const l of lines) {
    if (enough(l) || !(await hasBom(l.itemCode))) now.push(l); // a bought item that is short: the goods issue says what is missing
    else wait.push(l);
  }
  // check every store before posting anything, so a booking never goes half through
  await assertAvailable(now.map((l) => ({ itemCode: l.itemCode, warehouse: l.warehouse, qty: l.qty })));

  const at = new Date();
  const issues = [];
  for (const wh of [...new Set(now.map((l) => l.warehouse))]) {
    const gi = await createInventoryDoc('goodsIssue', {
      warehouse: wh, postingDate: input.postingDate, reason: `Material for retread Job Card ${jobNo}`, reference: jobNo,
      remarks: `${jc.size} ${jc.brand || ''} serial ${jc.serial} · ${jc.customerName}`.trim(),
      lines: now.filter((l) => l.warehouse === wh).map(({ itemCode, qty }) => ({ itemCode, qty })),
    }, req);
    issues.push(gi);
    await addIssuedToProduction(jc.productionOrder, gi);
    for (const l of gi.lines) jc.materials.push({ itemCode: l.itemCode, description: l.description, uom: l.uom, qty: l.qty, warehouse: gi.warehouse, goodsIssue: gi.docNum, status: 'issued', by: req.user.name, at });
  }
  const started = [];
  for (const l of wait) {
    const item = items.get(l.itemCode);
    const s = stockOf(item, l.warehouse);
    let po = await openProductionFor(l.itemCode, l.warehouse);
    if (!po) {
      const qty = l.qty - s.inStock + (s.reorderAt > 0 ? s.reorderAt : 0);
      po = await startProduction(l.itemCode, l.warehouse, qty,
        `Job Card ${jobNo} needs ${qtyText(l.qty)} ${item.uom} ${item.name} and ${l.warehouse} has ${qtyText(s.inStock)}.`, req);
      started.push(po.docNum);
    }
    jc.materials.push({ itemCode: l.itemCode, description: item.name, uom: item.uom, qty: l.qty, warehouse: l.warehouse, status: 'waiting', productionOrder: po.docNum, by: req.user.name, at });
  }
  await jc.save();
  const parts = issues.map((gi) => `Goods Issue ${gi.docNum} from ${gi.warehouse}: ${gi.lines.map((l) => `${l.qty} ${l.uom || ''} ${l.itemCode}`.replace(/  +/g, ' ')).join(', ')}`);
  if (wait.length) parts.push(`waiting for production: ${wait.map((l) => `${l.qty} ${l.itemCode} (Production Order ${jc.materials.find((m) => m.itemCode === l.itemCode && m.status === 'waiting')?.productionOrder})`).join(', ')}`);
  await audit(req, 'Update', `Job Card ${jobNo}`, `Material booked: ${parts.join('; ')}.`, ref('job', jobNo), jc.branch);
  return { card: jc, goodsIssue: issues[0]?.docNum, goodsIssues: issues.map((g) => ({ docNum: g.docNum, warehouse: g.warehouse })), waiting: wait.length, started };
}

/** A tyre cannot move on while material for it is still being made. */
function assertNoWaitingMaterial(jc) {
  const w = (jc.materials || []).filter((m) => m.status === 'waiting');
  if (w.length) {
    throw bad(`Job Card ${jc.jobNo} is waiting for material: ${w.map((m) => `${m.qty} ${m.uom || ''} ${m.itemCode} from Production Order ${m.productionOrder}`.replace(/  +/g, ' ')).join(', ')}. Report the production order's completion first.`, { waiting: true });
  }
}

/* ---------------------------------------------------------------- curing */

const BATCH_PREFIX = { Cold: 'CB', Hot: 'HB' };
const BATCH_KIND = { Cold: 'precured tread', Hot: 'mould cure' };

/** The batch a chamber is loading or curing; a new empty one is opened when the last is done. */
async function chamberBatch(process) {
  if (!RT_PROCESSES.includes(process)) throw bad('Process must be Cold or Hot');
  let b = await CuringBatch.findOne({ process, status: { $in: ['Loading', 'Curing'] } }).sort({ createdAt: -1 });
  if (!b) b = await CuringBatch.create({ batchNo: await nextSlip(BATCH_PREFIX[process], 3), process, status: 'Loading', jobCards: [] });
  return b;
}

export async function curingState() {
  const chambers = [];
  for (const process of RT_PROCESSES) {
    const b = await chamberBatch(process);
    const cards = await JobCard.find({ jobNo: { $in: b.jobCards } }).select('jobNo size customerName brand').lean();
    chambers.push({
      process, name: `${process} cure chamber`, batchNo: b.batchNo, kind: BATCH_KIND[process], status: b.status,
      startedAt: b.startedAt, readyAt: b.readyAt,
      tyres: b.jobCards.map((jobNo) => cards.find((c) => c.jobNo === jobNo) || { jobNo }),
    });
  }
  const waiting = await JobCard.find({ status: 'Open', stage: RT_STAGE.curing, curingBatch: null })
    .select('jobNo size customerName process promisedDate brand').sort({ promisedDate: 1, jobNo: 1 }).lean();
  return { chambers, waiting, capacity: RT_BATCH_SIZE, cycleMinutes: RT_CYCLE_MINUTES };
}

export async function addToBatch(process, jobNo, req) {
  const b = await chamberBatch(process);
  if (b.status !== 'Loading') throw bad(`${process} chamber is curing batch ${b.batchNo}. Wait until it is finished.`);
  if (b.jobCards.length >= RT_BATCH_SIZE) throw bad(`Batch ${b.batchNo} is full (${RT_BATCH_SIZE} tyres)`);
  const jc = await loadCard(jobNo);
  if (jc.status !== 'Open' || jc.stage !== RT_STAGE.curing) throw bad(`Job Card ${jobNo} is not waiting to cure`);
  if (jc.process !== process) throw bad(`Job Card ${jobNo} is a ${jc.process.toLowerCase()} cure tyre; cold and hot can't mix`);
  if (jc.curingBatch) throw bad(`Job Card ${jobNo} is already in batch ${jc.curingBatch}`);
  assertNoWaitingMaterial(jc);
  b.jobCards.push(jobNo);
  await b.save();
  jc.curingBatch = b.batchNo;
  await jc.save();
  await audit(req, 'Update', `Curing batch ${b.batchNo}`, `Job Card ${jobNo} loaded (${b.jobCards.length} of ${RT_BATCH_SIZE}).`, ref('curing', b.batchNo), jc.branch);
}

export async function removeFromBatch(process, jobNo, req) {
  const b = await chamberBatch(process);
  if (b.status !== 'Loading') throw bad(`Batch ${b.batchNo} is already curing`);
  if (!b.jobCards.includes(jobNo)) throw bad(`Job Card ${jobNo} is not in batch ${b.batchNo}`);
  b.jobCards = b.jobCards.filter((j) => j !== jobNo);
  await b.save();
  await JobCard.updateOne({ jobNo }, { $set: { curingBatch: null } });
  await audit(req, 'Update', `Curing batch ${b.batchNo}`, `Job Card ${jobNo} taken out.`, ref('curing', b.batchNo));
}

export async function startBatch(process, req) {
  const b = await chamberBatch(process);
  if (b.status !== 'Loading') throw bad(`Batch ${b.batchNo} is already curing`);
  if (!b.jobCards.length) throw bad('Load at least one tyre before starting the batch');
  b.status = 'Curing';
  b.startedAt = new Date();
  b.readyAt = new Date(b.startedAt.getTime() + RT_CYCLE_MINUTES * 60000);
  b.startedBy = req.user.name;
  await b.save();
  await audit(req, 'Update', `Curing batch ${b.batchNo}`, `Started with ${b.jobCards.length} tyres. Heat-up 2½ h + cure 3 h.`, ref('curing', b.batchNo));
  return b;
}

/** Take the batch out of the chamber: every tyre in it becomes Ready for delivery. */
export async function finishBatch(process, input, req) {
  const b = await chamberBatch(process);
  if (b.status !== 'Curing') throw bad(`${process} chamber has no batch curing`);
  if (b.readyAt && new Date() < b.readyAt && !input?.force) {
    throw bad(`Batch ${b.batchNo} is not due until ${b.readyAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })}.`, { early: true });
  }
  const now = new Date();
  const cards = await JobCard.find({ jobNo: { $in: b.jobCards } });
  for (const jc of cards) {
    jc.stageLog.push({ stage: 'Curing', detail: `${process} chamber – batch ${b.batchNo}`, operator: b.startedBy || req.user.name, at: now });
    jc.stage = RT_STAGE.ready;
    jc.status = 'Ready';
    await jc.save();
    await finishRetreadProduction(jc.productionOrder, 'done', req);
  }
  b.status = 'Done';
  b.finishedAt = now;
  await b.save();
  await audit(req, 'Update', `Curing batch ${b.batchNo}`, `Finished. ${cards.length} tyres ready for delivery.`, ref('curing', b.batchNo));
  return b;
}

/* -------------------------------------------------------------- delivery */

const resultOf = (jc) => (jc.status === 'Rejected' ? `Rejected – ${jc.inspection?.rejectReason || 'at inspection'}` : 'Retreaded');

/** Orders that have tyres ready (or rejected) and not yet on a delivery form. */
export async function deliverableOrders(branch) {
  const f = { status: { $in: ['Ready', 'Rejected'] }, deliveryNo: null, customerCode: { $ne: OWN_STOCK } };
  if (branch) f.branch = branch;
  const cards = await JobCard.find(f).lean();
  const byOrder = new Map();
  for (const jc of cards) {
    const o = byOrder.get(jc.orderNo) || { orderNo: jc.orderNo, customerName: jc.customerName, promisedDate: jc.promisedDate, ready: 0, rejected: 0 };
    if (jc.status === 'Rejected') o.rejected += 1; else o.ready += 1;
    byOrder.set(jc.orderNo, o);
  }
  const orders = await RetreadOrder.find({ orderNo: { $in: [...byOrder.keys()] } }).select('orderNo tyres').lean();
  return [...byOrder.values()].map((o) => {
    const all = orders.find((x) => x.orderNo === o.orderNo)?.tyres.filter((t) => t.jobCard).length || 0;
    return { ...o, inShop: Math.max(0, all - o.ready - o.rejected) };
  }).sort((a, b) => new Date(a.promisedDate) - new Date(b.promisedDate));
}

export async function createDelivery(input, req) {
  const order = await RetreadOrder.findOne({ orderNo: String(input.orderNo || '').trim() });
  if (!order) throw bad('Choose an order', { field: 'orderNo' });
  if (order.forStock) throw bad(`Order ${order.orderNo} is for our own stock. Receive its tyres into stock from the order.`);
  const cards = await JobCard.find({ orderNo: order.orderNo, status: { $in: ['Ready', 'Rejected'] }, deliveryNo: null }).sort({ jobNo: 1 });
  if (!cards.length) throw bad(`Order ${order.orderNo} has no tyres ready to go back yet`);
  const deliveryNo = await nextSlip('DL');
  const delivery = await RetreadDelivery.create({
    deliveryNo, branch: order.branch, orderNo: order.orderNo, collectionNo: order.slip?.no,
    customerCode: order.customerCode, customerName: order.customerName,
    deliverTo: input.deliverTo || order.pickupAddress || 'Customer collects', date: toDate(input.date, 'Date') || today(),
    vehicle: input.vehicle || order.slip?.vehicle, promisedDate: order.promisedDate, status: 'Loading',
    tyres: cards.map((jc) => ({
      jobNo: jc.jobNo, size: jc.size, brand: jc.brand, serial: jc.serial, pattern: jc.pattern,
      result: resultOf(jc), process: jc.status === 'Rejected' ? '–' : jc.process, rate: jc.status === 'Rejected' ? 0 : jc.rate,
      rejected: jc.status === 'Rejected', loaded: false,
    })),
    createdBy: req.user.username,
  });
  await JobCard.updateMany({ jobNo: { $in: cards.map((c) => c.jobNo) } }, { $set: { deliveryNo } });
  await audit(req, 'Add', `Retread Delivery ${deliveryNo}`, `${cards.length} tyres of order ${order.orderNo} for ${order.customerName}.`, ref('delivery', deliveryNo), order.branch);
  return delivery;
}

async function loadDelivery(deliveryNo) {
  const d = await RetreadDelivery.findOne({ deliveryNo });
  if (!d) throw notFound(`Delivery ${deliveryNo}`);
  return d;
}

export async function updateDelivery(deliveryNo, input) {
  const d = await loadDelivery(deliveryNo);
  if (d.status !== 'Loading') throw bad(`Delivery ${deliveryNo} is already dispatched`);
  if (input.loaded) for (const t of d.tyres) if (input.loaded[t.jobNo] !== undefined) t.loaded = !!input.loaded[t.jobNo];
  if (input.vehicle !== undefined) d.vehicle = input.vehicle;
  if (input.deliverTo !== undefined) d.deliverTo = input.deliverTo;
  if (input.date) d.date = toDate(input.date, 'Date');
  await d.save();
  return d;
}

async function settleOrder(orderNo) {
  const left = await JobCard.countDocuments({ orderNo, status: { $ne: 'Delivered' } });
  const order = await RetreadOrder.findOne({ orderNo });
  if (!order || left || !order.tyres.every((t) => t.received)) return;
  if (order.forStock) {
    order.status = 'Delivered';
  } else {
    const open = await RetreadDelivery.countDocuments({ orderNo, invoiceNo: null, 'tyres.rejected': false });
    order.status = open ? 'Delivered' : 'Invoiced';
  }
  await order.save();
}

/** All tyres loaded → the delivery leaves. The invoice is a separate step. */
export async function dispatchDelivery(deliveryNo, req) {
  const d = await loadDelivery(deliveryNo);
  if (d.status === 'Dispatched') throw bad(`Delivery ${deliveryNo} is already dispatched`);
  const missing = d.tyres.filter((t) => !t.loaded).length;
  if (missing) throw bad(`${missing} of ${d.tyres.length} tyres are not ticked as loaded yet`);
  d.status = 'Dispatched';
  d.dispatchedAt = new Date();
  d.dispatchedBy = req.user.name;
  await d.save();
  await JobCard.updateMany({ jobNo: { $in: d.tyres.map((t) => t.jobNo) } }, { $set: { stage: RT_STAGE.delivered, status: 'Delivered' } });
  await settleOrder(d.orderNo);
  const rejected = d.tyres.filter((t) => t.rejected).length;
  await audit(req, 'Update', `Retread Delivery ${deliveryNo}`,
    `Dispatched ${d.tyres.length} tyres (${d.tyres.length - rejected} retreaded, ${rejected} rejected).`, ref('delivery', deliveryNo), d.branch);
  return d;
}

/**
 * Invoice a dispatched delivery. Only retreaded tyres are charged;
 * rejected tyres are listed at zero with their reason.
 */
export async function invoiceDelivery(deliveryNo, req) {
  const d = await loadDelivery(deliveryNo);
  if (d.invoiceNo) throw bad(`Delivery ${deliveryNo} is already invoiced as ${d.invoiceNo}`);
  if (d.status !== 'Dispatched') throw bad(`Dispatch delivery ${deliveryNo} first; the invoice is made after the tyres leave`);

  const charged = d.tyres.filter((t) => !t.rejected);
  if (!charged.length) throw bad(`Every tyre on ${deliveryNo} was rejected; there is nothing to charge`);
  let invoice = null;
  const order = await RetreadOrder.findOne({ orderNo: d.orderNo }).lean();
  const tyreOf = (t) => order?.tyres.find((x) => x.jobCard === t.jobNo);
  const soOf = (t) => tyreOf(t)?.so || order?.salesOrder;
  if (order?.salesOrder && d.tyres.every((t) => soOf(t) && tyreOf(t)?.soLine)) {
    const invoiceNo = await nextSlip('RI');
    const cards = new Map((await JobCard.find({ jobNo: { $in: d.tyres.map((t) => t.jobNo) } }).lean()).map((j) => [j.jobNo, j]));
    const sos = [...new Set(d.tyres.map(soOf))];
    const drafts = new Map();
    for (const n of sos) drafts.set(n, await copyDraft('salesOrder', n, 'arInvoice'));
    const draft = drafts.get(sos[0]);
    const so = [...drafts.values()].flatMap((x) => x.lines.filter((l) => !RT_ITEMS.includes(l.itemCode)));
    const retread = d.tyres.map((t) => {
      const baseLine = tyreOf(t)?.soLine;
      const sol = drafts.get(soOf(t)).lines.find((l) => l.baseLine === baseLine);
      if (!sol) throw bad(`Sales Order ${soOf(t)} has nothing open for ${t.jobNo}`);
      return {
        ...sol, qty: 1,
        description: t.rejected ? `${t.size} ${t.result.charAt(0).toLowerCase()}${t.result.slice(1)}` : `${cards.get(t.jobNo)?.process || ''} retread ${t.size}${t.pattern ? `, ${t.pattern}` : ''}`.trim(),
        price: t.rejected ? 0 : sol.price, discPct: t.rejected ? 0 : sol.discPct, jobCard: t.jobNo, serial: t.serial,
      };
    });
    invoice = await createDocument('arInvoice', {
      ...draft, postingDate: today(),
      remarks: `Based On Sales Order ${sos.join(', ')}. Rejected tyres returned unworked.`,
      source: 'retread', sourceRef: { invoiceNo, orderNo: d.orderNo, deliveryNo: d.deliveryNo, collectionNo: d.collectionNo, salesOrder: sos[0] },
      // patches, flaps and tubes sold on the same Sales Order go on the first invoice
      lines: [...retread, ...so],
    }, req, { skipApproval: true });
    d.invoiceNo = invoiceNo;
    d.invoiceDocNum = invoice.docNum;
  } else {
    const invoiceNo = await nextSlip('RI');
    const patterns = new Map((await JobCard.find({ jobNo: { $in: d.tyres.map((t) => t.jobNo) } }).select('jobNo process').lean()).map((j) => [j.jobNo, j]));
    invoice = await createDocument('arInvoice', {
      bpCode: d.customerCode, branch: d.branch, postingDate: today(),
      remarks: 'Warranty on retread workmanship as per our terms. Rejected tyres returned unworked.',
      source: 'retread', sourceRef: { invoiceNo, orderNo: d.orderNo, deliveryNo: d.deliveryNo, collectionNo: d.collectionNo },
      lines: d.tyres.map((t) => {
        const proc = patterns.get(t.jobNo)?.process || 'Cold';
        return {
          itemCode: SERVICE_ITEM[proc],
          description: t.rejected ? `${t.size} ${t.result.charAt(0).toLowerCase()}${t.result.slice(1)}` : `${proc} retread ${t.size}${t.pattern ? `, ${t.pattern}` : ''}`,
          qty: 1, price: t.rejected ? 0 : t.rate, jobCard: t.jobNo, serial: t.serial,
        };
      }),
    }, req, { skipApproval: true });
    d.invoiceNo = invoiceNo;
    d.invoiceDocNum = invoice.docNum;
  }
  await d.save();
  await JobCard.updateMany({ jobNo: { $in: d.tyres.map((t) => t.jobNo) } }, { $set: { invoiceNo: d.invoiceNo } });
  await settleOrder(d.orderNo);
  await audit(req, 'Add', `Retread Invoice ${d.invoiceNo}`,
    `Delivery ${deliveryNo}: ${charged.length} retreaded tyres charged, ${d.tyres.length - charged.length} rejected at zero.`,
    ref('delivery', deliveryNo), d.branch);
  return { delivery: d, invoice };
}

/** Own-stock order: the finished tyres go into the warehouse as a goods receipt. Rejected casings are closed. */
export async function receiveToStock(orderNo, input, req) {
  const order = await RetreadOrder.findOne({ orderNo });
  if (!order) throw notFound(`Order ${orderNo}`);
  if (!order.forStock) throw bad(`Order ${orderNo} is for a customer; send its tyres back on a delivery form`);
  const cards = await JobCard.find({ orderNo, status: { $in: ['Ready', 'Rejected'] }, deliveryNo: null });
  if (!cards.length) throw bad(`Order ${orderNo} has no tyres ready yet`);
  const ready = cards.filter((c) => c.status === 'Ready');
  let gr = null;
  if (ready.length) {
    // the material booked on these tyres is the cost of the retreaded stock
    const issued = new Set(ready.flatMap((c) => c.materials.map((m) => m.goodsIssue)).filter(Boolean));
    const gis = await InventoryDoc.find({ docType: 'goodsIssue', docNum: { $in: [...issued] } }).select('docNum lines').lean();
    const costOf = (c) => c.materials.reduce((t, m) => {
      const line = gis.find((g) => g.docNum === m.goodsIssue)?.lines.find((l) => l.itemCode === m.itemCode);
      return t + num(m.qty) * num(line?.unitCost);
    }, 0);
    const cost = ready.reduce((t, c) => t + costOf(c), 0) / ready.length;
    gr = await createInventoryDoc('goodsReceipt', {
      warehouse: order.stockWarehouse, postingDate: input?.postingDate, reference: orderNo,
      remarks: `Retreaded for own stock: ${ready.map((c) => c.jobNo).join(', ')}`,
      lines: [{ itemCode: order.stockItem, qty: ready.length, ...(cost > 0 ? { unitCost: Math.round(cost * 100) / 100 } : {}) }],
    }, req);
    order.stockReceipt.push(gr.docNum);
  }
  await JobCard.updateMany({ jobNo: { $in: cards.map((c) => c.jobNo) } }, { $set: { stage: RT_STAGE.delivered, status: 'Delivered', deliveryNo: gr ? `GR ${gr.docNum}` : 'Rejected' } });
  await order.save();
  await settleOrder(orderNo);
  await audit(req, 'Update', `Retread Order ${orderNo}`,
    `${ready.length} retreaded tyres received into ${order.stockWarehouse}${gr ? ` on Goods Receipt ${gr.docNum}` : ''}; ${cards.length - ready.length} rejected casings closed.`, ref('order', orderNo), order.branch);
  return { order, goodsReceipt: gr?.docNum };
}
