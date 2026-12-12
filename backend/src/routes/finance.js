import { Router } from 'express';
import { BusinessPartner, GLAccount, JournalEntry, PERIOD_STATUSES, PostingPeriod, Vehicle, FixedAsset, ASSET_CLASSES } from '../models/index.js';
import { branchScope, can, ownBranchOnly } from '../middleware/auth.js';
import { bad, notFound, num, round2, toDate, today, wrap } from '../lib/util.js';
import { ACC, assertPeriodOpen, postJournal } from '../services/finance.js';
import { audit } from '../services/audit.js';
import { bookValue, createAsset, disposeAsset, monthlyDep, runDepreciation } from '../services/assets.js';

const router = Router();

router.param('number', ownBranchOnly(async (req) => (await JournalEntry.findOne({ number: num(req.params.number) }).select('branch').lean())?.branch));

/** Chart of accounts. A title account shows the sum of the active accounts under its code. */
router.get('/gl-accounts', can('fin', 'View'), wrap(async (_req, res) => {
  const accounts = await GLAccount.find({}).sort({ code: 1 }).lean();
  const active = accounts.filter((a) => a.type === 'Active');
  const rows = accounts
    .map((a) => ({
      code: a.code, name: a.name, level: a.level, type: a.type,
      balance: a.type === 'Active' ? round2(a.balance) : round2(active.filter((x) => x.code.startsWith(a.code)).reduce((t, x) => t + x.balance, 0)),
    }))
    // titles first within the same branch of the tree: "1", "11", "110100"
    .sort((x, y) => x.code.padEnd(6, ' ').localeCompare(y.code.padEnd(6, ' ')));
  res.json({ rows, asAt: today() });
}));

router.post('/gl-accounts', can('fin', 'Manage'), wrap(async (req, res) => {
  const code = String(req.body?.code || '').trim();
  const name = String(req.body?.name || '').trim();
  const type = req.body?.type === 'Title' ? 'Title' : 'Active';
  if (!/^\d{1,8}$/.test(code)) throw bad('Account code is 1–8 digits', { field: 'code' });
  if (type === 'Active' && code.length < 6) throw bad('An active account needs a 6-digit code, like 110300', { field: 'code' });
  if (!name) throw bad('Type the account name', { field: 'name' });
  if (await GLAccount.exists({ code })) throw bad(`Account ${code} already exists`, { field: 'code' });
  const acc = await GLAccount.create({ code, name, type, level: type === 'Title' ? Math.min(1, code.length - 1) : 2, balance: 0 });
  await audit(req, 'Add', `G/L Account ${code}`, `${name} (${type}).`, { kind: 'gl', id: code });
  res.status(201).json({ account: acc });
}));

router.get('/journal-entries', can('fin', 'View'), wrap(async (req, res) => {
  const f = {};
  const scope = branchScope(req);
  if (scope) f.branch = scope;
  const from = toDate(req.query.from, 'From');
  const to = toDate(req.query.to, 'To');
  if (from || to) f.postingDate = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  if (req.query.account) f['lines.account'] = String(req.query.account);
  if (req.query.manual === 'true') f.manual = true;
  const limit = Math.min(200, Math.max(1, num(req.query.limit, 50)));
  const page = Math.max(1, num(req.query.page, 1));
  const [rows, total] = await Promise.all([
    JournalEntry.find(f).sort({ number: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    JournalEntry.countDocuments(f),
  ]);
  res.json({ rows, total, page, limit });
}));

router.get('/journal-entries/:number', can('fin', 'View'), wrap(async (req, res) => {
  const je = await JournalEntry.findOne({ number: num(req.params.number) }).lean();
  if (!je) throw notFound(`Journal Entry ${req.params.number}`);
  res.json({ entry: je });
}));

/** Manual journal entry: rows of account + debit or credit, which must balance. */
router.post('/journal-entries', can('fin', 'Add'), wrap(async (req, res) => {
  const b = req.body || {};
  const postingDate = toDate(b.postingDate, 'Posting date') || today();
  await assertPeriodOpen(postingDate, 'other');
  const branch = req.user.branch !== 'All branches' ? req.user.branch : (b.branch || undefined);
  const lines = [];
  for (const [i, l] of (Array.isArray(b.lines) ? b.lines : []).entries()) {
    const debit = round2(num(l.debit)); const credit = round2(num(l.credit));
    if (!String(l.account || '').trim() && !debit && !credit) continue;
    if (debit < 0 || credit < 0) throw bad(`Row ${i + 1}: amounts cannot be negative`);
    if (debit && credit) throw bad(`Row ${i + 1}: type either a debit or a credit, not both`);
    let extra = {};
    if (l.bpCode) {
      const bp = await BusinessPartner.findOne({ code: l.bpCode }).lean();
      if (!bp) throw bad(`Row ${i + 1}: partner ${l.bpCode} not found`);
      extra = { bpCode: bp.code, bpName: bp.name };
    }
    if (l.vehicle) {
      const v = await Vehicle.findOne({ number: String(l.vehicle).trim().toUpperCase() }).lean();
      if (!v) throw bad(`Row ${i + 1}: vehicle ${l.vehicle} not found`);
      extra.vehicle = v.number;
    }
    lines.push({ account: String(l.account || '').trim(), debit, credit, ...extra });
  }
  const je = await postJournal({
    postingDate, dueDate: toDate(b.dueDate, 'Due date') || postingDate, branch,
    remarks: String(b.remarks || '').trim() || 'Manual journal entry', origin: null, lines, createdBy: req.user.username, manual: true,
  });
  await audit(req, 'Add', `Journal Entry ${je.number}`, `Manual entry, ${je.lines.length} rows, ₹${je.total.toLocaleString('en-IN')}. ${je.remarks}`, { kind: 'je', id: je.number }, branch);
  res.status(201).json({ entry: je });
}));

router.get('/posting-periods', can('fin', 'View'), wrap(async (_req, res) => {
  const rows = await PostingPeriod.find({}).sort({ from: 1 }).lean();
  const now = today();
  res.json({
    rows: rows.map((p) => ({ ...p, current: p.from <= now && p.to >= now })),
    fiscalYear: rows.find((p) => p.from <= now && p.to >= now)?.fiscalYear || rows[0]?.fiscalYear || '',
    statuses: PERIOD_STATUSES,
  });
}));

router.put('/posting-periods/:id', can('fin', 'Manage'), wrap(async (req, res) => {
  const p = await PostingPeriod.findById(req.params.id).catch(() => null);
  if (!p) throw notFound('Posting period');
  const before = p.status;
  if (req.body?.status !== undefined) {
    if (!PERIOD_STATUSES.includes(req.body.status)) throw bad(`Status must be one of: ${PERIOD_STATUSES.join(', ')}`);
    if (before === 'Closed' && req.body.status !== 'Closed') throw bad(`Period ${p.period} is closed and audited; it cannot be reopened here`);
    p.status = req.body.status;
  }
  if (req.body?.note !== undefined) p.note = String(req.body.note);
  await p.save();
  if (before !== p.status) await audit(req, 'Update', `Posting period ${p.period}`, `${before} → ${p.status}.`, { kind: 'period', id: p.period });
  res.json({ period: p });
}));

router.post('/posting-periods', can('fin', 'Manage'), wrap(async (req, res) => {
  const from = toDate(req.body?.from, 'From');
  const to = toDate(req.body?.to, 'To');
  if (!from || !to || to < from) throw bad('Give a From and To date, To not before From');
  const clash = await PostingPeriod.findOne({ from: { $lte: to }, to: { $gte: from } }).lean();
  if (clash) throw bad(`These dates overlap period ${clash.period}`);
  const period = String(req.body?.period || from.toISOString().slice(0, 7)).trim();
  const y = from.getUTCMonth() >= 3 ? from.getUTCFullYear() : from.getUTCFullYear() - 1;
  const p = await PostingPeriod.create({ period, from, to, status: 'Unlocked', note: req.body?.note || '', fiscalYear: `FY ${y}-${String((y + 1) % 100).padStart(2, '0')}` });
  await audit(req, 'Add', `Posting period ${p.period}`, 'Added, unlocked.', { kind: 'period', id: p.period });
  res.status(201).json({ period: p });
}));

/* --------------------------------------------------------------- vehicles */

const vehicleNo = (v) => String(v || '').trim().toUpperCase().replace(/\s+/g, '');

router.get('/vehicles', can('fin', 'View'), wrap(async (_req, res) => {
  res.json({ rows: await Vehicle.find({}).sort({ active: -1, number: 1 }).lean() });
}));

router.post('/vehicles', can('fin', 'Manage'), wrap(async (req, res) => {
  const b = req.body || {};
  const number = vehicleNo(b.number);
  if (!/^[A-Z0-9-]{4,15}$/.test(number)) throw bad('Type the vehicle number, e.g. KL40N6936', { field: 'number' });
  if (await Vehicle.exists({ number })) throw bad(`Vehicle ${number} is already there`, { field: 'number' });
  const v = await Vehicle.create({ number, name: String(b.name || '').trim() || undefined, fuelType: b.fuelType || 'Diesel', branch: b.branch || undefined, notes: b.notes || undefined });
  await audit(req, 'Add', `Vehicle ${number}`, `${v.name || 'Vehicle'} added (${v.fuelType}).`, { kind: 'vehicle', id: number });
  res.status(201).json({ vehicle: v });
}));

router.put('/vehicles/:number', can('fin', 'Manage'), wrap(async (req, res) => {
  const v = await Vehicle.findOne({ number: vehicleNo(req.params.number) });
  if (!v) throw notFound(`Vehicle ${req.params.number}`);
  const b = req.body || {};
  if (b.name !== undefined) v.name = String(b.name).trim() || undefined;
  if (b.fuelType !== undefined) v.fuelType = b.fuelType;
  if (b.active !== undefined) v.active = !!b.active;
  if (b.notes !== undefined) v.notes = String(b.notes).trim() || undefined;
  await v.save();
  await audit(req, 'Update', `Vehicle ${v.number}`, `${v.active ? 'Active' : 'Switched off'}${v.name ? `, ${v.name}` : ''}.`, { kind: 'vehicle', id: v.number });
  res.json({ vehicle: v });
}));

/**
 * Fuel Entry (SAP: the manual journal "Fuel for <vehicle> <litres> @ <rate>" with the vehicle as profit centre):
 * the fuel account is debited, tagged to the vehicle, against cash, bank or a vendor (a pump on credit).
 */
router.post('/fuel-entries', can('fin', 'Add'), wrap(async (req, res) => {
  const b = req.body || {};
  const v = await Vehicle.findOne({ number: vehicleNo(b.vehicle) }).lean();
  if (!v) throw bad('Choose the vehicle', { field: 'vehicle' });
  if (!v.active) throw bad(`Vehicle ${v.number} is switched off`, { field: 'vehicle' });
  const litres = round2(num(b.litres));
  const rate = round2(num(b.rate));
  if (!(litres > 0)) throw bad('Type the litres', { field: 'litres' });
  if (!(rate > 0)) throw bad('Type the rate per litre', { field: 'rate' });
  const amount = b.amount !== undefined && b.amount !== '' ? round2(num(b.amount)) : round2(litres * rate);
  if (!(amount > 0)) throw bad('The amount must be above 0', { field: 'amount' });
  const postingDate = toDate(b.postingDate, 'Date') || today();
  await assertPeriodOpen(postingDate, 'other');
  const branch = req.user.branch !== 'All branches' ? req.user.branch : (b.branch || v.branch || undefined);
  const expense = String(b.account || ACC.fuel).trim();
  // a company set up before the fuel account existed gets it on its first fuel entry
  if (expense === ACC.fuel) await GLAccount.updateOne({ code: ACC.fuel }, { $setOnInsert: { code: ACC.fuel, name: 'Fuel – vehicles', level: 2, type: 'Active', balance: 0 } }, { upsert: true });
  const paidFrom = String(b.paidFrom || '').trim();
  if (!paidFrom) throw bad('Choose what it was paid from', { field: 'paidFrom' });
  const credit = { account: paidFrom, credit: amount };
  if (b.bpCode) {
    const bp = await BusinessPartner.findOne({ code: b.bpCode }).lean();
    if (!bp) throw bad(`Vendor ${b.bpCode} not found`, { field: 'bpCode' });
    Object.assign(credit, { account: ACC.payable, bpCode: bp.code, bpName: bp.name });
  }
  const odometer = b.odometer !== undefined && b.odometer !== '' ? num(b.odometer) : undefined;
  const remarks = `Fuel for ${v.name ? `${v.name} ` : ''}${v.number} ${litres} L @ ${rate}${odometer ? `, odometer ${odometer}` : ''}${b.remarks ? ` – ${String(b.remarks).trim()}` : ''}`;
  const je = await postJournal({
    postingDate, dueDate: postingDate, branch, remarks, origin: { label: 'Fuel Entry', kind: 'fuel', id: v.number },
    lines: [{ account: expense, debit: amount, vehicle: v.number }, credit], createdBy: req.user.username, manual: true,
  });
  je.fuel = { vehicle: v.number, litres, rate, odometer };
  await je.save();
  await audit(req, 'Add', `Journal Entry ${je.number}`, remarks, { kind: 'je', id: je.number }, branch);
  res.status(201).json({ entry: je });
}));

router.get('/fuel-entries', can('fin', 'View'), wrap(async (req, res) => {
  const f = { 'fuel.vehicle': { $exists: true } };
  const scope = branchScope(req);
  if (scope) f.branch = scope;
  if (req.query.vehicle) f['fuel.vehicle'] = vehicleNo(req.query.vehicle);
  res.json({ rows: await JournalEntry.find(f).sort({ postingDate: -1, number: -1 }).limit(200).lean() });
}));

/** What each vehicle cost in a period: every journal row tagged to it, by account, and the litres of fuel. */
router.get('/reports/vehicle-costs', can('fin', 'View'), wrap(async (req, res) => {
  const from = toDate(req.query.from, 'From');
  const to = toDate(req.query.to, 'To');
  // one line of the entry carries a vehicle (a plain $ne: null would also look at the untagged lines)
  const f = { lines: { $elemMatch: { vehicle: { $exists: true, $nin: [null, ''] } } } };
  const scope = branchScope(req);
  if (scope) f.branch = scope;
  if (from || to) f.postingDate = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
  const entries = await JournalEntry.find(f).lean();
  const by = new Map();
  for (const je of entries) {
    for (const l of je.lines) {
      if (!l.vehicle) continue;
      const v = by.get(l.vehicle) || { vehicle: l.vehicle, total: 0, litres: 0, entries: 0, accounts: {} };
      const amt = round2((l.debit || 0) - (l.credit || 0));
      v.total = round2(v.total + amt);
      v.accounts[l.name || l.account] = round2((v.accounts[l.name || l.account] || 0) + amt);
      v.entries += 1;
      by.set(l.vehicle, v);
    }
    if (je.fuel?.vehicle && by.has(je.fuel.vehicle)) by.get(je.fuel.vehicle).litres = round2(by.get(je.fuel.vehicle).litres + (je.fuel.litres || 0));
  }
  const vehicles = new Map((await Vehicle.find({}).lean()).map((x) => [x.number, x]));
  const rows = [...by.values()].map((r) => ({ ...r, name: vehicles.get(r.vehicle)?.name, perLitre: r.litres ? round2((r.accounts['Fuel – vehicles'] ?? 0) / r.litres) : null }))
    .sort((a, b) => b.total - a.total);
  res.json({ rows, total: round2(rows.reduce((t, r) => t + r.total, 0)) });
}));

/* ----------------------------------------------------------- fixed assets */

const assetRow = (a) => ({ ...a, bookValue: bookValue(a), totalDep: round2((a.openingDep || 0) + (a.accDep || 0)), nextMonthDep: a.status === 'Active' ? monthlyDep(a) : 0 });

router.get('/fixed-assets', can('fin', 'View'), wrap(async (req, res) => {
  const f = {};
  const scope = branchScope(req);
  if (scope) f.branch = scope;
  if (req.query.status && req.query.status !== 'all') f.status = req.query.status;
  const rows = (await FixedAsset.find(f).sort({ code: 1 }).lean()).map(assetRow);
  res.json({ rows, classes: ASSET_CLASSES });
}));

router.get('/fixed-assets/:code', can('fin', 'View'), wrap(async (req, res) => {
  const a = await FixedAsset.findOne({ code: req.params.code }).lean();
  if (!a) throw notFound(`Fixed Asset ${req.params.code}`);
  res.json({ asset: assetRow(a) });
}));

router.post('/fixed-assets', can('fin', 'Add'), wrap(async (req, res) => {
  res.status(201).json({ asset: await createAsset(req.body || {}, req) });
}));

router.post('/fixed-assets/:code/dispose', can('fin', 'Manage'), wrap(async (req, res) => {
  res.json({ asset: await disposeAsset(req.params.code, req.body || {}, req) });
}));

/** Depreciation up to a month: ?upTo=2026-12 previews; POST posts it. */
router.get('/depreciation', can('fin', 'View'), wrap(async (req, res) => {
  res.json(await runDepreciation(req.query.upTo, { post: false }, req));
}));
router.post('/depreciation', can('fin', 'Manage'), wrap(async (req, res) => {
  res.json(await runDepreciation(req.body?.upTo, { post: true }, req));
}));

export default router;
