import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { DOCS, INV_DOCS } from '../docs';
import { NAV_GROUPS, NAV_MAIN, PATHS, isSub, type NavItem } from '../paths';
import { useSession, type Session } from '../session';
import { SearchIcon, Spinner } from './ui';

/** One thing the search box can open: a screen of the menu, an "add new" form, or a record. */
interface Hit { key: string; title: string; sub: string; kind: string; to: string }
type Scope = 'all' | 'screens' | 'records';

/** Short names people type for screens, as in SAP Business One. */
const ALIASES: Record<string, string> = {
  [PATHS.SalesQuotation]: 'sq quote quotation',
  [PATHS.SalesOrders]: 'so order',
  [PATHS.Delivery]: 'dn delivery note dispatch',
  [PATHS.Invoices]: 'ar invoice bill sales invoice',
  [PATHS.ARCreditMemo]: 'cn credit note',
  [PATHS.ARDownPayment]: 'advance dp',
  [PATHS.PurchaseOrder]: 'po purchase',
  [PATHS.GoodsReceiptPO]: 'grpo grn goods receipt po',
  [PATHS.APInvoice]: 'ap invoice vendor bill purchase invoice',
  [PATHS.Payments]: 'receipt collection money in',
  [PATHS.OutgoingPayments]: 'vendor payment money out',
  [PATHS.Stock]: 'stock warehouse inventory status',
  [PATHS.GoodsReceipt]: 'gr',
  [PATHS.GoodsIssue]: 'gi',
  [PATHS.BOM]: 'bom recipe',
  [PATHS.GLAccounts]: 'coa gl ledger accounts',
  [PATHS.JournalEntries]: 'je journal voucher',
  [PATHS.BusinessPartners]: 'bp bp master customer vendor supplier',
  [PATHS.Customers]: 'customer debtors',
  [PATHS.Items]: 'item master product',
  [PATHS.ReportsAging]: 'aging outstanding receivables',
  [PATHS.Reports]: 'sales report analysis',
  [PATHS.Users]: 'users roles permissions authorization',
  [PATHS.Audit]: 'log history',
  [PATHS.RTJobCards]: 'job card jc tyre',
  [PATHS.RTOrders]: 'retread order',
  [PATHS.RTBoard]: 'production board kanban',
};

/** Every screen and "add new" form this role may open, with the words it can be found by. */
function screenIndex(session: Session): (Hit & { words: string })[] {
  const may = (i: NavItem) => (i.platform ? session.user.platformAdmin : session.can(i.screen, 'View'));
  const out: (Hit & { words: string })[] = [];
  const push = (title: string, group: string, to: string, extra = '') =>
    out.push({ key: `s:${to}:${title}`, title, sub: group, kind: 'Screen', to, words: `${title} ${group} ${ALIASES[to] || ''} ${extra}`.toLowerCase() });
  for (const i of NAV_MAIN.filter(may)) push(i.label, 'Main', i.to);
  const seen = new Set<string>();
  for (const g of NAV_GROUPS) {
    for (const e of g.items) {
      const subs = isSub(e) ? e.items.map((i) => ({ i, where: `${g.label} › ${e.label}` })) : [{ i: e, where: g.label }];
      // a screen listed in two places is offered once
      for (const { i, where } of subs) if (may(i) && !seen.has(i.to + i.label)) { seen.add(i.to + i.label); push(i.label, where, i.to); }
    }
  }
  // forms to add a record, so "new sales order" opens the form straight away
  const add = (title: string, group: string, to: string, screen: string) => {
    if (session.can(screen, 'Add')) out.push({ key: `a:${to}`, title, sub: group, kind: 'New', to, words: `${title} add create ${group} ${ALIASES[to.replace(/\/new$/, '')] || ''}`.toLowerCase() });
  };
  for (const d of DOCS) add(`New ${d.label}`, d.group, `${d.path}/new`, d.screen);
  for (const d of INV_DOCS) add(`New ${d.label}`, 'Inventory', `${d.path}/new`, 'stock');
  add('New Order Form', 'Retreading', PATHS.RTOrderNew, 'rt');
  add('New Incoming Payment', 'Banking', PATHS.Payment, 'pay');
  add('New Outgoing Payment', 'Banking', PATHS.OutgoingPayment, 'vpay');
  add('New Production Order', 'Production', PATHS.ProductionOrder, 'prod');
  add('New Journal Entry', 'Financials', PATHS.JournalEntry, 'fin');
  add('New Business Partner', 'Master Data', PATHS.BusinessPartner, 'cust');
  return out;
}

/** Every word typed must appear; screens whose name starts with the text come first. */
function matchScreens(index: (Hit & { words: string })[], text: string): Hit[] {
  const q = text.trim().toLowerCase();
  if (!q) return [];
  const words = q.split(/\s+/);
  return index
    .filter((s) => words.every((w) => s.words.includes(w)))
    .map((s) => {
      const t = s.title.toLowerCase();
      const rank = t.startsWith(q) ? 0 : t.split(/\s+/).some((w) => w.startsWith(words[0])) ? 1 : s.kind === 'Screen' ? 2 : 3;
      return { s, rank };
    })
    .sort((a, b) => a.rank - b.rank || a.s.title.localeCompare(b.s.title))
    .slice(0, 8)
    .map(({ s }) => s);
}

/**
 * The search box in the top bar. Finds screens of the menu (as soon as you type) and records of the
 * company you are in — items, business partners, documents, payments, job cards… (from 2 letters).
 * Ctrl+K or / jumps to it from anywhere; arrows and Enter pick a result; Escape clears, then leaves.
 */
export default function GlobalSearch() {
  const { pathname } = useLocation();
  const session = useSession();
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [scope, setScope] = useState<Scope>('all');
  const [active, setActive] = useState(0);
  const [records, setRecords] = useState<{ q: string; rows: Hit[] } | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  const index = useMemo(() => screenIndex(session), [session]);
  const q = text.trim();
  const screens = scope === 'records' ? [] : matchScreens(index, q);

  // records: asked from the server a moment after typing stops; an older answer never replaces a newer one
  useEffect(() => {
    if (scope === 'screens' || q.length < 2) { setLoading(false); return undefined; }
    let stale = false;
    setLoading(true);
    setFailed(false);
    const t = window.setTimeout(() => {
      api.get<{ rows: { kind: string; title: string; sub: string; to: string }[] }>(`/search?q=${encodeURIComponent(q)}`)
        .then((r) => { if (!stale) setRecords({ q, rows: r.rows.map((x, i) => ({ ...x, key: `r:${i}:${x.to}` })) }); })
        .catch(() => { if (!stale) setFailed(true); })
        .finally(() => { if (!stale) setLoading(false); });
    }, 250);
    return () => { stale = true; window.clearTimeout(t); };
  }, [q, scope, session.branch]);

  const recordHits = scope !== 'screens' && records && records.q === q ? records.rows : [];
  const hits = [...screens, ...recordHits];

  useEffect(() => { setActive(0); }, [q, scope]);

  // opened as a dialog: the box takes the focus at once
  useEffect(() => { setOpen(false); setText(''); }, [pathname]);

  // Ctrl+K anywhere, or / when not typing in a field, jumps to the box
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName));
      if ((e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  useEffect(() => {
    document.getElementById(`gs-opt-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const go = (h: Hit) => {
    setText('');
    setOpen(false);
    inputRef.current?.blur();
    navigate(h.to);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setOpen(true); setActive((a) => (hits.length ? (a + 1) % hits.length : 0)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (hits.length ? (a - 1 + hits.length) % hits.length : 0)); }
    else if (e.key === 'Enter') { const h = hits[active]; if (h) { e.preventDefault(); go(h); } }
    else if (e.key === 'Escape') { e.preventDefault(); if (text) setText(''); else { setOpen(false); inputRef.current?.blur(); } }
  };

  // records grouped under their kind, in the order the server sent the kinds
  const groups: { head: string; rows: { h: Hit; i: number }[] }[] = [];
  if (screens.length) groups.push({ head: 'Screens', rows: screens.map((h, i) => ({ h, i })) });
  recordHits.forEach((h, j) => {
    const i = screens.length + j;
    const g = groups.find((x) => x.head === h.kind);
    if (g) g.rows.push({ h, i }); else groups.push({ head: h.kind, rows: [{ h, i }] });
  });

  const showPop = open && (q.length > 0 || scope !== 'all');
  const tabs: [Scope, string][] = [['all', 'All'], ['screens', 'Screens'], ['records', 'Records']];

  return (
    <div className="gsearch" ref={boxRef}>
      <div className="gsearch-box">
        <SearchIcon />
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-label="Search screens and records"
          aria-expanded={showPop}
          aria-controls="gs-list"
          aria-autocomplete="list"
          aria-activedescendant={showPop && hits[active] ? `gs-opt-${active}` : undefined}
          placeholder="Search screens, items, partners, documents (Ctrl K)"
          autoComplete="off"
          spellCheck={false}
          value={text}
          onChange={(e) => { setText(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
        />
      </div>

      {showPop && (
        <div className="gsearch-pop">
          <div className="gsearch-tabs" role="group" aria-label="Search in">
            {tabs.map(([s, label]) => (
              <button key={s} type="button" aria-pressed={scope === s} onMouseDown={(e) => e.preventDefault()} onClick={() => { setScope(s); inputRef.current?.focus(); }}>{label}</button>
            ))}
          </div>
          <div id="gs-list" role="listbox" aria-label="Results">
            {groups.map((g) => (
              <div key={g.head} role="group" aria-label={g.head}>
                <div className="gsearch-head" aria-hidden="true">{g.head}</div>
                {g.rows.map(({ h, i }) => (
                  <div key={h.key} id={`gs-opt-${i}`} role="option" aria-selected={i === active} className={'gsearch-row' + (i === active ? ' on' : '')}
                    onMouseDown={(e) => e.preventDefault()} onMouseMove={() => setActive(i)} onClick={() => go(h)}>
                    <div style={{ minWidth: 0 }}>
                      <div className="t">{h.title}</div>
                      {h.sub && <div className="s">{h.sub}</div>}
                    </div>
                    {(h.kind === 'Screen' || h.kind === 'New') && <span className="k">{h.kind === 'New' ? 'Add' : 'Open'}</span>}
                  </div>
                ))}
              </div>
            ))}
          </div>
          {loading && <div className="gsearch-note"><Spinner size={14} /> Searching records…</div>}
          {!loading && failed && <div className="gsearch-note" role="alert">Could not search records. Try again.</div>}
          {!loading && !failed && q.length > 0 && !hits.length && (
            <div className="gsearch-note">
              {scope !== 'screens' && q.length < 2 ? 'Type one more letter to search records.' : `Nothing found for “${q}”.`}
            </div>
          )}
          {!q && <div className="gsearch-note">{scope === 'screens' ? 'Type a screen name, e.g. sales order, grpo, journal.' : 'Type an item code, customer, phone, GSTIN or document number.'}</div>}
        </div>
      )}
    </div>
  );
}
