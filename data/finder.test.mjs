import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import test from 'node:test';
import { createFinder, milesBetween, missingStore, suggestNeighbour, townKey } from './finder.mjs';
import { isIndependentGrocery, repeatedNames } from './rules.mjs';

const DATA = new URL('../sites/dock/public/data/', import.meta.url);
const loaded = [];
const load = async (path) => { loaded.push(path); return JSON.parse(await readFile(new URL(path, DATA), 'utf8')); };
const finder = createFinder(load);
const town = async (text) => {
  const found = await finder.search(text);
  assert.equal(found.status, 'found', `${text}: ${found.status}`);
  return found.town;
};

test('backtest: the rule picks the neighbour three real shops use', async () => {
  for (const [from, store, to, miles] of [
    ['Selden, KS', 'Jamboree Foods', 'Hoxie', 14.4],
    ['Edinburg, ND', 'Jims Super Valu Inc', 'Park River', 8.7],
    ['Hoople, ND', 'Jims Super Valu Inc', 'Park River', 10.9],
  ]) {
    const { suggestion } = await finder.near(await town(from));
    assert.equal(suggestion.name, store);
    assert.equal(suggestion.town, to);
    assert.ok(Math.abs(suggestion.miles - miles) <= 0.2, `${from}: ${suggestion.miles}`);
  }
});

test('backtest: without "in a bigger town" Hoople would get the wrong answer', async () => {
  assert.equal((await finder.near(await town('Hoople ND'))).stores[0].town, 'Edinburg');
});

test('documented miss: Gove, Kansas took in orders for others, but the rule never picks it', async () => {
  const gove = await town('Gove, Kansas');
  assert.equal(gove.name, 'Gove City');
  const { stores } = await finder.near(gove, { miles: 40 });
  assert.ok(stores.length);
  for (const name of new Set(stores.filter((s) => s.people !== null).map((s) => `${s.town}, ${s.state}`))) {
    const { suggestion } = await finder.near(await town(name), { added: [{ name: 'Gove Community Store', town: gove }] });
    assert.notEqual(suggestion?.town, 'Gove City', name);
  }
});

test('a name shared by several states asks which one', async () => {
  for (const name of ['Selden', 'Edinburg', 'Springfield']) {
    const found = await finder.search(name);
    assert.equal(found.status, 'ask');
    assert.ok(new Set(found.towns.map((t) => t.state)).size > 1);
  }
  assert.deepEqual((await finder.search('Selden')).towns.map((t) => t.state), ['KS', 'NY']);
});

test('accents, St. and Saint, spaces and case do not matter', async () => {
  assert.equal(townKey('Española'), townKey('ESPANOLA'));
  assert.equal(townKey('Saint Paul'), townKey('St. Paul'));
  assert.equal((await town('Espanola, NM')).name, 'Española');
  assert.equal((await town('Española NM')).name, 'Española');
  assert.equal((await town('canon city, co')).name, 'Cañon City');
  for (const text of ['St. Francis, KS', 'Saint Francis, KS', 'st francis kansas']) assert.equal((await town(text)).name, 'St. Francis');
  assert.equal((await town('Mc Cook, NE')).name, 'McCook');
});

test('town names that hold a state name, and renamed or merged cities', async () => {
  const port = await finder.search('Port Washington');
  assert.ok(port.towns.every((t) => t.name === 'Port Washington'));
  assert.equal((await town('Kansas City, KS')).state, 'KS');
  assert.equal((await town('Washington DC')).state, 'DC');
  assert.equal((await town('Paso Robles, CA')).name, 'El Paso de Robles (Paso Robles)');
  assert.ok((await town('Louisville, KY')).people > 600_000);
  assert.ok((await town('Nashville, TN')).people > 600_000);
});

test('odd search text gives "none", never an error', async () => {
  for (const text of ['', '   ', ',', '???', 'zzzzqq', '.*', '(', 'x'.repeat(5000), null, undefined, 7, {}]) {
    assert.equal((await finder.search(text)).status, 'none', String(text).slice(0, 20));
  }
});

test('search text can never choose which file is read', async () => {
  loaded.length = 0;
  const fresh = createFinder(load);
  for (const text of ['../index', '..\\..\\x', '%2e%2e/', 'stores/KS', 'é/../a', '__proto__']) await fresh.search(text);
  assert.ok(loaded.every((path) => /^(index|towns\/[a-z0-9]{1,2})\.json$/.test(path)), loaded.join(' '));
});

test('near: other towns only, inside the distance, nearest first, across state lines', async () => {
  const from = await town('Oberlin, KS');
  const { stores, read } = await finder.near(from, { miles: 60 });
  assert.ok(stores.every((s, i) => s.miles <= 60 && (!i || s.miles >= stores[i - 1].miles)));
  assert.ok(stores.every((s) => !(s.town === 'Oberlin' && s.state === 'KS')));
  assert.ok(stores.some((s) => s.state === 'NE'));
  assert.match(read.stores.read, /^\d{4}-\d\d-\d\d$/);
  assert.ok((await finder.near(from, { miles: 20 })).stores.length < stores.length);
});

test('near: picking files by state box loses no store', async () => {
  const states = Object.keys((await load('index.json')).states);
  const all = (await Promise.all(states.map(async (state) => {
    const { towns, stores } = await load(`stores/${state}.json`);
    return stores.map(([, at, lat, lon]) => ({ state, town: towns[at][0], lat, lon }));
  }))).flat();
  for (const text of ['Selden, KS', 'Bristol, TN', 'Ely, MN', 'Boise, ID', 'Ketchikan, AK', 'Cairo, IL']) {
    const from = await town(text);
    const want = all.filter((s) => milesBetween(from, s) <= 100 && !(s.state === from.state && townKey(s.town) === townKey(from.name))).length;
    assert.equal((await finder.near(from, { miles: 100 })).stores.length, want, text);
  }
});

test('no known population means a list but no suggestion', async () => {
  const selden = await town('Selden, NY');
  assert.equal(selden.people, null);
  const { stores, suggestion } = await finder.near(selden);
  assert.ok(stores.length);
  assert.equal(suggestion, null);
  assert.equal(suggestNeighbour({ people: 100 }, [{ people: null }, { people: 100 }]), null);
});

test('the caller can add a missing store, and bad ones are refused', async () => {
  const selden = await town('Selden, KS');
  const jennings = await town('Jennings, KS');
  const plain = await finder.near(selden);
  const { stores, suggestion } = await finder.near(selden, { added: [{ name: '  My   Store ', town: jennings }] });
  assert.equal(stores.length, plain.stores.length + 1);
  assert.deepEqual(stores.filter((s) => s.added).map((s) => [s.name, s.town]), [['My Store', 'Jennings']]);
  assert.equal(suggestion.town, 'Hoxie'); // Jennings is smaller than Selden
  for (const name of ['', '  ', 'x'.repeat(81), 5, null]) assert.throws(() => missingStore(name, jennings), TypeError);
  for (const place of [null, {}, { ...jennings, lat: NaN }, { ...jennings, state: 'Kansas' }, { ...jennings, people: '9' }]) {
    assert.throws(() => missingStore('Store', place), TypeError);
    await assert.rejects(finder.near(place), TypeError);
  }
  await assert.rejects(finder.near(selden, { added: [null] }), TypeError);
  for (const miles of [0, -1, NaN, Infinity, 151, '30']) await assert.rejects(finder.near(selden, { miles }), RangeError);
});

test('a failed download can be tried again', async () => {
  let fail = true;
  const shaky = createFinder((path) => (fail ? Promise.reject(new Error('offline')) : load(path)));
  await assert.rejects(shaky.search('Selden, KS'), /offline/);
  fail = false;
  assert.equal((await shaky.search('Selden, KS')).status, 'found');
});

test('store rule: chains and single-food shops out, real small groceries in', () => {
  const repeated = repeatedNames(Array.from({ length: 10 }, (_, i) => [`Hen House ${i}`, `Village Market ${i}`]).flat().map((Store_Name) => ({ Store_Name })));
  const keep = (name, type = 'Grocery Store') => isIndependentGrocery({ Store_Name: name, Store_Type: type }, repeated);
  for (const name of ['Dollar General 7194', 'WAL-MART 12', 'FOOD LION 2546', 'Grabill Country Save-a-lot 21783', 'City Market 429', 'Hen House 44', 'Hildebrandt Meat Market', 'Wilson Farm Market']) assert.equal(keep(name), false, name);
  for (const name of ['Jamboree Foods', 'Basin City Market', "Baker's Market", 'Piggly Wiggly 85', 'Village Market', 'B&B Market & Deli', 'Carlton Meat And Grocery', 'Shell Creek Market 1894']) assert.equal(keep(name), true, name);
  assert.equal(keep('Jims Super Valu Inc', 'Other'), true);
  assert.equal(keep('Gus Stop II', 'Other'), false);
  assert.equal(keep('Corner Grocery', 'Convenience Store'), false);
  assert.equal(keep(null), false);
});

test('files are small: under 60 KB before the first search, and complete', async () => {
  const size = async (path) => (await stat(new URL(path, DATA))).size;
  assert.ok(await size('index.json') + await size('finder.mjs') < 60_000);
  const { shards, states, read } = await load('index.json');
  assert.deepEqual((await readdir(new URL('towns/', DATA))).sort(), shards.map((s) => `${s}.json`).sort());
  assert.equal(Object.keys(states).length, 51);
  for (const { read: day, updated } of Object.values(read)) for (const d of [day, updated]) assert.match(d, /^\d{4}-\d\d-\d\d$/);
  for (const shard of shards) assert.ok(await size(`towns/${shard}.json`) < 60_000, shard);
  loaded.length = 0;
  const fresh = createFinder(load);
  await fresh.near((await fresh.search('Selden, KS')).town);
  let total = 0;
  for (const path of loaded) total += await size(path);
  assert.ok(total < 60_000, `${loaded.join(' ')}: ${total}`);
});

test('published copies match', async () => {
  for (const file of ['finder.mjs', 'counts.json']) {
    assert.equal(await readFile(new URL(file, DATA), 'utf8'), await readFile(new URL(file, import.meta.url), 'utf8'), file);
  }
});
