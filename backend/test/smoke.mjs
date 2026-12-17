/**
 * npm run smoke – starts the API on a spare port against the database in .env and calls every
 * group of routes once. It reads only, except with --write, which also posts a sales order → delivery →
 * invoice → payment and walks one retread order to its invoice (re-seed afterwards).
 */
import mongoose from 'mongoose';
import { config } from '../src/config.js';
import { createApp } from '../src/app.js';

const write = process.argv.includes('--write');
let base = '';
let token = '';
let failed = 0;

async function call(method, path, body, { expect = 200, as } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(as ?? token ? { Authorization: `Bearer ${as ?? token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  const ok = res.status === expect;
  if (!ok) failed += 1;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${res.status} ${method.padEnd(4)} ${path}${ok ? '' : `  → ${JSON.stringify(json).slice(0, 300)}`}`);
  return json;
}
const get = (path, opts) => call('GET', path, null, opts);
const post = (path, body, opts) => call('POST', path, body || {}, opts);
const put = (path, body, opts) => call('PUT', path, body || {}, opts);
const login = async (username, company = config.company.code) => (await post('/auth/login', { username, password: config.seedPassword, company })).token;

async function main() {
  await mongoose.connect(config.mongoUri);
  const server = createApp().listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;

  await get('/health');
  await get('/auth/config');
  await get('/dashboard', { expect: 401, as: '' });
  await post('/auth/login', { username: 'admin', password: 'not-the-password' }, { expect: 401 });
  await post('/auth/login', { username: 'nobody', password: config.seedPassword }, { expect: 401 });
  // superadmin > admin > user: the run works as superadmin, then checks what admin and user may not do
  token = await login('superadmin');
  const me = await get('/auth/me');
  const meta = await get('/auth/meta');
  console.log(`     signed in as ${me.user?.username} (${me.user?.role}), approvals waiting ${me.approvalsWaiting}, doc types ${Object.keys(meta.docTypes || {}).length}`);

  const dash = await get('/dashboard?period=90');
  console.log('     dashboard', JSON.stringify(dash.kpis), dash.months?.map((m) => `${m.month}:${m.total}`).join(' '));
  await get('/dashboard?period=30&branch=Gujarat');
  for (const g of ['customer', 'item', 'month', 'employee']) await get(`/reports/sales?groupBy=${g}`);
  const aging = await get('/reports/aging');
  console.log('     aging', JSON.stringify(aging.buckets));

  for (const type of Object.keys(meta.docTypes || {})) {
    const list = await get(`/docs/${type}`);
    const first = list.rows?.[0];
    if (first) {
      const one = await get(`/docs/${type}/${first.docNum}`);
      console.log(`     ${one.label}: ${one.doc?.status}, total ${one.doc?.total}, journal ${one.journal?.length}, related ${one.related?.length}, copyTo ${one.meta?.copyTo?.map((c) => c.type)}`);
    } else console.log(`     ${type}: none`);
  }
  await get('/docs/salesOrder?status=open&q=kochi');
  await get('/docs/arInvoice?status=overdue');
  await get('/docs/nothing', { expect: 400 });
  await get('/copy-from/delivery?bp=C10021');
  const appr = await get('/approvals');
  console.log(`     approvals: ${appr.rows?.map((a) => `${a.doc} ${a.status}`).join('; ')}`);
  for (const kind of ['incoming', 'outgoing']) {
    const pays = await get(`/payments/${kind}`);
    if (pays.rows?.[0]) await get(`/payments/${kind}/${pays.rows[0].docNum}`);
  }
  await get('/payments/incoming/open-invoices?bp=C10021');

  await get('/business-partners');
  await get('/business-partners?type=vendor');
  await get('/business-partners/C10021');
  await get('/customers');
  await get('/items');
  await get('/items/ITM-1001');
  await get('/warehouses');
  const stock = await get('/stock');
  console.log('     stock', JSON.stringify(stock.kpis), `lines ${stock.lines?.length}, moves ${stock.movements?.length}`);
  for (const t of ['goodsReceipt', 'goodsIssue', 'transfer', 'counting']) {
    const list = await get(`/inventory-docs/${t}`);
    if (list.rows?.[0]) await get(`/inventory-docs/${t}/${list.rows[0].docNum}`);
  }
  await get('/batches');
  await get('/boms');
  await get('/boms/FG-ADH20');
  const pos = await get('/production-orders');
  if (pos.rows?.[0]) await get(`/production-orders/${pos.rows[0].docNum}`);

  if (write) {
    // SAP's special production order: components typed per job (a "customer tyre" from one warehouse,
    // a material from another), completion posts a linked goods issue and goods receipt with journals
    const whs = (await get('/warehouses')).rows?.filter((w) => w.branch === 'Kerala').map((w) => w.code) || [];
    const [into, from] = [whs[0], whs[1] || whs[0]];
    const sp = (await post('/production-orders', { kind: 'Special', itemCode: 'ITM-3105', plannedQty: 2, warehouse: into,
      components: [{ itemCode: 'ITM-1001', qty: 1, warehouse: 'KL-MAIN' }, { itemCode: 'ITM-2040', qty: 0.5, warehouse: 'KL-MAIN' }] }, { expect: 201 })).order;
    await put(`/production-orders/${sp?.docNum}/components`, { components: [{ itemCode: 'ITM-1001', qty: 1, warehouse: 'KL-MAIN' }, { itemCode: 'ITM-2040', qty: 2.8, warehouse: 'KL-MAIN' }] });
    await post(`/production-orders/${sp?.docNum}/release`);
    await put(`/production-orders/${sp?.docNum}/components`, { components: [] }, { expect: 400 });
    const done = (await post(`/production-orders/${sp?.docNum}/complete`, { qty: 2 })).order;
    const pst = done?.postings?.[0];
    const gi = pst?.goodsIssue ? (await get(`/inventory-docs/goodsIssue/${pst.goodsIssue}`)).doc : null;
    const gr = pst?.goodsReceipt ? (await get(`/inventory-docs/goodsReceipt/${pst.goodsReceipt}`)).doc : null;
    const okSp = gi?.baseProduction === sp?.docNum && gr?.baseProduction === sp?.docNum && gi.lines.length === 2
      && gi.lines.find((l) => l.itemCode === 'ITM-2040')?.qty === 5.6 && gr.lines[0].qty === 2 && Math.abs(gr.total - gi.total) < 0.01;
    if (!okSp) failed += 1;
    console.log(`${okSp ? 'ok  ' : 'FAIL'} special order ${sp?.docNum} (${from}→${into}): goods issue ${pst?.goodsIssue} (${gi?.lines?.map((l) => `${l.qty} ${l.itemCode}`).join(', ')}) and goods receipt ${pst?.goodsReceipt} (${gr?.lines?.[0]?.qty}) at ${gr?.total}`);
    await post('/production-orders', { kind: 'Standard', itemCode: 'ITM-1001', plannedQty: 1, warehouse: 'KL-MAIN' }, { expect: 400 });
    // "Approve = Yes" on a goods issue / receipt: a draft that moves stock only when approved (SAP's GI / GR approval)
    const stockOf = async (code) => (await get(`/items/${code}`)).item?.stock?.find((x) => x.warehouse === 'KL-MAIN')?.inStock;
    const before = await stockOf('ITM-1001');
    const giDraft = (await post('/inventory-docs/goodsIssue', { warehouse: 'KL-MAIN', reason: 'Smoke approval', sendForApproval: true, lines: [{ itemCode: 'ITM-1001', qty: 3 }] }, { expect: 201 })).doc;
    const midway = await stockOf('ITM-1001');
    const reqs = (await get('/approvals')).rows || [];
    const giReq = reqs.find((r) => r.inventory && r.docType === 'goodsIssue' && r.docNum === giDraft?.docNum);
    await post(`/approvals/${giReq?.id}/approve`, {});
    const after = await stockOf('ITM-1001');
    const giDoc = (await get(`/inventory-docs/goodsIssue/${giDraft?.docNum}`)).doc;
    const okGi = giDraft?.status === 'draft' && midway === before && after === before - 3 && giDoc?.status === 'posted' && giDoc?.approval === 'approved';
    if (!okGi) failed += 1;
    console.log(`${okGi ? 'ok  ' : 'FAIL'} goods issue ${giDraft?.docNum} sent for approval: stock ${before} → ${midway} as draft → ${after} once approved`);
    const grDraft = (await post('/inventory-docs/goodsReceipt', { warehouse: 'KL-MAIN', sendForApproval: true, lines: [{ itemCode: 'ITM-1001', qty: 5 }] }, { expect: 201 })).doc;
    const grReq = ((await get('/approvals')).rows || []).find((r) => r.inventory && r.docType === 'goodsReceipt' && r.docNum === grDraft?.docNum);
    await post(`/approvals/${grReq?.id}/reject`, {}, { expect: 400 });
    await post(`/approvals/${grReq?.id}/reject`, { text: 'Wrong quantity' });
    const grDoc = (await get(`/inventory-docs/goodsReceipt/${grDraft?.docNum}`)).doc;
    const okGr = grDoc?.status === 'draft' && grDoc?.approval === 'rejected' && (await stockOf('ITM-1001')) === after;
    if (!okGr) failed += 1;
    console.log(`${okGr ? 'ok  ' : 'FAIL'} goods receipt ${grDraft?.docNum} rejected: still a draft, stock unchanged`);
    // vehicle fuel: a fuel entry posts Fuel – vehicles tagged to the vehicle; a manual row can be tagged too
    await get('/vehicles');
    await post('/vehicles', { number: 'kl 40 m 0002', name: 'Smoke van' }, { expect: 201 });
    await post('/vehicles', { number: 'KL40M0002' }, { expect: 400 });
    const fe = (await post('/fuel-entries', { vehicle: 'KL40M0002', litres: 40, rate: 95.5, paidFrom: '110100', odometer: 12345 }, { expect: 201 })).entry;
    await post('/fuel-entries', { vehicle: 'KL40M0002', litres: 0, rate: 95, paidFrom: '110100' }, { expect: 400 });
    await post('/journal-entries', { lines: [{ account: '520500', debit: 1200, vehicle: 'KL40M0002' }, { account: '110100', credit: 1200 }] }, { expect: 201 });
    await post('/journal-entries', { lines: [{ account: '520500', debit: 10, vehicle: 'NOPE999' }, { account: '110100', credit: 10 }] }, { expect: 400 });
    const vcAll = await get('/reports/vehicle-costs');
    const vc = vcAll.rows?.find((r) => r.vehicle === 'KL40M0002');
    if (!vc) console.log('     vehicle-costs answer:', JSON.stringify(vcAll).slice(0, 300), 'fuel JE lines:', JSON.stringify(fe?.lines));
    const okFuel = fe?.total === 3820 && fe?.lines?.[0]?.vehicle === 'KL40M0002' && vc?.litres === 40 && vc?.total === 5020 && vc?.perLitre === 95.5;
    if (!okFuel) failed += 1;
    console.log(`${okFuel ? 'ok  ' : 'FAIL'} fuel entry JE ${fe?.number} ₹${fe?.total}; vehicle costs KL40M0002 ₹${vc?.total}, ${vc?.litres} L at ₹${vc?.perLitre}/L`);
    // fixed assets: register, monthly straight-line depreciation (one journal a month), then sale with a gain or loss
    const now = new Date();
    const inUse = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
    const thisMonth = now.toISOString().slice(0, 7);
    const fa = (await post('/fixed-assets', { name: 'Smoke curing press', assetClass: 'Plant and machinery', purchaseDate: inUse, cost: 120000, method: 'SLM', rate: 12, paidFrom: '110200' }, { expect: 201 })).asset;
    await post('/fixed-assets', { name: 'Bad', cost: 100, rate: 0, purchaseDate: inUse }, { expect: 400 });
    const prev = await get(`/depreciation?upTo=${thisMonth}`);
    const mine = prev.plan?.flatMap((p) => p.rows).filter((r) => r.code === fa?.code) || [];
    await post('/depreciation', { upTo: thisMonth });
    const again = await get(`/depreciation?upTo=${thisMonth}`);
    const faAfter = (await get(`/fixed-assets/${fa?.code}`)).asset;
    const sold = (await post(`/fixed-assets/${fa?.code}/dispose`, { proceeds: 100000, paidTo: '110200' })).asset;
    const okFa = mine.length === 1 && mine.every((r) => r.amount === 1200) && faAfter?.accDep === 1200 && faAfter?.bookValue === 118800
      && !again.plan?.some((p) => p.rows.some((r) => r.code === fa?.code)) && sold?.status === 'Disposed' && sold?.disposal?.gainLoss === -18800 && !!fa?.purchaseJournal;
    if (!okFa) failed += 1;
    console.log(`${okFa ? 'ok  ' : 'FAIL'} fixed asset ${fa?.code}: ${mine.length} months × ₹${mine[0]?.amount}, book value ₹${faAfter?.bookValue}; sold for ₹1,00,000, ${sold?.disposal?.gainLoss < 0 ? 'loss' : 'gain'} ₹${Math.abs(sold?.disposal?.gainLoss ?? 0)}`);
    // a lead's quotation: a sales order for the lead is refused with the lead's code, so the form can offer "Make customer"
    const leadQ = (await post('/docs/quotation', { bpCode: 'L40003', lines: [{ itemCode: 'ITM-3105', qty: 1, price: 900 }] }, { expect: 201 })).doc;
    const leadSo = (await post('/docs/salesOrder', { bpCode: 'L40003', lines: [{ itemCode: 'ITM-3105', qty: 1, price: 900 }] }, { expect: 201 })).doc;
    const leadNow = (await get('/lookup/partners?type=sales')).rows.find((p) => p.code === 'L40003');
    const okLead = !!leadQ && !!leadSo && leadNow?.type === 'customer';
    if (!okLead) failed += 1;
    console.log(`${okLead ? 'ok  ' : 'FAIL'} lead quotation ${leadQ?.docNum}; first order ${leadSo?.docNum} made L40003 a ${leadNow?.type}`);
    // one special order per row of an open sales order
    // a stock-item order of its own (the newest open orders can be retread service orders made at collection)
    const so = (await post('/docs/salesOrder', { bpCode: 'C10014', skipApproval: true, lines: [{ itemCode: 'ITM-3105', qty: 2 }] }, { expect: 201 })).doc;
    if (so) {
      const made = (await post(`/production-orders/from-sales-order/${so.docNum}`, { fromWarehouse: 'KL-SITE', warehouse: 'KL-MAIN' }, { expect: 201 })).made || [];
      console.log(`${made.length ? 'ok  ' : 'FAIL'} sales order ${so.docNum} → special orders ${made.join(', ')}`);
      if (!made.length) failed += 1;
    }
  }
  const gl = await get('/gl-accounts');
  const sum = (gl.accounts || gl.rows || []).filter((a) => a.type === 'Active').reduce((t, a) => t + a.balance, 0);
  console.log(`     trial balance of active accounts adds to ${sum.toFixed(2)} (must be 0.00)`);
  if (Math.abs(sum) > 0.01) failed += 1;
  const jes = await get('/journal-entries');
  if (jes.rows?.[0]) await get(`/journal-entries/${jes.rows[0].number}`);
  await get('/posting-periods');
  await get('/users');
  await get('/audit');

  await get('/retread/rates?customer=C10052');
  const orders = await get('/retread/orders');
  console.log(`     retread orders: ${orders.rows?.map((o) => `${o.orderNo} ${o.status}`).join('; ')}`);
  await get(`/retread/orders/${orders.rows?.[0]?.orderNo}`);
  const board = await get('/retread/board');
  console.log(`     board: ${board.stages?.map((s, i) => `${s} ${board.cards.filter((c) => c.stage === i).length}`).join(', ')}`);
  await get('/retread/job-cards');
  await get(`/retread/job-cards/${board.cards?.[0]?.jobNo}`);
  const curing = await get('/retread/curing');
  console.log(`     curing: ${curing.chambers?.map((c) => `${c.batchNo} ${c.status} ${c.tyres.length}`).join(', ')}; waiting ${curing.waiting?.length}`);
  const dels = await get('/retread/deliveries');
  console.log(`     deliveries: ready ${dels.ready?.map((r) => r.orderNo)}; ${dels.rows?.map((d) => `${d.deliveryNo} ${d.status} ${d.invoiceNo || ''}`).join('; ')}`);
  if (dels.rows?.[0]) await get(`/retread/deliveries/${dels.rows[0].deliveryNo}`);
  const invs = await get('/retread/invoices');
  if (invs.rows?.[0]) await get(`/retread/invoices/${invs.rows[0].invoiceNo}`);

  // the everyday sign-in: day-to-day work, no administration and no approving
  const usr = await login('user');
  await get('/docs/salesOrder', { as: usr });
  await get('/users', { as: usr, expect: 403 });
  await get('/companies', { as: usr, expect: 403 });

  // admin runs the company's users but not the group: no companies, and no changing the superadmin
  const adm = await login('admin');
  await get('/users', { as: adm });
  await get('/companies', { as: adm, expect: 403 });
  const sup = (await get('/users')).users?.find((x) => x.userName === 'superadmin');
  await put(`/users/${sup?.id}`, { branch: 'All branches' }, { as: adm, expect: 403 });

  if (write) {
    // a user's own screen access, set on their form, replaces the role's; null goes back to the role
    const list = await get('/users');
    const u = list.users?.find((x) => x.userName === 'user');
    const own = { ...(u?.permissions || list.roles?.find((r) => r.name === u?.role)?.permissions || {}), users: ['View'] };
    await put(`/users/${u?.id}`, { permissions: own });
    await get('/users', { as: usr });
    const after = (await get('/users')).users?.find((x) => x.userName === 'user');
    const okOwn = !!after?.permissions?.users?.includes('View');
    if (!okOwn) failed += 1;
    console.log(`${okOwn ? 'ok  ' : 'FAIL'} user has access of their own: ${JSON.stringify(after?.permissions?.users)}`);
    await put(`/users/${u?.id}`, { permissions: null });
    await get('/users', { as: usr, expect: 403 });
    const self = list.users?.find((x) => x.userName === 'superadmin');
    await put(`/users/${self?.id}`, { permissions: { dash: ['View'] } }, { expect: 400 });
  }

  // the printed tax invoice needs each line's HSN code and the customer's GST state code
  const anInvoice = (await get('/docs/arInvoice')).rows?.find((r) => r.docNum);
  if (anInvoice) {
    const v = await get(`/docs/arInvoice/${anInvoice.docNum}`);
    const ok = v.hsn && Object.values(v.hsn).some(Boolean) && (!v.partner?.state || v.partner.stateCode);
    if (!ok) failed += 1;
    console.log(`${ok ? 'ok  ' : 'FAIL'} invoice ${anInvoice.docNum} carries HSN ${JSON.stringify(v.hsn)} and state code ${v.partner?.stateCode}`);
  }

  if (write) {
    console.log('--- write flow');
    await post('/docs/salesOrder/preview', { bpCode: 'C10014', lines: [{ itemCode: 'ITM-1001', qty: 20 }, { itemCode: 'ITM-4502', qty: 100 }] });
    await post('/docs/salesOrder', { bpCode: 'C10014', lines: [{ itemCode: 'NOPE', qty: 1 }, { itemCode: 'ITM-1001', qty: 0 }] }, { expect: 400 });
    const so = (await post('/docs/salesOrder', { bpCode: 'C10014', lines: [{ itemCode: 'ITM-1001', qty: 20 }, { itemCode: 'ITM-4502', qty: 100 }] }, { expect: 201 })).doc;
    await put(`/docs/salesOrder/${so.docNum}`, { remarks: 'Deliver before noon.', bpRef: 'MA/PO/77' });
    const d1 = (await get(`/docs/salesOrder/${so.docNum}/copy-to/delivery`)).draft;
    const dl = (await post('/docs/delivery', d1, { expect: 201 })).doc;
    await post(`/docs/salesOrder/${so.docNum}/cancel`, {}, { expect: 400 });
    const d2 = (await get(`/docs/delivery/${dl.docNum}/copy-to/arInvoice`)).draft;
    const inv = (await post('/docs/arInvoice', d2, { expect: 201 })).doc;
    const after = await get(`/docs/salesOrder/${so.docNum}`);
    console.log(`     order now ${after.doc.status}; related ${after.related.map((r) => r.label || `${r.docType} ${r.docNum}`).join(', ')}`);
    const payment = (await post('/payments/incoming', { bpCode: 'C10014', transfer: inv.total, reference: 'UTR-SMOKE-1', applied: [{ docType: 'arInvoice', docNum: inv.docNum, amount: inv.total }] }, { expect: 201 })).payment;
    console.log(`     invoice ${inv.docNum} total ${inv.total} → ${(await get(`/docs/arInvoice/${inv.docNum}`)).doc.status}`);
    await post(`/payments/incoming/${payment.docNum}/cancel`);
    await post(`/docs/arInvoice/${inv.docNum}/cancel`);
    await post(`/docs/delivery/${dl.docNum}/cancel`);
    await post(`/docs/salesOrder/${so.docNum}/close`);

    const pending = (await get('/approvals')).rows.find((a) => a.status === 'pending');
    await post(`/approvals/${pending.id}/reject`, {}, { expect: 400 });
    await post(`/approvals/${pending.id}/approve`, { text: 'OK' }, { as: usr, expect: 403 });
    await post(`/approvals/${pending.id}/approve`, { text: 'Smoke test' });

    const ro = (await post('/retread/orders', {
      customerCode: 'C10052', collectBy: 'walkin',
      tyres: [{ size: '10.00 R20', brand: 'MRF', serial: 'SMOKE1', pattern: 'Lug', process: 'Hot' }, { size: '11 R22.5', brand: 'CEAT', serial: 'SMOKE2', process: 'Cold' }],
    }, { expect: 201 })).order;
    const got = (await post(`/retread/orders/${ro.orderNo}/collect`, { tyres: ro.tyres.map((t) => ({ n: t.n, received: true })) })).order;
    const [j1, j2] = got.tyres.map((t) => t.jobCard);
    await post(`/retread/job-cards/${j1}/advance`);
    await put(`/retread/job-cards/${j1}/inspection`, { decision: 'accept', dot: '1223', checks: { bead: true, side: true, belt: true, sep: true, ply: true } });
    await post(`/retread/job-cards/${j1}/advance`, { operator: 'Test' }, { expect: 400 });
    await post(`/retread/job-cards/${j1}/advance`, { operator: '', buffing: { circumference: 3200, width: 220 } }, { expect: 400 });
    await post(`/retread/job-cards/${j1}/advance`, { operator: 'Buffer One', buffing: { circumference: 3200, width: 220, radius: 600, texture: '3' } });
    const mat = (await post(`/retread/job-cards/${j1}/materials`, { warehouse: 'KL-MAIN', lines: [{ itemCode: 'ITM-4502', qty: 2 }] })).card;
    await post(`/retread/job-cards/${j2}/materials`, { warehouse: 'KL-MAIN', lines: [{ itemCode: 'ITM-4502', qty: 1 }] }, { expect: 400 });
    console.log(`     buffing ${mat.buffing?.circumference} mm by ${mat.buffing?.by}; material on GI ${mat.materials?.[0]?.goodsIssue}`);
    // too little stock of a material that is made here: a production order runs and the tyre waits for it
    const fgStock = ((await get('/lookup/items?use=stock')).rows.find((i) => i.code === 'FG-ADH20')?.stock || []).find((x) => x.warehouse === 'KL-MAIN')?.inStock || 0;
    const short = await post(`/retread/job-cards/${j1}/materials`, { warehouse: 'KL-MAIN', lines: [{ itemCode: 'FG-ADH20', qty: fgStock + 5 }] });
    const waitRow = short.card.materials.find((m) => m.itemCode === 'FG-ADH20');
    await post(`/retread/job-cards/${j1}/advance`, { operator: 'Test' }, { expect: 400 });
    await post(`/production-orders/${waitRow.productionOrder}/complete`, { qty: 10 });
    const fgAfter = (await get(`/retread/job-cards/${j1}`)).card.materials.find((m) => m.itemCode === 'FG-ADH20');
    console.log(`     short material: waiting=${short.waiting} on Production Order ${waitRow.productionOrder} (started ${short.started}) → after completion ${fgAfter.status}, GI ${fgAfter.goodsIssue}`);
    if (short.waiting !== 1 || fgAfter.status !== 'issued' || !fgAfter.goodsIssue) { console.log('     ✗ waiting material'); failed += 1; }
    // each row from the store that has it: cement from the main store, sand from the production floor; never damaged goods
    await post(`/retread/job-cards/${j1}/materials`, { lines: [{ itemCode: 'ITM-1001', qty: 1, warehouse: 'KL-DAMAGE' }] }, { expect: 400 });
    const two = await post(`/retread/job-cards/${j1}/materials`, { lines: [{ itemCode: 'ITM-1001', qty: 1 }, { itemCode: 'RM-SND01', qty: 2 }] });
    console.log(`     two stores: ${two.goodsIssues.map((g) => `GI ${g.docNum} ${g.warehouse}`).join(', ')}`);
    if (two.goodsIssues.length !== 2 || !two.goodsIssues.some((g) => g.warehouse === 'KL-PROD') || !two.goodsIssues.some((g) => g.warehouse === 'KL-MAIN')) { console.log('     ✗ material per store'); failed += 1; }
    for (let i = 0; i < 4; i += 1) await post(`/retread/job-cards/${j1}/advance`, { detail: 'smoke', operator: 'Test' });
    await post(`/retread/job-cards/${j2}/advance`);
    await put(`/retread/job-cards/${j2}/inspection`, { decision: 'reject' }, { expect: 400 });
    await put(`/retread/job-cards/${j2}/inspection`, { decision: 'reject', rejectReason: 'Casing too old' });
    await post('/retread/curing/Cold/add', { jobNo: j1 }, { expect: 400 });
    await post('/retread/curing/Hot/add', { jobNo: j1 });
    await post('/retread/curing/Hot/start');
    await post('/retread/curing/Hot/finish', {}, { expect: 400 });
    await post('/retread/curing/Hot/finish', { force: true });
    // each tyre has its own special production order: closed when cured, cancelled when rejected
    const pj1 = (await get(`/retread/job-cards/${j1}`)).card;
    const pj2 = (await get(`/retread/job-cards/${j2}`)).card;
    const po1 = (await get(`/production-orders/${pj1.productionOrder}`)).order;
    const po2 = (await get(`/production-orders/${pj2.productionOrder}`)).order;
    console.log(`     tyre orders: ${j1} → PO ${po1?.docNum} ${po1?.status} (${po1?.components?.length} components, SO ${po1?.salesOrder}); ${j2} → PO ${po2?.docNum} ${po2?.status}`);
    if (po1?.status !== 'Closed' || po2?.status !== 'Cancelled' || !(po1?.components?.length > 0) || po1?.jobCard !== j1) { console.log('     ✗ production order per tyre'); failed += 1; }
    await post(`/production-orders/${pj1.productionOrder}/complete`, { qty: 1 }, { expect: 400 });

    const roNow = (await get(`/retread/orders/${ro.orderNo}`)).order;
    console.log(`     collection made Sales Order ${roNow.salesOrder}`);
    if (!roNow.salesOrder) { console.log('     ✗ no sales order at collection'); failed += 1; }
    const del = (await post('/retread/deliveries', { orderNo: ro.orderNo }, { expect: 201 })).delivery;
    await post(`/retread/deliveries/${del.deliveryNo}/dispatch`, {}, { expect: 400 });
    await put(`/retread/deliveries/${del.deliveryNo}`, { loaded: Object.fromEntries(del.tyres.map((t) => [t.jobNo, true])) });
    await post(`/retread/deliveries/${del.deliveryNo}/invoice`, {}, { expect: 400 });
    const sent = (await post(`/retread/deliveries/${del.deliveryNo}/dispatch`)).delivery;
    if (sent.invoiceNo) { console.log('     ✗ dispatch made an invoice'); failed += 1; }
    const done = (await post(`/retread/deliveries/${del.deliveryNo}/invoice`)).delivery;
    await post(`/retread/deliveries/${del.deliveryNo}/invoice`, {}, { expect: 400 });
    const ri = await get(`/retread/invoices/${done.invoiceNo}`);
    console.log(`     ${ro.orderNo} → ${del.deliveryNo} → ${done.invoiceNo}: total ${ri.invoice?.total}, lines ${ri.invoice?.lines.map((l) => l.price)}`);

    // one way only: Order Form → Sales Order (at collection). A Sales Order cannot make an Order Form.
    const panel = await get(`/retread/sales-orders/${roNow.salesOrder}`);
    await post(`/retread/sales-orders/${roNow.salesOrder}/order`, {}, { expect: 404 });
    console.log(`     Sales Order ${roNow.salesOrder} shows it was made from ${panel.orders.map((o) => o.orderNo)}`);
    if (!panel.orders.some((o) => o.orderNo === ro.orderNo)) { console.log('     ✗ sales order panel'); failed += 1; }

    // a new lead whose tyres a driver picks up: its first Order Form makes it a customer
    const lead2 = (await post('/business-partners', { type: 'lead', name: 'Smoke Fleet Lead', branch: 'Kerala', state: 'Kerala', priceList: 'Contractor' }, { expect: 201 }));
    const leadCode = lead2.partner?.code || lead2.bp?.code || lead2.code;
    await post('/retread/orders', { customerCode: leadCode, collectBy: 'pickup', pickupAddress: 'Yard', driver: { name: 'Anil' }, tyres: [{ size: '10.00 R20', process: 'Cold' }] }, { expect: 201 });
    const lead2Now = (await get('/lookup/partners?type=sales')).rows.find((p) => p.code === leadCode);
    console.log(`     lead ${leadCode}: first retread order made it a ${lead2Now?.type}`);
    if (lead2Now?.type !== 'customer') { console.log('     ✗ lead to customer on order form'); failed += 1; }

    // Manna Driver writes the Order Form only; driver, vehicle and damage wait for the office's collection
    const dro = (await post('/retread/orders', { customerCode: 'C10052', collectBy: 'pickup', pickupAddress: 'Yard', driver: { name: 'Anil', vehicle: 'KL 07 AB 1234' },
      tyres: [{ size: '10.00 R20', serial: 'DRV9', damage: 'Cut on shoulder', process: 'Cold' }, { brand: 'MRF', process: 'Cold' }] }, { expect: 201 })).order;
    const droRow = (await get('/retread/orders')).rows.find((o) => o.orderNo === dro.orderNo);
    console.log(`     driver order ${dro.orderNo}: ${droRow?.status}, by ${droRow?.driver?.name} on ${droRow?.driver?.vehicle}, damage "${dro.tyres[0].damage}"`);
    if (droRow?.status !== 'Planned' || droRow?.driver?.vehicle !== 'KL 07 AB 1234' || dro.tyres[0].damage !== 'Cut on shoulder') { console.log('     ✗ driver order'); failed += 1; }
    // the office fills the missing size and serial at collection
    await post(`/retread/orders/${dro.orderNo}/collect`, { tyres: [{ n: 1, received: true }, { n: 2, received: true, serial: 'DRV10' }] }, { expect: 400 });
    const droGot = (await post(`/retread/orders/${dro.orderNo}/collect`, { vehicle: 'KL 07 AB 1234', driver: 'Anil', tyres: [{ n: 1, received: true }, { n: 2, received: true, serial: 'DRV10', size: '9.00 R20' }] })).order;
    console.log(`     office collected ${droGot.tyres.filter((t) => t.jobCard).length} of ${dro.tyres.length}; tyre 2 now ${droGot.tyres[1].size} ${droGot.tyres[1].brand} ${droGot.tyres[1].serial}`);
    if (droGot.tyres[1].size !== '9.00 R20' || !droGot.tyres[1].jobCard) { console.log('     ✗ filling missing data at collection'); failed += 1; }

    // a bought material falling below its minimum asks purchasing for more
    const cem = ((await get('/lookup/items?use=stock')).rows.find((i) => i.code === 'ITM-1001')?.stock || []).find((x) => x.warehouse === 'KL-MAIN');
    if (cem && cem.reorderAt > 0 && cem.inStock > cem.reorderAt) {
      await post('/inventory-docs/goodsIssue', { warehouse: 'KL-MAIN', reason: 'Smoke: below minimum', lines: [{ itemCode: 'ITM-1001', qty: cem.inStock - cem.reorderAt + 10 }] }, { expect: 201 });
      const prs = (await get('/docs/purchaseRequest?status=open')).rows || [];
      console.log(`     below minimum: ${prs.length} open purchase request(s) ${prs.map((d) => d.docNum).join(', ')}`);
      if (!prs.length) { console.log('     ✗ no purchase request below minimum'); failed += 1; }
      if (prs[0]) await get(`/docs/purchaseRequest/${prs[0].docNum}/copy-to/purchaseOrder`);
    } else {
      console.log(`     ITM-1001 KL-MAIN has no minimum to test (${JSON.stringify(cem)})`);
    }

    // retread for own stock: no customer, ends in a goods receipt, no delivery
    await post('/retread/orders', { forStock: true, stockWarehouse: 'KL-MAIN', tyres: [{ size: '10.00 R20' }] }, { expect: 400 });
    const so2 = (await post('/retread/orders', { forStock: true, stockItem: 'ITM-4502', stockWarehouse: 'KL-MAIN', tyres: [{ size: '10.00 R20', serial: 'OWN1', process: 'Cold' }] }, { expect: 201 })).order;
    const got2 = (await post(`/retread/orders/${so2.orderNo}/collect`, { tyres: [{ n: 1, received: true }] })).order;
    const j3 = got2.tyres[0].jobCard;
    await post(`/retread/job-cards/${j3}/advance`);
    await put(`/retread/job-cards/${j3}/inspection`, { decision: 'accept' });
    await post(`/retread/job-cards/${j3}/advance`, { operator: 'Buffer One', buffing: { circumference: 3100, width: 210 } });
    await post(`/retread/job-cards/${j3}/materials`, { warehouse: 'KL-MAIN', lines: [{ itemCode: 'ITM-4502', qty: 1 }] });
    for (let i = 0; i < 4; i += 1) await post(`/retread/job-cards/${j3}/advance`, { operator: 'Test' });
    await post(`/retread/job-cards/${j3}/advance`, { operator: 'Test' });
    await post('/retread/deliveries', { orderNo: so2.orderNo }, { expect: 400 });
    const stocked = await post(`/retread/orders/${so2.orderNo}/to-stock`);
    const so2After = (await get(`/retread/orders/${so2.orderNo}`)).order;
    console.log(`     own-stock ${so2.orderNo} → Goods Receipt ${stocked.goodsReceipt}, order ${so2After.status}`);
    if (!stocked.goodsReceipt || so2After.status !== 'Delivered') failed += 1;

    await post('/inventory-docs/goodsIssue', { warehouse: 'KL-MAIN', reason: 'Smoke test', lines: [{ itemCode: 'ITM-4502', qty: 5 }] }, { expect: 201 });
    await post('/inventory-docs/goodsIssue', { warehouse: 'KL-MAIN', reason: 'Too many', lines: [{ itemCode: 'ITM-4502', qty: 999999 }] }, { expect: 400 });
    await post('/journal-entries', { remarks: 'Smoke', lines: [{ account: '520200', debit: 100 }, { account: '110100', credit: 100 }] }, { expect: 201 });
    await post('/journal-entries', { remarks: 'Unbalanced', lines: [{ account: '520200', debit: 100 }, { account: '110100', credit: 90 }] }, { expect: 400 });
    const gl2 = await get('/gl-accounts');
    const sum2 = (gl2.accounts || gl2.rows || []).filter((a) => a.type === 'Active').reduce((t, a) => t + a.balance, 0);
    console.log(`     trial balance after the write flow adds to ${sum2.toFixed(2)}`);
    if (Math.abs(sum2) > 0.01) failed += 1;
  }

  /* ---- companies: each has its own database, and a sign-in opens only the companies it was given ---- */
  const first = token;
  const list = await get('/companies');
  let other = (list.rows || []).find((c) => c.code !== config.company.code);
  console.log(`     companies: ${(list.rows || []).map((c) => `${c.code} (${c.database}, ${c.users} users)`).join(', ')}`);
  if (!other && write) {
    // the seed makes one company; admin adds the next the way Administration › Companies does
    other = (await post('/companies', { code: 'SMOKE', name: 'Smoke Test Co', state: 'Kerala', branches: [{ name: 'Kottayam', state: 'Kerala' }] }, { expect: 201 })).company;
    console.log(`     added company ${other?.code} for the checks below`);
  }
  if (!other) { console.log('     one company only: the company checks run with --write, which adds a second one'); } else {
    const sw = await post('/auth/company', { company: other.code });
    token = sw.token;
    const me2 = await get('/auth/me');
    const meta2 = await get('/auth/meta');
    const so2 = await get('/docs/salesOrder');
    const bp2 = await get('/business-partners');
    const someOrder = (await get('/docs/salesOrder', { as: first })).rows?.[0]?.docNum;
    await get(`/docs/salesOrder/${someOrder}`, { expect: 404 });
    await get('/business-partners/C10021', { expect: 404 });
    const same = me2.user?.company?.code === other.code && (so2.rows || []).length === 0 && !meta2.branches?.some((b) => b.name === 'Kerala');
    if (!same) failed += 1;
    console.log(`${same ? 'ok  ' : 'FAIL'} in ${me2.user?.company?.name}: branches ${meta2.branches?.map((b) => b.name)}, sales orders ${so2.rows?.length}, partners ${(bp2.rows || []).length}; order ${someOrder} of the first company is not here`);
    // a partner added here does not appear in the first company
    if (write) {
      const made = await post('/business-partners', { type: 'customer', name: 'Smoke Fleet', branch: meta2.branches[0].name, state: meta2.branches[0].state }, { expect: 201 });
      const code = made.partner?.code || made.code;
      await get(`/business-partners/${code}`);
      const there = await get(`/business-partners/${code}`, { as: first, expect: 404 });
      // the new company's own chart and numbers carry a posting
      const inv = (await post('/docs/arInvoice', { bpCode: code, lines: [{ itemCode: 'SRV-RT-COLD', qty: 2, price: 1500 }] }, { expect: 201 })).doc;
      const glO = await get('/gl-accounts');
      const sumO = (glO.accounts || glO.rows || []).filter((a) => a.type === 'Active').reduce((t, a) => t + a.balance, 0);
      console.log(`     A/R invoice ${inv?.docNum} posted in ${other.code}, total ${inv?.total}; its trial balance adds to ${sumO.toFixed(2)}`);
      if (Math.abs(sumO) > 0.01) failed += 1;
      console.log(`     ${code} added in ${other.code}; in ${config.company.code} it answers "${there.error}"`);
      // the invoice footer: PAN and bank details saved, a wrong PAN refused
      const pr = (await put(`/companies/${other.code}`, { pan: 'ABCDE1234F', bank: { name: 'Test Bank', branch: 'Main', accountNo: '000111222', ifsc: 'CNRB0014301' }, jurisdiction: 'Kochi' })).company;
      const saved = pr?.pan === 'ABCDE1234F' && pr?.bank?.ifsc === 'CNRB0014301' && pr?.jurisdiction === 'Kochi';
      if (!saved) failed += 1;
      console.log(`${saved ? 'ok  ' : 'FAIL'} invoice footer of ${other.code} saved`);
      await put(`/companies/${other.code}`, { pan: 'BAD' }, { expect: 400 });
    }
    // people of one company cannot enter or manage another
    await post('/auth/company', { company: other.code }, { as: usr, expect: 403 });
    await get('/companies', { as: usr, expect: 403 });
    const usrOther = await post('/auth/login', { username: 'user', password: config.seedPassword, company: other.code });
    if (usrOther.user?.company?.code !== config.company.code) { failed += 1; console.log('FAIL user got into the second company'); }
    await post('/companies', { code: other.code, name: 'Again', branches: [{ name: 'Main', state: 'Kerala' }] }, { expect: 400 });
    token = first;
  }

  server.close();
  await mongoose.disconnect();
  console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed');
  process.exitCode = failed ? 1 : 0;
}

main().catch((err) => { console.error(err); process.exit(1); });
