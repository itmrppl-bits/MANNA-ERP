import { Router } from 'express';
import { Company, User } from '../models/index.js';
import { platformOnly } from '../middleware/auth.js';
import { bad, notFound, wrap } from '../lib/util.js';
import { audit } from '../services/audit.js';
import { GST_STATES, createCompany, printDetails } from '../services/companies.js';

const router = Router();

const row = (c, users) => ({
  code: c.code, name: c.name, address: c.address || '', gstin: c.gstin || '', state: c.state || '', active: c.active, ...printDetails(c),
  database: c.dbName, users, createdAt: c.createdAt, createdBy: c.createdBy,
});

/** Every company of the group, for the person who looks after all of them. */
router.get('/companies', platformOnly, wrap(async (_req, res) => {
  const [companies, counts] = await Promise.all([
    Company.find({}).sort({ createdAt: 1 }).lean(),
    User.aggregate([{ $unwind: '$access' }, { $match: { 'access.active': { $ne: false } } }, { $group: { _id: '$access.company', n: { $sum: 1 } } }]),
  ]);
  const byCode = Object.fromEntries(counts.map((c) => [c._id, c.n]));
  res.json({ rows: companies.map((c) => row(c, byCode[c.code] || 0)), states: Object.keys(GST_STATES).sort() });
}));

/** Add a company. It gets its own empty database with roles, branches, accounts and posting periods. */
router.post('/companies', platformOnly, wrap(async (req, res) => {
  const company = await createCompany(req.body || {}, req.user);
  await audit(req, 'Add', `Company ${company.code}`, `${company.name} added with its own database.`, { kind: 'company', id: company.code });
  res.status(201).json({ company: row(company, 1) });
}));

/** Change what is printed on documents, or switch a company off. Its data is kept. */
router.put('/companies/:code', platformOnly, wrap(async (req, res) => {
  const company = await Company.findOne({ code: String(req.params.code).toUpperCase() });
  if (!company) throw notFound(`Company ${req.params.code}`);
  const b = req.body || {};
  const changes = [];
  if (b.name !== undefined && String(b.name).trim() !== company.name) {
    if (!String(b.name).trim()) throw bad('Type the company name', { field: 'name' });
    company.name = String(b.name).trim(); changes.push('Name changed.');
  }
  if (b.address !== undefined && String(b.address).trim() !== (company.address || '')) { company.address = String(b.address).trim(); changes.push('Address changed.'); }
  if (b.gstin !== undefined && String(b.gstin).trim().toUpperCase() !== (company.gstin || '')) {
    const gstin = String(b.gstin).trim().toUpperCase();
    if (gstin && !/^[0-9]{2}[A-Z0-9]{13}$/.test(gstin)) throw bad('A GSTIN has 15 characters and starts with the two-digit state code', { field: 'gstin' });
    company.gstin = gstin; changes.push('GSTIN changed.');
  }
  if (b.state !== undefined && b.state !== (company.state || '')) {
    if (b.state && !GST_STATES[b.state]) throw bad('Choose the state', { field: 'state' });
    company.state = b.state; changes.push('State changed.');
  }
  // the invoice footer
  if (b.pan !== undefined && String(b.pan).trim().toUpperCase() !== (company.pan || '')) {
    const pan = String(b.pan).trim().toUpperCase();
    if (pan && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(pan)) throw bad('A PAN has 10 characters: five letters, four digits, one letter', { field: 'pan' });
    company.pan = pan; changes.push('PAN changed.');
  }
  if (b.bank !== undefined) {
    const bank = { name: '', branch: '', accountNo: '', ifsc: '', ...Object.fromEntries(Object.entries(b.bank || {}).map(([k, v]) => [k, String(v ?? '').trim()])) };
    bank.ifsc = bank.ifsc.toUpperCase();
    if (bank.ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(bank.ifsc)) throw bad('An IFSC has 11 characters, like CNRB0014301', { field: 'ifsc' });
    const was = company.bank || {};
    if (['name', 'branch', 'accountNo', 'ifsc'].some((k) => (was[k] || '') !== bank[k])) {
      company.bank = { name: bank.name, branch: bank.branch, accountNo: bank.accountNo, ifsc: bank.ifsc }; changes.push('Bank details changed.');
    }
  }
  for (const [key, label] of [['jurisdiction', 'Jurisdiction'], ['declaration', 'Declaration'], ['invoiceTerms', 'Invoice terms']]) {
    if (b[key] !== undefined && String(b[key]).trim().slice(0, 500) !== (company[key] || '')) {
      company[key] = String(b[key]).trim().slice(0, 500); changes.push(`${label} changed.`);
    }
  }
  if (b.active !== undefined && !!b.active !== company.active) {
    if (!b.active && company.code === req.company.code) throw bad('You are signed in to this company. Switch to another company first, then switch this one off.');
    company.active = !!b.active; changes.push(`Switched ${company.active ? 'on' : 'off'}.`);
  }
  await company.save();
  if (changes.length) await audit(req, 'Update', `Company ${company.code}`, changes.join(' '), { kind: 'company', id: company.code });
  res.json({ company: row(company.toObject(), undefined) });
}));

export default router;
