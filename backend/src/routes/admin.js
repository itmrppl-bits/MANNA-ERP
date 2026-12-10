import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { AuditLog, Branch, PERMISSION_SCREENS, Role, User } from '../models/index.js';
import { can } from '../middleware/auth.js';
import { bad, escapeRe, notFound, num, toDate, addDays, wrap } from '../lib/util.js';
import { audit } from '../services/audit.js';

const router = Router();

/* ------------------------------------------------------------------ users */

router.get('/users', can('users', 'View'), wrap(async (_req, res) => {
  const [users, roles] = await Promise.all([User.find({}).sort({ createdAt: 1 }).lean(), Role.find({}).sort({ createdAt: 1 }).lean()]);
  res.json({
    users: users.map((u) => ({ id: String(u._id), name: u.name, userName: u.username, role: u.role, branch: u.branch, active: u.active, lastSignIn: u.lastSignIn })),
    roles: roles.map((r) => ({ name: r.name, isAdmin: r.isAdmin, permissions: r.permissions || {} })),
  });
}));

async function checkRoleAndBranch(role, branch) {
  if (role !== undefined && !(await Role.exists({ name: role }))) throw bad('Choose a role', { field: 'role' });
  if (branch !== undefined && branch !== 'All branches' && !(await Branch.exists({ name: branch }))) throw bad('Choose a branch', { field: 'branch' });
}

router.post('/users', can('users', 'Manage'), wrap(async (req, res) => {
  const b = req.body || {};
  const username = String(b.userName || '').trim().toLowerCase();
  const name = String(b.name || '').trim();
  if (!/^[a-z0-9._-]{3,30}$/.test(username)) throw bad('User name needs 3–30 letters, digits, dots or dashes', { field: 'userName' });
  if (!name) throw bad('Type the person\'s name', { field: 'name' });
  if (String(b.password || '').length < 4) throw bad('The password needs at least 4 characters', { field: 'password' });
  if (await User.exists({ username })) throw bad(`User name "${username}" is taken`, { field: 'userName' });
  await checkRoleAndBranch(b.role, b.branch || 'All branches');
  const user = await User.create({ username, name, role: b.role, branch: b.branch || 'All branches', active: true, passwordHash: await bcrypt.hash(String(b.password), 10) });
  await audit(req, 'User change', `User: ${username}`, `Added as ${user.role}, ${user.branch}.`, { kind: 'user', id: username });
  res.status(201).json({ id: String(user._id) });
}));

router.put('/users/:id', can('users', 'Manage'), wrap(async (req, res) => {
  const user = await User.findById(req.params.id).catch(() => null);
  if (!user) throw notFound('User');
  const b = req.body || {};
  const changes = [];
  await checkRoleAndBranch(b.role, b.branch);
  if (b.name !== undefined && String(b.name).trim() && b.name !== user.name) { user.name = String(b.name).trim(); changes.push('Name changed.'); }
  if (b.role !== undefined && b.role !== user.role) {
    if (String(user._id) === req.user.id) throw bad('You cannot change your own role');
    changes.push(`Role ${user.role} → ${b.role}.`); user.role = b.role;
  }
  if (b.branch !== undefined && b.branch !== user.branch) { changes.push(`Branch ${user.branch} → ${b.branch}.`); user.branch = b.branch; }
  if (b.active !== undefined && !!b.active !== user.active) {
    if (String(user._id) === req.user.id) throw bad('You cannot switch yourself off');
    user.active = !!b.active; changes.push(`Can sign in switched ${user.active ? 'on' : 'off'}.`);
  }
  if (b.password !== undefined && b.password !== '') {
    if (String(b.password).length < 4) throw bad('The password needs at least 4 characters', { field: 'password' });
    user.passwordHash = await bcrypt.hash(String(b.password), 10); changes.push('Password reset.');
  }
  // never leave the system without an administrator who can sign in
  const admins = (await Role.find({ isAdmin: true }).lean()).map((r) => r.name);
  const others = await User.countDocuments({ _id: { $ne: user._id }, role: { $in: admins }, active: true });
  if (!others && !(admins.includes(user.role) && user.active)) throw bad('At least one administrator must be able to sign in');
  await user.save();
  if (changes.length) await audit(req, 'User change', `User: ${user.username}`, changes.join(' '), { kind: 'user', id: user.username });
  res.json({ ok: true });
}));

/* ------------------------------------------------------------------ roles */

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
