// Reads the three public sources and writes the town finder's data files.
//   node data/build.mjs           reuse the downloads in data/cache when they are there
//   node data/build.mjs --fresh   download everything again
import { copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import { milesBetween, townKey, townKeys } from './finder.mjs';
import { TYPES, isIndependentGrocery, repeatedNames } from './rules.mjs';

const HERE = new URL('./', import.meta.url);
const CACHE = new URL('cache/', HERE);
const OUT = new URL('../sites/dock/public/data/', HERE);
const STORES = 'https://services1.arcgis.com/RLQu0rK7h4kbsBq5/arcgis/rest/services/snap_retailer_location_data/FeatureServer/0';
const PEOPLE = 'https://www2.census.gov/programs-surveys/popest/datasets/2020-2025/cities/totals/sub-est2025.csv';
const PLACES = 'https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2026_Gazetteer/2026_Gaz_place_national.zip';
const STATES = 'AL:Alabama AK:Alaska AZ:Arizona AR:Arkansas CA:California CO:Colorado CT:Connecticut DE:Delaware DC:District_of_Columbia FL:Florida GA:Georgia HI:Hawaii ID:Idaho IL:Illinois IN:Indiana IA:Iowa KS:Kansas KY:Kentucky LA:Louisiana ME:Maine MD:Maryland MA:Massachusetts MI:Michigan MN:Minnesota MS:Mississippi MO:Missouri MT:Montana NE:Nebraska NV:Nevada NH:New_Hampshire NJ:New_Jersey NM:New_Mexico NY:New_York NC:North_Carolina ND:North_Dakota OH:Ohio OK:Oklahoma OR:Oregon PA:Pennsylvania RI:Rhode_Island SC:South_Carolina SD:South_Dakota TN:Tennessee TX:Texas UT:Utah VT:Vermont VA:Virginia WA:Washington WV:West_Virginia WI:Wisconsin WY:Wyoming'
  .split(' ').map((s) => s.replaceAll('_', ' ').split(':'));
const STATE_NAME = new Map(STATES);

// ---- download ----

async function get(url) {
  const reply = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (!reply.ok) throw new Error(`${reply.status} from ${url}`);
  return reply;
}

async function download() {
  await mkdir(CACHE, { recursive: true });
  const today = new Date().toLocaleDateString('sv'); // sv writes YYYY-MM-DD, in local time
  const day = (value) => new Date(value).toISOString().slice(0, 10);

  const query = async (params) => {
    const body = await (await get(`${STORES}/query?${new URLSearchParams({ f: 'json', ...params })}`)).json();
    if (body.error) throw new Error(`Store list: ${JSON.stringify(body.error)}`); // ArcGIS sends errors with status 200
    return body;
  };
  const where = `Store_Type IN (${TYPES.map((t) => `'${t}'`).join(',')})`;
  const layer = await (await get(`${STORES}?f=json`)).json();
  const { count } = await query({ where, returnCountOnly: 'true' });
  const offsets = Array.from({ length: Math.ceil(count / 1000) }, (_, i) => i * 1000);
  const rows = [];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let offset; (offset = offsets.shift()) !== undefined;) {
      const { features } = await query({
        where, outFields: 'ObjectId,Store_Name,City,State,Store_Type,Latitude,Longitude', returnGeometry: 'false',
        orderByFields: 'ObjectId', resultOffset: offset, resultRecordCount: 1000,
      });
      rows.push(...features.map((f) => f.attributes));
    }
  }));
  if (new Set(rows.map((r) => r.ObjectId)).size !== count) throw new Error(`Store list: expected ${count} rows, got ${rows.length}`);
  rows.sort((a, b) => a.ObjectId - b.ObjectId);

  const people = await get(PEOPLE);
  const places = await get(PLACES);
  const zip = Buffer.from(await places.arrayBuffer());
  // One file in the zip: sizes and name lengths are at fixed places in its local header (PKWARE APPNOTE 4.3.7).
  const start = 30 + zip.readUInt16LE(26) + zip.readUInt16LE(28);
  const text = inflateRawSync(zip.subarray(start, start + zip.readUInt32LE(18)));

  await writeFile(new URL('stores.json', CACHE), JSON.stringify(rows));
  await writeFile(new URL('people.csv', CACHE), Buffer.from(await people.arrayBuffer()));
  await writeFile(new URL('places.txt', CACHE), text);
  await writeFile(new URL('read.json', CACHE), JSON.stringify({
    stores: { source: 'USDA list of stores that accept SNAP food benefits', url: STORES, read: today, updated: day(layer.editingInfo.dataLastEditDate) },
    people: { source: 'US Census Bureau population estimates, July 1, 2025', url: PEOPLE, read: today, updated: day(people.headers.get('last-modified')) },
    places: { source: 'US Census Bureau 2026 Gazetteer, places', url: PLACES, read: today, updated: day(places.headers.get('last-modified')) },
  }));
}

// ---- towns ----

const KINDS = { 25: 'city', 43: 'town', 47: 'village', 21: 'borough', 57: 'CDP', 37: 'municipality', 53: 'city and borough' };

/** "Gove City city" -> "Gove City"; "Nashville-Davidson metropolitan government (balance)" -> "Nashville". */
function plainName(name, code) {
  const kind = KINDS[code];
  if (kind && name.endsWith(` ${kind}`)) return name.slice(0, -kind.length - 1).replace(/, .*/, '');
  return name.replace(/ \(balance\)$/, '').replace(/[-/,].*/, '')
    .replace(/ (city|corporation|(unified|consolidated|metropolitan|metro) government|urban county)$/, '');
}

function readTowns(placesText, peopleText) {
  const people = new Map();
  for (const line of peopleText.trim().split(/\r?\n/).slice(1)) {
    const cells = line.split(',');
    if (cells[0] === '162') people.set(cells[1] + cells[3], Number(cells.at(-1))); // last column: POPESTIMATE2025
  }
  const [head, ...lines] = placesText.trim().split(/\r?\n/);
  if (!head.startsWith('USPS|GEOID|GEOIDFQ|ANSICODE|NAME|LSAD|FUNCSTAT|')) throw new Error('Gazetteer columns changed');
  return lines.map((line) => line.split('|'))
    .filter((c) => STATE_NAME.has(c[0]) && c[1] !== '2148000') // the old Louisville KY, replaced by 2148006
    .map((c) => ({
    id: c[1], name: plainName(c[4], c[5]), kind: c[5] === '57' ? 'unincorporated place' : KINDS[c[5]] ?? 'city',
    state: c[0], lat: Number(c[11]), lon: Number(c[12]), people: people.get(c[1]) ?? null,
  }));
}

// ---- stores ----

const titleCase = (s) => (/[a-z]/.test(s) ? s : s.toLowerCase().replace(/(^|[\s\-/&(.])(\p{L})/gu, (m) => m.toUpperCase()))
  .replace(/\bIga\b/g, 'IGA').replace(/\s+/g, ' ').trim();
const round = (n) => Math.round(n * 1e4) / 1e4;

function readStores(rows, towns) {
  const byKey = new Map();
  for (const town of towns) {
    for (const key of townKeys(town.name)) {
      const at = town.state + key;
      byKey.set(at, [...(byKey.get(at) ?? []), town]);
    }
  }
  const repeated = repeatedNames(rows);
  const kept = rows.filter((r) => STATE_NAME.has(r.State) && r.City && r.Latitude && r.Longitude && isIndependentGrocery(r, repeated));
  return kept.map((r) => {
    const spot = { lat: round(r.Latitude), lon: round(r.Longitude) };
    // The list gives a mailing town. When a state has two places of that name, take the nearer one.
    const key = r.State + townKey(r.City);
    const [town] = [...(byKey.get(key) ?? byKey.get(`${key}city`) ?? [])].sort((a, b) => milesBetween(spot, a) - milesBetween(spot, b));
    return { name: titleCase(r.Store_Name), town: town?.name ?? titleCase(r.City), state: r.State, people: town?.people ?? null, townId: town?.id, ...spot };
  });
}

/** Census puts San Francisco's point out at sea. When 5+ stores centre over 15 miles from it, use their middle. */
function moveStrayCentres(towns, stores) {
  const byId = Object.groupBy(stores.filter((s) => s.townId), (s) => s.townId);
  const middle = (list) => list.toSorted((a, b) => a - b)[list.length >> 1];
  for (const town of towns) {
    const own = byId[town.id] ?? [];
    const centre = { lat: middle(own.map((s) => s.lat)), lon: middle(own.map((s) => s.lon)) };
    if (own.length >= 5 && milesBetween(town, centre) > 15) Object.assign(town, centre);
  }
}

// ---- count ----

function count(stores, read) {
  const nearestBigger = (store, cap = Infinity) => {
    let best = Infinity;
    for (const other of stores) {
      if (other.people === null || other.people <= store.people || other.people > cap || Math.abs(other.lat - store.lat) > 0.5) continue;
      best = Math.min(best, milesBetween(store, other));
    }
    return best;
  };
  const known = stores.filter((s) => s.people !== null);
  const line = (most) => {
    const small = known.filter((s) => s.people <= most);
    const within = small.filter((s) => nearestBigger(s) <= 30).length;
    return {
      groceries: small.length, towns: new Set(small.map((s) => s.townId)).size,
      withBiggerTownGroceryWithin30Miles: within, percent: Math.round(within / small.length * 1000) / 10,
      sameButBiggerTownHasAtMost10000People: small.filter((s) => nearestBigger(s, 10_000) <= 30).length,
    };
  };
  return {
    townsOf1000OrFewer: line(1000), townsOf500OrFewer: line(500),
    independentGroceriesKept: stores.length, withKnownTownPopulation: known.length, townPopulationUnknown: stores.length - known.length,
    method: 'Independent groceries from the USDA SNAP store list (rule in data/rules.mjs), 50 states and DC. Town = the mailing town on the list, matched by name and state to a Census place; population = Census estimate for July 1, 2025. For each grocery in a town of 1,000 people or fewer: is there a kept grocery whose town has more people within 30 straight-line miles, store to store?',
    limits: [
      'Only stores that accept SNAP are on the list, and some small groceries are missing or listed as convenience stores, which are left out.',
      'Census gives no yearly population for unincorporated places, or in this file for New England style towns, so groceries there are not counted.',
      'A mailing town can differ from the town a store stands in. Road miles are longer than straight lines.',
      'Being near a bigger grocery does not show that the two stores could or would share a truck.',
    ],
    read,
  };
}

// ---- write ----

const groupBy = (list, key) => Object.entries(Object.groupBy(list, key)).sort(([a], [b]) => (a < b ? -1 : 1));
const lines = (rows) => `[\n${rows.map((r) => JSON.stringify(r)).join(',\n')}\n]`;

async function build() {
  const cached = (name) => readFile(new URL(name, CACHE), 'utf8');
  if (process.argv.includes('--fresh') || !(await cached('read.json').catch(() => null))) await download();
  const read = JSON.parse(await cached('read.json'));
  const towns = readTowns(await cached('places.txt'), await cached('people.csv'));
  const stores = readStores(JSON.parse(await cached('stores.json')), towns);

  moveStrayCentres(towns, stores);

  await rm(new URL('towns/', OUT), { recursive: true, force: true });
  await rm(new URL('stores/', OUT), { recursive: true, force: true });
  await mkdir(new URL('towns/', OUT), { recursive: true });
  await mkdir(new URL('stores/', OUT), { recursive: true });

  const shards = groupBy(towns.flatMap((t) => [...new Set(townKeys(t.name).map((k) => k.slice(0, 2)))].map((shard) => ({ shard, t }))), (x) => x.shard);
  for (const [shard, list] of shards) {
    await writeFile(new URL(`towns/${shard}.json`, OUT), lines(list.map(({ t }) => [t.id, t.name, t.kind, t.state, round(t.lat), round(t.lon), t.people])));
  }

  const states = {};
  for (const [state, list] of groupBy(stores, (s) => s.state)) {
    const names = [...new Map(list.map((s) => [`${s.town}|${s.people}`, [s.town, s.people]])).values()];
    const at = new Map(names.map(([town, people], i) => [`${town}|${people}`, i]));
    const rows = list.map((s) => [s.name, at.get(`${s.town}|${s.people}`), s.lat, s.lon]);
    await writeFile(new URL(`stores/${state}.json`, OUT), `{"towns":${lines(names)},"stores":${lines(rows)}}`);
    const lats = list.map((s) => s.lat), lons = list.map((s) => s.lon);
    states[state] = { name: STATE_NAME.get(state), box: [Math.min(...lats), Math.min(...lons), Math.max(...lats), Math.max(...lons)] };
  }
  await writeFile(new URL('index.json', OUT), JSON.stringify({ read, shards: shards.map(([s]) => s), states }));

  const counts = JSON.stringify(count(stores, read), null, 2);
  await writeFile(new URL('counts.json', HERE), counts);
  await writeFile(new URL('counts.json', OUT), counts);
  await copyFile(new URL('finder.mjs', HERE), new URL('finder.mjs', OUT));
  console.log(counts);
}

await build();
