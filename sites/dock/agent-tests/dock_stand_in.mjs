// The dock for these tests: its real server code (../worker.mjs) and its built page modules, in this process. No port, no browser.
// Only what Cloudflare adds is stood in for: storage, the rate limiter, and three small functions that Node does not have.
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'cloudflare:workers') return { url: 'data:text/javascript,export class DurableObject { constructor(ctx, env) { Object.assign(this, { ctx, env }); } }', shortCircuit: true };
    // The page starts itself when it loads, and needs a browser for that. The agents get the same methods without it.
    if (specifier === './js/app.js') return { url: 'data:text/javascript,export const App = globalThis.dockApp', shortCircuit: true };
    return next(specifier, context);
  },
});
Uint8Array.prototype.toHex ??= function toHex() { return Buffer.from(this).toString('hex'); };
Uint8Array.fromHex ??= (text) => new Uint8Array(Buffer.from(text, 'hex'));
crypto.subtle.timingSafeEqual ??= (a, b) => Buffer.compare(a, b) === 0;

// Every ride draws its own order. sameDraw() makes the rides after it draw the same ones again.
const chance = crypto.getRandomValues.bind(crypto);
export function sameDraw() {
  let step = 0;
  crypto.getRandomValues = (bytes) => { for (let i = 0; i < bytes.length; i++) bytes[i] = Math.imul(step += 1, 2654435761) >>> 24; return bytes; };
  return () => { crypto.getRandomValues = chance; };
}

const SITE = new URL('../../../dist/local/dock/', import.meta.url);
export const siteFile = (path) => new URL(path, SITE).href;
export const readSite = (path) => readFileSync(new URL(path, SITE), 'utf8');
export const config = JSON.parse(readFileSync(new URL('../../../sites.config.json', import.meta.url), 'utf8'));
export const BASE = config.local.dock;

const { default: worker, Ride } = await import('../worker.mjs');
const { createNeighbors } = await import(siteFile('js/neighbors.js'));
const { createKeep, createRide } = await import(siteFile('js/ride.js'));

// The local values from docs/SPEC.md. Their file is not in the repository.
const ANY = ['morning', 'midday', 'afternoon'];
const SAMPLE_LIMITS = {
  plum: { cases: 16, orderCents: 48000, maxCostCents: 390, days: ['thu'], windows: ANY, maxMiles: 30 },
  tansy: { cases: 30, orderCents: 105000, maxCostCents: 250, days: ['tue', 'wed', 'thu'], windows: ANY, maxMiles: 20 },
  bell: { roomCases: 120, minFeeCents: 75, maxBillCents: 450000, days: ['tue'], windows: ['midday', 'afternoon'] },
  cottonwood: { roomCases: 70, minFeeCents: 125, maxBillCents: 260000, days: ['thu'], windows: ['afternoon'] },
};

/** A dock with empty storage. -> {fetch, rides(): every stored ride, line} */
export function newDock() {
  const objects = new Map();
  const env = {
    SAMPLE_LIMITS: JSON.stringify(SAMPLE_LIMITS),
    CALLS: { limit: async () => ({ success: true }) },
    RIDES: {
      getByName(name) {
        if (!objects.has(name)) {
          const kept = new Map();
          const kv = { get: (key) => structuredClone(kept.get(key)), put: (key, value) => { kept.set(key, structuredClone(value)); } };
          objects.set(name, { kept, ride: new Ride({ storage: { kv, setAlarm: async () => {}, deleteAll: async () => kept.clear() } }, env) });
        }
        return objects.get(name).ride;
      },
    },
  };
  // lose: 'request' never reaches the server, 'reply' is lost on the way back.
  const line = { lose: null };
  return {
    line,
    rides: () => [...objects.values()].map(({ kept }) => structuredClone(kept.get('ride'))).filter(Boolean),
    async fetch(path, options = {}) {
      if (line.lose === 'request') throw new TypeError('Failed to fetch');
      const reply = await worker.fetch(new Request(new URL(path, BASE), { ...options, headers: { ...options.headers, Origin: BASE } }), env);
      if (line.lose === 'reply') throw new TypeError('Failed to fetch');
      return reply;
    },
  };
}

const storage = () => {
  const kept = new Map();
  return { kept, getItem: (name) => kept.get(name) ?? null, setItem: (name, value) => kept.set(name, value) };
};

/** One visitor's page without its drawing. -> {page: what App.page is, type, now, all(): everything it holds} */
export function newPage(dock) {
  const [long, tab] = [storage(), storage()];
  const { known, ...neighborMethods } = createNeighbors({ load: async (path) => JSON.parse(readSite(`data/${path}`)) });
  const ride = createRide({
    fetch: dock.fetch, keep: createKeep(() => long, 'rides'), drafts: createKeep(() => tab, 'typed'), address: `${BASE}/`, cost: () => known().cost,
  });
  return {
    page: { ...neighborMethods, ...ride.methods }, type: ride.page.type, refresh: ride.page.refresh, now: ride.now,
    all: () => structuredClone({ ride: ride.now(), known: known(), long: [...long.kept], tab: [...tab.kept], server: dock.rides() }),
  };
}
