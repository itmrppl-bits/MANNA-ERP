import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, type ApiError } from '../api';
import { DocLink, PAY_KIND, PrintHead, docLabelOf, meansText, verbTitle, type MoneyAccount, type PayKind, type PaymentDoc } from '../components/banking-live';
import { Async, Banner, ConfirmBar, EmptyState, ErrorBox, FieldGrid, PageHeader, StatusTag, TableBox, fieldLabel, useToast } from '../components/ui';
import { fmtDate, fmtDateTime, inr } from '../format';
import { useAction, useApi } from '../hooks';
import { businessPartner, journalEntry } from '../paths';
import { useSession } from '../session';

interface PaymentResponse { payment: PaymentDoc; journal: number[] }

const f2 = (n: number) => inr(n, 2);

/** One payment: what was received or paid, which invoices it settled, and its journal entry. */
export default function PaymentView({ kind }: { kind: PayKind }) {
  const def = PAY_KIND[kind];
  const session = useSession();
  const toast = useToast();
  const { docNum = '' } = useParams();
  const view = useApi<PaymentResponse>(`/payments/${kind}/${encodeURIComponent(docNum)}`);
  const accounts = useApi<{ rows: MoneyAccount[] }>('/lookup/money-accounts');
  const [asking, setAsking] = useState(false);
  const [cancelError, setCancelError] = useState('');

  const p = view.data?.payment;
  const partnerWord = def.partner.toLowerCase();
  const mayCancel = session.can(def.screen, 'Cancel') && p?.status === 'posted';
  const accountName = (code?: string) => {
    if (!code) return '';
    const a = accounts.data?.rows.find((x) => x.code === code);
    return a ? `${a.name} (${code})` : `Account ${code}`;
  };

  const [cancel, busy] = useAction(
    async () => {
      const res = await api.post<{ payment: PaymentDoc }>(`/payments/${kind}/${encodeURIComponent(docNum)}/cancel`);
      const n = res.payment.applied.length;
      toast.ok(`${def.label} ${res.payment.docNum} cancelled.${n ? ` The invoice${n > 1 ? 's' : ''} it paid ${n > 1 ? 'are' : 'is'} due again.` : ''}`);
      setAsking(false);
      view.reload();
    },
    (e: ApiError) => {
      setCancelError(e.message);
      // it may have been cancelled from another screen meanwhile
      if (e.status === 400 || e.status === 404) view.reload();
    },
  );

  const crumbs = [{ label: 'Home', to: '/' }, { label: 'Banking' }, { label: def.plural, to: def.listPath }, { label: docNum }];

  if (view.error?.status === 404 && !view.data) {
    return (
      <>
        <PageHeader title={def.label} crumbs={crumbs} />
        <section className="card">
          <EmptyState title={`${def.label} ${docNum} was not found`} text="Check the number, or pick the payment from the list."
            action={<Link className="btn" to={def.listPath}>Open {def.plural}</Link>} />
        </section>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title={`${def.label} ${docNum}`}
        tag={p ? <StatusTag k={p.status} /> : undefined}
        crumbs={crumbs}
        actions={<>
          <button className="btn2" type="button" disabled={!p} onClick={() => window.print()}>Print</button>
          {mayCancel && <button className="btn2" type="button" style={{ color: 'var(--danger-ink)', borderColor: '#FCA5A5' }} disabled={asking || view.refreshing} onClick={() => { setCancelError(''); setAsking(true); }}>Cancel payment</button>}
          {session.can(def.screen, 'Add') && <Link className="btn" to={def.addPath}>+ Add {def.label}</Link>}
        </>}
      />

      {asking && p && p.status === 'posted' && (
        <ConfirmBar
          title={`Cancel ${def.label} ${p.docNum}?`}
          text={p.applied.length
            ? `The invoice${p.applied.length > 1 ? 's' : ''} it paid (${p.applied.map((a) => a.docNum).join(', ')}) ${p.applied.length > 1 ? 'become' : 'becomes'} due again, the ${partnerWord}'s balance goes back up by ${f2(p.amount)}, and the journal entry is reversed with today's date.`
            : `The ${partnerWord}'s balance goes back up by ${f2(p.amount)} and the journal entry is reversed with today's date.`}
          yes="Yes, cancel payment" busy={busy} danger
          onYes={() => { setCancelError(''); void cancel(); }}
          onNo={() => { setAsking(false); setCancelError(''); }}
        />
      )}
      {cancelError && <ErrorBox title="Not cancelled." error={cancelError} />}

      <Async state={view} label={`Loading ${def.label.toLowerCase()} ${docNum}…`} rows={4}>
        {({ payment: pay, journal }) => {
          const appliedTotal = pay.applied.reduce((t, a) => t + a.amount, 0);
          return (
            <>
              {pay.status === 'cancelled' && (
                <Banner tone="note"><b>This payment is cancelled.</b> It no longer counts: the invoices below are due again and the journal entry was reversed.</Banner>
              )}

              <section className="card" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 18 }}>
                <PrintHead title={`${def.label} ${pay.docNum}`} sub={`${fmtDate(pay.postingDate)}${pay.status === 'cancelled' ? ' · Cancelled' : ''}`} />
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '20px 48px' }}>
                  <FieldGrid style={{ flex: '1 1 400px', gridTemplateColumns: '160px minmax(0,1fr)', gap: '12px 14px' }}>
                    <span style={fieldLabel}>{def.partner}</span>
                    <span>
                      <b>{session.can('cust', 'View') ? <Link to={businessPartner(pay.bpCode)}>{pay.bpCode} – {pay.bpName}</Link> : `${pay.bpCode} – ${pay.bpName}`}</b>
                    </span>
                    <span style={fieldLabel}>Branch</span><span>{pay.branch}</span>
                    <span style={fieldLabel}>Means</span><span>{meansText({ cash: pay.cash, transfer: pay.transfer })}</span>
                    {pay.cash > 0 && <><span style={fieldLabel}>Cash</span><span><b>{f2(pay.cash)}</b>{pay.cashAccount ? ` · ${accountName(pay.cashAccount)}` : ''}</span></>}
                    {pay.transfer > 0 && <><span style={fieldLabel}>Bank transfer</span><span><b>{f2(pay.transfer)}</b>{pay.bankAccount ? ` · ${accountName(pay.bankAccount)}` : ''}</span></>}
                    {pay.remarks && <><span style={{ ...fieldLabel, alignSelf: 'start' }}>Remarks</span><span style={{ whiteSpace: 'pre-wrap' }}>{pay.remarks}</span></>}
                  </FieldGrid>
                  <FieldGrid style={{ flex: '1 1 400px', gridTemplateColumns: '160px minmax(0,1fr)', gap: '12px 14px', alignContent: 'start' }}>
                    <span style={fieldLabel}>No.</span><span>{pay.docNum}</span>
                    <span style={fieldLabel}>Posting Date</span><span>{fmtDate(pay.postingDate)}</span>
                    {pay.transfer > 0 && <><span style={fieldLabel}>Reference / UTR</span><span>{pay.reference || '–'}</span></>}
                    {pay.transfer > 0 && <><span style={fieldLabel}>Transfer date</span><span>{fmtDate(pay.transferDate)}</span></>}
                    <span style={fieldLabel}>Added by</span><span>{pay.createdBy || '–'}{pay.createdAt ? ` · ${fmtDateTime(pay.createdAt)}` : ''}</span>
                    <span style={fieldLabel}>Journal entry</span>
                    <span>
                      {journal.length === 0 ? '–' : journal.map((n, i) => (
                        <span key={n}>
                          {i > 0 && ', '}
                          {session.can('fin', 'View') ? <Link to={journalEntry(n)} style={{ fontWeight: 600 }}>{n}</Link> : n}
                        </span>
                      ))}
                      {journal.length > 1 && <span style={{ color: 'var(--muted)', fontSize: 12 }}> · the entry and its reversal</span>}
                    </span>
                  </FieldGrid>
                </div>
              </section>

              <section className="card" style={{ overflow: 'hidden' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '14px 20px', borderBottom: '1px solid var(--line)' }}>
                  <h2 style={{ margin: 0, fontSize: 16 }}>Applied to</h2>
                  <span style={{ fontSize: 13, color: 'var(--muted)' }}>{pay.applied.length ? `${pay.applied.length} invoice${pay.applied.length > 1 ? 's' : ''}` : 'No invoice'}</span>
                </div>
                {pay.applied.length === 0 ? (
                  <EmptyState title="Not applied to an invoice" text={`The whole ${f2(pay.amount)} is on account for ${pay.bpName}.`} />
                ) : (
                  <TableBox>
                    <table>
                      <thead><tr><th>Invoice</th><th className="r">{kind === 'incoming' ? 'Amount applied' : 'Amount paid'}</th></tr></thead>
                      <tbody>
                        {pay.applied.map((a) => (
                          <tr key={`${a.docType}-${a.docNum}`}>
                            <td><DocLink docType={a.docType} docNum={a.docNum} style={{ fontWeight: 600 }}>{docLabelOf(a.docType, a.docNum)}</DocLink></td>
                            <td className="r">{f2(a.amount)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </TableBox>
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '16px 20px' }}>
                  <div style={{ flex: '0 1 340px', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 14 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><span style={{ color: 'var(--label)' }}>Applied to invoices</span><b className="r">{f2(appliedTotal)}</b></div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><span style={{ color: 'var(--label)' }}>On account</span><b className="r">{f2(pay.onAccount)}</b></div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, borderTop: '1px solid var(--line)', paddingTop: 8, fontSize: 16 }}>
                      <span style={{ fontWeight: 700 }}>{verbTitle(kind)}</span>
                      <b className="r" style={pay.status === 'cancelled' ? { textDecoration: 'line-through', color: 'var(--muted)' } : undefined}>{f2(pay.amount)}</b>
                    </div>
                  </div>
                </div>
              </section>
            </>
          );
        }}
      </Async>
    </>
  );
}
