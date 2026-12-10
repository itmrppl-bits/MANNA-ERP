import { Router } from 'express';
import { Branch, BusinessPartner, Document, GLAccount, Item, Warehouse } from '../models/index.js';
import { can, branchScope } from '../middleware/auth.js';
import { bad, escapeRe, notFound, num, round2, wrap } from '../lib/util.js';
import { audit } from '../services/audit.js';
import { nextPartnerCode } from '../services/numbering.js';
import { docLabel, openAmount } from '../services/documents.js';

import { companyUsers } from '../services/companies.js';

const router = Router();

/* ------------------------------------------------------ business partners */

const BP_FIELDS = ['name', 'group', 'branch', 'state', 'gstin', 'pan', 'phone', 'email', 'salesEmployee', 'priceList', 'paymentTerms', 'billTo', 'shipTo', 'remarks'];
const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

function partnerInput(body, existing) {
  const out = {};
  for (const f of BP_FIELDS) if (body[f] !== undefined) out[f] = typeof body[f] === 'string' ? body[f].trim() : body[f];
  if (!existing && !out.name) throw bad('Type the partner name', { field: 'name' });
  if (out.name !== undefined && !out.name) throw bad('Type the partner name', { field: 'name' });
  if (out.gstin) {
    out.gstin = out.gstin.toUpperCase();
    if (!GSTIN.test(out.gstin)) throw bad('GSTIN must be 15 characters, like 32AAKFK2231L1ZQ', { field: 'gstin' });
  }
  if (body.creditLimit !== undefined) {
    out.creditLimit = num(body.creditLimit, NaN);
    if (!(out.creditLimit >= 0)) throw bad('Credit limit must be 0 or more', { field: 'creditLimit' });
  }
  if (body.termsDays !== undefined) out.termsDays = Math.max(0, num(body.termsDays));
  else if (out.paymentTerms) { const m = /(\d+)/.exec(out.paymentTerms); if (m) out.termsDays = Number(m[1]); }
  if (body.active !== undefined) out.active = !!body.active;
  if (Array.isArray(body.contacts)) {
    out.contacts = body.contacts.filter((c) => c && String(c.name || '').trim()).map((c) => ({
      name: String(c.name).trim(), position: c.position || '', mobile: c.mobile || '', email: c.email || '', isDefault: !!c.isDefault,
    }));
  }
  return out;
}

router.get('/business-partners', can('cust', 'View'), wrap(async (req, res) => {
  const f = {};
  if (['customer', 'vendor', 'lead'].includes(req.query.type)) f.type = req.query.type;
  if (req.query.active === 'true') f.active = true;
  if (req.query.active === 'false') f.active = false;
  const scope = branchScope(req);
  if (scope && req.query.allBranches !== 'true') f.$or = [{ branch: scope }, { branch: null }, { branch: '' }];
  if (req.query.q) {
    const re = new RegExp(escapeRe(req.query.q), 'i');
    f.$and = [{ $or: [{ code: re }, { name: re }, { gstin: re }, { phone: re }] }];
  }
  const rows = await BusinessPartner.find(f).sort({ type: 1, code: 1 }).lean();
  res.json({ rows });
}));

router.get('/business-partners/:code', can('cust', 'View'), wrap(async (req, res) => {
  const bp = await BusinessPartner.findOne({ code: req.params.code }).lean();
  if (!bp) throw notFound(`Partner ${req.params.code}`);
  res.json({ partner: bp });
}));

router.post('/business-partners', can('cust', 'Add'), wrap(async (req, res) => {
  const type = req.body?.type;
  if (!['customer', 'vendor', 'lead'].includes(type)) throw bad('Choose Customer, Vendor or Lead', { field: 'type' });
  const data = partnerInput(req.body || {}, null);
  if (!data.branch && type !== 'vendor') throw bad('Choose a branch', { field: 'branch' });
  if (!data.state) throw bad('Choose the state; GST (CGST+SGST or IGST) depends on it', { field: 'state' });
  if (data.gstin && (await BusinessPartner.exists({ gstin: data.gstin }))) throw bad(`GSTIN ${data.gstin} is already on another partner`, { field: 'gstin' });
  const code = await nextPartnerCode(type);
  const bp = await BusinessPartner.create({ ...data, code, type, balance: 0 });
  await audit(req, 'Add', `Partner: ${code}`, `${bp.name} added as ${type}.`, { kind: 'bp', id: code }, bp.branch);
  res.status(201).json({ partner: bp });
}));

router.put('/business-partners/:code', can('cust', 'Update'), wrap(async (req, res) => {
  const bp = await BusinessPartner.findOne({ code: req.params.code });
  if (!bp) throw notFound(`Partner ${req.params.code}`);
  const data = partnerInput(req.body || {}, bp);
  if (data.gstin && data.gstin !== bp.gstin && (await BusinessPartner.exists({ gstin: data.gstin, code: { $ne: bp.code } }))) {
    throw bad(`GSTIN ${data.gstin} is already on another partner`, { field: 'gstin' });
  }
  const changed = Object.keys(data).filter((k) => k !== 'contacts' && String(bp[k] ?? '') !== String(data[k] ?? ''));
  // a lead that starts buying becomes a customer
  if (req.body?.type === 'customer' && bp.type === 'lead') { bp.type = 'customer'; changed.push('type'); }
  Object.assign(bp, data);
  await bp.save();
  if (changed.length || data.contacts) {
    await audit(req, 'Update', `Partner: ${bp.code}`, `${bp.name}: changed ${changed.join(', ') || 'contacts'}.`, { kind: 'bp', id: bp.code }, bp.branch);
  }
  res.json({ partner: bp });
}));

/** The Customers screen: each customer with open orders and the documents that make up the balance. */
router.get('/customers', can('cust', 'View'), wrap(async (req, res) => {
  const f = { type: 'customer' };
  const scope = branchScope(req);
  if (scope) f.branch = scope;
  if (req.query.q) {
    const re = new RegExp(escapeRe(req.query.q), 'i');
    f.$or = [{ code: re }, { name: re }];
  }
  const partners = await BusinessPartner.find(f).sort({ code: 1 }).lean();
  const docs = await Document.find({
    bpCode: { $in: partners.map((p) => p.code) },
    $or: [{ docType: 'salesOrder', status: { $in: ['open', 'draft'] } }, { docType: { $in: ['arInvoice', 'arDownPayment'] }, status: 'open' }],
  }).sort({ postingDate: -1 }).lean();
  const rows = partners.map((p) => {
    const mine = docs.filter((d) => d.bpCode === p.code);
    const openOrders = mine.filter((d) => d.docType === 'salesOrder' && d.status === 'open').reduce((t, d) => t + openAmount(d), 0);
    return {
      code: p.code, name: p.name, group: p.group, state: p.state, branch: p.branch, salesEmployee: p.salesEmployee, priceList: p.priceList,
      terms: p.paymentTerms, creditLimit: p.creditLimit, balance: round2(p.balance), openOrders, active: p.active,
      phone: p.phone, gstin: p.gstin, shipTo: p.shipTo,
      docs: mine.map((d) => ({
        docType: d.docType, docNum: d.docNum, retreadNo: d.sourceRef?.invoiceNo,
        label: `${docLabel(d.docType, d.docNum)}${d.status === 'draft' ? ' (draft)' : ''}`,
        amount: d.docType === 'salesOrder' ? (d.status === 'draft' ? d.total : openAmount(d)) : round2(d.total - d.paidToDate),
      })),
    };
  });
  res.json({ rows });
}));

/* ------------------------------------------------------------------ items */

function itemInput(body, existing) {
  const out = {};
  for (const f of ['name', 'group', 'uom', 'hsn', 'preferredVendor']) if (body[f] !== undefined) out[f] = String(body[f] || '').trim();
  if ((!existing && !out.name) || (out.name !== undefined && !out.name)) throw bad('Type the item description', { field: 'name' });
  if (body.gstPct !== undefined) {
    out.gstPct = num(body.gstPct, NaN);
    if (!(out.gstPct >= 0 && out.gstPct <= 100)) throw bad('GST % must be between 0 and 100', { field: 'gstPct' });
  }
  if (body.lastCost !== undefined) out.lastCost = Math.max(0, num(body.lastCost));
  if (body.prices && typeof body.prices === 'object') {
    out.prices = {};
    for (const [k, v] of Object.entries(body.prices)) out.prices[k] = Math.max(0, num(v));
  }
  for (const f of ['inventoryItem', 'salesItem', 'purchaseItem', 'active']) if (body[f] !== undefined) out[f] = !!body[f];
  if (['none', 'batch', 'serial'].includes(body.managedBy)) out.managedBy = body.managedBy;
  return out;
}

const itemTotals = (i) => {
  const t = (i.stock || []).reduce((a, s) => ({ inStock: a.inStock + s.inStock, committed: a.committed + s.committed, ordered: a.ordered + s.ordered }), { inStock: 0, committed: 0, ordered: 0 });
  return { ...t, available: t.inStock - t.committed + t.ordered };
};

router.get('/items', can('cust', 'View'), wrap(async (req, res) => {
  const f = {};
  if (req.query.active === 'true') f.active = true;
  if (req.query.group) f.group = req.query.group;
  if (req.query.use === 'sales') f.salesItem = true;
  if (req.query.use === 'purchase') f.purchaseItem = true;
  if (req.query.use === 'stock') f.inventoryItem = true;
  if (req.query.q) {
    const re = new RegExp(escapeRe(req.query.q), 'i');
    f.$or = [{ code: re }, { name: re }];
  }
  const rows = await Item.find(f).sort({ code: 1 }).lean();
  res.json({ rows: rows.map((i) => ({ ...i, totals: itemTotals(i) })) });
}));

router.get('/items/:code', can('cust', 'View'), wrap(async (req, res) => {
  const item = await Item.findOne({ code: req.params.code }).lean();
  if (!item) throw notFound(`Item ${req.params.code}`);
  res.json({ item: { ...item, totals: itemTotals(item) } });
}));

router.post('/items', can('cust', 'Add'), wrap(async (req, res) => {
  const code = String(req.body?.code || '').trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]{1,19}$/.test(code)) throw bad('Item No. needs 2–20 letters, digits or dashes, like ITM-1001', { field: 'code' });
  if (await Item.exists({ code })) throw bad(`Item ${code} already exists`, { field: 'code' });
  const data = itemInput(req.body || {}, null);
  const warehouses = await Warehouse.find({ active: true }).lean();
  const item = await Item.create({
    ...data, code,
    stock: data.inventoryItem === false ? [] : warehouses.map((w) => ({ warehouse: w.code, inStock: 0, committed: 0, ordered: 0, reorderAt: 0 })),
  });
  await audit(req, 'Add', `Item: ${code}`, `${item.name} added.`, { kind: 'item', id: code });
  res.status(201).json({ item });
}));

router.put('/items/:code', can('cust', 'Update'), wrap(async (req, res) => {
  const item = await Item.findOne({ code: req.params.code });
  if (!item) throw notFound(`Item ${req.params.code}`);
  const data = itemInput(req.body || {}, item);
  const changed = Object.keys(data).filter((k) => JSON.stringify(item[k] ?? null) !== JSON.stringify(data[k] ?? null));
  Object.assign(item, data);
  if (data.prices) item.markModified('prices');
  // reorder levels per warehouse
  if (Array.isArray(req.body?.reorder)) {
    for (const r of req.body.reorder) {
      const row = item.stock.find((s) => s.warehouse === r.warehouse);
      if (row && row.reorderAt !== Math.max(0, num(r.reorderAt))) { row.reorderAt = Math.max(0, num(r.reorderAt)); changed.push(`reorder ${r.warehouse}`); }
    }
  }
  await item.save();
  if (changed.length) await audit(req, 'Update', `Item: ${item.code}`, `${item.name}: changed ${changed.join(', ')}.`, { kind: 'item', id: item.code });
  res.json({ item });
}));

/* --------------------------------------------------- branches, warehouses */

router.get('/warehouses', wrap(async (_req, res) => {
  res.json({ rows: await Warehouse.find({}).sort({ code: 1 }).lean() });
}));

router.post('/warehouses', can('users', 'Manage'), wrap(async (req, res) => {
  const code = String(req.body?.code || '').trim().toUpperCase();
  const name = String(req.body?.name || '').trim();
  if (!/^[A-Z0-9-]{2,12}$/.test(code)) throw bad('Warehouse code needs 2–12 letters, digits or dashes', { field: 'code' });
  if (!name) throw bad('Type the warehouse name', { field: 'name' });
  if (!(await Branch.exists({ name: req.body?.branch }))) throw bad('Choose a branch', { field: 'branch' });
  if (await Warehouse.exists({ code })) throw bad(`Warehouse ${code} already exists`, { field: 'code' });
  const wh = await Warehouse.create({ code, name, branch: req.body.branch });
  await audit(req, 'Add', `Warehouse: ${code}`, `${name}, ${wh.branch}.`, { kind: 'warehouse', id: code }, wh.branch);
  res.status(201).json({ warehouse: wh });
}));

/* ---------------------------------------------------------------- lookups */
/* Short lists for the pickers on forms. Any signed-in user may read them; they hold no balances. */

router.get('/lookup/partners', wrap(async (req, res) => {
  const f = { active: true };
  if (['customer', 'vendor', 'lead'].includes(req.query.type)) f.type = req.query.type;
  else if (req.query.type === 'sales') f.type = { $in: ['customer', 'lead'] };
  const rows = await BusinessPartner.find(f).sort({ name: 1 })
    .select('code name type branch state priceList paymentTerms termsDays creditLimit balance shipTo billTo phone salesEmployee gstin').lean();
  res.json({ rows });
}));

router.get('/lookup/items', wrap(async (req, res) => {
  const f = { active: true };
  if (req.query.use === 'sales') f.salesItem = true;
  if (req.query.use === 'purchase') f.purchaseItem = true;
  if (req.query.use === 'stock') f.inventoryItem = true;
  const rows = await Item.find(f).sort({ code: 1 }).select('code name group uom gstPct lastCost prices inventoryItem salesItem purchaseItem stock managedBy').lean();
  res.json({ rows });
}));

router.get('/lookup/people', wrap(async (req, res) => {
  const rows = (await companyUsers(req.company.code, { activeOnly: true })).sort((a, b) => a.name.localeCompare(b.name));
  res.json({ rows: rows.map((u) => ({ name: u.name, username: u.username, role: u.role, branch: u.branch })) });
}));

router.get('/lookup/money-accounts', wrap(async (_req, res) => {
  const rows = await GLAccount.find({ type: 'Active', code: /^11[0-9]/ }).sort({ code: 1 }).select('code name').lean();
  res.json({ rows: rows.filter((a) => /cash|bank/i.test(a.name)).map((a) => ({ code: a.code, name: a.name, kind: /cash/i.test(a.name) ? 'cash' : 'bank' })) });
}));

export default router;
