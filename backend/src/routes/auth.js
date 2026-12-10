import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { Approval, Branch, DOC_META, INVENTORY_META, Item, PERMISSION_COLUMNS, PERMISSION_SCREENS, RT_STAGES, User, Warehouse } from '../models/index.js';
import { requireAuth, sessionOf, signToken, branchScope } from '../middleware/auth.js';
import { HttpError, bad, wrap } from '../lib/util.js';
import { audit } from '../services/audit.js';

const router = Router();

/** Public: what the sign-in screen may show before anyone is signed in. */
router.get('/config', (_req, res) => {
  res.json({ company: config.company.name, demo: config.demoMode });
});

router.post('/login', wrap(async (req, res) => {
  const username = String(req.body?.username || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (!username || !password) throw bad('Type your user name and password');
  const user = await User.findOne({ username }).select('+passwordHash');
  // same answer for a wrong name and a wrong password
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw new HttpError(401, 'User name or password is not right');
  if (!user.active) throw new HttpError(401, 'This user is switched off. Ask your administrator to switch you back on.');
  user.lastSignIn = new Date();
  await user.save();
  const session = await sessionOf(user);
  await audit({ user: session }, 'Sign in', `User: ${user.username}`, 'Signed in.', { kind: 'user', id: user.username });
  res.json({ token: signToken(user), user: session });
}));

router.get('/me', requireAuth, wrap(async (req, res) => {
  const f = { status: 'pending' };
  const scope = branchScope(req);
  if (scope) f.branch = scope;
  res.json({ user: req.user, approvalsWaiting: await Approval.countDocuments(f) });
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
router.get('/meta', requireAuth, wrap(async (_req, res) => {
  const [branches, warehouses, items] = await Promise.all([
    Branch.find({ active: true }).sort({ seriesOffset: 1 }).lean(),
    Warehouse.find({ active: true }).sort({ code: 1 }).lean(),
    Item.find({}).select('prices group').lean(),
  ]);
  const priceLists = [...new Set(items.flatMap((i) => Object.keys(i.prices || {})))];
  res.json({
    company: config.company,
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
