// Sample data for the new Sales Order form (design/SalesOrder.dc.html). Replace with SAP reads later.

export const newOrderHeader = {
  customerCode: 'C10021',
  customerName: 'Kochi Traders',
  balance: '₹6,20,000',
  creditLimit: '₹10,00,000',
  customerRef: 'KT/PO/7781',
  branches: ['Kerala', 'Gujarat'],
  series: 'Kerala (189)',
  number: '18900453',
  postingDate: '2026-12-08',
  deliveryDate: '2026-12-15',
  documentDate: '2026-12-08',
};

export const approvalWarning = {
  template: 'SO-CrAmt_Exceed',
  text: 'Balance ₹6,20,000 + open orders ₹1,05,000 + this order ₹2,95,897 = ₹10,20,897, which is more than the credit limit of ₹10,00,000. When you press Add, the order is saved as a draft and sent for approval.',
};

export interface NewOrderLine {
  item: string; description: string; quantity: string; uom: string; unitPrice: string; discount: string;
  taxCode: string; grossPrice: string; total: string; warehouse: string; freeText?: string;
  /** shown in red under the quantity box */
  quantityError?: string;
}

export const newOrderLines: NewOrderLine[] = [
  { item: 'ITM-1001', description: 'Cement OPC 53, 50 kg bag', quantity: '500', uom: 'Bag', unitPrice: '380.00', discount: '0', taxCode: 'CSGST18', grossPrice: '448.40', total: '1,90,000.00', warehouse: 'KL-MAIN' },
  { item: 'ITM-2040', description: 'TMT Bar 12 mm Fe550', quantity: '1000', uom: 'Kg', unitPrice: '62.00', discount: '2', taxCode: 'CSGST18', grossPrice: '71.70', total: '60,760.00', warehouse: 'KL-MAIN', freeText: 'Cut to 6 m' },
  { item: 'ITM-3105', description: 'Vitrified Tile 600×600', quantity: '0', uom: 'Box', unitPrice: '720.00', discount: '0', taxCode: 'CSGST18', grossPrice: '849.60', total: '0.00', warehouse: 'KL-MAIN', quantityError: 'Quantity must be above 0' },
];

export const newOrderLogistics = { dispatchThrough: 'Own vehicle', destination: 'Kochi, Ernakulam', vehicleNo: 'KL 07 CD 4521' };

export const newOrderAccounting = { paymentTerms: 'Net 30 days', journalRemark: 'Sales Orders - C10021', grossProfit: '₹38,410.00' };

export const newOrderFooter = {
  salesEmployee: 'Anil Kumar',
  owner: 'admin',
  remarks: 'Deliver before 15 Dec. Unload at site gate 2.',
  totalBeforeDiscount: '₹2,50,760.00',
  discountPct: '0',
  rounding: '₹0.20',
  tax: '₹45,136.80',
  total: '₹2,95,897.00',
};
