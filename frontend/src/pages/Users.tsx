import { useEffect, useState } from 'react';
import { api, ApiError, errorText } from '../api';
import { Async, Banner, ErrorBox, Field, PageHeader, Segmented, TableBox, useToast } from '../components/ui';
import { CardHead, Switch, fieldErr, mono } from '../components/master-live';
import { fmtDateTime } from '../format';
import { useAction, useApi } from '../hooks';
import { useSession } from '../session';

interface UserRow { id: string; name: string; userName: string; role: string; branch: string; active: boolean; lastSignIn?: string; /** how many companies this person works in */ companies?: number }
interface RoleRow { name: string; isAdmin: boolean; permissions: Record<string, string[]> }
interface UsersResponse { users: UserRow[]; roles: RoleRow[] }
type Permissions = Record<string, string[]>;
type Section = 'users' | 'roles';

const ALL_BRANCHES = 'All branches';

/* ------------------------------------------------------------------ users */

function AddUser({ roles, onAdded }: { roles: RoleRow[]; onAdded: () => void }) {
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

  const [add, busy] = useAction(async () => {
    setError(null);
    await api.post<{ id: string }>('/users', existing ? { userName: userName.trim(), role, branch, existing: true } : { name: name.trim(), userName: userName.trim(), role, branch, password });
    toast.ok(existing ? `${userName.trim()} can now work in ${session.user.company.name} with the password they already have.` : `User ${userName.trim()} added. They can sign in now.`);
    setName(''); setUserName(''); setPassword('');
    onAdded();
  }, setError);

  const known = !!error?.details?.field && ['name', 'userName', 'role', 'branch', 'password'].includes(error.details.field);
  const ready = userName.trim() !== '' && role !== '' && (existing || (name.trim() !== '' && password !== ''));
  const offerExisting = session.companies.length > 1 || session.user.platformAdmin || existing || !!error?.details?.existing;

  return (
    <section className="card no-print" style={{ flex: '2 1 340px', padding: '20px 24px' }}>
      <form onSubmit={(e) => { e.preventDefault(); if (ready) void add(); }} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <h2 style={{ margin: 0, fontSize: 16 }}>Add user</h2>
        {offerExisting && (
          <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13, cursor: 'pointer' }}>
            <input type="checkbox" checked={existing} style={{ marginTop: 2 }} onChange={(e) => { setError(null); setExisting(e.target.checked); }} />
            <span><b>Already has a sign-in</b> in another company<br /><span style={{ color: 'var(--muted)' }}>They keep their name and password and get a role here.</span></span>
          </label>
        )}
        {!existing && (
          <Field label="Name" htmlFor="us-name" error={fe('name')}>
            <input id="us-name" className="in" placeholder="Full name" value={name} maxLength={80} aria-invalid={fe('name') ? true : undefined} onChange={(e) => { setError(null); setName(e.target.value); }} />
          </Field>
        )}
        <Field label="User name" htmlFor="us-user" error={fe('userName')} hint={existing ? 'The user name they sign in with today' : 'Small letters, digits, . - _ · 3–30 characters · cannot change later'}>
          <input id="us-user" className="in" style={mono} placeholder="e.g. anil.k" autoComplete="off" value={userName} maxLength={30} aria-invalid={fe('userName') ? true : undefined}
            onChange={(e) => { setError(null); setUserName(e.target.value.toLowerCase().replace(/\s/g, '')); }} />
        </Field>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <Field label="Role" htmlFor="us-role" error={fe('role')} style={{ flex: '1 1 140px' }}>
            <select id="us-role" className="in" value={role} onChange={(e) => { setError(null); setRole(e.target.value); }}>
              {roles.map((r) => <option key={r.name} value={r.name}>{r.name}</option>)}
            </select>
          </Field>
          <Field label="Branch" htmlFor="us-branch" error={fe('branch')} style={{ flex: '1 1 140px' }}>
            <select id="us-branch" className="in" value={branch} onChange={(e) => { setError(null); setBranch(e.target.value); }}>
              <option value={ALL_BRANCHES}>{ALL_BRANCHES}</option>
              {session.meta.branches.map((b) => <option key={b.code} value={b.name}>{b.name}</option>)}
            </select>
          </Field>
        </div>
        {!existing && (
          <Field label="Password" htmlFor="us-pass" error={fe('password')} hint="At least 4 characters. Tell the person yourself; it is not shown again.">
            <input id="us-pass" className="in" type="password" autoComplete="new-password" value={password} maxLength={100} aria-invalid={fe('password') ? true : undefined}
              onChange={(e) => { setError(null); setPassword(e.target.value); }} />
          </Field>
        )}
        <div style={{ fontSize: 12, color: 'var(--label)', background: 'var(--ground)', borderRadius: 8, padding: '10px 12px' }}>A user tied to a branch sees and writes only that branch's documents.</div>
        {error && !known && <ErrorBox title="Not added." error={error} />}
        <button type="submit" className="btn" style={{ justifyContent: 'center' }} disabled={busy || !ready}>{busy ? 'Adding…' : existing ? 'Give access' : 'Add user'}</button>
      </form>
    </section>
  );
}

function UsersTab({ users, roles, canManage, reload }: { users: UserRow[]; roles: RoleRow[]; canManage: boolean; reload: () => void }) {
  const session = useSession();
  const toast = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  /** what was just changed, shown until the list has been read again */
  const [patch, setPatch] = useState<Record<string, Partial<UserRow>>>({});
  const [pass, setPass] = useState<{ id: string; value: string; error: string | null } | null>(null);

  useEffect(() => { setPatch({}); }, [users]);

  async function change(u: UserRow, body: Partial<Pick<UserRow, 'role' | 'branch' | 'active'>>, done: string) {
    if (busyId) return;
    setBusyId(u.id);
    setPatch((p) => ({ ...p, [u.id]: { ...p[u.id], ...body } }));
    try {
      await api.put<{ ok: boolean }>(`/users/${u.id}`, body);
      toast.ok(done);
      reload();
    } catch (e) {
      setPatch((p) => Object.fromEntries(Object.entries(p).filter(([id]) => id !== u.id)));
      toast.fail(`${u.name} was not changed. ${errorText(e)}`);
    } finally {
      setBusyId(null);
    }
  }

  async function setPassword(u: UserRow) {
    if (busyId || !pass) return;
    setBusyId(u.id);
    try {
      await api.put<{ ok: boolean }>(`/users/${u.id}`, { password: pass.value });
      toast.ok(`New password set for ${u.userName}.`);
      setPass(null);
    } catch (e) {
      setPass({ id: u.id, value: pass.value, error: errorText(e) });
    } finally {
      setBusyId(null);
    }
  }

  const columns = canManage ? 7 : 6;

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'flex-start' }}>
      <section className="card" style={{ flex: '3 1 560px', minWidth: 0, overflow: 'hidden' }}>
        <TableBox>
          <table>
            <thead><tr><th>Name</th><th>User name</th><th>Role</th><th>Branch</th><th>Last sign-in</th><th>Can sign in</th>{canManage && <th className="no-print">Password</th>}</tr></thead>
            <tbody>
              {users.map((row) => {
                const u = { ...row, ...patch[row.id] };
                const self = u.id === session.user.id;
                const busy = busyId === u.id;
                const open = pass && pass.id === u.id ? pass : null;
                return [
                  <tr key={u.id}>
                    <td style={{ fontWeight: 600 }}>{u.name}{self && <span style={{ fontWeight: 400, color: 'var(--muted)' }}> (you)</span>}</td>
                    <td style={mono}>{u.userName}{(u.companies ?? 1) > 1 && <div style={{ fontFamily: 'inherit', fontSize: 11, color: 'var(--muted)' }}>also in {(u.companies ?? 1) - 1} other compan{(u.companies ?? 1) - 1 === 1 ? 'y' : 'ies'}</div>}</td>
                    <td>
                      {canManage ? (
                        <select className="in" style={{ height: 34, width: 170 }} aria-label={`Role of ${u.name}`} value={u.role} disabled={self || !!busyId} title={self ? 'You cannot change your own role' : undefined}
                          onChange={(e) => void change(row, { role: e.target.value }, `${u.name} is now ${e.target.value}.`)}>
                          {!roles.some((r) => r.name === u.role) && <option value={u.role}>{u.role}</option>}
                          {roles.map((r) => <option key={r.name} value={r.name}>{r.name}</option>)}
                        </select>
                      ) : u.role}
                    </td>
                    <td>
                      {canManage ? (
                        <select className="in" style={{ height: 34, width: 150 }} aria-label={`Branch of ${u.name}`} value={u.branch} disabled={!!busyId}
                          onChange={(e) => void change(row, { branch: e.target.value }, `${u.name} now works in ${e.target.value}.`)}>
                          {u.branch !== ALL_BRANCHES && !session.meta.branches.some((b) => b.name === u.branch) && <option value={u.branch}>{u.branch}</option>}
                          <option value={ALL_BRANCHES}>{ALL_BRANCHES}</option>
                          {session.meta.branches.map((b) => <option key={b.code} value={b.name}>{b.name}</option>)}
                        </select>
                      ) : u.branch}
                    </td>
                    <td>{u.lastSignIn ? fmtDateTime(u.lastSignIn) : <span style={{ color: 'var(--muted)' }}>Never</span>}</td>
                    <td>
                      <Switch on={u.active} label={`Can sign in: ${u.name}`} disabled={!canManage || self || !!busyId}
                        onChange={(on) => void change(row, { active: on }, on ? `${u.name} can sign in again.` : `${u.name} can no longer sign in.`)} />
                      {self && canManage && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>You cannot switch yourself off</div>}
                    </td>
                    {canManage && (
                      <td className="no-print">
                        <button type="button" className="btn2" style={{ height: 34 }} disabled={!!busyId || !!open} onClick={() => setPass({ id: u.id, value: '', error: null })}>New password</button>
                      </td>
                    )}
                  </tr>,
                  open ? (
                    <tr key={`${u.id}-pass`} className="no-print" style={{ background: 'var(--th-bg)' }}>
                      <td colSpan={columns} style={{ whiteSpace: 'normal' }}>
                        <form onSubmit={(e) => { e.preventDefault(); if (open.value.length >= 4) void setPassword(row); }} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
                          <div>
                            <label className="lbl" htmlFor={`us-pw-${u.id}`}>New password for {u.name}</label>
                            <input id={`us-pw-${u.id}`} className="in" type="password" autoComplete="new-password" style={{ height: 32, width: 240 }} value={open.value} maxLength={100} autoFocus
                              aria-invalid={open.error ? true : undefined} onChange={(e) => setPass({ id: u.id, value: e.target.value, error: null })} />
                          </div>
                          <button type="submit" className="btn" style={{ height: 32 }} disabled={busy || open.value.length < 4}>{busy ? 'Saving…' : 'Set password'}</button>
                          <button type="button" className="btn2" style={{ height: 32 }} disabled={busy} onClick={() => setPass(null)}>Cancel</button>
                        </form>
                        {open.error ? <div className="field-err">{open.error}</div>
                          : <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>At least 4 characters. The old password stops working at once{(u.companies ?? 1) > 1 ? ', in every company' : ''}. Tell {u.name} the new one yourself; it is not shown again.</div>}
                      </td>
                    </tr>
                  ) : null,
                ];
              })}
            </tbody>
          </table>
        </TableBox>
        <div style={{ padding: '10px 20px', fontSize: 12, color: 'var(--muted)' }}>
          {canManage ? 'A change of role, branch or sign-in is saved as soon as you make it.' : 'Only a role with Manage on Users & Roles can change users.'}
        </div>
      </section>
      {canManage && <AddUser roles={roles} onAdded={reload} />}
    </div>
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
              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, width: '100%', border: 0, borderBottom: '1px solid var(--line-soft)', padding: '14px 18px', font: 'inherit', fontSize: 14, cursor: 'pointer', textAlign: 'left',
                ...(on ? { background: 'var(--accent-soft)', boxShadow: 'inset 0 0 0 1px var(--accent-soft-edge)' } : { background: '#fff' }) }}>
              <span style={{ fontWeight: 600 }}>{r.name}{isDirty(r) && <span style={{ fontWeight: 400, color: '#B45309' }}> · not saved</span>}</span>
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
            {!isAdmin && role.name === session.user.role && <b style={{ color: '#B45309' }}> This is your own role.</b>}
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
  const canManage = session.can('users', 'Manage');
  const data = useApi<UsersResponse>('/users');
  const [tab, setTab] = useState<Section>('users');

  return (
    <>
      <PageHeader
        title="Users & Roles"
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Administration' }, { label: 'Users & Roles' }]}
        actions={<Segmented label="Section" value={tab} onChange={setTab} options={[['users', 'Users'], ['roles', 'Roles and permissions']]} />}
      />
      <Async state={data} label="Loading users and roles…" rows={6}>
        {(d) => (
          // both stay mounted, so ticks that are not saved yet survive a look at the other tab
          <>
            <div style={{ display: tab === 'users' ? 'block' : 'none' }}><UsersTab users={d.users} roles={d.roles} canManage={canManage} reload={data.reload} /></div>
            <div style={{ display: tab === 'roles' ? 'block' : 'none' }}><RolesTab users={d.users} roles={d.roles} canManage={canManage} reload={data.reload} /></div>
          </>
        )}
      </Async>
    </>
  );
}
