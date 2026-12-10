import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, query, type ApiError } from '../api';
import { DocLink, PAY_KIND, addMoney, docLabelOf, parseAmount, verbTitle, type MoneyAccount, type PayKind, type PaymentDoc } from '../components/banking-live';
import { Async, Banner, EmptyState, ErrorBox, Field, NoAccess, PageHeader, Picker, TableBox, useToast, type PickOption } from '../components/ui';
import { paymentView } from '../docs';
import { fmtDate, inr, todayYmd } from '../format';
import { useAction, useApi } from '../hooks';
import { rtInvoice } from '../paths';
import { useSession } from '../session';

interface Partner { code: string; name: string; branch: string }

interface OpenInvoice {
  docType: string; docNum: number; label: string; bpRef?: string; postingDate: string; dueDate?: string;
  total: number; balance: number; overdue: boolean; retreadNo?: string;
  /** an A/R credit memo: its credit left is set against the ticked invoices */
  credit?: boolean;
}
interface OpenInvoicesResponse {
  partner: { code: string; name: string; branch: string; balance: number };
  invoices: OpenInvoice[];
}

type FieldName = 'bpCode' | 'branch' | 'postingDate' | 'amount' | 'reference';
const SERVER_FIELDS: FieldName[] = ['bpCode', 'branch', 'amount', 'reference'];

const f2 = (n: number) => inr(n, 2);
const keyOf = (v: { docType: string; docNum: number }) => `${v.docType}:${v.docNum}`;
const sumRow = { display: 'flex', justifyContent: 'space-between', gap: 12 } as const;

/** Add an Incoming Payment (from a customer) or an Outgoing Payment (to a vendor). */
export default function Payment({ kind }: { kind: PayKind }) {
  const def = PAY_KIND[kind];
  const session = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const partnerWord = def.partner.toLowerCase();
  const lockedBranch = session.user.branch !== 'All branches' ? session.user.branch : null;

  const [bpCode, setBpCode] = useState(params.get('bp') || '');
  const [branch, setBranch] = useState('');
  const [postingDate, setPostingDate] = useState(todayYmd);
  /** ticked invoices: "arInvoice:18910877" → the amount typed */
  const [ticks, setTicks] = useState<Record<string, string>>({});
  const [cash, setCash] = useState('');
  const [transfer, setTransfer] = useState('');
  const [transferDate, setTransferDate] = useState('');
  const [reference, setReference] = useState('');
  const [cashAccount, setCashAccount] = useState('');
  const [bankAccount, setBankAccount] = useState('');
  const [remarks, setRemarks] = useState('');
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [formError, setFormError] = useState('');
  /** the invoice named in the address (?doc=arInvoice:18910882) that turned out not to be open */
  const [notOpen, setNotOpen] = useState('');
  const wanted = useRef(params.get('doc'));
  const refBox = useRef<HTMLInputElement>(null);

  const partners = useApi<{ rows: Partner[] }>(`/lookup/partners${query({ type: def.partnerType })}`);
  const accounts = useApi<{ rows: MoneyAccount[] }>('/lookup/money-accounts');
  const open = useApi<OpenInvoicesResponse>(bpCode ? `/payments/${kind}/open-invoices${query({ bp: bpCode })}` : null);

  const options = useMemo<PickOption[]>(() => (partners.data?.rows ?? []).map((p) => ({ value: p.code, label: p.name, note: p.branch })), [partners.data]);
  const partner = open.data?.partner ?? partners.data?.rows.find((p) => p.code === bpCode);
  const partnerName = partner?.name ?? bpCode;
  const invoices = useMemo(() => open.data?.invoices ?? [], [open.data]);

  // tick the invoice named in the address, once its customer's open invoices have arrived
  useEffect(() => {
    const doc = wanted.current;
    if (!doc || !open.data || open.data.partner.code !== bpCode) return;
    wanted.current = null;
    const [type, number] = doc.includes(':') ? doc.split(':') : ['', doc];
    const hit = open.data.invoices.find((v) => String(v.docNum) === number && (!type || v.docType === type));
    if (hit) setTicks({ [keyOf(hit)]: String(hit.balance) });
    else setNotOpen(type ? docLabelOf(type, number) : `Invoice ${number}`);
  }, [open.data, bpCode]);

  const branchValue = lockedBranch ?? (branch || partner?.branch || '');
  const branchKnown = session.meta.branches.some((b) => b.name === branchValue);
  const cashAccounts = (accounts.data?.rows ?? []).filter((a) => a.kind === 'cash');
  const bankAccounts = (accounts.data?.rows ?? []).filter((a) => a.kind === 'bank');
  // the cash box of the branch, when its name says so; otherwise the first one
  const cashValue = cashAccount || (cashAccounts.find((a) => branchValue && a.name.toLowerCase().includes(branchValue.toLowerCase())) ?? cashAccounts[0])?.code || '';
  const bankValue = bankAccount || bankAccounts[0]?.code || '';

  /* ---- the sums ---- */
  const lines = invoices.map((v) => {
    const text = ticks[keyOf(v)];
    const on = text !== undefined;
    const amount = on ? parseAmount(text) : 0;
    const problem = !on ? '' : amount === null ? 'Type a number' : amount > v.balance + 0.005 ? (v.credit ? 'More than the credit left' : 'More than the balance') : amount === 0 ? 'Type an amount, or untick' : '';
    return { v, on, text: text ?? '', amount: amount ?? 0, problem };
  });
  /** ticked on invoices */
  const applied = lines.reduce((t, l) => (l.on && !l.problem && !l.v.credit ? addMoney(t, l.amount) : t), 0);
  /** credit used from ticked credit memos */
  const creditUsed = lines.reduce((t, l) => (l.on && !l.problem && l.v.credit ? addMoney(t, l.amount) : t), 0);
  const openTotal = invoices.reduce((t, v) => addMoney(t, v.credit ? -v.balance : v.balance), 0);
  const rowProblem = lines.some((l) => l.problem);
  const cashN = parseAmount(cash);
  const transferN = parseAmount(transfer);
  const amountsOk = cashN !== null && transferN !== null;
  const received = addMoney(cashN ?? 0, transferN ?? 0);
  const onAccount = Math.round((received + creditUsed - applied) * 100) / 100;
  /** what the money still has to cover once the credit is used */
  const toCollect = Math.max(0, Math.round((applied - creditUsed) * 100) / 100);
  const allOn = invoices.length > 0 && lines.every((l) => l.on);

  let status: { tone: 'ok' | 'bad' | 'note'; text: string };
  if (!bpCode) status = { tone: 'note', text: `Choose the ${partnerWord} first.` };
  else if (rowProblem) status = { tone: 'bad', text: 'Correct the amounts marked in red in the invoices table.' };
  else if (!amountsOk) status = { tone: 'bad', text: 'Type the cash and transfer amounts as numbers, like 25000 or 25000.50.' };
  else if (creditUsed > 0 && applied === 0) status = { tone: 'bad', text: 'A credit memo is used against an invoice: tick an invoice too. To pay the credit back instead, open the credit memo and choose Refund.' };
  else if (creditUsed > applied + 0.005) status = { tone: 'bad', text: `Credit used ${f2(creditUsed)} is more than the ${f2(applied)} ticked on invoices. Use less credit.` };
  else if (received <= 0 && creditUsed <= 0) status = { tone: 'note', text: `Type the cash or bank transfer amount ${def.verb}.` };
  else if (onAccount < -0.005) status = { tone: 'bad', text: `Applied ${f2(applied)} is more than the ${f2(received)} ${def.verb}${creditUsed ? ` plus ${f2(creditUsed)} credit` : ''}. Type a bigger amount, or apply less.` };
  else if (creditUsed > 0 && received <= 0 && onAccount <= 0.005) status = { tone: 'ok', text: `Balanced – the credit covers the invoice${applied > 0 ? '' : 's'}. No money changes hands.` };
  else if (applied === 0) status = { tone: 'note', text: `No invoice is ticked. The whole ${f2(received)} stays on account for ${partnerName}.` };
  else if (onAccount > 0.005) status = { tone: 'note', text: `${f2(onAccount)} is not applied to an invoice. It stays on account for ${partnerName}.` };
  else status = { tone: 'ok', text: 'Balanced – ready to add.' };
  const ready = !!bpCode && !rowProblem && amountsOk && (received > 0 || creditUsed > 0) && onAccount >= -0.005
    && (creditUsed === 0 || (applied > 0 && creditUsed <= applied + 0.005));

  const clearError = (field: FieldName) => { if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined })); };

  const pickPartner = (code: string) => {
    if (code === bpCode) return;
    wanted.current = null;
    setBpCode(code); setBranch(''); setTicks({}); setNotOpen(''); setFormError('');
    setErrors((e) => ({ ...e, bpCode: undefined, branch: undefined }));
  };

  const toggle = (v: OpenInvoice) => setTicks((old) => {
    const next = { ...old };
    if (next[keyOf(v)] !== undefined) delete next[keyOf(v)]; else next[keyOf(v)] = String(v.balance);
    return next;
  });
  const toggleAll = () => setTicks(allOn ? {} : Object.fromEntries(invoices.map((v) => [keyOf(v), ticks[keyOf(v)] ?? String(v.balance)])));

  const fillTransfer = () => { setTransfer(String(Math.max(0, Math.round((toCollect - (cashN ?? 0)) * 100) / 100))); clearError('amount'); };

  const [save, busy] = useAction(
    async () => {
      const res = await api.post<{ payment: PaymentDoc }>(`/payments/${kind}`, {
        bpCode,
        branch: branchValue,
        postingDate,
        cash: cashN ?? 0,
        transfer: transferN ?? 0,
        transferDate: (transferN ?? 0) > 0 ? (transferDate || postingDate) : undefined,
        reference: reference.trim() || undefined,
        cashAccount: cashValue || undefined,
        bankAccount: bankValue || undefined,
        applied: lines.filter((l) => l.on && l.amount > 0).map((l) => ({ docType: l.v.docType, docNum: l.v.docNum, amount: l.amount })),
        remarks: remarks.trim() || undefined,
      });
      toast.ok(`${def.label} ${res.payment.docNum} added.`);
      navigate(paymentView(kind, res.payment.docNum));
    },
    (e: ApiError) => {
      const field = e.details?.field as FieldName | undefined;
      if (field && SERVER_FIELDS.includes(field)) setErrors((old) => ({ ...old, [field]: e.message }));
      setFormError(e.message);
      if (field === 'reference') refBox.current?.focus();
      // an invoice may have been paid or cancelled meanwhile: read what is open again
      if (e.status === 400 && !field) open.reload();
    },
  );

  const add = () => {
    setFormError('');
    const found: Partial<Record<FieldName, string>> = {};
    if (!postingDate) found.postingDate = 'Choose the posting date.';
    if ((transferN ?? 0) > 0 && !reference.trim()) found.reference = 'Type the bank reference / UTR of the transfer.';
    setErrors(found);
    if (found.reference) refBox.current?.focus();
    if (Object.keys(found).length > 0 || !ready) return;
    void save();
  };

  const header = (
    <PageHeader
      title={def.label}
      crumbs={[{ label: 'Home', to: '/' }, { label: 'Banking' }, { label: def.plural, to: def.listPath }, { label: 'Add' }]}
      actions={<Link className="btn2" to={def.listPath}>Back to the list</Link>}
    />
  );

  if (!session.can(def.screen, 'Add')) {
    return <>{header}<NoAccess what={`adding ${def.plural.toLowerCase()}`} role={session.user.role} /></>;
  }

  return (
    <>
      {header}

      <section className="card" style={{ padding: '20px 24px', display: 'flex', flexWrap: 'wrap', gap: '16px 20px', alignItems: 'flex-start' }}>
        <Field label={def.partner} htmlFor="cu" error={errors.bpCode} style={{ flex: '2 1 280px', minWidth: 0 }}
          hint={open.data && open.data.partner.code === bpCode ? `Account balance ${f2(open.data.partner.balance)} · ${open.data.partner.branch}`
            : partners.data && partners.data.rows.length === 0 ? `No ${partnerWord}s yet. Add one under Master Data › Business Partners.` : undefined}>
          {partners.error && !partners.data
            ? <ErrorBox title={`Could not read the ${partnerWord}s.`} error={partners.error} onRetry={partners.reload} />
            : (
              <Picker id="cu" height={40} value={partner ? `${partner.code} – ${partner.name}` : bpCode} options={options} onPick={pickPartner}
                placeholder={partners.loading ? `Loading ${partnerWord}s…` : `Type a ${partnerWord} name or code`} disabled={busy || (partners.loading && !bpCode)} invalid={!!errors.bpCode} />
            )}
        </Field>
        <Field label="Branch" htmlFor="br" error={errors.branch} style={{ flex: '1 1 160px' }}>
          {lockedBranch ? <input id="br" className="in" value={lockedBranch} readOnly /> : (
            <select id="br" className="in" value={branchKnown ? branchValue : ''} disabled={busy || !bpCode} aria-invalid={errors.branch ? true : undefined}
              onChange={(e) => { setBranch(e.target.value); clearError('branch'); }}>
              {!branchKnown && <option value="">{bpCode ? 'Choose a branch' : '–'}</option>}
              {session.meta.branches.map((b) => <option key={b.code} value={b.name}>{b.name}</option>)}
            </select>
          )}
        </Field>
        <div style={{ flex: '1 1 200px' }}>
          <span className="lbl">No.</span>
          <div style={{ height: 40, display: 'flex', alignItems: 'center', fontSize: 14, color: 'var(--label)' }}>Given when the payment is added</div>
        </div>
        <Field label="Posting Date" htmlFor="pd" error={errors.postingDate} style={{ flex: '1 1 160px' }}>
          <input id="pd" className="in" type="date" value={postingDate} disabled={busy} aria-invalid={errors.postingDate ? true : undefined}
            onChange={(e) => { setPostingDate(e.target.value); clearError('postingDate'); }} />
        </Field>
      </section>

      {notOpen && (
        <Banner tone="warn">
          <b>{notOpen} is not open for payment.</b> It may be paid already, cancelled, still a draft, or belong to another {partnerWord}. Tick what this payment is for below.
        </Banner>
      )}

      <section className="card" style={{ overflow: 'hidden' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '14px 20px', borderBottom: '1px solid var(--line)' }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>{def.invoicesTitle}</h2>
          <span style={{ fontSize: 13, color: 'var(--muted)' }}>Tick to pay all of it, or type a smaller amount</span>
        </div>
        {!bpCode ? (
          <EmptyState title={`Choose the ${partnerWord}`} text={`The open invoices of the ${partnerWord} are listed here to tick.`} />
        ) : (
          <Async state={open} label="Loading the open invoices…" bare rows={3}>
            {(data) => (data.invoices.length === 0 ? (
              <EmptyState title="No open invoices" text={`${data.partner.name} has nothing open. Money you add now stays on account.`} />
            ) : (
              <TableBox>
                <table>
                  <thead>
                    <tr>
                      <th><input type="checkbox" checked={allOn} disabled={busy} onChange={toggleAll} aria-label="Tick every invoice" /></th>
                      <th>Invoice</th><th>{def.partner} ref.</th><th>Posting date</th><th>Due date</th>
                      <th className="r">Total</th><th className="r">Balance due</th><th className="r">{kind === 'incoming' ? 'Amount to apply' : 'Amount to pay'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map(({ v, on, text, problem }) => (
                      <tr key={keyOf(v)} style={v.credit ? { background: '#F0FDF4' } : undefined}>
                        <td><input type="checkbox" checked={on} disabled={busy} onChange={() => toggle(v)} aria-label={v.credit ? `Use the credit of ${v.label}` : `Pay ${v.label}`} /></td>
                        <td>
                          <DocLink docType={v.docType} docNum={v.docNum} style={{ fontWeight: 600 }}>{v.label}</DocLink>
                          {v.credit && <div style={{ fontSize: 12, color: '#166534', fontWeight: 600 }}>Credit – lowers what is due</div>}
                          {v.retreadNo && (
                            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                              {session.can('rt', 'View') ? <Link to={rtInvoice(v.retreadNo)} style={{ color: 'var(--muted)' }}>{v.retreadNo}</Link> : v.retreadNo}
                            </div>
                          )}
                        </td>
                        <td>{v.bpRef || '–'}</td>
                        <td>{fmtDate(v.postingDate)}</td>
                        <td>{v.credit ? '–' : <span style={v.overdue ? { color: 'var(--danger-ink)', fontWeight: 600 } : undefined}>{fmtDate(v.dueDate)}{v.overdue ? ' · Overdue' : ''}</span>}</td>
                        <td className="r">{v.credit ? `− ${f2(v.total)}` : f2(v.total)}</td>
                        <td className="r">{v.credit ? `− ${f2(v.balance)}` : f2(v.balance)}</td>
                        <td className="r">
                          <input className="in" inputMode="decimal" style={{ width: 140, height: 36, textAlign: 'right' }} value={text} disabled={!on || busy}
                            aria-label={v.credit ? `Credit to use from ${v.label}` : `Amount for ${v.label}`} aria-invalid={problem ? true : undefined}
                            onChange={(e) => setTicks((old) => ({ ...old, [keyOf(v)]: e.target.value }))} />
                          {problem && <div className="field-err" style={{ fontSize: 11, marginTop: 3 }}>{problem}</div>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ fontWeight: 700, background: 'var(--th-bg)' }}>
                      <td /><td colSpan={5}>Total{creditUsed > 0 ? ' (invoices less credit)' : ''}</td><td className="r">{f2(openTotal)}</td><td className="r">{f2(Math.round((applied - creditUsed) * 100) / 100)}</td>
                    </tr>
                  </tfoot>
                </table>
              </TableBox>
            ))}
          </Async>
        )}
      </section>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'flex-start' }}>
        <section className="card" style={{ flex: '2 1 480px', minWidth: 0, padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          <h2 style={{ margin: 0, fontSize: 16 }}>Means of payment</h2>
          {accounts.error && !accounts.data && <ErrorBox title="Could not read the cash and bank accounts." error={accounts.error} onRetry={accounts.reload} />}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
            <Field label="Cash – account" htmlFor="ca" style={{ flex: '1 1 200px' }}>
              <select id="ca" className="in" value={cashValue} disabled={busy || cashAccounts.length === 0} onChange={(e) => setCashAccount(e.target.value)}>
                {cashAccounts.length === 0 && <option value="">{accounts.loading ? 'Loading…' : 'The usual cash account'}</option>}
                {cashAccounts.map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}
              </select>
            </Field>
            <Field label="Cash amount" htmlFor="cm" error={cashN === null ? 'Type a number' : errors.amount} style={{ flex: '1 1 140px' }}>
              <input id="cm" className="in" inputMode="decimal" style={{ textAlign: 'right' }} placeholder="0" value={cash} disabled={busy}
                aria-invalid={cashN === null || errors.amount ? true : undefined}
                onChange={(e) => { setCash(e.target.value); clearError('amount'); }} />
            </Field>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
            <Field label="Bank transfer – account" htmlFor="ba" style={{ flex: '1 1 200px' }}>
              <select id="ba" className="in" value={bankValue} disabled={busy || bankAccounts.length === 0} onChange={(e) => setBankAccount(e.target.value)}>
                {bankAccounts.length === 0 && <option value="">{accounts.loading ? 'Loading…' : 'The usual bank account'}</option>}
                {bankAccounts.map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}
              </select>
            </Field>
            <Field label="Transfer date" htmlFor="td" style={{ flex: '1 1 140px' }}>
              <input id="td" className="in" type="date" value={transferDate || postingDate} disabled={busy} onChange={(e) => setTransferDate(e.target.value)} />
            </Field>
            <Field label="Reference / UTR" htmlFor="ref" error={errors.reference} hint={(transferN ?? 0) > 0 ? 'Needed for a bank transfer' : undefined} style={{ flex: '1 1 160px' }}>
              <input id="ref" ref={refBox} className="in" value={reference} maxLength={60} disabled={busy} aria-invalid={errors.reference ? true : undefined}
                onChange={(e) => { setReference(e.target.value); clearError('reference'); }} />
            </Field>
            <Field label="Transfer amount" htmlFor="tm" error={transferN === null ? 'Type a number' : undefined} style={{ flex: '1 1 140px' }}>
              <input id="tm" className="in" inputMode="decimal" style={{ textAlign: 'right' }} placeholder="0" value={transfer} disabled={busy}
                aria-invalid={transferN === null || errors.amount ? true : undefined}
                onChange={(e) => { setTransfer(e.target.value); clearError('amount'); }} />
            </Field>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <button type="button" className="btn2" disabled={busy || toCollect <= 0 || cashN === null} onClick={fillTransfer}>{verbTitle(kind)} = Applied</button>
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>Sets the transfer amount to what is ticked, less any credit used and the cash.</span>
          </div>
          <Field label="Remarks" htmlFor="rm">
            <textarea id="rm" className="in" style={{ height: 64, resize: 'vertical' }} value={remarks} maxLength={500} disabled={busy} onChange={(e) => setRemarks(e.target.value)} />
          </Field>
        </section>

        <section className="card" aria-label="Summary" style={{ flex: '1 1 320px', padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 10, fontSize: 14 }}>
          <div style={sumRow}><span style={{ color: 'var(--label)' }}>{verbTitle(kind)} (cash + transfer)</span><b className="r">{f2(received)}</b></div>
          <div style={sumRow}><span style={{ color: 'var(--label)' }}>Applied to invoices</span><b className="r">{f2(applied)}</b></div>
          {creditUsed > 0 && <div style={sumRow}><span style={{ color: 'var(--label)' }}>Credit memos used</span><b className="r" style={{ color: '#166534' }}>− {f2(creditUsed)}</b></div>}
          {creditUsed > 0 && <div style={sumRow}><span style={{ color: 'var(--label)' }}>Still to {kind === 'incoming' ? 'receive' : 'pay'}</span><b className="r">{f2(toCollect)}</b></div>}
          <div style={sumRow}><span style={{ color: 'var(--label)' }}>On account</span><b className="r">{f2(Math.max(0, onAccount))}</b></div>
          <div role="status" style={{ borderRadius: 8, padding: '10px 12px', fontSize: 13, fontWeight: 600, lineHeight: 1.45,
            ...(status.tone === 'ok' ? { background: 'var(--accent-soft)', color: '#14532D' } : status.tone === 'bad' ? { background: '#FEF2F2', color: 'var(--danger-ink)' } : { background: 'var(--line-soft)', color: 'var(--text-2)' }) }}>
            {status.text}
          </div>
          {formError && <ErrorBox title="Not added." error={formError} />}
          <button type="button" className="btn" style={{ justifyContent: 'center' }} disabled={busy || !ready} onClick={add}>
            {busy ? 'Adding…' : 'Add payment'}
          </button>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>
            After adding, invoices paid in full and credit memos used up close, and the {partnerWord}'s balance drops by the amount {def.verb}.
          </div>
        </section>
      </div>
    </>
  );
}
