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
- `COMPANY_NAME`, `COMPANY_ADDRESS`, `COMPANY_GSTIN`, `COMPANY_STATE` – printed on invoices.
- `DEMO_MODE=false` for real use (hides the demo hint on the sign-in screen).

Sign in as `admin` with the `SEED_PASSWORD`. The seed also makes `anil`, `meera`, `ravi`
(sales), `priya` (accounts), `deepa` (approver) and `biju` (shop floor), so you can see what
each role may open. `npm run seed:reset` empties the database and seeds it again.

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
                             admin, reports, retread
  src/services/              the rules: documents, payments, stock, journal, approvals, retread …
  src/models/                Mongoose schemas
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
  src/styles/theme.css       the design's stylesheet: green #1B9C05, Inter, cards, tables, tags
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
