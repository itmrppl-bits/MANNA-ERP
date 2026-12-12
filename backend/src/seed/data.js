/**
 * Starting data for a new database: the two branches, their warehouses, roles and users,
 * partners, items, the chart of accounts. Sample business names only – replace with your own.
 */

export const branches = [
  { code: 'KL', name: 'Kerala', state: 'Kerala', stateCode: '32', seriesOffset: 0, defaultWarehouse: 'KL-MAIN' },
  { code: 'GJ', name: 'Gujarat', state: 'Gujarat', stateCode: '24', seriesOffset: 100000, defaultWarehouse: 'GJ-MAIN' },
];

export const warehouses = [
  { code: 'KL-MAIN', name: 'Kochi main warehouse', branch: 'Kerala' },
  { code: 'KL-SITE', name: 'Kochi site store', branch: 'Kerala' },
  { code: 'KL-PROD', name: 'Kochi production floor', branch: 'Kerala' },
  { code: 'KL-DAMAGE', name: 'Kochi damaged goods', branch: 'Kerala' },
  { code: 'GJ-MAIN', name: 'Surat main warehouse', branch: 'Gujarat' },
];

/** Administrator always has everything; the others get what is ticked here. */
export const roles = [
  { name: 'Administrator', isAdmin: true, permissions: {} },
  {
    name: 'Sales Executive',
    permissions: {
      dash: ['View'], rt: ['View', 'Add', 'Update'], so: ['View', 'Add', 'Update', 'Close'], dlv: ['View', 'Add'], inv: ['View'],
      pay: ['View'], stock: ['View'], appr: ['View'], cust: ['View', 'Add'], rep: ['View'],
    },
  },
  {
    name: 'Accounts',
    permissions: {
      dash: ['View'], rt: ['View', 'Update'], so: ['View'], dlv: ['View'], inv: ['View', 'Add', 'Cancel'], pay: ['View', 'Add', 'Cancel'],
      buy: ['View', 'Add', 'Update', 'Close', 'Cancel'], vpay: ['View', 'Add', 'Cancel'], stock: ['View', 'Add'], prod: ['View'],
      fin: ['View', 'Add'], appr: ['View'], cust: ['View', 'Add', 'Update'], rep: ['View'],
    },
  },
  {
    name: 'Approver',
    permissions: {
      dash: ['View'], rt: ['View'], so: ['View', 'Close', 'Cancel'], dlv: ['View'], inv: ['View'], pay: ['View'], buy: ['View'], vpay: ['View'],
      stock: ['View'], prod: ['View'], fin: ['View'], appr: ['View', 'Approve'], cust: ['View'], rep: ['View'], audit: ['View'],
    },
  },
  {
    name: 'Shop Floor',
    permissions: { dash: ['View'], rt: ['View', 'Add', 'Update'], stock: ['View'], prod: ['View', 'Add', 'Update'] },
  },
];

/**
 * "User": the everyday sign-in – sales, accounts and shop floor together, without approving and
 * without administration. Placed right after Administrator.
 */
const union = (...sets) => {
  const out = {};
  for (const set of sets) for (const [key, actions] of Object.entries(set)) out[key] = [...new Set([...(out[key] || []), ...actions])];
  return out;
};
roles.splice(1, 0, {
  name: 'User',
  permissions: union(...['Sales Executive', 'Accounts', 'Shop Floor'].map((n) => roles.find((r) => r.name === n).permissions)),
});

/**
 * Three sign-ins, one per level: superadmin > admin > user.
 * superadmin looks after the whole group: adds companies and may change anyone.
 * admin runs this company: adds users and sets each one's role and screen access on the user's form.
 * user does the day-to-day work with the access admin gives.
 */
/** Company vehicles; their fuel and running costs are tagged to them (SAP: vehicle numbers as profit centres). */
export const vehicles = [
  { number: 'KL40N6936', name: 'Dost pick-up', fuelType: 'Diesel', branch: 'Kerala' },
  { number: 'KL17T6443', name: 'Delivery van', fuelType: 'Diesel', branch: 'Kerala' },
];

export const users = [
  { username: 'superadmin', name: 'Super Admin', role: 'Administrator', branch: 'All branches', superAdmin: true },
  { username: 'admin', name: 'Admin', role: 'Administrator', branch: 'All branches' },
  { username: 'user', name: 'User', role: 'User', branch: 'All branches' },
];

const c = (code, name, branch, state, more = {}) => ({
  code, name, type: 'customer', branch, state, group: 'Dealers', priceList: 'Dealer', paymentTerms: 'Net 30 days', termsDays: 30, ...more,
});
const v = (code, name, state, more = {}) => ({
  code, name, type: 'vendor', branch: 'Kerala', state, group: 'Suppliers', priceList: 'Last purchase price', paymentTerms: 'Net 30 days', termsDays: 30, ...more,
});

export const partners = [
  c('C10021', 'Kochi Traders', 'Kerala', 'Kerala', {
    gstin: '32AAACK1021Q1Z5', phone: '98470 11021', email: 'accounts@kochitraders.example', salesEmployee: 'Anil Kumar', creditLimit: 1000000,
    billTo: 'Market Road, Ernakulam, Kochi 682011', shipTo: 'Godown 4, Market Road, Ernakulam, Kochi 682011',
    contacts: [{ name: 'Joseph Mathew', position: 'Purchase manager', mobile: '98470 11021', isDefault: true }],
  }),
  c('C10014', 'Malabar Agencies', 'Kerala', 'Kerala', {
    gstin: '32AAACM1014R1Z2', phone: '98950 21014', salesEmployee: 'Meera Nair', creditLimit: 800000, priceList: 'Distributor', group: 'Distributors',
    billTo: 'SM Street, Kozhikode 673001', shipTo: 'SM Street, Kozhikode 673001',
  }),
  c('C10033', 'Trivandrum Distributors', 'Kerala', 'Kerala', {
    gstin: '32AAACT1033S1Z8', phone: '94470 31033', salesEmployee: 'Anil Kumar', creditLimit: 600000, priceList: 'Distributor', group: 'Distributors',
    billTo: 'Chalai Bazaar, Thiruvananthapuram 695036', shipTo: 'Chalai Bazaar, Thiruvananthapuram 695036',
  }),
  c('C20007', 'Surat Builders Supply', 'Gujarat', 'Gujarat', {
    gstin: '24AAACS2007T1Z4', phone: '98250 42007', salesEmployee: 'Ravi Patel', creditLimit: 1200000, priceList: 'Contractor', group: 'Contractors',
    billTo: 'Ring Road, Surat 395002', shipTo: 'Plot 18, Sachin GIDC, Surat 394230',
  }),
  c('C20012', 'Rajkot Hardware', 'Gujarat', 'Gujarat', {
    gstin: '24AAACR2012U1Z9', phone: '98790 52012', salesEmployee: 'Ravi Patel', creditLimit: 500000,
    billTo: 'Dhebar Road, Rajkot 360001', shipTo: 'Dhebar Road, Rajkot 360001',
  }),
  c('C20019', 'Vadodara Tiles Centre', 'Gujarat', 'Gujarat', {
    gstin: '24AAACV2019V1Z1', phone: '99090 62019', salesEmployee: 'Ravi Patel', creditLimit: 700000, priceList: 'Retail', group: 'Retailers',
    billTo: 'Alkapuri, Vadodara 390007', shipTo: 'Alkapuri, Vadodara 390007',
  }),
  c('C20003', 'Ahmedabad Polymers', 'Gujarat', 'Gujarat', {
    gstin: '24AAACA2003W1Z6', phone: '98980 72003', salesEmployee: 'Ravi Patel', creditLimit: 300000, active: false,
    billTo: 'Naroda GIDC, Ahmedabad 382330', shipTo: 'Naroda GIDC, Ahmedabad 382330', remarks: 'Switched off: account closed by the customer.',
  }),
  // retreading customers (fleet owners)
  c('C10052', 'Kerala Roadways', 'Kerala', 'Kerala', {
    gstin: '32AAACK5521Q1ZP', phone: '98470 55102', salesEmployee: 'Meera Nair', creditLimit: 500000, group: 'Fleet owners',
    paymentTerms: 'Net 15 days', termsDays: 15,
    billTo: 'Depot 3, NH 66 Bypass, Edappally, Kochi 682024', shipTo: 'Depot 3, NH 66 Bypass, Edappally, Kochi 682024',
    contacts: [{ name: 'Sajan Varghese', position: 'Depot manager', mobile: '98470 55102', isDefault: true }],
  }),
  c('C10053', 'Malabar Logistics', 'Kerala', 'Kerala', {
    gstin: '32AAACM5531R1ZK', phone: '98950 55310', salesEmployee: 'Meera Nair', creditLimit: 300000, group: 'Fleet owners',
    paymentTerms: 'Net 15 days', termsDays: 15,
    billTo: 'Transport Nagar, West Hill, Kozhikode 673005', shipTo: 'Transport Nagar, West Hill, Kozhikode 673005',
  }),
  c('C10054', 'Kochi Cargo Movers', 'Kerala', 'Kerala', {
    gstin: '32AAACK5541S1ZF', phone: '94470 55412', salesEmployee: 'Anil Kumar', creditLimit: 250000, group: 'Fleet owners',
    paymentTerms: 'Net 15 days', termsDays: 15,
    billTo: 'Container Road, Vallarpadam, Kochi 682504', shipTo: 'Container Road, Vallarpadam, Kochi 682504',
  }),
  c('C10055', 'Thrissur Bus Service', 'Kerala', 'Kerala', {
    gstin: '32AAACT5551T1ZA', phone: '94460 55518', salesEmployee: 'Anil Kumar', creditLimit: 250000, group: 'Fleet owners',
    paymentTerms: 'Net 15 days', termsDays: 15,
    billTo: 'Sakthan Stand, Thrissur 680001', shipTo: 'Sakthan Stand, Thrissur 680001',
  }),
  v('V30011', 'Bharat Cement Ltd', 'Karnataka', { gstin: '29AAACB3011X1Z3', phone: '080 4011 3011', billTo: 'Peenya Industrial Area, Bengaluru 560058' }),
  v('V30018', 'Kerala Steels Pvt Ltd', 'Kerala', { gstin: '32AAACK3018Y1Z7', phone: '0484 301 8000', billTo: 'Kalamassery, Kochi 683104' }),
  v('V30024', 'Chem Polymers', 'Kerala', { gstin: '32AAACC3024Z1Z0', phone: '0484 302 4000', billTo: 'Eloor Industrial Estate, Kochi 683501', paymentTerms: 'Net 45 days', termsDays: 45 }),
  {
    code: 'L40003', name: 'Kannur Home Builders', type: 'lead', branch: 'Kerala', state: 'Kerala', group: 'Leads', priceList: 'Contractor',
    paymentTerms: 'Net 30 days', termsDays: 30, phone: '94970 40003', salesEmployee: 'Meera Nair',
    billTo: 'Fort Road, Kannur 670001', shipTo: 'Fort Road, Kannur 670001', remarks: 'Met at the Kochi builders expo. Wants a quotation for a housing project.',
  },
];

export const priceLists = ['Dealer', 'Distributor', 'Contractor', 'Retail'];

const item = (code, name, group, uom, hsn, lastCost, prices, more = {}) => ({
  code, name, group, uom, hsn, gstPct: 18, lastCost,
  prices: Object.fromEntries(priceLists.map((p, i) => [p, prices[i]])), ...more,
});

export const items = [
  item('ITM-1001', 'Cement OPC 53 Grade – 50 kg', 'Trading goods', 'Bag', '2523', 342, [380, 372, 375, 395], { preferredVendor: 'V30011' }),
  item('ITM-2040', 'TMT Bar 12 mm Fe 500D', 'Trading goods', 'Kg', '7214', 55.4, [62, 60.5, 61, 65], { preferredVendor: 'V30018' }),
  item('ITM-3105', 'Vitrified Tile 600×600 – Ivory', 'Trading goods', 'Box', '6907', 640, [720, 700, 710, 760], { managedBy: 'batch' }),
  item('ITM-4410', 'PVC Pipe 110 mm × 6 m', 'Trading goods', 'Nos', '3917', 352, [400, 390, 395, 420]),
  item('ITM-4502', 'CPVC Elbow 25 mm', 'Trading goods', 'Nos', '3917', 21.5, [28, 25, 27, 30]),
  item('RM-POL05', 'Polymer additive P5', 'Raw materials', 'Kg', '3906', 96, [0, 0, 0, 0], { salesItem: false, preferredVendor: 'V30024' }),
  item('RM-SND01', 'Graded silica sand', 'Raw materials', 'Kg', '2505', 2.4, [0, 0, 0, 0], { salesItem: false }),
  item('PK-BAG20', 'Printed bag 20 kg', 'Packing', 'Nos', '3923', 9.5, [0, 0, 0, 0], { salesItem: false }),
  item('FG-ADH20', 'Tile Adhesive – 20 kg bag', 'Finished goods', 'Bag', '3214', 189.82, [320, 305, 310, 340], { purchaseItem: false, managedBy: 'batch' }),
  // retreading is a service: nothing moves in or out of stock
  item('SRV-RT-COLD', 'Cold retread (precured tread)', 'Services', 'Tyre', '998714', 0, [4200, 4200, 4200, 4200], { inventoryItem: false, purchaseItem: false }),
  item('SRV-RT-HOT', 'Hot retread (mould cure)', 'Services', 'Tyre', '998714', 0, [3400, 3400, 3400, 3400], { inventoryItem: false, purchaseItem: false }),
];

/** [item, warehouse, quantity, re-order at] the business starts with. */
export const openingStock = [
  ['ITM-1001', 'KL-MAIN', 1800, 500], ['ITM-1001', 'GJ-MAIN', 2200, 400],
  ['ITM-2040', 'KL-MAIN', 24000, 8000], ['ITM-2040', 'GJ-MAIN', 36000, 8000],
  ['ITM-3105', 'KL-MAIN', 1100, 200], ['ITM-3105', 'GJ-MAIN', 1500, 200],
  ['ITM-4410', 'KL-MAIN', 1400, 250], ['ITM-4410', 'GJ-MAIN', 700, 150],
  ['ITM-4502', 'KL-MAIN', 4500, 1500], ['ITM-4502', 'GJ-MAIN', 2500, 800],
  ['RM-POL05', 'KL-PROD', 450, 300], ['RM-SND01', 'KL-PROD', 9000, 3000], ['PK-BAG20', 'KL-PROD', 520, 400],
  ['FG-ADH20', 'KL-MAIN', 60, 100],
];

const acct = (code, name, level, type = 'Active') => ({ code, name, level, type });
const title = (code, name, level) => acct(code, name, level, 'Title');

/** Every account the system posts to by itself (services/finance.js ACC) is in here. */
export const glAccounts = [
  title('1', 'Assets', 0),
  title('11', 'Current assets', 1),
  acct('110100', 'Cash in Hand – Kerala', 2),
  acct('110150', 'Cash in Hand – Gujarat', 2),
  acct('110200', 'Federal Bank – Current', 2),
  acct('110300', 'HDFC Bank – Surat', 2),
  acct('120100', 'Accounts Receivable', 2),
  acct('130100', 'Inventory – Trading goods', 2),
  acct('130200', 'Work in progress (production)', 2),
  title('15', 'Fixed assets', 1),
  acct('150100', 'Fixed assets – cost', 2),
  acct('159100', 'Accumulated depreciation', 2),
  title('2', 'Liabilities', 0),
  title('21', 'Current liabilities', 1),
  acct('210100', 'Accounts Payable', 2),
  acct('210200', 'Goods received, not invoiced', 2),
  title('22', 'Duties and taxes', 1),
  acct('220310', 'GST Output – CGST', 2),
  acct('220320', 'GST Output – SGST', 2),
  acct('220330', 'GST Output – IGST', 2),
  acct('220400', 'GST Input credit', 2),
  acct('220500', 'Advances from customers', 2),
  title('3', 'Equity', 0),
  acct('310100', 'Opening balance equity', 2),
  acct('320100', 'Retained earnings', 2),
  title('4', 'Revenue', 0),
  acct('410100', 'Sales – Kerala', 2),
  acct('410200', 'Sales – Gujarat', 2),
  acct('410300', 'Retreading service income', 2),
  title('5', 'Expenses', 0),
  acct('510100', 'Cost of goods sold', 2),
  acct('510200', 'Purchases – non-stock', 2),
  acct('510400', 'Stock write-off and adjustments', 2),
  acct('520100', 'Salaries and wages', 2),
  acct('520200', 'Freight outward', 2),
  acct('520300', 'Electricity – curing chambers', 2),
  acct('520400', 'Fuel – vehicles', 2),
  acct('520500', 'Vehicle repairs and maintenance', 2),
  acct('530100', 'Depreciation', 2),
  acct('530200', 'Loss or gain on sale of assets', 2),
  acct('590100', 'Rounding off', 2),
];

/** Where each running number starts, so new numbers carry on from these. */
export const counters = {
  'salesOrder:KL': 430, 'salesOrder:GJ': 212,
  'quotation:KL': 118, 'quotation:GJ': 61,
  'delivery:KL': 604, 'delivery:GJ': 288,
  'return:KL': 21, 'return:GJ': 9,
  'arDownPayment:KL': 14, 'arDownPayment:GJ': 6,
  'arInvoice:KL': 870, 'arInvoice:GJ': 402,
  'arCreditMemo:KL': 31, 'arCreditMemo:GJ': 12,
  'purchaseOrder:KL': 140, 'purchaseOrder:GJ': 52,
  'goodsReceiptPO:KL': 131, 'goodsReceiptPO:GJ': 47,
  'apInvoice:KL': 126, 'apInvoice:GJ': 45,
  'incomingPayment:KL': 512, 'incomingPayment:GJ': 240,
  'outgoingPayment:KL': 98, 'outgoingPayment:GJ': 33,
  'goodsReceipt:KL': 40, 'goodsIssue:KL': 55, 'transfer:KL': 72, 'counting:KL': 18,
  'goodsReceipt:GJ': 12, 'goodsIssue:GJ': 20, 'transfer:GJ': 8, 'counting:GJ': 6,
  'productionOrder:KL': 39,
  journalEntry: 4300,
  'bp:C': 10055, 'bp:V': 30024, 'bp:L': 40003,
  'rt:RO': 1035, 'rt:CL': 864, 'rt:JC': 222, 'rt:DL': 653, 'rt:RI': 902, 'rt:CB': 205, 'rt:HB': 116,
};

export const batches = [
  { kind: 'batch', number: 'TL-2610-A', itemCode: 'ITM-3105', itemName: 'Vitrified Tile 600×600 – Ivory', warehouse: 'KL-MAIN', qty: 420, mfgAgo: 70, receivedAgo: 58, status: 'Released' },
  { kind: 'batch', number: 'TL-2609-C', itemCode: 'ITM-3105', itemName: 'Vitrified Tile 600×600 – Ivory', warehouse: 'KL-MAIN', qty: 180, mfgAgo: 105, receivedAgo: 92, status: 'Released' },
  { kind: 'batch', number: 'TL-2609-D', itemCode: 'ITM-3105', itemName: 'Vitrified Tile 600×600 – Ivory', warehouse: 'GJ-MAIN', qty: 640, mfgAgo: 100, receivedAgo: 88, status: 'Released' },
  { kind: 'batch', number: 'TL-2607-B', itemCode: 'ITM-3105', itemName: 'Vitrified Tile 600×600 – Ivory', warehouse: 'KL-DAMAGE', qty: 4, mfgAgo: 160, receivedAgo: 150, status: 'Locked' },
  { kind: 'batch', number: 'ADH-2611-02', itemCode: 'FG-ADH20', itemName: 'Tile Adhesive – 20 kg bag', warehouse: 'KL-MAIN', qty: 200, mfgAgo: 38, receivedAgo: 38, expiresIn: 327, status: 'Released' },
  { kind: 'batch', number: 'ADH-2612-01', itemCode: 'FG-ADH20', itemName: 'Tile Adhesive – 20 kg bag', warehouse: 'KL-MAIN', qty: 120, mfgAgo: 4, receivedAgo: 4, expiresIn: 361, status: 'Released' },
  { kind: 'batch', number: 'ADH-2512-07', itemCode: 'FG-ADH20', itemName: 'Tile Adhesive – 20 kg bag', warehouse: 'KL-MAIN', qty: 12, mfgAgo: 350, receivedAgo: 350, expiresIn: 15, status: 'Released' },
];

