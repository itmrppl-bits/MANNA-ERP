// Sample data for Batches & Serial Numbers (design/Batches.dc.html). Replace with SAP reads (OBTN, OSRN) later.

export interface BatchRow { batch: string; item: string; wh: string; mfg: string; expiry: string; qty: string; status: 'Released' | 'Locked' }

export const batches: BatchRow[] = [
  { batch: 'CEM-2611-A', item: 'Cement OPC 53, 50 kg bag', wh: 'KL-MAIN', mfg: '18-11-2026', expiry: '17-02-2027', qty: '1,200', status: 'Released' },
  { batch: 'CEM-2612-B', item: 'Cement OPC 53, 50 kg bag', wh: 'KL-MAIN', mfg: '02-12-2026', expiry: '02-03-2027', qty: '646', status: 'Released' },
  { batch: 'TIL-SHD-118', item: 'Vitrified Tile 600×600', wh: 'GJ-MAIN', mfg: '10-10-2026', expiry: '–', qty: '340', status: 'Released' },
  { batch: 'CEM-2610-C', item: 'Cement OPC 53, 50 kg bag', wh: 'KL-DAMAGE', mfg: '05-10-2026', expiry: '04-01-2027', qty: '12', status: 'Locked' },
];

export interface SerialRow { serial: string; item: string; wh: string; received: string; soldTo: string; status: 'In stock' | 'Sold' }

export const serials: SerialRow[] = [
  { serial: 'TC-88-201145', item: 'Tile Cutter 800 mm', wh: 'KL-MAIN', received: '02-11-2026', soldTo: '–', status: 'In stock' },
  { serial: 'TC-88-201146', item: 'Tile Cutter 800 mm', wh: 'KL-MAIN', received: '02-11-2026', soldTo: 'Kochi Traders', status: 'Sold' },
];
