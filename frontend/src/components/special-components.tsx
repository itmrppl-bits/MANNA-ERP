import { FootNote, round2, stockIn, toNum, whOptions, type LookupItem, type Warehouse } from './inventory-live';
import { Picker, TableBox } from './ui';
import { qty } from '../format';

/** One typed component of a special production order, as edited: per unit of the product. */
export interface CompRow { itemCode: string; qty: string; warehouse: string }

export const emptyRow = (warehouse = ''): CompRow => ({ itemCode: '', qty: '', warehouse });

/** Rows ready to send: blank rows left out, quantities as numbers. */
export const compPayload = (rows: CompRow[]) => rows.filter((r) => r.itemCode.trim()).map((r) => ({ itemCode: r.itemCode.trim(), qty: toNum(r.qty), warehouse: r.warehouse }));

/**
 * The components of a special production order, typed for this job as in SAP: e.g. the customer's
 * tyre from CUSTIN, tread rubber (kg), bonding gum and solution from the materials store. The last
 * row is always empty, ready for the next one. Quantities are per unit of the product.
 */
export function SpecialComponents({ rows, onChange, items, warehouses, planned, rowErrors, defaultWarehouse }: {
  rows: CompRow[]; onChange: (rows: CompRow[]) => void; items: LookupItem[]; warehouses: Warehouse[]; planned: number;
  rowErrors?: Record<string, Record<string, string>>; defaultWarehouse?: string;
}) {
  const itemMap = new Map(items.map((i) => [i.code, i]));
  const shown = rows.length && !rows[rows.length - 1].itemCode ? rows : [...rows, emptyRow(defaultWarehouse)];
  const set = (i: number, patch: Partial<CompRow>) => {
    const next = shown.map((r, k) => (k === i ? { ...r, ...patch } : r));
    onChange(next.filter((r, k) => r.itemCode || k === next.length - 1));
  };
  const remove = (i: number) => onChange(shown.filter((_, k) => k !== i));
  const options = items.map((i) => ({ value: i.code, label: i.name, note: i.uom }));
  return (
    <>
      <TableBox>
        <table>
          <thead>
            <tr>
              <th scope="col">#</th><th scope="col" style={{ minWidth: 260 }}>Item</th><th scope="col" className="r">Qty per unit</th><th scope="col">UoM</th>
              <th scope="col">From warehouse</th><th scope="col" className="r">Needed</th><th scope="col" className="r">In stock</th><th scope="col" />
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => {
              const item = itemMap.get(r.itemCode);
              const per = toNum(r.qty);
              const needed = round2(per * planned);
              const have = r.warehouse && item ? stockIn(item, r.warehouse) : 0;
              const err = rowErrors?.[String(i + 1)] ?? {};
              const last = i === shown.length - 1 && !r.itemCode;
              return (
                <tr key={i}>
                  <td>{i + 1}</td>
                  <td>
                    <Picker value={r.itemCode} options={options} placeholder="Type an item name or number" ariaLabel={`Component ${i + 1}`} invalid={!!err.itemCode} height={32}
                      onPick={(code) => set(i, { itemCode: code, warehouse: r.warehouse || defaultWarehouse || '' })} />
                    {err.itemCode && <div className="field-err">{err.itemCode}</div>}
                  </td>
                  <td className="r">
                    <input className="in" style={{ width: 100, textAlign: 'right' }} inputMode="decimal" aria-label={`Quantity per unit, row ${i + 1}`} value={r.qty} disabled={last}
                      aria-invalid={err.qty ? true : undefined} onChange={(e) => set(i, { qty: e.target.value })} />
                    {err.qty && <div className="field-err">{err.qty}</div>}
                  </td>
                  <td>{item?.uom ?? ''}</td>
                  <td>
                    <select className="in" style={{ width: 170 }} aria-label={`Warehouse, row ${i + 1}`} value={r.warehouse} disabled={last} aria-invalid={err.warehouse ? true : undefined}
                      onChange={(e) => set(i, { warehouse: e.target.value })}>
                      <option value="">Choose…</option>
                      {whOptions(warehouses)}
                    </select>
                    {err.warehouse && <div className="field-err">{err.warehouse}</div>}
                  </td>
                  <td className="r">{!last && planned > 0 && per > 0 ? `${qty(needed)} ${item?.uom ?? ''}` : '–'}</td>
                  <td className="r" style={!last && per > 0 && have < needed ? { color: 'var(--danger-ink)', fontWeight: 600 } : undefined}>{!last && r.warehouse ? qty(have) : '–'}</td>
                  <td>{!last && <button type="button" className="tb" aria-label={`Remove row ${i + 1}`} onClick={() => remove(i)}>✕</button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </TableBox>
      <FootNote>Typed for this order, as SAP&apos;s special production order: the customer&apos;s tyre and the materials one unit takes. They are taken from stock (backflush) when completion is reported.</FootNote>
    </>
  );
}
