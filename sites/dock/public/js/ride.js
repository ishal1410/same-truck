// Part 3 of the page, without the page: starts and opens rides, seals, says yes, calls off, checks the draw.
// Every method returns plain data, or {ok:false, field, reason} when it refuses.
import { listOffers, MOST } from '../engine/deal.mjs';
import { knownFacts, readTyped, typedWords, warningFor } from './limits.js';
import { asRead, isName, isTown } from './names.js';
import { CANCEL_REASONS, slipOf } from './ride-words.js';
import { SAMPLE_SHOPS } from './sample.js';
import { DAYS } from './words.js';

const HEX_KEY = /^[0-9a-f]{32}$/;
const HASH = /^[0-9a-f]{64}$/;
const SHOP_ID = /^[a-z0-9][a-z0-9-]{0,31}$/;
const PATIENCE_MS = 20_000;

const refuse = (field, reason) => ({ ok: false, field, reason });
const noRide = () => refuse('ride', 'No ride is open on this page.');
const noAnswer = () => refuse('dock', 'The dock did not answer. Check your connection, then try again.');
const usedUp = () => refuse('later', "Rides open again at midnight UTC. Today's free requests are used up. Nothing is lost, and the rest of the dock's page still works.");
const onlyLooking = ({ side, me }) => refuse('side', `The page shows this ride as ${side.me.name}, which the dock plays. Go back to ${me.name} first.`);
const sentence = (words) => `${words[0].toUpperCase()}${words.slice(1).replace(/\.$/, '')}.`;
const hex = (bytes) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
const newKey = () => hex(crypto.getRandomValues(new Uint8Array(16)));
const sha256 = async (text) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))));

/** A small notebook in the browser's storage. When the browser keeps nothing, it lasts until the page is closed. */
export function createKeep(storage, name) {
  let memory = null;
  const all = () => {
    if (memory) return memory;
    try { return JSON.parse(storage().getItem(name)) ?? {}; } catch { return {}; }
  };
  return {
    all, get: (id) => (Object.hasOwn(all(), id) ? all()[id] : undefined),
    // -> false when the browser refused to keep it
    set(id, value) {
      const next = { ...all(), [id]: value };
      if (value === undefined) delete next[id];
      try { storage().setItem(name, JSON.stringify(next)); memory = null; } catch { memory = next; }
      return !memory;
    },
  };
}

function readLink(text) {
  const { ride, as, key, lock, list } = Object.fromEntries(new URLSearchParams(String(text).replace(/^[^#]*#/, '').replace(/[^0-9a-z]+$/i, '')));
  if (!HEX_KEY.test(ride) || !HEX_KEY.test(key) || !SHOP_ID.test(as ?? '')) return null;
  if (HASH.test(list)) return { id: ride, as, link: key, list };
  return HEX_KEY.test(lock) ? { id: ride, as, invite: key, lock } : null;
}

export function checkShops({ me, shops, miles }) {
  if (!Array.isArray(shops)) return refuse('shops', 'A ride needs shops.');
  const hosts = shops.filter(({ truckDays }) => truckDays);
  const riders = shops.filter(({ truckDays }) => !truckDays);
  if (!hosts.length || hosts.length > MOST.hosts) return refuse('shops', `A ride needs 1 or ${MOST.hosts} shops where the truck stops.`);
  if (!riders.length || riders.length > MOST.riders) return refuse('shops', `A ride needs 1 to ${MOST.riders} small shops.`);
  if (!shops.some(({ id }) => id === me)) return refuse('me', 'Say which shop is yours.');
  const errors = {};
  const names = new Set();
  for (const { id, name, town, truckDays } of shops) {
    for (const [field, value] of Object.entries({ name, town })) {
      const typed = String(value ?? '').trim();
      if (!typed) errors[`${id}.${field}`] = field === 'name' ? 'Type the name of the shop.' : 'Type its town.';
      else if (field === 'name' && !isName(typed)) errors[`${id}.name`] = "Type only its name: at most 7 words of letters, digits and simple marks like & ' . -";
      else if (field === 'town' && !isTown(typed)) errors[`${id}.town`] = 'Type only the town: at most 5 words, and no digits.';
      else if (field === 'name' && names.has(asRead(typed))) errors[`${id}.name`] = 'Another shop in this ride has this name. Make them different.';
      if (field === 'name') names.add(asRead(typed));
    }
    if (truckDays && !(truckDays.length >= 1 && truckDays.length <= MOST.truckDays && truckDays.every((day) => day in DAYS))) {
      errors[`${id}.truckDays`] = `Pick 1 to ${MOST.truckDays} truck days.`;
    }
    for (const host of truckDays ? [] : hosts) {
      const far = miles?.[id]?.[host.id];
      if (!(typeof far === 'number' && far >= 0 && far <= 1000)) errors[`${id}.miles.${host.id}`] = 'Enter road miles one way, like 21.';
    }
  }
  const [field] = Object.keys(errors);
  if (field) return { ...refuse(field, errors[field]), errors };
  return { ok: true, body: { hosts, riders, miles } };
}

/**
 * keep: this browser's rides and their keys. drafts: what was typed, for this tab only. address: the page, for links.
 * cost(): the sum from part 2, or null. changed(now) is told after every change.
 */
export function createRide({ fetch, keep, drafts, address, cost, changed = () => {} }) {
  let now = {};
  let latest = 0;
  let readFor = null;
  const nameOf = ({ id, as }) => `${id}.${as}`;
  const tell = (more) => { now = { ...now, ...more }; changed(now); };
  // Another tab of this browser can hold the same ride and may have sealed it. So read what is kept again right before each use.
  const kept = () => keep.get(nameOf(now.record)) ?? now.record;

  async function ask(path, { key, body } = {}) {
    let http;
    let said;
    try {
      const reply = await fetch(`/api/rides${path}`, {
        ...(key && { headers: { 'X-Ride-Key': key } }), ...(body && { method: 'POST', body: JSON.stringify(body) }), signal: AbortSignal.timeout(PATIENCE_MS),
      });
      http = reply.status;
      said = await reply.text();
    } catch {
      return noAnswer();
    }
    try { said = JSON.parse(said); } catch { said = null; }
    if (http >= 500 || typeof said?.ok !== 'boolean') return http === 429 ? usedUp() : noAnswer();
    return said.ok ? said : { ...refuse(http === 429 ? 'later' : said.field, sentence(said.reason)), http };
  }

  // ---- What is typed

  function typedFor(record, me, facts) {
    const typed = drafts.get(nameOf(record))?.typed;
    if (typed) return typed;
    if (record.sample) return SAMPLE_SHOPS.find(({ id }) => id === me.id).typed;
    if (me.role === 'host') return { days: facts.hosts.find(({ id }) => id === me.id).truckDays };
    const known = record.others && cost();
    return known ? { cases: String(known.cases), ...(known.orderDollars && { orderCents: String(known.orderDollars) }) } : {};
  }

  function type(typed) {
    if (now.status !== 'open') return;
    now = { ...now, typed };
    drafts.set(nameOf(now.record), { ...drafts.get(nameOf(now.record)), typed });
  }

  function checkTyped() {
    if (!now.ride) return noRide();
    if (now.side) return onlyLooking(now);
    const { me, typed, ride: { facts } } = now;
    const read = readTyped(me.role, typed);
    const known = knownFacts(facts, me.id, typed);
    return read.ok ? { ok: true, known, warning: warningFor(facts, me.id, read.limits), numbers: typedWords(me.role, typed), houseRules: typed.houseRules ?? '' } : { ...read, known };
  }

  // ---- Reading a ride

  // Tries the keys this browser has for the shop. One of them may be spent, may never have been good, or may open another shop.
  async function askDeal({ id, own, made, link, invite }, me) {
    for (const key of new Set([own, made, link, invite])) {
      if (!key) continue;
      const deal = await ask(`/${id}/deal`, { key });
      const isMine = !deal.terms || (deal.terms.role === me.role && deal.approvals.some((shop) => shop.id === me.id) && !deal.terms.others?.includes(me.name));
      if (deal.http !== 403 && isMine) return { ...deal, key };
    }
    return { locked: true };
  }

  async function checkDraw({ facts, seed }, { list }, deal) {
    if (now.draw && now.draw.seed === seed && now.draw.position === (deal?.position ?? null)) return now.draw;
    if (!seed) return null;
    const offers = listOffers({ ...facts, seed });
    const mine = deal?.position && offers[deal.position - 1];
    const isMine = !deal?.terms || ['day', 'window', 'feeCents'].every((part) => mine?.[part] === deal.terms[part]) && mine.host === deal.terms.host.id;
    return { seed, matches: isMine && await sha256(JSON.stringify(offers)) === list, position: deal?.position ?? null };
  }

  // What another sample shop sees, read with a key that can only look. -> null for the side of the visitor's own shop
  async function readSide(ride, record) {
    const as = drafts.get('side');
    if (!record.views?.[as]) return null;
    const deal = await ask(`/${record.id}/deal`, { key: record.views[as] });
    if (!deal.ok) return deal;
    return {
      ok: true, me: ride.parties.find(({ id }) => id === as), deal, status: deal.status === 'open' ? 'sealed' : deal.status, draw: await checkDraw(ride, record, deal),
      limits: null, termsId: null, firstTryCounted: false, privateLink: null,
    };
  }

  // Shows the open ride as another sample shop sees it, or as the visitor's own shop again. Everything of the own side stays as it is.
  async function lookAs(as) {
    if (!now.ride) return noRide();
    const { record, ride, side: before = null } = now;
    if (as !== record.as && !record.views?.[as]) return refuse('side', 'This ride can only be seen from your own side.');
    drafts.set('side', as === record.as ? undefined : as);
    const side = await readSide(ride, record);
    // Another press, or another ride, came in between.
    if (now.record?.id !== record.id || (drafts.get('side') ?? record.as) !== as) return rideState();
    if (side?.ok === false) { drafts.set('side', before?.me.id); return side; }
    tell({ side });
    return rideState();
  }

  // Looks how the open ride stands. What is on the page stays when the dock does not answer.
  async function refresh() {
    if (!now.record) return noRide();
    latest += 1;
    const turn = latest;
    const name = nameOf(now.record);
    const ride = await ask(`/${now.record.id}`);
    if (turn !== latest) return rideState();
    if (!ride.ok) {
      if (ride.http !== 404) { tell({ trouble: ride }); return ride; }
      keep.set(name, undefined);
      leave();
      return refuse('ride', 'This ride is no longer there. The dock deletes rides some time after they end.');
    }
    const me = ride.parties.find(({ id }) => id === now.record.as);
    if (!me) {
      keep.set(name, undefined);
      leave();
      return refuse('link', 'This link does not belong to a shop in this ride.');
    }
    const seen = `${ride.status} ${ride.events.length}`;
    let { deal = null } = now;
    let locked = !me.sealed && !kept().invite && !kept().own;
    let own;
    if ((me.sealed || ride.status !== 'open') && (seen !== now.seen || !deal || Date.now() >= deal.closesAt)) {
      const reply = await askDeal(kept(), me);
      if (turn !== latest) return rideState();
      if (!reply.locked && !reply.ok) { tell({ ride: now.ride ?? null, trouble: reply }); return reply; }
      locked = Boolean(reply.locked);
      if (!locked) ({ key: own, ...deal } = reply);
    } else if (now.status === 'locked') {
      locked = true;
    }
    const record = { ...kept(), sample: ride.sample, ...(own && { own }) };
    if (me.sealed) delete record.invite;
    if (ride.status !== 'open' || (me.sealed && !record.others)) delete record.lock;
    if (ride.status !== 'open') { delete record.others; delete record.invite; }
    Object.assign(record, { list: record.list ?? ride.offersHash, shop: me.name });
    keepRecord(record);
    if (me.sealed && !locked) noteFirstTry(name);

    let status = deal?.status === 'open' ? 'sealed' : deal?.status;
    if (!me.sealed && ride.status === 'open') status = 'open';
    if (locked) status = 'locked';
    const draft = drafts.get(name);
    const draw = await checkDraw(ride, record, deal);
    const read = locked ? null : await readSide(ride, record);
    if (turn !== latest) return rideState();
    const link = (party, rest) => `${address}#ride=${record.id}&as=${party}&${rest}`;
    const waiting = Object.entries(record.others ?? {}).filter(([party]) => !ride.parties.find(({ id }) => id === party)?.sealed);
    tell({
      record, ride, deal: locked ? null : deal, me, status, seen, draw, side: read?.ok && read.me.id === drafts.get('side') ? read : null, trouble: null, lookedAt: Date.now(),
      // Agents name the terms by this mark. The server's own hash of them would give the case count away.
      termsId: deal?.dealHash && deal.dealHash === now.deal?.dealHash ? now.termsId : deal?.dealHash && newKey(),
      typed: typedFor(record, me, ride.facts), limits: draft?.sealed ? readTyped(me.role, draft.typed).limits ?? null : null, firstTryCounted: Boolean(draft?.firstTryCounted),
      invited: Boolean(record.invite && !record.others && !record.sample),
      links: record.others ? Object.fromEntries(waiting.map(([party, key]) => [party, link(party, `key=${key}&lock=${record.lock}`)])) : null,
      privateLink: me.sealed && !locked ? link(me.id, `key=${record.own}&list=${record.list}`) : null,
    });
    return rideState();
  }

  const keepRecord = (record) => { now = { ...now, record, kept: keep.set(nameOf(record), record) }; };

  // A try without an answer may have arrived after all. Then its numbers count, not the ones typed since.
  function noteFirstTry(name) {
    const { typed, tried, ...rest } = drafts.get(name) ?? {};
    if (!tried) return;
    drafts.set(name, { ...rest, typed: tried, sealed: true, firstTryCounted: JSON.stringify(typed) !== JSON.stringify(tried) });
  }

  function open(record) {
    now = {};
    keepRecord(record);
    if (drafts.get('open') !== nameOf(record)) drafts.set('side', undefined);
    drafts.set('open', nameOf(record));
    return refresh();
  }

  function leave() {
    latest += 1;
    now = {};
    drafts.set('open', undefined);
    changed(now);
  }

  function forget() {
    keep.set(nameOf(now.record), undefined);
    leave();
  }

  // ---- What the visitor and the agents can do

  async function start(body, as, typed) {
    const made = await ask('', { body });
    if (!made.ok) return made;
    const { id, lock, offersHash: list, keys: { [as]: invite, ...others }, views } = made;
    const record = { id, as, invite, lock, list, ...(views && { views }), ...(!body.sample && { others }), started: Date.now() };
    if (typed) drafts.set(nameOf(record), { typed });
    return open(record);
  }

  async function startRide({ kind, as = 'plum', ...real } = {}) {
    if (kind === 'sample') {
      return SAMPLE_SHOPS.some(({ id }) => id === as) ? start({ sample: true, as }, as) : refuse('as', `Play one of: ${SAMPLE_SHOPS.map(({ id }) => id).join(', ')}.`);
    }
    if (kind !== 'real') return refuse('kind', 'Start a sample ride or a real one.');
    const checked = checkShops(real);
    return checked.ok ? start(checked.body, real.me) : checked;
  }

  function tryAgain() {
    if (!now.ride) return noRide();
    if (now.side) return onlyLooking(now);
    const { record, typed, ride: { facts, sample } } = now;
    return start(sample ? { sample, as: record.as } : facts, record.as, typed);
  }

  async function openRide(link) {
    const known = keep.get(link);
    if (known) return open(known);
    const read = readLink(link);
    if (!read) return refuse('link', 'This link is not complete. Copy all of it, down to the last letter.');
    const saved = keep.get(nameOf(read));
    // Whoever started a ride already holds its keys, and the fingerprint kept first is the one to check against.
    return open({ started: Date.now(), ...read, ...saved, ...(!saved?.others && read.invite && read), ...(read.link && { link: read.link }) });
  }

  async function sealTyped() {
    if (!now.ride) return noRide();
    if (now.side) return onlyLooking(now);
    const name = nameOf(now.record);
    const { tried } = drafts.get(name) ?? {};
    const otherTab = kept().made !== now.record.made;
    if (tried || otherTab) {
      const looked = await refresh();
      if (!looked.ok) return looked;
    }
    const { record, me, typed, status } = now;
    if (status === 'locked') return refuse('key', 'This link no longer opens this shop.');
    if (me.sealed) {
      if (!tried) { drafts.set(name, { typed, firstTryCounted: true }); tell({ firstTryCounted: true }); }
      return { ok: true, status: now.deal.status };
    }
    if (status !== 'open') return refuse('ride', 'This ride takes no more limits.');
    const read = readTyped(me.role, typed);
    if (!read.ok) return refuse(read.field, read.reason);
    // The key is kept before it is sent, and only a key made here ever becomes the shop's own.
    keepRecord({ ...kept(), made: kept().made ?? newKey() });
    drafts.set(name, { typed, tried: typed });
    const { invite, made, lock, list } = now.record;
    const reply = await ask(`/${record.id}/seal`, { body: { key: invite, newKey: made, lock, offersHash: list, limits: read.limits, houseRules: record.sample ? undefined : typed.houseRules } });
    if (!reply.ok) {
      if (reply.http) { drafts.set(name, { typed }); await refresh(); }
      return refuse(reply.field, reply.reason);
    }
    // When both tabs seal at once, nothing says whose numbers arrived first.
    drafts.set(name, { typed, sealed: !otherTab });
    await refresh();
    return { ok: true, status: reply.status };
  }

  async function answer(action, body) {
    const reply = await ask(`/${now.record.id}/${action}`, { body: { key: kept().own ?? kept().invite, ...body } });
    if (!reply.ok && !reply.http) return reply;
    await refresh();
    return reply.ok ? { ok: true, status: reply.status } : refuse(reply.field, reply.reason);
  }

  async function approve({ termsId } = {}) {
    if (!now.ride) return noRide();
    if (now.side) return onlyLooking(now);
    if (!termsId || termsId !== now.termsId) return refuse('termsId', 'These are not the terms on the page. Read them again.');
    return answer('approve', { dealHash: now.deal.dealHash });
  }

  async function cancel({ reason } = {}) {
    if (!now.ride) return noRide();
    if (now.side) return onlyLooking(now);
    if (!Object.hasOwn(CANCEL_REASONS, reason ?? '')) return refuse('reason', `Give one of these reasons: ${Object.keys(CANCEL_REASONS).join(', ')}.`);
    return answer('cancel', { reason });
  }

  const shown = () => ({ ...now, ...now.side });

  // Agents read this. Cases, order values and what follows from them are sealed limits too, so they are left out.
  function rideState() {
    const { ride, me, status, deal, termsId, side } = shown();
    if (!ride) return now.record ? noAnswer() : noRide();
    const { facts } = ride;
    const shopName = (id) => ride.parties.find((shop) => shop.id === id)?.name ?? null;
    const publicTerms = ({ host, riders, others, day, window, feeCents, weeklyDriveCents }) => ({
      truckStopsAt: host.name, town: host.town, day, window, feeCents, ...(weeklyDriveCents !== undefined && { weeklyDriveCents }),
      otherSmallShops: others ?? riders.map(({ name }) => name),
    });
    return {
      ok: true, sample: ride.sample, status, you: me.name, ...(side && { lookOnly: true }),
      note: `${side ? `This is the ride as ${me.name} sees it. The dock plays that shop, so it can only be looked at. The visitor plays ${now.me.name}. ` : ''}`
        + 'Sealed limits are not in this, and neither are case counts and order values. They are on the page, for the shop owner only.',
      shops: ride.parties.map(({ id, name, role, sealed, approved }) => {
        const { town, truckDays = [] } = [...facts.hosts, ...facts.riders].find((shop) => shop.id === id);
        const miles = facts.miles[me.id]?.[id] ?? facts.miles[id]?.[me.id];
        return { name, town, truckStopsHere: role === 'host', truckDays, sealed, saidYes: approved, ...(miles !== undefined && { milesFromYou: miles }) };
      }),
      closesAt: deal?.closesAt ?? ride.closesAt,
      deal: status === 'deal' || status === 'agreed' ? {
        terms: deal.terms && publicTerms(deal.terms), termsId: termsId || null, lasts: deal.lasts, waitingFor: deal.waitingFor,
        saidYes: deal.approvals.filter(({ approved }) => approved).map(({ name }) => name), houseRulesFrom: deal.houseRules.map(({ name }) => name),
      } : null,
      inTheWay: deal?.without ?? null, calledOffBecause: deal?.reason ?? null,
      events: ride.events.map(({ at, what, party }) => ({ at, what, shop: shopName(party) })),
    };
  }

  // Only the agent that compares shops gets these words. Another shop typed them, so the agent that can act must not read them.
  function houseRules() {
    const { ride, deal, me, typed, status, record } = now;
    if (!ride) return noRide();
    if (!deal?.terms) return refuse('deal', status === 'deal' ? 'The small shops answer first.' : ['open', 'sealed'].includes(status) ? 'There is no deal yet.' : 'There is no deal.');
    readFor = nameOf(record);
    // In a sample ride only the visitor's shop has its rules here. The others have theirs on their own sites.
    const own = String(typed.houseRules ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
    const shops = ride.sample ? [{ name: me.name, rules: own }].filter(({ rules }) => rules.length) : deal.houseRules.map(({ name, rules }) => ({ name, rules }));
    return shops.length || ride.sample ? { ok: true, shops } : refuse('houseRules', 'No shop in this deal wrote house rules.');
  }

  // An answer about house rules belongs to the ride that was open when the agent read them. Asked once, it is forgotten.
  const rulesReadFor = () => { const name = readFor; readFor = null; return name; };

  const rides = () => Object.entries(keep.all()).map(([id, { shop, sample, started }]) => ({ id, shop: shop ?? null, sample: Boolean(sample), started }))
    .sort((a, b) => b.started - a.started);
  const slip = () => (['deal', 'agreed'].includes(shown().status) ? { ok: true, ...slipOf(shown()) } : noRide());

  return {
    methods: { startRide, openRide, rideState, houseRules, checkTyped, sealTyped, approve, cancel, slip },
    page: { type, refresh, leave, forget, tryAgain, lookAs, rides, rulesReadFor, lastOpen: () => (keep.get(drafts.get('open')) ? drafts.get('open') : null) },
    now: () => now,
  };
}
