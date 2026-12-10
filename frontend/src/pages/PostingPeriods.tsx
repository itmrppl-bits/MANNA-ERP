import { useState } from 'react';
import { api, ApiError } from '../api';
import { Async, EmptyState, ErrorBox, Field, PageHeader, TableBox, Tag, useToast } from '../components/ui';
import { CardHead, PERIOD_TONE, type PostingPeriod, type PostingPeriodsResponse } from '../components/master-live';
import { fmtDate } from '../format';
import { useAction, useApi } from '../hooks';
import { useSession } from '../session';

const CRUMBS = [{ label: 'Home', to: '/' }, { label: 'Financials' }, { label: 'Posting Periods' }];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Apr 2027" for 2027-04-01 */
const monthLabel = (ymd: string) => `${MONTHS[Number(ymd.slice(5, 7)) - 1] ?? ''} ${ymd.slice(0, 4)}`;
/** Last day of the month of a yyyy-mm-dd date. */
const monthEnd = (ymd: string) => new Date(Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)), 0)).toISOString().slice(0, 10);
const yearOf = (p: PostingPeriod) => p.fiscalYear || 'No fiscal year';

interface Edit { id: string; status: string; note: string }

function AddPeriod({ onAdded, onCancel }: { onAdded: (p: PostingPeriod) => void; onCancel: () => void }) {
  const toast = useToast();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<ApiError | null>(null);

  const suggested = from && to ? (from.slice(0, 7) === to.slice(0, 7) ? monthLabel(from) : `${monthLabel(from)} … ${monthLabel(to)}`) : '';
  const backwards = !!from && !!to && to < from;
  const ready = !!from && !!to && !backwards;

  const [add, busy] = useAction(async () => {
    setError(null);
    const res = await api.post<{ period: PostingPeriod }>('/posting-periods', { from, to, period: name.trim() || suggested, note: note.trim() });
    toast.ok(`Posting period ${res.period.period} added. It is unlocked.`);
    onAdded(res.period);
  }, setError);

  return (
    <section className="card no-print" aria-label="Add a posting period" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <h2 style={{ margin: 0, fontSize: 16 }}>Add a posting period</h2>
      {error && <ErrorBox title="Could not add the period." error={error} />}
      <form onSubmit={(e) => { e.preventDefault(); if (ready) void add(); }} style={{ display: 'flex', flexWrap: 'wrap', gap: '14px 20px', alignItems: 'flex-start' }}>
        <Field label="From" htmlFor="pp-from" style={{ flex: '1 1 160px' }}>
          <input id="pp-from" className="in" type="date" value={from} max={to || undefined}
            onChange={(e) => { const v = e.target.value; setFrom(v); if (v && !to) setTo(monthEnd(v)); }} />
        </Field>
        <Field label="To" htmlFor="pp-to" error={backwards ? 'To cannot be before From' : undefined} style={{ flex: '1 1 160px' }}>
          <input id="pp-to" className="in" type="date" value={to} min={from || undefined} aria-invalid={backwards ? true : undefined} onChange={(e) => setTo(e.target.value)} />
        </Field>
        <Field label="Name" htmlFor="pp-name" hint="Leave empty to use the name shown." style={{ flex: '1 1 200px' }}>
          <input id="pp-name" className="in" value={name} maxLength={40} placeholder={suggested || 'Like Apr 2027'} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Note" htmlFor="pp-note" style={{ flex: '2 1 260px' }}>
          <input id="pp-note" className="in" value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <div style={{ display: 'flex', gap: 10, marginTop: 20 }}>
          <button type="submit" className="btn" disabled={busy || !ready}>{busy ? 'Adding…' : 'Add period'}</button>
          <button type="button" className="btn2" disabled={busy} onClick={onCancel}>Cancel</button>
        </div>
      </form>
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>The dates must not overlap a period that is already there. A new period starts unlocked.</div>
    </section>
  );
}

/** Posting periods: which dates still accept new documents. */
export default function PostingPeriods() {
  const session = useSession();
  const toast = useToast();
  const canManage = session.can('fin', 'Manage');
  const list = useApi<PostingPeriodsResponse>('/posting-periods');
  const [pickedYear, setPickedYear] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [editError, setEditError] = useState<ApiError | null>(null);

  const [save, saving] = useAction(async (p: PostingPeriod, e: Edit) => {
    setEditError(null);
    const body: { status?: string; note?: string } = {};
    if (e.status !== p.status) body.status = e.status;
    if (e.note.trim() !== (p.note ?? '')) body.note = e.note.trim();
    if (Object.keys(body).length === 0) { setEdit(null); return; }
    const res = await api.put<{ period: PostingPeriod }>(`/posting-periods/${p._id}`, body);
    toast.ok(body.status ? `Posting period ${res.period.period} is now ${res.period.status.toLowerCase()}.` : `Note saved for ${res.period.period}.`);
    setEdit(null);
    list.reload();
  }, setEditError);

  const startEdit = (p: PostingPeriod) => { setEditError(null); setEdit({ id: p._id, status: p.status, note: p.note ?? '' }); };
  const columns = canManage ? 6 : 5;

  return (
    <>
      <PageHeader
        title="Posting Periods"
        crumbs={CRUMBS}
        actions={canManage && !adding ? <button className="btn" type="button" onClick={() => setAdding(true)}>+ Add period</button> : undefined}
      />

      {canManage && adding && (
        <AddPeriod onCancel={() => setAdding(false)}
          onAdded={(p) => { setAdding(false); setPickedYear(yearOf(p)); list.reload(); }} />
      )}

      <Async state={list} label="Loading posting periods…" rows={6}>
        {(data) => {
          const years = [...new Set(data.rows.map(yearOf))];
          const year = pickedYear && years.includes(pickedYear) ? pickedYear : years.includes(data.fiscalYear) ? data.fiscalYear : years[0] ?? '';
          const rows = data.rows.filter((p) => yearOf(p) === year);
          return (
            <section className="card" style={{ overflow: 'hidden' }}>
              <CardHead title={year || 'Posting periods'} note="Only unlocked periods accept new documents">
                {years.length > 1 && (
                  <select className="in no-print" style={{ width: 150, height: 36 }} aria-label="Fiscal year" value={year} onChange={(e) => { setEdit(null); setPickedYear(e.target.value); }}>
                    {years.map((y) => <option key={y} value={y}>{y}</option>)}
                  </select>
                )}
              </CardHead>
              {data.rows.length === 0 ? (
                <EmptyState title="No posting periods yet"
                  text="Until the first period is added, documents can be posted on any date."
                  action={canManage && !adding ? <button type="button" className="btn" onClick={() => setAdding(true)}>+ Add period</button> : undefined} />
              ) : (
                <>
                  <TableBox>
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">Period</th><th scope="col">From</th><th scope="col">To</th><th scope="col">Status</th><th scope="col">Note</th>
                          {canManage && <th scope="col" className="no-print" aria-label="Change" />}
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((p) => {
                          const e = edit && edit.id === p._id ? edit : null;
                          const closing = !!e && e.status === 'Closed' && p.status !== 'Closed';
                          return [
                            <tr key={p._id} style={e ? { background: 'var(--th-bg)' } : undefined}>
                              <td><b>{p.period}</b></td>
                              <td>{fmtDate(p.from)}</td>
                              <td>{fmtDate(p.to)}</td>
                              <td>
                                {e && p.status !== 'Closed' ? (
                                  <select className="in" style={{ height: 34, width: 200 }} aria-label={`Status of ${p.period}`} value={e.status} disabled={saving}
                                    onChange={(ev) => setEdit({ ...e, status: ev.target.value })}>
                                    {data.statuses.map((s) => <option key={s} value={s}>{s}</option>)}
                                  </select>
                                ) : <Tag tone={PERIOD_TONE[p.status] ?? 'gray'}>{p.status}</Tag>}
                              </td>
                              <td style={{ whiteSpace: 'normal' }}>
                                {e ? (
                                  <input className="in" style={{ height: 34, minWidth: 220 }} aria-label={`Note for ${p.period}`} value={e.note} maxLength={120} disabled={saving}
                                    onChange={(ev) => setEdit({ ...e, note: ev.target.value })} />
                                ) : <>{p.current && <b>Current</b>}{p.current && p.note ? ' · ' : ''}{p.note}</>}
                              </td>
                              {canManage && (
                                <td className="no-print" style={{ textAlign: 'right' }}>
                                  {e ? (
                                    <span style={{ display: 'inline-flex', gap: 8 }}>
                                      <button type="button" className="btn" style={{ height: 34, ...(closing ? { background: 'var(--danger)' } : {}) }} disabled={saving} onClick={() => void save(p, e)}>
                                        {saving ? 'Saving…' : closing ? 'Close period' : 'Save'}
                                      </button>
                                      <button type="button" className="btn2" style={{ height: 34 }} disabled={saving} onClick={() => setEdit(null)}>Cancel</button>
                                    </span>
                                  ) : <button type="button" className="btn2" style={{ height: 34 }} disabled={saving} onClick={() => startEdit(p)}>Change</button>}
                                </td>
                              )}
                            </tr>,
                            e && (closing || editError || p.status === 'Closed') ? (
                              <tr key={`${p._id}-msg`} style={{ background: editError ? '#FEF2F2' : '#FFF7ED' }}>
                                <td colSpan={columns} style={{ whiteSpace: 'normal', fontSize: 13, color: editError ? 'var(--danger-ink)' : '#7C2D12' }} role={editError ? 'alert' : 'status'}>
                                  {editError ? <><b>Not saved.</b> {editError.message}</>
                                    : closing ? <><b>Closing cannot be undone here.</b> A closed period never accepts documents again. Use Locked if you may need to reopen it.</>
                                      : 'This period is closed, so its status cannot change. You can still change the note.'}
                                </td>
                              </tr>
                            ) : null,
                          ];
                        })}
                      </tbody>
                    </table>
                  </TableBox>
                  <div style={{ padding: '10px 20px', fontSize: 12, color: 'var(--muted)', lineHeight: 1.6 }}>
                    Unlocked: every document can be posted. Locked except sales: only sales documents. Locked: nothing new, can be unlocked again. Closed: nothing new, for good.
                    {!canManage && ' Your role can look at the periods but not change them.'}
                  </div>
                </>
              )}
            </section>
          );
        }}
      </Async>
    </>
  );
}
