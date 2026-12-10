import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, getBranch, getToken, onUnauthorized, setApiBranch, setToken } from './api';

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
}

export interface DocTypeMeta { label: string; side: 'sales' | 'purchase'; screen: string; dueLabel: string; copyTo: string[] }

/** Lists the dropdowns are filled from. */
export interface Meta {
  company: { name: string; address: string; gstin: string; state: string };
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
  /** read the approvals count again (after adding a draft or deciding one) */
  refreshApprovals: () => void;
  /** may this role do `action` on `screen`? e.g. can('so', 'Add') */
  can: (screen: string, action: string) => boolean;
  signOut: () => void;
}

interface Auth {
  status: 'loading' | 'out' | 'in';
  session: Session | null;
  signIn: (username: string, password: string) => Promise<void>;
}

const AuthContext = createContext<Auth | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Auth['status']>(getToken() ? 'loading' : 'out');
  const [user, setUser] = useState<SessionUser | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [branch, setBranchState] = useState(getBranch());
  const [approvalsWaiting, setApprovalsWaiting] = useState(0);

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
      api.get<{ user: SessionUser; approvalsWaiting: number }>('/auth/me'),
      api.get<Meta>('/auth/meta'),
    ]);
    // a one-branch user always looks at their own branch
    const b = me.user.branch !== 'All branches' ? me.user.branch : (m.branches.some((x) => x.name === getBranch()) ? getBranch() : 'All branches');
    setApiBranch(b);
    setBranchState(b);
    setUser(me.user);
    setMeta(m);
    setApprovalsWaiting(me.approvalsWaiting);
    setStatus('in');
  }, []);

  useEffect(() => {
    onUnauthorized(signOut);
    if (getToken()) start().catch(() => signOut());
    return () => onUnauthorized(null);
  }, [start, signOut]);

  const signIn = useCallback(async (username: string, password: string) => {
    const res = await api.post<{ token: string }>('/auth/login', { username, password });
    setToken(res.token);
    await start();
  }, [start]);

  const refreshApprovals = useCallback(() => {
    api.get<{ approvalsWaiting: number }>('/auth/me').then((r) => setApprovalsWaiting(r.approvalsWaiting)).catch(() => undefined);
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
      signOut,
    };
  }, [status, user, meta, branch, setBranch, approvalsWaiting, refreshApprovals, signOut]);

  const value = useMemo<Auth>(() => ({ status, session, signIn }), [status, session, signIn]);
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
