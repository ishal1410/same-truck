// One ride, in one Durable Object. Everything it knows is a single stored record, so every change is
// one write: the deals are saved and the sealed limits are gone in the same step, or neither happens.
import { DurableObject } from 'cloudflare:workers';
import { checkLimits, findDeals, listOffers, RULES, termsFor } from '../../engine/deal.mjs';
import { checkHouseRules, sampleLimits } from './facts.mjs';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const REASONS = ['cooler', 'order', 'road', 'closed', 'rules', 'other'];
const HEX_KEY = /^[0-9a-f]{32}$/;

const encoder = new TextEncoder();
const randomHex = (bytes = 16) => crypto.getRandomValues(new Uint8Array(bytes)).toHex();
export const sha256 = async (text) => new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text))).toHex();
const hashOf = (value) => sha256(JSON.stringify(value));
const sameHash = (a, b) => crypto.subtle.timingSafeEqual(Uint8Array.fromHex(a), Uint8Array.fromHex(b));

const done = (body, http = 200) => ({ http, body: { ok: true, ...body } });
export const refuse = (http, reason, field) => ({ http, body: { ok: false, ...(field && { field }), reason } });
const noRide = () => refuse(404, 'there is no such ride, or it was deleted');
const rideClosed = () => refuse(410, 'this ride has closed');

// ---- Reading a record ----

const partiesOf = (record) => [
  ...record.hosts.map((shop) => ({ ...shop, role: 'host' })),
  ...record.riders.map((shop) => ({ ...shop, role: 'rider' })),
];
const happened = (record, what, id) => record.events.some((event) => event.what === what && (!id || event.party === id));
const running = (record) => (record.deals ?? []).filter(({ status }) => status === 'deal' || status === 'agreed');
const dealOf = (record, id) => record.deals?.find(({ host, riders }) => host === id || riders.includes(id));
const statusOf = (record, id) => (record.deals ? dealOf(record, id)?.status ?? 'none' : record.status);
// In a sample ride the dock plays every shop but the visitor's.
const playedByDock = (record, id) => Boolean(record.as) && id !== record.as;
const closingOf = (record) => (['open', 'settled'].includes(record.status) ? record.closesAt : null);

// The small shops answer first: these still have to, before the shop where the truck stops sees anything.
const waitingFor = (record, { riders }) => record.riders.filter(({ id }) => riders.includes(id) && !happened(record, 'approved', id));

// Finds the party a key belongs to. Every stored hash is compared, each in constant time.
async function partyWith(record, key) {
  const hash = await sha256(typeof key === 'string' ? key : '');
  return partiesOf(record).filter(({ id }) => record.keyHashes[id] && sameHash(hash, record.keyHashes[id]))[0];
}

// What one party may see of its own deal.
async function slipOf(record, id) {
  const status = record.status === 'expired' ? 'expired' : statusOf(record, id);
  const deal = dealOf(record, id);
  const slip = {
    status, terms: null, position: null, lasts: null, dealHash: null, approvals: [], waitingFor: [], houseRules: [], without: null, reason: null,
    closesAt: closingOf(record),
  };
  if (status === 'none') return { ...slip, without: record.without[id] };
  if (status === 'canceled') return { ...slip, reason: (deal ?? record).reason, closesAt: null };
  if (status === 'expired') return { ...slip, closesAt: null };
  if (status === 'open') return slip;
  slip.closesAt = deal.closesAt;
  if (id === deal.host) {
    slip.waitingFor = waitingFor(record, deal).map(({ name }) => name);
    if (slip.waitingFor.length) return slip;
  }
  const inDeal = partiesOf(record).filter((shop) => dealOf(record, shop.id) === deal);
  return {
    ...slip, terms: deal.terms[id], position: deal.position, lasts: record.lasts, dealHash: await hashOf(deal.terms[id]),
    approvals: inDeal.map((shop) => ({ id: shop.id, name: shop.name, approved: happened(record, 'approved', shop.id) })),
    houseRules: inDeal.filter((shop) => record.houseRules?.[shop.id]).map((shop) => ({ id: shop.id, name: shop.name, rules: record.houseRules[shop.id] })),
  };
}

// ---- Changing a record ----

const note = (record, what, party = null) => record.events.push({ at: Date.now(), what, party });

function cancelRide(record, reason, party) {
  note(record, 'canceled', party);
  Object.assign(record, { status: 'canceled', reason, closesAt: Date.now() + DAY_MS });
  delete record.sealed;
  delete record.lockHash;
  delete record.houseRules;
}

// The place on the list goes too: with the draw, it gives the day, the window and the fee back.
function endDeal(deal, status) {
  deal.status = status;
  delete deal.terms;
  delete deal.position;
}

function settle(record, limits) {
  const { deals, lasts, without } = findDeals(record, limits);
  const closesAt = Date.now() + 7 * DAY_MS;
  Object.assign(record, { status: 'settled', closesAt, lasts, without });
  record.deals = deals.map(({ offer, position }) => ({
    host: offer.host, riders: offer.riders, position, status: 'deal', closesAt,
    terms: Object.fromEntries([offer.host, ...offer.riders].map((id) => [id, termsFor(record, limits, offer, id)])),
  }));
  note(record, 'settled');
  for (const deal of record.deals) takeTurns(record, deal);
}

// Sample shops say yes when it is their turn: every deal that is made is inside their limits.
function takeTurns(record, deal) {
  const missing = (id) => !happened(record, 'approved', id);
  const sample = (id) => playedByDock(record, id) && missing(id);
  for (const id of deal.riders.filter(sample)) note(record, 'approved', id);
  if (deal.riders.some(missing)) return;
  if (sample(deal.host)) note(record, 'approved', deal.host);
  if (!missing(deal.host)) Object.assign(deal, { status: 'agreed', closesAt: Date.now() + 30 * DAY_MS });
}

// Without keys, limits, terms and reasons.
function expire({ id, hosts, riders, miles, seed, offers, offersHash, as, events, closesAt }) {
  return { id, hosts, riders, miles, seed, offers, offersHash, as, events, status: 'expired', closesAt: closesAt + 30 * DAY_MS };
}

// ---- The lock on sealed limits ----

const lockKey = (lock, use) => crypto.subtle.importKey('raw', Uint8Array.fromHex(lock), 'AES-GCM', false, [use]);
// Locking does not hide a length, so all limits are filled up with spaces to the same one. The longest take under 200.
const sameLength = (limits) => JSON.stringify(limits).padEnd(256);
const lockFor = (record, id, iv) => ({ name: 'AES-GCM', iv: Uint8Array.fromHex(iv), additionalData: encoder.encode(`${record.id}.${id}`) });

async function lockUp(record, id, limits, lock) {
  const iv = randomHex(12);
  const data = await crypto.subtle.encrypt(lockFor(record, id, iv), await lockKey(lock, 'encrypt'), encoder.encode(sameLength(limits)));
  return { iv, data: new Uint8Array(data).toHex() };
}

async function unlockAll(record, lock) {
  const key = await lockKey(lock, 'decrypt');
  const limits = {};
  for (const [id, { iv, data }] of Object.entries(record.sealed)) {
    limits[id] = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt(lockFor(record, id, iv), key, Uint8Array.fromHex(data))));
  }
  return limits;
}

export class Ride extends DurableObject {
  #turn = Promise.resolve();

  // One call after the other, so that nothing changes while a call waits for a hash.
  #alone(work) {
    this.#turn = this.#turn.then(work, work);
    return this.#turn;
  }

  // `as` is the sample shop the visitor plays, or null for a real ride.
  create(id, facts, as) {
    return this.#alone(async () => {
      const ride = { id, seed: randomHex(), ...facts };
      const list = listOffers(ride);
      const lock = randomHex();
      const keys = {};
      const views = {};
      const record = {
        ...ride, rules: RULES, offers: list.length, offersHash: await hashOf(list), as, status: 'open', closesAt: Date.now() + 7 * DAY_MS,
        events: [], keyHashes: {}, lockHash: await sha256(lock), sealed: {},
      };
      note(record, 'started');
      for (const { id: party } of partiesOf(ride)) {
        const key = randomHex();
        record.keyHashes[party] = await sha256(key);
        if (playedByDock(record, party)) {
          note(record, 'sealed', party);
          views[party] = key; // Shows what this shop sees, and changes nothing.
        } else {
          keys[party] = key;
        }
      }
      await this.#save(record);
      return done({ id, offers: record.offers, offersHash: record.offersHash, lock, keys, ...(as && { views }) }, 201);
    });
  }

  look() {
    return this.#alone(async () => {
      const record = await this.#load();
      if (!record) return noRide();
      const { id, offers, offersHash, seed, status, as, hosts, riders, miles, events } = record;
      return done({
        id, offers, offersHash, seed: happened(record, 'settled') ? seed : null, status, sample: Boolean(as), closesAt: closingOf(record),
        parties: partiesOf(record).map((shop) => ({
          id: shop.id, name: shop.name, role: shop.role,
          sealed: happened(record, 'sealed', shop.id), approved: happened(record, 'approved', shop.id),
        })),
        facts: { hosts, riders, miles }, events,
      });
    });
  }

  seal({ key, newKey, lock, offersHash, limits, houseRules }) {
    return this.#alone(async () => {
      const record = await this.#load();
      if (!record) return noRide();
      if (record.status === 'expired') return rideClosed();
      const party = await partyWith(record, key);
      const opened = await partyWith(record, newKey);
      const sealed = (shop) => shop && happened(record, 'sealed', shop.id);
      // The reply to an earlier seal was lost, and the browser asks again.
      if (sealed(opened) && (!party || party.id === opened.id)) return done({ status: statusOf(record, opened.id) });
      if (!party) return refuse(403, 'this key does not open this ride');
      if (sealed(party)) return refuse(409, 'this shop has already sealed its limits');
      if (record.status !== 'open') return refuse(409, 'this ride takes no more limits');
      if (!sameHash(await sha256(typeof lock === 'string' ? lock : ''), record.lockHash)) return refuse(403, 'this is not the lock of this ride', 'lock');
      if (offersHash !== record.offersHash) return refuse(409, 'this is not the list of this ride: load the page again', 'offersHash');
      if (opened || typeof newKey !== 'string' || !HEX_KEY.test(newKey)) return refuse(400, 'must be 32 new hex digits', 'newKey');
      const checked = checkLimits(party.role, limits);
      if (!checked.ok) return refuse(400, checked.reason, checked.field);
      // Not sealed: the other shops in the deal read them. The sample shops have theirs on their own sites.
      const written = checkHouseRules(record.as ? '' : houseRules);
      if (!written.ok) return refuse(400, written.reason, written.field);

      note(record, 'sealed', party.id);
      if (written.rules.length) record.houseRules = { ...record.houseRules, [party.id]: written.rules };
      record.keyHashes[party.id] = await sha256(newKey);
      if (!partiesOf(record).every(sealed)) {
        record.sealed[party.id] = await lockUp(record, party.id, checked.limits, lock);
      } else {
        // The last limits are never stored: the deals are worked out here, and only their terms are saved.
        if (await hashOf(listOffers(record)) !== record.offersHash) {
          cancelRide(record, 'update', null);
        } else {
          const others = record.as ? sampleLimits(this.env) : await unlockAll(record, lock);
          settle(record, { ...others, [party.id]: checked.limits });
        }
        delete record.sealed;
        delete record.lockHash;
      }
      await this.#save(record);
      return done({ status: statusOf(record, party.id) });
    });
  }

  deal(key) {
    return this.#alone(async () => {
      const { record, party, refusal } = await this.#open(key);
      // The keys are gone by then, and that a ride has expired is public.
      if (record?.status === 'expired') return done(await slipOf(record));
      return refusal ?? done(await slipOf(record, party.id));
    });
  }

  approve({ key, dealHash }) {
    return this.#alone(async () => {
      const { record, party, refusal } = await this.#openToAct(key);
      if (refusal) return refusal;
      const deal = dealOf(record, party.id);
      if (!deal) return refuse(409, 'this shop has no deal to say yes to');
      if (!running(record).includes(deal)) return refuse(409, 'this deal is off');
      if (party.id === deal.host && waitingFor(record, deal).length) return refuse(409, 'the small shops answer first');
      if (dealHash !== await hashOf(deal.terms[party.id])) return refuse(409, 'these are not the terms of this deal: read them again');
      if (!happened(record, 'approved', party.id)) {
        note(record, 'approved', party.id);
        takeTurns(record, deal);
        await this.#save(record);
      }
      return done({ status: deal.status });
    });
  }

  cancel({ key, reason }) {
    return this.#alone(async () => {
      const { record, party, refusal } = await this.#openToAct(key);
      if (refusal) return refusal;
      if (!REASONS.includes(reason)) return refuse(400, `must be one of: ${REASONS.join(', ')}`, 'reason');
      const status = statusOf(record, party.id);
      if (status === 'none') return refuse(409, 'this shop has no deal to call off');
      if (status === 'expired') return refuse(409, 'this deal has closed');
      if (status === 'canceled') return done({ status });
      if (status === 'open') {
        cancelRide(record, reason, party.id);
      } else {
        const deal = dealOf(record, party.id);
        endDeal(deal, 'canceled');
        deal.reason = reason;
        if (running(record).length) note(record, 'canceled', party.id);
        else cancelRide(record, reason, party.id);
      }
      await this.#save(record);
      return done({ status: 'canceled' });
    });
  }

  // An object with another name counts new rides instead of holding one: those of one address, those of one
  // network, or those of one day.
  count(most, until) {
    return this.#alone(async () => {
      let counted = this.ctx.storage.kv.get('count');
      if (!counted || Date.now() >= counted.until) counted = { count: 0, until };
      if (counted.count >= most) return false;
      counted.count += 1;
      this.ctx.storage.kv.put('count', counted);
      await this.ctx.storage.setAlarm(counted.until);
      return true;
    });
  }

  alarm() {
    return this.#alone(async () => {
      try {
        const record = await this.#load();
        // Saving sets the next alarm.
        await (record ? this.#save(record) : this.ctx.storage.deleteAll());
      } catch {
        await this.ctx.storage.setAlarm(Date.now() + HOUR_MS);
      }
    });
  }

  async #open(key) {
    const record = await this.#load();
    if (!record) return { refusal: noRide() };
    if (record.status === 'expired') return { record, refusal: rideClosed() };
    const party = await partyWith(record, key);
    return party ? { record, party } : { record, refusal: refuse(403, 'this key does not open this ride') };
  }

  async #openToAct(key) {
    const opened = await this.#open(key);
    if (opened.refusal || !playedByDock(opened.record, opened.party.id)) return opened;
    return { refusal: refuse(403, 'the dock plays this shop: you can only look') };
  }

  // Reads the ride as it is now. What has reached its closing time ends here, so nothing depends on the alarm.
  async #load() {
    let record = this.ctx.storage.kv.get('ride');
    if (!record) return undefined;
    const now = Date.now();
    const over = running(record).filter(({ closesAt }) => now >= closesAt);
    for (const deal of over) endDeal(deal, 'expired');
    const closes = closingOf(record) !== null && now >= record.closesAt;
    if (closes) record = expire(record);
    // The shops sealed for other rules than the ones that would now work out their deals.
    const outdated = record.status === 'open' && record.rules !== RULES;
    if (outdated) cancelRide(record, 'update', null);
    if (now >= record.closesAt) {
      await this.ctx.storage.deleteAll();
      return undefined;
    }
    if (over.length || closes || outdated) await this.#save(record);
    return record;
  }

  // A ride with deals closes with the last of them. No wait between the two writes, so they are stored together.
  #save(record) {
    const times = running(record).map(({ closesAt }) => closesAt);
    if (times.length) record.closesAt = Math.max(...times);
    this.ctx.storage.kv.put('ride', record);
    return this.ctx.storage.setAlarm(Math.min(record.closesAt, ...times));
  }
}
