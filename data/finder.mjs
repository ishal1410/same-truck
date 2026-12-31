// Town finder: works in the browser and in Node, no dependencies.
// Data files come from build.mjs. Distances are straight lines, not roads.

export const MAX_MILES = 150;
const MAX_CHOICES = 60;

/** One spelling for matching: no accents, case, spaces or punctuation; Saint = St, Fort = Ft, Mount = Mt. */
export function townKey(name) {
  return String(name)
    .normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/['’ʻ`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim().split(' ')
    .map((word) => ({ saint: 'st', sainte: 'ste', fort: 'ft', mount: 'mt' })[word] ?? word)
    .join('');
}

/** "Paso Robles" finds "El Paso de Robles (Paso Robles)". */
export function townKeys(name) {
  const inBrackets = name.match(/\((.+)\)/)?.[1];
  return [name.replace(/\(.+\)/, ''), ...(inBrackets ? [inBrackets] : [])].map(townKey);
}

export function milesBetween(a, b) {
  const rad = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * rad / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin((b.lon - a.lon) * rad / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(Math.min(1, h)));
}

/** A store the visitor knows is missing. It sits at its town's centre. Throws a readable error. */
export function missingStore(name, town) {
  const clean = typeof name === 'string' ? name.replace(/[\p{C}\s]+/gu, ' ').trim() : '';
  if (!clean || clean.length > 80) throw new TypeError('Store name must be 1 to 80 characters.');
  checkTown(town);
  return { name: clean, town: town.name, state: town.state, people: town.people, lat: town.lat, lon: town.lon, added: true };
}

/**
 * The rule: the nearest grocery in a bigger town. It is a suggestion, not a fact about who shares a truck.
 * stores must be sorted by miles. Returns null when no store passes or the town's population is unknown.
 */
export function suggestNeighbour(town, stores) {
  if (town.people === null) return null;
  return stores.find((store) => store.people !== null && store.people > town.people) ?? null;
}

/** load(path) returns the parsed JSON of one data file, e.g. (p) => fetch('/data/' + p).then((r) => r.json()) */
export function createFinder(load) {
  const files = new Map();
  const read = (path) => {
    if (!files.has(path)) {
      const file = Promise.resolve(load(path));
      files.set(path, file);
      file.catch(() => files.delete(path)); // let a dropped connection be retried
    }
    return files.get(path);
  };

  /**
   * "Selden", "Selden, KS" or "Selden Kansas".
   * -> {status:'found', town} | {status:'ask', towns, more} | {status:'none'}; more = matches left out of towns
   */
  async function search(text) {
    if (typeof text !== 'string' || text.length > 100) return { status: 'none' };
    const { states, shards } = await read('index.json');
    const townRows = async (key) => (shards.includes(key.slice(0, 2)) ? (await read(`towns/${key.slice(0, 2)}.json`)).map(toTown) : []);
    const exact = (rows, key) => rows.filter((t) => townKeys(t.name).includes(key));
    const begins = (rows, key) => {
      // "Gove" is listed as "Gove City": whole first words count before loose beginnings.
      const words = rows.filter((t) => t.name.split(/[\s-]+/).some((_, i, all) => i && townKey(all.slice(0, i).join(' ')) === key));
      return words.length || key.length < 3 ? words : rows.filter((t) => townKeys(t.name).some((k) => k.startsWith(key)));
    };

    const key = townKey(text);
    const rows = await townRows(key);
    let towns = exact(rows, key); // first, so "Port Washington" is not read as "Port", Washington
    if (!towns.length) {
      for (const [code, { name }] of Object.entries(states)) {
        const town = text.match(new RegExp(`^(.+?)[\\s,]+(?:${code}|${name})\\.?\\s*$`, 'i'))?.[1];
        if (!town) continue;
        const inState = (await townRows(townKey(town))).filter((t) => t.state === code);
        towns = exact(inState, townKey(town));
        if (!towns.length) towns = begins(inState, townKey(town));
        if (towns.length) break;
      }
    }
    if (!towns.length) towns = begins(rows, key);
    if (!towns.length) return { status: 'none' };
    if (towns.length === 1) return { status: 'found', town: towns[0] };
    towns.sort((a, b) => a.name.localeCompare(b.name) || a.state.localeCompare(b.state));
    return { status: 'ask', towns: towns.slice(0, MAX_CHOICES), more: Math.max(0, towns.length - MAX_CHOICES) };
  }

  /**
   * Groceries in other towns within `miles` straight-line miles, nearest first.
   * added: stores the visitor typed in, as [{name, town}] where town came from search().
   * -> {stores:[{name, town, state, people, lat, lon, miles, added?}], suggestion, read}
   */
  async function near(town, { miles = 40, added = [] } = {}) {
    checkTown(town);
    if (!Number.isFinite(miles) || miles < 1 || miles > MAX_MILES) throw new RangeError(`Distance must be 1 to ${MAX_MILES} miles.`);
    const { states, read: readDates } = await read('index.json');
    const close = Object.entries(states).filter(([, { box }]) => boxMiles(town, box) <= miles).map(([code]) => code);
    const lists = await Promise.all(close.map(async (state) => {
      const { towns, stores } = await read(`stores/${state}.json`);
      return stores.map(([name, at, lat, lon]) => ({ name, town: towns[at][0], state, people: towns[at][1], lat, lon }));
    }));
    const stores = [...lists.flat(), ...added.map((a) => missingStore(a?.name, a?.town))]
      .map((store) => ({ ...store, exact: milesBetween(town, store) }))
      .filter((store) => store.exact <= miles && !(store.state === town.state && townKey(store.town) === townKey(town.name)))
      .sort((a, b) => a.exact - b.exact)
      .map(({ exact, ...store }) => ({ ...store, miles: Math.round(exact * 10) / 10 }));
    return { stores, suggestion: suggestNeighbour(town, stores), read: readDates };
  }

  return { search, near };
}

function toTown([id, name, kind, state, lat, lon, people]) {
  return { id, name, kind, state, lat, lon, people };
}

function checkTown(town) {
  const ok = town && typeof town.name === 'string' && /^[A-Z]{2}$/.test(town.state)
    && Math.abs(town.lat) <= 90 && Math.abs(town.lon) <= 180
    && (town.people === null || Number.isInteger(town.people));
  if (!ok) throw new TypeError('Pick a town from the search first.');
}

/** A distance never longer than the real one to any store in the box, so no state is skipped by mistake. */
function boxMiles({ lat, lon }, [south, west, north, east]) {
  const northSouth = Math.max(south - lat, lat - north, 0) * 69;
  const eastWest = Math.max(west - lon, lon - east, 0) * 69 * Math.cos(Math.min(89, Math.max(Math.abs(lat), Math.abs(north)) + 1) * Math.PI / 180);
  return Math.max(northSouth, eastWest) * 0.98;
}
