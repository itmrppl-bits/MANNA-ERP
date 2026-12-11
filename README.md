# Manna ERP

ERP for a tyre retreading and trading business with branches in Kerala and Gujarat.

| Part | Built with | Folder |
|---|---|---|
| Front end | React 18, TypeScript, Vite, React Router | `frontend/` |
| Back end | Node.js, Express | `backend/` |
| Database | MongoDB (Mongoose) | – |
| Design | The “Custom ERP UI Design” canvas, one HTML file per screen | `design/` |

## Start it on your PC

You need **Node.js 20 or newer** and **MongoDB** running (the local Windows service on
`127.0.0.1:27017` is enough; an Atlas `mongodb+srv://` URL also works).

```
npm run install:all                           # packages for backend/ and frontend/
copy backend\.env.example backend\.env        # then open backend\.env and change the values
npm run seed                                  # users, master data and sample documents
npm run dev                                   # API on :5000, the app on http://127.0.0.1:8080
```

In `backend/.env` set at least:

- `JWT_SECRET` – a long random value. Changing it signs everyone out.
- `SEED_PASSWORD` – the password every seeded user gets.
- `COMPANY_CODE`, `COMPANY_NAME`, `COMPANY_ADDRESS`, `COMPANY_GSTIN`, `COMPANY_STATE` – the first
  company the seed makes. After that, change company details under Administration › Companies.
- `DEMO_MODE=false` for real use (hides the demo hint on the sign-in screen).

The seed makes three sign-ins, one per level (superadmin > admin > user), all with the `SEED_PASSWORD`:

- `superadmin` – looks after the whole group: the only one who can add companies, and the only one
  who can change another superadmin;
- `admin` – runs the company: adds users and sets each one's role, branch and screen access;
- `user` – the day-to-day work (sales, accounts, purchasing, stock, shop floor), without approving
  or administration.

Under Administration › Users, a new user gets a role; opening the user then shows every screen of
the system with its actions (View, Add, Update, Close, Cancel, Approve, Manage), ticked as the role
gives. Change any tick to give that user access of their own, or *Use the role's access* to go back. `npm run seed:reset` empties the
main database and every company's database and seeds them again.

## Companies

One installation serves several companies of the group. Each company has **its own MongoDB
database**, so its customers, items, stock, documents, numbers, journal, roles and audit trail
never mix with another company's.

- The main database (the one in `MONGODB_URI`, e.g. `manna_erp`) holds only the list of companies
  and the people who may sign in. A company's data is in `<main>_<code>`, e.g. `manna_erp_manna`.
- A person has **one user name and password** and a role and branch **per company**. Someone with
  several companies picks one after signing in and can switch from **Company** in the top bar.
  Someone with one company never sees the choice.
- **Administration › Companies** (only for `superadmin`, the user marked `platformAdmin`) adds a
  company, changes what is printed on its invoices, and switches a company off. A new company
  starts with the standard roles, its branches with a main warehouse each, the chart of accounts,
  posting periods for last and this fiscal year and the two retread services. Switching a company
  off keeps its data.
- **Users** works on the company you are in. Tick *Already has a sign-in* to give someone
  from another company a role here; they keep their password.
- The seed makes one company (from `COMPANY_*`) with sample documents in every module. Further
  companies are added by `superadmin` under Administration › Companies.
- Back up every database whose name starts with the main database's name.

A database made before companies were added has to be rebuilt with `npm run seed:reset` (this
deletes its data); the server says so when it starts.

### One server for real use

```
npm run build      # type-check and build frontend/dist
npm start          # the API also serves the built app: http://127.0.0.1:5000
```

## What is in it

**Retreading** – the shop's own workflow, one Job Card per tyre:

Order Form → Collection → Inspection (Job Card) → Buffing → Skiving → Cementing → Filling →
Building → Curing (cold / hot chamber, 12 tyres a batch, 5½ h a cycle) → Delivery → Invoice

- Rejected tyres go back on the delivery form with the reason and are not charged.
- The retread invoice is a normal A/R Invoice, so it shows in receivables, payments and the books.

**Sales – A/R** – Quotation → Sales Order → Delivery → A/R Invoice → Incoming Payment, plus
Returns, A/R Down Payments and Credit Memos. “Copy to” carries the open rows to the next document.

**Purchasing – A/P** – Purchase Order → Goods Receipt PO → A/P Invoice → Outgoing Payment.

**Inventory** – stock by warehouse, transfers, goods receipt / issue, counting, batches.

**Production** – bills of materials and production orders.

**Financials** – chart of accounts, journal entries (made by the system for every posting
document, or typed by hand), posting periods.

**Master data, reports, administration** – business partners, items, sales analysis,
receivables aging, users, role permissions, audit trail.

Rules the server keeps:

- Document numbers come from a series per branch (Kerala, Gujarat).
- GST is CGST + SGST inside the state and IGST outside it.
- A sales order over the customer's credit limit, or priced below cost, is saved as a draft and
  waits under **Approval Requests**.
- Stock cannot go below zero; a posting date must be in an open posting period.
- A role sees only the screens and actions ticked for it under Administration → Users & Roles.
- A user of one branch sees only that branch, also when a record's number is typed into the address bar.
- Every add, update, cancel and approval is written to the audit trail.

## Layout

```
backend/
  src/server.js, app.js      start-up, routes mounted under /api
  src/routes/                auth, master, docs (+ payments, approvals), inventory, finance,
                             admin, reports, retread, companies
  src/services/              the rules: documents, payments, stock, journal, approvals, retread …
  src/models/                Mongoose schemas; platform.js = main database (companies, users)
  src/lib/tenant.js          picks the company's database for each request
  src/seed/                  data.js (masters) and run.js (posts sample documents through the services)
  test/smoke.mjs             calls every route group; --write runs full sales and retread flows
  test/peek.mjs              node test/peek.mjs GET /stock   → what one route answers
frontend/
  src/api.ts, hooks.ts       API client and the useApi hook
  src/session.tsx            signed-in user, permissions, branch
  src/paths.ts, docs.ts      every URL, the menu, and the table of document types
  src/components/            layout, shared UI pieces, retreading pieces
  src/pages/                 one file per screen (DocList / DocForm / DocView serve all ten
                             sales and purchasing documents)
  src/styles/theme.css       the design's stylesheet: orange #FC8C14, Inter, cards, tables, tags
design/                      the design canvas, one .dc.html per screen
scripts/dev.mjs              starts the API and the front end together
```

## Checks

```
npm test                                  # backend smoke test (reads only)
npm --prefix backend run smoke -- --write # also posts documents; run npm run seed:reset after
npm --prefix frontend run build           # type-check + production build
```

## Not in this version

- No link to SAP Business One. This app keeps its own data in MongoDB.
- e-Invoice / e-Way Bill numbers are typed in; they are not fetched from the GST portal.
- “Send on WhatsApp” opens WhatsApp with the invoice text filled in; it does not send a PDF.
- No file attachments and no e-mail sending.
- Batches: a goods receipt adds to a batch, but issues, transfers and counts do not take from it yet,
  and a “Locked” batch is not blocked. Serial numbers have screens but no sample data.
- Inventory documents cannot be cancelled once added (post the opposite document instead).
- A changed role or branch applies the next time that user loads the app.
- The inventory document and production order lists show the newest 500 rows.
