import { ASSET_CLASSES, BusinessPartner, FixedAsset, GLAccount, Vehicle } from '../models/index.js';
import { bad, notFound, num, round2, toDate, today } from '../lib/util.js';
import { ACC, assertPeriodOpen, postJournal } from './finance.js';
import { audit } from './audit.js';

const label = (code) => `Fixed Asset ${code}`;
const ref = (code) => ({ kind: 'asset', id: code });
const ym = (d) => d.toISOString().slice(0, 7);
const monthEnd = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)); };
const nextMonth = (m) => { const [y, mo] = m.split('-').map(Number); return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`; };

/** The asset accounts the system posts to; a company set up before they existed gets them on first use. */
async function ensureAccounts() {
  const rows = [
    [ACC.assetCost, 'Fixed assets – cost'], [ACC.accDep, 'Accumulated depreciation'],
    [ACC.depreciation, 'Depreciation'], [ACC.disposal, 'Loss or gain on sale of assets'],
  ];
  await GLAccount.bulkWrite(rows.map(([code, name]) => ({
    updateOne: { filter: { code }, update: { $setOnInsert: { code, name, level: 2, type: 'Active', balance: 0 } }, upsert: true },
  })));
}

export const bookValue = (a) => round2(a.cost - a.openingDep - a.accDep);

/** One month's depreciation of an asset, never taking it below its salvage value. */
export function monthlyDep(a) {
  const book = bookValue(a);
  const room = round2(book - (a.salvage || 0));
  if (room <= 0) return 0;
  const yearly = a.method === 'WDV' ? book * a.rate / 100 : (a.cost - (a.salvage || 0)) * a.rate / 100;
  return round2(Math.min(room, yearly / 12));
}

async function nextCode() {
  const last = await FixedAsset.findOne({}).sort({ createdAt: -1 }).select('code').lean();
  const n = last ? Number(String(last.code).replace(/\D/g, '')) + 1 : 1;
  return `FA-${String(n).padStart(4, '0')}`;
}

/**
 * Add an asset. With `paidFrom` (a cash/bank account) or `bpCode` (a vendor), the purchase is posted too:
 * fixed assets at cost against that account. Without, it is only registered (bought before, already in the books).
 */
export async function createAsset(input, req) {
  const name = String(input.name || '').trim();
  if (!name) throw bad('Type the asset name', { field: 'name' });
  const assetClass = ASSET_CLASSES.includes(input.assetClass) ? input.assetClass : 'Other';
  const cost = round2(num(input.cost));
  if (!(cost > 0)) throw bad('Type what it cost', { field: 'cost' });
  const salvage = round2(num(input.salvage));
  if (salvage < 0 || salvage >= cost) throw bad('Salvage value must be below the cost', { field: 'salvage' });
  const rate = round2(num(input.rate));
  if (!(rate > 0 && rate <= 100)) throw bad('Type the yearly rate in %, e.g. 15', { field: 'rate' });
  const method = input.method === 'WDV' ? 'WDV' : 'SLM';
  const purchaseDate = toDate(input.purchaseDate, 'Purchase date');
  if (!purchaseDate) throw bad('Choose the purchase date', { field: 'purchaseDate' });
  const inUseDate = toDate(input.inUseDate, 'In use from') || purchaseDate;
  const openingDep = round2(num(input.openingDep));
  if (openingDep < 0 || openingDep > cost - salvage) throw bad('Depreciation before cannot be more than cost less salvage', { field: 'openingDep' });
  let vehicle;
  if (input.vehicle) {
    const v = await Vehicle.findOne({ number: String(input.vehicle).trim().toUpperCase() }).lean();
    if (!v) throw bad(`Vehicle ${input.vehicle} not found`, { field: 'vehicle' });
    vehicle = v.number;
  }
  // posting the purchase needs an open period: check before anything is saved
  if (input.paidFrom || input.bpCode) await assertPeriodOpen(purchaseDate, 'other');
  await ensureAccounts();
  const code = await nextCode();
  const branch = req.user.branch !== 'All branches' ? req.user.branch : (input.branch || undefined);
  const asset = await FixedAsset.create({
    code, name, assetClass, branch, location: input.location || undefined, vehicle, serialNo: input.serialNo || undefined,
    vendor: input.vendor || undefined, purchaseDate, inUseDate, cost, salvage, method, rate, openingDep, notes: input.notes || undefined,
    // depreciation runs from the month it is put to use
    depreciatedTo: ym(new Date(Date.UTC(inUseDate.getUTCFullYear(), inUseDate.getUTCMonth() - 1, 1))),
    createdBy: req.user.username,
  });

  if (input.paidFrom || input.bpCode) {
    await assertPeriodOpen(purchaseDate, 'other');
    const credit = { account: String(input.paidFrom || ACC.payable), credit: cost };
    if (input.bpCode) {
      const bp = await BusinessPartner.findOne({ code: input.bpCode }).lean();
      if (!bp) throw bad(`Vendor ${input.bpCode} not found`, { field: 'bpCode' });
      Object.assign(credit, { account: ACC.payable, bpCode: bp.code, bpName: bp.name });
    }
    const je = await postJournal({
      postingDate: purchaseDate, branch, remarks: `Purchase of ${name} (${code})`, origin: { label: label(code), kind: 'asset', id: code },
      lines: [{ account: ACC.assetCost, debit: cost, vehicle }, credit], createdBy: req.user.username, manual: true,
    });
    asset.purchaseJournal = je.number;
    await asset.save();
  }
  await audit(req, 'Add', label(code), `${name}, ${assetClass}, cost ₹${cost.toLocaleString('en-IN')}, ${method} ${rate}% a year${asset.purchaseJournal ? `; purchase posted as Journal Entry ${asset.purchaseJournal}` : ''}.`, ref(code), branch);
  return asset;
}

/**
 * Depreciation for every active asset, month by month, up to and including `upTo` (yyyy-mm).
 * Preview returns the amounts; posting makes one journal entry per month (depreciation against accumulated depreciation).
 */
export async function runDepreciation(upTo, { post = false } = {}, req) {
  if (!/^\d{4}-\d{2}$/.test(String(upTo || ''))) throw bad('Choose the month to depreciate up to', { field: 'upTo' });
  const assets = await FixedAsset.find({ status: 'Active' });
  const months = new Map();
  for (const a of assets) {
    const sim = { cost: a.cost, salvage: a.salvage, method: a.method, rate: a.rate, openingDep: a.openingDep, accDep: a.accDep };
    for (let m = nextMonth(a.depreciatedTo || ym(a.inUseDate || a.purchaseDate)); m <= upTo; m = nextMonth(m)) {
      const amt = monthlyDep(sim);
      if (amt <= 0) break;
      sim.accDep = round2(sim.accDep + amt);
      if (!months.has(m)) months.set(m, []);
      months.get(m).push({ asset: a, amount: amt });
    }
  }
  const plan = [...months.entries()].sort(([x], [y]) => x.localeCompare(y)).map(([month, rows]) => ({
    month, total: round2(rows.reduce((t, r) => t + r.amount, 0)),
    rows: rows.map((r) => ({ code: r.asset.code, name: r.asset.name, amount: r.amount })),
  }));
  if (!post) return { plan, total: round2(plan.reduce((t, p) => t + p.total, 0)) };

  await ensureAccounts();
  for (const p of plan) await assertPeriodOpen(monthEnd(p.month), 'other');
  const posted = [];
  for (const p of plan) {
    const rows = months.get(p.month);
    const je = await postJournal({
      postingDate: monthEnd(p.month), remarks: `Depreciation for ${p.month}`, origin: { label: `Depreciation ${p.month}`, kind: 'depreciation', id: p.month },
      lines: [
        ...rows.map((r) => ({ account: ACC.depreciation, debit: r.amount, vehicle: r.asset.vehicle })),
        { account: ACC.accDep, credit: p.total },
      ],
      createdBy: req.user.username, manual: true,
    });
    for (const r of rows) {
      r.asset.accDep = round2(r.asset.accDep + r.amount);
      r.asset.depreciatedTo = p.month;
      r.asset.history.push({ month: p.month, amount: r.amount, journal: je.number });
    }
    posted.push({ month: p.month, total: p.total, journal: je.number });
  }
  for (const a of assets) if (a.isModified()) await a.save();
  if (posted.length) await audit(req, 'Add', 'Depreciation', `Posted ${posted.map((x) => `${x.month} ₹${x.total.toLocaleString('en-IN')} (JE ${x.journal})`).join(', ')}.`, { kind: 'depreciation', id: upTo });
  return { posted, total: round2(posted.reduce((t, x) => t + x.total, 0)) };
}

/** Sell or scrap an asset: its cost and depreciation leave the books; the difference to what was received is a loss or gain. */
export async function disposeAsset(code, input, req) {
  const a = await FixedAsset.findOne({ code });
  if (!a) throw notFound(label(code));
  if (a.status !== 'Active') throw bad(`${label(code)} is already disposed`);
  const date = toDate(input.date, 'Date') || today();
  await assertPeriodOpen(date, 'other');
  const proceeds = round2(num(input.proceeds));
  if (proceeds < 0) throw bad('The amount received cannot be below 0', { field: 'proceeds' });
  if (proceeds > 0 && !input.paidTo) throw bad('Choose the account the money went into', { field: 'paidTo' });
  await ensureAccounts();
  const dep = round2(a.openingDep + a.accDep);
  const book = bookValue(a);
  const gainLoss = round2(proceeds - book);
  const lines = [
    { account: ACC.accDep, debit: dep },
    ...(proceeds > 0 ? [{ account: String(input.paidTo), debit: proceeds }] : []),
    { account: ACC.assetCost, credit: a.cost },
    gainLoss < 0 ? { account: ACC.disposal, debit: -gainLoss } : { account: ACC.disposal, credit: gainLoss },
  ];
  const je = await postJournal({
    postingDate: date, branch: a.branch, remarks: `${proceeds > 0 ? 'Sale' : 'Scrapping'} of ${a.name} (${a.code})`,
    origin: { label: label(a.code), kind: 'asset', id: a.code }, lines, createdBy: req.user.username, manual: true,
  });
  a.status = 'Disposed';
  a.disposal = { date, proceeds, gainLoss, journal: je?.number };
  await a.save();
  await audit(req, 'Update', label(a.code), `Disposed: received ₹${proceeds.toLocaleString('en-IN')}, book value ₹${book.toLocaleString('en-IN')}, ${gainLoss >= 0 ? 'gain' : 'loss'} ₹${Math.abs(gainLoss).toLocaleString('en-IN')}.`, ref(a.code), a.branch);
  return a;
}
