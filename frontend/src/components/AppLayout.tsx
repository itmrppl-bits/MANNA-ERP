import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { PATHS, screenFor, titleFor } from '../paths';
import { MenuIcon, NoAccess } from './ui';
import { useSession } from '../session';
import { BellNavIcon } from './NavIcons';
import GlobalSearch from './GlobalSearch';
import Sidebar, { AccountPanel, groupFor, initials } from './Sidebar';

const PHONE = '(max-width: 900px)';

function usePhone() {
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches);
  useEffect(() => {
    const mq = window.matchMedia(PHONE);
    const on = () => setPhone(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return phone;
}

/**
 * Every signed-in page: a white top bar (logo, where you are, search, approval requests, your account),
 * then the grey sidebar, the module's screens and the page itself.
 */
export default function AppLayout() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const session = useSession();
  const phone = usePhone();
  const [drawer, setDrawer] = useState(false);
  const [acct, setAcct] = useState(false);
  const acctRef = useRef<HTMLDivElement>(null);
  const { user } = session;

  useEffect(() => { setDrawer(false); setAcct(false); window.scrollTo(0, 0); }, [pathname]);
  useEffect(() => { if (!phone) setDrawer(false); }, [phone]);
  useEffect(() => {
    if (!drawer) return undefined;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawer(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawer]);
  useEffect(() => {
    if (!acct) return undefined;
    const onDown = (e: MouseEvent) => { if (acctRef.current && !acctRef.current.contains(e.target as Node)) setAcct(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setAcct(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [acct]);

  const signOut = () => { session.signOut(); navigate(PATHS.SignIn); };
  const guard = screenFor(pathname);
  const refused = guard && !(guard.platform ? user.platformAdmin : session.can(guard.screen, 'View'));
  const group = groupFor(pathname);
  const title = titleFor(pathname);
  const waiting = session.approvalsWaiting;

  return (
    <div className="shell">
      <header className="topbar no-print">
        {phone && <button type="button" className="tb" aria-label="Open menu" onClick={() => setDrawer(true)}><MenuIcon /></button>}
        <Link to={PATHS.Main} className="topbar-logo" aria-label="Home">M</Link>
        <div className="topbar-crumb">
          {group ? <>{group} / <span>{title}</span></> : <span>{title}</span>}
        </div>
        <GlobalSearch />
        {session.can('appr', 'View') && (
          <Link to={PATHS.Approvals} className="tb" aria-label={`Approval requests, ${waiting} waiting`} title="Approval requests">
            <BellNavIcon />
            {waiting > 0 && <span className="topbar-dot" aria-hidden="true" />}
          </Link>
        )}
        <div className="topbar-acct" ref={acctRef}>
          <button type="button" className="avatar small" aria-label="Account" aria-expanded={acct} aria-haspopup="dialog" onClick={() => setAcct((a) => !a)}>{initials(user.name)}</button>
          {acct && <AccountPanel session={session} onSignOut={signOut} className="acct-menu down" />}
        </div>
      </header>

      <div className="shell-body">
        <Sidebar pathname={pathname} session={session} mobile={phone} drawer={drawer} onCloseDrawer={() => setDrawer(false)} onSignOut={signOut} />
        {phone && drawer && <div className="drawer-backdrop no-print" aria-hidden="true" onClick={() => setDrawer(false)} />}
        <main className="page">
          {refused ? <NoAccess what={guard.label} role={user.role} /> : <Outlet />}
        </main>
      </div>
    </div>
  );
}
