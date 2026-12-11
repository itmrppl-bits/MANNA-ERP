import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import { Async, Banner, ErrorBox, Field, PageHeader, Segmented, TableBox, Tag, useToast } from '../components/ui';
import { CardHead, fieldErr } from '../components/master-live';
import { fmtDateTime } from '../format';
import { useAction, useApi } from '../hooks';
import { useSession } from '../session';
import { PATHS } from '../paths';

export interface UserRow { id: string; name: string; userName: string; role: string; branch: string; active: boolean; lastSignIn?: string; /** how many companies this person works in */ companies?: number }
export interface RoleRow { name: string; isAdmin: boolean; permissions: Record<string, string[]> }
export interface UsersResponse { users: UserRow[]; roles: RoleRow[] }
type Permissions = Record<string, string[]>;
type Section = 'users' | 'roles';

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
    <>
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
                    <td>{u.role}</td>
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
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>Click a user to open the form: details, role and branch, sign-in and password.</div>
    </>
  );
}

/* ------------------------------------------------------------------ roles */

function RolesTab({ users, roles, canManage, reload }: { users: UserRow[]; roles: RoleRow[]; canManage: boolean; reload: () => void }) {
  const session = useSession();
  const toast = useToast();
  const screens = session.meta.permissionScreens;
  const columns = session.meta.permissionColumns;
  const [picked, setPicked] = useState('');
  /** ticks changed but not saved yet, per role */
  const [drafts, setDrafts] = useState<Record<string, Permissions>>({});
  const [error, setError] = useState<ApiError | null>(null);
  const [newRole, setNewRole] = useState('');
  const [roleError, setRoleError] = useState<ApiError | null>(null);

  const role = roles.find((r) => r.name === picked) ?? roles.find((r) => !r.isAdmin) ?? roles[0];
  /** the ticks of a role in one fixed order, to tell whether a draft differs from what is saved */
  const canon = (p: Permissions | undefined) => screens.map((s) => `${s.key}:${s.actions.filter((a) => p?.[s.key]?.includes(a)).join(',')}`).join('|');
  const isDirty = (r: RoleRow) => !r.isAdmin && drafts[r.name] !== undefined && canon(drafts[r.name]) !== canon(r.permissions);
  /** only the actions each screen really has, and no empty rows: what is sent to the server */
  const cleaned = (p: Permissions): Permissions => {
    const out: Permissions = {};
    for (const s of screens) {
      const list = s.actions.filter((a) => p[s.key]?.includes(a));
      if (list.length) out[s.key] = list;
    }
    return out;
  };

  const [save, saving] = useAction(async (r: RoleRow, permissions: Permissions) => {
    setError(null);
    await api.put<{ role: RoleRow }>(`/roles/${encodeURIComponent(r.name)}`, { permissions });
    toast.ok(`Role ${r.name} saved.`);
    setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([name]) => name !== r.name)));
    reload();
  }, setError);

  const [addRole, adding] = useAction(async () => {
    setRoleError(null);
    const res = await api.post<{ role: RoleRow }>('/roles', { name: newRole.trim() });
    toast.ok(`Role ${res.role.name} added. It can open the Dashboard only; tick what else it may do.`);
    setNewRole('');
    setPicked(res.role.name);
    reload();
  }, setRoleError);

  if (!role) return <Banner tone="warn">There are no roles yet.</Banner>;

  const isAdmin = role.isAdmin;
  const locked = isAdmin || !canManage || saving;
  const cur: Permissions = drafts[role.name] ?? role.permissions ?? {};
  const dirty = isDirty(role);
  const setRow = (key: string, list: string[]) => { setError(null); setDrafts((d) => ({ ...d, [role.name]: { ...cur, [key]: list } })); };
  const discard = () => { setError(null); setDrafts((d) => Object.fromEntries(Object.entries(d).filter(([name]) => name !== role.name))); };

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'flex-start' }}>
      <section className="card" style={{ flex: '1 1 240px', overflow: 'hidden' }}>
        {roles.map((r) => {
          const on = r.name === role.name;
          const n = users.filter((u) => u.role === r.name).length;
          return (
            <button key={r.name} type="button" onClick={() => { setError(null); setPicked(r.name); }} aria-current={on}
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, width: '100%', border: 0, borderBottom: '1px solid var(--line-soft)', padding: '11px 16px', font: 'inherit', fontSize: 13, cursor: 'pointer', textAlign: 'left',
                ...(on ? { background: 'var(--accent-soft)', boxShadow: 'inset 0 0 0 1px var(--accent-soft-edge)' } : { background: '#fff' }) }}>
              <span style={{ fontWeight: 600 }}>{r.name}{isDirty(r) && <span style={{ fontWeight: 400, color: 'var(--warn-ink)' }}> · not saved</span>}</span>
              <span style={{ fontSize: 12, color: 'var(--label)', whiteSpace: 'nowrap' }}>{n} {n === 1 ? 'user' : 'users'}</span>
            </button>
          );
        })}
        {canManage && (
          <form className="no-print" onSubmit={(e) => { e.preventDefault(); if (newRole.trim()) void addRole(); }} style={{ padding: '14px 18px' }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="in" style={{ height: 32 }} placeholder="New role name" aria-label="New role name" value={newRole} maxLength={40} aria-invalid={roleError ? true : undefined}
                onChange={(e) => { setRoleError(null); setNewRole(e.target.value); }} />
              <button type="submit" className="btn2" style={{ height: 32, whiteSpace: 'nowrap' }} disabled={adding || !newRole.trim()}>{adding ? 'Adding…' : 'Add role'}</button>
            </div>
            {roleError && <div className="field-err">{roleError.message}</div>}
          </form>
        )}
      </section>

      <section className="card" style={{ flex: '4 1 640px', minWidth: 0, overflow: 'hidden' }}>
        <CardHead title={`${role.name} – permissions`}
          note={isAdmin ? 'Administrator always has everything and cannot be changed' : !canManage ? 'Only a role with Manage on Users & Roles can change this' : dirty ? 'Changes are not saved yet' : 'Tick what this role may do, then save'} />
        <TableBox>
          <table style={{ fontSize: 13 }}>
            <thead><tr><th>Screen</th>{[...columns, 'All'].map((c) => <th key={c} style={{ textAlign: 'center' }}>{c}</th>)}</tr></thead>
            <tbody>
              {screens.map(({ key, screen, actions }) => {
                const have = isAdmin ? actions : (cur[key] ?? []).filter((a) => actions.includes(a));
                const all = actions.every((a) => have.includes(a));
                const toggle = (c: string) => {
                  if (have.includes(c)) setRow(key, c === 'View' ? [] : have.filter((x) => x !== c));
                  else setRow(key, actions.filter((a) => a === c || a === 'View' || have.includes(a)));
                };
                return (
                  <tr key={key}>
                    <td style={{ fontWeight: 600 }}>{screen}</td>
                    {columns.map((c) => (
                      <td key={c} style={{ textAlign: 'center' }}>
                        {actions.includes(c)
                          ? <input type="checkbox" checked={have.includes(c)} onChange={() => toggle(c)} disabled={locked} aria-label={`${screen} ${c}`} style={{ width: 17, height: 17 }} />
                          : <span style={{ color: 'var(--field-edge)' }}>–</span>}
                      </td>
                    ))}
                    <td style={{ textAlign: 'center' }}>
                      <input type="checkbox" checked={all} onChange={() => setRow(key, all ? [] : [...actions])} disabled={locked} aria-label={`${screen} all`} style={{ width: 17, height: 17 }} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TableBox>
        {error && <div style={{ padding: '12px 20px 0' }}><ErrorBox title="Not saved." error={error} /></div>}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between', padding: '12px 20px' }}>
          <div style={{ flex: '1 1 380px', fontSize: 12, color: 'var(--muted)', lineHeight: 1.6 }}>
            Ticking any action also ticks View. Unticking View clears the row. Saved changes count at once; someone already signed in sees the menu change after reloading the page.
            {!isAdmin && role.name === session.user.role && <b style={{ color: 'var(--warn-ink)' }}> This is your own role.</b>}
          </div>
          {canManage && !isAdmin && (
            <div className="no-print" style={{ display: 'flex', gap: 10 }}>
              <button type="button" className="btn" disabled={saving || !dirty} onClick={() => void save(role, cleaned(cur))}>
                {saving ? 'Saving…' : 'Save'}
              </button>
              <button type="button" className="btn2" disabled={saving || !dirty} onClick={discard}>Discard changes</button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

/** Who may sign in, with which role and branch; and what each role may do on each screen. */
export default function Users() {
  const session = useSession();
  const navigate = useNavigate();
  const canManage = session.can('users', 'Manage');
  const data = useApi<UsersResponse>('/users');
  const [tab, setTab] = useState<Section>('users');
  const [adding, setAdding] = useState(false);

  return (
    <>
      <PageHeader
        title={tab === 'users' ? 'User' : 'Role Permissions'}
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Administration' }, { label: 'Users & Roles' }]}
        actions={<>
          <Segmented label="Section" value={tab} onChange={setTab} options={[['users', 'Users'], ['roles', 'Role Permissions']]} />
          {canManage && tab === 'users' && <button type="button" className="btn" onClick={() => setAdding(true)}>+ Add User</button>}
        </>}
      />
      <Async state={data} label="Loading users and roles…" rows={6}>
        {(d) => (
          // both stay mounted, so ticks that are not saved yet survive a look at the other tab
          <>
            <div style={{ display: tab === 'users' ? 'flex' : 'none', flexDirection: 'column', gap: 12 }}><UsersTab users={d.users} roles={d.roles} /></div>
            <div style={{ display: tab === 'roles' ? 'block' : 'none' }}><RolesTab users={d.users} roles={d.roles} canManage={canManage} reload={data.reload} /></div>
            {adding && <NewUserDialog roles={d.roles} onClose={() => setAdding(false)} onAdded={(u) => { setAdding(false); navigate(`${PATHS.Users}/${encodeURIComponent(u)}`); }} />}
          </>
        )}
      </Async>
    </>
  );
}
