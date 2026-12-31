// The dock's server. It answers /api/* only; page files, missing ones included, come from the assets layer.
// It logs nothing: bodies, keys, the lock and limits must not end up in a log.
import { checkFacts, SAMPLE_FACTS, sampleLimits } from './facts.mjs';
import { refuse, sha256 } from './ride.mjs';

export { Ride } from './ride.mjs';

const MAX_BODY_BYTES = 8192;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const RIDES_PER_HOUR = 20;
// Several people in one office share an address, and a sample ride is the first thing they try.
const SAMPLES_PER_HOUR = 60;
const RIDES_PER_DAY = 1000; // and as many sample rides
const RIDES_PER_NETWORK = 100;

export default {
  async fetch(request, env) {
    // The assets layer sends a missing page here when the site has no 404.html.
    if (!new URL(request.url).pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    let reply;
    try {
      reply = await answer(request, env);
    } catch {
      reply = refuse(503, 'the dock could not do this just now: try again in a minute');
    }
    return Response.json(reply.body, {
      status: reply.http,
      headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  },
};

async function answer(request, env) {
  const { success } = await env.CALLS.limit({ key: visitorOf(request) });
  if (!success) return refuse(429, 'one address gets 120 calls a minute: wait a minute');

  const url = new URL(request.url);
  const [path, id, action] = /^\/api\/rides(?:\/([0-9a-f]{32})(?:\/(seal|deal|approve|cancel))?)?$/.exec(url.pathname) ?? [];
  if (!path) return refuse(404, 'there is no such call');
  const reads = id && (!action || action === 'deal');
  if (request.method !== (reads ? 'GET' : 'POST')) return refuse(405, `use ${reads ? 'GET' : 'POST'}`);
  const ride = id && env.RIDES.getByName(`ride:${id}`);
  if (reads) return action ? ride.deal(request.headers.get('X-Ride-Key')) : ride.look();

  if (request.headers.get('Origin') !== url.origin) return refuse(403, 'changes must come from this site');
  const { body, refusal } = await readBody(request);
  if (refusal) return refusal;
  return ride ? ride[action](body) : newRide(request, env, body);
}

async function newRide(request, env, body) {
  let facts = SAMPLE_FACTS;
  let as = null;
  if (body.sample === true) {
    ({ as = 'plum' } = body);
    if (![...facts.hosts, ...facts.riders].some(({ id }) => id === as)) return refuse(400, 'must be the id of a sample shop', 'as');
    sampleLimits(env); // Better to fail now than after the visitor has sealed.
  } else {
    const checked = checkFacts(body);
    if (!checked.ok) return refuse(400, checked.reason, checked.field);
    facts = checked.facts;
  }
  const now = Date.now();
  const midnight = (Math.floor(now / DAY_MS) + 1) * DAY_MS;
  const counterOf = async (kind, address) => env.RIDES.getByName(`${kind}:${await sha256(address)}`);
  if (!await (await counterOf(as ? 'visitor:sample' : 'visitor', visitorOf(request))).count(as ? SAMPLES_PER_HOUR : RIDES_PER_HOUR, now + HOUR_MS)) {
    return refuse(429, 'too many rides were started from this internet connection. Try again within the hour. The store search and the sum still work');
  }
  const network = networkOf(request);
  if (network && !await (await counterOf('network', network)).count(RIDES_PER_NETWORK, midnight)) {
    return refuse(429, `one network can start ${RIDES_PER_NETWORK} rides a day: new ones open at midnight UTC`);
  }
  // Counted apart, so that real rides cannot shut the sample, nor the other way round.
  if (!await env.RIDES.getByName(as ? 'day:sample' : 'day').count(RIDES_PER_DAY, midnight)) {
    return refuse(429, `the dock has started all the ${as ? 'sample rides' : 'rides'} it can today: new ones open at midnight UTC`);
  }
  const id = crypto.getRandomValues(new Uint8Array(16)).toHex();
  return env.RIDES.getByName(`ride:${id}`).create(id, facts, as);
}

async function readBody(request) {
  const bytes = [];
  // Counted while reading, because a sender can leave out or misstate the length.
  for await (const chunk of request.body ?? []) {
    if (bytes.length + chunk.byteLength > MAX_BODY_BYTES) return { refusal: refuse(413, 'the request is over 8 KB') };
    bytes.push(...chunk);
  }
  try {
    const body = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes)));
    if (body && typeof body === 'object' && !Array.isArray(body)) return { body };
  } catch { /* answered below */ }
  return { refusal: refuse(400, 'the request must be a JSON object') };
}

// Cloudflare sets this header itself. One IPv6 home owns a whole /64, so that counts as one visitor.
const addressOf = (request) => request.headers.get('CF-Connecting-IP') ?? 'unknown';
const visitorOf = (request) => firstParts(addressOf(request), 4) ?? addressOf(request);
// One customer can hold a whole /48 of such homes. An IPv4 address has no network here.
const networkOf = (request) => firstParts(addressOf(request), 3);

// The first `count` parts of an IPv6 address, or null for any other.
function firstParts(address, count) {
  if (!address.includes(':')) return null;
  const [head, tail] = address.split('::').map((part) => (part ? part.split(':') : []));
  const zeros = tail ? Array(8 - head.length - tail.length).fill('0') : [];
  return [...head, ...zeros, ...(tail ?? [])].slice(0, count).map((part) => parseInt(part, 16)).join(':');
}
