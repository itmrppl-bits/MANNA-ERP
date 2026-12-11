/**
 * Look at what one API route answers, without starting the server by hand:
 *   node test/peek.mjs GET /stock
 *   node test/peek.mjs GET "/docs/salesOrder?status=open" --as user
 *   node test/peek.mjs GET /business-partners --company <CODE>   (a company admin added)
 *   node test/peek.mjs POST /docs/salesOrder/preview '{"bpCode":"C10014","lines":[{"itemCode":"ITM-1001","qty":5}]}'
 * Signs in with the seed password from .env. Prints the status and the JSON (long arrays are cut to 3 rows).
 * POST and PUT really write to the database – use them with care, or re-seed afterwards.
 */
import mongoose from 'mongoose';
import { config } from '../src/config.js';
import { createApp } from '../src/app.js';

const args = process.argv.slice(2);
const asAt = args.indexOf('--as');
const username = asAt >= 0 ? args.splice(asAt, 2)[1] : 'admin';
const coAt = args.indexOf('--company');
const company = coAt >= 0 ? args.splice(coAt, 2)[1] : config.company.code;
const full = args.includes('--full');
if (full) args.splice(args.indexOf('--full'), 1);
const [method = 'GET', path = '/health', body] = args;

const cut = (v, depth = 0) => {
  if (Array.isArray(v)) {
    const head = v.slice(0, full ? v.length : 3).map((x) => cut(x, depth + 1));
    return v.length > head.length ? [...head, `… ${v.length - head.length} more`] : head;
  }
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cut(x, depth + 1)]));
  return v;
};

await mongoose.connect(config.mongoUri);
const server = createApp().listen(0);
const base = `http://127.0.0.1:${server.address().port}/api`;
const login = await (await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: config.seedPassword, company }) })).json();
const res = await fetch(base + path, {
  method: method.toUpperCase(),
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login.token}` },
  body: body && method.toUpperCase() !== 'GET' ? body : undefined,
});
console.log(res.status, method.toUpperCase(), path, `(as ${username})`);
console.log(JSON.stringify(cut(await res.json().catch(() => null)), null, 1));
server.close();
await mongoose.disconnect();
