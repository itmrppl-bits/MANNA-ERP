import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { Company, Role, User } from '../models/index.js';
import { runInCompany } from '../lib/tenant.js';
import { forbidden, HttpError } from '../lib/util.js';

/** The token names the user and the company they are working in. Switching company gives a new token. */
export function signToken(user, companyCode) {
  return jwt.sign({ sub: String(user._id), u: user.username, c: companyCode }, config.jwtSecret, { expiresIn: config.jwtExpires });
}

/**
 * What the screens need to know about the signed-in user in one company.
 * Reads the role from the company's database, so call it inside runInCompany().
 */
export async function sessionOf(user, access, company) {
  const role = await Role.findOne({ name: access.role }).lean();
  return {
    id: String(user._id), username: user.username, name: user.name, role: access.role,
    branch: access.branch || 'All branches',
    // a user's own ticks (set on their form) replace the role's; the Administrator role always has everything
    isAdmin: !!role?.isAdmin, permissions: (!role?.isAdmin && access.permissions) || role?.permissions || {},
    platformAdmin: !!user.platformAdmin,
    company: { code: company.code, name: company.name },
  };
}

/**
 * Every /api route except sign-in needs a valid token of a user who may still work in the company
 * the token names. The rest of the request then runs inside that company's database.
 */
export async function requireAuth(req, _res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw new HttpError(401, 'Sign in to continue');
    let payload;
    try { payload = jwt.verify(token, config.jwtSecret); } catch { throw new HttpError(401, 'Your sign-in has ended. Sign in again.'); }
    const user = await User.findById(payload.sub).lean();
    if (!user) throw new HttpError(401, 'This user no longer exists');
    const company = payload.c ? await Company.findOne({ code: payload.c }).lean() : null;
    if (!company || !company.active) throw new HttpError(401, 'This company is switched off. Sign in again.');
    const access = (user.access || []).find((a) => a.company === company.code);
    if (!access || access.active === false) throw new HttpError(401, `You are switched off in ${company.name}. Ask your administrator to switch you back on.`);
    await runInCompany(company, async () => {
      req.company = company;
      req.user = await sessionOf(user, access, company);
      next();
    });
  } catch (err) { next(err); }
}

export const allowed = (user, screen, action) => !!user && (user.isAdmin || !!user.permissions?.[screen]?.includes(action));

/** Route guard: the role must have this action ticked for this screen in Users & Roles. */
export const can = (screen, action) => (req, _res, next) =>
  (allowed(req.user, screen, action) ? next() : next(forbidden(`Your role (${req.user?.role}) may not do this. Ask an administrator for "${action}" on this screen.`)));

/** Route guard: only someone who looks after all companies. */
export const platformOnly = (req, _res, next) =>
  (req.user?.platformAdmin ? next() : next(forbidden('Only a company administrator of the whole group may do this.')));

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
