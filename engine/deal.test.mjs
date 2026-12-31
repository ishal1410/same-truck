import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  FEE_STEPS, DRIVE_CENTS_PER_MILE, MOST, checkLimits, listOffers, driveCents, accepts, findDeals, ownLimits, termsFor, RULES,
} from './deal.mjs';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const WINDOWS = ['morning', 'midday', 'afternoon'];
const KINDS = ['cost', 'time', 'room', 'bill', 'distance'];

const bell = { id: 'bell', name: 'Bell & Daughters', town: 'Ansel', truckDays: ['tue'] };
const cottonwood = { id: 'cottonwood', name: 'Cottonwood Foods', town: 'Brill', truckDays: ['tue'] };
const plum = { id: 'plum', name: 'Plum Hollow', town: 'Corin' };
const tansy = { id: 'tansy', name: 'Tansy Corner', town: 'Dover' };

// Repeatable seeds: 32 hex digits, like the ones the dock draws.
const seedOf = (n) => (BigInt(n + 1) * 0x9e3779b97f4a7c15f39cc0605cedc835n % (1n << 128n)).toString(16).padStart(32, '0');

const riderLimits = (over = {}) => ({
  cases: 40, orderCents: 100_000, maxCostCents: 300, days: ['tue'], windows: ['midday'], maxMiles: 20, ...over,
});
const hostLimits = (over = {}) => ({
  roomCases: 100, minFeeCents: 50, maxBillCents: 250_000, days: ['tue'], windows: ['midday'], ...over,
});

const pair = { id: 'r1', seed: seedOf(1), hosts: [bell], riders: [plum], miles: { plum: { bell: 20 } } };
const trio = {
  id: 'r2', seed: seedOf(2), hosts: [bell], riders: [plum, tansy],
  miles: { plum: { bell: 20 }, tansy: { bell: 10 } },
};
const four = {
  id: 'r3', seed: seedOf(3), hosts: [bell, cottonwood], riders: [plum, tansy],
  miles: { plum: { bell: 30, cottonwood: 10 }, tansy: { bell: 10, cottonwood: 30 } },
};
const offer = (over = {}) => ({ host: 'bell', riders: ['plum'], day: 'tue', window: 'midday', feeCents: 100, ...over });

const freeze = (value) => {
  if (value && typeof value === 'object') Object.values(Object.freeze(value)).forEach(freeze);
  return value;
};

// A small repeatable random source for the tests only.
const randomFrom = (state) => () => {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state / 2 ** 32;
};

test('public constants', () => {
  assert.deepEqual(FEE_STEPS, [
    50, 75, 100, 125, 150, 175, 200, 225, 250, 275, 300, 325, 350, 375, 400, 425, 450, 475, 500,
  ]);
  assert.equal(DRIVE_CENTS_PER_MILE, 76.5);
  assert.deepEqual(MOST, { hosts: 2, riders: 4, truckDays: 3 });
});

test('driveCents: there and back at 76.5 cents a mile, in whole cents', () => {
  assert.deepEqual([0, 1, 12.5, 18, 12.34].map(driveCents), [0, 153, 1913, 2754, 1888]);
});

// ---- checkLimits ----

test('checkLimits cleans good limits: drops unknown fields, orders and dedupes days', () => {
  assert.deepEqual(
    checkLimits('rider', { ...riderLimits(), days: ['fri', 'mon', 'fri'], windows: ['afternoon', 'morning'], note: 'x' }),
    { ok: true, limits: riderLimits({ days: ['mon', 'fri'], windows: ['morning', 'afternoon'] }) },
  );
  assert.deepEqual(checkLimits('host', { ...hostLimits(), maxMiles: 3 }), { ok: true, limits: hostLimits() });
});

test('checkLimits takes the ends of each range and refuses one step past them', () => {
  const ranges = {
    rider: [['cases', 1, 400], ['orderCents', 1, 100_000_000], ['maxCostCents', 0, 100_000], ['maxMiles', 0, 1000]],
    host: [['roomCases', 1, 100_000], ['minFeeCents', 0, 100_000], ['maxBillCents', 1, 100_000_000]],
  };
  for (const [role, fields] of Object.entries(ranges)) {
    const base = role === 'rider' ? riderLimits() : hostLimits();
    for (const [field, low, high] of fields) {
      for (const good of [low, high]) assert.equal(checkLimits(role, { ...base, [field]: good }).ok, true, `${field} ${good}`);
      for (const bad of [low - 1, high + 1, low + 0.5, String(low + 1), NaN, Infinity, null, undefined]) {
        const result = checkLimits(role, { ...base, [field]: bad });
        assert.equal(result.ok, false, `${field} ${bad}`);
        assert.equal(result.field, field);
        assert.equal(typeof result.reason, 'string');
      }
    }
  }
});

test('checkLimits refuses bad days, windows, shapes and roles', () => {
  for (const field of ['days', 'windows']) {
    for (const bad of [[], ['sun'], ['tue', 'midday'], 'tue', undefined, [['tue']], { 0: 'tue', length: 1 }]) {
      assert.equal(checkLimits('rider', riderLimits({ [field]: bad })).field, field);
    }
  }
  for (const bad of [null, undefined, 7, 'x', []]) assert.equal(checkLimits('host', bad).field, 'limits');
  assert.equal(checkLimits('boss', riderLimits()).field, 'role');
});

// ---- listOffers ----

test('listOffers writes every combination of public facts, once', () => {
  const ride = { ...four, hosts: [{ ...bell, truckDays: ['fri', 'tue'] }, cottonwood] };
  const offers = listOffers(ride);
  // (2 days at Bell + 1 at Cottonwood) x 3 groups of small shops x 3 windows x 19 fees
  assert.equal(offers.length, 3 * 3 * 3 * 19);
  assert.equal(new Set(offers.map((o) => JSON.stringify(o))).size, offers.length);
  assert.deepEqual(Object.keys(offers[0]), ['host', 'riders', 'day', 'window', 'feeCents']);
  assert.ok(offers.every((o) => o.day === 'tue' || (o.host === 'bell' && o.day === 'fri')));
  assert.ok(offers.every((o) => FEE_STEPS.includes(o.feeCents) && WINDOWS.includes(o.window)));
});

test('deals that carry more small shops come first', () => {
  const sizes = listOffers(four).map((o) => o.riders.length);
  assert.deepEqual(sizes, sizes.toSorted((a, b) => b - a));
  assert.deepEqual(new Set(sizes), new Set([2, 1]));
});

test('the order comes from the seed alone, never from anyone\'s limits', () => {
  const offers = listOffers(four);
  assert.deepEqual(listOffers(four), offers);
  // The order in which shops and days were typed in changes nothing.
  assert.deepEqual(listOffers({ ...four, hosts: [cottonwood, bell], riders: [tansy, plum] }), offers);
  const other = listOffers({ ...four, seed: seedOf(4) });
  assert.notDeepEqual(other, offers);
  const sorted = (list) => list.map((o) => JSON.stringify(o)).sort();
  assert.deepEqual(sorted(other), sorted(offers));
  // Whatever is sealed, a deal is named by its place in that same list.
  const random = randomFrom(7);
  let found = 0;
  for (let i = 0; i < 200; i++) {
    const { deals } = findDeals(four, randomLimits(four, random));
    for (const d of deals) assert.deepEqual(offers[d.position - 1], d.offer);
    found += deals.length;
  }
  assert.ok(found > 50, String(found));
});

test('all 128 bits of the seed count: changing any one hex digit gives an unrelated order', () => {
  const offers = listOffers(pair);
  const orders = new Set([JSON.stringify(offers)]);
  for (let digit = 0; digit < 32; digit++) {
    const changed = (parseInt(pair.seed[digit], 16) ^ 1).toString(16);
    const other = listOffers({ ...pair, seed: pair.seed.slice(0, digit) + changed + pair.seed.slice(digit + 1) });
    orders.add(JSON.stringify(other));
    // Two unrelated orders of 57 deals agree in about 1 place.
    const same = other.filter((o, i) => JSON.stringify(o) === JSON.stringify(offers[i])).length;
    assert.ok(same < 10, `digit ${digit}: ${same} places the same`);
  }
  assert.equal(orders.size, 33);
});

test('each hex digit of the seed changes even the first number drawn', () => {
  // The first number drawn fills the last place on the list. By chance it stays the same in 1 of 57 draws.
  const last = (seed) => JSON.stringify(listOffers({ ...pair, seed }).at(-1));
  for (let digit = 0; digit < 32; digit++) {
    let same = 0;
    for (let i = 0; i < 30; i++) {
      const seed = seedOf(i);
      const changed = (parseInt(seed[digit], 16) ^ 1).toString(16);
      if (last(seed) === last(seed.slice(0, digit) + changed + seed.slice(digit + 1))) same++;
    }
    assert.ok(same < 6, `digit ${digit}: ${same} of 30`);
  }
});

test('two seeds that fall together when squeezed into 32 bits still give different orders', () => {
  // These two have the same FNV-1a hash, which version 1 used to start its draw.
  const [one, two] = ['28072afd944c44e30f57a3edd7ed49b0', '214fddc37828f403ea41c467ae3c327f'];
  assert.notDeepEqual(listOffers({ ...pair, seed: one }), listOffers({ ...pair, seed: two }));
});

test('listOffers refuses a seed that is not 32 hex digits', () => {
  for (const seed of [null, undefined, '', 's1', seedOf(1).slice(1), `${seedOf(1)}0`, 'G'.repeat(32), 'A'.repeat(32)]) {
    assert.throws(() => listOffers({ ...pair, seed }), RangeError);
  }
});

test('the shuffle favors no fee, host or window at the front', () => {
  const first = {};
  for (let i = 0; i < 1900; i++) {
    const { feeCents } = listOffers({ ...pair, seed: seedOf(i) })[0];
    first[feeCents] = (first[feeCents] ?? 0) + 1;
  }
  // 100 expected for each of 19 fees; 60 to 140 is four standard deviations.
  for (const fee of FEE_STEPS) assert.ok(first[fee] > 60 && first[fee] < 140, `${fee}: ${first[fee]}`);
});

test('listOffers takes the largest ride and refuses anything bigger', () => {
  const many = (n, days = 1) => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, name: 's', town: 't', truckDays: DAYS.slice(0, days) }));
  const { hosts, riders, truckDays } = MOST;
  assert.equal(listOffers({ ...pair, hosts: many(hosts, truckDays), riders: many(riders) }).length, 5130);
  assert.throws(() => listOffers({ ...pair, riders: many(riders + 1) }), RangeError);
  assert.throws(() => listOffers({ ...pair, hosts: many(hosts + 1) }), RangeError);
  assert.throws(() => listOffers({ ...pair, hosts: many(1, truckDays + 1) }), RangeError);
  assert.throws(() => listOffers({ ...pair, riders: [] }), RangeError);
  assert.throws(() => listOffers({ ...pair, hosts: [] }), RangeError);
  assert.throws(() => listOffers({ ...pair, hosts: many(1, 0) }), RangeError);
});

// ---- accepts: at, just under and just over the edge of every limit ----

const both = { riders: ['plum', 'tansy'] };
// Plum's drive to Bell: 2 x 20 miles x 76.5 cents = 3,060 cents a week, or 85 cents on each of 36 cases.
// So with 36 cases a fee of 100 costs it exactly 185 a case.
const edges = [
  // [what, ride, offer, plum's limits, bell's limits, answer]
  ['whole cost under the top cost', pair, {}, { maxCostCents: 186, cases: 36 }, {}, true],
  ['whole cost at the top cost', pair, {}, { maxCostCents: 185, cases: 36 }, {}, true],
  ['whole cost over the top cost', pair, {}, { maxCostCents: 184, cases: 36 }, {}, false],
  // 9 cents a case are left for the drive of 3,060 cents: enough from 340 cases on.
  ['drive spread over one case more than needed', pair, {}, { maxCostCents: 109, cases: 341 }, { roomCases: 400 }, true],
  ['drive spread over just enough cases', pair, {}, { maxCostCents: 109, cases: 340 }, { roomCases: 400 }, true],
  ['drive spread over one case too few', pair, {}, { maxCostCents: 109, cases: 339 }, { roomCases: 400 }, false],
  ['drive a little shorter', { ...pair, miles: { plum: { bell: 19.99 } } }, {}, { maxCostCents: 185, cases: 36 }, {}, true],
  ['drive a little longer', { ...pair, miles: { plum: { bell: 20.01 } } }, {}, { maxCostCents: 185, cases: 36, maxMiles: 21 }, {}, false],
  // 41 cases: 4,100 + 3,060 = 7,160 cents, between 41 x 174 = 7,134 and 41 x 175 = 7,175. Nothing is rounded away.
  ['a drive that does not divide evenly, just enough', pair, {}, { maxCostCents: 175, cases: 41 }, {}, true],
  ['a drive that does not divide evenly, just too little', pair, {}, { maxCostCents: 174, cases: 41 }, {}, false],
  ['fee over the lowest fee', pair, {}, {}, { minFeeCents: 99 }, true],
  ['fee at the lowest fee', pair, {}, {}, { minFeeCents: 100 }, true],
  ['fee under the lowest fee', pair, {}, {}, { minFeeCents: 101 }, false],
  ['miles under', pair, {}, { maxMiles: 21 }, {}, true],
  ['miles at', pair, {}, { maxMiles: 20 }, {}, true],
  ['miles over', pair, {}, { maxMiles: 19 }, {}, false],
  ['one shop, room under', pair, {}, {}, { roomCases: 41 }, true],
  ['one shop, room at', pair, {}, {}, { roomCases: 40 }, true],
  ['one shop, room over', pair, {}, {}, { roomCases: 39 }, false],
  ['two shops, room under', trio, both, {}, { roomCases: 81 }, true],
  ['two shops, room at', trio, both, {}, { roomCases: 80 }, true],
  ['two shops, room over', trio, both, {}, { roomCases: 79 }, false],
  ['one shop, bill under', pair, {}, {}, { maxBillCents: 100_001 }, true],
  ['one shop, bill at', pair, {}, {}, { maxBillCents: 100_000 }, true],
  ['one shop, bill over', pair, {}, {}, { maxBillCents: 99_999 }, false],
  ['two shops, bill under', trio, both, {}, { maxBillCents: 200_001 }, true],
  ['two shops, bill at', trio, both, {}, { maxBillCents: 200_000 }, true],
  ['two shops, bill over', trio, both, {}, { maxBillCents: 199_999 }, false],
  ['only that day and window', pair, {}, {}, {}, true],
  ['small shop closed that day', pair, {}, { days: ['mon', 'wed'] }, {}, false],
  ['shop with a truck closed that day', pair, {}, {}, { days: ['mon', 'wed'] }, false],
  ['small shop away in that window', pair, {}, { windows: ['morning', 'afternoon'] }, {}, false],
  ['shop with a truck busy in that window', pair, {}, {}, { windows: ['morning', 'afternoon'] }, false],
];
for (const [what, ride, over, plumOver, bellOver, answer] of edges) {
  test(`accepts: ${what} -> ${answer}`, () => {
    const sealed = { plum: riderLimits(plumOver), tansy: riderLimits(), bell: hostLimits(bellOver) };
    assert.equal(accepts(ride, sealed, offer(over)), answer);
  });
}

test('accepts: every small shop in the deal must say yes, and only those in it', () => {
  const sealed = { plum: riderLimits(), tansy: riderLimits({ maxCostCents: 99 }), bell: hostLimits() };
  assert.equal(accepts(trio, sealed, offer(both)), false);
  assert.equal(accepts(trio, sealed, offer()), true);
});

test('accepts: an unknown distance is a no', () => {
  const sealed = { plum: riderLimits(), bell: hostLimits() };
  assert.equal(accepts({ ...pair, miles: { plum: {} } }, sealed, offer()), false);
});

// ---- findDeals ----

const draws = (ride, n) => Array.from({ length: n }, (_, i) => ({ ...ride, seed: seedOf(1000 + i) }));
const oneRider = (miles) => ({ ...four, riders: [plum], miles: { plum: miles } });
const summary = ({ deals }) => deals.map(({ offer: o }) => `${o.host}+${o.riders.join('+')}@${o.feeCents}`).sort().join(' ');

test('one fee fits both: that deal, and its place in the public list', () => {
  const { deals, ...rest } = findDeals(pair, { plum: riderLimits({ maxCostCents: 177 }), bell: hostLimits({ minFeeCents: 100 }) });
  assert.deepEqual(deals.map((d) => d.offer), [offer()]);
  assert.deepEqual(listOffers(pair)[deals[0].position - 1], offer());
  assert.deepEqual(rest, { lasts: true, without: {} });
});

test('hand-worked: a cheaper neighbor rules out the dear one', () => {
  // Plum has 40 cases and is 10 miles from both: a drive of 1,530, or 38.25 a case, so its highest fee is 300.
  // Bell's lowest fee is 200, Cottonwood's is 50. Fits: Bell 200 to 300, Cottonwood 50 to 300.
  // Every Bell deal falls: Cottonwood at 175 pays Cottonwood 125 a case and saves Plum at least 25 a case.
  // Cottonwood at 250 or more falls: Bell at 225 earns 25 a case and Plum saves 25 or more.
  // Cottonwood at 225 stays: Bell would earn nothing at 200 and Plum would save nothing at 225.
  const sealed = {
    plum: riderLimits({ maxCostCents: 339 }), bell: hostLimits({ minFeeCents: 200 }), cottonwood: hostLimits({ minFeeCents: 50 }),
  };
  for (const ride of draws(oneRider({ bell: 10, cottonwood: 10 }), 30)) {
    const { deals, lasts, without } = findDeals(ride, sealed);
    assert.deepEqual(deals.map((d) => d.offer), [listOffers(ride).find(
      (o) => o.host === 'cottonwood' && o.day === 'tue' && o.window === 'midday' && o.feeCents <= 225,
    )]);
    assert.equal(lasts, true);
    assert.deepEqual(without, { bell: { why: 'other-deal' } });
  }
});

test('hand-worked: driving decides between two shops with the same fee', () => {
  // Lowest fee 480, so only 500 is left. Plum has 10 cases and a top cost of 806.
  // Bell, 20 miles: 5,000 + 3,060 = 8,060, exactly its top, so it gains 0. Cottonwood, 10 miles: it gains 1,530.
  // Both shops with a truck earn 20 x 10 = 200. Bell's deal: Plum and Cottonwood would both rather have the other one.
  const sealed = {
    plum: riderLimits({ cases: 10, maxCostCents: 806 }),
    bell: hostLimits({ minFeeCents: 480 }), cottonwood: hostLimits({ minFeeCents: 480 }),
  };
  for (const ride of draws(oneRider({ bell: 20, cottonwood: 10 }), 30)) {
    assert.equal(accepts(ride, sealed, offer({ feeCents: 500 })), true);
    assert.equal(summary(findDeals(ride, sealed)), 'cottonwood+plum@500');
  }
});

test('hand-worked: two trucks work side by side', () => {
  // Plum is near Cottonwood only, Tansy near Bell only (20 miles at most). Each drives 10 miles, 1,530 a week.
  // Plum, 40 cases: 38.25 a case, so fees up to 125 fit; Cottonwood takes 50 or more.
  // Tansy, 80 cases: 19.125 a case, so fees up to 175 fit; Bell takes 125 or more.
  // Each small shop has one truck in reach, so no deal can beat the pair: all that differs is who gains more from the fee.
  const sealed = {
    plum: riderLimits({ cases: 40, maxCostCents: 164 }), tansy: riderLimits({ cases: 80, maxCostCents: 195 }),
    bell: hostLimits({ minFeeCents: 125 }), cottonwood: hostLimits({ minFeeCents: 50 }),
  };
  for (const ride of draws(four, 30)) {
    const { deals, lasts, without } = findDeals(ride, sealed);
    const first = (host) => listOffers(ride).find((o) => o.host === host && accepts(ride, sealed, o));
    const expected = [first('bell'), first('cottonwood')].map((o) => ({ offer: o, position: listOffers(ride).findIndex((x) => JSON.stringify(x) === JSON.stringify(o)) + 1 }));
    assert.deepEqual(deals, expected.sort((a, b) => a.position - b.position));
    assert.deepEqual({ lasts, without }, { lasts: true, without: {} });
  }
});

test('a second deal runs beside the first even when nobody gains a cent from it', () => {
  // Each truck has one small shop in reach, 10 miles away: 1,530, or 34 on each of 45 cases. Only the fee of 50 fits: all gain 0.
  const sealed = {
    plum: riderLimits({ cases: 45, maxCostCents: 84 }), tansy: riderLimits({ cases: 45, maxCostCents: 84 }), bell: hostLimits(), cottonwood: hostLimits(),
  };
  for (const ride of draws(four, 10)) assert.equal(summary(findDeals(ride, sealed)), 'bell+tansy@50 cottonwood+plum@50');
});

test('a ride where every single deal is beaten still ends in two deals that last', () => {
  // Bell: lowest fee 200, room for both. Cottonwood: lowest fee 150, room for one. Top cost 400 for both small shops.
  const ride = {
    ...four, hosts: [bell, { ...cottonwood, truckDays: ['thu'] }], miles: { plum: { bell: 20, cottonwood: 18 }, tansy: { bell: 18, cottonwood: 10 } },
  };
  const both = { days: ['tue', 'thu'], windows: ['morning'] };
  const sealed = {
    plum: riderLimits({ ...both, cases: 20, maxCostCents: 400, maxMiles: 99 }), tansy: riderLimits({ ...both, cases: 14, maxCostCents: 400, maxMiles: 99 }),
    bell: hostLimits({ ...both, minFeeCents: 200, roomCases: 200 }), cottonwood: hostLimits({ ...both, minFeeCents: 150, roomCases: 20 }),
  };
  const fitting = listOffers(ride).filter((o) => accepts(ride, sealed, o));
  assert.equal(fitting.length, 15);
  assert.ok(fitting.every((o) => bruteIsBeaten(ride, sealed, fitting, [o])), 'every single deal is beaten');
  for (const drawn of draws(ride, 300)) {
    const { deals, lasts } = findDeals(drawn, sealed);
    assert.equal(deals.length, 2);
    assert.equal(lasts, true);
    assert.equal(bruteIsBeaten(drawn, sealed, fitting, deals.map((d) => d.offer)), false);
  }
});

test('deals fit but no combination lasts: the first that fits is made with the first beside it, and lasts is false', () => {
  // Found by random search. It takes three small shops: none turned up with two.
  const sage = { id: 'sage', name: 'Sage', town: 'E' };
  const ride = {
    ...four, riders: [plum, tansy, sage],
    miles: { plum: { bell: 19, cottonwood: 2 }, tansy: { bell: 22, cottonwood: 11 }, sage: { bell: 27, cottonwood: 29 } },
  };
  const far = { orderCents: 1, maxMiles: 99 };
  const sealed = {
    plum: riderLimits({ ...far, cases: 24, maxCostCents: 495 }), tansy: riderLimits({ ...far, cases: 41, maxCostCents: 300 }),
    sage: riderLimits({ ...far, cases: 43, maxCostCents: 280 }),
    bell: hostLimits({ minFeeCents: 75, roomCases: 66 }), cottonwood: hostLimits({ minFeeCents: 125, roomCases: 45 }),
  };
  for (const drawn of draws(ride, 20)) {
    const fitting = listOffers(drawn).filter((o) => accepts(drawn, sealed, o));
    const { deals, lasts } = findDeals(drawn, sealed);
    assert.equal(lasts, false);
    assert.deepEqual(deals[0].offer, fitting[0]);
    const beside = fitting.filter((o) => o.host !== fitting[0].host && !o.riders.some((id) => fitting[0].riders.includes(id)));
    assert.deepEqual(deals.slice(1).map((x) => x.offer), [beside[0]]);
  }
});

// ---- why a shop is left without a deal ----

const limitsReason = (own, need, ...kinds) => ({ why: 'limits', own, need, kinds });
const wide = { days: DAYS, windows: WINDOWS };

// [what, plum's limits, bell's limits, plum's reason, bell's reason]
const reasons = [
  ['the top cost against the lowest fee', { maxCostCents: 200 }, { minFeeCents: 150 }, limitsReason(false, 'any', 'cost'), limitsReason(false, 'any', 'cost')],
  ['the top cost under the cheapest fee and the drive', { maxCostCents: 125 }, {}, limitsReason(true, 'any', 'cost'), limitsReason(false, 'any', 'cost')],
  ['a lowest fee above the whole list', {}, { minFeeCents: 501 }, limitsReason(false, 'any', 'cost'), limitsReason(true, 'any', 'cost')],
  ['no shared window', { windows: ['morning'] }, {}, limitsReason(false, 'any', 'time'), limitsReason(false, 'any', 'time')],
  ['the small shop is away on the truck day', { days: ['mon', 'wed'] }, {}, limitsReason(true, 'any', 'time'), limitsReason(false, 'any', 'time')],
  ['the shop with a truck is closed on its truck day', {}, { days: ['mon', 'wed'] }, limitsReason(false, 'any', 'time'), limitsReason(true, 'any', 'time')],
  ['room', {}, { roomCases: 39 }, limitsReason(false, 'any', 'room'), limitsReason(false, 'any', 'room')],
  ['the bill', {}, { maxBillCents: 99_999 }, limitsReason(false, 'any', 'bill'), limitsReason(false, 'any', 'bill')],
  ['distance', { maxMiles: 19 }, {}, limitsReason(true, 'any', 'distance'), limitsReason(false, 'any', 'distance')],
  ['room and the bill together', {}, { roomCases: 39, maxBillCents: 99_999 }, limitsReason(false, 'all', 'room', 'bill'), limitsReason(false, 'all', 'room', 'bill')],
  ['two of its own', { maxMiles: 19, days: ['mon'] }, {}, limitsReason(true, 'all', 'time', 'distance'), limitsReason(false, 'all', 'time', 'distance')],
  ['all five', { maxCostCents: 10, days: ['mon'], maxMiles: 19 }, { roomCases: 1, maxBillCents: 1 },
    limitsReason(true, 'all', 'cost', 'time', 'distance'), limitsReason(false, 'all', ...KINDS)],
];
for (const [what, plumOver, bellOver, plumReason, bellReason] of reasons) {
  test(`nothing fits because of ${what}`, () => {
    const sealed = { plum: riderLimits(plumOver), bell: hostLimits(bellOver) };
    assert.deepEqual(findDeals(pair, sealed), { deals: [], lasts: true, without: { plum: plumReason, bell: bellReason } });
  });
}

test('need any: every kind that stands alone in the way of some deal is named', () => {
  // Bell is too far; Cottonwood is too full. Changing either one is enough.
  const sealed = { plum: riderLimits(), bell: hostLimits(), cottonwood: hostLimits({ roomCases: 39 }) };
  const { without } = findDeals(oneRider({ bell: 30, cottonwood: 10 }), sealed);
  assert.deepEqual(without, {
    plum: limitsReason(false, 'any', 'room', 'distance'), bell: limitsReason(false, 'any', 'distance'), cottonwood: limitsReason(false, 'any', 'room'),
  });
});

test('need all: the kinds in the way of one deal, the first of the nearest on the list', () => {
  // Bell is too far and its bill too small. Cottonwood is closed on Tuesday and too full.
  const sealed = {
    plum: riderLimits({ maxCostCents: 1000 }), bell: hostLimits({ maxBillCents: 1 }), cottonwood: hostLimits({ roomCases: 1, days: ['mon'] }),
  };
  const seen = new Set();
  for (const ride of draws(oneRider({ bell: 30, cottonwood: 10 }), 40)) {
    // Two kinds are in Cottonwood's way at any hour, and in Bell's at midday. At other hours Bell has three.
    const nearest = listOffers(ride).find((o) => o.host === 'cottonwood' || o.window === 'midday');
    const kinds = nearest.host === 'bell' ? ['bill', 'distance'] : ['time', 'room'];
    assert.deepEqual(findDeals(ride, sealed).without.plum, limitsReason(false, 'all', ...kinds));
    seen.add(kinds[0]);
  }
  assert.equal(seen.size, 2);
});

test('other-deal: a small shop that fits, but the truck took another order', () => {
  // Room for one of the two. Plum can pay 100 at most: 500 a week for Bell. Tansy at 75 pays it 1,500.
  const sealed = { plum: riderLimits({ cases: 10, maxCostCents: 404 }), tansy: riderLimits({ cases: 60, maxCostCents: 400 }), bell: hostLimits({ roomCases: 60 }) };
  for (const ride of draws(trio, 30)) {
    assert.ok(listOffers(ride).some((o) => o.riders.join() === 'plum' && accepts(ride, sealed, o)));
    assert.deepEqual(findDeals(ride, sealed).without, { plum: { why: 'other-deal' } });
  }
});

test('a small shop that rules itself out learns nothing, whatever the others sealed', () => {
  const random = randomFrom(5);
  const selfRuledOut = [
    [{ days: ['mon'] }, limitsReason(true, 'any', 'time')],
    [{ maxCostCents: 0 }, limitsReason(true, 'any', 'cost')],
    [{ maxMiles: 1 }, limitsReason(true, 'any', 'distance')],
    [{ maxMiles: 1, days: ['mon'] }, limitsReason(true, 'all', 'time', 'distance')],
  ];
  const endings = new Set();
  for (let i = 0; i < 300; i++) {
    for (const [over, reason] of selfRuledOut) {
      const { deals, without } = findDeals(four, { ...randomLimits(four, random), tansy: riderLimits({ ...wide, maxCostCents: 5000, maxMiles: 99, ...over }) });
      endings.add(deals.length);
      assert.deepEqual(without.tansy, reason);
    }
  }
  assert.deepEqual(endings, new Set([0, 1]));
});

test('ownLimits: public facts only, and it works before the draw is known', () => {
  const secret = { ...four, seed: null };
  assert.equal(ownLimits(secret, 'plum', riderLimits()), null);
  assert.equal(ownLimits(secret, 'bell', hostLimits({ roomCases: 1, maxBillCents: 1 })), null);
  // Plum's cheapest deal: 50 a case at Cottonwood, 10 miles away: 38.25 a case for the drive.
  assert.equal(ownLimits(secret, 'plum', riderLimits({ maxCostCents: 89 })), null);
  assert.deepEqual(ownLimits(secret, 'plum', riderLimits({ maxCostCents: 88 })), limitsReason(true, 'any', 'cost'));
  assert.equal(ownLimits(secret, 'plum', riderLimits({ maxMiles: 10 })), null);
  assert.deepEqual(ownLimits(secret, 'plum', riderLimits({ maxMiles: 9 })), limitsReason(true, 'any', 'distance'));
  assert.equal(ownLimits(secret, 'bell', hostLimits({ minFeeCents: 500 })), null);
  assert.deepEqual(ownLimits(secret, 'bell', hostLimits({ minFeeCents: 501 })), limitsReason(true, 'any', 'cost'));
  assert.deepEqual(ownLimits(secret, 'bell', hostLimits({ days: ['mon'] })), limitsReason(true, 'any', 'time'));
  // Bell's day suits Plum, but it is too far. Cottonwood is near, but its truck comes on Thursday.
  const apart = { ...secret, hosts: [bell, { ...cottonwood, truckDays: ['thu'] }] };
  assert.deepEqual(ownLimits(apart, 'plum', riderLimits({ days: ['tue'], maxMiles: 10 })), limitsReason(true, 'any', 'time', 'distance'));
});

test('no reason depends on the limits of another small shop: only deals with one small shop count', () => {
  const ride = { ...four, hosts: [bell, { ...cottonwood, truckDays: ['thu'] }], miles: { plum: { bell: 10, cottonwood: 10 }, tansy: { bell: 10, cottonwood: 10 } } };
  const full = (over) => hostLimits({ ...wide, roomCases: 39, ...over });
  // Both trucks are too full for Plum, and Bell's bill or Cottonwood's fee is in the way too.
  const sealed = { plum: riderLimits({ ...wide, maxCostCents: 1000 }), bell: full({ maxBillCents: 1 }), cottonwood: full({ minFeeCents: 501 }) };
  const seen = new Set();
  for (const drawn of draws(ride, 60)) {
    const { host } = listOffers(drawn).find((o) => o.riders.join() === 'plum');
    const expected = limitsReason(false, 'all', ...(host === 'bell' ? ['room', 'bill'] : ['cost', 'room']));
    for (const day of ['tue', 'thu']) assert.deepEqual(findDeals(drawn, { ...sealed, tansy: riderLimits({ days: [day] }) }).without.plum, expected);
    seen.add(host);
  }
  assert.equal(seen.size, 2);
});

test('the reason from a shop\'s own limits also looks only at deals with one small shop', () => {
  // The cost is in the way everywhere; Bell is too far too, and Cottonwood's truck comes on a day Plum is away.
  const ride = { ...four, hosts: [bell, { ...cottonwood, truckDays: ['thu'] }] };
  const seen = new Set();
  for (const drawn of draws(ride, 60)) {
    const { host } = listOffers(drawn).find((o) => o.riders.join() === 'plum');
    assert.deepEqual(ownLimits(drawn, 'plum', riderLimits({ maxCostCents: 10, windows: WINDOWS })), limitsReason(true, 'all', ...(host === 'bell' ? ['cost', 'distance'] : ['cost', 'time'])));
    seen.add(host);
  }
  assert.equal(seen.size, 2);
});

test('findDeals refuses to run before every party has sealed', () => {
  assert.throws(() => findDeals(trio, { plum: riderLimits(), bell: hostLimits() }), /sealed/);
});

// ---- the sample ride of SPEC.md, section 4 ----

const NOON = ['midday', 'afternoon'];
const sample = {
  id: 'sample', seed: null,
  hosts: [{ id: 'bell', name: 'Bell', town: 'Bell Crossing', truckDays: ['tue'] }, { id: 'cottonwood', name: 'Cottonwood', town: 'Cotton Draw', truckDays: ['thu'] }],
  riders: [{ id: 'plum', name: 'Plum', town: 'Plum Hollow' }, { id: 'tansy', name: 'Tansy', town: 'Juniper Bend' }],
  miles: { plum: { bell: 18, cottonwood: 22 }, tansy: { bell: 12, cottonwood: 47 } },
};
const sampleSealed = {
  plum: { cases: 16, orderCents: 48_000, maxCostCents: 390, days: ['thu'], windows: WINDOWS, maxMiles: 30 },
  tansy: { cases: 30, orderCents: 105_000, maxCostCents: 250, days: ['tue', 'wed', 'thu'], windows: WINDOWS, maxMiles: 20 },
  bell: { roomCases: 120, minFeeCents: 75, maxBillCents: 450_000, days: ['tue'], windows: NOON },
  cottonwood: { roomCases: 70, minFeeCents: 125, maxBillCents: 260_000, days: ['thu'], windows: ['afternoon'] },
};
const filledIn = {
  plum: { cases: 14, orderCents: 42_000, maxCostCents: 400, days: ['tue', 'thu'], windows: NOON, maxMiles: 30 },
  tansy: { cases: 24, orderCents: 84_000, maxCostCents: 275, days: ['tue', 'wed'], windows: WINDOWS, maxMiles: 20 },
  bell: { roomCases: 100, minFeeCents: 100, maxBillCents: 400_000, days: ['tue'], windows: NOON },
  cottonwood: { roomCases: 60, minFeeCents: 100, maxBillCents: 240_000, days: ['thu'], windows: NOON },
};
const visitors = [
  ...Object.entries(filledIn).map(([id, limits]) => [id, limits, id]),
  ['plum', { ...filledIn.plum, days: ['tue'] }, 'plum, Tuesday only'], ['plum', { ...filledIn.plum, days: ['thu'] }, 'plum, Thursday only'],
];
for (const [id, limits, what] of visitors) {
  test(`sample ride: ${what} gets a deal in 200 of 200 draws`, () => {
    for (const ride of draws(sample, 200)) {
      const { deals, lasts, without } = findDeals(ride, { ...sampleSealed, [id]: limits });
      assert.ok(deals.some(({ offer: o }) => o.host === id || o.riders.includes(id)), JSON.stringify(without));
      assert.equal(lasts, true);
    }
  });
}

// ---- termsFor ----

const trioSealed = () => ({
  plum: riderLimits({ cases: 41, orderCents: 100_003, maxCostCents: 307 }),
  tansy: riderLimits({ cases: 37, orderCents: 90_001, maxCostCents: 311, maxMiles: 23 }),
  bell: hostLimits({ roomCases: 113, minFeeCents: 53, maxBillCents: 250_007 }),
});
const place = { day: 'tue', window: 'midday', feeCents: 100 };
const bellPublic = { id: 'bell', name: 'Bell & Daughters', town: 'Ansel' };

test('termsFor a small shop: its own numbers, and only names of the others', () => {
  assert.deepEqual(termsFor(trio, trioSealed(), offer(both), 'plum'), {
    role: 'rider', host: bellPublic, ...place, cases: 41, weeklyFeeCents: 4100, weeklyDriveCents: 3060, others: ['Tansy Corner'],
  });
});

test('termsFor the shop with a truck: what it needs to place the order', () => {
  assert.deepEqual(termsFor(trio, trioSealed(), offer(both), 'bell'), {
    role: 'host', host: bellPublic, ...place,
    riders: [
      { id: 'plum', name: 'Plum Hollow', town: 'Corin', cases: 41, orderCents: 100_003 },
      { id: 'tansy', name: 'Tansy Corner', town: 'Dover', cases: 37, orderCents: 90_001 },
    ],
    cases: 78, orderCents: 190_004, weeklyFeeCents: 7800,
  });
});

test('termsFor a shop outside the deal, or a stranger, is null', () => {
  assert.equal(termsFor(trio, trioSealed(), offer(), 'tansy'), null);
  assert.equal(termsFor(trio, trioSealed(), offer(), 'nobody'), null);
});

test('termsFor does not change when anyone\'s private limits change', () => {
  // If the output is the same whatever the private limits are, it cannot carry them.
  const changed = trioSealed();
  Object.assign(changed.bell, hostLimits({ roomCases: 999, minFeeCents: 88, maxBillCents: 999_999, days: DAYS, windows: WINDOWS }));
  for (const id of ['plum', 'tansy']) {
    Object.assign(changed[id], { maxCostCents: 444, maxMiles: 99, days: DAYS, windows: WINDOWS });
  }
  for (const id of ['plum', 'tansy', 'bell']) {
    assert.deepEqual(termsFor(trio, changed, offer(both), id), termsFor(trio, trioSealed(), offer(both), id));
  }
  // Another small shop's cases and order value are for the shop with a truck only.
  Object.assign(changed.tansy, { cases: 5, orderCents: 777 });
  assert.deepEqual(termsFor(trio, changed, offer(both), 'plum'), termsFor(trio, trioSealed(), offer(both), 'plum'));
});

// ---- random rides against a separate, plain-written check ----

function randomTools(random) {
  const int = (low, high) => low + Math.floor(random() * (high - low + 1));
  const some = (list) => {
    const picked = list.filter(() => random() < 0.8);
    return picked.length ? picked : [list[int(0, list.length - 1)]];
  };
  return { int, some };
}
function randomLimits({ hosts, riders }, random) {
  const { int, some } = randomTools(random);
  const time = () => ({ days: some(DAYS), windows: some(WINDOWS) });
  return Object.fromEntries([
    ...riders.map(({ id }) => [id, {
      cases: int(5, 80), orderCents: int(20_000, 200_000), maxCostCents: int(80, 500), ...time(), maxMiles: int(10, 60),
    }]),
    ...hosts.map(({ id }) => [id, { roomCases: int(30, 200), minFeeCents: int(25, 250), maxBillCents: int(80_000, 500_000), ...time() }]),
  ]);
}
function randomWeek(random, hostCount, riderCount) {
  const { int, some } = randomTools(random);
  const hosts = [bell, cottonwood].slice(0, hostCount).map((h) => ({ ...h, truckDays: some(['tue', 'thu', 'fri']).slice(0, 2) }));
  const riders = [plum, tansy, { id: 'sage', name: 'Sage', town: 'E' }, { id: 'juniper', name: 'Juniper', town: 'F' }].slice(0, riderCount);
  const miles = Object.fromEntries(riders.map((r) => [r.id, Object.fromEntries(hosts.map((h) => [h.id, int(20, 160) / 4]))]));
  const ride = { id: 'x', seed: seedOf(int(0, 1e9)), hosts, riders, miles };
  return { ride, sealed: randomLimits(ride, random) };
}

// Written from the rules text, sharing nothing with the engine.
function bruteKinds({ miles }, sealed, o, only) {
  const found = new Set();
  const counts = (id) => !only || id === only;
  const timeFits = (l) => l.days.indexOf(o.day) >= 0 && l.windows.indexOf(o.window) >= 0;
  let cases = 0;
  let order = 0;
  for (const id of o.riders.filter(counts)) {
    const r = sealed[id];
    cases += r.cases;
    order += r.orderCents;
    if (o.feeCents * r.cases + Math.round(miles[id][o.host] * 153) > r.maxCostCents * r.cases) found.add('cost');
    if (!timeFits(r)) found.add('time');
    if (miles[id][o.host] > r.maxMiles) found.add('distance');
  }
  if (counts(o.host)) {
    const h = sealed[o.host];
    if (o.feeCents < h.minFeeCents) found.add('cost');
    if (!timeFits(h)) found.add('time');
    if (cases > h.roomCases) found.add('room');
    if (order > h.maxBillCents) found.add('bill');
  }
  return KINDS.filter((k) => found.has(k));
}
const isIn = (o, id) => o.host === id || o.riders.includes(id);
function bruteGain({ miles }, sealed, o, id) {
  if (id === o.host) return (o.feeCents - sealed[id].minFeeCents) * o.riders.reduce((n, r) => n + sealed[r].cases, 0);
  return (sealed[id].maxCostCents - o.feeCents) * sealed[id].cases - Math.round(miles[id][o.host] * 153);
}
// Would every shop of some fitting deal be strictly better off in it than with the deals made?
function bruteIsBeaten(ride, sealed, fitting, made) {
  const now = {};
  for (const o of made) for (const id of [o.host, ...o.riders]) now[id] = bruteGain(ride, sealed, o, id);
  return fitting.some((o) => [o.host, ...o.riders].every((id) => bruteGain(ride, sealed, o, id) > (now[id] || 0)));
}
function bruteReason(ride, sealed, offers, id) {
  const mine = offers.filter((o) => isIn(o, id));
  if (mine.some((o) => !bruteKinds(ride, sealed, o).length)) return { why: 'other-deal' };
  const own = mine.every((o) => bruteKinds(ride, sealed, o, id).length);
  let kinds = null;
  const alone = new Set();
  for (const o of mine.filter(({ riders }) => riders.length === 1)) {
    const found = bruteKinds(ride, sealed, o, own ? id : undefined);
    if (found.length === 1) alone.add(found[0]);
    if (!kinds || found.length < kinds.length) kinds = found;
  }
  return limitsReason(own, ...(alone.size ? ['any', ...KINDS.filter((k) => alone.has(k))] : ['all', ...kinds]));
}
function bruteDeals(ride, sealed, fitting) {
  const beside = (d) => fitting.filter((e) => e.host !== d.host && !e.riders.some((r) => d.riders.includes(r)));
  const combinations = function* () {
    for (const d of fitting) {
      const next = beside(d);
      if (!next.length) yield [d];
      for (const e of next) yield [d, e];
    }
  };
  let first = null;
  for (const made of combinations()) {
    first ??= made;
    if (!bruteIsBeaten(ride, sealed, fitting, made)) return { made, lasts: true };
  }
  return { made: first ?? [], lasts: !first };
}

for (const [hostCount, riderCount, rides] of [[2, 2, 3000], [1, 2, 500], [2, 1, 500], [2, 4, 300]]) {
  test(`${rides} random rides, ${hostCount} by ${riderCount}, agree with the separate check`, () => {
    const random = randomFrom(20261228 + hostCount * 10 + riderCount);
    const seen = [0, 0, 0];
    const whys = new Set();
    for (let i = 0; i < rides; i++) {
      const { ride, sealed } = freeze(randomWeek(random, hostCount, riderCount));
      const offers = listOffers(ride);
      const fitting = offers.filter((o) => !bruteKinds(ride, sealed, o).length);
      const { deals, lasts, without } = findDeals(ride, sealed);
      const made = deals.map((d) => d.offer);
      seen[made.length]++;

      // Nobody is in two deals, everyone in a deal accepts it, and no listed deal suits all its shops better.
      const members = made.flatMap((o) => [o.host, ...o.riders]);
      assert.equal(new Set(members).size, members.length);
      assert.ok(made.every((o) => !bruteKinds(ride, sealed, o).length));
      assert.equal(made.length > 0, fitting.length > 0);
      assert.equal(lasts, !bruteIsBeaten(ride, sealed, fitting, made));

      const expected = bruteDeals(ride, sealed, fitting);
      assert.deepEqual({ made, lasts }, expected);
      for (const d of deals) assert.deepEqual(offers[d.position - 1], d.offer);

      const left = [...ride.hosts, ...ride.riders].map((p) => p.id).filter((id) => !members.includes(id));
      assert.deepEqual(without, Object.fromEntries(left.map((id) => [id, bruteReason(ride, sealed, offers, id)])));
      for (const reason of Object.values(without)) {
        whys.add([reason.why, reason.own, reason.need].join(' '));
        // Only these words may appear in a reason: no shop, no number.
        const words = Object.values(reason).flat();
        assert.ok(words.every((w) => [true, false, 'limits', 'other-deal', 'any', 'all', ...KINDS].includes(w)));
      }
      for (const o of offers.slice(0, 20)) assert.equal(accepts(ride, sealed, o), !bruteKinds(ride, sealed, o).length);
    }
    // The random rides must reach every ending, or this test proves little.
    if (hostCount === 2 && riderCount > 1) {
      assert.ok(seen.every((n) => n > rides / 50), JSON.stringify(seen));
      assert.deepEqual(whys, new Set(['other-deal  ', 'limits true any', 'limits true all', 'limits false any', 'limits false all']));
    }
  });
}

test('RULES goes up whenever the same limits would end in another result', () => {
  const random = randomFrom(76);
  const hash = createHash('sha256');
  for (let i = 0; i < 400; i++) {
    const { ride, sealed } = randomWeek(random, 2, i % 10 ? 2 : 4);
    const { deals, lasts, without } = findDeals(ride, sealed);
    const terms = deals.map(({ offer: o }) => [o.host, ...o.riders].map((id) => termsFor(ride, sealed, o, id)));
    hash.update(JSON.stringify([deals, lasts, without, terms]));
  }
  // If this fails, the rules have changed: add 1 to RULES in deal.mjs, so that open rides are canceled, and put the new hash here.
  assert.deepEqual([RULES, hash.digest('hex').slice(0, 16)], [1, 'eb3bbf844eeb610b']);
});
