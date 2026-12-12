import { Router } from 'express';
import { Batch, Bom, InventoryDoc, INVENTORY_META, Item, ProductionOrder, StockMove, Warehouse } from '../models/index.js';
import { branchScope, can, ownBranchOnly } from '../middleware/auth.js';
import { bad, escapeRe, notFound, num, round2, toDate, wrap } from '../lib/util.js';
import { createInventoryDoc, inventoryLabel } from '../services/inventory.js';
import { bomUnitCost, completeProduction, createProductionOrder, endProductionOrder, productionOrdersFromSalesOrder, releaseProductionOrder, saveBom, setComponents } from '../services/production.js';
import { audit } from '../services/audit.js';

const router = Router();

// inventory documents (/inventory-docs/:type/:docNum) and production orders (/production-orders/:docNum)
router.param('docNum', ownBranchOnly(async (req) => {
  const docNum = num(req.params.docNum);
  const found = req.params.type
    ? await InventoryDoc.findOne({ docType: req.params.type, docNum }).select('branch').lean()
    : await ProductionOrder.findOne({ docNum }).select('branch').lean();
  return found?.branch;
}));

/* ------------------------------------------------------------------ stock */

/** One row per item per warehouse, with value KPIs and the latest warehouse journal rows. */
router.get('/stock', can('stock', 'View'), wrap(async (req, res) => {
  const scope = branchScope(req);
  const warehouses = await Warehouse.find(scope ? { branch: scope } : {}).sort({ code: 1 }).lean();
  const codes = new Set(warehouses.map((w) => w.code));
  const only = req.query.warehouse && req.query.warehouse !== 'all' ? String(req.query.warehouse) : null;
  const f = { inventoryItem: true };
  if (req.query.q) {
    const re = new RegExp(escapeRe(req.query.q), 'i');
    f.$or = [{ code: re }, { name: re }];
  }
  const items = await Item.find(f).sort({ code: 1 }).lean();
  const lines = [];
  let value = 0; let committed = 0; let ordered = 0;
  for (const i of items) {
    for (const s of i.stock || []) {
      if (!codes.has(s.warehouse) || (only && s.warehouse !== only)) continue;
      if (!s.inStock && !s.committed && !s.ordered && !s.reorderAt) continue;
      lines.push({
        code: i.code, name: i.name, uom: i.uom, cost: i.lastCost, wh: s.warehouse,
        inStock: s.inStock, committed: s.committed, ordered: s.ordered, reorderAt: s.reorderAt, vendor: i.preferredVendor || '',
      });
      value += s.inStock * i.lastCost; committed += s.committed * i.lastCost; ordered += s.ordered * i.lastCost;
    }
  }
  const mf = { warehouse: only || { $in: [...codes] } };
  if (req.query.item) mf.itemCode = String(req.query.item);
  const movements = await StockMove.find(mf).sort({ at: -1 }).limit(Math.min(200, num(req.query.moves, 30))).lean();
  res.json({
    kpis: { value: round2(value), committed: round2(committed), ordered: round2(ordered) },
    warehouses: warehouses.map((w) => ({ code: w.code, name: w.name, branch: w.branch })),
    lines, movements,
  });
}));

/* ---------------------------------------------------- inventory documents */

const invType = (req, _res, next) => (INVENTORY_META[req.params.type] ? next() : next(bad('Unknown inventory document')));

router.get('/inventory-docs/:type', invType, can('stock', 'View'), wrap(async (req, res) => {
  const f = { docType: req.params.type };
  const scope = branchScope(req);
  if (scope) f.branch = scope;
  const from = toDate(req.query.from, 'From');
  const to = toDate(req.query.to, 'To');
  if (from || to) f.postingDate = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  const rows = await InventoryDoc.find(f).sort({ postingDate: -1, docNum: -1 }).limit(500).lean();
  res.json({ rows });
}));

router.get('/inventory-docs/:type/:docNum', invType, can('stock', 'View'), wrap(async (req, res) => {
  const doc = await InventoryDoc.findOne({ docType: req.params.type, docNum: num(req.params.docNum) }).lean();
  if (!doc) throw notFound(inventoryLabel(req.params.type, req.params.docNum));
  res.json({ doc, label: inventoryLabel(doc.docType, doc.docNum) });
}));

router.post('/inventory-docs/:type', invType, can('stock', 'Add'), wrap(async (req, res) => {
  const doc = await createInventoryDoc(req.params.type, req.body || {}, req);
  res.status(201).json({ doc, label: inventoryLabel(doc.docType, doc.docNum) });
}));

/* -------------------------------------------------------- batches/serials */

router.get('/batches', can('stock', 'View'), wrap(async (req, res) => {
  const f = {};
  if (req.query.kind === 'serial' || req.query.kind === 'batch') f.kind = req.query.kind;
  if (req.query.q) {
    const re = new RegExp(escapeRe(req.query.q), 'i');
    f.$or = [{ number: re }, { itemCode: re }, { itemName: re }];
  }
  // a batch sits in a warehouse, and the warehouse belongs to a branch
  const scope = branchScope(req);
  if (scope) f.warehouse = { $in: (await Warehouse.find({ branch: scope }).select('code').lean()).map((w) => w.code) };
  res.json({ rows: await Batch.find(f).sort({ kind: 1, itemCode: 1, number: 1 }).lean() });
}));

router.post('/batches', can('stock', 'Add'), wrap(async (req, res) => {
  const b = req.body || {};
  const kind = b.kind === 'serial' ? 'serial' : 'batch';
  const number = String(b.number || '').trim();
  if (!number) throw bad(kind === 'serial' ? 'Type the serial number' : 'Type the batch number', { field: 'number' });
  const item = await Item.findOne({ code: String(b.itemCode || '').trim() }).lean();
  if (!item) throw bad('Choose an item', { field: 'itemCode' });
  if (await Batch.exists({ kind, number, itemCode: item.code })) throw bad(`${number} already exists for ${item.code}`, { field: 'number' });
  if (b.warehouse && !(await Warehouse.exists({ code: b.warehouse }))) throw bad('Warehouse not found', { field: 'warehouse' });
  const row = await Batch.create({
    kind, number, itemCode: item.code, itemName: item.name, warehouse: b.warehouse || undefined,
    qty: kind === 'serial' ? 1 : Math.max(0, num(b.qty)),
    mfgDate: toDate(b.mfgDate, 'Mfg. date') || undefined, expiryDate: toDate(b.expiryDate, 'Expiry date') || undefined,
    receivedDate: toDate(b.receivedDate, 'Received date') || new Date(),
    status: kind === 'serial' ? 'In stock' : 'Released',
  });
  await audit(req, 'Add', `${kind === 'serial' ? 'Serial' : 'Batch'} ${number}`, `${item.name}${row.warehouse ? ` in ${row.warehouse}` : ''}.`, { kind: 'batch', id: number });
  res.status(201).json({ row });
}));

router.put('/batches/:id', can('stock', 'Add'), wrap(async (req, res) => {
  const row = await Batch.findById(req.params.id).catch(() => null);
  if (!row) throw notFound('Batch');
  const allowedStatus = row.kind === 'serial' ? ['In stock', 'Sold'] : ['Released', 'Locked'];
  if (req.body?.status !== undefined) {
    if (!allowedStatus.includes(req.body.status)) throw bad(`Status must be ${allowedStatus.join(' or ')}`);
    row.status = req.body.status;
  }
  if (req.body?.soldTo !== undefined) row.soldTo = req.body.soldTo;
  await row.save();
  await audit(req, 'Update', `${row.kind === 'serial' ? 'Serial' : 'Batch'} ${row.number}`, `Status ${row.status}.`, { kind: 'batch', id: row.number });
  res.json({ row });
}));

/* ------------------------------------------------------------- production */

router.get('/boms', can('prod', 'View'), wrap(async (_req, res) => {
  const rows = await Bom.find({}).sort({ itemCode: 1 }).lean();
  res.json({ rows: rows.map((b) => ({ ...b, unitCost: bomUnitCost(b) })) });
}));

router.get('/boms/:itemCode', can('prod', 'View'), wrap(async (req, res) => {
  const bom = await Bom.findOne({ itemCode: req.params.itemCode }).lean();
  if (!bom) throw notFound(`BOM ${req.params.itemCode}`);
  const item = await Item.findOne({ code: bom.itemCode }).lean();
  res.json({ bom: { ...bom, unitCost: bomUnitCost(bom) }, prices: item?.prices || {} });
}));

router.post('/boms', can('prod', 'Add'), wrap(async (req, res) => {
  res.status(201).json({ bom: await saveBom(req.body || {}, req) });
}));

router.get('/production-orders', can('prod', 'View'), wrap(async (req, res) => {
  const f = {};
  const scope = branchScope(req);
  if (scope) f.branch = scope;
  if (req.query.status && req.query.status !== 'all') f.status = req.query.status;
  res.json({ rows: await ProductionOrder.find(f).sort({ docNum: -1 }).limit(500).lean() });
}));

router.get('/production-orders/:docNum', can('prod', 'View'), wrap(async (req, res) => {
  const order = await ProductionOrder.findOne({ docNum: num(req.params.docNum) }).lean();
  if (!order) throw notFound(`Production Order ${req.params.docNum}`);
  const items = await Item.find({ code: { $in: order.components.map((c) => c.itemCode) } }).lean();
  const components = order.components.map((c) => {
    const available = items.find((i) => i.code === c.itemCode)?.stock.find((s) => s.warehouse === c.warehouse)?.inStock || 0;
    const stillNeeded = round2(Math.max(0, c.plannedQty - c.issuedQty));
    const done = order.plannedQty ? order.completedQty / order.plannedQty : 0;
    return { ...c, available, stillNeeded, short: available < stillNeeded, behind: c.issuedQty < round2(c.plannedQty * done) - 1e-9 };
  });
  res.json({ order: { ...order, components } });
}));

router.post('/production-orders', can('prod', 'Add'), wrap(async (req, res) => {
  res.status(201).json({ order: await createProductionOrder(req.body || {}, req) });
}));

// SAP's way for a job shop: one special production order per row of a sales order
router.post('/production-orders/from-sales-order/:soNum', can('prod', 'Add'), wrap(async (req, res) => {
  res.status(201).json({ made: await productionOrdersFromSalesOrder(req.params.soNum, req.body || {}, req) });
}));

router.put('/production-orders/:docNum/components', can('prod', 'Update'), wrap(async (req, res) => {
  res.json({ order: await setComponents(req.params.docNum, req.body || {}, req) });
}));

router.post('/production-orders/:docNum/:action', can('prod', 'Update'), wrap(async (req, res) => {
  const { docNum, action } = req.params;
  if (action === 'release') return res.json({ order: await releaseProductionOrder(docNum, req) });
  if (action === 'complete') return res.json({ order: await completeProduction(docNum, req.body || {}, req) });
  if (action === 'close' || action === 'cancel') return res.json({ order: await endProductionOrder(docNum, action, req) });
  throw bad('Unknown action');
}));

export default router;
