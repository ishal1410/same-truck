// node --test sites/dock/page-tests/neighbors.test.mjs     (real town files, no browser, no server)
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load } from './from-source.mjs';

const { amountIn, createNeighbors, QUESTION, whereFrom } = await import('../public/js/neighbors.js');
const today = () => new Date('2027-01-05T12:00:00');
const make = (options) => createNeighbors({ load, today, ...options });
const selden = { town: 'Selden', state: 'Kansas' };

test('finds the real stores around a town, nearest first, and suggests one', async () => {
  const found = await make().findNeighbors(selden);
  assert.equal(found.ok, true);
  assert.deepEqual(found.town, { id: found.town.id, name: 'Selden', state: 'KS', people: 185 });
  assert.equal(found.total, 5);
  assert.deepEqual(found.stores[0], { number: 1, name: 'Jamboree Foods', town: 'Hoxie', state: 'KS', miles: 14.4 });
  assert.equal(found.suggestion.number, 1);
  assert.match(found.note, /straight/);
  assert.match(found.note, /None has joined/);
  assert.match(found.note, /Stores in the visitor's own town are left out/);
});

test('agents hear that nobody here knows where a truck stops, and what to do about it', async () => {
  const { note } = await make().findNeighbors(selden);
  assert.match(note, /The list does not say whether a grocery truck stops at any of them\. Say so, and that the visitor should call the store and ask\.$/);
});

test('reads the state in either place', async () => {
  const page = make();
  for (const asked of [{ town: 'Selden, Kansas' }, { town: 'Selden', state: 'KS' }, { town: 'Selden, Kansas', state: 'KS' }]) {
    assert.equal((await page.findNeighbors(asked)).town?.state, 'KS', JSON.stringify(asked));
  }
});

test('an empty or unknown town gets a reason and keeps what was found before', async () => {
  const page = make();
  await page.findNeighbors(selden);
  assert.deepEqual(await page.findNeighbors({ town: '  ' }), { ok: false, field: 'town', reason: 'Type your town, like Selden, Kansas.' });
  assert.deepEqual(await page.findNeighbors(), { ok: false, field: 'town', reason: 'Type your town, like Selden, Kansas.' });
  assert.deepEqual(await page.findNeighbors({ town: 'Seldn' }), {
    ok: false, field: 'town', reason: 'No town called Seldn. Check the spelling, or add the state.',
  });
  assert.equal(page.known().town.name, 'Selden');
});

test('a misspelled town in a known state: the nearest names there, best first, as a choice', async () => {
  const page = make();
  const asked = await page.findNeighbors({ town: 'Pallisade, Nebraska' });
  assert.deepEqual([asked.ok, asked.field, asked.reason, asked.more], [false, 'town', 'No town called Pallisade in Nebraska. Did you mean Palisade?', 0]);
  assert.deepEqual(asked.towns.map(({ name, state, people }) => [name, state, people]), [['Palisade', 'NE', 277]]);
  assert.equal((await page.findNeighbors({ town: 'Palisade', state: 'NE', id: asked.towns[0].id })).town.name, 'Palisade', 'the id picks it');
  const both = await page.findNeighbors({ town: 'Seldn', state: 'KS' });
  assert.equal(both.reason, 'No town called Seldn in Kansas. Did you mean one of these?');
  assert.deepEqual(both.towns.map(({ name }) => name), ['Selden', 'Sedan']);
  // A wrong first letter, two letters that changed places, and a phone that knew better
  for (const [typed, right] of [['Kolby KS', 'Colby'], ['Sedlen, Kansas', 'Selden'], ['Moxie, Kansas', 'Hoxie'], ['Charlestn, West Virginia', 'Charleston'], ['medisin lodge, ks', 'Medicine Lodge']]) {
    const { towns = [], reason } = await page.findNeighbors({ town: typed });
    assert.equal(towns[0]?.name, right, `${typed}: ${reason}`);
    assert.ok(towns.length <= 5);
  }
});

test('no hint asks for a state that was already given', async () => {
  const page = make();
  const none = { ok: false, field: 'town', reason: 'No town called Zzzz in Kansas. Check the spelling, or try the next town.' };
  assert.deepEqual(await page.findNeighbors({ town: 'Zzzz, Kansas' }), none);
  assert.deepEqual(await page.findNeighbors({ town: 'Zzzz', state: 'KS' }), none);
  const noState = { ok: false, field: 'state', reason: 'No state called Kansass. Type it like Selden, Kansas.' };
  assert.deepEqual(await page.findNeighbors({ town: 'Selden, Kansass' }), noState);
  assert.deepEqual(await page.findNeighbors({ town: 'Selden', state: 'Kansass' }), noState);
  assert.equal((await page.findNeighbors({ town: 'Washington, D.C.' })).town?.state, 'DC');
});

test('a ZIP code names no town here: alone it gets its own answer, beside a town it is left out', async () => {
  const page = make();
  for (const town of ['67757', '67757-1234', '67757, KS', '67757 Kansas']) {
    assert.deepEqual(await page.findNeighbors({ town }), { ok: false, field: 'town', reason: "Type the town's name, not the ZIP code." }, town);
  }
  for (const town of ['Selden, KS 67757', 'Selden KS 67757-1234', '67757 Selden, Kansas']) assert.equal((await page.findNeighbors({ town })).town?.state, 'KS', town);
  assert.equal((await page.findNeighbors({ town: ' , ' })).reason, 'Type your town, like Selden, Kansas.');
});

test('several towns with one name: asks which, and the id picks one', async () => {
  const page = make();
  const asked = await page.findNeighbors({ town: 'Selden' });
  assert.equal(asked.ok, false);
  assert.equal(asked.field, 'state');
  assert.equal(asked.reason, 'Which Selden?');
  assert.deepEqual(asked.towns.map((t) => [t.name, t.state, t.people]), [['Selden', 'KS', 185], ['Selden', 'NY', null]]);
  assert.equal(page.known().town, null);
  assert.equal(page.known().stateNames.NY, 'New York', 'the page can write the states out');
  // Two places called Bainbridge in Ohio: the state does not settle it.
  const twice = await page.findNeighbors({ town: 'Bainbridge', state: 'OH' });
  const village = twice.towns.find((t) => t.people !== null);
  assert.equal((await page.findNeighbors({ town: 'Bainbridge', state: 'OH', id: village.id })).town.people, 737);
});

test('no store near: an answer with an empty list, and a wider search', async () => {
  const page = make();
  const near = await page.findNeighbors({ town: 'Jordan, Montana' });
  assert.deepEqual([near.ok, near.total, near.stores, near.suggestion], [true, 0, [], null]);
  assert.ok((await page.findNeighbors({ town: 'Jordan, Montana', miles: 100 })).total > 0);
  assert.equal((await page.findNeighbors({ town: 'Jordan, Montana', miles: 900 })).field, 'miles');
});

test('a big city: a short list for the agent, the suggestion always in it', async () => {
  const page = make();
  const city = await page.findNeighbors({ town: 'Chicago, Illinois' });
  assert.equal(city.stores.length, 12);
  assert.ok(city.total > 100);
  const far = await page.findNeighbors({ town: 'Hoople, North Dakota' });
  assert.ok(far.stores.some((s) => s.number === far.suggestion.number));
});

test('a data file that does not load is said plainly, and the next try can work', async () => {
  let down = true;
  const page = make({ load: (path) => (down ? Promise.reject(new Error('503')) : load(path)) });
  const failed = await page.findNeighbors(selden);
  assert.deepEqual(failed, { ok: false, field: 'data', reason: 'The store list did not load. Check your connection, then look again.' });
  down = false;
  assert.equal((await page.findNeighbors(selden)).ok, true);
});

test('a slow old search never replaces a newer one', async () => {
  let release;
  const gate = new Promise((open) => { release = open; });
  const page = make({ load: async (path) => { if (path === 'stores/ND.json') await gate; return load(path); } });
  const slow = page.findNeighbors({ town: 'Hoople, North Dakota' });
  await page.findNeighbors(selden);
  release();
  assert.equal((await slow).town.name, 'Hoople');
  assert.equal(page.known().town.name, 'Selden');
});

test('the suggestion is picked at first, and the visitor can pick another', async () => {
  const page = make();
  await page.findNeighbors({ town: 'Hoople, North Dakota' });
  assert.equal(page.known().picked.town, 'Park River');
  assert.equal(page.pickStore({ number: 1 }).store.town, 'Edinburg');
  assert.equal(page.known().picked.town, 'Edinburg');
  assert.equal(page.pickStore({ number: 99 }).ok, false);
  // The three real trips in FACTS.md: 14.4 -> 21, 8.7 -> 12, 10.9 -> 15.5 road miles.
  page.pickStore({ number: 2 });
  assert.equal(page.known().roadMilesGuess, 15);
});

test('a missing store can be added, and refusals name the field', async () => {
  const page = make();
  assert.equal((await page.addStore({ name: 'Corner', town: 'Hoxie' })).ok, false, 'needs a town first');
  await page.findNeighbors(selden);
  const added = await page.addStore({ name: '<b>Corner</b>', town: 'Jennings, Kansas' });
  assert.equal(added.ok, true);
  assert.equal(added.store.name, '<b>Corner</b>');
  assert.equal(page.known().picked.name, '<b>Corner</b>');
  assert.equal(page.known().stores.length, 6);
  assert.equal((await page.addStore({ name: ' ', town: 'Hoxie' })).field, 'name');
  assert.equal((await page.addStore({ name: 'A', town: 'Hoxiee' })).field, 'town');
  assert.equal((await page.addStore({ name: 'A', town: 'Selden, Kansas' })).reason, 'That store is in your own town. Add one in another town.');
  assert.equal((await page.addStore({ name: 'A', town: 'Wichita, Kansas' })).reason, 'Wichita is more than 150 miles from Selden.');
  assert.equal((await page.addStore({ name: '<B>corner</B>', town: 'Jennings, Kansas' })).reason, 'That store is already on the list.');
  assert.equal((await page.addStore({ name: 'Jamboree Foods', town: 'Hoxie, Kansas' })).field, 'name');
  assert.equal((await page.addStore({ name: 'A', town: 'Washington' })).towns.length > 1, true);
  assert.equal(page.known().stores.length, 6);
});

test('a store farther away than the circle makes the circle wider; an added store can be taken off again', async () => {
  const page = make();
  await page.findNeighbors(selden);
  const far = await page.addStore({ name: 'Far Foods', town: 'Goodland, Kansas' });
  assert.equal(far.ok, true);
  assert.ok(far.store.miles > 40, `${far.store.miles} miles`);
  assert.equal(page.known().miles, Math.ceil(far.store.miles));
  assert.equal((await page.removeStore({ number: 1 })).ok, false, 'a store from the public list stays');
  assert.equal((await page.removeStore({ number: far.store.number })).ok, true);
  assert.ok(!page.known().stores.some(({ added }) => added));
  assert.equal(page.known().picked.name, 'Jamboree Foods');
});

test('where the stores come from is said of what is on the list, also to agents', async () => {
  const page = make();
  assert.match((await page.findNeighbors(selden)).note, / These are real stores from a public list\. None has joined/);
  await page.addStore({ name: 'Corner', town: 'Jennings, Kansas' });
  assert.match((await page.findNeighbors(selden)).note, / The visitor added 1 of these\. The rest are from a public list of real stores\. None has joined/);
  assert.equal(whereFrom([{ added: true }], 'You'), 'You added it.');
  assert.equal(whereFrom([{ added: true }, { added: true }], 'You'), 'You added them.');
  assert.equal(whereFrom([{ added: true }, {}, { added: true }], 'You'), 'You added 2 of these. The rest are from a public list of real stores.');
});

test('numbers that were taken back are not used in the letter or in a ride', async () => {
  const seen = [];
  const page = make({ changed: ({ cost }) => seen.push(cost?.cases ?? null) });
  await page.findNeighbors(selden);
  page.workOutCost({ cases: 14, orderDollars: 420, miles: 21, feeCents: 125 });
  assert.match(page.letter().text, /about 14 cases a week/);
  page.clearCost();
  page.clearCost();
  assert.equal(page.known().cost, null);
  assert.match(page.letter().text, /about ____ cases a week, about ____ at wholesale/);
  assert.deepEqual(seen, [null, 14, null], 'the page hears of it once');
});

test('works out the cost with the engine\'s own drive', () => {
  const page = make();
  assert.deepEqual(page.workOutCost({ cases: 14, orderDollars: 420, miles: 18, feeCents: 125 }), {
    ok: true, cases: 14, orderDollars: 420, miles: 18, feeCents: 125, driveCentsPerMile: 76.5,
    weeklyFeeCents: 1750, weeklyDriveCents: 2754, onTopCents: 4504, perCaseCents: 322, shareOfOrderPercent: 10.7,
  });
  for (const [field, wrong] of [['cases', [0, 1.5, 401, NaN, '14']], ['orderDollars', [0, -1, NaN]], ['miles', [-1, 1001, NaN]], ['feeCents', [-1, 1.5, NaN]]]) {
    for (const value of wrong) {
      const refused = page.workOutCost({ cases: 14, orderDollars: 420, miles: 18, feeCents: 125, [field]: value });
      assert.equal(refused.ok, false);
      assert.equal(refused.field, field);
      assert.match(refused.reason, /^Enter /);
    }
  }
});

test('what the same goods cost today turns the sum into a yes or a no', () => {
  const page = make();
  const asked = { cases: 14, orderDollars: 420, miles: 18, feeCents: 125 };
  // The goods for $420.00 and $45.04 on top: $465.04 a week.
  assert.equal(page.workOutCost({ ...asked, todayDollars: 520 }).saveCents, 5496);
  assert.equal(page.workOutCost({ ...asked, todayDollars: 450.5 }).saveCents, -1454);
  assert.equal(page.known().cost.todayDollars, 450.5);
  assert.ok(!('saveCents' in page.workOutCost({ ...asked, orderDollars: undefined, todayDollars: 520 })), 'nothing to compare with');
  for (const todayDollars of [0, -5, NaN, 1_000_001]) {
    const { ok, field, reason } = page.workOutCost({ ...asked, todayDollars });
    assert.deepEqual([ok, field, reason], [false, 'todayDollars', 'Enter dollars, like 520.']);
  }
});

test('a number may come with its unit, in every field of the sum', () => {
  for (const [field, [amount, ...ways]] of Object.entries({
    cases: [25, '25', ' 25 Cases ', '25 cases a week', '25 cases/week'],
    orderDollars: [1420, '$1,420', '1420 dollars', '$1,420 a week', '1420 dollars per week', '$1420/wk'],
    miles: [21.5, '21.5', '21.5 miles', '21.5mi', '21.5 mi. one way', '21.5 miles each way'],
    feeCents: [1.25, '$1.25', '$1.25 a case', '1.25 dollars per case', '$1.25/case'],
    todayDollars: [520, '520', '$520 a week'],
  })) for (const way of ways) assert.equal(amountIn(field, way), amount, `${field}: ${way}`);
  // Another unit makes it another number.
  for (const [field, way] of [['miles', '34 km'], ['miles', '21 cases'], ['miles', '42 miles round trip'], ['miles', 'miles'], ['feeCents', '50 cents'], ['cases', 'two dozen'], ['cases', '20-25'], ['cases', ''], ['orderDollars', '420 a month']]) {
    assert.ok(Number.isNaN(amountIn(field, way)), `${field}: ${way}`);
  }
});

test('the sum needs no order value: without it only the share of the order is missing', async () => {
  const page = make();
  await page.findNeighbors(selden);
  const { shareOfOrderPercent, orderDollars, ...sum } = page.workOutCost({ cases: 14, miles: 18, feeCents: 125 });
  assert.deepEqual([sum.ok, sum.onTopCents, sum.perCaseCents, orderDollars, shareOfOrderPercent], [true, 4504, 322, undefined, undefined]);
  assert.match(page.letter().text, /I order about 14 cases a week\.\n/, 'no hole that nothing on the page can fill');
});

test('the sum comes back also when the page takes it off again while it is told', () => {
  const page = make({ changed: () => page.clearCost() });
  assert.equal(page.workOutCost({ cases: 14, orderDollars: 420, miles: 21, feeCents: 125 }).onTopCents, 4963);
});

test('every wrong number is named at once', () => {
  const refused = make().workOutCost({ cases: 0, orderDollars: NaN, miles: -4, feeCents: 125 });
  assert.equal(refused.field, 'cases');
  assert.deepEqual(Object.keys(refused.errors), ['cases', 'orderDollars', 'miles']);
});

test('the letter: blanks when nothing is known, facts when they are', async () => {
  const page = make();
  page.workOutCost({ cases: 1, orderDollars: 30, miles: 1, feeCents: 125 });
  assert.match(page.letter().text, /about 1 case a week/);
  page.clearCost();
  const blank = page.letter().text;
  assert.match(blank, /^January 5, 2027\n/);
  assert.match(blank, /about ____ cases a week/);
  assert.match(blank, /To: _{20,}\n/, 'room to write by hand');
  assert.doesNotMatch(blank, /undefined|null|NaN/);

  await page.findNeighbors(selden);
  page.workOutCost({ cases: 14, orderDollars: 420, miles: 21, feeCents: 125 });
  const { text } = page.letter({ shop: 'Corner\nStore', owner: 'A. Baker', wholesaler: 'Plains Wholesale' });
  assert.match(text, /To: Plains Wholesale\n/);
  assert.match(text, /From: Corner Store, Selden, Kansas\n/);
  assert.match(text, /14 cases a week, about \$420 at wholesale/);
  assert.match(text, /Jamboree Foods in Hoxie, Kansas/);
  assert.match(text, /has not agreed to anything/);
  assert.match(text, /in writing/);
  assert.match(text, /linked account/);
  assert.match(text, /\n\n4\. Recalls\. If a product is recalled, will you tell my store too, and not only the one that places the order\?\n\n/);
  assert.match(text, /United Natural Foods Inc\. \(UNFI\)/);
  assert.match(text, /\$2 a month/);
  assert.match(text, /unique/);
  assert.match(text, /https:\/\/ndsu\.edu\//);
  assert.equal(page.letter().text, text, 'what was typed is remembered');
});

test('the letter asks for an answer in writing, so it says where to send one', () => {
  const page = make();
  assert.match(page.letter().text, /Thank you,\n\n_{20}\nReach me at: _{20}\n\nSource:/, 'a line to write on');
  const contact = "Dale's Grocery, 12 Main Street, Selden";
  const { text, names } = page.letter({ shop: "Dale's Grocery", owner: 'Dale', contact });
  assert.match(text, /\n\nDale\nReach me at: Dale's Grocery, 12 Main Street, Selden\n\n/);
  // The agents get the letter without these, taken out one after the other. A short one first would leave the rest of a longer one standing.
  assert.deepEqual(names, [contact, "Dale's Grocery", 'Dale']);
});

test('the letter fits a deal of any number of shops, and names those it knows of', () => {
  const page = make();
  const deal = { shop: 'Plum Hollow Grocery', town: 'Plum Hollow', cases: 14, orderCents: 42000, host: { name: 'Bell & Daughters Market', town: 'Bell Crossing' } };
  const about = (others) => page.letter({}, { ...deal, others }).text;
  assert.match(about(['Tansy Corner Store']), /if you allow it\. Tansy Corner Store would add its order too\.\n/);
  assert.match(about(['Tansy Corner Store', 'Fern & Co']), /if you allow it\. Tansy Corner Store and Fern & Co would add their orders too\.\n/);
  for (const text of [about(), about([]), page.letter({}, null).text]) {
    assert.ok(text.split('\n\n').includes(QUESTION), 'the question stands alone, so the page can make it the headline');
    assert.doesNotMatch(text, /\btwo\b|would add/i);
  }
});

test('tells the page about every change', async () => {
  const seen = [];
  const page = make({ changed: (known) => seen.push(known.town?.name ?? null) });
  await page.findNeighbors(selden);
  page.workOutCost({ cases: 14, orderDollars: 420, miles: 21, feeCents: 125 });
  assert.deepEqual(seen, ['Selden', 'Selden']);
});

test('a letter from a slip holds that deal, whatever was searched before; without a slip it is the old letter again', async () => {
  const page = make();
  await page.findNeighbors(selden);
  page.workOutCost({ cases: 30, orderDollars: 900, miles: 20, feeCents: 125 });
  const deal = { shop: 'Plum Hollow Grocery', town: 'Plum Hollow', cases: 14, orderCents: 42000, host: { name: 'Bell & Daughters Market', town: 'Bell Crossing' } };
  const { text } = page.letter({}, deal);
  assert.match(text, /From: Plum Hollow Grocery, Plum Hollow\n/);
  assert.match(text, /I order about 14 cases a week, about \$420 at wholesale\./);
  assert.match(text, /The one I have in mind is Bell & Daughters Market in Bell Crossing\. We have agreed on terms, if you allow it\./);
  assert.doesNotMatch(text, /Jamboree|has not agreed|Selden|(about|in) ____/);
  assert.match(page.letter({ shop: 'Selden Grocery', owner: 'A. Baker' }).text, /From: Plum Hollow Grocery, Plum Hollow\n[\s\S]*Bell & Daughters Market[\s\S]*A\. Baker/, 'the letter about a deal is from the shop of that deal');
  assert.match(page.letter({}, { ...deal, orderCents: null }).text, /I order about 14 cases a week\.\n/);
  assert.doesNotMatch(page.letter({}, deal).text, /sample/i);
  assert.match(page.letter({}, { ...deal, sample: true }).text, /^Sample\. The shops, their towns and the numbers in this letter are invented\.\n\n/, 'also printed, copied and shared');
  assert.match(page.letter({}, null).text, /30 cases[\s\S]*Jamboree Foods in Hoxie, Kansas\. That store has not agreed to anything yet/);
});
