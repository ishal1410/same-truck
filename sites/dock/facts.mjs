// The public facts of a ride: the sample one, and the check for facts typed in by a visitor.
import { checkLimits, MOST } from '../../engine/deal.mjs';
import { asRead, isName, isTown, tidy } from './public/js/names.js';

const ID = /^[a-z0-9][a-z0-9-]{0,31}$/;
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MAX_MILES = 1000;
const MOST_LETTERS = 500; // of house rules, in at most ten lines

// Invented shops, towns and numbers. The page labels them "sample".
export const SAMPLE_FACTS = {
  hosts: [
    { id: 'bell', name: 'Bell & Daughters Market', town: 'Bell Crossing', truckDays: ['tue'] },
    { id: 'cottonwood', name: 'Cottonwood Foods', town: 'Cotton Draw', truckDays: ['thu'] },
  ],
  riders: [
    { id: 'plum', name: 'Plum Hollow Grocery', town: 'Plum Hollow' },
    { id: 'tansy', name: 'Tansy Corner Store', town: 'Juniper Bend' },
  ],
  miles: { plum: { bell: 18, cottonwood: 22 }, tansy: { bell: 12, cottonwood: 47 } },
};

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const wrong = (field, reason) => ({ ok: false, field, reason });

// The secret limits of all four sample shops. Throws when the secret is missing or wrong.
export function sampleLimits(env) {
  let secret;
  // JSON.parse quotes the text it stumbles over, and an error in a Durable Object ends up in the log.
  try { secret = JSON.parse(env.SAMPLE_LIMITS); } catch { /* refused below */ }
  const roles = [...SAMPLE_FACTS.hosts.map(({ id }) => [id, 'host']), ...SAMPLE_FACTS.riders.map(({ id }) => [id, 'rider'])];
  return Object.fromEntries(roles.map(([id, role]) => {
    const { ok, limits } = checkLimits(role, secret?.[id]);
    if (!ok) throw new Error('the secret SAMPLE_LIMITS is wrong');
    return [id, limits];
  }));
}

// House rules in the owner's own words, for people and for an AI that can change nothing. -> {ok:true, rules: [line]}, or {ok:false, field, reason}
// Marks that nobody can see become spaces, so that nobody reads something else than what stands there. Piles of accents would cover the lines above them.
export function checkHouseRules(text = '') {
  if (typeof text !== 'string') return wrong('houseRules', 'must be text');
  const rules = text.normalize('NFC').split(/[\r\n\u2028\u2029]+/)
    .map((line) => line.replace(/[\p{C}\p{Default_Ignorable_Code_Point}\u2800\s]+/gu, ' ').replace(/(\p{M}{3})\p{M}+/gu, '$1').trim()).filter(Boolean);
  if (rules.length > 10 || rules.join('\n').length > MOST_LETTERS) return wrong('houseRules', `must be at most ${MOST_LETTERS} letters in ten lines`);
  return { ok: true, rules };
}

// -> {ok:true, facts:{hosts, riders, miles}} holding only known fields, or {ok:false, field, reason}
export function checkFacts({ hosts, riders, miles }) {
  const ids = new Set();
  const names = new Set();
  const facts = { hosts: [], riders: [], miles: {} };
  for (const [side, shops] of Object.entries({ hosts, riders })) {
    if (!Array.isArray(shops) || !shops.length || shops.length > MOST[side] || !shops.every(isObject)) {
      return wrong(side, `must list 1 to ${MOST[side]} shops`);
    }
    for (const { id, name, town, truckDays } of shops) {
      // Shops are looked up by id, so an id must not be a name that every object already has.
      if (typeof id !== 'string' || !ID.test(id) || id in {}) return wrong('id', 'must be 1 to 32 small letters, digits or dashes');
      if (ids.has(id)) return wrong('id', 'must be different for every shop');
      ids.add(id);
      if (!isName(name)) return wrong('name', 'must be only a name: at most 7 words of letters, digits or simple marks');
      if (!isTown(town)) return wrong('town', 'must be only a town: at most 5 words, and no digits');
      if (names.has(asRead(name))) return wrong('name', 'must be different for every shop');
      names.add(asRead(name));
      const shop = { id, name: tidy(name), town: tidy(town) };
      if (side === 'hosts') {
        const known = Array.isArray(truckDays) && truckDays.every((day) => DAYS.includes(day));
        shop.truckDays = DAYS.filter((day) => known && truckDays.includes(day));
        if (!shop.truckDays.length || shop.truckDays.length > MOST.truckDays) {
          return wrong('truckDays', `must name 1 to ${MOST.truckDays} of: ${DAYS.join(', ')}`);
        }
      }
      facts[side].push(shop);
    }
  }
  for (const rider of facts.riders) {
    facts.miles[rider.id] = {};
    for (const host of facts.hosts) {
      const far = miles?.[rider.id]?.[host.id];
      if (typeof far !== 'number' || !(far >= 0 && far <= MAX_MILES)) {
        return wrong('miles', `must give 0 to ${MAX_MILES} miles from every small shop to every shop with a truck`);
      }
      facts.miles[rider.id][host.id] = far;
    }
  }
  return { ok: true, facts };
}
