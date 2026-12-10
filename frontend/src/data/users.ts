// Sample data for Users & Roles (design/Users.dc.html). Replace with the app's user/role store later.

export interface AppUser { name: string; userName: string; role: string; branch: string }

export const appUsers: AppUser[] = [
  { name: 'Admin', userName: 'admin', role: 'Administrator', branch: 'All branches' },
  { name: 'Anil Kumar', userName: 'anil', role: 'Sales Executive', branch: 'Kerala' },
  { name: 'Meera Nair', userName: 'meera', role: 'Sales Executive', branch: 'Kerala' },
  { name: 'Ravi Patel', userName: 'ravi', role: 'Sales Executive', branch: 'Gujarat' },
  { name: 'Priya Menon', userName: 'priya', role: 'Accounts', branch: 'All branches' },
  { name: 'Suresh Shah', userName: 'suresh', role: 'Accounts', branch: 'Gujarat' },
  { name: 'Deepa Joseph', userName: 'deepa', role: 'Approver', branch: 'All branches' },
];

/** User names that start switched off ("Can sign in" = no). */
export const usersSignInOff: string[] = ['suresh'];

export const roleNames = ['Administrator', 'Sales Executive', 'Accounts', 'Approver'];

export const permissionColumns = ['View', 'Add', 'Update', 'Close', 'Cancel', 'Approve', 'Manage', 'Reset'];

/** Screens in the permission grid: key, label, the actions that apply to it. */
export const permissionScreens: { key: string; screen: string; actions: string[] }[] = [
  { key: 'dash', screen: 'Dashboard', actions: ['View'] },
  { key: 'so', screen: 'Sales Orders', actions: ['View', 'Add', 'Update', 'Close', 'Cancel'] },
  { key: 'inv', screen: 'A/R Invoices', actions: ['View', 'Add', 'Cancel'] },
  { key: 'pay', screen: 'Incoming Payments', actions: ['View', 'Add', 'Cancel'] },
  { key: 'appr', screen: 'Approval Requests', actions: ['View', 'Approve'] },
  { key: 'cust', screen: 'Customers & Items', actions: ['View'] },
  { key: 'rep', screen: 'Reports', actions: ['View'] },
  { key: 'users', screen: 'Users & Roles', actions: ['View', 'Manage'] },
  { key: 'audit', screen: 'Audit Trail', actions: ['View', 'Reset'] },
];

/** Role → screen key → actions ticked. Administrator is not listed: it always has everything. */
export type RolePermissions = Record<string, Record<string, string[]>>;

export const rolePermissions: RolePermissions = {
  'Sales Executive': { dash: ['View'], so: ['View', 'Add', 'Update', 'Close'], inv: ['View'], appr: ['View'], cust: ['View'], rep: ['View'] },
  Accounts: { dash: ['View'], so: ['View'], inv: ['View', 'Add', 'Cancel'], pay: ['View', 'Add', 'Cancel'], appr: ['View'], cust: ['View'], rep: ['View'] },
  Approver: { dash: ['View'], so: ['View', 'Close', 'Cancel'], inv: ['View'], pay: ['View'], appr: ['View', 'Approve'], cust: ['View'], rep: ['View'], audit: ['View'] },
};
