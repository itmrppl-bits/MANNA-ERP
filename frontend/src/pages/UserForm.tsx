import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { Async, EmptyState, ErrorBox, Field, PageHeader, Tabs, Tag, useToast } from '../components/ui';
import { Switch, fieldErr } from '../components/master-live';
import { initials } from '../components/Sidebar';
import { fmtDateTime } from '../format';
import { useAction, useApi } from '../hooks';
import { PATHS } from '../paths';
import { useSession } from '../session';
import { ALL_BRANCHES, type RoleRow, type UserRow, type UsersResponse } from './Users';

type FormTab = 'details' | 'roles' | 'password';
interface Draft { name: string; role: string; branch: string; active: boolean }

const asDraft = (u: UserRow): Draft => ({ name: u.name, role: u.role, branch: u.branch, active: u.active });

/** What one role may do, as a read-only grid of screens (ticked when the role may open the screen). */
function RoleScreens({ role }: { role: RoleRow | undefined }) {
  const session = useSession();
  if (!role) return null;
  return (
    <div className="uf-grid">
      {session.meta.permissionScreens.map((s) => {
        const have = role.isAdmin ? s.actions : (role.permissions[s.key] ?? []).filter((a) => s.actions.includes(a));
        return (
          <label key={s.key} className="uf-check" title={have.length ? have.join(', ') : 'No access'}>
            <input type="checkbox" checked={have.includes('View')} disabled readOnly />
            <span>{s.screen}{have.length > 1 && <span className="uf-note"> · {have.filter((a) => a !== 'View').join(', ')}</span>}</span>
          </label>
        );
      })}
    </div>
  );
}

function Form({ user, roles, reload }: { user: UserRow; roles: RoleRow[]; reload: () => void }) {
  const session = useSession();
  const toast = useToast();
  const canManage = session.can('users', 'Manage');
  const self = user.id === session.user.id;
  const [tab, setTab] = useState<FormTab>('details');
  const [draft, setDraft] = useState<Draft>(asDraft(user));
  const [error, setError] = useState<ApiError | null>(null);
  const [password, setPassword] = useState('');
  const [passError, setPassError] = useState<ApiError | null>(null);
  const fe = (field: string) => fieldErr(error, field);

  useEffect(() => { setDraft(asDraft(user)); }, [user]);

  const dirty = draft.name.trim() !== user.name || draft.role !== user.role || draft.branch !== user.branch || draft.active !== user.active;
  const set = (p: Partial<Draft>) => { setError(null); setDraft((d) => ({ ...d, ...p })); };

  const [save, saving] = useAction(async () => {
    setError(null);
    const body: Partial<Draft> = {};
    if (draft.name.trim() !== user.name) body.name = draft.name.trim();
    if (draft.role !== user.role) body.role = draft.role;
    if (draft.branch !== user.branch) body.branch = draft.branch;
    if (draft.active !== user.active) body.active = draft.active;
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

  const role = roles.find((r) => r.name === draft.role);
  const others = (user.companies ?? 1) - 1;

  return (
    <>
      <PageHeader
        title={user.name}
        tag={<Tag tone={user.active ? 'green' : 'gray'}>{user.active ? 'Active' : 'Disabled'}</Tag>}
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Users & Roles', to: PATHS.Users }, { label: user.name }]}
        actions={<>
          <Link to={PATHS.Users} className="btn2">‹ All users</Link>
          {canManage && <button type="button" className="btn2" onClick={() => setTab('password')}>Password</button>}
          {canManage && <button type="button" className="btn" disabled={!dirty || saving} onClick={() => void save()}>{saving ? 'Saving…' : 'Save'}</button>}
        </>}
      />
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
              <p className="uf-p">One role per company. {self ? 'You cannot change your own role.' : 'The role decides every screen and button the user sees.'}</p>
              {fe('role') && <div className="field-err">{fe('role')}</div>}
              <div className="uf-grid" role="radiogroup" aria-label="Role">
                {roles.map((r) => (
                  <label key={r.name} className="uf-check">
                    <input type="radio" name="uf-role" checked={draft.role === r.name} disabled={!canManage || self} onChange={() => set({ role: r.name })} />
                    <span>{r.name}{r.isAdmin && <span className="uf-note"> · everything</span>}</span>
                  </label>
                ))}
              </div>
              <h3 className="uf-h" style={{ marginTop: 20 }}>Allowed screens for {draft.role}</h3>
              <p className="uf-p">Ticked: the role may open it. Change these under <Link to={PATHS.Users}>Role Permissions</Link>.</p>
              <RoleScreens role={role} />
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
            <dt>Role</dt><dd>{user.role}</dd>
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
