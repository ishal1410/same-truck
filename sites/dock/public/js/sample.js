// The four invented shops: their public facts, their own sites, and what the form holds when a visitor plays one.
export const SAMPLE_SHOPS = [
  {
    id: 'bell', name: 'Bell & Daughters Market', town: 'Bell Crossing', truckDays: ['tue'], site: '%BELL%',
    typed: { roomCases: '100', minFeeCents: '1.00', maxBillCents: '4000', days: ['tue'], windows: ['midday', 'afternoon'] },
  },
  {
    id: 'cottonwood', name: 'Cottonwood Foods', town: 'Cotton Draw', truckDays: ['thu'], site: '%COTTONWOOD%',
    typed: { roomCases: '60', minFeeCents: '1.00', maxBillCents: '2400', days: ['thu'], windows: ['midday', 'afternoon'] },
  },
  {
    id: 'plum', name: 'Plum Hollow Grocery', town: 'Plum Hollow', site: '%PLUM%',
    typed: { cases: '14', orderCents: '420', maxCostCents: '4.00', maxMiles: '30', days: ['tue', 'thu'], windows: ['midday', 'afternoon'] },
  },
  {
    id: 'tansy', name: 'Tansy Corner Store', town: 'Juniper Bend', site: '%TANSY%',
    typed: { cases: '24', orderCents: '840', maxCostCents: '2.75', maxMiles: '20', days: ['tue', 'wed'], windows: ['morning', 'midday', 'afternoon'] },
  },
];
