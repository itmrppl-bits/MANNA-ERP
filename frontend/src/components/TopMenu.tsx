import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'react-router-dom';
import { NAV_GROUPS, NAV_MAIN, PATHS, isActive, isSub, leaves, type NavEntry, type NavItem } from '../paths';
import type { Session } from '../session';

/** One row of a cascading menu: a screen (to) or a sub-menu (children) that opens to the right. */
interface Entry { key: string; label: string; to?: string; icon?: ReactNode; on?: boolean; children?: Entry[] }

const ROWS = ':scope > .cm-wrap > .cm-row, :scope > .cm-row';
const rowsOf = (menu: Element | null) => (menu ? Array.from(menu.querySelectorAll<HTMLElement>(ROWS)) : []);

/**
 * A menu that cascades like SAP Business One's: pointing at a row with ▸ opens its sub-menu to the
 * right (to the left when there is no room), and the sub-menu can have its own. Keys: ↑ ↓ move,
 * → opens a sub-menu, ← or Escape closes it, Enter opens the screen.
 */
function Cascade({ entries, depth, alignEnd, onDone, onBack, id }: {
  entries: Entry[]; depth: number; alignEnd?: boolean; onDone: () => void; onBack?: () => void; id?: string;
}) {
  const [open, setOpen] = useState<number | null>(null);
  const [flip, setFlip] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  /** the row the pointer last moved over, so moving within one row does not restart the wait */
  const pointed = useRef<number | null | undefined>(undefined);

  // a sub-menu that would run off the right edge opens to the left instead
  useLayoutEffect(() => {
    if (depth > 0 && ref.current && ref.current.getBoundingClientRect().right > window.innerWidth - 8) setFlip(true);
  }, [depth]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  /**
   * Moving the pointer onto a row opens its sub-menu (or closes the open one) after a moment, so a
   * diagonal move does not flicker. Only real pointer moves count: a menu opened from the keyboard
   * under a resting pointer stays as the keys left it.
   */
  const hover = (i: number | null) => {
    if (pointed.current === i) return;
    pointed.current = i;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOpen(i), i === null ? 220 : 90);
  };
  const openAndFocus = (i: number) => {
    window.clearTimeout(timer.current);
    pointed.current = i;
    // draw the sub-menu now, so focus moves before the next key arrives
    flushSync(() => setOpen(i));
    rowsOf(ref.current?.querySelector(`[data-sub="${i}"] > .cm`) ?? null)[0]?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    // each level handles keys pressed in its own rows only
    if ((e.target as HTMLElement).closest('.cm') !== e.currentTarget) return;
    const rows = rowsOf(ref.current);
    const at = rows.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); e.stopPropagation();
      rows[(at + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length]?.focus();
    } else if (e.key === 'ArrowRight' && at >= 0 && entries[at]?.children) {
      e.preventDefault(); e.stopPropagation();
      openAndFocus(at);
    } else if ((e.key === 'ArrowLeft' || e.key === 'Escape') && depth > 0) {
      e.preventDefault(); e.stopPropagation();
      onBack?.();
    }
  };

  return (
    <div id={id} ref={ref} role="menu" className={'cm' + (depth ? ' sub' : '') + (flip ? ' flip' : '') + (alignEnd ? ' end' : '')} onKeyDown={onKeyDown}>
      {entries.map((e, i) => (e.children ? (
        <div key={e.key} className="cm-wrap" onMouseMove={() => hover(i)}>
          <button type="button" role="menuitem" aria-haspopup="menu" aria-expanded={open === i}
            className={'cm-row' + (open === i ? ' open' : '') + (e.on ? ' here' : '')}
            onClick={() => (open === i ? setOpen(null) : openAndFocus(i))}>
            {e.icon && <span className="cm-ic">{e.icon}</span>}
            <span>{e.label}</span>
            <span className="cm-arrow" aria-hidden="true">▶</span>
          </button>
          {open === i && (
            <div data-sub={i} style={{ display: 'contents' }}>
              <Cascade entries={e.children} depth={depth + 1} onDone={onDone}
                onBack={() => { pointed.current = undefined; setOpen(null); rowsOf(ref.current)[i]?.focus(); }} />
            </div>
          )}
        </div>
      ) : (
        <Link key={e.key} to={e.to!} role="menuitem" className={'cm-row' + (e.on ? ' on' : '')} aria-current={e.on ? 'page' : undefined}
          onClick={onDone} onMouseMove={() => hover(null)}>
          {e.icon && <span className="cm-ic">{e.icon}</span>}
          <span>{e.label}</span>
        </Link>
      )))}
    </div>
  );
}

/**
 * The menu bar under the top bar.
 * The Dashboard is a link (Approval Requests is the bell in the top bar); each module also has its own button with the same cascading
 * dropdown. Only what the role may view is listed. While one dropdown is open, pointing at another
 * button opens that one. Escape or a click elsewhere closes it.
 */
export default function TopMenu({ pathname, session }: { pathname: string; session: Session }) {
  const [open, setOpen] = useState<string | null>(null);
  const barRef = useRef<HTMLElement>(null);
  const mayView = (i: NavItem) => (i.platform ? session.user.platformAdmin : session.can(i.screen, 'View'));

  /** The menu tree this role may see, with the current page marked. */
  const toEntries = (items: NavEntry[], path: string): Entry[] => items.flatMap((e): Entry[] => {
    if (isSub(e)) {
      const children = toEntries(e.items, `${path}/${e.label}`);
      return children.length ? [{ key: `${path}/${e.label}`, label: e.label, children, on: children.some((c) => c.on) }] : [];
    }
    return mayView(e) ? [{ key: `${path}/${e.label}`, label: e.label, to: e.to, on: isActive(e, pathname) }] : [];
  });
  const groups = NAV_GROUPS
    .map((g) => ({ label: g.label, entries: toEntries(g.items, g.label), here: leaves(g).some((i) => isActive(i, pathname)) }))
    .filter((g) => g.entries.length);
  const buttons = groups;

  useEffect(() => { setOpen(null); }, [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => { if (barRef.current && !barRef.current.contains(e.target as Node)) setOpen(null); };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const btn = document.getElementById(`mb-${id(open)}`);
      setOpen(null);
      btn?.focus();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const id = (label: string) => label.replace(/[^a-z0-9]+/gi, '-').toLowerCase();

  /** ↓ on a button opens its dropdown at the first row; ← → move between the buttons. */
  const onButtonKey = (e: KeyboardEvent<HTMLButtonElement>, label: string, at: number) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      flushSync(() => setOpen(label));
      rowsOf(document.getElementById(`mp-${id(label)}`))[0]?.focus();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = buttons[(at + (e.key === 'ArrowRight' ? 1 : buttons.length - 1)) % buttons.length];
      document.getElementById(`mb-${id(next.label)}`)?.focus();
      if (open) setOpen(next.label);
    }
  };

  const button = (label: string, at: number, here: boolean, entries: Entry[]) => {
    const expanded = open === label;
    return (
      <div key={label} className="mb-item">
        <button id={`mb-${id(label)}`} type="button" className={'mb-btn' + (here ? ' on' : '')}
          aria-expanded={expanded} aria-haspopup="menu" aria-controls={`mp-${id(label)}`}
          onClick={() => setOpen(expanded ? null : label)}
          onMouseMove={() => { if (open && open !== label) setOpen(label); }}
          onKeyDown={(e) => onButtonKey(e, label, at)}>
          {label}<span className="caret" aria-hidden="true">▼</span>
        </button>
        {expanded && <Cascade id={`mp-${id(label)}`} entries={entries} depth={0} alignEnd={at >= buttons.length - 2} onDone={() => setOpen(null)} />}
      </div>
    );
  };

  return (
    <nav aria-label="Main menu" className="menubar" ref={barRef}>
      {/* Approval Requests is the bell in the top bar, so only the Dashboard is a link here */}
      {NAV_MAIN.filter((i) => mayView(i) && i.to !== PATHS.Approvals).map((i) => (
        <div key={i.to} className="mb-item">
          <Link className={'mb-btn' + (isActive(i, pathname) ? ' on' : '')} to={i.to} aria-current={isActive(i, pathname) ? 'page' : undefined}>{i.short ?? i.label}</Link>
        </div>
      ))}
      {groups.map((g, k) => button(g.label, k, g.here, g.entries))}
    </nav>
  );
}
