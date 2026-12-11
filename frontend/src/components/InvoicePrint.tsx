/**
 * The printed tax invoice (and credit note), laid out like the group's SAP Business One
 * "TAX INVOICE" print: company and invoice details at the top, bill-to and ship-to with GSTIN and
 * state code, the lines with HSN and GST rate, the totals with the amount in words, the HSN-wise tax
 * table, and the bank details, declaration and signature at the foot. Shown only when printing.
 */
import { fmtDate, inr2, qty, rupeesInWords } from '../format';

export interface InvoiceCompany {
  name: string; address: string; gstin: string; state: string; pan?: string;
  bank?: { name: string; branch: string; accountNo: string; ifsc: string };
  jurisdiction?: string; declaration?: string; invoiceTerms?: string;
}
export interface InvoiceParty { code: string; name: string; gstin?: string; billTo?: string; shipTo?: string; state?: string; stateCode?: string; phone?: string }
export interface InvoiceLine { lineNum: number; itemCode: string; description: string; qty: number; uom: string; price: number; taxPct: number; lineTotal: number; freeText?: string; serial?: string }
export interface InvoiceDoc {
  docType: string; docNum: number; postingDate: string; dueDate?: string; bpCode: string; bpName: string; bpRef?: string;
  paymentTerms?: string; placeOfSupply?: string; taxType?: string; shipTo?: string; branch: string;
  logistics?: { dispatchThrough?: string; destination?: string; vehicleNo?: string; eWayBill?: string };
  lines: InvoiceLine[]; totalBeforeDiscount: number; discountPct: number; discountAmt: number; taxAmt: number; rounding: number; total: number;
}

const DEFAULT_DECLARATION = 'We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.';

/** "Twenty Two Thousand Two Hundred Ninety Two and Sixty Four Paise Only" */
function amountInWords(amount: number): string {
  const rupees = Math.floor(Math.abs(amount) + 1e-9);
  const paise = Math.round((Math.abs(amount) - rupees) * 100);
  const words = rupeesInWords(rupees).replace(/^Rupees /, '').replace(/ Only$/, '');
  const p = paise ? ` and ${rupeesInWords(paise).replace(/^Rupees /, '').replace(/ Only$/, '')} Paise` : '';
  return `${words}${p} Only`;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** How each kind of base document is named on the print. */
const BASE_LABEL: Record<string, string> = { salesOrder: "Buyer's Order No.", delivery: 'Delivery No.', arInvoice: 'Against Invoice', return: 'Return No.' };

export default function InvoicePrint({ doc, company, party, hsn = {}, branch, bases = [] }: {
  doc: InvoiceDoc;
  company: InvoiceCompany;
  party: InvoiceParty | null;
  /** item code → HSN code */
  hsn: Record<string, string>;
  /** the branch the document belongs to: its state and GST state code */
  branch?: { state: string; stateCode: string };
  /** the documents this one was copied from (sales orders, deliveries, or the invoice of a credit note) */
  bases: { docType: string; docNum: number }[];
}) {
  const credit = doc.docType === 'arCreditMemo';
  const igst = doc.taxType === 'IGST';
  const factor = 1 - (doc.discountPct || 0) / 100;
  const lines = doc.lines.map((l) => ({ ...l, hsn: hsn[l.itemCode] || '', taxable: round2(l.lineTotal * factor) }));
  const net = round2(doc.totalBeforeDiscount - doc.discountAmt);
  const half = round2(doc.taxAmt / 2);

  // HSN-wise tax, as on the SAP print
  const groups = new Map<string, { hsn: string; rate: number; taxable: number }>();
  for (const l of lines) {
    const key = `${l.hsn}|${l.taxPct}`;
    const g = groups.get(key) || { hsn: l.hsn, rate: l.taxPct, taxable: 0 };
    g.taxable += l.taxable;
    groups.set(key, g);
  }
  const hsnRows = [...groups.values()].map((g) => {
    const tax = round2((g.taxable * g.rate) / 100);
    return { ...g, taxable: round2(g.taxable), cgst: igst ? 0 : round2(tax / 2), sgst: igst ? 0 : round2(tax / 2), igst: igst ? tax : 0, tax };
  });
  const totalQty = lines.reduce((t, l) => t + l.qty, 0);
  const shipTo = doc.shipTo || party?.shipTo || party?.billTo || '';
  const partyState = party?.state ? `${party.state}${party.stateCode ? `  ·  State Code ${party.stateCode}` : ''}` : '';
  const lg = doc.logistics || {};
  const head: [string, string | undefined][] = [
    [credit ? 'Credit Note No.' : 'Invoice No.', String(doc.docNum)],
    [credit ? 'Credit Note Date' : 'Invoice Date', fmtDate(doc.postingDate)],
    ['Due Date', doc.dueDate ? fmtDate(doc.dueDate) : ''],
    ['Reference', doc.bpRef],
    ...[...new Set(bases.map((b) => b.docType))].map((t): [string, string] => [BASE_LABEL[t] ?? 'Based on', bases.filter((b) => b.docType === t).map((b) => b.docNum).join(', ')]),
    ['Dispatch Through', lg.dispatchThrough],
    ['Vehicle No.', lg.vehicleNo],
    ['Destination', lg.destination],
    ['Place of Supply', doc.placeOfSupply],
  ];

  return (
    <div className="inv-print">
      <table className="inv-box">
        <tbody>
          <tr>
            <td style={{ width: '55%' }}>
              <div className="inv-company">{company.name}</div>
              {company.address && <div>{company.address}</div>}
              {company.state && <div>State : {company.state}{branch && branch.state && !company.state.includes(branch.state) ? ` (branch: ${branch.stateCode} – ${branch.state})` : ''}</div>}
              {company.gstin && <div>GST No : <b>{company.gstin}</b></div>}
            </td>
            <td>
              <div className="inv-title">{credit ? 'CREDIT NOTE' : 'TAX INVOICE'} <span className="inv-copy">ORIGINAL</span></div>
              <table className="inv-kv">
                <tbody>
                  {head.filter(([, v]) => v).map(([k, v]) => (
                    <tr key={k}><td>{k}</td><td>: <b>{v}</b></td></tr>
                  ))}
                </tbody>
              </table>
            </td>
          </tr>
          <tr>
            <td>
              <div className="inv-lbl">Bill To</div>
              <div><b>{party?.code ?? doc.bpCode}</b>  {party?.name ?? doc.bpName}</div>
              {party?.billTo && <div className="inv-pre">{party.billTo}</div>}
              {party?.phone && <div>Contact : {party.phone}</div>}
              {party?.gstin && <div>GST No : <b>{party.gstin}</b></div>}
              {partyState && <div>State : {partyState}</div>}
            </td>
            <td>
              <div className="inv-lbl">Ship To</div>
              <div><b>{party?.name ?? doc.bpName}</b></div>
              {shipTo && <div className="inv-pre">{shipTo}</div>}
              {party?.gstin && <div>GST No : <b>{party.gstin}</b></div>}
              {partyState && <div>State : {partyState}</div>}
            </td>
          </tr>
          {doc.paymentTerms && (
            <tr><td colSpan={2}>Terms of Payment : <b>{doc.paymentTerms}</b></td></tr>
          )}
        </tbody>
      </table>

      <table className="inv-lines">
        <thead>
          <tr>
            <th>Sr.</th><th>Item Code</th><th>Item Description</th><th>HSN</th><th className="r">GST Rate</th>
            <th className="r">Quantity</th><th>Per</th><th className="r">Rate</th><th className="r">Amount</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l, i) => (
            <tr key={l.lineNum}>
              <td>{i + 1}</td>
              <td>{l.itemCode}</td>
              <td>{l.description}{l.serial ? <div className="inv-sub">Serial : {l.serial}</div> : null}{l.freeText ? <div className="inv-sub">{l.freeText}</div> : null}</td>
              <td>{l.hsn}</td>
              <td className="r">{l.taxPct}%</td>
              <td className="r">{qty(l.qty)}</td>
              <td>{l.uom}</td>
              <td className="r">{inr2(l.price)}</td>
              <td className="r">{inr2(l.lineTotal)}</td>
            </tr>
          ))}
          <tr className="inv-total-row">
            <td colSpan={5} className="r">Total</td>
            <td className="r">{qty(totalQty)}</td>
            <td colSpan={3} />
          </tr>
        </tbody>
      </table>

      <table className="inv-box">
        <tbody>
          <tr>
            <td style={{ width: '58%' }}>
              <div className="inv-lbl">Amount Chargeable (in words)</div>
              <div><b>INR {amountInWords(doc.total)}</b></div>
              <div className="inv-lbl" style={{ marginTop: 6 }}>Tax Amount (in words)</div>
              <div><b>INR {amountInWords(doc.taxAmt)}</b></div>
            </td>
            <td>
              <table className="inv-kv inv-sum">
                <tbody>
                  <tr><td>Net Amount (INR)</td><td className="r">{inr2(net)}</td></tr>
                  <tr><td>CGST</td><td className="r">{inr2(igst ? 0 : half)}</td></tr>
                  <tr><td>SGST</td><td className="r">{inr2(igst ? 0 : round2(doc.taxAmt - half))}</td></tr>
                  <tr><td>IGST</td><td className="r">{inr2(igst ? doc.taxAmt : 0)}</td></tr>
                  <tr><td>Discount</td><td className="r">{inr2(doc.discountAmt)}</td></tr>
                  <tr><td>Round Off</td><td className="r">{inr2(doc.rounding)}</td></tr>
                  <tr className="inv-grand"><td>Gross Total (INR)</td><td className="r">{inr2(doc.total)}</td></tr>
                </tbody>
              </table>
            </td>
          </tr>
        </tbody>
      </table>

      <table className="inv-lines inv-hsn">
        <thead>
          <tr>
            <th rowSpan={2}>HSN</th><th rowSpan={2} className="r">Taxable Value</th>
            <th colSpan={2}>Central Tax</th><th colSpan={2}>State Tax</th><th colSpan={2}>IGST</th><th rowSpan={2} className="r">Total Tax</th>
          </tr>
          <tr><th className="r">Rate</th><th className="r">Amount</th><th className="r">Rate</th><th className="r">Amount</th><th className="r">Rate</th><th className="r">Amount</th></tr>
        </thead>
        <tbody>
          {hsnRows.map((g) => (
            <tr key={`${g.hsn}|${g.rate}`}>
              <td>{g.hsn || '–'}</td>
              <td className="r">{inr2(g.taxable)}</td>
              <td className="r">{igst ? '' : `${g.rate / 2}%`}</td><td className="r">{inr2(g.cgst)}</td>
              <td className="r">{igst ? '' : `${g.rate / 2}%`}</td><td className="r">{inr2(g.sgst)}</td>
              <td className="r">{igst ? `${g.rate}%` : ''}</td><td className="r">{inr2(g.igst)}</td>
              <td className="r">{inr2(g.tax)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <table className="inv-box">
        <tbody>
          <tr>
            <td style={{ width: '55%' }}>
              {lg.eWayBill && <div>E-Way Bill No : <b>{lg.eWayBill}</b></div>}
              {company.bank && (company.bank.name || company.bank.accountNo) && (
                <>
                  <div className="inv-lbl" style={{ marginTop: lg.eWayBill ? 6 : 0 }}>Company&apos;s Bank Details</div>
                  {company.bank.name && <div>Bank Name : {company.bank.name}</div>}
                  {company.bank.branch && <div>Branch : {company.bank.branch}</div>}
                  {company.bank.accountNo && <div>A/C Number : {company.bank.accountNo}</div>}
                  {company.bank.ifsc && <div>IFSC : {company.bank.ifsc}</div>}
                </>
              )}
              {company.pan && <div style={{ marginTop: 6 }}>Company&apos;s PAN : <b>{company.pan}</b></div>}
              <div className="inv-lbl" style={{ marginTop: 6 }}>Declaration</div>
              <div>{company.declaration || DEFAULT_DECLARATION}</div>
              {company.invoiceTerms && (
                <>
                  <div className="inv-lbl" style={{ marginTop: 6 }}>Terms and Conditions</div>
                  <div className="inv-pre">{company.invoiceTerms}</div>
                </>
              )}
            </td>
            <td className="inv-sign">
              <div>For <b>{company.name}</b></div>
              <div className="inv-sign-space" />
              <div>Authorised Signatory</div>
            </td>
          </tr>
        </tbody>
      </table>
      <div className="inv-foot">
        <span>{company.jurisdiction ? `SUBJECT TO ${company.jurisdiction.toUpperCase()} JURISDICTION` : ''}</span>
        <span>This is a Computer Generated {credit ? 'Credit Note' : 'Invoice'}</span>
      </div>
    </div>
  );
}
