import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { Role, User } from '../models/index.js';
import { forbidden, HttpError } from '../lib/util.js';

export function signToken(user) {
  return jwt.sign({ sub: String(user._id), u: user.username }, config.jwtSecret, { expiresIn: config.jwtExpires });
}

/** What the screens need to know about the signed-in user. */
export async function sessionOf(user) {
  const role = await Role.findOne({ name: user.role }).lean();
  return {
    id: String(user._id), username: user.username, name: user.name, role: user.role,
    branch: user.branch || 'All branches',
    isAdmin: !!role?.isAdmin, permissions: role?.permissions || {},
  };
}

/** Every /api route except sign-in needs a valid token of a user who is still switched on. */
export async function requireAuth(req, _res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw new HttpError(401, 'Sign in to continue');
    let payload;
    try { payload = jwt.verify(token, config.jwtSecret); } catch { throw new HttpError(401, 'Your sign-in has ended. Sign in again.'); }
    const user = await User.findById(payload.sub).lean();
    if (!user) throw new HttpError(401, 'This user no longer exists');
    if (!user.active) throw new HttpError(401, 'This user is switched off. Ask your administrator to switch you back on.');
    req.user = await sessionOf(user);
    next();
  } catch (err) { next(err); }
}

export const allowed = (user, screen, action) => !!user && (user.isAdmin || !!user.permissions?.[screen]?.includes(action));

/** Route guard: the role must have this action ticked for this screen in Users & Roles. */
export const can = (screen, action) => (req, _res, next) =>
  (allowed(req.user, screen, action) ? next() : next(forbidden(`Your role (${req.user?.role}) may not do this. Ask an administrator for "${action}" on this screen.`)));

/**
 * One-branch users may open and change only their own branch's records, also when they type a number
 * into the address bar. Used as `router.param(name, ownBranchOnly(...))`: `branchOf(req)` answers the
 * record's branch, or nothing when there is no such record (the route then answers "not found" itself).
 */
export const ownBranchOnly = (branchOf) => async (req, _res, next) => {
  try {
    if (!req.user || !req.user.branch || req.user.branch === 'All branches') return next();
    const branch = await branchOf(req);
    if (branch && branch !== req.user.branch) return next(forbidden(`This record belongs to the ${branch} branch. You work in ${req.user.branch}.`));
    return next();
  } catch (err) { return next(err); }
};

/** One-branch users see only their branch; others may pick one in the top bar. null = all. */
export function branchScope(req) {
  if (req.user.branch && req.user.branch !== 'All branches') return req.user.branch;
  const b = req.query.branch;
  return b && b !== 'All branches' && b !== 'all' ? String(b) : null;
}
