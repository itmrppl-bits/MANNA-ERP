import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, getBranch, getToken, onUnauthorized, setApiBranch, setToken } from './api';

export interface CompanyRef { code: string; name: string }

/** Who is signed in, what their role may do, and which branch they are looking at. */
export interface SessionUser {
  id: string;
  username: string;
  name: string;
  role: string;
  /** 'All branches' or the one branch this user works in */
  branch: string;
  isAdmin: boolean;
  /** screen key → actions ticked for the role (Users & Roles) */
  permissions: Record<string, string[]>;
  /** may add companies and switch them on and off */
  platformAdmin: boolean;
  /** the company this sign-in is working in */
  company: CompanyRef;
}

export interface DocTypeMeta { label: string; side: 'sales' | 'purchase'; screen: string; dueLabel: string; copyTo: string[] }

/** Lists the dropdowns are filled from. */
export interface Meta {
  company: {
    code: string; name: string; address: string; gstin: string; state: string;
    /** printed at the foot of invoices */
    pan?: string; bank?: { name: string; branch: string; accountNo: string; ifsc: string };
    jurisdiction?: string; declaration?: string; invoiceTerms?: string;
  };
  branches: { code: string; name: string; state: string; stateCode: string; defaultWarehouse: string }[];
  warehouses: { code: string; name: string; branch: string }[];
  priceLists: string[];
  itemGroups: string[];
  docTypes: Record<string, DocTypeMeta>;
  inventoryTypes: Record<string, { label: string }>;
  permissionScreens: { key: string; screen: string; actions: string[] }[];
  permissionColumns: string[];
  retreadStages: string[];
}

export interface Session {
  user: SessionUser;
  meta: Meta;
  /** branch chosen in the top bar ('All branches' or a branch name) */
  branch: string;
  /** true when the user belongs to one branch and cannot switch */
  branchLocked: boolean;
  setBranch: (b: string) => void;
  approvalsWaiting: number;
  /** read the approvals count and the list of companies again (after adding a draft, deciding one, or changing a company) */
  refreshApprovals: () => void;
  /** may this role do `action` on `screen`? e.g. can('so', 'Add') */
  can: (screen: string, action: string) => boolean;
  /** the companies this user may work in (one or more) */
  companies: CompanyRef[];
  /** work in another company: new sign-in token, then the app starts again from the Dashboard */
  switchCompany: (code: string) => Promise<void>;
  signOut: () => void;
}

interface Auth {
  status: 'loading' | 'out' | 'in';
  session: Session | null;
  /** answers the companies to pick from when the user has several; otherwise the user is in */
  signIn: (username: string, password: string) => Promise<CompanyRef[] | null>;
  /** second step of signing in, for a user with several companies */
  enterCompany: (code: string) => Promise<void>;
}

const AuthContext = createContext<Auth | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Auth['status']>(getToken() ? 'loading' : 'out');
  const [user, setUser] = useState<SessionUser | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [branch, setBranchState] = useState(getBranch());
  const [approvalsWaiting, setApprovalsWaiting] = useState(0);
  const [companies, setCompanies] = useState<CompanyRef[]>([]);

  const signOut = useCallback(() => {
    setToken(null);
    // the next person to sign in on this PC starts from all branches, not from this user's choice
    setApiBranch('All branches');
    setBranchState('All branches');
    setUser(null);
    setStatus('out');
  }, []);

  const start = useCallback(async () => {
    const [me, m] = await Promise.all([
      api.get<{ user: SessionUser; approvalsWaiting: number; companies: CompanyRef[] }>('/auth/me'),
      api.get<Meta>('/auth/meta'),
    ]);
    // a one-branch user always looks at their own branch
    const b = me.user.branch !== 'All branches' ? me.user.branch : (m.branches.some((x) => x.name === getBranch()) ? getBranch() : 'All branches');
    setApiBranch(b);
    setBranchState(b);
    setUser(me.user);
    setMeta(m);
    setCompanies(me.companies);
    setApprovalsWaiting(me.approvalsWaiting);
    setStatus('in');
  }, []);

  useEffect(() => {
    onUnauthorized(signOut);
    if (getToken()) start().catch(() => signOut());
    return () => onUnauthorized(null);
  }, [start, signOut]);

  const signIn = useCallback(async (username: string, password: string) => {
    const res = await api.post<{ token: string; companies: CompanyRef[] }>('/auth/login', { username, password });
    setToken(res.token);
    // several companies: the sign-in screen asks which one before the app opens
    if (res.companies.length > 1) return res.companies;
    await start();
    return null;
  }, [start]);

  const enterCompany = useCallback(async (code: string) => {
    const res = await api.post<{ token: string }>('/auth/company', { company: code });
    setToken(res.token);
    // branches belong to a company, so the choice of branch does not carry over
    setApiBranch('All branches');
    await start();
  }, [start]);

  const switchCompany = useCallback(async (code: string) => {
    const res = await api.post<{ token: string }>('/auth/company', { company: code });
    setToken(res.token);
    setApiBranch('All branches');
    // start again from the Dashboard so nothing of the other company stays on screen
    window.location.assign('/');
  }, []);

  const refreshApprovals = useCallback(() => {
    api.get<{ approvalsWaiting: number; companies: CompanyRef[] }>('/auth/me').then((r) => { setApprovalsWaiting(r.approvalsWaiting); setCompanies(r.companies); }).catch(() => undefined);
  }, []);

  const setBranch = useCallback((b: string) => {
    setApiBranch(b);
    setBranchState(b);
  }, []);

  useEffect(() => { if (status === 'in') refreshApprovals(); }, [branch, status, refreshApprovals]);

  const session = useMemo<Session | null>(() => {
    if (status !== 'in' || !user || !meta) return null;
    return {
      user, meta, branch, branchLocked: user.branch !== 'All branches', setBranch, approvalsWaiting, refreshApprovals,
      can: (screen, action) => user.isAdmin || !!user.permissions[screen]?.includes(action),
      companies, switchCompany, signOut,
    };
  }, [status, user, meta, branch, setBranch, approvalsWaiting, refreshApprovals, companies, switchCompany, signOut]);

  const value = useMemo<Auth>(() => ({ status, session, signIn, enterCompany }), [status, session, signIn, enterCompany]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** For the sign-in screen and the route guard. */
export function useAuth(): Auth {
  const a = useContext(AuthContext);
  if (!a) throw new Error('useAuth must be used inside <SessionProvider>');
  return a;
}

/** For every screen inside the app layout: there is always a signed-in user here. */
export function useSession(): Session {
  const a = useAuth();
  if (!a.session) throw new Error('useSession needs a signed-in user');
  return a.session;
}
