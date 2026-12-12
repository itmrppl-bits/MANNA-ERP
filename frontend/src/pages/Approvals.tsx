import { useRef, useState, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { api, type ApiError } from '../api';
import { DocLink } from '../components/banking-live';
import { Async, Banner, EmptyState, ErrorBox, PageHeader, Tag, useToast, type TagTone } from '../components/ui';
import { DOCS, docView, invDocView } from '../docs';
import { fmtDateTime, inr } from '../format';
import { useAction, useApi } from '../hooks';
import { useSession } from '../session';

type ApprovalStatus = 'pending' | 'approved' | 'rejected';

interface ApprovalRow {
  id: string; kind: string; inventory?: boolean; doc: string; docType: string; docNum: number; customer: string; amount: number;
  template: string; by: string; byRole: string; when: string; mine: boolean; status: ApprovalStatus;
  why?: string; reason?: string; remark?: string; decidedBy?: string; decidedAt?: string; branch: string;
}

interface ApprovalsResponse { rows: ApprovalRow[]; canApprove: boolean }

type Which = 'waiting' | 'approved' | 'rejected' | 'mine';

const STATUS: Record<ApprovalStatus, { label: string; tone: TagTone }> = {
  pending: { label: 'Waiting', tone: 'amber' },
  approved: { label: 'Approved', tone: 'green' },
  rejected: { label: 'Rejected', tone: 'red' },
};

/** The rule that stopped the document, in plain words. */
const RULES: Record<string, string> = {
  'SO-CrAmt_Exceed': 'Over the credit limit',
  'SO-CrDays_Exceed': 'Approval asked for',
  'Negative GP': 'Selling below cost',
};
const ruleName = (template: string) => RULES[template] ?? template;

const inTab = (r: ApprovalRow, tab: Which) => (tab === 'mine' ? r.mine : tab === 'waiting' ? r.status === 'pending' : r.status === tab);

const EMPTY: Record<Which, { title: string; text: string }> = {
  waiting: { title: 'Nothing is waiting', text: 'New requests appear here when an order or invoice breaks an approval rule.' },
  approved: { title: 'Nothing approved yet', text: 'Requests that were approved are listed here.' },
  rejected: { title: 'Nothing rejected', text: 'Requests that were rejected are listed here with the reason.' },
  mine: { title: 'You have no requests', text: 'A request is made for you when a document you add needs approval.' },
};

export default function Approvals() {
  const session = useSession();
  const toast = useToast();
  const list = useApi<ApprovalsResponse>('/approvals');
  const [tab, setTab] = useState<Which>('waiting');
  const [sel, setSel] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [remark, setRemark] = useState('');
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState('');
  const [error, setError] = useState('');
  const reasonBox = useRef<HTMLTextAreaElement>(null);

  const rows = list.data?.rows ?? [];
  const mayApprove = !!list.data?.canApprove && session.can('appr', 'Approve');
  const showMine = tab === 'mine' || (!!list.data && (!mayApprove || rows.some((r) => r.mine)));
  const tabs: [Which, string][] = [['waiting', 'Waiting'], ['approved', 'Approved'], ['rejected', 'Rejected'], ...(showMine ? [['mine', 'My requests'] as [Which, string]] : [])];
  const shown = rows.filter((r) => inTab(r, tab));
  const current = shown.find((r) => r.id === sel) ?? shown[0];

  const resetForm = () => { setRejecting(false); setRemark(''); setReason(''); setReasonError(''); setError(''); };
  const pick = (id: string) => { setSel(id); resetForm(); };
  const pickTab = (id: Which) => { setTab(id); setSel(null); resetForm(); };

  const [decide, busy] = useAction(
    async (row: ApprovalRow, decision: 'approve' | 'reject', text: string) => {
      await api.post(`/approvals/${row.id}/${decision}`, { text });
      toast.ok(decision === 'approve' ? `${row.doc} approved. It is open now.` : `${row.doc} rejected. ${row.by} can see the reason.`);
      resetForm();
      session.refreshApprovals();
      list.reload();
    },
    (e: ApiError) => {
      if (e.details?.field === 'reason') {
        setRejecting(true);
        setReasonError(e.message);
        reasonBox.current?.focus();
        return;
      }
      setError(e.message);
      // someone else may have decided it meanwhile: read the list again
      if (e.status === 400 || e.status === 404) { session.refreshApprovals(); list.reload(); }
    },
  );

  const confirmReject = (row: ApprovalRow) => {
    if (!reason.trim()) {
      setReasonError('Type a reason so the requester knows what to fix.');
      reasonBox.current?.focus();
      return;
    }
    setError('');
    void decide(row, 'reject', reason.trim());
  };

  return (
    <>
      <PageHeader
        title="Approval Requests"
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Main' }, { label: 'Approval Requests' }]}
        actions={(
          <div role="tablist" aria-label="Which requests" style={{ display: 'flex', flexWrap: 'wrap', gap: 4, background: '#fff', border: '1px solid var(--line)', borderRadius: 10, padding: 4 }}>
            {tabs.map(([id, label]) => {
              const on = tab === id;
              return (
                <button key={id} type="button" role="tab" aria-selected={on} onClick={() => pickTab(id)}
                  style={{ height: 34, padding: '0 14px', border: 0, borderRadius: 7, font: 'inherit', fontSize: 13, fontWeight: 600, cursor: 'pointer',
                    ...(on ? { background: 'var(--accent)', color: 'var(--on-accent)' } : { background: 'transparent', color: 'var(--text-2)' }) }}>
                  {label}{list.data && <> <span style={{ opacity: 0.75 }}>{rows.filter((r) => inTab(r, id)).length}</span></>}
                </button>
              );
            })}
          </div>
        )}
      />

      {error && <ErrorBox title="Not done." error={error} />}

      <Async state={list} label="Loading approval requests…" rows={4}>
        {() => (shown.length === 0 ? (
          <section className="card">
            <EmptyState
              title={EMPTY[tab].title}
              text={<>{EMPTY[tab].text}{session.branch !== 'All branches' && <> Only requests of {session.branch} are shown.</>}</>}
              action={tab !== 'waiting' && rows.some((r) => r.status === 'pending') ? <button type="button" className="btn2" onClick={() => pickTab('waiting')}>Show waiting</button> : undefined}
            />
          </section>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 22, alignItems: 'flex-start' }}>
            <section className="card" aria-label="Requests" style={{ flex: '1 1 380px', minWidth: 0, overflow: 'hidden', maxHeight: 720, overflowY: 'auto' }}>
              {shown.map((r) => {
                const on = r.id === current?.id;
                return (
                  <button key={r.id} type="button" onClick={() => pick(r.id)} aria-current={on ? 'true' : undefined}
                    style={{ display: 'block', width: '100%', textAlign: 'left', border: 0, borderBottom: '1px solid var(--line-soft)', padding: '14px 18px', font: 'inherit', cursor: 'pointer',
                      ...(on ? { background: 'var(--accent-soft)', boxShadow: 'inset 0 0 0 1px var(--accent-soft-edge)' } : { background: '#fff' }) }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}>
                      <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--ink)' }}>{r.doc}</span>
                      <Tag tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Tag>
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--text-2)', marginTop: 4 }}>{r.customer} · {inr(r.amount)}</div>
                    <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>{ruleName(r.template)} · {r.by}{r.mine ? ' (you)' : ''} · {fmtDateTime(r.when)}</div>
                  </button>
                );
              })}
            </section>

            {current && (
              <Detail
                key={current.id}
                row={current}
                mayApprove={mayApprove}
                busy={busy || list.refreshing}
                rejecting={rejecting}
                remark={remark}
                reason={reason}
                reasonError={reasonError}
                reasonBox={reasonBox}
                onRemark={setRemark}
                onReason={(v) => { setReason(v); setReasonError(''); }}
                onApprove={() => { setError(''); void decide(current, 'approve', remark.trim()); }}
                onStartReject={() => { setRejecting(true); setError(''); }}
                onBack={() => { setRejecting(false); setReasonError(''); }}
                onConfirmReject={() => confirmReject(current)}
              />
            )}
          </div>
        ))}
      </Async>
    </>
  );
}

function Detail({ row, mayApprove, busy, rejecting, remark, reason, reasonError, reasonBox, onRemark, onReason, onApprove, onStartReject, onBack, onConfirmReject }: {
  row: ApprovalRow; mayApprove: boolean; busy: boolean; rejecting: boolean; remark: string; reason: string; reasonError: string;
  reasonBox: RefObject<HTMLTextAreaElement>;
  onRemark: (v: string) => void; onReason: (v: string) => void;
  onApprove: () => void; onStartReject: () => void; onBack: () => void; onConfirmReject: () => void;
}) {
  const session = useSession();
  const def = DOCS.find((d) => d.type === row.docType);
  const partnerWord = def?.side === 'purchase' ? 'Vendor' : 'Customer';
  const mayOpen = !!def && session.can(def.screen, 'View');
  const st = STATUS[row.status];

  return (
    <section className="card" aria-label={`Request for ${row.doc}`} style={{ flex: '2 1 520px', minWidth: 0, padding: '22px 26px', display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
        <div>
          <div style={{ fontSize: 13, color: 'var(--muted)' }}>{row.kind} · {row.branch}</div>
          <h2 style={{ margin: '2px 0 0', fontSize: 22 }}><DocLink docType={row.docType} docNum={row.docNum}>{row.doc}</DocLink></h2>
        </div>
        <Tag tone={st.tone} style={{ fontSize: 13, padding: '5px 12px' }}>{st.label}</Tag>
      </div>

      <div style={{ background: '#FEF9C3', border: '1px solid #FDE047', borderRadius: 10, padding: '12px 16px', fontSize: 14, color: '#713F12', lineHeight: 1.5 }}>
        <b>Why it needs approval:</b> {row.why || ruleName(row.template)}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: '12px 24px', fontSize: 14 }}>
        <div><div className="lbl">{partnerWord}</div>{row.customer}</div>
        <div><div className="lbl">Total</div><b>{inr(row.amount)}</b></div>
        <div><div className="lbl">Asked by</div>{row.by}{row.mine ? ' (you)' : ''} · {row.byRole}</div>
        <div><div className="lbl">When</div>{fmtDateTime(row.when)}</div>
      </div>

      {row.status === 'pending' && mayApprove && !rejecting && (
        <>
          <div>
            <label className="lbl" htmlFor="rem">Remark (optional)</label>
            <textarea id="rem" className="in" style={{ height: 64, padding: '10px 12px', resize: 'vertical' }} placeholder="e.g. Customer paid ₹2 lakh yesterday"
              value={remark} maxLength={500} disabled={busy} onChange={(e) => onRemark(e.target.value)} />
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button type="button" className="btn" disabled={busy} onClick={onApprove}>{busy ? 'Approving…' : 'Approve'}</button>
            <button type="button" className="btn2" disabled={busy} onClick={onStartReject} style={{ color: 'var(--danger-ink)', borderColor: '#FCA5A5' }}>Reject</button>
            {mayOpen && <Link className="btn2" to={row.inventory ? invDocView(row.docType, row.docNum) : docView(row.docType, row.docNum)}>Open the draft</Link>}
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>Approving adds the document straight away: stock and the posting period are checked again first.</div>
        </>
      )}

      {row.status === 'pending' && mayApprove && rejecting && (
        <>
          <div>
            <label className="lbl" htmlFor="rsn">Reason for rejecting (required)</label>
            <textarea id="rsn" ref={reasonBox} className="in" style={{ height: 72, padding: '10px 12px', resize: 'vertical' }} autoFocus
              value={reason} maxLength={500} disabled={busy} aria-invalid={reasonError ? true : undefined} aria-describedby={reasonError ? 'rsn-err' : undefined}
              onChange={(e) => onReason(e.target.value)} />
            {reasonError && <div id="rsn-err" className="field-err" style={{ fontSize: 13, marginTop: 6 }}>{reasonError}</div>}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button type="button" className="btn2" disabled={busy} onClick={onConfirmReject} style={{ background: '#B91C1C', color: '#fff', borderColor: '#B91C1C' }}>{busy ? 'Rejecting…' : 'Confirm reject'}</button>
            <button type="button" className="btn2" disabled={busy} onClick={onBack}>Back</button>
          </div>
        </>
      )}

      {row.status === 'pending' && !mayApprove && (
        <>
          <Banner tone="note">
            {row.mine ? 'Your request is waiting for an approver. You will see the answer here.' : 'This request is waiting for an approver. Your role cannot approve or reject it.'}
          </Banner>
          {mayOpen && <div><Link className="btn2" to={row.inventory ? invDocView(row.docType, row.docNum) : docView(row.docType, row.docNum)}>Open the draft</Link></div>}
        </>
      )}

      {row.status === 'approved' && (
        <>
          <div style={{ background: '#E4F5E9', border: '1px solid #C6E9D1', borderRadius: 10, padding: '14px 16px', fontSize: 14, color: '#14532D', lineHeight: 1.5 }}>
            <b>Approved</b>{row.decidedBy ? ` by ${row.decidedBy}` : ''}{row.decidedAt ? ` on ${fmtDateTime(row.decidedAt)}` : ''}. The document was added when it was approved.
            {row.remark && <div style={{ marginTop: 6 }}><b>Remark:</b> {row.remark}</div>}
          </div>
          {mayOpen && <div><Link className="btn" to={row.inventory ? invDocView(row.docType, row.docNum) : docView(row.docType, row.docNum)}>Open {row.doc}</Link></div>}
        </>
      )}

      {row.status === 'rejected' && (
        <>
          <div style={{ background: '#FEF2F2', border: '1px solid #FECACA', borderRadius: 10, padding: '14px 16px', fontSize: 14, color: 'var(--danger-ink)', lineHeight: 1.5 }}>
            <b>Rejected</b>{row.decidedBy ? ` by ${row.decidedBy}` : ''}{row.decidedAt ? ` on ${fmtDateTime(row.decidedAt)}` : ''}.
            <div style={{ marginTop: 6 }}><b>Reason:</b> {row.reason || 'No reason was written.'}</div>
          </div>
          {mayOpen && <div><Link className="btn2" to={row.inventory ? invDocView(row.docType, row.docNum) : docView(row.docType, row.docNum)}>Open the draft</Link></div>}
        </>
      )}
    </section>
  );
}
