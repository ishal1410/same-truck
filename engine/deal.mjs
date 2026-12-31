// The deal rules. Pure functions: no imports, no clock, no randomness beyond the ride's public seed.
// Money is integer cents. The rules in words are in docs/SPEC.md, section 3.

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const WINDOWS = ['morning', 'midday', 'afternoon'];
const KINDS = ['cost', 'time', 'room', 'bill', 'distance'];

export const FEE_STEPS = Array.from({ length: 19 }, (_, i) => 50 + 25 * i); // 50, 75, ... 500

// IRS business mileage rate for 2027 (IR-2026-155), read December 28, 2026.
// https://www.irs.gov/newsroom/irs-sets-an-increase-in-the-business-standard-mileage-rate-to-76-point-5-cents-per-mile-for-2027
export const DRIVE_CENTS_PER_MILE = 76.5;

// The number of these rules. A ride keeps the number it was started under, and the dock cancels it when the two differ.
// Add 1 with every change that could end the same ride another way, the mileage rate included; a test watches this.
export const RULES = 1;

// The list doubles with every small shop, so a ride has a fixed largest size: 5,130 deals.
export const MOST = { hosts: 2, riders: 4, truckDays: 3 };

const WHOLE_NUMBERS = {
  rider: { cases: [1, 400], orderCents: [1, 100_000_000], maxCostCents: [0, 100_000], maxMiles: [0, 1000] },
  host: { roomCases: [1, 100_000], minFeeCents: [0, 100_000], maxBillCents: [1, 100_000_000] },
};

export function checkLimits(role, limits) {
  if (role !== 'rider' && role !== 'host') return { ok: false, field: 'role', reason: 'must be rider or host' };
  if (!limits || typeof limits !== 'object' || Array.isArray(limits)) {
    return { ok: false, field: 'limits', reason: 'must be a set of limits' };
  }
  const clean = {};
  for (const [field, [low, high]] of Object.entries(WHOLE_NUMBERS[role])) {
    const value = limits[field];
    if (!Number.isInteger(value) || value < low || value > high) {
      return { ok: false, field, reason: `must be a whole number from ${low} to ${high}` };
    }
    clean[field] = value;
  }
  for (const [field, allowed] of [['days', DAYS], ['windows', WINDOWS]]) {
    const value = limits[field];
    if (!Array.isArray(value) || !value.length || !value.every((v) => allowed.includes(v))) {
      return { ok: false, field, reason: `must name at least one of: ${allowed.join(', ')}` };
    }
    clean[field] = allowed.filter((v) => value.includes(v));
  }
  return { ok: true, limits: clean };
}

// Repeatable numbers from 0 to 1. The generator is sfc32 (Chris Doty-Humphrey, PractRand): the 32 hex digits of the
// seed fill all of its 128 bits, and the first rounds are thrown away so that every digit reaches every number.
function numbersFrom(seed) {
  if (!/^[0-9a-f]{32}$/.test(seed)) throw new RangeError('the seed must be 32 hex digits');
  let [a, b, c, count] = [0, 8, 16, 24].map((i) => parseInt(seed.slice(i, i + 8), 16) | 0);
  const next = () => {
    const t = (((a + b) | 0) + count) | 0;
    count = (count + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (((c << 21) | (c >>> 11)) + t) | 0;
    return (t >>> 0) / 2 ** 32;
  };
  for (let i = 0; i < 20; i++) next();
  return next;
}

function shuffle(list, next) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// Every possible deal, from public facts only, in one array per number of small shops: the most first.
function writeOffers({ hosts, riders }) {
  if (!hosts.length || hosts.length > MOST.hosts || !riders.length || riders.length > MOST.riders
    || hosts.some((h) => !h.truckDays.length || h.truckDays.length > MOST.truckDays)) {
    throw new RangeError(`a ride takes 1 to ${MOST.hosts} trucks, 1 to ${MOST.riders} small shops and 1 to ${MOST.truckDays} truck days`);
  }
  const riderIds = riders.map((r) => r.id).sort();
  const bySize = riderIds.map(() => []);
  for (const host of hosts.toSorted((a, b) => (a.id < b.id ? -1 : 1))) {
    for (let mask = 1; mask < 2 ** riderIds.length; mask++) {
      const group = riderIds.filter((_, i) => mask & (1 << i));
      for (const day of DAYS.filter((d) => host.truckDays.includes(d))) {
        for (const window of WINDOWS) {
          for (const feeCents of FEE_STEPS) {
            bySize[group.length - 1].push({ host: host.id, riders: [...group], day, window, feeCents });
          }
        }
      }
    }
  }
  return bySize.reverse();
}

// Takes no limits, so the order cannot depend on them.
export function listOffers(ride) {
  const next = numbersFrom(ride.seed);
  return writeOffers(ride).flatMap((offers) => shuffle(offers, next));
}

export const driveCents = (miles) => Math.round(2 * miles * DRIVE_CENTS_PER_MILE);

const members = ({ host, riders }) => [host, ...riders];
// Reasons look only at these deals: a second small shop can only add obstacles, and its limits must not show in a reason.
const alone = (id) => (offer) => offer.riders.length === 1 && members(offer).includes(id);
const sum = (ids, sealed, field) => ids.reduce((total, id) => total + sealed[id][field], 0);

// What one shop's own limits put in the way of one deal, going by public facts alone.
function ownObstacles(ride, id, limits, { host, day, window, feeCents }) {
  const kinds = [];
  if (id === host) {
    if (feeCents < limits.minFeeCents) kinds.push('cost');
  } else {
    const miles = ride.miles[id][host];
    if (feeCents * limits.cases + driveCents(miles) > limits.maxCostCents * limits.cases) kinds.push('cost');
    // Written as "not within" so that an unknown distance counts as too far.
    if (!(miles <= limits.maxMiles)) kinds.push('distance');
  }
  if (!limits.days.includes(day) || !limits.windows.includes(window)) kinds.push('time');
  return kinds;
}

// Everything that stands in the way of one deal. Empty means everyone in it says yes.
function obstacles(ride, sealed, offer) {
  const found = ownObstacles(ride, offer.host, sealed[offer.host], offer);
  for (const id of offer.riders) found.push(...ownObstacles(ride, id, sealed[id], offer));
  if (sum(offer.riders, sealed, 'cases') > sealed[offer.host].roomCases) found.push('room');
  if (sum(offer.riders, sealed, 'orderCents') > sealed[offer.host].maxBillCents) found.push('bill');
  return found.length ? KINDS.filter((kind) => found.includes(kind)) : found;
}

export function accepts(ride, sealed, offer) {
  return obstacles(ride, sealed, offer).length === 0;
}

// How much better off each shop in a deal is, in cents a week. A shop without a deal gains 0.
function gains(ride, sealed, { host, riders, feeCents }) {
  const gain = { [host]: (feeCents - sealed[host].minFeeCents) * sum(riders, sealed, 'cases') };
  for (const id of riders) {
    gain[id] = (sealed[id].maxCostCents - feeCents) * sealed[id].cases - driveCents(ride.miles[id][host]);
  }
  return gain;
}

export function findDeals(ride, sealed) {
  const everyone = [...ride.hosts, ...ride.riders].map(({ id }) => id);
  if (!everyone.every((id) => Object.hasOwn(sealed, id))) throw new Error('every party must have sealed its limits first');
  const offers = listOffers(ride);
  const inTheWay = offers.map((offer) => obstacles(ride, sealed, offer));
  const fitting = offers.filter((_, i) => !inTheWay[i].length);
  const { made, lasts } = combine(fitting, (offer) => gains(ride, sealed, offer));

  const without = {};
  for (const id of everyone.filter((party) => !made.some((offer) => members(offer).includes(party)))) {
    without[id] = fitting.some(alone(id))
      ? { why: 'other-deal' }
      : ownReason(ride, offers, id, sealed[id]) ?? reasonFrom(inTheWay.filter((_, i) => alone(id)(offers[i])), false);
  }
  // position counts from 1: "number 37 on the list".
  return { deals: made.map((offer) => ({ offer, position: offers.indexOf(offer) + 1 })), lasts, without };
}

// Goes down the list for the first deal, with one beside it when one can run, that would last.
function combine(fitting, gainsOf) {
  // Day and window change nobody's gain, so the first deal for each set of shops and fee stands for the rest.
  const distinct = new Map();
  for (const offer of fitting) {
    const key = JSON.stringify([offer.host, offer.riders, offer.feeCents]);
    if (!distinct.has(key)) distinct.set(key, { offer, gain: gainsOf(offer) });
  }
  const list = [...distinct.values()];
  const beats = (rival, gain) => members(rival.offer).every((id) => rival.gain[id] > (gain[id] ?? 0));
  const besideOf = ({ offer }) => list.filter(
    (other) => other.offer.host !== offer.host && !other.offer.riders.some((id) => offer.riders.includes(id)),
  );
  for (const first of list) {
    // A second deal only adds gains, so only what beats the first deal alone can beat the two together.
    const rivals = list.filter((rival) => beats(rival, first.gain));
    const beside = besideOf(first);
    if (!beside.length && !rivals.length) return { made: [first.offer], lasts: true };
    const second = beside.find((other) => !rivals.some((rival) => beats(rival, { ...first.gain, ...other.gain })));
    if (second) return { made: [first.offer, second.offer], lasts: true };
  }
  if (!list.length) return { made: [], lasts: true };
  return { made: [list[0], ...besideOf(list[0]).slice(0, 1)].map(({ offer }) => offer), lasts: false };
}

// Before the draw is known the deals are read in the order they are written.
export function ownLimits(ride, partyId, limits) {
  return ownReason(ride, ride.seed ? listOffers(ride) : writeOffers(ride).flat(), partyId, limits);
}

function ownReason(ride, offers, id, limits) {
  const inTheWay = offers.filter(alone(id)).map((offer) => ownObstacles(ride, id, limits, offer));
  return inTheWay.every((kinds) => kinds.length) ? reasonFrom(inTheWay, true) : null;
}

function reasonFrom(inTheWay, own) {
  const single = inTheWay.filter((kinds) => kinds.length === 1).flat();
  const nearest = Math.min(...inTheWay.map((kinds) => kinds.length));
  const named = single.length ? single : inTheWay.find((kinds) => kinds.length === nearest);
  return { why: 'limits', own, need: single.length ? 'any' : 'all', kinds: KINDS.filter((kind) => named.includes(kind)) };
}

// Copies out only what the party may see. Nothing here reads a top cost, lowest fee, room, bill, day, window or distance limit.
export function termsFor(ride, sealed, offer, partyId) {
  const { host: hostId, riders: riderIds, day, window, feeCents } = offer;
  const publicFacts = ({ id, name, town }) => ({ id, name, town });
  const host = publicFacts(ride.hosts.find((h) => h.id === hostId));
  const riders = ride.riders.filter((r) => riderIds.includes(r.id));
  if (partyId === hostId) {
    const cases = sum(riderIds, sealed, 'cases');
    return {
      role: 'host', host, day, window, feeCents,
      riders: riders.map((r) => ({
        ...publicFacts(r), cases: sealed[r.id].cases, orderCents: sealed[r.id].orderCents,
      })),
      cases, orderCents: sum(riderIds, sealed, 'orderCents'), weeklyFeeCents: feeCents * cases,
    };
  }
  if (!riderIds.includes(partyId)) return null;
  const { cases } = sealed[partyId];
  return {
    role: 'rider', host, day, window, feeCents, cases, weeklyFeeCents: feeCents * cases,
    weeklyDriveCents: driveCents(ride.miles[partyId][hostId]),
    others: riders.filter((r) => r.id !== partyId).map((r) => r.name),
  };
}
