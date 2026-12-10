// Sample data for Business Partners (design/BusinessPartners.dc.html, BusinessPartner.dc.html).
// Replace with SAP reads (OCRD, CRD1, OCPR) later.

export type BpType = 'C' | 'S' | 'L';

export interface BusinessPartnerRow {
  code: string; name: string; type: BpType; group: string; state: string; gstin: string; phone: string; balance: string; active: boolean;
}

export const businessPartners: BusinessPartnerRow[] = [
  { code: 'C10021', name: 'Kochi Traders', type: 'C', group: 'Dealers', state: 'Kerala', gstin: '32AAKFK2231L1ZQ', phone: '98470 22110', balance: '₹6,20,000', active: true },
  { code: 'C10014', name: 'Malabar Agencies', type: 'C', group: 'Dealers', state: 'Kerala', gstin: '32AAHFM8812K1Z4', phone: '94460 11872', balance: '₹4,22,000', active: true },
  { code: 'C10033', name: 'Trivandrum Distributors', type: 'C', group: 'Distributors', state: 'Kerala', gstin: '32AACFT5512D1Z9', phone: '98950 33012', balance: '₹82,180', active: true },
  { code: 'C20007', name: 'Surat Builders Supply', type: 'C', group: 'Contractors', state: 'Gujarat', gstin: '24AAQFS7713H1Z1', phone: '98250 44120', balance: '₹3,10,000', active: true },
  { code: 'C20019', name: 'Vadodara Tiles Centre', type: 'C', group: 'Retail', state: 'Gujarat', gstin: '24ABFPV2290E1ZK', phone: '97240 10091', balance: '₹1,46,000', active: true },
  { code: 'V30011', name: 'Bharat Cement Ltd', type: 'S', group: 'Manufacturers', state: 'Karnataka', gstin: '29AABCB4412M1Z2', phone: '080 4112 9000', balance: '– ₹7,04,897', active: true },
  { code: 'V30018', name: 'Kerala Steels Pvt Ltd', type: 'S', group: 'Manufacturers', state: 'Kerala', gstin: '32AACCK9031P1ZB', phone: '0484 230 1180', balance: '– ₹2,12,400', active: true },
  { code: 'V30024', name: 'Chem Polymers', type: 'S', group: 'Suppliers', state: 'Gujarat', gstin: '24AAJFC6610N1Z7', phone: '079 2658 4410', balance: '– ₹48,600', active: true },
  { code: 'L40003', name: 'Kannur Home Builders', type: 'L', group: 'Contractors', state: 'Kerala', gstin: '–', phone: '99610 70031', balance: '–', active: true },
  { code: 'C20003', name: 'Ahmedabad Polymers', type: 'C', group: 'Retail', state: 'Gujarat', gstin: '24AAGFA1129B1Z3', phone: '98980 55600', balance: '₹0', active: false },
];

/** Add form: next code in each series (OCRD numbering). */
export const bpSeries: Record<BpType, [string, number]> = { C: ['C', 10041], S: ['V', 30025], L: ['L', 40004] };

export interface BpContact { name: string; position: string; mobile: string; email: string; isDefault: boolean }

export const bpContacts: BpContact[] = [
  { name: 'Rajesh Nambiar', position: 'Owner', mobile: '99610 70031', email: 'rajesh@kannurhomes.in', isDefault: true },
  { name: 'Shibu P', position: 'Site engineer', mobile: '94470 66210', email: '–', isDefault: false },
];
