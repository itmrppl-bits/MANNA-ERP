import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { Async, Banner, EmptyState, ErrorBox, Field, PageHeader, Tabs, Tag, useToast } from '../components/ui';
import { Switch, fieldErr } from '../components/master-live';
import { initials } from '../components/Sidebar';
import { fmtDateTime } from '../format';
import { useAction, useApi } from '../hooks';
import { PATHS } from '../paths';
import { useSession } from '../session';
import { ALL_BRANCHES, type Permissions, type RoleRow, type UserRow, type UsersResponse } from './Users';

type FormTab = 'details' | 'roles' | 'password';
/** own: the user has ticks of their own; otherwise the access follows the role */
interface Draft { name: string; role: string; branch: string; active: boolean; perms: Permissions; own: boolean }

const roleOf = (roles: RoleRow[], name: string) => roles.find((r) => r.name === name);
const asDraft = (u: UserRow, roles: RoleRow[]): Draft => ({
  name: u.name, role: u.role, branch: u.branch, active: u.active,
  perms: u.permissions ?? roleOf(roles, u.role)?.permissions ?? {}, own: !!u.permissions,
});

/**
 * Every screen of the system with its actions, ticked where this user has access. It starts from the
 * role's ticks; changing a tick gives the user access of their own.
 */
function AccessGrid({ draft, isAdmin, locked, onChange }: { draft: Draft; isAdmin: boolean; locked: boolean; onChange: (p: Permissions) => void }) {
  const session = useSession();
  const screens = session.meta.permissionScreens;
  const columns = session.meta.permissionColumns;
  const cur = draft.perms;
  const setRow = (key: string, list: string[]) => onChange({ ...cur, [key]: list });
  return (
    <>
      {!locked && (
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn2" onClick={() => onChange(Object.fromEntries(screens.map((x) => [x.key, [...x.actions]])))}>Select All</button>
          <button type="button" className="btn2" onClick={() => onChange({})}>Unselect All</button>
        </div>
      )}
      <div style={{ border: '1px solid var(--line)', borderRadius: 8, overflowX: 'auto' }}>
        <table>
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
                  <td style={{ fontWeight: 500 }}>{screen}</td>
                  {columns.map((c) => (
                    <td key={c} style={{ textAlign: 'center' }}>
                      {actions.includes(c)
                        ? <input type="checkbox" checked={have.includes(c)} disabled={locked} onChange={() => toggle(c)} aria-label={`${screen} ${c}`} style={{ width: 16, height: 16 }} />
                        : <span style={{ color: 'var(--faint)' }}>–</span>}
                    </td>
                  ))}
                  <td style={{ textAlign: 'center' }}>
                    <input type="checkbox" checked={all} disabled={locked} onChange={() => setRow(key, all ? [] : [...actions])} aria-label={`${screen} all`} style={{ width: 16, height: 16 }} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Form({ user, roles, reload }: { user: UserRow; roles: RoleRow[]; reload: () => void }) {
  const session = useSession();
  const toast = useToast();
  // superadmin > admin > user: an admin may look at a superadmin but not change them
  const canManage = session.can('users', 'Manage') && (!user.superAdmin || session.user.platformAdmin);
  const self = user.id === session.user.id;
  const [tab, setTab] = useState<FormTab>('details');
  const [draft, setDraft] = useState<Draft>(asDraft(user, roles));
  const [error, setError] = useState<ApiError | null>(null);
  const [password, setPassword] = useState('');
  const [passError, setPassError] = useState<ApiError | null>(null);
  const fe = (field: string) => fieldErr(error, field);

  useEffect(() => { setDraft(asDraft(user, roles)); }, [user, roles]);

  const screens = session.meta.permissionScreens;
  /** the ticks in one fixed order, to tell whether they changed */
  const canon = (p: Permissions) => screens.map((x) => `${x.key}:${x.actions.filter((a) => p[x.key]?.includes(a)).join(',')}`).join('|');
  const cleaned = (p: Permissions): Permissions => {
    const out: Permissions = {};
    for (const x of screens) { const list = x.actions.filter((a) => p[x.key]?.includes(a)); if (list.length) out[x.key] = list; }
    return out;
  };
  const original = asDraft(user, roles);

  const accessChanged = draft.own !== original.own || canon(draft.perms) !== canon(original.perms);
  const dirty = draft.name.trim() !== user.name || draft.role !== user.role || draft.branch !== user.branch || draft.active !== user.active || accessChanged;
  const set = (p: Partial<Draft>) => { setError(null); setDraft((d) => ({ ...d, ...p })); };

  const [save, saving] = useAction(async () => {
    setError(null);
    const body: { name?: string; role?: string; branch?: string; active?: boolean; permissions?: Permissions | null } = {};
    if (draft.name.trim() !== user.name) body.name = draft.name.trim();
    if (draft.role !== user.role) body.role = draft.role;
    if (draft.branch !== user.branch) body.branch = draft.branch;
    if (draft.active !== user.active) body.active = draft.active;
    // own ticks are sent; going back to the role sends null (a new role alone resets it on the server)
    if (draft.own && accessChanged) body.permissions = cleaned(draft.perms);
    else if (!draft.own && original.own && draft.role === user.role) body.permissions = null;
    await api.put<{ ok: boolean }>(`/users/${user.id}`, body);
    toast.ok(`${draft.name.trim() || user.name} saved.`);
    reload();
  }, setError);

  const [setPass, settingPass] = useAction(async () => {
    setPassError(null);
    await api.put<{ ok: boolean }>(`/users/${user.id}`, { password });
    toast.ok(`New password set for ${user.userName}.`);
    setPassword('');
  }, setPassError);

  const role = roleOf(roles, draft.role);
  const pickRole = (name: string) => set(draft.own ? { role: name } : { role: name, perms: roleOf(roles, name)?.permissions ?? {} });
  const others = (user.companies ?? 1) - 1;

  return (
    <>
      <PageHeader
        title={user.name}
        tag={<>{user.superAdmin && <Tag tone="violet">Super admin</Tag>}<Tag tone={user.active ? 'green' : 'gray'}>{user.active ? 'Active' : 'Disabled'}</Tag></>}
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Users', to: PATHS.Users }, { label: user.name }]}
        actions={<>
          <Link to={PATHS.Users} className="btn2">‹ All users</Link>
          {canManage && <button type="button" className="btn2" onClick={() => setTab('password')}>Password</button>}
          {canManage && <button type="button" className="btn" disabled={!dirty || saving} onClick={() => void save()}>{saving ? 'Saving…' : 'Save'}</button>}
        </>}
      />
      {user.superAdmin && !session.user.platformAdmin && <Banner tone="note">This is a super admin. Only another super admin can change them.</Banner>}
      {dirty && <div role="status" style={{ fontSize: 12, color: 'var(--warn-ink)' }}>Not saved</div>}
      {error && !fe('name') && !fe('role') && !fe('branch') && <ErrorBox title="Not saved." error={error} />}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
        <section className="card" style={{ flex: '3 1 420px', minWidth: 0, overflow: 'hidden' }}>
          <Tabs label="User sections" value={tab} onChange={setTab}
            tabs={[['details', 'User Details'], ['roles', 'Roles & Permissions'], ...(canManage ? [['password', 'Password'] as [FormTab, string]] : [])]} />

          {tab === 'details' && (
            <div className="uf-body">
              <div className="uf-cols">
                <Field label="Full Name" htmlFor="uf-name" error={fe('name')}>
                  <input id="uf-name" className="in" value={draft.name} maxLength={80} disabled={!canManage} onChange={(e) => set({ name: e.target.value })} />
                </Field>
                <Field label="User name" htmlFor="uf-user" hint="Used to sign in. It cannot change.">
                  <input id="uf-user" className="in" value={user.userName} disabled />
                </Field>
                <Field label="Branch" htmlFor="uf-branch" error={fe('branch')} hint="A user tied to a branch sees and writes only that branch's documents.">
                  <select id="uf-branch" className="in" value={draft.branch} disabled={!canManage} onChange={(e) => set({ branch: e.target.value })}>
                    {draft.branch !== ALL_BRANCHES && !session.meta.branches.some((b) => b.name === draft.branch) && <option value={draft.branch}>{draft.branch}</option>}
                    <option value={ALL_BRANCHES}>{ALL_BRANCHES}</option>
                    {session.meta.branches.map((b) => <option key={b.code} value={b.name}>{b.name}</option>)}
                  </select>
                </Field>
                <div>
                  <div className="lbl">Can sign in</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 32 }}>
                    <Switch on={draft.active} label="Can sign in" disabled={!canManage || self} onChange={(on) => set({ active: on })} />
                    <span style={{ color: 'var(--muted)' }}>{self ? 'You cannot switch yourself off' : draft.active ? 'Active' : 'Disabled: cannot sign in to this company'}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'roles' && (
            <div className="uf-body">
              <h3 className="uf-h">Role</h3>
              <p className="uf-p">The role gives the starting access. {self ? 'You cannot change your own role or access.' : 'Change any tick below to give this user access of their own.'}</p>
              {fe('role') && <div className="field-err">{fe('role')}</div>}
              <div className="uf-grid" role="radiogroup" aria-label="Role">
                {roles.map((r) => (
                  <label key={r.name} className="uf-check">
                    <input type="radio" name="uf-role" checked={draft.role === r.name} disabled={!canManage || self} onChange={() => pickRole(r.name)} />
                    <span>{r.name}{r.isAdmin && <span className="uf-note"> · everything</span>}</span>
                  </label>
                ))}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 18 }}>
                <div>
                  <h3 className="uf-h">Screen access</h3>
                  <p className="uf-p" style={{ margin: '2px 0 0' }}>
                    {role?.isAdmin ? 'Administrator has every screen. Choose another role to limit access.'
                      : draft.own ? <>Set for this user. It differs from the {draft.role} role.</> : <>Same as the {draft.role} role.</>}
                  </p>
                </div>
                {draft.own && canManage && !self && !role?.isAdmin && (
                  <button type="button" className="btn2" onClick={() => set({ own: false, perms: role?.permissions ?? {} })}>Use the role's access</button>
                )}
              </div>
              <AccessGrid draft={draft} isAdmin={!!role?.isAdmin} locked={!canManage || self || !!role?.isAdmin} onChange={(p) => set({ perms: p, own: true })} />
              <p className="uf-p" style={{ margin: 0 }}>Ticking any action also ticks View; unticking View clears the row. The user sees the change after reloading the page.</p>
            </div>
          )}

          {tab === 'password' && canManage && (
            <form className="uf-body" onSubmit={(e) => { e.preventDefault(); if (password.length >= 4) void setPass(); }}>
              <div className="uf-cols">
                <Field label="New password" htmlFor="uf-pass" error={fieldErr(passError, 'password')}
                  hint={`At least 4 characters. The old password stops working at once${others > 0 ? ', in every company' : ''}. Tell ${user.name} the new one yourself; it is not shown again.`}>
                  <input id="uf-pass" className="in" type="password" autoComplete="new-password" value={password} maxLength={100} onChange={(e) => { setPassError(null); setPassword(e.target.value); }} />
                </Field>
              </div>
              {passError && !fieldErr(passError, 'password') && <ErrorBox title="Not set." error={passError} />}
              <div><button type="submit" className="btn" disabled={settingPass || password.length < 4}>{settingPass ? 'Saving…' : 'Set password'}</button></div>
            </form>
          )}
        </section>

        <aside className="card uf-side">
          <div className="uf-avatar" aria-hidden="true">{initials(user.name)}</div>
          <div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>{user.name}</div>
            <div style={{ color: 'var(--muted)' }}>{user.userName}</div>
          </div>
          <dl className="uf-facts">
            <dt>Level</dt><dd>{user.superAdmin ? 'Super admin' : user.role === 'Administrator' ? 'Admin' : 'User'}</dd>
            <dt>Role</dt><dd>{user.role}{user.permissions ? ' · own access' : ''}</dd>
            <dt>Branch</dt><dd>{user.branch}</dd>
            <dt>Last sign-in</dt><dd>{user.lastSignIn ? fmtDateTime(user.lastSignIn) : 'Never'}</dd>
            <dt>Companies</dt><dd>{others > 0 ? `This one and ${others} other${others === 1 ? '' : 's'}` : 'Only this one'}</dd>
          </dl>
          <Link to={`${PATHS.Audit}?q=${encodeURIComponent(user.userName)}`} style={{ fontSize: 13 }}>See changes in the Audit Trail</Link>
        </aside>
      </div>
    </>
  );
}

/** One user's form, ERPNext style: tabs for details, role and password, and a side panel. */
export default function UserForm() {
  const { userName = '' } = useParams();
  const data = useApi<UsersResponse>('/users');
  return (
    <Async state={data} label="Loading the user…" rows={4}>
      {(d) => {
        const user = d.users.find((u) => u.userName === userName);
        if (!user) {
          return (
            <section className="card">
              <EmptyState title="No such user" text={`Nobody signs in to this company as "${userName}".`} action={<Link to={PATHS.Users} className="btn2">All users</Link>} />
            </section>
          );
        }
        return <Form user={user} roles={d.roles} reload={data.reload} />;
      }}
    </Async>
  );
}
