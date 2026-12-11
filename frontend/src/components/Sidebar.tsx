import { useEffect, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { NAV_GROUPS, NAV_MAIN, PATHS, isActive, isSub, leaves, type NavEntry, type NavGroup, type NavItem } from '../paths';
import type { Session } from '../session';
import { CloseIcon, SignOutIcon } from './ui';
import { KebabIcon, PinIcon, moduleIcon } from './NavIcons';

const OPEN_KEY = 'manna.sidebar.open';
const PINS_KEY = 'manna.sidebar.pins';

const readPins = (): string[] => {
  try { const v = JSON.parse(localStorage.getItem(PINS_KEY) || '[]'); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; }
};

/** The module a page belongs to ("Sales – A/R"), or null for the Dashboard and Approval requests. */
export function groupFor(pathname: string): string | null {
  for (const g of NAV_GROUPS) if (leaves(g).some((i) => isActive(i, pathname))) return g.label;
  return null;
}

/** The initials of a name: "Anil Joseph" → "AJ", "admin" → "A". */
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('') || '?';

function BranchSelect({ session, style }: { session: Session; style?: CSSProperties }) {
  if (session.branchLocked) {
    return <span className="in" style={{ display: 'inline-flex', alignItems: 'center', ...style }} title="Your user belongs to this branch">{session.branch}</span>;
  }
  return (
    <select className="in" style={style} value={session.branch} aria-label="Branch" onChange={(e) => session.setBranch(e.target.value)}>
      <option>All branches</option>
      {session.meta.branches.map((b) => <option key={b.code}>{b.name}</option>)}
    </select>
  );
}

/** Shown only to someone who works in more than one company. Picking one starts the app again in that company. */
function CompanySelect({ session, style }: { session: Session; style?: CSSProperties }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  return (
    <>
      <select className="in" style={style} value={session.user.company.code} disabled={busy} aria-label="Company"
        onChange={(e) => {
          setBusy(true); setFailed(null);
          session.switchCompany(e.target.value).catch((err: unknown) => { setBusy(false); setFailed(err instanceof Error ? err.message : 'Could not switch company.'); });
        }}>
        {session.companies.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
      </select>
      {failed && <span role="alert" style={{ color: 'var(--danger-ink)', fontSize: 12 }}>{failed}</span>}
    </>
  );
}

/** Name, role, company and branch switches, sign out. Opened from the avatar in the top bar or ⋮ in the sidebar. */
export function AccountPanel({ session, onSignOut, className }: { session: Session; onSignOut: () => void; className: string }) {
  const { user } = session;
  return (
    <div className={className} role="dialog" aria-label="Account">
      <div className="acct-who">
        <div className="t">{user.name}</div>
        <div className="s">{user.role} · {session.meta.company.name}</div>
      </div>
      {session.companies.length > 1 && (
        <label className="acct-field">Company<CompanySelect session={session} /></label>
      )}
      <label className="acct-field">Branch<BranchSelect session={session} /></label>
      <button type="button" className="acct-signout" onClick={onSignOut}><SignOutIcon /> Sign out</button>
    </div>
  );
}

/**
 * The left sidebar, laid out like the "Brief · ERPNext style" mockups: product and company, approval
 * requests, the modules, pinned screens and the signed-in user, on a light grey ground. Choosing a module
 * opens its screens in a white column beside it (sub-menus as a tree); a screen can be pinned there.
 * The sidebar closes to a rail of icons. On a phone it slides in as a drawer.
 */
export default function Sidebar({ pathname, session, mobile, drawer, onCloseDrawer, onSignOut }: {
  pathname: string; session: Session; mobile: boolean; drawer: boolean; onCloseDrawer: () => void; onSignOut: () => void;
}) {
  const { user } = session;
  const [wide, setWide] = useState(() => localStorage.getItem(OPEN_KEY) !== '0');
  const here = groupFor(pathname);
  // on a phone the drawer opens on the modules; on a wider screen the page's module column is open
  const [fly, setFly] = useState<string | null>(mobile ? null : here);
  const [menu, setMenu] = useState(false);
  const [pins, setPins] = useState<string[]>(readPins);
  const menuRef = useRef<HTMLDivElement>(null);
  const focusFly = useRef(false);
  const open = wide || mobile;

  const mayView = (i: NavItem) => (i.platform ? user.platformAdmin : session.can(i.screen, 'View'));
  const main = NAV_MAIN.filter((i) => mayView(i) && i.to !== PATHS.Approvals);
  const groups = NAV_GROUPS
    .map((g): NavGroup => ({
      label: g.label,
      items: g.items.flatMap((e): NavEntry[] => (isSub(e) ? (e.items.some(mayView) ? [{ label: e.label, items: e.items.filter(mayView) }] : []) : (mayView(e) ? [e] : []))),
    }))
    .filter((g) => g.items.length);
  const allScreens = groups.flatMap((g) => leaves(g).map((i) => ({ item: i, group: g.label })));
  const pinned = pins.map((to) => allScreens.find((s) => s.item.to === to)).filter((s): s is { item: NavItem; group: string } => !!s);
  const showBell = session.can('appr', 'View');
  const waiting = session.approvalsWaiting;

  useEffect(() => { localStorage.setItem(OPEN_KEY, wide ? '1' : '0'); }, [wide]);
  useEffect(() => { localStorage.setItem(PINS_KEY, JSON.stringify(pins)); }, [pins]);
  // the column follows the page: opening a screen shows its module's screens
  useEffect(() => { setFly(mobile ? null : groupFor(pathname)); setMenu(false); }, [pathname, mobile]);

  // Escape or a click outside closes the account menu
  useEffect(() => {
    if (!menu) return undefined;
    const onDown = (e: MouseEvent) => { if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMenu(false); document.getElementById('sb-kebab')?.focus(); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [menu]);

  // a column opened from the keyboard takes the focus to its first screen
  useEffect(() => {
    if (fly && focusFly.current) document.querySelector<HTMLElement>('#sb-fly a')?.focus();
    focusFly.current = false;
  }, [fly]);

  const togglePin = (to: string) => setPins((p) => (p.includes(to) ? p.filter((x) => x !== to) : [...p, to]));
  const openModule = (label: string, e: ReactMouseEvent) => {
    focusFly.current = e.detail === 0;
    setFly((f) => (f === label ? null : label));
  };

  const screenRow = (i: NavItem) => {
    const on = isActive(i, pathname);
    const isPinned = pins.includes(i.to);
    return (
      <li key={i.to} className="sb-leaf">
        <Link to={i.to} className={'sb-fly-link' + (on ? ' on' : '')} aria-current={on ? 'page' : undefined}>{i.label}</Link>
        <button type="button" className={'sb-pin' + (isPinned ? ' on' : '')} aria-pressed={isPinned}
          aria-label={isPinned ? `Unpin ${i.label}` : `Pin ${i.label}`} title={isPinned ? 'Unpin' : 'Pin to the sidebar'}
          onClick={() => togglePin(i.to)}><PinIcon /></button>
      </li>
    );
  };

  const flyGroup = groups.find((g) => g.label === fly);

  return (
    <div className={'sb no-print' + (open ? ' open' : '') + (mobile ? ' mobile' : '') + (drawer ? ' shown' : '')}>
      <nav className="sb-col" aria-label="Main menu">
        <div className="sb-brand">
          <Link to={PATHS.Main} className="sb-logo" aria-label="Manna ERP, Dashboard" title="Manna ERP">M</Link>
          {open && (
            <div className="sb-name">
              <div className="t">Manna ERP</div>
              <div className="s" title={session.meta.company.name}>{session.meta.company.name}</div>
            </div>
          )}
          {mobile ? (
            <button type="button" className="sb-icon-btn" aria-label="Close menu" onClick={onCloseDrawer}><CloseIcon /></button>
          ) : (
            <button type="button" className="sb-icon-btn sb-toggle" aria-label={wide ? 'Close sidebar to icons' : 'Open sidebar'} aria-expanded={wide}
              title={wide ? 'Close sidebar to icons' : 'Open sidebar'} onClick={() => setWide((w) => !w)}>{wide ? '‹' : '›'}</button>
          )}
        </div>

        <div className="sb-scroll">
          {showBell && (
            <Link to={PATHS.Approvals} className={'sb-row' + (pathname.startsWith(PATHS.Approvals) ? ' on' : '')}
              aria-label={`Approval requests, ${waiting} waiting`} title={open ? undefined : `Approval requests (${waiting} waiting)`}>
              <span className="sb-ic">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l4 4 10-10" /><rect x="3" y="3" width="18" height="18" rx="3" /></svg>
                {!open && waiting > 0 && <span className="sb-dot" aria-hidden="true" />}
              </span>
              {open && <><span className="lbl">Approval requests</span>{waiting > 0 && <span className="sb-count">{waiting}</span>}</>}
            </Link>
          )}

          <div className="sb-group">
            {open && <div className="sb-head">Modules</div>}
            <ul>
              {main.map((i) => {
                const on = isActive(i, pathname);
                return (
                  <li key={i.to}>
                    <Link to={i.to} className={'sb-row' + (on ? ' on' : '')} aria-current={on ? 'page' : undefined} aria-label={open ? undefined : i.label} title={open ? undefined : i.label}>
                      <span className="sb-ic">{moduleIcon(i.label)}</span>{open && <span className="lbl">{i.label}</span>}
                    </Link>
                  </li>
                );
              })}
              {groups.map((g) => {
                const isHere = g.label === here;
                const isOpen = fly === g.label;
                return (
                  <li key={g.label}>
                    <button id={`sb-m-${slug(g.label)}`} type="button" className={'sb-row' + (isHere || isOpen ? ' on' : '')}
                      aria-expanded={isOpen} aria-controls="sb-fly" aria-label={open ? undefined : g.label} title={open ? undefined : g.label}
                      onClick={(e) => openModule(g.label, e)}>
                      <span className="sb-ic">{moduleIcon(g.label)}</span>
                      {open && <span className="lbl">{g.label}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {open && (
            <div className="sb-group">
              <div className="sb-head">Pinned</div>
              {pinned.length ? (
                <ul>
                  {pinned.map(({ item, group }) => {
                    const on = isActive(item, pathname);
                    return (
                      <li key={item.to} className="sb-pinned">
                        <Link to={item.to} className={'sb-row small' + (on ? ' on' : '')} aria-current={on ? 'page' : undefined} title={`${group} › ${item.label}`}>
                          <span className="lbl">{item.label}</span>
                        </Link>
                        <button type="button" className="sb-unpin" aria-label={`Unpin ${item.label}`} title="Unpin" onClick={() => togglePin(item.to)}><CloseIcon /></button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="sb-empty">Pin a screen from a module's list to keep it here.</p>
              )}
            </div>
          )}
        </div>

        <div className="sb-me" ref={menuRef}>
          <div className="avatar" title={open ? undefined : `${user.name} · ${user.role}`}>{initials(user.name)}</div>
          {open && (
            <div className="sb-who">
              <div className="t">{user.name}</div>
              <div className="s">{user.role} · {session.branch}</div>
            </div>
          )}
          <button id="sb-kebab" type="button" className="sb-icon-btn" aria-label="Company, branch and sign out" aria-expanded={menu} aria-haspopup="dialog"
            onClick={() => setMenu((m) => !m)}><KebabIcon /></button>
          {menu && <AccountPanel session={session} onSignOut={onSignOut} className="acct-menu up" />}
        </div>
      </nav>

      {flyGroup && (
        <div id="sb-fly" className="sb-fly" role="region" aria-label={`${flyGroup.label} screens`}>
          <div className="sb-fly-head">
            <h2>{flyGroup.label}</h2>
            <button type="button" className="sb-icon-btn small" aria-label={`Close ${flyGroup.label}`} onClick={() => { setFly(null); document.getElementById(`sb-m-${slug(flyGroup.label)}`)?.focus(); }}><CloseIcon /></button>
          </div>
          <ul className="sb-tree">
            {flyGroup.items.map((e) => (isSub(e) ? (
              <li key={e.label} className="sb-branch">
                <div className="sb-branch-name">{e.label}</div>
                <ul>{e.items.map(screenRow)}</ul>
              </li>
            ) : screenRow(e)))}
          </ul>
        </div>
      )}
    </div>
  );
}

const slug = (s: string) => s.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
