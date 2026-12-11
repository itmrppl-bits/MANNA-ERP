import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import { Async, ErrorBox, Field, PageHeader, TableBox, Tag, useToast } from '../components/ui';
import { fieldErr } from '../components/master-live';
import { fmtDateTime } from '../format';
import { useAction, useApi } from '../hooks';
import { useSession } from '../session';
import { PATHS } from '../paths';

export interface UserRow {
  id: string; name: string; userName: string; role: string; branch: string; active: boolean; lastSignIn?: string;
  /** how many companies this person works in */ companies?: number;
  /** this user's own screen access, or null when it follows the role */ permissions?: Permissions | null;
  /** superadmin > admin > user: looks after every company; only another superadmin may change them */ superAdmin?: boolean;
}
export interface RoleRow { name: string; isAdmin: boolean; permissions: Record<string, string[]> }
export interface UsersResponse { users: UserRow[]; roles: RoleRow[] }
export type Permissions = Record<string, string[]>;

export const ALL_BRANCHES = 'All branches';

/* ------------------------------------------------------------------ users */

/** The "New User" dialog. Saving opens the new user's full form. */
function NewUserDialog({ roles, onClose, onAdded }: { roles: RoleRow[]; onClose: () => void; onAdded: (userName: string) => void }) {
  const session = useSession();
  const toast = useToast();
  const firstRole = (roles.find((r) => !r.isAdmin) ?? roles[0])?.name ?? '';
  const [name, setName] = useState('');
  const [userName, setUserName] = useState('');
  const [role, setRole] = useState(firstRole);
  const [branch, setBranch] = useState(ALL_BRANCHES);
  const [password, setPassword] = useState('');
  /** the person already signs in to another company and only needs a role here */
  const [existing, setExisting] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const fe = (field: string) => fieldErr(error, field);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const [add, busy] = useAction(async () => {
    setError(null);
    const u = userName.trim();
    await api.post<{ id: string }>('/users', existing ? { userName: u, role, branch, existing: true } : { name: name.trim(), userName: u, role, branch, password });
    toast.ok(existing ? `${u} can now work in ${session.user.company.name} with the password they already have.` : `User ${u} added. They can sign in now.`);
    onAdded(u);
  }, setError);

  const known = !!error?.details?.field && ['name', 'userName', 'role', 'branch', 'password'].includes(error.details.field);
  const ready = userName.trim() !== '' && role !== '' && (existing || (name.trim() !== '' && password !== ''));
  const offerExisting = session.companies.length > 1 || session.user.platformAdmin || existing || !!error?.details?.existing;

  return (
    <div className="dlg-wrap no-print">
      <div className="dlg-backdrop" aria-hidden="true" onClick={onClose} />
      <form className="dlg" role="dialog" aria-modal="true" aria-labelledby="nu-title" onSubmit={(e) => { e.preventDefault(); if (ready) void add(); }}>
        <div className="dlg-head">
          <h2 id="nu-title">New User</h2>
          <button type="button" className="tb" aria-label="Close" onClick={onClose}>✕</button>
        </div>
        <div className="dlg-body">
          {offerExisting && (
            <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13, cursor: 'pointer' }}>
              <input type="checkbox" checked={existing} style={{ marginTop: 1 }} onChange={(e) => { setError(null); setExisting(e.target.checked); }} />
              <span>Already has a sign-in in another company<br /><span style={{ color: 'var(--muted)' }}>They keep their name and password and get a role here.</span></span>
            </label>
          )}
          <Field label="User name *" htmlFor="us-user" error={fe('userName')} hint={existing ? 'The user name they sign in with today' : 'Small letters, digits, . - _ · 3–30 characters · cannot change later'}>
            <input id="us-user" className="in" placeholder="e.g. anil.k" autoComplete="off" value={userName} maxLength={30} autoFocus aria-required="true" aria-invalid={fe('userName') ? true : undefined}
              onChange={(e) => { setError(null); setUserName(e.target.value.toLowerCase().replace(/\s/g, '')); }} />
          </Field>
          {!existing && (
            <Field label="Full Name *" htmlFor="us-name" error={fe('name')}>
              <input id="us-name" className="in" value={name} maxLength={80} aria-required="true" aria-invalid={fe('name') ? true : undefined} onChange={(e) => { setError(null); setName(e.target.value); }} />
            </Field>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <Field label="Role" htmlFor="us-role" error={fe('role')} style={{ flex: '1 1 160px' }}>
              <select id="us-role" className="in" value={role} onChange={(e) => { setError(null); setRole(e.target.value); }}>
                {roles.map((r) => <option key={r.name} value={r.name}>{r.name}</option>)}
              </select>
            </Field>
            <Field label="Branch" htmlFor="us-branch" error={fe('branch')} style={{ flex: '1 1 160px' }}>
              <select id="us-branch" className="in" value={branch} onChange={(e) => { setError(null); setBranch(e.target.value); }}>
                <option value={ALL_BRANCHES}>{ALL_BRANCHES}</option>
                {session.meta.branches.map((b) => <option key={b.code} value={b.name}>{b.name}</option>)}
              </select>
            </Field>
          </div>
          {!existing && (
            <Field label="Password *" htmlFor="us-pass" error={fe('password')} hint="At least 4 characters. Tell the person yourself; it is not shown again.">
              <input id="us-pass" className="in" type="password" autoComplete="new-password" value={password} maxLength={100} aria-required="true" aria-invalid={fe('password') ? true : undefined}
                onChange={(e) => { setError(null); setPassword(e.target.value); }} />
            </Field>
          )}
          {error && !known && <ErrorBox title="Not added." error={error} />}
        </div>
        <div className="dlg-foot">
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>* needed. The full form opens after saving.</span>
          <button type="submit" className="btn" disabled={busy || !ready}>{busy ? 'Saving…' : existing ? 'Give access' : 'Save'}</button>
        </div>
      </form>
    </div>
  );
}

type StatusFilter = 'all' | 'active' | 'off';

/** The users of this company as a list, ERPNext style: filter boxes above, one row per person. */
function UsersTab({ users, roles }: { users: UserRow[]; roles: RoleRow[] }) {
  const session = useSession();
  const navigate = useNavigate();
  const [qName, setQName] = useState('');
  const [qUser, setQUser] = useState('');
  const [qRole, setQRole] = useState('');
  const [qStatus, setQStatus] = useState<StatusFilter>('all');
  const has = (text: string, q: string) => text.toLowerCase().includes(q.trim().toLowerCase());
  const shown = users.filter((u) => has(u.name, qName) && has(u.userName, qUser) && (!qRole || u.role === qRole)
    && (qStatus === 'all' || (qStatus === 'active' ? u.active : !u.active)));
  const filtered = qName || qUser || qRole || qStatus !== 'all';
  const clear = () => { setQName(''); setQUser(''); setQRole(''); setQStatus('all'); };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <input className="in" style={{ flex: '0 1 200px' }} placeholder="Full Name" aria-label="Filter by full name" value={qName} onChange={(e) => setQName(e.target.value)} />
        <input className="in" style={{ flex: '0 1 180px' }} placeholder="User name" aria-label="Filter by user name" value={qUser} onChange={(e) => setQUser(e.target.value)} />
        <select className="in" style={{ flex: '0 1 180px', color: qRole ? undefined : 'var(--muted)' }} aria-label="Filter by role" value={qRole} onChange={(e) => setQRole(e.target.value)}>
          <option value="">Role</option>
          {roles.map((r) => <option key={r.name} value={r.name}>{r.name}</option>)}
        </select>
        <select className="in" style={{ flex: '0 1 150px', color: qStatus === 'all' ? 'var(--muted)' : undefined }} aria-label="Filter by status" value={qStatus} onChange={(e) => setQStatus(e.target.value as StatusFilter)}>
          <option value="all">Status</option><option value="active">Active</option><option value="off">Disabled</option>
        </select>
        {filtered && <button type="button" className="btn2" onClick={clear}>Clear filters</button>}
      </div>

      <section className="card" style={{ overflow: 'hidden' }}>
        <TableBox>
          <table>
            <thead>
              <tr>
                <th style={{ width: '28%' }}>Full Name</th><th>Status</th><th>Role</th><th>Branch</th><th>User name</th>
                <th className="r">{shown.length} of {users.length}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((u) => {
                const self = u.id === session.user.id;
                const open = () => navigate(`${PATHS.Users}/${encodeURIComponent(u.userName)}`);
                return (
                  <tr key={u.id} className="click" onClick={open}>
                    <td style={{ fontWeight: 600 }}>
                      <Link to={`${PATHS.Users}/${encodeURIComponent(u.userName)}`} onClick={(e) => e.stopPropagation()} style={{ color: 'var(--ink)', textDecoration: 'none', fontWeight: 600 }}>{u.name}</Link>
                      {self && <span style={{ fontWeight: 400, color: 'var(--muted)' }}> (you)</span>}
                    </td>
                    <td><Tag tone={u.active ? 'green' : 'gray'}>{u.active ? 'Active' : 'Disabled'}</Tag></td>
                    <td>{u.superAdmin ? <Tag tone="violet">Super admin</Tag> : u.role}{u.permissions && <span style={{ color: 'var(--muted)' }}> · own access</span>}</td>
                    <td>{u.branch}</td>
                    <td>{u.userName}{(u.companies ?? 1) > 1 && <span style={{ color: 'var(--muted)' }}> · {u.companies} companies</span>}</td>
                    <td className="r" style={{ color: 'var(--muted)' }}>{u.lastSignIn ? `Signed in ${fmtDateTime(u.lastSignIn)}` : 'Never signed in'}</td>
                  </tr>
                );
              })}
              {shown.length === 0 && (
                <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--muted)', padding: 28 }}>No user matches these filters.</td></tr>
              )}
            </tbody>
          </table>
        </TableBox>
      </section>
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>Click a user to open the form: details, role, screen access and password.</div>
    </div>
  );
}

/** Who may sign in, with which role and branch. Each user's screen access is set on the user's own form. */
export default function Users() {
  const session = useSession();
  const navigate = useNavigate();
  const canManage = session.can('users', 'Manage');
  const data = useApi<UsersResponse>('/users');
  const [adding, setAdding] = useState(false);

  return (
    <>
      <PageHeader
        title="User"
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Administration' }, { label: 'Users' }]}
        actions={canManage ? <button type="button" className="btn" onClick={() => setAdding(true)}>+ Add User</button> : undefined}
      />
      <Async state={data} label="Loading users…" rows={6}>
        {(d) => (
          <>
            <UsersTab users={d.users} roles={d.roles} />
            {adding && <NewUserDialog roles={d.roles} onClose={() => setAdding(false)} onAdded={(u) => { setAdding(false); navigate(`${PATHS.Users}/${encodeURIComponent(u)}`); }} />}
          </>
        )}
      </Async>
    </>
  );
}
