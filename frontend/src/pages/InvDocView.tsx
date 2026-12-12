import { Link, useParams } from 'react-router-dom';
import { Difference, FootNote, InfoCard, LinesCard, RemarksCard, SumLine, round2, whLabel, type InvDoc } from '../components/inventory-live';
import { EmptyState, ErrorBox, Loading, PageHeader, StatusTag, TableBox } from '../components/ui';
import { invDocDef } from '../docs';
import { productionOrder } from '../paths';
import { fmtDate, fmtDateTime, inr2, qty } from '../format';
import { useApi } from '../hooks';
import { useSession } from '../session';

const WORDS: Record<string, { rows: string; note: string }> = {
  transfer: { rows: 'Items moved', note: 'Stock left the first warehouse and arrived in the second' },
  goodsReceipt: { rows: 'Items received', note: 'Not from a vendor: no purchase order' },
  goodsIssue: { rows: 'Items issued', note: 'Stock went down; its cost went to the stock adjustment account' },
  counting: { rows: 'Counted items', note: 'Stock was set to the counted quantity' },
};

const signed = (n: number) => (n < 0 ? `– ${inr2(-n)}` : inr2(n));

/** One saved warehouse document, read-only: it was posted when it was added. */
export default function InvDocView({ type }: { type: string }) {
  const def = invDocDef(type);
  const words = WORDS[type];
  const session = useSession();
  const { docNum = '' } = useParams();
  const state = useApi<{ doc: InvDoc; label: string }>(`/inventory-docs/${type}/${encodeURIComponent(docNum)}`);
  const doc = state.data?.doc;

  const isTransfer = type === 'transfer';
  const isCounting = type === 'counting';
  const hasValue = type === 'goodsReceipt' || type === 'goodsIssue';
  const crumbs = [{ label: 'Home', to: '/' }, { label: 'Inventory' }, { label: def.plural, to: def.path }, { label: docNum }];
  const warehouses = session.meta.warehouses;

  return (
    <>
      <PageHeader
        title={`${def.label} ${docNum}`}
        tag={doc && <StatusTag k={doc.status} approval={doc.approval} />}
        crumbs={crumbs}
        actions={<>
          {doc && <button className="btn2" type="button" onClick={() => window.print()}>Print</button>}
          {session.can('stock', 'Add') && <Link className="btn" to={`${def.path}/new`}>+ Add {def.label}</Link>}
        </>}
      />

      {!doc && state.error && (
        <>
          <ErrorBox error={state.error} onRetry={state.error.status === 404 || state.error.status === 403 ? undefined : state.reload} />
          {state.error.status === 404 && (
            <section className="card">
              <EmptyState title={`${def.label} ${docNum} is not here`} text="Check the number, or find the document in the list."
                action={<Link className="btn2" to={def.path}>Open {def.plural}</Link>} />
            </section>
          )}
        </>
      )}
      {!doc && !state.error && <Loading label={`Opening ${def.label} ${docNum}…`} />}

      {doc && (() => {
        const anyBatch = doc.lines.some((l) => l.batch);
        const anyRowWh = doc.lines.some((l) => l.warehouse && l.warehouse !== doc.warehouse);
        const differing = doc.lines.filter((l) => l.variance).length;
        return (
          <>
            <InfoCard
              left={[
                [isTransfer ? 'From warehouse' : 'Warehouse', whLabel(doc.warehouse, warehouses)],
                isTransfer && ['To warehouse', whLabel(doc.toWarehouse, warehouses)],
                !!doc.reason && ['Reason', doc.reason],
                isCounting && ['Counted by', doc.countedBy || '–'],
                ['Branch', doc.branch],
              ]}
              right={[
                ['No.', <b>{doc.docNum}</b>],
                [isCounting ? 'Count Date' : 'Posting Date', fmtDate(doc.postingDate)],
                doc.baseProduction ? ['Production Order', <Link to={productionOrder(doc.baseProduction)} style={{ fontWeight: 600 }}>{doc.baseProduction}</Link>] : (!!doc.reference && ['Reference', doc.reference]),
                ['Added by', <>{doc.createdBy || '–'}{doc.createdAt ? <span style={{ color: 'var(--muted)' }}> · {fmtDateTime(doc.createdAt)}</span> : null}</>],
              ]}
            />

            <LinesCard title={words.rows} note={words.note}>
              {doc.lines.length === 0 ? <EmptyState title="This document has no rows" /> : (
                <TableBox>
                  <table>
                    <thead>
                      <tr>
                        <th scope="col">#</th><th scope="col">Item No.</th><th scope="col">Description</th>
                        {isCounting
                          ? <><th scope="col">UoM</th><th scope="col" className="r">In stock</th><th scope="col" className="r">Counted</th><th scope="col" className="r">Difference</th><th scope="col" className="r">Value</th></>
                          : <><th scope="col" className="r">Quantity</th><th scope="col">UoM</th></>}
                        {hasValue && <><th scope="col" className="r">Unit Cost</th><th scope="col" className="r">Total</th></>}
                        {anyBatch && <th scope="col">Batch</th>}
                        {anyRowWh && <th scope="col">Warehouse</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {doc.lines.map((l, i) => (
                        <tr key={i}>
                          <td>{i + 1}</td><td>{l.itemCode}</td><td><b>{l.description}</b></td>
                          {isCounting ? (
                            <>
                              <td>{l.uom}</td>
                              <td className="r">{qty(l.systemQty)}</td>
                              <td className="r">{qty(l.countedQty)}</td>
                              <td className="r"><Difference d={l.variance ?? 0} /></td>
                              <td className="r">{l.variance ? signed(round2(l.variance * l.unitCost)) : '–'}</td>
                            </>
                          ) : (
                            <><td className="r">{qty(l.qty)}</td><td>{l.uom}</td></>
                          )}
                          {hasValue && <><td className="r">{inr2(l.unitCost)}</td><td className="r">{inr2(round2(l.qty * l.unitCost))}</td></>}
                          {anyBatch && <td>{l.batch || '–'}</td>}
                          {anyRowWh && <td>{l.warehouse || doc.warehouse}</td>}
                        </tr>
                      ))}
                    </tbody>
                    {hasValue && (
                      <tfoot>
                        <tr style={{ fontWeight: 700, background: 'var(--th-bg)' }}>
                          <td /><td /><td>Total</td><td className="r" /><td /><td className="r" /><td className="r">{inr2(doc.total)}</td>
                          {anyBatch && <td />}
                          {anyRowWh && <td />}
                        </tr>
                      </tfoot>
                    )}
                    {isCounting && (
                      <tfoot>
                        <tr style={{ fontWeight: 700, background: 'var(--th-bg)' }}>
                          <td /><td /><td>Value of differences</td><td /><td className="r" /><td className="r" /><td className="r" /><td className="r">{signed(doc.total)}</td>
                          {anyBatch && <td />}
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </TableBox>
              )}
              {isCounting && <FootNote>“In stock” is what the system held when the count was added. Value is the difference at the item’s cost that day.</FootNote>}
            </LinesCard>

            <RemarksCard
              side={<>
                <SumLine label="Rows" value={doc.lines.length} />
                {isTransfer && <SumLine label="Moved" value={`${doc.warehouse} → ${doc.toWarehouse ?? '–'}`} />}
                {isCounting && <SumLine label="Rows that differed" value={`${differing} of ${doc.lines.length}`} />}
                {isCounting && <SumLine strong label="Value of differences" value={signed(doc.total)} />}
                {hasValue && <SumLine strong label="Total" value={inr2(doc.total)} />}
              </>}
            >
              {doc.remarks || <span style={{ color: 'var(--faint)' }}>None</span>}
            </RemarksCard>
          </>
        );
      })()}
    </>
  );
}
