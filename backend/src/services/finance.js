import { GLAccount, JournalEntry, PostingPeriod } from '../models/index.js';
import { bad, dmy, round2 } from '../lib/util.js';
import { nextJournalNumber } from './numbering.js';

/** The accounts the system posts to by itself. All exist in the seeded chart of accounts. */
export const ACC = {
  cash: '110100',
  bank: '110200',
  receivable: '120100',
  inventory: '130100',
  /** production: materials issued to an order sit here until the product is received */
  wip: '130200',
  payable: '210100',
  grni: '210200',
  outputCgst: '220310',
  outputSgst: '220320',
  outputIgst: '220330',
  inputTax: '220400',
  advances: '220500',
  salesKerala: '410100',
  salesGujarat: '410200',
  serviceIncome: '410300',
  cogs: '510100',
  purchases: '510200',
  writeOff: '510400',
  rounding: '590100',
  /** the default account of a Fuel Entry */
  fuel: '520400',
  /** fixed assets: cost, accumulated depreciation, the depreciation expense, loss or gain on sale */
  assetCost: '150100',
  accDep: '159100',
  depreciation: '530100',
  disposal: '530200',
};

export const salesAccount = (branch) => (branch === 'Gujarat' ? ACC.salesGujarat : ACC.salesKerala);

/**
 * A document may post only into a period that allows it.
 * kind 'sales' may still post into "Locked except sales".
 */
export async function assertPeriodOpen(date, kind = 'other') {
  const count = await PostingPeriod.estimatedDocumentCount();
  if (!count) return;
  const p = await PostingPeriod.findOne({ from: { $lte: date }, to: { $gte: date } }).lean();
  if (!p) throw bad(`No posting period covers ${dmy(date)}. Add the period under Financials › Posting Periods.`);
  if (p.status === 'Unlocked') return;
  if (p.status === 'Locked except sales' && kind === 'sales') return;
  throw bad(`Posting period ${p.period} is ${p.status.toLowerCase()}. Choose a posting date in an unlocked period.`);
}

/**
 * Post a balanced journal entry and move the account balances (debit-positive).
 * lines: [{ account, debit, credit, bpCode?, bpName? }] – zero lines are dropped.
 */
export async function postJournal({ postingDate, dueDate, branch, remarks, origin, lines, createdBy, manual = false }) {
  const clean = lines
    .map((l) => ({ ...l, debit: round2(l.debit || 0), credit: round2(l.credit || 0) }))
    .filter((l) => l.debit !== 0 || l.credit !== 0);
  if (clean.length < 2) {
    if (manual) throw bad('A journal entry needs at least two rows with amounts');
    return null;
  }
  const debit = round2(clean.reduce((t, l) => t + l.debit, 0));
  const credit = round2(clean.reduce((t, l) => t + l.credit, 0));
  if (debit !== credit) {
    throw bad(`Journal entry does not balance: debit ${debit.toFixed(2)}, credit ${credit.toFixed(2)}`);
  }
  const codes = [...new Set(clean.map((l) => l.account))];
  const accounts = await GLAccount.find({ code: { $in: codes } }).lean();
  const byCode = new Map(accounts.map((a) => [a.code, a]));
  for (const l of clean) {
    const a = byCode.get(l.account);
    if (!a) throw bad(`G/L account ${l.account} does not exist`);
    if (a.type !== 'Active') throw bad(`G/L account ${l.account} – ${a.name} is a title account; post to an active account`);
    l.name = a.name;
  }
  const number = await nextJournalNumber();
  const je = await JournalEntry.create({ number, branch, postingDate, dueDate, remarks, origin, manual, lines: clean, total: debit, createdBy });
  await GLAccount.bulkWrite(clean.map((l) => ({
    updateOne: { filter: { code: l.account }, update: { $inc: { balance: round2(l.debit - l.credit) } } },
  })));
  return je;
}

/** Post the opposite of every journal entry a document made (used when it is cancelled). */
export async function reverseJournals(origin, { createdBy, postingDate } = {}) {
  const entries = await JournalEntry.find({ 'origin.kind': origin.kind, 'origin.type': origin.type, 'origin.id': origin.id, manual: false }).lean();
  for (const je of entries) {
    if (je.remarks?.startsWith('Reversal')) continue;
    await postJournal({
      postingDate: postingDate || je.postingDate, branch: je.branch,
      remarks: `Reversal of JE ${je.number} – ${je.remarks || ''}`.trim(),
      origin: { ...origin, label: `${origin.label} (cancelled)` },
      lines: je.lines.map((l) => ({ account: l.account, bpCode: l.bpCode, bpName: l.bpName, debit: l.credit, credit: l.debit })),
      createdBy,
    });
  }
}
