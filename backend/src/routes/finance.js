import { Router } from 'express';
import { BusinessPartner, GLAccount, JournalEntry, PERIOD_STATUSES, PostingPeriod } from '../models/index.js';
import { branchScope, can, ownBranchOnly } from '../middleware/auth.js';
import { bad, notFound, num, round2, toDate, today, wrap } from '../lib/util.js';
import { assertPeriodOpen, postJournal } from '../services/finance.js';
import { audit } from '../services/audit.js';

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

export default router;
