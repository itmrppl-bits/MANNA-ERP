/**
 * Every screen's URL. Link with <Link to={PATHS.X}>, never a bare string.
 * Marketing documents (quotation … A/P invoice) get their URLs from docs.ts: docList / docNew / docView.
 */
export const PATHS = {
  SignIn: '/sign-in',
  /** the plant workers' phone app */
  Floor: '/floor',
  /** the pick-up drivers' phone app */
  Driver: '/driver',
  Main: '/',
  Approvals: '/approvals',

  // Retreading
  RTBoard: '/retread/board',
  RTOrders: '/retread/orders',
  RTOrderNew: '/retread/orders/new',
  RTCollection: '/retread/collection',
  RTJobCards: '/retread/job-cards',
  RTCuring: '/retread/curing',
  RTDeliveries: '/retread/deliveries',
  RTInvoices: '/retread/invoices',

  // Sales – A/R
  SalesQuotation: '/sales/quotations',
  SalesOrders: '/sales/orders',
  SalesOrder: '/sales/orders/new',
  SalesOrderView: '/sales/orders',
  Delivery: '/sales/deliveries',
  Returns: '/sales/returns',
  ARDownPayment: '/sales/down-payments',
  Invoices: '/sales/invoices',
  Invoice: '/sales/invoices/new',
  ARCreditMemo: '/sales/credit-memos',

  // Purchasing – A/P
  PurchaseRequest: '/purchasing/requests',
  PurchaseOrder: '/purchasing/orders',
  GoodsReceiptPO: '/purchasing/goods-receipt-po',
  APInvoice: '/purchasing/invoices',

  // Banking
  Payments: '/banking/incoming',
  Payment: '/banking/incoming/new',
  OutgoingPayments: '/banking/outgoing',
  OutgoingPayment: '/banking/outgoing/new',

  // Inventory
  Stock: '/inventory/stock',
  InventoryTransfer: '/inventory/transfer',
  GoodsReceipt: '/inventory/goods-receipt',
  GoodsIssue: '/inventory/goods-issue',
  InventoryCounting: '/inventory/counting',
  Batches: '/inventory/batches',

  // Production
  BOM: '/production/bom',
  ProductionOrders: '/production/orders',
  ProductionOrder: '/production/orders/new',

  // Financials
  GLAccounts: '/financials/accounts',
  JournalEntries: '/financials/journal-entries',
  JournalEntry: '/financials/journal-entries/new',
  PostingPeriods: '/financials/posting-periods',
  Vehicles: '/financials/vehicles',
  FixedAssets: '/financials/fixed-assets',

  // Master data
  BusinessPartners: '/master/business-partners',
  BusinessPartner: '/master/business-partners/new',
  Customers: '/master/customers',
  Items: '/master/items',

  // Reports
  Reports: '/reports/sales',
  ReportsAging: '/reports/aging',

  // Administration
  Users: '/admin/users',
  Companies: '/admin/companies',
  Audit: '/admin/audit',
} as const;

export type PathKey = keyof typeof PATHS;

/** Open one record: rtOrder('RO-1042') → /retread/orders/RO-1042 */
export const rtOrder = (orderNo: string) => `${PATHS.RTOrders}/${orderNo}`;
export const rtCollect = (orderNo: string) => `${PATHS.RTCollection}/${orderNo}`;
export const rtJobCard = (jobNo: string) => `${PATHS.RTJobCards}/${jobNo}`;
export const rtDelivery = (deliveryNo: string) => `${PATHS.RTDeliveries}/${deliveryNo}`;
export const rtInvoice = (invoiceNo: string) => `${PATHS.RTInvoices}/${invoiceNo}`;
export const productionOrder = (docNum: number | string) => `${PATHS.ProductionOrders}/${docNum}`;
export const journalEntry = (number: number | string) => `${PATHS.JournalEntries}/${number}`;
export const businessPartner = (code: string) => `${PATHS.BusinessPartners}/${code}`;

export interface NavItem {
  label: string;
  /** shorter name for the menu bar */
  short?: string;
  to: string;
  /** permission screen whose "View" shows this item (Users & Roles) */
  screen: string;
  /** when set, only the exact path lights the item (otherwise sub-pages light it too) */
  exact?: boolean;
  /** shown only to the person who looks after all companies; `screen` is not used then */
  platform?: boolean;
}
/** A sub-menu inside a module: opens to the right, like Inventory › Inventory Transactions in SAP. */
export interface NavSub { label: string; items: NavItem[] }
export type NavEntry = NavItem | NavSub;
export interface NavGroup { label: string; items: NavEntry[] }

export const isSub = (e: NavEntry): e is NavSub => 'items' in e;
/** Every screen of a module, sub-menus included. */
export const leaves = (g: { items: NavEntry[] }): NavItem[] => g.items.flatMap((e) => (isSub(e) ? e.items : [e]));

/** The menu: "Main" items are links in the menu bar, each module is a dropdown with sub-menus (on phones, a list in the drawer). */
export const NAV_MAIN: NavItem[] = [
  { label: 'Dashboard', to: PATHS.Main, screen: 'dash', exact: true },
  { label: 'Approval Requests', short: 'Approvals', to: PATHS.Approvals, screen: 'appr' },
];

/** The modules, grouped the way SAP Business One groups them. */
export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Retreading',
    items: [
      { label: 'Order Form', to: PATHS.RTOrders, screen: 'rt' },
      { label: 'Collection', to: PATHS.RTCollection, screen: 'rt' },
      {
        label: 'Shop Floor',
        items: [
          { label: 'Production Board', to: PATHS.RTBoard, screen: 'rt' },
          { label: 'Job Cards', to: PATHS.RTJobCards, screen: 'rt' },
          { label: 'Curing', to: PATHS.RTCuring, screen: 'rt' },
        ],
      },
      { label: 'Deliveries', to: PATHS.RTDeliveries, screen: 'rt' },
      { label: 'Invoices', to: PATHS.RTInvoices, screen: 'rt' },
    ],
  },
  {
    label: 'Sales – A/R',
    items: [
      { label: 'Sales Quotations', to: PATHS.SalesQuotation, screen: 'so' },
      { label: 'Sales Orders', to: PATHS.SalesOrders, screen: 'so' },
      { label: 'Deliveries', to: PATHS.Delivery, screen: 'dlv' },
      { label: 'Returns', to: PATHS.Returns, screen: 'dlv' },
      { label: 'A/R Down Payments', to: PATHS.ARDownPayment, screen: 'inv' },
      { label: 'A/R Invoices', to: PATHS.Invoices, screen: 'inv' },
      { label: 'A/R Credit Memos', to: PATHS.ARCreditMemo, screen: 'inv' },
    ],
  },
  {
    label: 'Purchasing – A/P',
    items: [
      { label: 'Purchase Requests', to: PATHS.PurchaseRequest, screen: 'buy' },
      { label: 'Purchase Orders', to: PATHS.PurchaseOrder, screen: 'buy' },
      { label: 'Goods Receipt PO', to: PATHS.GoodsReceiptPO, screen: 'buy' },
      { label: 'A/P Invoices', to: PATHS.APInvoice, screen: 'buy' },
    ],
  },
  {
    label: 'Business Partners',
    items: [
      { label: 'Business Partner Master Data', to: PATHS.BusinessPartners, screen: 'cust' },
      { label: 'Customers', to: PATHS.Customers, screen: 'cust' },
    ],
  },
  {
    label: 'Banking',
    items: [
      {
        label: 'Incoming Payments',
        items: [
          { label: 'Incoming Payments', to: PATHS.Payments, screen: 'pay' },
          { label: 'Add Incoming Payment', to: PATHS.Payment, screen: 'pay', exact: true },
        ],
      },
      {
        label: 'Outgoing Payments',
        items: [
          { label: 'Outgoing Payments', to: PATHS.OutgoingPayments, screen: 'vpay' },
          { label: 'Add Outgoing Payment', to: PATHS.OutgoingPayment, screen: 'vpay', exact: true },
        ],
      },
    ],
  },
  {
    label: 'Inventory',
    items: [
      { label: 'Item Master Data', to: PATHS.Items, screen: 'cust' },
      { label: 'Stock', to: PATHS.Stock, screen: 'stock' },
      {
        label: 'Inventory Transactions',
        items: [
          { label: 'Goods Receipt', to: PATHS.GoodsReceipt, screen: 'stock' },
          { label: 'Goods Issue', to: PATHS.GoodsIssue, screen: 'stock' },
          { label: 'Inventory Transfer', to: PATHS.InventoryTransfer, screen: 'stock' },
          { label: 'Inventory Counting', to: PATHS.InventoryCounting, screen: 'stock' },
        ],
      },
      { label: 'Batches & Serials', to: PATHS.Batches, screen: 'stock' },
    ],
  },
  {
    label: 'Production',
    items: [
      { label: 'Bill of Materials', to: PATHS.BOM, screen: 'prod' },
      { label: 'Production Orders', to: PATHS.ProductionOrders, screen: 'prod' },
    ],
  },
  {
    label: 'Financials',
    items: [
      { label: 'Chart of Accounts', to: PATHS.GLAccounts, screen: 'fin' },
      { label: 'Journal Entries', to: PATHS.JournalEntries, screen: 'fin' },
      { label: 'Posting Periods', to: PATHS.PostingPeriods, screen: 'fin' },
      { label: 'Vehicles & Fuel', to: PATHS.Vehicles, screen: 'fin' },
      { label: 'Fixed Assets', to: PATHS.FixedAssets, screen: 'fin' },
    ],
  },
  {
    label: 'Reports',
    items: [
      {
        label: 'Sales and Receivables',
        items: [
          { label: 'Sales Analysis', to: PATHS.Reports, screen: 'rep' },
          { label: 'Receivables Aging', to: PATHS.ReportsAging, screen: 'rep' },
        ],
      },
    ],
  },
  {
    label: 'Administration',
    items: [
      { label: 'Users', to: PATHS.Users, screen: 'users' },
      { label: 'Audit Trail', to: PATHS.Audit, screen: 'audit' },
      { label: 'Companies', to: PATHS.Companies, screen: 'companies', platform: true },
    ],
  },
];

export function isActive(item: NavItem, pathname: string): boolean {
  if (pathname === item.to) return true;
  return !item.exact && pathname.startsWith(`${item.to}/`);
}

/** Title of the current page, for the phone top bar. */
export function titleFor(pathname: string): string {
  for (const i of NAV_MAIN) if (isActive(i, pathname)) return i.label;
  for (const g of NAV_GROUPS) for (const i of leaves(g)) if (isActive(i, pathname)) return i.label;
  return 'Manna ERP';
}

/** The permission screen that guards a URL, or null for one anyone signed in may open. */
export function screenFor(pathname: string): { screen: string; label: string; platform?: boolean } | null {
  for (const i of NAV_MAIN) if (isActive(i, pathname)) return { screen: i.screen, label: i.label };
  for (const g of NAV_GROUPS) for (const i of leaves(g)) if (isActive(i, pathname)) return { screen: i.screen, label: i.label, platform: i.platform };
  return null;
}
