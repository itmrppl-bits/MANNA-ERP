import { useEffect, useState, type CSSProperties } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { NAV_GROUPS, NAV_MAIN, PATHS, isActive, screenFor, titleFor, type NavItem } from '../paths';
import { BellIcon, CloseIcon, MenuIcon, NoAccess, SignOutIcon } from './ui';
import { useSession, type Session } from '../session';

function Brand({ sub }: { sub: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 12px 6px' }}>
      <div style={{ width: 34, height: 34, borderRadius: 9, background: 'var(--accent)', color: 'var(--on-accent)', fontWeight: 700, fontSize: 17, display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>M</div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: 16 }}>Manna ERP</div>
        <div style={{ fontSize: 12, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sub}</div>
      </div>
    </div>
  );
}

/** Main is always open; each other group shows as one link with › until the page is in it. Only what the role may view is listed. */
function NavList({ pathname, session }: { pathname: string; session: Session }) {
  const mayView = (i: NavItem) => session.can(i.screen, 'View');
  return (
    <>
      <div className="sec">Main</div>
      {NAV_MAIN.filter(mayView).map((i) => (
        <Link key={i.to} className={'nav' + (isActive(i, pathname) ? ' on' : '')} to={i.to} aria-current={isActive(i, pathname) ? 'page' : undefined}>{i.label}</Link>
      ))}
      {NAV_GROUPS.map((g) => {
        const items = g.items.filter(mayView);
        if (!items.length) return null;
        const open = items.some((i) => isActive(i, pathname));
        if (!open) {
          return (
            <Link key={g.label} className="nav group" to={items[0].to}>
              <span>{g.label}</span><span className="chev" aria-hidden="true">›</span>
            </Link>
          );
        }
        return (
          <div key={g.label}>
            <div className="sec">{g.label}</div>
            {items.map((i) => (
              <Link key={i.label} className={'nav' + (isActive(i, pathname) ? ' on' : '')} to={i.to} aria-current={isActive(i, pathname) ? 'page' : undefined}>{i.label}</Link>
            ))}
          </div>
        );
      })}
    </>
  );
}

function BranchSelect({ session, style }: { session: Session; style?: CSSProperties }) {
  if (session.branchLocked) {
    return <span className="in" style={{ display: 'inline-flex', alignItems: 'center', background: 'var(--ground)', ...style }} title="Your user belongs to this branch">{session.branch}</span>;
  }
  return (
    <select className="in" style={style} value={session.branch} onChange={(e) => session.setBranch(e.target.value)}>
      <option>All branches</option>
      {session.meta.branches.map((b) => <option key={b.code}>{b.name}</option>)}
    </select>
  );
}

export default function AppLayout() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const session = useSession();
  const [drawer, setDrawer] = useState(false);
  const { user } = session;

  useEffect(() => { setDrawer(false); window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => {
    if (!drawer) return undefined;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawer(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);

  const signOut = () => { session.signOut(); navigate(PATHS.SignIn); };
  const guard = screenFor(pathname);
  const refused = guard && !session.can(guard.screen, 'View');
  const showBell = session.can('appr', 'View');

  return (
    <div className="shell">
      <nav aria-label="Main menu" className="sidebar">
        <Brand sub={session.meta.company.name} />
        <NavList pathname={pathname} session={session} />
      </nav>

      <div className="content">
        <div className="topbar">
          <button type="button" className="tb menu-btn" aria-label="Open menu" onClick={() => setDrawer(true)}><MenuIcon /></button>
          <div className="page-title">{titleFor(pathname)}</div>
          <label className="branch" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--label)', fontWeight: 600 }}>
            Branch
            <BranchSelect session={session} style={{ width: 160, height: 36 }} />
          </label>
          {showBell && (
            <Link className="tb" to={PATHS.Approvals} aria-label={`Approval requests, ${session.approvalsWaiting} waiting`}>
              <BellIcon />
              {session.approvalsWaiting > 0 && (
                <span style={{ position: 'absolute', top: 2, right: 2, minWidth: 18, height: 18, borderRadius: 9, background: 'var(--danger)', color: '#fff', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 4px' }}>{session.approvalsWaiting}</span>
              )}
            </Link>
          )}
          <div className="who" style={{ display: 'flex', alignItems: 'center', gap: 10, paddingLeft: 12, borderLeft: '1px solid var(--line)' }}>
            <div style={{ width: 34, height: 34, borderRadius: '50%', background: 'var(--accent-soft)', color: 'var(--link)', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14 }}>{user.name.charAt(0).toUpperCase()}</div>
            <div style={{ fontSize: 13, lineHeight: 1.3 }}>
              <div style={{ fontWeight: 600 }}>{user.name}</div>
              <div style={{ color: 'var(--muted)' }}>{user.role}</div>
            </div>
            <button type="button" className="tb" aria-label="Sign out" title="Sign out" onClick={signOut}><SignOutIcon /></button>
          </div>
        </div>

        <main className="page">
          {refused ? <NoAccess what={guard.label} role={user.role} /> : <Outlet />}
        </main>
      </div>

      {drawer && (
        <>
          <div className="drawer-backdrop" aria-hidden="true" onClick={() => setDrawer(false)} />
          <nav aria-label="Main menu" className="drawer">
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <div style={{ flex: 1, minWidth: 0 }}><Brand sub={`${user.name} · ${user.role}`} /></div>
              <button type="button" className="tb" aria-label="Close menu" onClick={() => setDrawer(false)}><CloseIcon /></button>
            </div>
            <label style={{ display: 'block', margin: '8px 6px', padding: '8px 12px', background: 'var(--ground)', borderRadius: 8, fontSize: 13, color: 'var(--text-2)' }}>
              Branch
              <BranchSelect session={session} style={{ height: 36, marginTop: 6, width: '100%' }} />
            </label>
            <NavList pathname={pathname} session={session} />
            <div style={{ marginTop: 14, padding: '10px 12px', fontSize: 12, color: 'var(--muted)' }}>Only the screens your role may open are shown.</div>
            <button type="button" className="nav" style={{ color: 'var(--danger-ink)', border: 0, background: 'none', width: '100%', textAlign: 'left', font: 'inherit', fontSize: 14, fontWeight: 500, cursor: 'pointer' }} onClick={signOut}>Sign out</button>
          </nav>
        </>
      )}
    </div>
  );
}
