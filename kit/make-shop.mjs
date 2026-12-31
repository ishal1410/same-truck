// Writes one shop's site from kit/template and a settings file. See README.md.
// By hand: node kit/make-shop.mjs settings.json folder
import { cpSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { finishSite } from './finish.mjs';

const template = (...parts) => join(import.meta.dirname, 'template', ...parts);
const DAYS = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday' };
const LOOKS = ['porch', 'pumps', 'brick', 'barn'];
// Letters, digits and the marks that shop names use. These words also go into the agents' instructions.
// Two double quotes in a row are out: three of them would end a text in the network file.
const NAME = /^(?!.*"")[\p{L}\p{M}\p{N} &'’"“”.,:;!?@*()/#+–-]{1,60}$/u;
// Without a model proxy of the shop's own, visitors bring their own key for the kit's default provider.
const VISITORS_KEY = { address: 'https://api.otari.ai/api/v1', model: 'alibaba/qwen3.8-flash' };

const html = (text) => String(text).replace(/[&<>"]/g, (mark) => `&#${mark.charCodeAt(0)};`);
const list = (words) => new Intl.ListFormat('en-US').format(words);
const dayNames = (days) => list(days.map((day) => DAYS[day]));

// "Weather for the next ...": a shop's own truck days, or else the days on which a neighbor's truck day is known.
function forecastDays({ truckDays, neighbors }) {
  const days = truckDays.length || new Set(neighbors.flatMap((neighbor) => neighbor.truckDays ?? [])).size;
  return days ? `${truckDays.length ? 'truck' : 'pick-up'} day${days > 1 ? 's' : ''}` : 'three days';
}

// -> the settings with every default filled in. Throws one plain sentence when an answer is missing or wrong.
export function readSettings(given) {
  const need = (ok, sentence) => { if (!ok) throw new Error(`settings: ${sentence}`); };
  const words = (value) => typeof value === 'string' && value.trim() !== '';
  // http only for a site on this computer: browsers and the contest's check want https everywhere else.
  const web = (value) => {
    if (!URL.canParse(value)) return false;
    const { protocol, hostname } = new URL(value);
    return protocol === 'https:' || (protocol === 'http:' && ['localhost', '127.0.0.1'].includes(hostname));
  };
  const zone = (value) => { try { return words(value) && Boolean(new Intl.DateTimeFormat('en-US', { timeZone: value })); } catch { return false; } };
  const days = (value) => Array.isArray(value) && value.every((day) => Object.hasOwn(DAYS, day));

  const shop = { sample: false, look: 'porch', neighbors: [], ...given };
  for (const field of ['name', 'town']) need(words(shop[field]) && NAME.test(shop[field]), `"${field}" must be 1 to 60 letters, digits or simple marks`);
  for (const field of ['about', 'usualOrder', 'pickupTimes']) need(words(shop[field]), `"${field}" needs a sentence in your own words`);
  need(Array.isArray(shop.houseRules) && shop.houseRules.length && shop.houseRules.every(words), '"houseRules" needs at least one rule');
  need(web(shop.address), '"address" must be the web address your site will have, with https://');
  need(LOOKS.includes(shop.look), `"look" must be one of ${LOOKS.join(', ')}`);
  need(days(shop.truckDays), `"truckDays" must be [] when no truck stops at your door, or name ${Object.keys(DAYS).join(', ')}`);
  need(Array.isArray(shop.neighbors), '"neighbors" must be a list, like []');
  for (const neighbor of shop.neighbors) {
    need(NAME.test(neighbor.name ?? '') && NAME.test(neighbor.town ?? ''), 'every neighbor needs a "name" and a "town"');
    need(neighbor.truckDays === undefined || days(neighbor.truckDays), `"truckDays" of ${neighbor.name} may name ${Object.keys(DAYS).join(', ')}`);
    need(neighbor.miles === undefined || (Number.isFinite(neighbor.miles) && neighbor.miles >= 0), `"miles" to ${neighbor.name} must be a number, without quotation marks`);
    need(neighbor.network === undefined || (web(neighbor.network) && /^[^?#]*[^/?#]$/.test(neighbor.network) && new URL(neighbor.network).pathname !== '/'),
      `"network" of ${neighbor.name} must be the https address that the command printed for that shop, with the network name at the end, or be left out`);
  }
  // An agent knows a neighbor by the last part of its address.
  const called = shop.neighbors.filter(({ network }) => network).map(({ network }) => network.split('/').pop());
  const twice = called.find((name, i) => called.indexOf(name) !== i);
  need(!twice, `two neighbors have a "network" that ends in ${twice}; one of them needs another "id" in its own settings`);
  if (shop.ai) need(web(shop.ai.address) && words(shop.ai.model), '"ai" needs "address", with https://, and "model"');
  const place = shop.forecast ?? {};
  need(words(place.place) && NAME.test(place.place) && Number.isFinite(place.latitude) && Number.isFinite(place.longitude),
    '"forecast" needs "place", "latitude", "longitude" and "timeZone"');
  // The 50 states and Puerto Rico.
  need(place.latitude > 17 && place.latitude < 72, '"latitude" must be between 17 and 72, like 39.0628');
  need(place.longitude > -180 && place.longitude < -64, '"longitude" must be between -180 and -64, with the minus sign, like -101.2446');
  need(zone(place.timeZone), '"timeZone" must be a name like America/Chicago, America/Denver or America/New_York');

  const plain = shop.name.normalize('NFKD').toLowerCase().replace(/[\p{M}'’]/gu, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  shop.id ??= /^[a-z]/.test(plain) ? plain : `shop_${plain}`.replace(/_$/, '');
  need(/^[a-z][a-z0-9_]*$/.test(shop.id), '"id" must be a word in small letters, like "millers_store"');
  shop.address = new URL('.', `${shop.address.replace(/\/?$/, '/')}`).href;
  shop.dock ??= JSON.parse(readFileSync(join(import.meta.dirname, '../sites.config.json'), 'utf8')).live.dock;
  need(web(shop.dock), '"dock" must be a web address, with https://');
  shop.neighbors = shop.neighbors.map((neighbor) => ({ ...neighbor, ...neighbor.network && { site: new URL('.', neighbor.network).href } }));
  shop.forecastDays = forecastDays(shop);
  return shop;
}

const origins = (shop) => [...new Set([...shop.neighbors.filter(({ network }) => network).map(({ network }) => network), shop.dock].map((address) => new URL(address).origin))];

function questions(shop) {
  // A small shop wants to hear from a shop with a truck, and the other way around.
  const reachable = shop.neighbors.filter((neighbor) => neighbor.network);
  const asked = reachable.find(({ truckDays }) => !truckDays?.length === shop.truckDays.length > 0) ?? reachable[0];
  return [
    'What are your house rules?',
    `What is the forecast for the next ${shop.forecastDays}?`,
    // It says who drives where: left open, the AI pictures a pick-up at both shops.
    ...asked ? [shop.truckDays.length ? `What would clash if ${asked.name} picked up its order here?` : `What would clash if we picked up our order at ${asked.name}?`] : [],
    shop.sample ? 'Open the ride window at the dock.' : 'Which stores near my town could share a truck?',
    // The one question that the agent has to turn down.
    'Will the road be safe tomorrow?',
  ];
}

const greeting = (shop) => `Hello from ${shop.name}. Ask about our house rules or the forecast for the next ${shop.forecastDays}`
  + `${shop.neighbors.some(({ network }) => network) ? ', let me ask a neighbor shop,' : ''} or have me ask the dock about sharing a truck.`;

function network(shop) {
  const partners = shop.neighbors.filter((neighbor) => neighbor.network);
  const dock = `${new URL(shop.dock).origin}/same_truck`;
  return fill('network.hocon', {
    SITE: JSON.stringify(shop.name),
    TOWN: JSON.stringify(shop.town),
    ID: shop.id,
    MODEL: JSON.stringify((shop.ai ?? VISITORS_KEY).model),
    QUESTIONS: JSON.stringify(questions(shop)),
    LABELS: JSON.stringify(Object.fromEntries([...partners.map((neighbor) => [neighbor.network, neighbor.name]), [dock, 'Same Truck, the dock']])),
    DOCK: JSON.stringify(dock),
    // Only a sample shop can open the dock's ride window from its chat, so only a sample shop carries a ride ticket.
    SAMPLE: shop.sample,
    REAL: !shop.sample,
    PARTNERS: partners.length > 0,
    FIRST: shop.truckDays.length ? 'the small shop' : 'the shop where the truck stops',
    NEIGHBORS: partners.map(({ network, name, town, truckDays }) => `- ${network.split('/').pop()} is ${name} in ${town}.${!truckDays ? '' : truckDays.length ? ` The truck stops there on ${dayNames(truckDays)}.` : ' No truck stops there.'}`).join('\n'),
    TRUCK: shop.truckDays.length ? `The truck stops at this shop on ${dayNames(shop.truckDays)}.` : 'No truck stops at this shop.',
    NEIGHBOR_TOOLS: partners.map((neighbor) => JSON.stringify(neighbor.network)).join(', '),
  });
}

function manifest(shop, name) {
  const ai = shop.ai ?? VISITORS_KEY;
  const about = { network: name, front_man: 'shop_counter' };
  return {
    brand: shop.name,
    networks: [{
      name, front_man: 'shop_counter', hocon: `./${name}.network.json`,
      description: `The counter at ${shop.name} in ${shop.town}: house rules, pick-up times, the forecast, and sharing a grocery truck.`,
      tags: ['agentified-website'], sample_queries: questions(shop),
    }],
    llm_router: { base_url: ai.address, mock: false, ...shop.ai && { publisher_funded: true }, byok_router: VISITORS_KEY.address },
    allowed_peers: origins(shop),
    peer_policy: { mode: 'closed', deny_origins: [], note: 'Asks only the sites in allowed_peers, each after the visitor agrees.' },
    agent_mcp: { protocol: 'nsdeploy-agent-mcp/v1', ...about, available: false, reason: 'This is a static site. A public MCP address needs a server.' },
    theme: { primary: '#9c1a30' },
    linking: {
      protocol: 'nsdeploy-link/v1', exports: [{ ...about, aliases: [name, 'shop_counter'], url: name }], imports: [],
      link_updates: { mode: 'browser-local' },
    },
    deployment: {
      mode: 'static', self_contained_runtime: true, browser_mock: false, direct_byok: true, direct_mcp_requires_cors: true, public_mcp_facade: false,
    },
    actions: { version: 1, module: './site-actions.js', bridge: './bridge/action-bridge.html', agentTools: ['get_shop_facts', 'get_truck_days', 'get_forecast'] },
  };
}

function page(shop) {
  const facts = [
    ['The truck', shop.truckDays.length ? `Stops here on ${dayNames(shop.truckDays)}` : 'Does not stop here'],
    [shop.truckDays.length ? 'What comes in' : 'Usual order', shop.usualOrder],
    ['Pick-up times', shop.pickupTimes],
  ];
  const neighbor = ({ name, town, truckDays, miles, site }) => `<li>${site ? `<a href="${html(site)}">${html(name)}</a>` : `<b>${html(name)}</b>`}`
    + ` in ${html(town)}${miles === undefined ? '' : `, ${miles} miles away`}.`
    // Without "truckDays" the owner has not said, so neither does the page.
    + `${!truckDays ? '' : truckDays.length ? ` <span>The truck stops there on ${dayNames(truckDays)}.</span>` : ' <span>No truck stops there.</span>'}</li>`;
  return fill('index.html', {
    LOOK: shop.look,
    NAME: html(shop.name),
    TOWN: html(shop.town),
    ADDRESS: html(shop.address),
    ABOUT: html(shop.about),
    // Each word gets its own board on the roadside pole. The other looks show one line of text.
    SIGN: shop.name.split(' ').map((word) => `<span>${html(word)}</span>`).join(' '),
    // A long name is painted smaller on the barn.
    LETTERS: shop.name.length,
    SAMPLE: shop.sample,
    REAL: !shop.sample,
    TRUCK: shop.truckDays.length > 0,
    TRUCK_DAYS: dayNames(shop.truckDays),
    SCENE: readFileSync(template('scenes', `${shop.look}.svg`), 'utf8').trim(),
    RULES: shop.houseRules.map((rule) => `<li>${html(rule)}</li>`).join('\n      '),
    FACTS: facts.map(([label, value]) => `<div><dt>${label}</dt><dd>${html(value)}</dd></div>`).join('\n      '),
    HAS_NEIGHBORS: shop.neighbors.length > 0,
    NEIGHBORS: shop.neighbors.map(neighbor).join('\n      '),
    FORECAST_DAYS: shop.forecastDays,
    PLACE: html(shop.forecast.place),
    DOCK: html(shop.dock),
    ASK: `Our agent knows the house rules and the forecast. It can ask ${shop.neighbors.some((neighbor) => neighbor.network) ? 'our neighbor shops and the dock' : 'the dock'}. It shows you each question first.`,
    AI_NOTE: shop.ai ? 'Your messages and the facts on this page go to an AI model.' : 'Your messages and the facts on this page go to the AI provider you choose in the settings below.',
    QUESTIONS: questions(shop).map((question) => `<li><button class="button button--plain" type="button">${html(question)}</button></li>`).join('\n      '),
  });
}

// Puts values in place of {{NAME}}. The lines between {{?NAME}} and {{/NAME}} stay only when that value is true.
function fill(file, values) {
  return readFileSync(template(file), 'utf8').replaceAll('\r', '')
    .replace(/^ *\{\{\?([A-Z_]+)\}\}\n([\s\S]*?)^ *\{\{\/\1\}\}\n/gm, (whole, name, lines) => (values[name] ? lines : ''))
    .replace(/\{\{([A-Z_]+)\}\}/g, (whole, name) => {
      if (!(name in values)) throw new Error(`${file}: nothing to put in ${whole}`);
      return values[name];
    });
}

// Writes the shop's own files into the folder "out". finishSite adds the look, the runtime and the built network.
export function makeShop(settings, out) {
  const shop = readSettings(settings);
  const name = `${shop.id}_counter`;
  const write = (file, text) => writeFileSync(join(out, file), text);
  mkdirSync(out, { recursive: true });
  for (const part of ['js', 'bridge', 'shop.css', 'site.js', 'site-actions.js']) cpSync(template(part), join(out, part), { recursive: true });
  write('index.html', page(shop));
  // What the page and the agents may know. Everything in here is public.
  const { ai, ...open } = shop;
  write('js/shop.js', `export const SHOP = ${JSON.stringify({ ...open, greeting: greeting(shop) }, null, 2)};\n`);
  // A shop that got a new name leaves no old network behind.
  for (const old of readdirSync(out)) if (/_counter\.(hocon|network\.json)$/.test(old)) rmSync(join(out, old));
  write(`${name}.hocon`, network(shop));
  write('agent-manifest.json', `${JSON.stringify(manifest(shop, name), null, 2)}\n`);
  write('links.json', `${JSON.stringify({ version: 1, networks: { [name]: {} } }, null, 2)}\n`);
  return { network: `${shop.address}${name}`, partners: origins(shop), address: shop.address };
}

// realpath: the repository may be reached through a link.
if (process.argv[1] && realpathSync(process.argv[1]) === import.meta.filename) {
  const [file, out] = process.argv.slice(2);
  try {
    if (!file || !out) throw new Error('Usage: node kit/make-shop.mjs settings.json folder');
    let settings;
    // Some editors put an invisible mark in front of the file.
    try { settings = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch (error) { throw new Error(`settings: ${file} cannot be read: ${error.message.split('\n')[0]}`); }
    const made = makeShop(settings, resolve(out));
    finishSite(resolve(out), { partners: made.partners, live: made.address.startsWith('https:') });
    console.log(`Your agent's address, for your neighbors' settings: ${made.network}`);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
