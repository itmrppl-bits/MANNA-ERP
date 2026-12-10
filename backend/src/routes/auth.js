import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { Approval, Branch, Company, DOC_META, INVENTORY_META, Item, PERMISSION_COLUMNS, PERMISSION_SCREENS, RT_STAGES, User, Warehouse } from '../models/index.js';
import { requireAuth, sessionOf, signToken, branchScope } from '../middleware/auth.js';
import { runInCompany } from '../lib/tenant.js';
import { HttpError, bad, forbidden, wrap } from '../lib/util.js';
import { audit } from '../services/audit.js';
import { companiesOf, companyDetails } from '../services/companies.js';

const router = Router();

/** Public: what the sign-in screen may show before anyone is signed in. Company names are not public. */
router.get('/config', wrap(async (_req, res) => {
  const active = await Company.find({ active: true }).select('name').limit(2).lean();
  res.json({ company: active.length === 1 ? active[0].name : config.appName, demo: config.demoMode });
}));

/** Token and session for one user in one company; writes the sign-in to that company's audit trail. */
async function enter(user, companyCode, note) {
  const company = await Company.findOne({ code: companyCode, active: true }).lean();
  const access = (user.access || []).find((x) => x.company === companyCode && x.active !== false);
  if (!company || !access) throw forbidden('You cannot work in that company');
  const session = await runInCompany(company, async () => {
    const s = await sessionOf(user, access, company);
    await audit({ user: s }, 'Sign in', `User: ${user.username}`, note, { kind: 'user', id: user.username });
    return s;
  });
  await User.updateOne({ _id: user._id }, { lastCompany: company.code, lastSignIn: new Date() });
  return { token: signToken(user, company.code), user: session };
}

/**
 * Sign in. A person with several companies lands in the one they used last (or the one asked for)
 * and gets the list, so the screen can let them pick.
 */
router.post('/login', wrap(async (req, res) => {
  const username = String(req.body?.username || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!username || !password) throw bad('Type your user name and password');
  const user = await User.findOne({ username }).select('+passwordHash');
  // same answer for a wrong name and a wrong password
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw new HttpError(401, 'User name or password is not right');
  const companies = await companiesOf(user);
  if (!companies.length) throw new HttpError(401, 'This user is switched off. Ask your administrator to switch you back on.');
  const wanted = String(req.body?.company || '').toUpperCase();
  const pick = companies.find((c) => c.code === wanted) || companies.find((c) => c.code === user.lastCompany)
    // first time: the company they were first given, not the first in the alphabet
    || companies.find((c) => c.code === user.access.find((x) => x.active !== false && companies.some((k) => k.code === x.company))?.company)
    || companies[0];
  res.json({ ...(await enter(user, pick.code, 'Signed in.')), companies });
}));

/** Switch to another company the user may work in. Answers a new token; the old one keeps its company. */
router.post('/company', requireAuth, wrap(async (req, res) => {
  const code = String(req.body?.company || '').toUpperCase();
  const user = await User.findById(req.user.id);
  const companies = await companiesOf(user);
  if (!companies.some((c) => c.code === code)) throw forbidden('You cannot work in that company');
  res.json({ ...(await enter(user, code, `Switched here from ${req.company.name}.`)), companies });
}));

router.get('/me', requireAuth, wrap(async (req, res) => {
  const f = { status: 'pending' };
  const scope = branchScope(req);
  if (scope) f.branch = scope;
  const user = await User.findById(req.user.id).lean();
  res.json({ user: req.user, approvalsWaiting: await Approval.countDocuments(f), companies: await companiesOf(user) });
}));

router.post('/password', requireAuth, wrap(async (req, res) => {
  const { current, next } = req.body || {};
  if (!next || String(next).length < 4) throw bad('The new password needs at least 4 characters');
  const user = await User.findById(req.user.id).select('+passwordHash');
  if (!(await bcrypt.compare(String(current || ''), user.passwordHash))) throw bad('Current password is not right');
  user.passwordHash = await bcrypt.hash(String(next), 10);
  await user.save();
  await audit(req, 'User change', `User: ${user.username}`, 'Changed own password.', { kind: 'user', id: user.username });
  res.json({ ok: true });
}));

/** Lists the screens fill their dropdowns from. */
router.get('/meta', requireAuth, wrap(async (req, res) => {
  const [branches, warehouses, items] = await Promise.all([
    Branch.find({ active: true }).sort({ seriesOffset: 1 }).lean(),
    Warehouse.find({ active: true }).sort({ code: 1 }).lean(),
    Item.find({}).select('prices group').lean(),
  ]);
  const priceLists = [...new Set(items.flatMap((i) => Object.keys(i.prices || {})))];
  res.json({
    company: companyDetails(req.company),
    branches: branches.map((b) => ({ code: b.code, name: b.name, state: b.state, stateCode: b.stateCode, defaultWarehouse: b.defaultWarehouse })),
    warehouses: warehouses.map((w) => ({ code: w.code, name: w.name, branch: w.branch })),
    priceLists: priceLists.length ? priceLists : ['Dealer', 'Distributor', 'Contractor', 'Retail'],
    itemGroups: [...new Set(items.map((i) => i.group).filter(Boolean))].sort(),
    docTypes: DOC_META,
    inventoryTypes: INVENTORY_META,
    permissionScreens: PERMISSION_SCREENS,
    permissionColumns: PERMISSION_COLUMNS,
    retreadStages: RT_STAGES,
  });
}));

export default router;
