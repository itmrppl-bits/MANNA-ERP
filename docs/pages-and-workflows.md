# Manna ERP – every page and the workflows behind it

A brief for restyling the app. It lists each screen: what it is for, what is on it, what the user
does there, and which screen comes next. The routes are in `frontend/src/App.tsx` and the menu in
`frontend/src/paths.ts`.

A new style has to keep three things:

- the **workflows**: which document comes from which;
- the **actions** on each screen;
- the **states** every screen can be in (loading, empty, error, refused access).

Layout, colour and type are free to change.

---

## 1. How the app is put together

### 1.1 The shell (on every page after sign-in)

`components/AppLayout.tsx` + `components/Sidebar.tsx`

| Part | What it does |
|---|---|
| **Top bar** (white, 48 px) | Logo, where you are ("Sales – A/R / Sales Orders"), the search box (Ctrl K or /: screens, and records from 2 letters), the approval bell (dot while some wait), your avatar (company, branch, sign out). |
| **Sidebar** (light grey, left) | Product and company, **Approval requests** with the waiting count, **Modules**, **Pinned** screens, your name with ⋮ (company, branch, sign out). Closes to an icon rail; the app remembers which. |
| **Module column** (white) | The screens of the module you are in, as a tree (e.g. Retreading › Shop Floor › Job Cards), each with a **pin**. It follows the page, and clicking another module shows its screens. |
| **Phone** (900 px and narrower) | The top bar gets ☰ and puts search on its own line. The sidebar slides in as a drawer. |
| **Printing** | The top bar and sidebar are hidden, so only the page (or the tax invoice) prints. |

**Who sees what.** Each role has ticks per screen:

- **View** shows the screen in the menu. They start from the user's role and can be changed per user on the user's form.
- **Add, Update, Close, Cancel and Approve** show the matching buttons.

A screen opened without View shows "No access". Companies is shown only to the person who looks
after all companies.

### 1.2 Page patterns (most screens are one of these four)

| Pattern | Used by | Always has |
|---|---|---|
| **List** | Sales orders, invoices, payments, job cards, items, partners… | Title, breadcrumb, **+ Add** button, status tabs (Open / Overdue / Closed / Cancelled / Drafts / All), search, date range, branch, table (No. ↓, date, partner, status, total), **Export CSV**, **Print**. Clicking a row opens it. |
| **Add form** | Every document | Header (partner, dates, branch, reference), **Copy from an open document**, rows table (Item No., Description, Quantity, UoM, Warehouse, Unit Price, Disc. %, Tax Code, Total; an empty last row for the next one), totals box (before discount, discount, tax, rounding, total), a note on what the document does to stock, Remarks, **Add** / **Cancel**. An approval warning shows before saving if it will need approval. |
| **Document view** | Every saved document | Header with number and status tag, rows with **Open Qty**, totals, **Related documents** (where it came from, what was made from it), **Stock** section (what moved in or out of which warehouse), the journal entry, the audit trail. Actions: **Copy To ▾**, **Close**, **Cancel document**, **Print**, **Edit** (drafts). |
| **Master record** | Business partner, item | Tabs or sections, an Edit/Change mode, the open documents and balances for that record. |

### 1.3 States (show these on every screen)

The reference page for them is `pages/States.tsx`:

- **Loading:** spinner + "Loading …".
- **Empty:** a title + one sentence + the Add button.
- **Error:** "Could not …" + Try again.
- **Message after saving:** a toast.
- **Refused access:** the screen name + your role.
- **Field errors:** shown next to the field, and the tab holding them opens.

---

## 2. Every page

### Sign-in and home

| Page | Route | What it is | On the page | Goes to |
|---|---|---|---|---|
| **Sign in** | `/sign-in` | Outside the shell. Form on the left, an orange panel on the right saying what the app does. | User name, password, Sign in; hint "sign in as admin or user". | Dashboard |
| **Dashboard** | `/` | How the business is doing at a glance. | Period buttons (30 days / 90 days / 12 months). Welcome strip with approvals waiting and **Open approvals**. Figure cards: sales orders, invoiced, collected, receivables (overdue in red), tyres in the shop. Invoiced-by-month bars with a **Table** toggle. Top customers. Quick buttons: + Sales Order, + A/R Invoice, + Payment, Customers, Stock, Aging. | Each card opens its list |
| **Approval requests** | `/approvals` | Documents stopped by a rule and saved as drafts, waiting for an approver. | Tabs: Waiting / Approved / Rejected. Each request shows the document, who asked, the rule in plain words ("over credit limit", "selling below cost") and the reason. **Approve**, **Reject** (with a note), **Open the draft**. | The draft document |

### Retreading (tyres sent in by customers)

| Page | Route | What it is | On the page | Goes to |
|---|---|---|---|---|
| **Order Forms** | `/retread/orders` | One form per customer visit, one line per tyre. | Tabs: All / To collect / In production / Invoiced / Cancelled. **+ Order Form**. | Order Form |
| **Order Form** | `/retread/orders/new`, `/:orderNo` | Add or open an order. It can be changed until the tyres are collected. | Customer, then a tyre row each: size, brand, serial no., tread pattern, process (Cold / Hot), rate (18 % GST). **Print order form**, **Cancel order**. | Collection |
| **Collection** | `/retread/collection` | Orders whose tyres still have to come in, and the collection slips already written. | Two lists: "Waiting to be collected" and "Collection slips". | Collect one order |
| **Collect an order** | `/retread/collection/:orderNo` | Receive the tyres. Each tyre ticked gets its own Job Card. | Per tyre: received ✓, visible damage, driver. **Print collection slip**. | Job Cards |
| **Production board** | `/retread/board` | Every tyre in the shop as a card under its stage (a kanban). | Columns: Inspection → Buffing → Skiving → Cementing → Filling → Building → Curing → Ready. Each card has **Next →** (Inspect →, Deliver →, Send back →). Curing batches strip. **+ Order Form**. | Job Card, Curing |
| **Job Cards** | `/retread/job-cards` | One card per tyre, following it from inspection to delivery. | Tabs: In the shop / Ready / Rejected / Delivered / All; search; the flow strip (Order Form → Collection → Inspection · Job Card → stages → Curing → Delivery → Invoice). | Job Card |
| **Job Card** | `/retread/job-cards/:jobNo` | One tyre. | **Initial inspection** (pass or reject, with reason). **Shop-floor stages**, each ticked Done with operator and time; Undo. **Print job card**. | Board, Curing |
| **Curing** | `/retread/curing` | The two curing chambers (Cold, Hot). | Each chamber: the tyres in its batch, **Start batch now**, the time left while it runs, **Take out** (early takes a confirm). "Built tyres waiting to cure" with **Add to batch**. | Deliveries |
| **Deliveries** | `/retread/deliveries` | Orders with tyres ready to go back, and delivery forms already made. | "Ready to go back" and "Delivery forms". | Delivery form |
| **Delivery form** | `/retread/deliveries/:no` | Tick each tyre as it is loaded, then dispatch. | Per tyre: job card, result, loaded ✓. **Print Delivery Form**, **Dispatch**. Dispatch makes the invoice. | Retread Invoice |
| **Retread Invoices** | `/retread/invoices` | Invoices the retreading flow made. Each one is also an A/R Invoice in Sales. | Status tags: Paid / Part paid / Overdue / Unpaid / Cancelled. | Invoice |
| **Retread Invoice** | `/retread/invoices/:no` | The printable tax invoice for one delivery. Rejected tyres are listed at zero. | Invoice print layout. | Incoming Payment |

### Sales – A/R

All sales documents use the List → Add form → Document view patterns. They differ only in labels
and what they do to stock (`frontend/src/docs.ts`).

| Page | Route | What it does | Copy to |
|---|---|---|---|
| **Sales Quotations** | `/sales/quotations` | An offer with a "valid until" date. Reserves nothing. | Sales Order |
| **Sales Orders** | `/sales/orders` | The customer's order. Quantities are **committed** in the warehouse. Over the credit limit → saved as a draft for approval. | Delivery, A/R Down Payment, A/R Invoice; Production Order |
| **Deliveries** | `/sales/deliveries` | Stock **leaves** the warehouse. | Return, A/R Invoice |
| **Returns** | `/sales/returns` | Stock **comes back**. Needs a reason. | A/R Credit Memo |
| **A/R Down Payments** | `/sales/down-payments` | Asks for money in advance; no stock. Later used against an invoice, or refunded. | – |
| **A/R Invoices** | `/sales/invoices` | Bills the customer and posts to the ledger. Rows from a delivery only bill; other rows also take stock out. Below cost → draft for approval. **Prints as the SAP-style tax invoice** (HSN, GST table, bank, PAN, declaration, terms). | A/R Credit Memo |
| **A/R Credit Memos** | `/sales/credit-memos` | Gives credit, with a reason. Rows from a return only credit; other rows also take stock back. Prints as a credit note. | – |

### Purchasing – A/P

| Page | Route | What it does | Copy to |
|---|---|---|---|
| **Purchase Orders** | `/purchasing/orders` | What we ordered. Quantities show as **ordered**. | Goods Receipt PO, A/P Invoice |
| **Goods Receipt PO** | `/purchasing/goods-receipt-po` | Goods arrive. Stock **comes in**. | A/P Invoice |
| **A/P Invoices** | `/purchasing/invoices` | The vendor's bill. Rows from a receipt only bill; other rows also take stock in. | – |

### Business partners

| Page | Route | What it is | On the page |
|---|---|---|---|
| **Business Partners** | `/master/business-partners` | Customers, vendors and leads in one list. | Tabs: All / Customers / Vendors / Leads. Balance column (what we owe shows with –). **+ Add**. |
| **Business Partner** | `…/new`, `…/:code` | Add or change one. | Sections: General (name, GSTIN, PAN, state, phone, e-mail, sales employee, price list, payment terms, credit limit), **Addresses** (bill-to and ship-to), **Contact persons** (+ Add contact person), **Credit and open documents** (open invoices, open orders, open A/P invoices, open POs), Remarks. A lead has **Make customer**. |
| **Customers** | `/master/customers` | Each customer against the credit limit. | Columns: customer, group, state, credit limit, balance, open orders, over / under (bar). A side panel shows one customer's open documents and has **+ Sales Order** and **+ Incoming Payment**. |

### Banking

| Page | Route | What it is | On the page |
|---|---|---|---|
| **Incoming Payments** / **Outgoing Payments** | `/banking/incoming`, `/banking/outgoing` | Money in from customers / money out to vendors. | List: No., date, partner, means (cash, transfer), applied to (invoice numbers + what stayed on account), status, amount. **+ Add**. |
| **Add a payment** | `…/new` | Pick a partner, tick the open invoices, say how the money came. | Open invoices table (invoice, due date, balance due, amount to apply; **Tick every invoice**). **Means of payment**: cash (account + amount), bank transfer (account, date, reference/UTR, amount). Summary box. Posting date, branch, remarks. |
| **Payment** | `…/:docNum` | One payment. | What was received or paid, the invoices it settled (or "refund of"), its journal entry. **Print**, **Cancel**. |

### Inventory

| Page | Route | What it is | On the page |
|---|---|---|---|
| **Item Master Data** | `/master/items` | What is sold, bought and kept. | List: item, group, UoM, HSN, GST %, in stock, committed, ordered, available. A side panel shows one item's prices per list and stock per warehouse. **+ Add item** / **Change**. Item No., "inventory item" and batch/serial tracking are fixed once the item exists. |
| **Stock** | `/inventory/stock` | What is where. | Views: **By warehouse** (in stock, committed, ordered, available, value), **Movements** (date, document, in, out, balance), **At or below reorder level** (suggested to buy, usual vendor; **Add Purchase Order**). Buttons: + Goods Receipt, Transfer. |
| **Goods Receipt** | `/inventory/goods-receipt` | Stock in without a purchase (opening stock, found stock). | Reason, reference, rows with unit cost. |
| **Goods Issue** | `/inventory/goods-issue` | Stock out without a sale (damage, own use). | Reason, rows; cost is the average. |
| **Inventory Transfer** | `/inventory/transfer` | Move stock between warehouses. | From / to warehouse; per row "from: now → after" and "to: after". |
| **Inventory Counting** | `/inventory/counting` | Count and correct. | Per row: in stock, counted, difference (– red, + green); value of differences; counted by. |
| **Batches & Serials** | `/inventory/batches` | Batch numbers (qty, expiry) and serial numbers (one piece each). | Tabs: All / Batches / Serial numbers. Expiry in red when past, amber in the last 30 days. **+ Add batch or serial**, **Change status**. |

The four warehouse documents above share one list, one add form and one read-only view
(`InvDocList`, `InvDocForm`, `InvDocView`). A saved document cannot be changed; it posted when it was
added.

### Production (not used by Manna Treads; kept for the other companies)

| Page | Route | What it is | On the page |
|---|---|---|---|
| **Bill of Materials** | `/production/bom` | What goes into one product and what that costs. | Choose a product, then a components table (item, qty, warehouse, cost); an empty last row. A component with its own BOM links to it. |
| **Production Orders** | `/production/orders` | Planned, on the floor, done. | Tabs by status. **+ Add**. |
| **Add Production Order** | `…/new` | A product with a BOM, how many, by when, into which warehouse; can start from a sales order. | Components needed, with shortages. |
| **Production Order** | `…/:docNum` | One order. | Steps **Release → Report completion → Close** (or Cancel). Components: planned, issued, still needed, available, short by; **Add a purchase order** for what is short. |

### Financials

| Page | Route | What it is | On the page |
|---|---|---|---|
| **Chart of Accounts** | `/financials/accounts` | The account tree with balances. | Search, a tree of title accounts and accounts (code, name, type, balance). **+ Add account**. |
| **Journal Entries** | `/financials/journal-entries` | Every posting, newest first. | Tabs: All / Manual. The source document links back. |
| **Add Journal Entry** | `…/new` | A manual entry. | Rows of G/L account + debit or credit; must balance. Errors per row. |
| **Journal Entry** | `…/:number` | One entry. | Its rows and the document that made it. |
| **Posting Periods** | `/financials/posting-periods` | Which dates still accept documents. | Fiscal year, period, from–to, status (Unlocked / Locked except sales / Locked / Closed for good), note. **+ Add period**, **Change**. |

### Reports

| Page | Route | On the page |
|---|---|---|
| **Sales Analysis** | `/reports/sales` | Date range (defaults to 1 April of this financial year); **Group by** customer / item / month / sales employee; columns invoices, quantity, sales before tax, gross profit, share (bar). |
| **Receivables Aging** | `/reports/aging` | "Count days late to" date. Buckets: Not due / 1–30 / 31–60 / 61–90 / 90+ (coloured tiles) and Total to collect. Per customer, expandable to invoices: due date, days late, balance due. |

### Administration

| Page | Route | What it is | On the page |
|---|---|---|---|
| **Users** | `/admin/users`, `/admin/users/:userName` | Who may sign in, at three levels: superadmin > admin > user. | List with Full Name / User name / Role / Status filters and **+ Add User** (dialog: user name, full name, role, branch, password). The user's form has tabs **User Details** (name, branch, can sign in), **Roles & Permissions** (the role, then every screen with View / Add / Update / Close / Cancel / Approve / Manage ticks, starting from the role; changing a tick gives the user access of their own; *Use the role's access* goes back) and **Password**, plus a side panel. Only a superadmin can change a superadmin. |
| **Audit Trail** | `/admin/audit` | Every add, change, approval and sign-in. | When, who, action, what, document; filters; Export CSV, Print. |
| **Companies** | `/admin/companies` | The group's companies, each with its own database. Shown only to the person who looks after all companies. | List (code, name, GSTIN, state, users, switched on). **Add company**. **Edit** includes the **Invoice footer**: PAN, bank (name, branch, account no., IFSC), jurisdiction, declaration, terms. |

### Not in the menu

- `pages/States.tsx`: the reference for loading, empty, error and access states.
- The other files in `pages/`, such as `SalesOrder.tsx`, `Invoice.tsx` and `APInvoice.tsx`, are early
  mock-ups and no route points at them. The live documents use `DocList`, `DocForm` and `DocView`.

---

## 3. The workflows (which page leads to which)

### 3.1 Sales: Manna Treads' main flow

```mermaid
flowchart LR
  Q["Sales Quotation"] -->|Copy To| SO["Sales Order<br>(stock committed)"]
  SO -->|"over credit limit"| AP1["Approval request"] -->|approve| SO
  SO -->|Copy To| DL["Delivery<br>(stock out)"]
  SO -->|Copy To| DP["A/R Down Payment"]
  SO -->|Copy To| INV["A/R Invoice<br>(stock out if not delivered)"]
  DL -->|Copy To| INV
  DL -->|Copy To| RT["Return (stock in)"]
  RT -->|Copy To| CM["A/R Credit Memo"]
  INV -->|"below cost"| AP2["Approval request"] -->|approve| INV
  INV -->|Copy To| CM
  INV --> PAY["Incoming Payment"]
  DP -. "used against" .-> INV
```

The pages in order:

1. Customers or Sales Orders, then + Sales Order.
2. The Add form, using **Copy from an open document** to start from a quotation.
3. The order view: **Copy To ▾** → A/R Invoice.
4. The invoice view, then **Print** (the tax invoice).
5. Banking → Add Incoming Payment, and tick the invoice.

Manna Treads skips quotations, deliveries and down payments. It goes Sales Order → A/R Invoice →
Incoming Payment.

### 3.2 Purchasing

```mermaid
flowchart LR
  LOW["Stock: at or below reorder level"] -->|"Add Purchase Order"| PO["Purchase Order<br>(stock ordered)"]
  PO -->|Copy To| GR["Goods Receipt PO<br>(stock in)"]
  PO -->|Copy To| API["A/P Invoice"]
  GR -->|Copy To| API
  API --> OP["Outgoing Payment"]
```

### 3.3 Retreading (other company; Manna Treads does not use it)

```mermaid
flowchart LR
  OF["Order Form"] --> CO["Collection<br>(one Job Card per tyre)"]
  CO --> IN["Inspection on the Job Card"]
  IN -->|reject| REJ["Rejected (billed at zero)"]
  IN -->|pass| FL["Buffing → Skiving → Cementing<br>→ Filling → Building"]
  FL --> CU["Curing chamber batch"]
  CU --> RD["Ready"]
  RD --> DV["Delivery form → Dispatch"]
  REJ --> DV
  DV --> RI["Retread Invoice<br>(also an A/R Invoice)"]
  RI --> PAY["Incoming Payment"]
```

### 3.4 Approvals

The rules that save a document as a draft instead of posting it:

- **Sales order over the credit limit:** the balance plus open orders plus this order is more than
  the limit.
- **Approval set to Yes** on the order's Accounting tab.
- **Invoice row priced under cost.**

The draft appears in **Approval requests** and in the list's **Drafts** tab, and adds to the count
in the sidebar. **Approve** posts it; **Reject** sends it back with a note.

### 3.5 Inventory and month end

```mermaid
flowchart LR
  ST["Stock"] --> GRc["Goods Receipt"]
  ST --> GI["Goods Issue"]
  ST --> TR["Inventory Transfer"]
  ST --> CN["Inventory Counting"]
  GRc --> JE["Journal Entry (automatic)"]
  GI --> JE
  CN --> JE
  INV2["Invoices, payments"] --> JE
  JE --> COA["Chart of Accounts balances"]
  PP["Posting Periods"] -. "close the month" .-> JE
  JE --> REP["Reports: Sales Analysis, Aging"]
```

### 3.6 Administration: once, at the start

Here is the setup, in order:

1. **Companies:** add the company, then fill in the invoice footer.
2. **Users:** add users with a role and a branch, then open each one to tick the screens they may use.
3. **Posting Periods:** open the year's months.
4. **Chart of Accounts:** set up the accounts.
5. **Item Master Data** and **Business Partners:** add the items and partners.

From then on, every change shows in the **Audit Trail**.

---

## 4. Notes for the new style

- **Density.** People keep these screens open all day and type many rows. The rows table and the
  totals box are the most used parts of the app, so keep rows compact and the keyboard working:
  Tab moves along a row, and the empty last row adds the next one.
- **Status tags** are the same everywhere:
  - Open, Draft (waiting approval), Closed, Cancelled.
  - Paid, Part paid, Overdue, Unpaid.
  - In the shop, Ready, Rejected, Delivered.
- **Money** is Indian format with ₹ (₹1,23,456), and tax invoices show paise. Negative amounts (what
  we owe) show with –.
- **Every list has Export CSV and Print.** Every document view has Print.
- **The style** follows the "Brief · ERPNext style" mockups:
  - neutral greys on white, Inter at 13 px;
  - near-black `#171717` for the main button;
  - grey `#F3F3F3` for inputs and second buttons;
  - indigo `#5E64FF` for charts;
  - pills: orange `#FFF1E7`/`#A3430A` for drafts and unpaid, blue `#E6F0FF`/`#1E4FC2` for open, grey for closed, green `#E4F5E9`/`#166534` for paid.

  The tokens are in `frontend/src/styles/theme.css`.
