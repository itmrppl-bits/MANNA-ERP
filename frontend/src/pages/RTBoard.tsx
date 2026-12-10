import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorText, query } from '../api';
import { Async, EmptyState, PageHeader, Segmented, useToast } from '../components/ui';
import { ProcTag, STAGE, Workflow, type JobCard } from '../components/retread';
import { daysFromToday, fmtDate } from '../format';
import { useApi } from '../hooks';
import { PATHS, rtDelivery, rtJobCard } from '../paths';
import { useSession } from '../session';

type BoardCard = Pick<JobCard, 'jobNo' | 'size' | 'brand' | 'customerName' | 'process' | 'stage' | 'status' | 'promisedDate' | 'curingBatch' | 'deliveryNo' | 'orderNo'>;
type Filter = 'all' | 'Cold' | 'Hot';

const smallBtn = { height: 30, fontSize: 12, justifyContent: 'center' } as const;

/** Every tyre in the shop as a card under its stage. “Next →” finishes the stage the card is in. */
export default function RTBoard() {
  const session = useSession();
  const toast = useToast();
  const [proc, setProc] = useState<Filter>('all');
  const [busy, setBusy] = useState<string | null>(null);
  const board = useApi<{ stages: string[]; cards: BoardCard[] }>(`/retread/board${query({ process: proc === 'all' ? '' : proc })}`);
  const canWork = session.can('rt', 'Update');

  async function next(card: BoardCard, to: string) {
    setBusy(card.jobNo);
    try {
      await api.post(`/retread/job-cards/${card.jobNo}/advance`, {});
      toast.ok(`${card.jobNo} moved to ${to}.`);
      board.reload();
    } catch (e) {
      toast.fail(errorText(e));
    } finally {
      setBusy(null);
    }
  }

  function action(c: BoardCard, stages: string[]) {
    if (c.status === 'Rejected') {
      return c.deliveryNo
        ? <Link className="btn2" style={smallBtn} to={rtDelivery(c.deliveryNo)}>On {c.deliveryNo}</Link>
        : <Link className="btn2" style={smallBtn} to={PATHS.RTDeliveries}>Send back →</Link>;
    }
    if (c.stage === STAGE.inspection) return <Link className="btn2" style={smallBtn} to={rtJobCard(c.jobNo)}>Inspect →</Link>;
    if (c.stage === STAGE.curing) {
      return <Link className="btn2" style={smallBtn} to={PATHS.RTCuring}>{c.curingBatch ? `In batch ${c.curingBatch}` : 'Add to a batch →'}</Link>;
    }
    if (c.stage === STAGE.ready) {
      return c.deliveryNo
        ? <Link className="btn" style={smallBtn} to={rtDelivery(c.deliveryNo)}>On {c.deliveryNo}</Link>
        : <Link className="btn" style={smallBtn} to={PATHS.RTDeliveries}>Deliver →</Link>;
    }
    if (!canWork) return null;
    const to = stages[c.stage + 1];
    return <button type="button" className="btn2" style={smallBtn} disabled={busy === c.jobNo} onClick={() => next(c, to)}>{busy === c.jobNo ? 'Moving…' : `Next → ${to}`}</button>;
  }

  return (
    <>
      <PageHeader
        title="Production board"
        crumbs={[{ label: 'Home', to: '/' }, { label: 'Retreading' }, { label: 'Production board · every tyre, every stage' }]}
        actions={<>
          <Link className="btn2" to={PATHS.RTCuring}>Curing batches</Link>
          {session.can('rt', 'Add') && <Link className="btn" to={PATHS.RTOrderNew}>+ Order Form</Link>}
        </>}
      />
      <Workflow at="floor" />

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
        <Segmented label="Process" value={proc} onChange={setProc} options={[['all', 'All'], ['Cold', 'Cold cure'], ['Hot', 'Hot cure']]} />
        {board.data && (
          <span style={{ fontSize: 13, color: 'var(--label)' }}>
            {board.data.cards.length} {board.data.cards.length === 1 ? 'tyre' : 'tyres'} in the shop{canWork && <> · press <b>Next →</b> when a stage is done</>}
          </span>
        )}
      </div>

      <Async state={board} label="Loading the board…">
        {(data) => (data.cards.length === 0 ? (
          <section className="card">
            <EmptyState
              title="No tyres in the shop"
              text={proc === 'all' ? 'Tyres appear here when a collection is received.' : `No ${proc.toLowerCase()} cure tyres right now. Choose All to see the rest.`}
              action={session.can('rt', 'Add') ? <Link className="btn" to={PATHS.RTOrderNew}>+ Order Form</Link> : undefined}
            />
          </section>
        ) : (
          <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 8, alignItems: 'flex-start' }}>
            {data.stages.map((name, i) => {
              const cards = data.cards.filter((c) => c.stage === i);
              return (
                <section key={name} aria-label={name} style={{ flex: '0 0 200px', background: '#EEF2EE', borderRadius: 12, padding: 10, display: 'flex', flexDirection: 'column', gap: 8, minHeight: 420 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '2px 4px' }}>
                    <span style={{ fontWeight: 700, fontSize: 13 }}>{name}</span>
                    <span className="tag" style={{ background: '#fff', color: 'var(--text-2)' }}>{cards.length}</span>
                  </div>
                  {cards.map((c) => {
                    const late = daysFromToday(c.promisedDate) < 0;
                    return (
                      <div key={c.jobNo} className="card" style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, alignItems: 'center' }}>
                          <Link to={rtJobCard(c.jobNo)} style={{ fontWeight: 700, fontSize: 13 }}>{c.jobNo}</Link>
                          {c.status === 'Rejected'
                            ? <span className="tag" style={{ fontSize: 11, padding: '2px 8px', background: '#FEE2E2', color: '#991B1B' }}>Rejected</span>
                            : <ProcTag process={c.process} small />}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--text-2)' }}>{c.size} · {c.brand || '–'}</div>
                        <div style={{ fontSize: 12, color: 'var(--muted)' }}>{c.customerName}</div>
                        <div style={{ fontSize: 11, color: late ? '#B91C1C' : 'var(--muted)', fontWeight: late ? 600 : 400 }}>Promised {fmtDate(c.promisedDate)}{late ? ' · late' : ''}</div>
                        {action(c, data.stages)}
                      </div>
                    );
                  })}
                </section>
              );
            })}
          </div>
        ))}
      </Async>
    </>
  );
}
