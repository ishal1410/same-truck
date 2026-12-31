// The four invented shops: their public facts, their own sites, and what the form holds when a visitor plays one.
// houseRules: the same words as on that shop's own site (kit/shops). A test compares them.
export const SAMPLE_SHOPS = [
  {
    id: 'bell', name: 'Bell & Daughters Market', town: 'Bell Crossing', truckDays: ['tue'], site: '%BELL%',
    typed: { roomCases: '100', minFeeCents: '1.00', maxBillCents: '4000', days: ['tue'], windows: ['midday', 'afternoon'], houseRules: [
      'Your cases wait by the back door. You carry them out yourself until half past three. Then my girls are home from school, and they help.',
      'On the first Tuesday of the month the back door closes at two in the afternoon, because we count stock.',
      'Bring your own boxes. We burn ours in the stove.',
      'Knock hard. The bell on the back door has never worked.',
    ].join('\n') },
  },
  {
    id: 'cottonwood', name: 'Cottonwood Foods', town: 'Cotton Draw', truckDays: ['thu'], site: '%COTTONWOOD%',
    typed: { roomCases: '60', minFeeCents: '1.00', maxBillCents: '2400', days: ['thu'], windows: ['midday', 'afternoon'], houseRules: [
      "You don't lift a thing here. Back in straight, stay in your seat, and the forklift puts your cases in.",
      'The dock is as high as a truck bed. If you come in a car or a van, tell us the day before and we set out the ramp.',
      'Count first, then sign the sheet.',
      'Keep your dog in the cab. Ours thinks the yard is his.',
    ].join('\n') },
  },
  {
    id: 'plum', name: 'Plum Hollow Grocery', town: 'Plum Hollow', site: '%PLUM%',
    typed: { cases: '14', orderCents: '420', maxCostCents: '4.00', maxMiles: '30', days: ['tue', 'thu'], windows: ['midday', 'afternoon'], houseRules: [
      'I drive alone and I have a bad shoulder. Somebody has to help me lift.',
      'There is no cooler in the van, so shelf goods only.',
      'I bring no boxes. I pack in yours and bring them back flat the week after.',
      'If I am late, call my store and not me. My phone does not work on the road.',
    ].join('\n') },
  },
  {
    id: 'tansy', name: 'Tansy Corner Store', town: 'Juniper Bend', site: '%TANSY%',
    typed: { cases: '24', orderCents: '840', maxCostCents: '2.75', maxMiles: '20', days: ['tue', 'wed'], windows: ['morning', 'midday', 'afternoon'], houseRules: [
      'I come in an open pickup. If it snows, the paper goods need a wrap.',
      'I lift my own cases, and yours if you ask.',
      "I can't wait for a late truck. The school bus leaves on time.",
      "Count it with me before I sign. I won't argue about it afterward.",
    ].join('\n') },
  },
];
