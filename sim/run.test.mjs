import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWeek, simulate, learn, onePerson, partyView, splitView, feePosition, gainsOf, median, describe, GRIDS } from './run.mjs';
import { checkLimits, findDeals, listOffers } from '../engine/deal.mjs';

const TARGETS = [['small1', 'truck1', 'minFeeCents'], ['truck1', 'small1', 'maxCostCents']];

test('made-up shops have valid limits, and every week has its own valid seed', () => {
  const seeds = new Set();
  for (let i = 0; i < 300; i++) {
    const { ride, sealed } = makeWeek(i);
    seeds.add(ride.seed);
    assert.doesNotThrow(() => listOffers(ride));
    for (const [side, role] of [['hosts', 'host'], ['riders', 'rider']]) {
      for (const { id } of ride[side]) assert.deepEqual(checkLimits(role, sealed[id]), { ok: true, limits: sealed[id] });
    }
  }
  assert.equal(seeds.size, 300);
  assert.deepEqual([GRIDS.maxCostCents[0], GRIDS.maxCostCents.at(-1)], [150, 600]);
});

test('same seed, same results; the counts add up', () => {
  const results = simulate({ weeks: 200, leakWeeks: 4 });
  assert.deepEqual(simulate({ weeks: 200, leakWeeks: 4 }), results);
  const { nothingFits, oneDeal, twoDeals, madeButNotLasting } = results.endings;
  assert.equal(nothingFits.weeks + oneDeal.weeks + twoDeals.weeks, 200);
  assert.ok(madeButNotLasting.weeks <= oneDeal.weeks + twoDeals.weeks);
  const { riding, weeksWithRiders: { none, one, two }, withoutADeal } = results.smallShops;
  assert.equal(none + one + two, 200);
  assert.equal(none, nothingFits.weeks);
  assert.equal(riding.shops, one + 2 * two);
  assert.equal(riding.shops + withoutADeal.shops, 400);
  const { otherDeal, itsOwnLimits, allLimitsTogether } = withoutADeal.reasons;
  assert.equal(otherDeal.shops + itsOwnLimits.shops + allLimitsTogether.shops, withoutADeal.shops);
  const { shareToSmallShops, shareToShopsWithATruck } = results.gainInDeals;
  assert.ok(Math.abs(shareToSmallShops + shareToShopsWithATruck - 1) < 0.001);
  const { mean } = results.drawnFee;
  assert.ok(mean >= 0 && mean <= 1);
});

test('hand-worked: where the drawn fee lands between the lowest and the highest that fit', () => {
  const all = { days: ['tue'], windows: ['midday'] };
  const ride = { hosts: [{ id: 'truck1', truckDays: ['tue'] }], riders: [{ id: 'small1' }], miles: { small1: { truck1: 10 } } };
  // The drive is 1,530 cents, or 38.25 on each of 40 cases: fees from 100 to 200 fit.
  const sealed = {
    small1: { cases: 40, orderCents: 1, maxCostCents: 239, maxMiles: 10, ...all }, truck1: { roomCases: 40, minFeeCents: 90, maxBillCents: 1, ...all },
  };
  const at = (feeCents) => feePosition(ride, sealed, { host: 'truck1', riders: ['small1'], day: 'tue', window: 'midday', feeCents });
  assert.deepEqual([100, 125, 200].map(at), [0, 0.25, 1]);
  sealed.small1.maxCostCents = 139;
  assert.equal(at(100), null); // only one fee fits: it has no place between two ends
});

test('hand-worked: what each shop in a deal gains in a week, the drive counted', () => {
  // 10 miles cost 1,530 cents there and back, 5 miles cost 765.
  const ride = { miles: { small1: { truck1: 10 }, small2: { truck1: 5 } } };
  const sealed = { small1: { cases: 40, maxCostCents: 238 }, small2: { cases: 10, maxCostCents: 300 }, truck1: { minFeeCents: 90 } };
  assert.deepEqual(gainsOf(ride, sealed, { host: 'truck1', riders: ['small1', 'small2'], feeCents: 100 }), { host: 500, riders: [3990, 1235] });
});

test('hand-worked: the middle case, and what a list of remaining values says', () => {
  assert.equal(median([30, 5, 20]), 20);
  assert.equal(median([4, 1, 3, 2]), 3, 'of an even number, the upper of the two in the middle');
  assert.equal(median([]), null);
  assert.deepEqual(describe([[5], [5, 10], [0, 5, 10, 15]]), { cases: 3, foundExactly: 0.3333, medianRangeLeftCents: 5 });
});

test('every kind in a reason is counted, not only the first', () => {
  const { reasons } = simulate({ weeks: 200, leakWeeks: 0 }).smallShops.withoutADeal;
  const all = Array.from({ length: 200 }, (_, i) => makeWeek(i)).flatMap(({ ride, sealed }) => {
    const { without } = findDeals(ride, sealed);
    return ['small1', 'small2'].map((id) => without[id]).filter((reason) => reason?.why === 'limits');
  });
  for (const [group, own] of [['itsOwnLimits', true], ['allLimitsTogether', false]]) {
    for (const [field, need] of [['changingOneIsEnough', 'any'], ['allMustChange', 'all']]) {
      const some = all.filter((reason) => reason.own === own && reason.need === need);
      const naming = { cost: 0, time: 0, room: 0, bill: 0, distance: 0 };
      for (const kind of some.flatMap((reason) => reason.kinds)) naming[kind] += 1;
      assert.deepEqual(reasons[group][field], { shops: some.length, naming });
    }
  }
});

test('a nosy party never rules out the true limit, and only narrows', () => {
  for (let i = 0; i < 4; i++) {
    for (const [nosy, target, field] of TARGETS) {
      const week = makeWeek(i);
      const left = learn(week, { nosy, target, field, rides: 4, view: partyView });
      assert.equal(left.length, 4);
      left.forEach((values, k) => {
        assert.ok(values.includes(week.sealed[target][field]));
        assert.ok(values.length <= (left[k - 1] ?? GRIDS[field]).length);
      });
    }
  }
});

test('a party sees its own terms or its own reason, and nothing about a deal it is not in', () => {
  const sees = { deal: 0, reason: 0 };
  for (let i = 0; i < 100; i++) {
    const { ride, sealed } = makeWeek(i);
    const [seen] = JSON.parse(partyView(ride, sealed, ['small1']));
    if (seen.terms) {
      sees.deal++;
      assert.deepEqual(Object.keys(seen), ['terms', 'position', 'lasts']);
      assert.equal(seen.terms.role, 'rider');
    } else {
      sees.reason++;
      assert.ok(['limits', 'other-deal'].includes(seen.why));
    }
  }
  assert.ok(sees.deal > 10 && sees.reason > 10, JSON.stringify(sees));
});

test('one person playing all the other shops: valid shops, and the true limit stays possible', () => {
  for (let i = 0; i < 20; i++) {
    const week = makeWeek(i);
    for (const [, target, field] of TARGETS) {
      const { ride, sealed, played, left } = onePerson(week, { target, field });
      assert.deepEqual([...ride.hosts, ...ride.riders].map((p) => p.id).filter((id) => id !== target), played);
      assert.deepEqual(sealed[target], week.sealed[target]);
      for (const [side, role] of [['hosts', 'host'], ['riders', 'rider']]) {
        for (const { id } of ride[side]) assert.equal(checkLimits(role, sealed[id]).ok, true);
      }
      assert.ok(left.includes(week.sealed[target][field]));
      assert.ok(left.length < GRIDS[field].length);
    }
  }
});

test('the note about hours is true: three made-up small shops read which parts of the day suit a truck', () => {
  const windows = ['morning', 'midday', 'afternoon'];
  for (let i = 0; i < 70; i++) {
    const open = windows.filter((_, k) => (((i % 7) + 1) >> k) & 1);
    const fakes = windows.map((id) => ({ id, name: id, town: id }));
    const ride = { ...makeWeek(i).ride, hosts: [{ id: 'truck', truckDays: ['tue'] }], riders: fakes, miles: Object.fromEntries(windows.map((id) => [id, { truck: 0 }])) };
    const sealed = { truck: { roomCases: 80, minFeeCents: 150, maxBillCents: 400_000, days: ['tue'], windows: open } };
    for (const id of windows) sealed[id] = { cases: 5, orderCents: 100, maxCostCents: 600, maxMiles: 0, days: ['tue'], windows: [id] };
    const { without } = findDeals(ride, sealed);
    assert.deepEqual(windows.filter((id) => without[id]?.why !== 'limits'), open);
  }
});

test('splitting the difference gives the other limit away in one deal, the drive counted', () => {
  const week = makeWeek(1);
  // Everything but the fee fits, so a deal turns on the two money limits alone.
  for (const id of ['small1', 'truck1']) Object.assign(week.sealed[id], { days: week.ride.hosts[0].truckDays, windows: ['midday'] });
  Object.assign(week.sealed.small1, { cases: 10, orderCents: 1, maxMiles: 1000, maxCostCents: 453 });
  week.ride.miles.small1.truck1 = 10; // 1,530 cents, or 153 a case: the highest fee it can pay is 300
  week.sealed.truck1.minFeeCents = 120;
  assert.equal(splitView(week.ride, week.sealed), '210');
  const ask = { nosy: 'small1', target: 'truck1', field: 'minFeeCents', rides: 1, view: splitView };
  assert.deepEqual(learn(week, ask), [[120]]);
  // No deal: all it learns is that the lowest fee is above its own highest fee.
  week.sealed.small1.maxCostCents = 253;
  assert.deepEqual(learn(week, ask), [GRIDS.minFeeCents.filter((fee) => fee > 100)]);
});
