import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { AuditLog, Branch, PERMISSION_SCREENS, Role, User } from '../models/index.js';
import { can } from '../middleware/auth.js';
import { bad, escapeRe, forbidden, notFound, num, toDate, addDays, wrap } from '../lib/util.js';
import { audit } from '../services/audit.js';
import { companyUsers } from '../services/companies.js';

const router = Router();

/* ------------------------------------------------------------------ users */

/**
 * A person has one sign-in for the whole group and a role and branch in each company they work in.
 * This screen shows and changes only what belongs to the company the administrator is signed in to.
 */
router.get('/users', can('users', 'View'), wrap(async (req, res) => {
  const [users, roles] = await Promise.all([companyUsers(req.company.code), Role.find({}).sort({ createdAt: 1 }).lean()]);
  res.json({
    users: users.map((u) => ({ id: u.id, name: u.name, userName: u.username, role: u.role, branch: u.branch, active: u.active, lastSignIn: u.lastSignIn, companies: u.companies, permissions: u.permissions, superAdmin: u.superAdmin })),
    roles: roles.map((r) => ({ name: r.name, isAdmin: r.isAdmin, permissions: r.permissions || {} })),
  });
}));

async function checkRoleAndBranch(role, branch) {
  if (role !== undefined && !(await Role.exists({ name: role }))) throw bad('Choose a role', { field: 'role' });
  if (branch !== undefined && branch !== 'All branches' && !(await Branch.exists({ name: branch }))) throw bad('Choose a branch', { field: 'branch' });
}

router.post('/users', can('users', 'Manage'), wrap(async (req, res) => {
  const b = req.body || {};
  const company = req.company.code;
  const username = String(b.userName || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) throw bad('User name needs 3–30 letters, digits, dots or dashes', { field: 'userName' });
  const branch = b.branch || 'All branches';
  if (!b.role) throw bad('Choose a role', { field: 'role' });
  await checkRoleAndBranch(b.role, branch);
  const known = await User.findOne({ username });

  if (known) {
    if (known.access.some((x) => x.company === company)) throw bad(`"${username}" is already a user of ${req.company.name}`, { field: 'userName' });
    // someone of another company: they keep their sign-in and get a role here
    if (!b.existing) throw bad(`"${username}" already signs in to another company. Tick "Already has a sign-in" to give that person a role here.`, { field: 'userName', existing: true });
    known.access.push({ company, role: b.role, branch, active: true });
    await known.save();
    await audit(req, 'User change', `User: ${username}`, `Given access as ${b.role}, ${branch}. Keeps the sign-in they already have.`, { kind: 'user', id: username });
    return res.status(201).json({ id: String(known._id), existing: true });
  }

  if (b.existing) throw bad(`Nobody signs in as "${username}" yet. Untick "Already has a sign-in" to add them.`, { field: 'userName' });
  const name = String(b.name || '').trim();
  if (!name) throw bad("Type the person's name", { field: 'name' });
  if (String(b.password || '').length < 4) throw bad('The password needs at least 4 characters', { field: 'password' });
  const user = await User.create({
    username, name, passwordHash: await bcrypt.hash(String(b.password), 10),
    access: [{ company, role: b.role, branch, active: true }],
  });
  await audit(req, 'User change', `User: ${username}`, `Added as ${b.role}, ${branch}.`, { kind: 'user', id: username });
  return res.status(201).json({ id: String(user._id) });
}));

router.put('/users/:id', can('users', 'Manage'), wrap(async (req, res) => {
  const company = req.company.code;
  const user = await User.findById(req.params.id).catch(() => null);
  const access = user?.access.find((x) => x.company === company);
  if (!user || !access) throw notFound('User');
  const b = req.body || {};
  const changes = [];
  const self = String(user._id) === req.user.id;
  // superadmin > admin > user: a company admin cannot change a superadmin
  if (user.platformAdmin && !req.user.platformAdmin) throw forbidden('Only a super admin can change a super admin.');
  await checkRoleAndBranch(b.role, b.branch);
  if (b.name !== undefined && String(b.name).trim() && b.name !== user.name) { user.name = String(b.name).trim(); changes.push('Name changed.'); }
  if (b.role !== undefined && b.role !== access.role) {
    if (self) throw bad('You cannot change your own role');
    changes.push(`Role ${access.role} → ${b.role}.`); access.role = b.role;
    // a new role starts from that role's access, unless this request also sets the user's own
    if (b.permissions === undefined && access.permissions) { access.permissions = undefined; changes.push('Screen access back to the role.'); }
  }
  if (b.permissions !== undefined) {
    if (self) throw bad('You cannot change your own screen access');
    const role = await Role.findOne({ name: access.role }).lean();
    const before = access.permissions || role?.permissions || {};
    if (role?.isAdmin) throw bad('The Administrator role always has every screen. Choose another role to limit access.');
    if (b.permissions === null) {
      if (access.permissions) { access.permissions = undefined; changes.push(`Screen access back to the ${access.role} role.`); }
    } else {
      const after = cleanPermissions(b.permissions);
      const diff = permissionDiff(before, after);
      if (diff.length) { access.permissions = after; changes.push(...diff); }
    }
  }
  if (b.branch !== undefined && b.branch !== access.branch) { changes.push(`Branch ${access.branch} → ${b.branch}.`); access.branch = b.branch; }
  if (b.active !== undefined && !!b.active !== (access.active !== false)) {
    if (self) throw bad('You cannot switch yourself off');
    access.active = !!b.active; changes.push(`Can sign in switched ${access.active ? 'on' : 'off'}.`);
  }
  if (b.password !== undefined && b.password !== '') {
    if (String(b.password).length < 4) throw bad('The password needs at least 4 characters', { field: 'password' });
    user.passwordHash = await bcrypt.hash(String(b.password), 10);
    changes.push(user.access.length > 1 ? 'Password reset (the same password opens every company).' : 'Password reset.');
  }
  // never leave the company without an administrator who can sign in
  const admins = (await Role.find({ isAdmin: true }).lean()).map((r) => r.name);
  const others = await User.countDocuments({ _id: { $ne: user._id }, access: { $elemMatch: { company, role: { $in: admins }, active: { $ne: false } } } });
  if (!others && !(admins.includes(access.role) && access.active !== false)) throw bad('At least one administrator must be able to sign in');
  user.markModified('access');
  await user.save();
  if (changes.length) await audit(req, 'User change', `User: ${user.username}`, changes.join(' '), { kind: 'user', id: user.username });
  res.json({ ok: true });
}));

/* ------------------------------------------------------------------ roles */

/** "Ticked Sales Orders – Add." for each tick that differs. */
function permissionDiff(before, after) {
  const diff = [];
  for (const s of PERMISSION_SCREENS) {
    for (const a of s.actions) {
      const was = !!before[s.key]?.includes(a); const is = !!after[s.key]?.includes(a);
      if (was !== is) diff.push(`${is ? 'Ticked' : 'Unticked'} ${s.screen} – ${a}.`);
    }
  }
  return diff;
}

function cleanPermissions(input) {
  const out = {};
  for (const s of PERMISSION_SCREENS) {
    const picked = Array.isArray(input?.[s.key]) ? input[s.key].filter((a) => s.actions.includes(a)) : [];
    if (picked.length) out[s.key] = [...new Set(picked)];
  }
  return out;
}

router.put('/roles/:name', can('users', 'Manage'), wrap(async (req, res) => {
  const role = await Role.findOne({ name: req.params.name });
  if (!role) throw notFound('Role');
  if (role.isAdmin) throw bad('The Administrator role always has every permission');
  const before = role.permissions || {};
  const after = cleanPermissions(req.body?.permissions);
  const diff = [];
  for (const s of PERMISSION_SCREENS) {
    for (const a of s.actions) {
      const was = !!before[s.key]?.includes(a); const is = !!after[s.key]?.includes(a);
      if (was !== is) diff.push(`${is ? 'Ticked' : 'Unticked'} ${s.screen} – ${a}.`);
    }
  }
  role.permissions = after;
  role.markModified('permissions');
  await role.save();
  if (diff.length) await audit(req, 'Role change', `Role: ${role.name}`, diff.join(' '), { kind: 'role', id: role.name });
  res.json({ role: { name: role.name, permissions: after } });
}));

router.post('/roles', can('users', 'Manage'), wrap(async (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (name.length < 3) throw bad('Role name needs at least 3 characters', { field: 'name' });
  if (await Role.exists({ name: new RegExp(`^${escapeRe(name)}$`, 'i') })) throw bad(`Role "${name}" already exists`, { field: 'name' });
  const role = await Role.create({ name, isAdmin: false, permissions: cleanPermissions(req.body?.permissions || { dash: ['View'] }) });
  await audit(req, 'Role change', `Role: ${name}`, 'Role added.', { kind: 'role', id: name });
  res.status(201).json({ role: { name: role.name, permissions: role.permissions } });
}));

/* ------------------------------------------------------------ audit trail */

router.get('/audit', can('audit', 'View'), wrap(async (req, res) => {
  const f = {};
  if (req.query.who && req.query.who !== 'all') f.who = String(req.query.who);
  if (req.query.action && req.query.action !== 'all') f.action = String(req.query.action);
  const from = toDate(req.query.from, 'From');
  const to = toDate(req.query.to, 'To');
  if (from || to) f.at = { ...(from ? { $gte: from } : {}), ...(to ? { $lt: addDays(to, 1) } : {}) };
  if (req.query.q) {
    const re = new RegExp(escapeRe(req.query.q), 'i');
    f.$or = [{ document: re }, { what: re }];
  }
  const limit = Math.min(200, Math.max(1, num(req.query.limit, 20)));
  const page = Math.max(1, num(req.query.page, 1));
  const [rows, total, whos, actions] = await Promise.all([
    AuditLog.find(f).sort({ at: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    AuditLog.countDocuments(f),
    AuditLog.distinct('who'),
    AuditLog.distinct('action'),
  ]);
  res.json({ rows, total, page, limit, whos: whos.sort(), actions: actions.sort() });
}));

export default router;
