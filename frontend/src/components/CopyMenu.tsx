import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'react-router-dom';

export interface CopyTarget { label: string; to: string; note?: string }

const rowsOf = (menu: HTMLElement | null) => (menu ? Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]')) : []);

/**
 * The ⋮ button in a document's header. It opens a list of "Copy to …" targets (the next documents
 * this one can become, such as a Delivery, an A/R Invoice or a Production Order); picking one opens
 * that document's form, filled from this one. Keys: Enter or ↓ opens it, ↑ ↓ move, Escape closes.
 * Nothing is shown when there is nothing to copy to.
 */
export default function CopyMenu({ targets, title = 'Copy to' }: { targets: CopyTarget[]; title?: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  if (!targets.length) return null;

  const openAt = (which: 'first' | 'last') => {
    flushSync(() => setOpen(true));
    const rows = rowsOf(menu.current);
    (which === 'first' ? rows[0] : rows[rows.length - 1])?.focus();
  };
  const close = () => { setOpen(false); button.current?.focus(); };

  const onButtonKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); openAt(e.key === 'ArrowDown' ? 'first' : 'last'); }
  };
  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const rows = rowsOf(menu.current);
    const at = rows.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      rows[(at + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length]?.focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      (e.key === 'Home' ? rows[0] : rows[rows.length - 1])?.focus();
    } else if (e.key === 'Escape' || e.key === 'Tab') {
      if (e.key === 'Escape') e.preventDefault();
      close();
    }
  };

  return (
    <div ref={box} style={{ position: 'relative', display: 'inline-flex' }}>
      <button ref={button} type="button" className="btn2 dots-btn" aria-haspopup="menu" aria-expanded={open} aria-controls="copy-menu"
        aria-label={`${title} (${targets.length} ${targets.length === 1 ? 'choice' : 'choices'})`} title={title}
        onClick={() => (open ? setOpen(false) : openAt('first'))} onKeyDown={onButtonKey}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" /></svg>
      </button>
      {open && (
        <div id="copy-menu" ref={menu} role="menu" aria-label={title} className="cm end dots-menu" onKeyDown={onMenuKey}>
          <div className="dots-head" aria-hidden="true">{title}</div>
          {targets.map((t) => (
            <Link key={t.to} to={t.to} role="menuitem" className="cm-row" onClick={() => setOpen(false)}>
              <span>
                <span style={{ display: 'block' }}>{t.label}</span>
                {t.note && <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)', fontWeight: 400 }}>{t.note}</span>}
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
