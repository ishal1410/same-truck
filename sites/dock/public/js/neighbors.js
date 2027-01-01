// Part 2 of the page, without the page: find a neighbor, work out the cost, write the letter.
// Every method returns plain data, or {ok:false, field, reason} when it refuses.
import { createFinder, MAX_MILES, milesBetween, townKey, townKeys } from '../data/finder.mjs';
import { DRIVE_CENTS_PER_MILE, driveCents } from '../engine/deal.mjs';
import { all, cases as inCases, dollars, longDate } from './words.js';

const SHORT_LIST = 12;
const MOST_ALIKE = 5;
const ZIP = /\b\d{5}(-\d{4})?\b/;
const BLANK = '____';
const LINE = '_'.repeat(20);
// The letter's headline. A deal can have up to five shops.
export const QUESTION = 'May neighboring stores share one order?';
// The three real trips we know are about this much longer by road than in a straight line (docs/FACTS.md).
const ROAD_PER_STRAIGHT_MILE = 1.4;
const ROADMAP = 'https://ndsu.edu/fileadmin/csr/Community_Building/2024RADRoadmap_FinalReport_MainBody.pdf';

const refuse = (field, reason, more) => ({ ok: false, field, reason, ...more });
const brief = ({ number, name, town, state, miles }) => ({ number, name, town, state, miles });
const publicTown = ({ id, name, state, people }) => ({ id, name, state, people });
const clean = (text) => String(text).replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 80);
const bare = (text) => text.replace(/^[\s,]+|[\s,.]+$/g, '');

// How many letters were typed wrong, left out, added or swapped between two names.
function slips(a, b) {
  const rows = [Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    rows.push([i]);
    for (let j = 1; j <= b.length; j++) {
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
    }
  }
  return rows[a.length][b.length];
}

// What may stand behind a number in the sum's form. Any other unit, like cents, would make it another number, so it stays a mistake.
const A_WEEK = '(?:(?:a|per|/)(?:week|wk))?$';
const DOLLARS = new RegExp(`(?:dollars?)?${A_WEEK}`);
const UNITS = {
  cases: new RegExp(`(?:cases?)?${A_WEEK}`), orderDollars: DOLLARS, todayDollars: DOLLARS,
  miles: /(?:mi\.?|miles?)?(?:(?:one|each)way)?$/, feeCents: /(?:dollars?)?(?:(?:a|per|\/)case)?$/,
};

/** The number typed in a field of the sum, with or without its unit. NaN when it is none. */
export function amountIn(field, typed) {
  const amount = typed.toLowerCase().replace(/[$,\s]/g, '').replace(UNITS[field], '');
  return amount ? Number(amount) : NaN;
}

/** The sum of "Would it pay?". saveCents: a week, against what the same goods cost today, less than 0 when sharing costs more. */
export function sumUp({ cases, orderDollars, miles, feeCents, todayDollars } = {}) {
  const errors = {};
  const isMoney = (amount) => typeof amount === 'number' && amount > 0 && amount <= 1_000_000;
  if (!Number.isInteger(cases) || cases < 1 || cases > 400) errors.cases = 'Enter a whole number of cases, 1 to 400.';
  // The sum does without it. Only the share of the order and the comparison with today need it.
  if (orderDollars !== undefined && !isMoney(orderDollars)) errors.orderDollars = 'Enter dollars, like 420.';
  if (!(typeof miles === 'number' && miles >= 0 && miles <= 1000)) errors.miles = 'Enter road miles one way, like 21.';
  if (!Number.isInteger(feeCents) || feeCents < 0 || feeCents > 100_000) errors.feeCents = 'Enter dollars and cents, like 1.25.';
  if (todayDollars !== undefined && !isMoney(todayDollars)) errors.todayDollars = 'Enter dollars, like 520.';
  const [field] = Object.keys(errors);
  if (field) return refuse(field, errors[field], { errors });
  const weeklyFeeCents = feeCents * cases;
  const weeklyDriveCents = driveCents(miles);
  const onTopCents = weeklyFeeCents + weeklyDriveCents;
  return {
    ok: true, cases, orderDollars, miles, feeCents, driveCentsPerMile: DRIVE_CENTS_PER_MILE, weeklyFeeCents, weeklyDriveCents, onTopCents,
    perCaseCents: Math.round(onTopCents / cases), shareOfOrderPercent: orderDollars && Math.round(onTopCents / orderDollars * 10) / 10,
    ...(todayDollars && { todayDollars, ...(orderDollars && { saveCents: Math.round((todayDollars - orderDollars) * 100) - onTopCents }) }),
  };
}

/** Says of a list where its stores come from. `who` added the ones that the public list did not have. */
export function whereFrom(stores, who) {
  const added = stores.filter((store) => store.added).length;
  if (!added) return 'These are real stores from a public list.';
  if (added === stores.length) return `${who} added ${added === 1 ? 'it' : 'them'}.`;
  return `${who} added ${added} of these. The rest are from a public list of real stores.`;
}

class NotLoaded extends Error {}

/** load(path) returns the parsed JSON of one file in /data. changed(known) is told after every change. */
export function createNeighbors({ load, changed = () => {}, today = () => new Date() }) {
  const read = (path) => load(path).catch(() => { throw new NotLoaded(path); });
  const finder = createFinder(read);
  const added = [];
  const known = { town: null, miles: 40, stores: [], suggestion: null, picked: null, roadMilesGuess: null, stateNames: {}, cost: null, added, deal: null };
  const paper = { shop: '', owner: '', contact: '', wholesaler: '' };
  let latest = 0;

  const orNotLoaded = (method) => async (asked = {}) => {
    try {
      return await method(asked);
    } catch (error) {
      if (!(error instanceof NotLoaded)) throw error;
      return refuse('data', 'The store list did not load. Check your connection, then look again.');
    }
  };

  // The towns of a state whose names are most like a misspelled one. The files go by a name's first two letters: the names with the same first
  // letter come first, and only when none of them is one slip away, those with the same second one.
  // ponytail: a first letter too many or too few is not caught. Reading all 2 MB of names would.
  async function alike(name, state) {
    const key = townKey(name);
    const most = Math.min(3, 1 + Math.floor(key.length / 4));
    const { shards } = await read('index.json');
    const near = new Map();
    for (const at of [0, 1]) {
      if ([...near.values()].some(({ off }) => off === 1)) break;
      const files = await Promise.all(shards.filter((shard) => shard[at] === key[at]).map((shard) => read(`towns/${shard}.json`)));
      for (const [id, its, , where, , , people] of files.flat()) {
        if (where !== state) continue;
        const off = Math.min(...townKeys(its).map((other) => slips(key, other)));
        if (off <= most) near.set(id, { id, name: its, state, people, off });
      }
    }
    return [...near.values()].sort((a, b) => a.off - b.off || b.people - a.people).slice(0, MOST_ALIKE).map(publicTown);
  }

  async function findTown({ town, state, id }) {
    const typed = clean(town ?? '');
    const named = bare(typed.replace(ZIP, ''));
    const noTown = () => refuse('town', ZIP.test(typed) ? "Type the town's name, not the ZIP code." : 'Type your town, like Selden, Kansas.');
    if (!named) return noTown();
    const { states } = await read('index.json');
    known.stateNames = Object.fromEntries(Object.entries(states).map(([code, { name }]) => [code, name]));
    const codeOf = (text) => Object.entries(known.stateNames).find((names) => names.some((each) => each.toLowerCase() === text.toLowerCase()))?.[0];
    if (ZIP.test(typed) && codeOf(named)) return noTown();
    const [name, ...rest] = named.split(',').map(bare);
    const place = clean((state || rest.at(-1)) ?? '').replaceAll('.', '');
    const asked = place ? `${name}, ${place}` : name;
    const found = await finder.search(asked);
    const one = found.town ?? found.towns?.find((each) => each.id === id);
    if (one) return { ok: true, town: one };
    if (found.towns) return refuse('state', `Which ${name}?`, { towns: found.towns.map(publicTown), more: found.more });
    // "Seldn Kansas" needs no comma.
    const [, called, its] = asked.match(new RegExp(`^(.+?)[\\s,]+(${Object.entries(known.stateNames).flat().join('|')})$`, 'i')) ?? [];
    if (!its) return place ? refuse('state', `No state called ${place}. Type it like Selden, Kansas.`) : refuse('town', `No town called ${asked}. Check the spelling, or add the state.`);
    const code = codeOf(its);
    const missing = `No town called ${called} in ${known.stateNames[code]}.`;
    const towns = await alike(called, code);
    if (!towns.length) return refuse('town', `${missing} Check the spelling, or try the next town.`);
    return refuse('town', `${missing} Did you mean ${towns.length === 1 ? towns[0].name : 'one of these'}?`, { towns, more: 0 });
  }

  function pick(store) {
    known.picked = store;
    known.roadMilesGuess = store && Math.round(store.miles * ROAD_PER_STRAIGHT_MILE);
  }

  async function lookAround(town, miles, stores) {
    const near = await finder.near(town, { miles, added: stores });
    const numbered = near.stores.map((store, i) => ({ ...store, number: i + 1 }));
    return { town, miles, stores: numbered, suggestion: numbered[near.stores.indexOf(near.suggestion)] ?? null, read: near.read };
  }

  const findNeighbors = orNotLoaded(async ({ town, state, id, miles = 40 }) => {
    if (!(miles >= 1 && miles <= MAX_MILES)) return refuse('miles', `The distance must be 1 to ${MAX_MILES} miles.`);
    latest += 1;
    const turn = latest;
    const found = await findTown({ town, state, id });
    if (!found.ok) return found;
    const near = await lookAround(found.town, miles, added);
    if (turn === latest) {
      Object.assign(known, near);
      pick(near.suggestion ?? near.stores[0] ?? null);
      changed(known);
    }
    const list = near.stores.slice(0, SHORT_LIST);
    if (near.suggestion && !list.includes(near.suggestion)) list.push(near.suggestion);
    return {
      ok: true, town: publicTown(near.town), miles, total: near.stores.length, stores: list.map(brief),
      suggestion: near.suggestion && brief(near.suggestion),
      note: "Miles are straight lines; roads are longer. Stores in the visitor's own town are left out. "
        + `${whereFrom(near.stores, 'The visitor')} None has joined Same Truck. `
        + 'The suggestion is only the nearest grocery in a bigger town. '
        + 'The list does not say whether a grocery truck stops at any of them. Say so, and that the visitor should call the store and ask.',
    };
  });

  const addStore = orNotLoaded(async ({ name, town, state, id }) => {
    if (!known.town) return refuse('town', 'Find your own town first.');
    const called = clean(name ?? '');
    if (!called) return refuse('name', 'Type the name of the store.');
    const found = await findTown({ town, state, id });
    if (!found.ok) return found;
    const isSame = (other) => other.name.toLowerCase() === called.toLowerCase() && other.town === found.town.name && other.state === found.town.state;
    if (known.stores.some(isSame)) return refuse('name', 'That store is already on the list.');
    const miles = Math.max(known.miles, Math.ceil(milesBetween(known.town, found.town)));
    if (miles > MAX_MILES) return refuse('town', `${found.town.name} is more than ${MAX_MILES} miles from ${known.town.name}.`);
    const store = { name: called, town: found.town };
    const near = await lookAround(known.town, miles, [...added, store]);
    const listed = near.stores.findLast((each) => each.added && each.name === called && each.town === found.town.name);
    if (!listed) return refuse('town', 'That store is in your own town. Add one in another town.');
    added.push(store);
    Object.assign(known, near);
    pick(listed);
    changed(known);
    return { ok: true, store: brief(listed) };
  });

  const removeStore = orNotLoaded(async ({ number }) => {
    const store = known.stores[number - 1];
    if (!store?.added) return refuse('number', 'You can only take off a store that you added.');
    added.splice(added.findIndex(({ name, town }) => name === store.name && town.name === store.town && town.state === store.state), 1);
    Object.assign(known, await lookAround(known.town, known.miles, added));
    pick(known.suggestion ?? known.stores[0] ?? null);
    changed(known);
    return { ok: true };
  });

  function pickStore({ number }) {
    const store = known.stores[number - 1];
    if (!store) return refuse('number', 'That store is not on the list.');
    pick(store);
    changed(known);
    return { ok: true, store: brief(store) };
  }

  function workOutCost(asked) {
    const sum = sumUp(asked);
    if (!sum.ok) return sum;
    known.cost = sum;
    changed(known);
    return { ...sum };
  }

  // The page calls this when the numbers in its form no longer make a sum: the letter and a new ride must not use the old ones.
  function clearCost() {
    if (!known.cost) return;
    known.cost = null;
    changed(known);
  }

  // What the visitor types above the letter is remembered, so that letter() alone gives the same letter. So is the deal of the slip
  // that led to it: {sample, ride, shop, town, cases, orderCents, host:{name, town}, others:[name] when there are any}, or null for a letter about the search.
  function letter(typed = {}, deal = known.deal) {
    for (const field of Object.keys(paper)) if (field in typed) paper[field] = clean(typed[field]);
    known.deal = deal;
    const { town, picked, stateNames } = known;
    const place = (name, state) => `${name}, ${stateNames[state]}`;
    const from = town ? place(town.name, town.state) : BLANK;
    const picking = picked ? `${picked.name} in ${place(picked.town, picked.state)}` : `${BLANK} in ${BLANK}`;
    const { cases, dollars: worth } = deal ? { cases: deal.cases, dollars: deal.orderCents && deal.orderCents / 100 } : { cases: known.cost?.cases, dollars: known.cost?.orderDollars };
    // Without any number it leaves lines to fill in by hand. With the cases alone it leaves the worth out.
    const order = cases ? `about ${inCases(cases)} a week${worth ? `, about ${dollars(worth)} at wholesale` : ''}` : `about ${BLANK} cases a week, about ${BLANK} at wholesale`;
    const neighbor = deal ? `${deal.host.name} in ${deal.host.town}` : picking;
    const others = deal?.others?.length ? ` ${all(deal.others)} would add ${deal.others.length === 1 ? 'its order' : 'their orders'} too.` : '';
    const text = [
      ...(deal?.sample ? ['Sample. The shops, their towns and the numbers in this letter are invented.'] : []),
      longDate(today()),
      [`To: ${paper.wholesaler || LINE}`, `From: ${deal ? `${deal.shop}, ${deal.town}` : `${paper.shop || LINE}, ${from}`}`].join('\n'),
      QUESTION,
      `My store is too small to meet your weekly minimum by itself. I order ${order}.`,
      `I would like to add my order to that of a nearby grocery. The one I have in mind is ${neighbor}. ${deal ? 'We have agreed on terms, if you allow it.' : 'That store has not agreed to anything yet.'}${others}`,
      'Please answer these in writing:',
      '1. Permission. May that store take in one shared order a week, shelf goods only, and pass my cases on to me for a handling fee?',
      '2. A linked account. Can you set up my store as a linked account under theirs, so that I can order from your full list at your current prices?',
      '3. Terms. Who pays if the bill is higher than expected, and how late can we change an order?',
      '4. Recalls. If a product is recalled, will you tell my store too, and not only the one that places the order?',
      'This has been done before. In North Dakota, United Natural Foods Inc. (UNFI) set up small stores as linked accounts under a larger store for $2 a month. The report about it calls the arrangement unique, so I know that this is an unusual request.',
      'The stores would share an order, not their prices. Each sets its own shelf prices.',
      `Thank you,\n\n${paper.owner || LINE}\nReach me at: ${paper.contact || LINE}`,
      `Source: North Dakota State University, "A Roadmap to Success for Rural Grocers", February 2025, page 12 (there called sister accounts). ${ROADMAP}`,
    ].join('\n\n');
    // Longest first: site-actions.js takes them out one by one, and a short one may be part of a longer one.
    return { ok: true, text, names: Object.values(paper).filter(Boolean).sort((a, b) => b.length - a.length) };
  }

  return { findNeighbors, addStore, removeStore, pickStore, workOutCost, clearCost, letter, known: () => known };
}
