// Runs the deal rules on 10,000 made-up weeks and writes sim/results.json.
// Usage: node sim/run.mjs
// These numbers show how the rules behave. They do not measure what any real shop would save.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { accepts, DRIVE_CENTS_PER_MILE, driveCents, FEE_STEPS, findDeals, MOST, termsFor } from '../engine/deal.mjs';

const SEED = 20270111;
const WEEKS = 10_000;
// The leak test replays every possible limit, so it uses fewer weeks: the first ones in which small1 and
// truck1 fit on everything but the fee. In other weeks there is nothing to split and little to learn.
const LEAK_WEEKS = 100;
const RIDES = 4; // how many rides the nosy party gets in the repeated test

// Every range is made up. "Guess" means we found no source for it. Values are drawn evenly between the ends.
const RANGES = {
  // A small shop's weekly order. Shops the 2017 North Dakota survey calls small sell under $5,000 a week.
  orderDollars: [500, 3500],
  // Wholesale value of one case of shelf goods. Guess.
  dollarsPerCase: [20, 40],
  // The most a small shop pays per case, fee and own drive together, in 5-cent steps. Guess: roughly 7 to 15 percent
  // of a case's value. Drawn apart from that value, so a single shop can fall outside those percentages.
  maxCostCents: [150, 600],
  // The least a shop with a truck takes per case, in 5-cent steps. Guess: a few minutes of paid handling.
  minFeeCents: [50, 250],
  // Road miles. The three real pairs in docs/FACTS.md are about 12, 15.5 and 21 miles apart.
  miles: [8, 35],
  // The farthest a small shop drives one way. Guess, set so that some pairs are too far apart.
  maxMiles: [15, 50],
  // Spare floor space at the shop with a truck, in cases. Guess, from one small order to two large ones.
  roomCases: [60, 300],
  // The most extra order value it will carry until it is paid back. Guess, same reasoning.
  maxBillDollars: [1500, 8000],
};
// 40 of the shops in that survey said weekly deliveries and 10 said other, up to 3 a week: mostly one truck day.
const SECOND_TRUCK_DAY = 0.25;
// Chance that a party is free on a given day, or in a given part of the day. Guess.
const FREE_DAY = 0.7;
const FREE_WINDOW = 0.6;

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const WINDOWS = ['morning', 'midday', 'afternoon'];
const KINDS = ['cost', 'time', 'room', 'bill', 'distance'];

const steps = ([low, high]) => Array.from({ length: (high - low) / 5 + 1 }, (_, i) => low + 5 * i);
export const GRIDS = { maxCostCents: steps(RANGES.maxCostCents), minFeeCents: steps(RANGES.minFeeCents) };

// mulberry32: small, repeatable, good enough for made-up shops.
function randomFrom(state) {
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

const newSeed = (random) => Array.from({ length: 32 }, () => Math.floor(random() * 16).toString(16)).join('');

export function makeWeek(number) {
  const random = randomFrom(Math.imul(SEED + number, 0x9e3779b1));
  const int = ([low, high]) => low + Math.floor(random() * (high - low + 1));
  const pick = (list) => list[int([0, list.length - 1])];
  const free = (list, chance) => {
    const some = list.filter(() => random() < chance);
    return some.length ? some : [pick(list)];
  };
  const hosts = ['truck1', 'truck2'].map((id) => {
    const first = pick(DAYS);
    const second = random() < SECOND_TRUCK_DAY ? pick(DAYS) : first;
    return { id, name: id, town: id, truckDays: DAYS.filter((d) => d === first || d === second) };
  });
  const riders = ['small1', 'small2'].map((id) => ({ id, name: id, town: id }));
  const miles = Object.fromEntries(
    riders.map((r) => [r.id, Object.fromEntries(hosts.map((h) => [h.id, int(RANGES.miles)]))]),
  );
  const sealed = {};
  for (const { id } of riders) {
    const dollars = int(RANGES.orderDollars);
    sealed[id] = {
      cases: Math.round(dollars / int(RANGES.dollarsPerCase)), orderCents: dollars * 100,
      maxCostCents: pick(GRIDS.maxCostCents), maxMiles: int(RANGES.maxMiles),
      days: free(DAYS, FREE_DAY), windows: free(WINDOWS, FREE_WINDOW),
    };
  }
  for (const { id } of hosts) {
    sealed[id] = {
      roomCases: int(RANGES.roomCases), minFeeCents: pick(GRIDS.minFeeCents),
      maxBillCents: int(RANGES.maxBillDollars) * 100,
      days: free(DAYS, FREE_DAY), windows: free(WINDOWS, FREE_WINDOW),
    };
  }
  return { ride: { id: `week${number}`, seed: newSeed(random), hosts, riders, miles }, sealed };
}

// ---- What a nosy party can learn ----
// The nosy party here already knows every limit of every shop except one money limit. It tries each value that limit
// could have, replays the public rules, and keeps the values that would have shown it exactly what it saw. The fewer
// values left, the bigger the leak.

// What these parties see of our result: for each, its own terms with their place on the list, or its own reason.
export function partyView(ride, sealed, parties) {
  const { deals, lasts, without } = findDeals(ride, sealed);
  return JSON.stringify(parties.map((id) => {
    const deal = deals.find(({ offer }) => offer.host === id || offer.riders.includes(id));
    return deal ? { terms: termsFor(ride, sealed, deal.offer, id), position: deal.position, lasts } : without[id];
  }));
}

const driveOnACase = (ride, sealed) => driveCents(ride.miles.small1.truck1) / sealed.small1.cases;

// The simple rule for one small shop and one shop with a truck: if all else fits and the highest fee the small shop
// can pay, its drive counted, is at least the lowest fee, the fee is halfway between the two.
export function splitView(ride, sealed) {
  if (!fitButForTheFee({ ride, sealed })) return 'something else is in the way';
  const highest = Math.floor(sealed.small1.maxCostCents - driveOnACase(ride, sealed));
  if (highest < sealed.truck1.minFeeCents) return 'the fees do not meet';
  return String(Math.floor((highest + sealed.truck1.minFeeCents) / 2));
}

function fitButForTheFee({ ride, sealed: { small1, truck1 } }) {
  const anyFee = { small1: { ...small1, maxCostCents: 100_000 }, truck1: { ...truck1, minFeeCents: 0 } };
  return ride.hosts[0].truckDays.some((day) => WINDOWS.some(
    (window) => accepts(ride, anyFee, { host: 'truck1', riders: ['small1'], day, window, feeCents: 0 }),
  ));
}

function stillPossible(ride, sealed, { target, field, left, view, parties }) {
  const seen = view(ride, sealed, parties);
  return left.filter((value) => view(ride, { ...sealed, [target]: { ...sealed[target], [field]: value } }, parties) === seen);
}

// The values still possible after each ride. Each ride has a new draw. In the first ride the nosy party uses its real
// limits. After that it probes: it sets its own money limit so that the two just meet at the middle of what is left,
// while everybody else seals the same limits again.
export function learn({ ride, sealed }, { nosy, target, field, rides, view }) {
  const random = randomFrom(parseInt(ride.seed.slice(0, 8), 16));
  const drive = driveOnACase(ride, sealed);
  let left = GRIDS[field];
  const history = [];
  for (let k = 0; k < rides; k++) {
    if (left.length > 1) {
      const middle = left[left.length >> 1];
      const probe = nosy === 'small1' ? { maxCostCents: Math.ceil(middle + drive) } : { minFeeCents: Math.max(0, Math.floor(middle - drive)) };
      const limits = k ? { ...sealed, [nosy]: { ...sealed[nosy], ...probe } } : sealed;
      const thisRide = k ? { ...ride, seed: newSeed(random) } : ride;
      left = stillPossible(thisRide, limits, { target, field, left, view, parties: [nosy] });
    }
    history.push(left);
  }
  return history;
}

// One person starts a ride with the real shop and plays all the others. Its shops are next door, always
// open and fit everything else, so only money can be in the way. Their money limits are spread over the possible values:
// the strongest of the set-ups we tried, but not proven to be the strongest there is.
export function onePerson({ ride, sealed }, { target, field }) {
  const time = { days: DAYS, windows: WINDOWS };
  const spread = (n) => Array.from({ length: n }, (_, i) => GRIDS[field][Math.round(((i + 1) * (GRIDS[field].length - 1)) / (n + 1))]);
  const fake = (n, facts) => Array.from({ length: n }, (_, i) => ({ id: `fake${i + 1}`, name: 'fake', town: 'fake', ...facts }));
  const [truck] = ride.hosts;
  const againstTruck = target === 'truck1';
  const hosts = againstTruck ? [truck] : fake(MOST.hosts, { truckDays: truck.truckDays });
  const riders = againstTruck ? fake(MOST.riders) : [ride.riders[0]];
  const played = (againstTruck ? riders : hosts).map(({ id }) => id);
  const limits = spread(played.length).map((cents) => (againstTruck
    ? { cases: 10, orderCents: 100, maxCostCents: cents, maxMiles: 0, ...time }
    : { roomCases: 100_000, minFeeCents: cents, maxBillCents: 100_000_000, ...time }));
  const attack = {
    ride: { ...ride, hosts, riders, miles: Object.fromEntries(riders.map((r) => [r.id, Object.fromEntries(hosts.map((h) => [h.id, 0]))])) },
    sealed: { [target]: sealed[target], ...Object.fromEntries(played.map((id, i) => [id, limits[i]])) },
    played,
  };
  const left = stillPossible(attack.ride, attack.sealed, { target, field, left: GRIDS[field], view: partyView, parties: played });
  return { ...attack, left };
}

// The same person under the simple rule: one shop next door that takes any price. The two always meet.
function onePersonSplit({ ride, sealed }, { nosy, target, field }) {
  const greedy = nosy === 'small1' ? { maxCostCents: 100_000 } : { minFeeCents: 0 };
  return stillPossible(
    { ...ride, miles: { small1: { truck1: 0 } } }, { ...sealed, [nosy]: { ...sealed[nosy], ...greedy } },
    { target, field, left: GRIDS[field], view: splitView },
  );
}

// ---- Counting ----

const round = (x) => Number(x.toFixed(4));
const share = (part, whole) => (whole ? round(part / whole) : null);
const total = (list) => list.reduce((a, b) => a + b, 0);
export const median = (list) => (list.length ? list.toSorted((a, b) => a - b)[list.length >> 1] : null);

// Rule 4 of the spec, in cents a week.
export function gainsOf(ride, sealed, { host, riders, feeCents }) {
  return {
    host: (feeCents - sealed[host].minFeeCents) * total(riders.map((id) => sealed[id].cases)),
    riders: riders.map((id) => (sealed[id].maxCostCents - feeCents) * sealed[id].cases - driveCents(ride.miles[id][host])),
  };
}

// 0 = the lowest listed fee that everyone in this deal would accept, 1 = the highest. Null when only one fee fits.
export function feePosition(ride, sealed, offer) {
  const fees = FEE_STEPS.filter((feeCents) => accepts(ride, sealed, { ...offer, feeCents }));
  return fees.length > 1 ? (offer.feeCents - fees[0]) / (fees.at(-1) - fees[0]) : null;
}

export function describe(cases) {
  return {
    cases: cases.length,
    foundExactly: share(cases.filter((left) => left.length === 1).length, cases.length),
    medianRangeLeftCents: median(cases.map((left) => left.at(-1) - left[0])),
  };
}

function leakOf(weeks, ask) {
  const under = (view, single) => {
    const histories = weeks.map((week) => learn(week, { ...ask, rides: RIDES, view }));
    return {
      oneResult: describe(histories.map((h) => h[0])),
      afterRepeatedRides: Object.fromEntries([2, RIDES].map((n) => [n, describe(histories.map((h) => h[n - 1]))])),
      onePersonPlayingAllTheOthersInOneRide: describe(weeks.map(single)),
    };
  };
  const grid = GRIDS[ask.field];
  return {
    rangeBeforeCents: grid.at(-1) - grid[0],
    ourRule: under(partyView, (week) => onePerson(week, ask).left),
    splitTheDifference: under(splitView, (week) => onePersonSplit(week, ask)),
  };
}

export function simulate({ weeks, leakWeeks }) {
  const leakSample = [];
  const all = Array.from({ length: weeks }, (_, i) => {
    const week = makeWeek(i);
    week.result = findDeals(week.ride, week.sealed);
    if (leakSample.length < leakWeeks && fitButForTheFee(week)) leakSample.push(week);
    return week;
  });
  const count = (list) => ({ weeks: list.length, share: share(list.length, weeks) });
  const withDeals = (n) => all.filter((w) => w.result.deals.length === n);
  const made = all.flatMap((w) => w.result.deals.map(({ offer }) => ({ ...w, offer })));

  const ridersIn = all.map((w) => total(w.result.deals.map(({ offer }) => offer.riders.length)));
  const riding = total(ridersIn);
  const reasons = all.flatMap(({ ride, result }) => ride.riders.map(({ id }) => result.without[id]).filter(Boolean));
  const because = (test) => {
    const list = reasons.filter(test);
    const named = (need) => {
      const some = list.filter((r) => r.need === need);
      return { shops: some.length, naming: Object.fromEntries(KINDS.map((kind) => [kind, some.filter((r) => r.kinds.includes(kind)).length])) };
    };
    return { shops: list.length, share: share(list.length, reasons.length), changingOneIsEnough: named('any'), allMustChange: named('all') };
  };
  const otherDeal = reasons.filter((r) => r.why === 'other-deal').length;

  const gains = made.map((d) => gainsOf(d.ride, d.sealed, d.offer));
  const smallGains = gains.flatMap((g) => g.riders);
  const toSmall = total(smallGains);
  const toTruck = total(gains.map((g) => g.host));
  const positions = made.map((d) => feePosition(d.ride, d.sealed, d.offer)).filter((p) => p !== null);

  return {
    note: 'Made-up shops and prices. This shows how the rules behave, not what a real shop would save.',
    seed: SEED,
    weeks,
    inputs: {
      ...RANGES, secondTruckDay: SECOND_TRUCK_DAY, freeDay: FREE_DAY, freeWindow: FREE_WINDOW,
      driveCentsPerMile: DRIVE_CENTS_PER_MILE, shopsWithATruck: 2, smallShops: 2,
    },
    // The first three add up to all weeks. The fourth is counted inside the second and third.
    endings: {
      nothingFits: count(withDeals(0)),
      oneDeal: count(withDeals(1)),
      twoDeals: count(withDeals(2)),
      madeButNotLasting: count(all.filter((w) => !w.result.lasts)),
    },
    smallShops: {
      riding: { shops: riding, share: share(riding, 2 * weeks) },
      weeksWithRiders: Object.fromEntries(['none', 'one', 'two'].map((word, n) => [word, ridersIn.filter((r) => r === n).length])),
      withoutADeal: {
        shops: reasons.length,
        reasons: {
          otherDeal: { shops: otherDeal, share: share(otherDeal, reasons.length) },
          itsOwnLimits: because((r) => r.own === true),
          allLimitsTogether: because((r) => r.own === false),
        },
      },
    },
    gainInDeals: {
      // "Gain" is rule 4: measured from each shop's own limits, small shops after the cost of driving.
      shareToSmallShops: share(toSmall, toSmall + toTruck),
      shareToShopsWithATruck: share(toTruck, toSmall + toTruck),
      medianCentsPerWeek: { smallShop: median(smallGains), shopWithATruck: median(gains.map((g) => g.host)) },
    },
    drawnFee: {
      scale: '0 is the lowest listed fee that everyone in the deal would accept, 1 is the highest.',
      deals: positions.length,
      mean: positions.length ? round(total(positions) / positions.length) : null,
      dealsWithOnlyOnePossibleFee: made.length - positions.length,
    },
    leak: {
      method: 'The nosy party knows every limit of every shop except one money limit, in 5-cent steps. In repeated rides everyone else seals the same limits again. One person playing all the others has two trucks against a real small shop, or four small shops against a real truck. A cleverer person could learn more.',
      notMeasured: 'Hours. Three made-up small shops, each free in one part of the day, can read from their reasons which parts of the day suit a truck.',
      sample: 'Weeks in which this small shop and this shop with a truck fit on everything but the fee.',
      weeks: leakSample.length,
      lowestFeeOfTheShopWithATruck: leakOf(leakSample, { nosy: 'small1', target: 'truck1', field: 'minFeeCents' }),
      topCostOfTheSmallShop: leakOf(leakSample, { nosy: 'truck1', target: 'small1', field: 'maxCostCents' }),
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = fileURLToPath(new URL('results.json', import.meta.url));
  writeFileSync(file, `${JSON.stringify(simulate({ weeks: WEEKS, leakWeeks: LEAK_WEEKS }), null, 2)}\n`);
  console.log(`wrote ${file}`);
}
