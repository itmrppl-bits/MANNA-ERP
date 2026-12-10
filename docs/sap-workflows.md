# SAP Business One → Manna ERP: workflow map

A read-only map of how Manna Treads uses SAP Business One, written so the same work can be rebuilt
in Manna ERP. It is built one module at a time; each section says where its numbers come from.

**Scope (decided 10 Dec 2026): only Manna Treads (`MANNA_TREADS_LIVE`) is being replaced by Manna
ERP.** Hi-Tech Pretreads stays on SAP. Hi-Tech appears in this document only as context in Step 0
and wherever Manna Treads deals with it: Manna Treads buys tread from Hi-Tech through an
inter-company link (0.8), and that link has to keep working between Manna ERP and Hi-Tech's SAP.

**This file is in a public repository.** Prices, margins, customers' credit figures and security
findings are kept out of it. The full copy is kept outside the repository, in
`MannaHRM/localdev/sap/out/sap-workflows-full.md`.

| Part | Status |
|---|---|
| Step 0 – Inventory | **Done** (read 10 Dec 2026) |
| 1 Master data | **Done** (read 10 Dec 2026) |
| 2 Sales (A/R) | not started |
| 3 Production | not started – Manna Treads has no production in SAP (0.3) |
| 4 Purchasing (A/P) | not started |
| 5 Inventory | not started |
| 6 Quality | not used by Manna Treads (the quality add-on in 0.7 is Hi-Tech's, and empty) |
| 7 Maintenance | not used by Manna Treads (only the fleet vehicle list, 0.7) |
| 8 Finance | not started |
| 9 Controlling / costing | not started |
| 10 HR / payroll | not started (SAP holds almost no HR data, see 0.3) |
| 11 Cross-cutting | not started |
| Final: master chart, collections, posting rules, migration checklist, build order | not started |

---

## SAP in five minutes (for a web developer)

- **Company database.** Each SAP company is its own database with its own chart of accounts,
  items, customers and numbering. Manna ERP does the same (one MongoDB database per company).
- **Object type.** Every kind of record has a number. The ones that matter here:
  `17` sales order, `15` delivery, `13` A/R invoice, `14` A/R credit memo, `16` return,
  `24` incoming payment, `1470000113` purchase request, `540000006` purchase quotation,
  `22` purchase order, `20` goods receipt PO (GRPO), `18` A/P invoice, `19` A/P credit memo,
  `46` outgoing payment, `59` goods receipt, `60` goods issue, `67` stock transfer,
  `202` production order, `66` bill of materials, `30` journal entry, `112` draft.
- **Header and lines tables.** A document is one header row plus line rows: A/R invoice = `OINV`
  (header) + `INV1` (lines); sales order = `ORDR` + `RDR1`; purchase order = `OPOR` + `POR1`, and so on.
  Every posting also writes a journal entry (`OJDT` + `JDT1`).
- **DocEntry vs DocNum.** `DocEntry` is the internal key (never changes, never shown). `DocNum` is the
  printed number, taken from a **numbering series**.
- **Base and target.** "Copy to" makes a new document whose lines remember where they came from:
  `BaseType` (object type), `BaseEntry` (DocEntry) and `BaseLine` (line number). The source line's
  open quantity drops; when nothing is left open the source document closes.
- **Cancellation.** SAP does not delete a posted document. "Cancel" adds a mirror document of the same
  type that points back at the original (its lines have `BaseType` = the original's type). That is why
  some credit memo lines below have base type `14`.
- **Drafts and approvals.** A document that needs approval is saved as a **draft** (`ODRF`), an approval
  request is raised, and after approval the user adds the real document from the draft.
- **User-defined fields (UDF, `U_…`), tables (UDT, `@…`) and objects (UDO).** Our own fields on standard
  tables, our own tables, and our own document types. They show what was customised.
- **Service Layer.** SAP's REST/OData API. Everything in this document was read through it with GET
  requests only.

---

## Step 0 – Inventory

### 0.1 How this was read

- Companies read: **MANNA_TREADS_LIVE** and **HITECH_PRETREADS_LIVE**, read-only, on 10 Dec 2026.
  Nothing in SAP was created, changed, posted, closed or cancelled. The test companies were not used.
- "Last 12 months" = posting date on or after **10 Dec 2025**. "Last 3 months" = on or after 10 Sep 2026.
- Scripts (outside this repository, in `MannaHRM/localdev/sap/`):
  `workflow-inventory.mjs` (counts, series, set-up lists) and `workflow-links-sample.mjs`
  (how the newest 100 documents of each type link to earlier ones). Raw extracts are in
  `localdev/sap/out/<DB>-workflow-inventory.json` and `<DB>-workflow-links.json` (gitignored).
- **Note on counts:** SAP's count function under-counts journal entries. Module 1 listed them one by
  one: Manna Treads had 7,199 in the 12 months, 747 of them manual (the count said 244). Every other
  count in Step 0 matched a full listing wherever one was made.
- Not readable with GET requests, so **not** in this inventory yet: the names of the numbering series,
  print layouts (Crystal / PLD), installed add-ons, and authorisation settings per user. See 0.12.

### 0.2 Companies

| SAP company database | What it is (from its data) | Branches | Status here |
|---|---|---|---|
| `MANNA_TREADS_LIVE` | Manna Treads. Buys and sells retreading materials (precured and hot tread, cushion/bonding gum, curing bags, envelopes, flaps, tubes, patches, tools). **No production in SAP.** | Kerala (BPL 1) and Gujarat (BPL 3); a third, "Main" (BPL 2), is disabled | **Moves to Manna ERP** |
| `HITECH_PRETREADS_LIVE` | Hi-Tech Pretreads. **Makes** precured tread rubber (compound → calendering → building → curing) and sells it, a lot of it to Manna Treads. | Branches not switched on (single location, Kerala) | Stays on SAP; read here as context and for the inter-company link |
| `TEST_MANNA_TREADS`, `TEST_HITECH_PRETREADS` | Test copies used by our scripts | – | Not used for this map |
| `MANNA_RUBBER_LIVE`, `HITECH_RUBBER_LIVE`, `MANNA_TYRE_LIVE` | Further live companies on the same server | – | Not in scope |

Every document type, number range and approval rule below is kept separately per company. Manna ERP's
one-database-per-company design matches this.

### 0.3 What is used, and how much

Count of documents posted in the last 12 months (3 months in brackets). **Heavy** = 1,000 or more a
year, **Regular** = 100–999, **Light** = 1–99, **Unused** = none in 12 months ("old only" = used before).
Last column: what Manna ERP has today (✅ built, ⚠️ partly, ❌ not built). The Hi-Tech column is
context only (Hi-Tech stays on SAP); the "Use" column is about Manna Treads unless it says Hi-Tech.

#### Sales (A/R)

| Document | Manna Treads 12 m (3 m) | Hi-Tech 12 m (3 m) | Use | Manna ERP |
|---|---|---|---|---|
| Sales quotation | 0 | 0 | Unused | ✅ |
| Sales order | 1,187 (288) | 901 (298) | Heavy | ✅ |
| Delivery | 0 | 9 (9) – new series from Sep 2026; 105 old ones still open | Unused | ✅ |
| Return request, return | 0 (1 in 2023) | 0 | Unused | ✅ return |
| A/R down payment | 0 | 0 | Unused | ✅ |
| A/R invoice | 1,218 (282) | 812 (220) | Heavy | ✅ |
| A/R credit memo | 57 (13) | 28 (5) | Light | ✅ |
| Incoming payment | 1,599 (383) | 528 (154) | Heavy | ✅ (but see "payment to account" below) |

#### Purchasing (A/P)

| Document | Manna Treads 12 m (3 m) | Hi-Tech 12 m (3 m) | Use | Manna ERP |
|---|---|---|---|---|
| Purchase request | 0 | 408 (87) | Unused | ❌ |
| Purchase quotation | 0 | 2 (0) | Unused | ❌ |
| Purchase order | 443 (131) | 879 (258) | Regular | ✅ |
| Goods receipt PO | 432 (101) | 838 (229) | Regular | ✅ |
| Goods return request | 0 | 2 (0) | Unused | ❌ |
| Goods return | 0 (1 in 2023) | 0 | Unused | ❌ |
| A/P down payment | 0 | 0 | Unused | ❌ |
| A/P invoice | 634 (132) | 1,456 (414) | Regular | ✅ |
| A/P credit memo | 2 (0) | 13 (5) | Light | ❌ |
| Outgoing payment | 2,440 (527) | 3,884 (1,208) | Heavy | ⚠️ no payment straight to a G/L account |

#### Inventory

| Document | Manna Treads 12 m | Hi-Tech 12 m (3 m) | Use | Manna ERP |
|---|---|---|---|---|
| Inventory transfer request | 0 | 0 | Unused | – |
| Stock transfer | 0 | 2 | Unused | ✅ |
| Goods receipt | 4 | 10,852 (3,465) – the newest 100 are all **receipts from production** | Light (Hi-Tech: heavy, production) | ✅ |
| Goods issue | 5 | 11,091 (3,488) – the newest 100 are all **issues for production** | Light (Hi-Tech: heavy, production) | ✅ |
| Inventory counting | 0 | 0 | Unused | ✅ |
| Inventory posting (stock-take result) | 0 | 16 – all since 6 Nov 2026 | Unused | ⚠️ counting posts directly |
| Inventory revaluation | 0 (4 in 2023) | 6 | Unused (old only) | ❌ |
| Pick list | 0 | 1 | Unused | ❌ |

#### Production

| Item | Manna Treads | Hi-Tech 12 m (3 m) | Use | Manna ERP |
|---|---|---|---|---|
| Bills of materials | 0 | 4,056 (all "production" type) | Unused | ✅ |
| Production orders | 0 | 10,678 (3,476): 10,401 standard, 266 special, 11 disassembly; 10,407 closed, 199 planned, 55 released, 17 cancelled | Unused | ✅ (Hi-Tech's way of working is not needed) |
| Resources (machines, labour) | 0 | 0 | Unused | ✅ resource lines on BOM |

#### Finance

| Item | Manna Treads 12 m | Hi-Tech 12 m | Use | Manna ERP |
|---|---|---|---|---|
| Manual journal entries | **747 (225 in 3 m)** – corrected in module 1, see note | 324 (57) – from SAP's count, which under-counts | Regular | ✅ |
| All journal postings (manual + made by documents) | **7,199** (counted one by one in module 1) | about 43,000 (from the journal numbers used) | – | ✅ made by every document |
| Bank statements, deposits, cheques for payment | 0 | 0 | Unused | – |
| Recurring postings, budgets, posting templates | 0 | 0 | Unused | – |
| Fixed asset documents | 0 (3 asset classes set up, no assets) | 0 (same) | Unused | ❌ |

#### Drafts and approvals

| Item | Manna Treads 12 m | Hi-Tech 12 m | Manna ERP |
|---|---|---|---|
| Drafts | 566; 154 open (88 sales orders, 58 A/R invoices, 4 goods issues, …) | 481; 93 open (29 sales orders, 26 POs, 25 A/R invoices, …) | ✅ for sales orders only |
| Approval requests | 342; 75 pending | 128; 21 pending | ✅ credit limit and below-cost on sales orders |

#### Not used in either company

CRM (opportunities, activities), Service (service calls, contracts, equipment cards), Projects, MRP
alerts (Hi-Tech's item groups are set to MRP planning; whether MRP is run is checked in module 3), blanket agreements,
landed costs, A/R and A/P down payments, bank statements and deposits, budgets, fixed assets,
HR (Manna Treads has 0 employee records, Hi-Tech 1). Users and attendance live in MannaHRM, not SAP.

#### How the documents actually chain today

From the base type of the lines of the newest 100 documents of each kind:

```mermaid
flowchart LR
  subgraph MT["Manna Treads (Kerala + Gujarat branches)"]
    MSO[Sales order 17] -->|388 of 390 lines| MINV[A/R invoice 13]
    MINV -->|about half the lines| MCM[A/R credit memo 14]
    MPO[Purchase order 22] -->|1,070 of 1,081 lines| MGRPO[Goods receipt PO 20]
    MGRPO -->|794 of 826 lines| MAPI[A/P invoice 18]
    MAPI -.-> MAPCM[A/P credit memo 19]
    MINV --> MIP[Incoming payment 24]
    MAPI --> MOP[Outgoing payment 46]
  end
  subgraph HT["Hi-Tech Pretreads (one location)"]
    HPR[Purchase request 1470000113] -->|41 of 203 PO lines| HPO[Purchase order 22]
    HPO -->|184 of 186 lines| HGRPO[Goods receipt PO 20]
    HGRPO -->|129 of 171 lines| HAPI[A/P invoice 18]
    HBOM[BOM 66] --> HWO[Production order 202]
    HWO -->|issue for production| HGI[Goods issue 60]
    HWO -->|receipt from production| HGR[Goods receipt 59]
    HSO[Sales order 17] -->|755 of 755 lines| HINV[A/R invoice 13]
    HINV --> HCM[A/R credit memo 14]
    HINV --> HIP[Incoming payment 24]
    HAPI --> HOP[Outgoing payment 46]
  end
  MPO -. "B1iF inter-company: Manna Treads PO ↔ Hi-Tech SO" .- HSO
```

What this tells us:

- **Neither company uses deliveries in practice.** The A/R invoice is copied straight from the sales
  order and takes the stock out. (Manna ERP's chain has a delivery step; it must be optional.)
- **Manna Treads has no production.** Hi-Tech's production runs about 30 production orders a day, each
  with its own issue and receipt document.
- **Many A/P invoices have no GRPO behind them**: 32 of 100 at Manna Treads and 38 of 100 at Hi-Tech
  are *service* invoices (expenses typed straight onto G/L accounts, no item).
- **Most outgoing payments are not for a vendor invoice.** Of the newest 100, 54 (Manna Treads) and
  80 (Hi-Tech) pay straight to a G/L account (expense vouchers); 79 and 38 use cash. Of the incoming
  payments, 20 and 26 are to an account, not from a customer. Manna ERP needs "payment to account".
- Cheques are not used at all (0 of 200 payments sampled).

### 0.4 Branches, warehouses, bin locations

**Manna Treads** – branches switched on:

| Branch (BPL) | State | Default warehouse |
|---|---|---|
| 1 Kerala (main) | KL | 01 |
| 3 Gujarat | GJ | MTPL |
| 2 Main | – | disabled |

| Warehouse | Name | Branch | Notes |
|---|---|---|---|
| 01 | General Warehouse | Kerala | all Kerala stock |
| MTPL | Gujarat | Gujarat | all Gujarat stock |
| ENG | Engineering Store | Kerala | inactive; bin locations on |

**Hi-Tech Pretreads** (context only – stays on SAP) – no branches; 11 warehouses, all in Kerala:

| Warehouse | Name | Notes |
|---|---|---|
| 01 | Store | main store |
| 02 | RUBCO | job-work / supplier stock (question Q6) |
| 03 | Century | job-work / supplier stock (question Q6) |
| 04 | Production | **inactive** |
| 05 | Calendering | **inactive** |
| 06 | Industry Jobwork | job work |
| 07 | Store 1 (Aged Stock) | bin locations on |
| 08, 09 | Job work at two subcontractors | job work |
| 10 | Seconds | second-quality product |
| ENG | Engineering Store | inactive; bin locations on |

Bin locations: 4 (Manna Treads) and 5 (Hi-Tech) bins in all — effectively **not used**.
Batches: Manna Treads 225 batch-managed items, 71 batches; Hi-Tech 1,050 batch-managed items,
**13,897 batches** (production lots). No serial-number-managed items in either company.

### 0.5 Numbering series

The Service Layer does not give the series *names* to a read-only session, so they are shown by
number with the number range used in the last 12 months. Two rules are clear from the data:

1. **A new series every financial year.** On 1 April 2026 every document type switched to a new
   series that starts again at 1 (Kerala) or at a round number (Gujarat). Example, Manna Treads sales
   orders: series 152 (Kerala) ran to 1177 on 30 Mar 2026; series 189 started at 1 on 1 Apr 2026.
2. **One series per branch** at Manna Treads; Gujarat series start at 101, 2001, 5001, 10001 or
   30001 so the numbers never meet Kerala's.

Series in use in FY 2026-27 (since 1 Apr 2026):

| Document | Manna Treads – Kerala | Manna Treads – Gujarat | Hi-Tech |
|---|---|---|---|
| Sales order | 189: 1 → 650 | 190: 5001 → 5161 | 179: 1 → 672 |
| Delivery | – | – | 199: 1 → 9 |
| A/R invoice | 182: 1 → 639 | 183: 10001 → 10188 | 173: 1 → 567; 174: 10001 → 10019; 175: 20001 → 20002 (three invoice series, Q7) |
| A/R credit memo | 186: 1 → 24 | 187: 101 → 107 | 177: 1 → 21; 178: 1001 → 1003 |
| Incoming payment | 201: 1 → 870 | 202: 10001 → 10241 | 186: 1 → 350 |
| Purchase request | – | – | 194: 1 → 282 |
| Purchase order | 199: 1 → 306 | 200: 2001 → 2015 | 185: 1 → 634 |
| Goods receipt PO | 197: 1 → 284 | 198: 2001 → 2015 | 184: 1 → 588 |
| A/P invoice | 192: 1 → 420 (191: one invoice) | 193: 2001 → 2020 | 181: 1 → 930; 180: 1 → 79 (two series, Q7) |
| A/P credit memo | – | – | 183: 1 → 6 |
| Outgoing payment | 205: 1 → 1308 | 206: 10001 → 10260 | 188: 1 → 2673 |
| Goods receipt | 207: 1 → 2 | 208: 101 → 102 | 189: 1 → 7676 |
| Goods issue | 209: 1 → 2 | 210: 101 → 102 | 190: 1 → 7721 |
| Production order | – | – | 192: 1 → 7651 |
| Manual journal entry | 203 | 204 (30001 →) | 23 (one series for all years) |

Manna ERP today numbers per branch, not per financial year (question Q8).

### 0.6 Master data – how much there is

| Master data | Manna Treads | Hi-Tech |
|---|---|---|
| Items (active) | 2,620 (2,093) | 6,036 (5,108) |
| – valued at moving average / FIFO / by batch | 2,562 / 0 / 58 | 5,132 / 557 / 347 |
| Item groups | 17 (all "buy") | 27 (compound, chemical, consumables, SFG, FG by tread brand, "make" groups) |
| Business partners | 964: 721 customers, 243 vendors | 633: 174 customers, 459 vendors |
| – customers with a credit limit | 653 | 157 |
| Price lists | 10 (only "selling price" named) | 10 (default names) |
| **Special prices per customer** | **28,700** | 0 |
| Payment terms | 8 | 15 |
| Sales employees | 19 | 33 |
| Units of measure | 1 group, 1 unit (UoM not used; a UoM→GST UQC map is kept in `@UQC_MASTER`) | same |
| Chart of accounts (postable) | 556 (464) | 645 (523) |
| GST tax codes | 24 | 25 |
| HSN / SAC codes | 90 / 579 | 219 / 573 |
| Dimensions active | 2 of 5 | 2 of 5 |
| Cost centres | 19: one "General" per dimension + 14 **vehicles** in dimension 2 | 18: same, 13 vehicles |
| Distribution rules | 14 | 13 |
| House bank accounts | 0 | 3 |
| Employees | 0 | 1 |
| Users | 20 (2 locked) | 19 (2 locked) |

### 0.7 User-defined fields, tables and objects

**On every sales, purchase and inventory document header** (same set on `OINV`, `ORDR`, `OPOR`,
`OPCH`, `OIGN` …) – 8 fields at Manna Treads, 24 at Hi-Tech:

| Field | Meaning | Manna Treads | Hi-Tech |
|---|---|---|---|
| `U_VehicleNo`, `U_DispatchThrough`, `U_Destination` | transport details printed on the invoice | ✓ | ✓ |
| `U_LRno`, `U_LRdt` | lorry receipt number and date | | ✓ |
| `U_Distance`, `U_EWBNo` | e-way bill distance and number | (distance on the customer) | ✓ |
| `U_IRNNo`, `U_IRNAckNo`, `U_QRCode`, `U_QRImage`, `U_IRNStatus`, `U_IRNResp` | GST e-invoice (IRN) result | IRN no + QR image | full set |
| `U_WarrRefNo` | warranty reference | ✓ | ✓ |
| `U_Approval` / `U_Approve` | "approval required?" flag used by the approval queries | ✓ | ✓ |
| `U_MannaMtSo` / `U_MannaMtPo`, `U_MannaMtSoNo` | inter-company link (B1iF): Manna Treads PO ↔ Hi-Tech SO | ✓ | ✓ |
| `U_OworId`, `U_BaseId`, `U_GUID` | links written by the NAS production add-on | | ✓ |
| `U_Delivery`, `U_Freight`, `U_Payment`, `U_Machine` | delivery/freight/payment terms text; machine 1 or 2 | | ✓ |

**On document lines:** `U_TyreSerialNo` (both companies; also on production orders), and at Hi-Tech
`U_FreeText`, `U_OworId`, `U_BaseId`, `U_GUID`.

**On items** (both companies, 12 fields – the tread specification): `U_ProductType`, `U_SubTypeA`,
`U_SubTypeB`, `U_Quality`, `U_Width`, `U_Design`, `U_Length`, `U_Size`, `U_Color`, `U_TaxRate`,
`U_BeltsPerRoll` (precured tread only), `U_WeightPerRoll`. At Manna Treads only `U_TaxRate` (64 %)
and `U_SubTypeA` (30 %) are really filled; the others are 0–3 % (module 1, 1.1). The brand and
quality are kept as item properties 1–17, and the size is in the item code and name.

**Elsewhere:** `OCRD.U_Distance` (customer distance for the e-way bill), `OUSR.U_BackDate` (user may
post back-dated documents), `OWHS.U_ValueManaged`, Hi-Tech
`OWOR.U_BOMId`, `OPKL.U_Confirmed` (pick list: "confirmed – invoice it", for the inter-company flow).
No user-defined field is marked mandatory.

**User-defined tables and objects:**

| Table / object | What | Rows (Manna Treads / Hi-Tech) | Verdict |
|---|---|---|---|
| `@MANNA_IC` | settings of the inter-company sync (enabled, margin, vendor, series, warehouse…) | 13 / 8 | in use – interface |
| `@UQC_MASTER` | unit of measure → GST UQC code | 44 / 44 | in use – GST returns |
| `@E_INVCONFIG` | e-invoice connection settings | – / 1 | in use – interface |
| Fleet: `MFVEHICLE` (+ `MF_VEHDOC`), `MFVEHREQ`, `MFTRIP`, `MFFUEL`, `MFSERVICE`, `MFJOBCARD` (+ quotes) | vehicles, vehicle requests, trips, fuel, service, repair job cards; linked to ERPNext (`U_ErpId`) | vehicles 12 / 12; Hi-Tech: 7 requests, 27 trips, 8 fuel, 2 service, 2 job cards; Manna Treads: none | barely used, new |
| Hi-Tech `OPRLOG` (+ lines) | daily plant log: stages CAL/E1/E2/C1/C2/S1/S2, scheduled and down minutes, labour, power kWh, wastage, flash, quality issues, complaints | – / 8 | barely used, new |
| Hi-Tech NAS add-on: `OBOM`, `PIGE`, `PIGN`, `QCIN`, `QCPM`, `IQCP`, `@NAS_OBLT` (belt numbers per batch) | an add-on's own BOM, production issue/receipt with belt numbers, QC inspection and QC parameters | – / all 0 | **installed, not used** |

### 0.8 Add-ons and interfaces (from what they leave in the database)

| Interface | Evidence | Direction | Status |
|---|---|---|---|
| **GST e-invoice (IRN) and e-way bill** | IRN/QR/EWB fields, `@E_INVCONFIG`, saved queries "E-Billing-Invoice", "E-Invoicing - Sales Header", "E-Way Bill Status Report", "E-Invoice IRN Status Report"; a formatted search fills `U_IRNNo` on the invoice form at Manna Treads | SAP → GST portal (through a provider) → back into the invoice | in use; provider not known (Q9) |
| **B1iF inter-company** (SAP Integration Framework) | `@MANNA_IC`, `U_MannaMtSo/Po`, `OPKL.U_Confirmed`; scripts in SALES_DASHBOARD/sap-b1if | Manna Treads SO from ERPNext → Manna Treads PO to Hi-Tech → Hi-Tech SO | **switched on in live since 14 Nov 2026**: 38 POs and 38 Hi-Tech SOs up to 10 Dec (module 1, 1.3) |
| **ERPNext Field Sales app** (Frappe Cloud) and its SAP jobs, in the `SALES_DASHBOARD` repository | sales orders carry the ERPNext order name in `NumAtCard` and "From ERPNext …" in the remarks | order sync: ERPNext order → SAP sales order; credit sync: SAP customers, credit limits, balances and invoices → ERPNext; credit-period and temporary credit-extension jobs: ERPNext → SAP; pricing: Excel price list → DTW → Price List 01 | in use; details in modules 1, 2 and 11 |
| **ERPNext fleet link** | fleet UDOs with `U_ErpId` | ERPNext ↔ SAP | new, small |
| **NAS production / QC add-on** | NAS tables and UDOs | – | installed, no data |
| SAP standard: EDI, electronic documents, Concur | integration packages | – | all switched off |
| SAP dashboards / KPI mobile | about 230 of the saved queries are SAP's own dashboard queries | – | standard |

### 0.9 Saved queries and reports

About 300 saved queries per company; most are SAP's own dashboard and system queries. The ones
our people wrote (roughly 60 per company) fall into groups that Manna ERP's reports must cover:

- **GST returns:** GSTR-1 (B2B, B2CL, B2CS, CDNR, CDNUR, DOCS, EXPORT, HSN summary, summary),
  GSTR-2 B2B, GSTR-3B and its summary, GST ledger balance (input vs output), HSN lists with UoM.
- **Registers:** sales register (also item-wise, detailed), purchase register (also by GST transaction
  type, services), cash book, fund flow.
- **Receivables:** customer receivables, bill-wise receivables, customer-wise collection, on-account
  customers and suppliers, credit limit and payment terms, customer trial balance active vs inactive,
  inter-company (sister concern) balances.
- **Audit:** back-dated documents, cancelled GRPO / A/P invoice / debit note register, A/R
  cancellation and credit memo register, production order disassembly register, IT-Act cash
  and high-value transaction report, balance-sheet abnormal balances, user unlock.
- **Production (Hi-Tech):** production consumption, production order with components, production
  receipt, production yield, cost variance and duplicate receipt exceptions.
- **Stock:** stock report, stock status, group-wise summary, category-wise aging, items with no
  transactions.
- **Approval queries:** "Approval_Invoice", "Goodsissue_Approval", "GoodsReceipt_Approval" – these
  decide when a document needs approval (see 0.10).

Formatted searches (field auto-fill): 2 at Manna Treads (IRN number, warranty ref on the invoice), 0 at
Hi-Tech. Alerts: only SAP's 7 standard alerts, **all switched off**. No scheduled reports were found.

### 0.10 Approvals, users

Active approval templates (each has one stage):

| Company | Template | Documents | Condition |
|---|---|---|---|
| Manna Treads | SO-CrAmt_Exceed | sales order | over the customer's credit limit |
| Manna Treads | SO-CrDays_Exceed | sales order | a saved query (credit days exceeded) |
| Manna Treads | Negative GP | A/R invoice, delivery | gross profit below 0 % |
| Manna Treads | NEW GI & GR APPROVAL | goods receipt, goods issue | every one |
| Hi-Tech | Credit_limit | sales order | over the customer's credit limit |
| Hi-Tech | GI APPROVAL NEW | goods issue | a saved query |
| Hi-Tech | GR APPROVAL NEW | goods receipt | a saved query |
| Hi-Tech | Inventory posting | inventory posting | every one |

Inactive templates also exist for credit limit / credit days on A/R invoices, purchase orders, and
older GI/GR rules. Users: 4 authorisation groups (Finance, Sales, Purchase, Inventory); no user has a
branch or department set in SAP. Superuser rights are left to module 11 and kept out of this
public file.

### 0.11 First conclusions for the build (Manna Treads)

**Keep – the heavy, daily work:** sales order → A/R invoice (no delivery) → incoming payment;
purchase order → GRPO → A/P invoice → outgoing payment; service (no item) A/P invoices and expense
payments straight to G/L accounts; two branches, Kerala and Gujarat, each with its own series,
warehouse and GST registration; GST tax codes, HSN/SAC codes and the e-invoice fields (IRN, QR);
customer credit limits, payment terms and **customer-specific special prices** (28,700); the active
approvals (credit limit and credit days on sales orders, negative gross profit on invoices, every
goods receipt and goods issue); numbering by branch and financial year; the GST returns, registers,
receivables and audit reports; buying tread from Hi-Tech through the inter-company link.

**Simplify:** price lists (10 lists, only one named); A/R credit memos (57 a year) and A/P credit
memos (2 a year); goods receipts and issues (about 5 a year each); dimensions (only the vehicle cost
centres are real); units of measure (SAP has one; keep only the GST UQC code).

**Probably drop:** quotations, deliveries, returns, down payments, purchase requests and quotations,
goods returns, stock transfers, counting and revaluation, pick lists, bin locations, production
(Manna Treads has none in SAP), CRM, service, MRP, budgets, recurring postings, bank statements,
cheques, fixed asset documents, SAP's dashboard queries.

**Biggest gaps in Manna ERP today:** payments to and from G/L accounts (expense vouchers);
service-type A/P invoices; A/P credit memos; customer special prices; numbering by financial year;
approvals for credit days, negative gross profit and goods receipt/issue; the e-invoice fields; the
inter-company purchase order → Hi-Tech sales order link (from now on between Manna ERP and Hi-Tech's
SAP); item price groups; and the ERPNext jobs that create sales orders and read customers, credit
limits and balances (module 1, M9).

**Not in SAP at all:** the retreading workflow Manna ERP already has (order form, collection, job card,
buffing … curing, delivery). Only `U_TyreSerialNo` on lines hints at it (Q2).

### 0.12 Questions for you

1. ~~Scope~~ – **answered 10 Dec 2026:** only Manna Treads moves to Manna ERP. Hi-Tech Pretreads
   stays on SAP; `MANNA_RUBBER_LIVE`, `HITECH_RUBBER_LIVE` and `MANNA_TYRE_LIVE` are out of scope.
2. **Retreading:** Where is the retreading shop's work (job cards, curing) recorded today, if not in
   SAP? Does Manna Treads invoice retreading, and is `U_TyreSerialNo` filled for it?
3. – 7. *Hi-Tech only (its production receipts, open deliveries, stock counts, warehouses 02–05,
   extra invoice series) – no longer needed, since Hi-Tech stays on SAP.*
8. **Numbering:** should Manna ERP restart numbers every 1 April like SAP, with Gujarat's offsets?
9. **Interfaces:** Which provider sends the e-invoices (and e-way bills)? (*Answered by the data:*
   the B1iF inter-company link is switched on in live since 14 Nov 2026.) After the move, Manna ERP's
   purchase orders to Hi-Tech must still become sales orders in Hi-Tech's SAP: see module 1, M9.
10. *Hi-Tech only:* one security point about Hi-Tech's SAP set-up was found. It is kept out of this
    public file (see the full copy).
11. **Series names and print layouts:** SAP gives series names and the list of print layouts only
    through a read-only "Get…" function that the Service Layer calls with POST, which our read-only
    guard refuses on live. May I call `SeriesService_GetDocumentSeries` and
    `ReportLayoutsService_GetReportLayoutList` on **TEST_MANNA_TREADS** (they change nothing), or will
    you export the layout list from the SAP client?

---

## 1. Master data (Manna Treads)

**Source.** Read from `MANNA_TREADS_LIVE` on 10 Dec 2026, GET requests only: every item, business
partner and G/L account, the set-up lists they point at, and every document of the last 12 months
(10 Dec 2025 – 10 Dec 2026) cut down to the fields that show which master data is really used.
Scripts: `module1-master-read.mjs`, `module1-examples-read.mjs`, `module1-chain-read.mjs` in
`MannaHRM/localdev/sap/`; extracts in `localdev/sap/out/` (gitignored). The ERPNext side is taken from
the `SALES_DASHBOARD` repository (`sap-order-sync`, `sap-credit-sync`, `sap-pricing`, `sap-b1if`).

**In one paragraph.** Manna Treads' master data is small and simple: 2,093 active items, 720
customers, 243 vendors, 464 postable accounts. There are no bills of materials, no resources, no
employees and no cost centres in use. Three things make it more than a plain list:
(1) since November 2026 the tread items carry a **new code scheme shared with Hi-Tech**, because the
inter-company order needs the same item code in both companies; (2) **prices** live in Price List 01, loaded by
DTW (Data Transfer Workbench) imports from management's Excel price list, and in 28,700 customer
special prices (module 2 looks at how those are made); (3) customers, credit limits and payment terms are **mirrored to ERPNext**, where the
sales representatives take orders in the Field Sales app.

### 1.0 How the master data hangs together

```mermaid
flowchart LR
  subgraph SAP["SAP – Manna Treads"]
    IG["Item group (OITB)"] --> IT["Item (OITM)"]
    PG["Price group = item property 1–17"] --> IT
    HSN["HSN code (OCHP)"] --> IT
    IT --> PL["Price list 01 (ITM1)"]
    IT --> SP["Special price per customer (OSPP)"]
    BPG["Customer / vendor group (OCRG)"] --> BP["Business partner (OCRD)"]
    PT["Payment terms (OCTG)"] --> BP
    SLP["Sales employee (OSLP)"] --> BP
    BRN["Branch Kerala / Gujarat (OBPL)"] --> BP
    ACC["Chart of accounts (OACT)"] -->|"control account 140000 / 203000"| BP
    ACC -->|"stock, cost, revenue accounts"| WH["Warehouse (OWHS)"]
    BP --> SP
  end
  XL["Management price list (Excel)"] -->|"DTW import"| PL
  ERP["ERPNext Field Sales app"]
  BP -->|"credit sync: customers, limits, balances"| ERP
  ERP -->|"credit-period and extension approvals"| BP
  ERP -->|"order sync: sales orders"| DOC["Documents (modules 2 to 8)"]
  IT --> DOC
  BP --> DOC
  WH --> DOC
  IT -. "same item code" .- HT["Hi-Tech's item (stays on SAP)"]
```

### 1.1 Items (`OITM`)

**1 Purpose and trigger.** Every product Manna Treads buys or sells: precured tread (PCTR), hot
tread, bonding gum, vulcanising solution, curing bags, envelopes, tubes, flaps, patches, tools.
Items are made in two ways:

- **In bulk by DTW import.** The new code scheme arrived on **8 Nov 2026 (653 items)** and
  **17 Nov 2026 (239 items)**, created with the same codes in Hi-Tech; 512 old codes were made
  inactive in the same month.
- **One at a time** when a new tread size is needed: a few a day since (40 on 20 Nov), and before
  that 5–30 old-style `I-` items a month.

Who creates single items cannot be seen through the Service Layer (the item has no "created by"
field) – question M1.

**2 Links.** Item group → item → Price List 01 / special prices → every sales, purchase and stock
document line (`ItemCode`). For tread bought from Hi-Tech, the same `ItemCode` must exist in Hi-Tech's
SAP: the inter-company link copies item codes from Manna Treads' purchase order to Hi-Tech's sales
order. All 966 new-scheme items exist in Hi-Tech under the same code. Only 12 of the 1,653 old `I-`
codes do.

**The two code schemes:**

| Scheme | Example | Items (active) | Used in 12 m |
|---|---|---|---|
| Old running number `I-####` (since go-live 2023) | `I-1003` "TREAD RUBBER HOT BIKE SF 24*6" | 1,653 (1,127) | 646 |
| New scheme (Nov 2026): letters = product + brand, digits = pattern and size | `PV001202103` "PCTR VERDO MG 126 140 (POLY GOLD)" | 966 (966) | 158 |
| Odd one | `C-2186` (an item with a customer-style code, inactive) | 1 (0) | 1 |

New-scheme prefixes, read from the item names: **P** precured, **H** hot, **B** bonding gum,
**S** solution; then the brand – **MD** Manna Double Blue (Black Pearl), **MB** Manna Blue (Platinum),
**V** Verdo (Poly Gold / Diamond), **R** Rox (Silver), **S** Soorya; **T** = tractor, **E** = export.
Counts: PMD 455, PV 152, PMB 150, PR 80, PS 6; HMD 37, HV 28, HR 11, HMB 9, HS 6, HMBT 4, HMDT 1;
BM, BR, BV 4 each, BME, BRE, BVE 3 each; SM, SR, SV 2 each. What the digits mean is not written down
anywhere I could find (question M2).

**3 Key fields, how full they are, and where the value comes from** (2,620 items; "used" = 805 items
on a document in the last 12 months):

| SAP field | Meaning | Filled | Mandatory? | Value comes from | Manna ERP `Item` |
|---|---|---|---|---|---|
| `ItemCode` | item code | 100 % | **yes** (SAP), unique | typed or DTW; new scheme or `I-` number | `code` |
| `ItemName` | description; carries brand, pattern and size | 100 % | in practice | typed or DTW | `name` |
| `ItemsGroupCode` | item group (16 with items, see 1.8) | 100 % | defaults to 100 "Items" | picked | `group` |
| `InventoryItem` / `SalesItem` / `PurchaseItem` | stock item, sold, bought | yes on all (one non-stock item) | defaults | – | same names |
| `InventoryUOM` | unit, **free text** | 98 % | no | typed: KGS 2,161, Nos 227, NOS 107, Kgs 54, Mtr 16, LTR 11, 4 other spellings | `uom` |
| `SalesUnit`, `PurchaseUnit` | sales / purchase unit | 45 %, 43 % | no | typed, always 1 : 1 (no conversions; UoM groups not used, document lines say "Manual") | – |
| `ChapterID` | HSN code (link to `OCHP`) | 100 % | needed for GST | picked; 88 codes used, the same code typed in several formats (`40.0829.40` on 1,778 items, `40.08.2940` on 298, `40.08.` on 51) | `hsn` |
| `U_TaxRate` | GST rate (our field) | 64 % (81 % of used items) | no | typed: "18" 1,474, "18%" 152, "5", "12", "0" | `gstPct` |
| `GSTRelevnt`, `GSTTaxCategory`, `MaterialType` | India GST flags | 100 % (all "regular") | localisation | defaults; raw 2,214 / finished 406 | – |
| `Properties1`–`17` | **price group** = a row of management's price list ("PCTR MANNA DOUBLE BLUE (BP)" … "SOLUTION 10") | 907 new-scheme items ticked (+ some old) | no | DTW | ❌ missing |
| `ItemPrices` (`ITM1`) | price per price list | list 01 "selling price" on 1,724 items; list 02 on 311 (mostly old codes); lists 03–10 empty | no | DTW from the Excel price list | `prices` |
| `ManageBatchNumbers` | batch-managed | 225 (precured 215, hot 10); 35 used in 12 m | no; cannot change once used | set at creation | `managedBy` |
| `CostAccountingMethod` | valuation | moving average 2,562; by batch 58 | defaults | – | ❌ (only `lastCost`) |
| `GLMethod` | where accounts come from | by warehouse (2,619) | defaults | – | – |
| `MinInventory` | minimum stock | 271 items | no | typed | `stock[].reorderAt` |
| `Valid` / `Frozen` | active / inactive | 2,093 active, 527 inactive | defaults | typed / DTW | `active` |
| `U_SubTypeA`, `U_SubTypeB` | sub-type (our fields) | 30 %, 3 % | no | typed | – |
| `U_ProductType` … `U_WeightPerRoll` (10 tread-spec fields) | width, design, length, size, colour, belts per roll, weight per roll … | **0–1 %** | no | – | – |

**Never used** (same default value on every item): serial numbers, UoM groups, manufacturer, barcodes,
alternate catalogue numbers, preferred vendor, default warehouse, planning (MRP) and procurement
fields, BOM / phantom flags, properties 18–64, item projects and distribution rules.

**Mandatory, in short.** SAP itself insists only on the item code (the group and the flags default).
Manna Treads always fills: name, group, HSN, unit, and for new codes the price group and the Price
List 01 price. No user-defined field is mandatory.

**4 Statuses.**

- **Active ↔ inactive.** `Valid` / `Frozen`, optionally with from/to dates and a remark, set by hand
  or by DTW. An inactive item cannot go on a new document but stays on old ones.
- **Retired in the renaming.** 512 items went inactive in Nov 2026. Of those, 227 had been bought or
  sold earlier in the 12 months.

**5 Stock effect.** None when an item is created. SAP adds a stock row for every warehouse (01, MTPL,
ENG) by itself, and stock moves only through documents. 219 items have stock today; none are negative.

**6 Accounting effect.** None when an item is created. Because the accounts come from the warehouse,
every receipt of stock posts to `130000` "Raw Materials". Every sale posts to one revenue account,
`400000` "Sales Revenue (Domestic) - Product No.1". The cost of a sale is the item's moving-average
cost at that moment.

**7 Rules and validations.**

- The item code is unique.
- The batch flag and the valuation method cannot change once the item has stock or transactions.
- An item used on any document can only be made inactive, not deleted.
- A tread item bought from Hi-Tech must exist in Hi-Tech under the same code, or the inter-company
  order fails.
- GST documents need the HSN code.
- The dealer-price rules need a ticked price group and a Price List 01 price (see 1.8 and module 2).

**8 Exceptions and corrections.**

- **Renaming means a new code**, and the old code goes inactive. SAP keeps no link from the old code
  to the new one (question M3). 611 old `I-` precured and hot codes are still active beside the new ones.
- **Two item names are used twice** (4 items).
- **Test data in live.** Items in group "ZZ - Test" were used on three sales orders (441–443,
  27 Sep 2026) for test customers `ZZ-TEST-A/B`, all cancelled.
- **Back-dated documents.** The example item below shows 30 Nov as its creation date, but it is on a
  sales order dated 29 Nov. Users can post back-dated documents (`OUSR.U_BackDate`, and the
  "Back-Dated Document Audit Report" query).

**9 Main tables.**

- `OITM` item (key `ItemCode`)
- `OITW` item per warehouse (`ItemCode` + `WhsCode`: in stock, committed, ordered, minimum)
- `ITM1` price per price list (`ItemCode` + `PriceList`)
- `OITB` item groups (`ItmsGrpCod`)
- `OITG` property names
- `OCHP` HSN codes (`AbsEntry` ← `OITM.ChapterID`)
- `OBTN` / `OBTQ` batches
- `OSPP` / `SPP1` special prices (`CardCode` + `ItemCode`)

**10 Example – item `PV001202103`** ("PCTR VERDO MG 126 140 (POLY GOLD)"), traced from order to
invoice:

| Step | What | Date | Quantity | Price | Status now | Link |
|---|---|---|---|---|---|---|
| Item | group 101 PRECURED, unit KGS, HSN `40.08.2940`, GST rate "18%", moving average, not batch-managed, no Price List 01 price yet; the same code exists in Hi-Tech | created 30 Nov 2026 | – | – | active | – |
| ERPNext order | `SAL-ORD-2026-00181`, taken by a sales rep with a payment commitment (pay by 9 Dec), approved in ERPNext | 29 Nov | 40.2 kg | – | – | – |
| Sales order **626** (series 189, Kerala) | to customer `C-1709`, made by the order sync | 29 Nov | 40.2 kg | dealer's price | closed | `NumAtCard` = ERPNext order name |
| Purchase order **277** (series 199) | to `S-1010` Hi-Tech, made by B1iF | 29 Nov | 40.2 kg | transfer price | closed | `U_MannaMtSo` = 6976 (SO 626's DocEntry) |
| Hi-Tech sales order **638** (in Hi-Tech's SAP) | to customer `10118` (Manna Treads), made by B1iF | 29 Nov | – | – | closed | `U_MannaMtPo` = 2059 (PO 277), `U_MannaMtSoNo` = 626 |
| Purchase order **283** | a second PO for the same 40.2 kg, typed by hand | 30 Nov | 40.2 kg | transfer price | closed, never received | none – a duplicate |
| Goods receipt PO **276** (series 197) | from PO 277 | 30 Nov | 40.2 kg | transfer price | closed | base `22` / DocEntry 2059 |
| A/P invoice **417** (series 192) | from GRPO 276 (one line of a larger invoice) | 30 Nov | 40.2 kg | transfer price | open, unpaid | base `20` / DocEntry 2165 |
| A/R invoice **619** (series 182) | from SO 626; no IRN (customer not GST-registered) | 30 Nov | 40.2 kg | dealer's price | open, due 15 Dec 2026 | base `17` / DocEntry 6976 |

How the transfer price follows from the sales price (B1iF's margin rule) is covered in module 2.
The prices themselves are kept out of this public file.

### 1.2 Customers (`OCRD`, card type C)

**1 Purpose and trigger.** Everyone Manna Treads sells to: tyre retreaders and dealers, a few
corporate buyers, and 6 sister concerns. When a new dealer starts, the office creates a running
`C-####` code in SAP (49 in 2026, about 4 a month). The credit sync then copies the customer to
ERPNext, matched on the SAP code (`custom_bp_code`) and never by name, so the reps can order for it.
Most customers (579) were created in 2023, the go-live year.

**2 Links.**

- The **group** is named after a sales representative or an area ("Sales-Corporate", "Sales-Gujrat",
  "Sister Concern", "Sales - Local", …), then come payment terms, price list 01, sales employee, and
  the branches it may be used in.
- **Control account** `140000` "Trade Debtors (domestic)".
- **Special prices**: 28,700 in all.
- **Credit limit**: used by the sales-order approval (module 2).
- **ERPNext**: copied with its credit limit, balance and ageing.

**3 Key fields** (721 customers; 132 invoiced, ordered or paying in the last 12 months):

| SAP field | Meaning | Filled | Mandatory? | Value comes from | Manna ERP `BusinessPartner` |
|---|---|---|---|---|---|
| `CardCode` | code | 100 % | **yes**, unique | running `C-####` (718); test codes `ZZ-TEST-A/B`; one typo `C- 1602` | `code` |
| `CardName` | name | 100 % | **yes** | typed | `name` |
| `CardType` | customer / vendor | 100 % | **yes** | picked | `type` |
| `GroupCode` | customer group (19; 15 used in 12 m) | 100 % | defaults | picked | `group` |
| `PayTermsGrpCode` | payment terms | 100 % | defaults | Net-30 548, Net-15 65, Cash 51, Advance 26, Net-3 17, Net-7 12, Net-20 1, Net-21 1; picked, and since Nov 2026 also changeable from ERPNext credit-period requests (M9) | `paymentTerms`, `termsDays` |
| `PriceListNum` | price list | 100 % – list 01 for everyone | defaults | – | `priceList` |
| `CreditLimit` = `MaxCommitment` | credit limit and commitment limit, always equal | 653 (90 %) | no | typed; since Nov 2026 a job can raise both for an approved temporary extension in ERPNext and put them back (M9) | `creditLimit` |
| `SalesPersonCode` | sales employee | 53 % of customers; 98 % of orders and invoices | no | picked / order sync | `salesEmployee` |
| `Cellular` / `Phone1` / `EmailAddress` | mobile / phone / e-mail | 69 % / 4 % / 0 % | no | typed | `phone`, `email` |
| `ContactEmployees` (`OCPR`) | contact persons | 9 % | no | typed | `contacts` |
| `BPAddresses` (`CRD1`) | bill-to and ship-to address | 717 bill-to, 714 ship-to; only 1 customer has two ship-to | needed for GST | typed | `billTo`, `shipTo` (text) |
| `BPAddresses.State` | state – decides CGST + SGST or IGST | 99 %: KL 641, GJ 22, KT 20, TN 15, CH 5, others 1–3 | needed for GST | picked | `state` |
| `BPAddresses.GSTIN`, `GstType` | GST number and type | 36 % have a GSTIN (57 % of the customers used in 12 m); type regular 256, composition 5, blank (unregistered) 456 | no | typed | `gstin` (no type) |
| `BPFiscalTaxIDCollection.TaxId0` | PAN | **0 %** | no | – (it can be read from the GSTIN) | `pan` |
| `BPBranchAssignment` (`CRD8`) | branches it may be used in | nearly all enabled for Kerala **and** Gujarat; 107 used in Kerala, 12 in Gujarat, 1 in both | yes, with branches on | – | `branch` (one) |
| `DebitorAccount` | control account | `140000` for all | defaults | – | – |
| `U_Distance` | distance for the e-way bill (our field) | 5 % | no | typed | – |
| `Valid` / `Frozen` | active | 720 active, 1 inactive | defaults | typed | `active` |

**Never used:** discount %, price lists other than 01, TDS/TCS codes (TCS code `T01` 0.1 % exists but
is on no customer), properties, consolidation (father card), dunning, bank accounts, territories,
industries, foreign currency (INR only).

**4 Statuses.** Active / inactive only. The "credit status" is not stored: it is worked out from the
balance against the credit limit when an order is made (approval, module 2).

**5 Stock effect.** None.

**6 Accounting effect.** None when a customer is created. Every A/R invoice, credit memo and incoming
payment posts to `140000` with the customer code as the sub-ledger (`ShortName` = `CardCode`). Down
payments would use `202052` (not used).

**7 Rules and validations.**

- The code is unique.
- A GSTIN is 15 characters and starts with the state's 2-digit GST code: all are well-formed, but 4
  disagree with the address state.
- A customer must be enabled for the branch of the document.
- Sales orders over the credit limit or past the credit days go to approval.
- ERPNext and every sync match on `CardCode` only.

**8 Exceptions.**

- **588 active customers (82 %) had no business in 12 months.**
- **5 GSTINs are shared by more than one customer or vendor of the same type.** One GSTIN is on 9
  customer codes, which looks like one buyer with several depots (question M5).
- **19 parties are both customer and vendor** with the same GSTIN, such as sister concerns.
- **Test customers in live:** `ZZ-TEST-A/B`.
- **Three payment terms give the wrong due date:** "Net - 3", "Net-7" and "Net-20" have 0 days set up,
  so the due date equals the invoice date (question M6).
- **Missing GST state codes:** SAP's state list has no GST state code for KT, MH, DL, AP, HR, MP and UP.
  Customers in Karnataka and Maharashtra are among those affected.

**9 Main tables.**

- `OCRD` partner (key `CardCode`)
- `CRD1` addresses (`CardCode` + `Address` + `AdresType`; GSTIN, state)
- `OCPR` contacts
- `CRD7` tax IDs (PAN)
- `CRD8` branch assignment
- `OCRG` groups
- `OCTG` payment terms
- `OSLP` sales employees
- `OSPP` / `SPP1` / `SPP2` special prices

**10 Example – customer `C-1709`** (a dealer in the Kozhikode sales area):

| Field | Value |
|---|---|
| Created | 9 Jul 2026, code `C-1709` (next running number) |
| Group / sales employee | a sales-area group / sales employee 18 (on all its orders and invoices) |
| Payment terms | Net-15 (so invoice 619 of 30 Nov is due 15 Dec) |
| Price list / special prices | list 01 / **748 special prices** for this customer alone |
| Credit limit = commitment | set; partly used on 10 Dec 2026 (amounts kept out of this public file) |
| GST | not registered (no GSTIN), state KL, one bill-to and one ship-to address |
| Branches | enabled for Kerala and Gujarat, used only in Kerala |
| Contacts | mobile number and one contact person; no e-mail |
| Business so far | first order 248 and invoice 251 on 9 Jul 2026 (the day it was created); 9 orders, 8 invoices, 15 incoming payments by 1 Dec 2026, all in the Kerala branch; no credit memos |

### 1.3 Vendors (`OCRD`, card type S)

Same table and fields as customers, with these differences:

- **243 vendors**, codes `S-####` (one out-of-sequence code `S-12227`). 81 were used in 12 months;
  45 were created in that time.
- **Groups:** "Sundry Creditors" (210) and "Vendors" (33).
- **Payment terms:** all Net-30. No credit limits and no sales employees.
- **GSTIN:** on 97 % (100 % of the vendors used). Regular 234, composition 2.
- **States:** KL 183, TN 13, MH 11, KT 11, GJ 9, DL 5 and others.
- **Control account** `203000` "Trade Creditors (domestic)"; down-payment account `144061`.
- **Not set up:** TDS on any vendor, and bank accounts.
- **Branches:** all enabled for both; 72 used in Kerala, 7 in Gujarat.

**One vendor is almost all of the purchasing:** `S-1010`, Hi-Tech Pretreads.

**Example – vendor `S-1010` (Hi-Tech Pretreads):**

- Created at go-live (20 Mar 2023). Group "Sundry Creditors", Net-30, GST regular in Kerala, control
  account `203000`, enabled for both branches.
- **12 months:** 393 of the 443 purchase orders (375 Kerala, 18 Gujarat), 380 GRPOs, 352 A/P
  invoices and 2 A/P credit memos. 4,319 of the 4,455 GRPO lines.
- **Items bought:** 667 different items in 12 months. The 146 bought under new codes all exist in
  Hi-Tech under the same code; the 520 old `I-` codes do not.
- **The inter-company link is switched on in live** (`@MANNA_IC`: `ENABLED` = Y since 14 Nov 2026,
  `VENDOR` = S-1010, PO series 199, branch 1, warehouse 01, and the margin). Up to 10 Dec it made
  38 purchase orders here and 38 sales orders in Hi-Tech, where Manna Treads is customer `10118`.
  B1iF acts only on sales orders that came from ERPNext.
- **Other partners with "Hi-Tech" in the name:** `S-1011` and `S-1097` are vendors, `C-1172`, `C-1344`,
  `C-1549` and `C-1719` are customers. `C-1344` is Hi-Tech Rubber Industries (group Sister Concern);
  the others look like unrelated dealers.

### 1.4 Bills of materials and resources

**Not used at Manna Treads:** 0 bills of materials, 0 resources, only SAP's default resource group.
Manna Treads buys finished tread from Hi-Tech, and Hi-Tech's 4,056 BOMs stay in Hi-Tech's SAP.
Manna ERP's BOM and production order screens have no SAP counterpart at Manna Treads. They matter
only if Manna Treads' own retreading moves into Manna ERP (Step 0 question 2).

### 1.5 Chart of accounts (`OACT`)

**Structure.**

- **Size:** 556 accounts, 464 postable, 6 levels. Postable accounts have 6-digit codes (`140000`);
  the drawers have 15-digit codes.
- **Origin:** SAP's standard template (UK-style names such as "Called Up Share Capital" and
  "Bank No.1 (domestic bank transfers)"), with Indian additions: GST input and payable accounts per
  rate, Indusind Bank, Indusind Bank (GJ), SBI, cash-in-hand accounts.

| Drawer (level 1) | Postable accounts | With a balance now |
|---|---|---|
| Asset | 148 | 33 |
| Liability | 100 | 24 |
| Equity | 13 | 6 |
| Revenue | 30 | 5 |
| Expenditure | 173 | 66 |
| Drawers 6–10 | 0 | 0 |

**What is really used.**

- **134 accounts carry a balance.** 86 were posted to in the last 12 months, by documents, payments
  and manual entries; there were **7,199 journal entries** in those 12 months, 747 of them manual.
- **Sales:** every A/R invoice line goes to one revenue account, `400000`. Credit memos also go there,
  apart from 4 lines to discount accounts.
- **Stock and purchases:** every GRPO line goes to `130000` "Raw Materials" against `208040` "Goods
  Received Not Invoiced". A/P invoices from a GRPO clear `208040`; service A/P invoices go straight to
  15 expense accounts (travel, carriage out, repairs, freight, bank charges …).
- **Payments to accounts:** outgoing payments made straight to G/L accounts use 42 accounts (26 of
  them expense accounts). The top ones are miscellaneous expenses, employee trip costs, water, sales
  travel and stationery. There are **7 fuel accounts, each named after a vehicle**.
- **Cash collected by sales staff:** there are 9 "Cash in Hand <person>" accounts. Most incoming
  payments "to account" come from 4 of them, when the cash a salesperson collected is paid in.
- **Control accounts (no manual posting):** `140000`, `140010`, `140030` (debtors), `140060`, `203000`,
  `203030` (creditors). Only `140000` and `203000` are used.
- **Cash and bank accounts flagged:** 21.
- **Not used:** budgets, projects, cost centres on accounts, branch on accounts, segmentation,
  external codes, foreign currency (balances are INR only).

**Who creates accounts.** Not visible through the Service Layer (part of question M1).

**Status.** Title vs postable (`ActiveAccount`); 1 account is frozen.

**Tables.**

- `OACT` (key `AcctCode`; `FatherNum` = parent)
- Account determination lives on the warehouse (`OWHS`, 16 accounts each), the item group (`OITB`)
  and the period (`OACP`), covered in module 8.

### 1.6 Dimensions, cost centres, distribution rules

| What | Set up | Used in 12 months |
|---|---|---|
| Dimensions | 5, of which 2 active and unnamed ("Dimension 1", "Dimension 2") | – |
| Cost centres (`OPRC`) | dimension 1: only "General Center"; dimension 2: 14 vehicle cost centres `VH001`–`VH014` | **none** – no document line, payment line or manual journal line carries a cost centre |
| Distribution rules (`OOCR`) | 14, one per vehicle, 100 % | none |

Vehicle costs are tracked with vehicle-named G/L accounts instead (1.5). The same vehicles are in the
fleet table `MFVEHICLE` (Step 0, 0.7).

### 1.7 Employees and sales employees

- **Employees (`OHEM`): 0 records.** People live in MannaHRM / ERPNext HRMS, not in SAP.
- **Sales employees (`OSLP`):** 18 codes plus "-1 = no sales employee". There is no phone, e-mail,
  commission or link to an employee record. They are on 53 % of customers and on 98 % of sales orders
  and invoices.
- **The credit sync maps them to ERPNext sales persons** (`rep-map.json`), so a new customer lands
  under the right rep. The customer groups carry the reps' names too.

### 1.8 Supporting lists

| List | SAP table | Set up | Really used | Note for Manna ERP |
|---|---|---|---|---|
| Item groups | `OITB` | 17 | 16 have items; 12 were bought or sold in 12 m (not FLAPS, O RING, Engineering Tools; ZZ - Test is retired) | keep as a list |
| Price groups | item properties `OITG` 1–17 | 64 names | 17 – the rows of management's price list | **new**: `priceGroup` on the item |
| HSN codes | `OCHP` | 90 | 88 | clean to one 8-digit format |
| SAC codes | `OSAC` | 579 (SAP's list) | services only | keep a short list |
| Units of measure | none set up | – | free text on the item | 4 fixed units (KG, NOS, MTR, LTR) |
| UoM → GST UQC map | `@UQC_MASTER` | 44 (the standard UQC list) | GST returns | a `uqc` field on the unit |
| Customer / vendor groups | `OCRG` | 21 / 2 | 15 / 2 | keep; split "rep" from "area" |
| Payment terms | `OCTG` | 8 | 8 | number of days |
| Price lists | `OPLN` | 10 | 01 (and 02 on old codes) | one list + special prices (module 2) |
| Special prices | `OSPP` | 28,700 | yes | module 2 |
| Sales employees | `OSLP` | 18 | 13 on documents | small list, linked to ERPNext / MannaHRM |
| Tax codes | `OSTC` | 24 | CG+SG@18, IGST@18, CG+SG@5, IGST@5, reverse-charge @5 (old VAT/CST/excise codes unused) | module 8 |
| Tax code determination | `OTCD` | 1 rule (by `U_TaxRate` and states) | barely – users or the sync choose the tax code | module 8 |
| Withholding tax | `OWHT` | 1 (TCS 0.1 % on sales) | not assigned | module 8 |
| Branches | `OBPL` | Kerala (with GSTIN), Gujarat (**no GSTIN on the branch record**, M7), Main (disabled) | 2 | `branches` |
| States | `OCST` | 19 Indian states | GST state code missing for 7 | complete list |
| Currencies | `OCRN` | 5 | INR only | INR only |
| Banks / house bank accounts | `ODSC` / `DSC1` | 2 / 0 | – | module 8 |

### 1.9 SAP master data → proposed MongoDB documents

Stock and balances are **not** stored on the master. They are worked out from the stock ledger and
the journal (Manna ERP's `Item.stock` and `BusinessPartner.balance` would become caches at most).

| SAP (tables) | Collection | Key fields | Source reference | Quantity / amount fields | Status | Manna ERP today |
|---|---|---|---|---|---|---|
| Item (`OITM`, `ITM1`, `OITW` minimum) | `items` | `code`, `name`, `group`, `priceGroup`, `uom`, `hsn`, `gstPct`, `batchManaged`, `valuation` (`movingAverage` / `batch`), `prices.{list}`, `reorderAt` | `sap: {db: 'MANNA_TREADS_LIVE', ItemCode}`; `oldCodes[]` for renamed items; `hitechCode` (= `code` today) | `prices`, `reorderAt` (stock comes from the ledger) | `active` / `inactive` | ⚠️ exists; add `priceGroup`, `valuation`, `oldCodes`, clean `uom` / `hsn` |
| Item group (`OITB`) | `itemGroups` | `code`, `name` | `sap.ItmsGrpCod` | – | active | string on item |
| HSN (`OCHP`) | `hsnCodes` | `code` (8 digits), `description`, `gstPct` | `sap.AbsEntry` | – | – | string on item |
| Unit | `uoms` (or fixed list) | `code`, `name`, `uqc` | `@UQC_MASTER` | – | – | string on item |
| Business partner (`OCRD`, `CRD1`, `OCPR`, `CRD8`) | `businessPartners` | `code`, `name`, `type`, `group`, `branches[]`, `addresses[] {type, lines, state, gstin, gstType}`, `paymentTerms`, `priceList`, `creditLimit`, `salesEmployee`, `contacts[]`, `controlAccount` | `sap.CardCode`; `erpnext.custom_bp_code` (= code) | `creditLimit`; temporary extensions as dated records | `active` / `inactive` | ⚠️ exists; add `addresses[]` with GSTIN per address, `gstType`, `branches[]`; derive `pan` |
| Customer / vendor group (`OCRG`) | `bpGroups` | `code`, `name`, `type`, `salesArea` | `sap.GroupCode` | – | active | string |
| Payment terms (`OCTG`) | `paymentTerms` | `code`, `name`, `days` | `sap.GroupNum` | – | active | `paymentTerms` + `termsDays` on BP |
| Special prices (`OSPP`) | `specialPrices` (module 2) | `bpCode`, `itemCode`, `price`, `validFrom` / `validTo` | `sap` keys | `price` | active | ❌ |
| Sales employee (`OSLP`) | `salesEmployees` | `code`, `name`, `erpnextSalesPerson`, `hrEmployeeId` | `sap.SlpCode` | – | active | string on BP |
| G/L account (`OACT`) | `glAccounts` | `code`, `name`, `parent`, `drawer`, `level`, `postable`, `control`, `cashOrBank` | `sap.AcctCode` | balance from the journal | active / frozen | ⚠️ exists; add `parent`, `drawer`, `control`, `cashOrBank` |
| Branch (`OBPL`) | `branches` | `code`, `name`, `state`, `gstin`, `defaultWarehouse` | `sap.BPLId` | – | active | ✅ exists |
| Dimensions / cost centres / distribution rules | – (drop) | – | – | – | – | – |
| Employees (`OHEM`) | – (MannaHRM) | – | – | – | – | – |
| BOM / resources (`OITT`, `ORSC`) | – (not used by Manna Treads) | – | – | – | – | `boms` exists |

### 1.10 Keep, simplify, drop

**Keep**

- The item codes as they are (new scheme), so the codes still match Hi-Tech for inter-company orders.
- Item group, HSN, GST rate and the price group.
- The batch flag on precured and hot tread, if batches stay (question M4).
- Customers and vendors with GSTIN and state per address, payment terms, credit limit, sales employee
  and allowed branches.
- The two control accounts and the accounts that carry a balance or were posted to.
- SAP codes as source references, so ERPNext and Hi-Tech can still find everything.

**Simplify**

- **Units:** 4 fixed units, each with its GST UQC.
- **HSN:** one 8-digit format.
- **GST rate:** one number (not "18" and "18%").
- **Customer groups:** keep sales area and sales rep as two separate fields.
- **Payment terms:** a number of days, and fix the three terms with 0 days.
- **Credit and commitment limit:** one field.
- **Chart of accounts:** only the 150 or so accounts in use, with clearer names.
- **Vehicle fuel:** one fuel account plus a vehicle tag (question M8).
- **Addresses:** bill-to and ship-to.

**Drop**

- Dimensions, cost centres and distribution rules (never used).
- The 10 tread-spec fields (empty; the spec is in the code and name).
- Properties 18–64, price lists 03–10, foreign currencies.
- The unused SAP item fields (manufacturer, barcodes, MRP, serials, alternate catalogue numbers).
- Employees in SAP, BOMs and resources.
- Test items and customers.

### 1.11 What to move (for the migration checklist)

| Master data | In SAP | Suggested to move | Rule |
|---|---|---|---|
| Items | 2,620 (2,093 active) | about 1,700 | bought or sold in 12 months, or in stock, or an active new-scheme code |
| Customers | 721 | 188 | invoiced, ordered or paying in 12 months, or with an open balance |
| Vendors | 243 | 83 | same rule |
| G/L accounts | 464 postable | about 150 | carries a balance or was posted to in 12 months, plus their parents |
| Special prices | 28,700 | for the customers moved | module 2 |
| Payment terms, groups, sales employees, HSN, units, branches | small lists | all in use | cleaned as in 1.10 |

**Clean up before moving:**

- HSN formats.
- Unit spellings.
- "18" vs "18%".
- GST state codes for 7 states.
- 4 GSTIN / state mismatches.
- Shared GSTINs.
- The three 0-day payment terms.
- Test items and customers.
- The odd codes `C- 1602`, `C-2186` (item) and `S-12227`.

### 1.12 Questions for you (module 1)

- **M1.** Who creates items, customers and vendors in SAP today (which team)? In Manna ERP, should
  the same people create them, with the same running codes (`C-####`, `S-####`)?
- **M2.** Is the new item-code rule written down (what the digits after the brand letters mean)?
  Manna ERP could then build or check codes.
- **M3.** Renamed items: is there a list from old `I-` code to new code (the Nov 2026 renaming)?
  Should the 611 old precured and hot `I-` codes that are still active be retired before the move?
- **M4.** Batches: 225 tread items are batch-managed, but only 35 were used in 12 months. Should
  Manna ERP track batches for Manna Treads at all?
- **M5.** Customers sharing one GSTIN (one buyer on 9 codes): keep separate codes, or one customer
  with several ship-to addresses?
- **M6.** Payment terms "Net - 3", "Net-7" and "Net-20" have 0 days in SAP (due date = invoice date).
  Should Manna ERP use 3, 7 and 20 days?
- **M7.** The Gujarat branch has no GSTIN on its SAP branch record. In SAP India the GSTIN can also
  sit on the warehouse's location, which module 8 will check. Do you know where the Gujarat GSTIN on
  e-invoices comes from?
- **M8.** Vehicles: keep one fuel account per vehicle, or one fuel account with a vehicle field?
- **M9 – the big one.** Customers, credit limits, payment terms, prices and sales orders flow between
  ERPNext (Field Sales app) and SAP today, and B1iF passes orders on to Hi-Tech. When Manna ERP
  replaces Manna Treads' SAP:
  - Should the same syncs point at Manna ERP instead?
  - Should Manna ERP take over the app's order-taking?
  - Should Manna ERP raise Hi-Tech's sales orders in Hi-Tech's SAP itself, through the Service Layer?

## 2. Sales (A/R)

*Not started.*

## 3. Production

*Not started.*

## 4. Purchasing (A/P)

*Not started.*

## 5. Inventory

*Not started.*

## 6. Quality

*Not started.*

## 7. Maintenance

*Not started.*

## 8. Finance

*Not started.*

## 9. Controlling / costing

*Not started.*

## 10. HR / payroll

*Not started.*

## 11. Cross-cutting

*Not started.*

## Final output

*Not started: master chart, complete list of collections with stock and accounting posting rules,
migration checklist, build order.*
