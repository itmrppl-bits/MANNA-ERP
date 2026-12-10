// Sample data for Customers (design/Customers.dc.html). Replace with SAP reads (OCRD, open ORDR/OINV) later.
import { PATHS } from '../paths';

export interface CustomerDoc { label: string; to: string; amount: number }

export interface Customer {
  code: string; name: string; group: string; state: string; salesEmployee: string; priceList: string; terms: string;
  creditLimit: number; balance: number; openOrders: number; docs: CustomerDoc[];
}

export const customers: Customer[] = [
  { code: 'C10021', name: 'Kochi Traders', group: 'Dealers', state: 'Kerala', salesEmployee: 'Anil Kumar', priceList: 'Dealer', terms: 'Net 30 days', creditLimit: 1000000, balance: 620000, openOrders: 105000,
    docs: [{ label: 'Sales Order 18900453 (draft)', to: PATHS.SalesOrder, amount: 295897 }, { label: 'Invoice 18910202', to: PATHS.Invoice, amount: 620000 }] },
  { code: 'C10014', name: 'Malabar Agencies', group: 'Dealers', state: 'Kerala', salesEmployee: 'Anil Kumar', priceList: 'Dealer', terms: 'Net 30 days', creditLimit: 500000, balance: 422000, openOrders: 120000,
    docs: [{ label: 'Invoice 18910217', to: PATHS.Invoice, amount: 236000 }] },
  { code: 'C10033', name: 'Trivandrum Distributors', group: 'Distributors', state: 'Kerala', salesEmployee: 'Meera Nair', priceList: 'Distributor', terms: 'Net 30 days', creditLimit: 300000, balance: 82180, openOrders: 0,
    docs: [{ label: 'Invoice 18910218', to: PATHS.Invoice, amount: 41300 }, { label: 'Invoice 18910196', to: PATHS.Invoice, amount: 22000 }, { label: 'Invoice 18910171', to: PATHS.Invoice, amount: 18880 }] },
  { code: 'C20007', name: 'Surat Builders Supply', group: 'Contractors', state: 'Gujarat', salesEmployee: 'Ravi Patel', priceList: 'Contractor', terms: 'Net 45 days', creditLimit: 800000, balance: 310000, openOrders: 241900,
    docs: [{ label: 'Sales Order 19000318', to: PATHS.SalesOrders, amount: 177000 }] },
  { code: 'C20012', name: 'Rajkot Hardware', group: 'Retail', state: 'Gujarat', salesEmployee: 'Ravi Patel', priceList: 'Retail', terms: 'Net 15 days', creditLimit: 200000, balance: 0, openOrders: 0, docs: [] },
  { code: 'C20019', name: 'Vadodara Tiles Centre', group: 'Retail', state: 'Gujarat', salesEmployee: 'Ravi Patel', priceList: 'Retail', terms: 'Net 15 days', creditLimit: 100000, balance: 146000, openOrders: 59000,
    docs: [{ label: 'Sales Order 19000315', to: PATHS.SalesOrders, amount: 59000 }] },
];
