import mongoose from 'mongoose';
import { Branch, Company, GLAccount, Item, PostingPeriod, Role, User, Warehouse } from '../models/index.js';
import { buildCompanyIndexes, dropCompanyDatabase, runInCompany } from '../lib/tenant.js';
import { bad, today } from '../lib/util.js';
import { glAccounts, items, roles } from '../seed/data.js';

/** GST state codes, printed with the place of supply. */
export const GST_STATES = {
  'Jammu and Kashmir': '01', 'Himachal Pradesh': '02', Punjab: '03', Chandigarh: '04', Uttarakhand: '05', Haryana: '06', Delhi: '07',
  Rajasthan: '08', 'Uttar Pradesh': '09', Bihar: '10', Sikkim: '11', 'Arunachal Pradesh': '12', Nagaland: '13', Manipur: '14', Mizoram: '15',
  Tripura: '16', Meghalaya: '17', Assam: '18', 'West Bengal': '19', Jharkhand: '20', Odisha: '21', Chhattisgarh: '22', 'Madhya Pradesh': '23',
  Gujarat: '24', 'Dadra and Nagar Haveli and Daman and Diu': '26', Maharashtra: '27', Karnataka: '29', Goa: '30', Lakshadweep: '31',
  Kerala: '32', 'Tamil Nadu': '33', Puducherry: '34', 'Andaman and Nicobar Islands': '35', Telangana: '36', 'Andhra Pradesh': '37', Ladakh: '38',
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The company's database sits beside the main one: manna_erp → manna_erp_<code>. */
export const dbNameFor = (code) => `${mongoose.connection.name}_${String(code).toLowerCase()}`;

/** The invoice footer: PAN, bank account, jurisdiction, declaration and terms (Administration › Companies). */
export const printDetails = (c) => ({
  pan: c.pan || '',
  bank: { name: c.bank?.name || '', branch: c.bank?.branch || '', accountNo: c.bank?.accountNo || '', ifsc: c.bank?.ifsc || '' },
  jurisdiction: c.jurisdiction || '', declaration: c.declaration || '', invoiceTerms: c.invoiceTerms || '',
});

/** What screens and printed documents may know about the company. */
export const companyDetails = (c) => ({
  code: c.code, name: c.name, address: c.address || '', gstin: c.gstin || '',
  // printed with the GST state code in front: 32 – Kerala
  state: GST_STATES[c.state] ? `${GST_STATES[c.state]} – ${c.state}` : c.state || '',
  ...printDetails(c),
});

/** The companies a user can work in right now: their access is on and the company is switched on. */
export async function companiesOf(user) {
  const codes = (user.access || []).filter((a) => a.active !== false).map((a) => a.company);
  if (!codes.length) return [];
  const rows = await Company.find({ code: { $in: codes }, active: true }).sort({ name: 1 }).lean();
  return rows.map((c) => ({ code: c.code, name: c.name }));
}

/** The people of one company, with their role and branch there. */
export async function companyUsers(code, { activeOnly = false } = {}) {
  const users = await User.find({ 'access.company': code }).sort({ createdAt: 1 }).lean();
  return users
    .map((u) => {
      const a = u.access.find((x) => x.company === code);
      return {
        id: String(u._id), name: u.name, username: u.username, role: a.role, branch: a.branch || 'All branches',
        active: a.active !== false, lastSignIn: u.lastSignIn, companies: u.access.length,
        /** this user's own screen access, or null when it follows the role */
        permissions: a.permissions || null,
        /** superadmin: looks after every company; only another superadmin may change them */
        superAdmin: !!u.platformAdmin,
      };
    })
    .filter((u) => !activeOnly || u.active);
}

/** Last and this fiscal year (April–March), one posting period a month. */
export function fiscalPeriods(T = today()) {
  const fyStart = T.getUTCMonth() >= 3 ? T.getUTCFullYear() : T.getUTCFullYear() - 1;
  const rows = [];
  for (const y of [fyStart - 1, fyStart]) {
    for (let i = 0; i < 12; i += 1) {
      const from = new Date(Date.UTC(y, 3 + i, 1));
      const to = new Date(Date.UTC(y, 4 + i, 0));
      rows.push({
        period: `${MONTHS[from.getUTCMonth()]} ${from.getUTCFullYear()}`, from, to, status: 'Unlocked',
        fiscalYear: `FY ${y}-${String(y + 1).slice(2)}`,
      });
    }
  }
  return rows;
}

/** The accounts the system posts to by itself, without the sample company's branch names. */
function startingChart(branchNames) {
  const hasGujarat = branchNames.includes('Gujarat');
  const gujaratOnly = new Set(['110150', '110300', '410200']);
  const plain = { 110100: 'Cash in Hand', 110200: 'Bank – Current account', 410100: 'Sales' };
  return glAccounts
    .filter((a) => hasGujarat || !gujaratOnly.has(a.code))
    .map((a) => (plain[a.code] && !hasGujarat ? { ...a, name: plain[a.code] } : a));
}

function cleanBranches(input) {
  const rows = (Array.isArray(input) ? input : []).filter((b) => b && String(b.name || '').trim());
  if (!rows.length) throw bad('Add at least one branch', { field: 'branches' });
  if (rows.length > 20) throw bad('A company can start with up to 20 branches', { field: 'branches' });
  const names = new Set();
  const codes = new Set();
  return rows.map((b, i) => {
    const name = String(b.name).trim();
    const state = String(b.state || '').trim();
    if (name === 'All branches') throw bad('"All branches" cannot be a branch name', { field: 'branches' });
    if (names.has(name.toLowerCase())) throw bad(`Branch "${name}" is listed twice`, { field: 'branches' });
    if (!GST_STATES[state]) throw bad(`Choose the state of branch "${name}"`, { field: 'branches' });
    names.add(name.toLowerCase());
    const letters = name.toUpperCase().replace(/[^A-Z0-9]/g, '') || `B${i + 1}`;
    let code = letters.slice(0, 2);
    for (let n = 3; codes.has(code) && n <= letters.length; n += 1) code = letters.slice(0, n);
    if (codes.has(code)) code = `${letters.slice(0, 2)}${i + 1}`;
    codes.add(code);
    return { code, name, state, stateCode: GST_STATES[state], seriesOffset: i * 100000, defaultWarehouse: `${code}-MAIN` };
  });
}

/**
 * What every company needs before its first document: roles, branches with a main warehouse each,
 * the chart of accounts, posting periods and the two retread services. Call inside runInCompany().
 */
export async function setupCompany(branchRows) {
  await buildCompanyIndexes();
  await Role.insertMany(roles);
  await Branch.insertMany(branchRows);
  await Warehouse.insertMany(branchRows.map((b) => ({ code: b.defaultWarehouse, name: `${b.name} main warehouse`, branch: b.name })));
  await GLAccount.insertMany(startingChart(branchRows.map((b) => b.name)));
  await PostingPeriod.insertMany(fiscalPeriods());
  await Item.insertMany(items.filter((i) => i.code.startsWith('SRV-')));
}

/** Add a company with its own empty database. The person adding it becomes its first administrator. */
export async function createCompany(input, by) {
  const code = String(input.code || '').trim().toUpperCase();
  const name = String(input.name || '').trim();
  if (!/^[A-Z][A-Z0-9]{1,9}$/.test(code)) throw bad('The code needs 2–10 letters or digits and starts with a letter', { field: 'code' });
  if (!name) throw bad('Type the company name', { field: 'name' });
  if (await Company.exists({ code })) throw bad(`Company code ${code} is already used`, { field: 'code' });
  if (await Company.exists({ name: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') })) throw bad(`A company named "${name}" already exists`, { field: 'name' });
  const state = String(input.state || '').trim();
  if (state && !GST_STATES[state]) throw bad('Choose the state', { field: 'state' });
  const gstin = String(input.gstin || '').trim().toUpperCase();
  if (gstin && !/^[0-9]{2}[A-Z0-9]{13}$/.test(gstin)) throw bad('A GSTIN has 15 characters and starts with the two-digit state code', { field: 'gstin' });
  const branchRows = cleanBranches(input.branches);

  const company = await Company.create({
    code, name, dbName: dbNameFor(code), address: String(input.address || '').trim() || undefined,
    gstin: gstin || undefined, state: state || branchRows[0].state, active: true, createdBy: by?.username,
  });
  try {
    await runInCompany(company.toObject(), () => setupCompany(branchRows));
  } catch (err) {
    // leave nothing half-made behind
    await Company.deleteOne({ _id: company._id });
    await dropCompanyDatabase(company.dbName).catch(() => {});
    throw err;
  }
  if (by?.id) {
    await User.updateOne({ _id: by.id, 'access.company': { $ne: code } }, { $push: { access: { company: code, role: 'Administrator', branch: 'All branches', active: true } } });
  }
  return company.toObject();
}
