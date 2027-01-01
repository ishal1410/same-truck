// Part 3 without the page, against the real server. Every "browser" here is one createRide with a storage of its own.
// node --test sites/dock/page-tests/ride.test.mjs
import './from-source.mjs';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { checkFacts } from '../facts.mjs';
import { DOCK, startDock } from './dock.mjs';

const { createRide, createKeep } = await import('../public/js/ride.js');

let stop;
before(async () => { stop = await startDock(); });
after(() => stop?.());

// A storage like the browser's. full: it refuses to keep anything.
const storage = (full) => {
  const kept = new Map();
  return { kept, getItem: (name) => kept.get(name) ?? null, setItem(name, value) { if (full) throw new Error('full'); kept.set(name, value); } };
};
let visitors = 0;
function browser({ long = storage(), tab = storage() } = {}) {
  const address = `192.0.2.${++visitors}`;
  // lose: 'request' never reaches the server, 'reply' is lost on the way back. answer: something else answers.
  // hold: a promise that every reply waits for.
  const line = { lose: null, answer: null, hold: null, calls: [] };
  const states = [];
  const ride = createRide({
    keep: createKeep(() => long, 'rides'), drafts: createKeep(() => tab, 'typed'), address: `${DOCK}/`, cost: () => null, changed: (now) => states.push(now),
    fetch: async (path, options = {}) => {
      line.calls.push([options.method ?? 'GET', path]);
      if (line.lose === 'request') throw new TypeError('Failed to fetch');
      if (line.answer) return line.answer();
      const reply = await fetch(new URL(path, DOCK), { ...options, headers: { ...options.headers, Origin: DOCK, 'CF-Connecting-IP': address } });
      await line.hold;
      if (line.lose === 'reply') throw new TypeError('Failed to fetch');
      return reply;
    },
  });
  return { ...ride.methods, ...ride.page, line, long, tab, states, now: ride.now };
}
const small = (more) => ({ cases: '20', orderCents: '600', maxCostCents: '5.00', maxMiles: '40', days: ['tue', 'fri'], windows: ['midday'], ...more });
const truck = (more) => ({ roomCases: '200', minFeeCents: '0.50', maxBillCents: '9000', days: ['tue'], windows: ['midday', 'afternoon'], ...more });
const pair = {
  kind: 'real', me: 'small1', shops: [{ id: 'truck1', name: 'Mill Street Market', town: 'Ansel', truckDays: ['tue'] }, { id: 'small1', name: 'Fern Grocery', town: 'Corin' }],
  miles: { small1: { truck1: 12 } },
};
const seal = async (visitor, typed) => { visitor.type(typed); return visitor.sealTyped(); };
const sayYes = (visitor) => visitor.approve({ termsId: visitor.rideState().deal.termsId });

// Two browsers: the small shop starts, the truck stop opens its link.
async function two(typed = {}) {
  const fern = browser();
  assert.equal((await fern.startRide(pair)).ok, true);
  const mill = browser();
  assert.equal((await mill.openRide(fern.now().links.truck1)).ok, true);
  if (typed.fern) assert.deepEqual(await seal(fern, typed.fern), { ok: true, status: 'open' });
  if (typed.mill) await seal(mill, typed.mill);
  return { fern, mill };
}

for (const as of ['plum', 'tansy', 'bell', 'cottonwood']) {
  test(`a visitor plays ${as} from start to agreed with the filled-in numbers`, async () => {
    const visitor = browser();
    const started = await visitor.startRide({ kind: 'sample', as });
    assert.equal(started.ok, true);
    assert.equal(visitor.rideState().you, visitor.now().me.name);
    assert.equal(visitor.checkTyped().ok, true);
    assert.equal(visitor.checkTyped().warning, null);
    assert.deepEqual(await visitor.sealTyped(), { ok: true, status: 'deal' });
    assert.equal(visitor.rideState().status, 'deal');
    assert.equal(visitor.now().draw.matches, true);
    assert.equal(visitor.now().draw.position, visitor.now().deal.position);
    assert.deepEqual(await sayYes(visitor), { ok: true, status: 'agreed' });
    assert.equal(visitor.rideState().status, 'agreed');
  });
}

test('the largest ride: six browsers, two trucks side by side, everyone agreed', async () => {
  const smalls = ['small1', 'small2', 'small3', 'small4'];
  const near = { small1: [5, 90], small2: [9, 90], small3: [90, 7], small4: [90, 11.5] };
  const people = { small1: browser() };
  const { ok } = await people.small1.startRide({
    kind: 'real', me: 'small1',
    shops: [
      { id: 'truck1', name: 'Mill Street Market', town: 'Ansel', truckDays: ['tue'] }, { id: 'truck2', name: 'Pine Foods', town: 'Esker', truckDays: ['fri'] },
      ...smalls.map((id) => ({ id, name: `Shop ${id}`, town: 'Corin' })),
    ],
    miles: Object.fromEntries(smalls.map((id) => [id, { truck1: near[id][0], truck2: near[id][1] }])),
  });
  assert.equal(ok, true);
  assert.deepEqual(Object.keys(people.small1.now().links).sort(), ['small2', 'small3', 'small4', 'truck1', 'truck2']);
  for (const [id, link] of Object.entries(people.small1.now().links)) {
    people[id] = browser();
    assert.equal((await people[id].openRide(link)).ok, true);
    assert.equal(people[id].now().links, null, 'only the browser that started the ride holds the links');
    assert.equal(people[id].now().invited, true);
  }
  for (const id of smalls) await seal(people[id], small());
  await seal(people.truck1, truck());
  assert.equal((await seal(people.truck2, truck({ days: ['fri'] }))).status, 'deal');
  for (const person of Object.values(people)) await person.refresh();
  assert.deepEqual(people.truck1.rideState().deal, { ...people.truck1.rideState().deal, terms: null, termsId: null, waitingFor: ['Shop small1', 'Shop small2'] });
  for (const id of smalls) assert.equal((await sayYes(people[id])).status, 'deal');
  for (const id of ['truck1', 'truck2']) { await people[id].refresh(); assert.equal((await sayYes(people[id])).status, 'agreed'); }
  for (const person of Object.values(people)) {
    await person.refresh();
    assert.equal(person.rideState().status, 'agreed');
    assert.equal(person.now().draw.matches, true);
  }
  assert.equal(people.small1.now().links, null, 'spent links are gone');
  assert.doesNotMatch(people.small1.long.kept.get('rides'), /"(invite|lock|others)"/, 'and so are the keys behind them');
});

test('what an agent can read holds no limit, no case count, no order value and no key', async () => {
  const { fern, mill } = await two({ fern: small({ cases: '37', orderCents: '1234.57' }), mill: truck({ roomCases: '7919' }) });
  await fern.refresh();
  await sayYes(fern);
  await mill.refresh();
  for (const visitor of [fern, mill]) {
    const said = JSON.stringify(visitor.rideState());
    assert.doesNotMatch(said, /\b37\b|123457|1234\.57|7919|"(cases|orderCents|weeklyFeeCents|key|made|lock|links)"/);
    const { made } = visitor.now().record;
    assert.ok(made && !said.includes(made));
    assert.match(said, /Sealed limits are not in this/);
    assert.match(said, /"feeCents":\d+/);
  }
  assert.match(JSON.stringify(mill.slip()), /37 cases, \$1,234\.57/, 'the page itself shows the shop with the truck its order');
});

// ---- House rules of real shops

const wrote = { fern: small({ houseRules: 'Somebody has to help me lift.' }), mill: truck({ houseRules: 'Back door shuts at two.\nKnock hard.' }) };

test('house rules go along with the limits; the agent that can act hears who wrote some, and only the comparing one reads them', async () => {
  const { fern, mill } = await two(wrote);
  await fern.refresh();
  const words = [{ name: 'Mill Street Market', rules: ['Back door shuts at two.', 'Knock hard.'] }, { name: 'Fern Grocery', rules: ['Somebody has to help me lift.'] }];
  assert.deepEqual(fern.now().deal.houseRules.map(({ id }) => id), ['truck1', 'small1']);
  assert.doesNotMatch(JSON.stringify(fern.rideState()), /shuts|Knock|lift/);
  assert.deepEqual(fern.rideState().deal.houseRulesFrom, ['Mill Street Market', 'Fern Grocery']);
  assert.deepEqual(fern.houseRules(), { ok: true, shops: words });
  assert.deepEqual(mill.houseRules(), { ok: false, field: 'deal', reason: 'The small shops answer first.' });
  await sayYes(fern);
  await mill.refresh();
  assert.deepEqual(mill.houseRules().shops, words);
});

test('when there are no house rules to read, the reason is said', async () => {
  const visitor = browser();
  assert.deepEqual(visitor.houseRules(), { ok: false, field: 'ride', reason: 'No ride is open on this page.' });
  await visitor.startRide({ kind: 'sample', as: 'plum' });
  assert.match(visitor.houseRules().reason, /There is no deal yet\./);
  visitor.type({ ...visitor.now().typed, houseRules: ' I cannot lift. \n\nCall me.' });
  await visitor.sealTyped();
  assert.deepEqual(visitor.houseRules(), { ok: true, shops: [{ name: 'Plum Hollow Grocery', rules: ['I cannot lift.', 'Call me.'] }] }, 'a sample shop has only the words in the form');
  visitor.type({ ...visitor.now().typed, houseRules: '' });
  const { fern } = await two({ fern: small(), mill: truck() });
  assert.match(fern.houseRules().reason, /There is no deal yet\./);
  await fern.refresh();
  assert.match(fern.houseRules().reason, /No shop in this deal wrote house rules\./);
  assert.deepEqual(fern.rideState().deal.houseRulesFrom, []);
  await fern.cancel({ reason: 'road' });
  assert.match(fern.houseRules().reason, /There is no deal\./);
});

test('the page remembers for which ride the house rules were read last, once', async () => {
  const { fern } = await two(wrote);
  await fern.refresh();
  assert.equal(fern.rulesReadFor(), null);
  fern.houseRules();
  const { id, as } = fern.now().record;
  assert.equal(fern.rulesReadFor(), `${id}.${as}`);
  assert.equal(fern.rulesReadFor(), null, 'an answer counts only when the rules were read for it');
});

test('house rules that are too long are named before anything is sealed, and the form stays as it was', async () => {
  const { fern } = await two();
  const typed = small({ houseRules: 'Knock hard.\n'.repeat(11) });
  for (const houseRules of ['x'.repeat(501), typed.houseRules]) {
    fern.type({ ...typed, houseRules });
    assert.deepEqual(fern.checkTyped().errors, { houseRules: 'House rules: at most ten lines and 500 letters.' });
  }
  assert.deepEqual(await seal(fern, typed), { ok: false, field: 'houseRules', reason: 'House rules: at most ten lines and 500 letters.' });
  fern.type(small({ houseRules: `${'Knock hard.\n\n'.repeat(10)}\n` }));
  assert.equal(fern.checkTyped().ok, true, 'empty lines do not count');
  fern.type(typed);
  assert.equal(fern.now().status, 'open');
  assert.deepEqual(fern.now().typed, typed);
  fern.type(small({ houseRules: 'Knock hard.' }));
  assert.equal(fern.checkTyped().houseRules, 'Knock hard.', 'for the dialog that asks before sealing');
});

test('the server\'s hash of the terms, which gives the case count away, stays out of what agents read', async () => {
  const visitor = browser();
  await visitor.startRide({ kind: 'sample', as: 'plum' });
  await visitor.sealTyped();
  const { deal } = visitor.rideState();
  assert.ok(!JSON.stringify(visitor.rideState()).includes(visitor.now().deal.dealHash));
  assert.match(deal.termsId, /^[0-9a-f]{32}$/);
  await visitor.refresh();
  assert.equal(visitor.rideState().deal.termsId, deal.termsId, 'the same terms keep their mark');
  assert.equal((await sayYes(visitor)).status, 'agreed');
  assert.equal(visitor.rideState().deal.termsId, deal.termsId);
});

test('two tabs of one browser: the second cannot take the key of the first', async () => {
  const long = storage();
  const first = browser({ long });
  await first.startRide({ kind: 'sample', as: 'plum' });
  const second = browser({ long });
  await second.openRide(second.rides()[0].id);
  first.type({ ...first.now().typed, cases: '15' });
  assert.equal((await first.sealTyped()).status, 'deal');
  const link = first.now().privateLink;
  second.type({ ...second.now().typed, cases: '20' });
  assert.deepEqual(await second.sealTyped(), { ok: true, status: 'deal' });
  assert.equal(second.now().deal.terms.cases, 15);
  assert.equal(second.now().privateLink, link);
  assert.equal(second.now().firstTryCounted, true, 'the page says which numbers count');
  assert.equal(second.now().limits, null, 'and compares nothing with the others');
  const again = browser({ long });
  assert.equal((await again.openRide(again.rides()[0].id)).status, 'deal');
  assert.equal((await sayYes(again)).status, 'agreed');
});

test('two tabs that seal at the same moment, or look while the other seals, keep one key', async () => {
  const long = storage();
  const first = browser({ long });
  await first.startRide(pair);
  const second = browser({ long });
  await second.openRide(second.rides()[0].id);
  let release;
  second.line.hold = new Promise((open) => { release = open; });
  const looking = second.refresh();
  first.type(small());
  second.type(small({ cases: '30' }));
  const sealing = [first.sealTyped(), second.sealTyped()];
  await sealing[0];
  release();
  await looking;
  assert.deepEqual(await Promise.all(sealing), [{ ok: true, status: 'open' }, { ok: true, status: 'open' }]);
  for (const tab of [first, second, browser({ long })]) {
    if (!tab.now().record) await tab.openRide(tab.rides()[0].id);
    await tab.refresh();
    assert.equal(tab.rideState().status, 'sealed');
    assert.equal(tab.now().privateLink, first.now().privateLink);
  }
  assert.equal(second.now().limits, null, 'which numbers arrived first is not known here');
});

test('a tab that has not heard of the sealing can still call the ride off', async () => {
  const long = storage();
  const first = browser({ long });
  await first.startRide(pair);
  const second = browser({ long });
  await second.openRide(second.rides()[0].id);
  await seal(first, small());
  assert.deepEqual(await second.cancel({ reason: 'other' }), { ok: true, status: 'canceled' });
});

test('the next day, with only the private link, in another browser', async () => {
  const { fern, mill } = await two({ fern: small() });
  const link = fern.now().privateLink;
  assert.match(link, /^http:\/\/localhost:8800\/#ride=[0-9a-f]{32}&as=small1&key=[0-9a-f]{32}&list=[0-9a-f]{64}$/);
  const next = browser();
  assert.equal((await next.openRide(link)).status, 'sealed');
  await seal(mill, truck());
  await next.refresh();
  assert.equal(next.rideState().status, 'deal');
  assert.equal(next.now().draw.matches, true, 'the fingerprint came with the link');
  assert.equal(next.now().limits, null, 'the numbers were typed elsewhere');
  assert.equal(next.slip().note, null);
  assert.equal((await sayYes(next)).status, 'deal');
  assert.equal(next.now().privateLink, link);
});

test('a lost reply: sealing again counts once, with the numbers of the first try', async () => {
  const { fern } = await two();
  fern.type(small({ cases: '21' }));
  fern.line.lose = 'reply';
  const lost = await fern.sealTyped();
  assert.equal(lost.ok, false);
  assert.equal(lost.field, 'dock');
  assert.match(fern.long.kept.get('rides'), /"made":"[0-9a-f]{32}"/, 'the key was saved before it was sent');
  fern.line.lose = null;
  fern.type(small({ cases: '30' }));
  assert.deepEqual(await fern.sealTyped(), { ok: true, status: 'open' });
  assert.equal(fern.now().limits.cases, 21);
  assert.equal(fern.now().firstTryCounted, true);
});

test('a lost reply, then the page is loaded again', async () => {
  const { fern } = await two();
  fern.line.lose = 'reply';
  await seal(fern, small());
  const again = browser(fern);
  assert.equal((await again.openRide(again.rides()[0].id)).status, 'sealed');
  assert.ok(again.now().privateLink);
});

test('a request that never arrives: the numbers stay, and the next try works', async () => {
  const { fern } = await two();
  fern.line.lose = 'request';
  assert.equal((await seal(fern, small())).field, 'dock');
  fern.line.lose = null;
  assert.equal(fern.now().typed.cases, '20');
  assert.deepEqual(await fern.sealTyped(), { ok: true, status: 'open' });
  assert.equal(fern.now().firstTryCounted, false);
});

test('a yes and a calling off whose replies are lost can be sent again', async () => {
  const { fern, mill } = await two({ fern: small(), mill: truck() });
  await fern.refresh();
  fern.line.lose = 'reply';
  assert.equal((await sayYes(fern)).field, 'dock');
  assert.equal(fern.rideState().status, 'deal', 'what was known stays');
  fern.line.lose = null;
  assert.equal((await sayYes(fern)).ok, true);
  await mill.refresh();
  assert.equal((await sayYes(mill)).status, 'agreed');
  mill.line.lose = 'reply';
  assert.equal((await mill.cancel({ reason: 'cooler' })).field, 'dock');
  mill.line.lose = null;
  assert.deepEqual(await mill.cancel({ reason: 'cooler' }), { ok: true, status: 'canceled' });
  await fern.refresh();
  assert.equal(fern.rideState().status, 'canceled');
  assert.equal(fern.now().deal.reason, 'cooler');
});

test('opening a link without a connection keeps the link', async () => {
  const { fern } = await two({ fern: small() });
  const next = browser();
  next.line.lose = 'request';
  const opened = await next.openRide(fern.now().privateLink);
  assert.equal(opened.field, 'dock');
  assert.equal(next.rideState().ok, false);
  assert.ok(next.now().record);
  next.line.lose = null;
  await next.refresh();
  assert.equal(next.rideState().status, 'sealed');
});

test('the free requests of the day are used up', async () => {
  const visitor = browser();
  visitor.line.answer = () => new Response('error code: 1027', { status: 429 });
  const refused = await visitor.startRide({ kind: 'sample' });
  assert.deepEqual([refused.ok, refused.field, refused.reason], [false, 'later', "Rides open again at midnight UTC. Today's free requests are used up. Nothing is lost, and the rest of the dock's page still works."]);
  visitor.line.answer = () => Response.json({ ok: false, reason: 'one address gets 120 calls a minute: wait a minute' }, { status: 429 });
  assert.equal((await visitor.startRide({ kind: 'sample' })).reason, 'One address gets 120 calls a minute: wait a minute.');
  visitor.line.answer = () => new Response('<html>', { status: 502 });
  assert.equal((await visitor.startRide({ kind: 'sample' })).field, 'dock');
});

test('an invite link that was used already does not open the shop, and says so', async () => {
  const { fern, mill } = await two({ mill: truck() });
  const late = browser();
  const opened = await late.openRide(fern.now().links.truck1);
  assert.equal(opened.status, 'locked');
  assert.equal((await seal(late, truck())).ok, false);
  await mill.refresh();
  assert.equal(mill.rideState().status, 'sealed');
  await fern.refresh();
  assert.equal(fern.now().links.truck1, undefined, 'a used link is no longer offered');
});

test('someone else\'s private link cannot lock a shop out, and is never used as a new key', async () => {
  const { fern, mill } = await two({ fern: small() });
  const real = fern.now().privateLink;
  const { id, list } = fern.now().record;
  const bad = `${DOCK}/#ride=${id}&as=small1&key=${'ab'.repeat(16)}&list=${list}`;
  assert.equal((await fern.openRide(bad)).status, 'sealed');
  assert.equal(fern.now().privateLink, real);
  const invite = fern.now().links.truck1;
  const target = browser();
  await target.openRide(bad.replace('small1', 'truck1'));
  await target.openRide(invite);
  await seal(target, truck());
  assert.notEqual(target.now().record.made, 'ab'.repeat(16));
  assert.equal(target.rideState().status, 'deal');
  await mill.refresh();
  assert.equal(mill.rideState().status, 'locked');
});

test('a private link with a wrong key, or for another shop, opens nothing and can be taken off the list', async () => {
  const visitor = browser();
  await visitor.startRide({ kind: 'sample', as: 'plum' });
  await visitor.sealTyped();
  const link = visitor.now().privateLink;
  for (const bad of [link.replace(/key=..../, 'key=0000'), link.replace('as=plum', 'as=tansy'), link.replace('as=plum', 'as=bell')]) {
    const other = browser();
    assert.equal((await other.openRide(bad)).status, 'locked', bad);
    assert.equal(other.now().deal, null);
    assert.equal(other.rides().length, 1);
    other.forget();
    assert.deepEqual([other.rides(), other.now()], [[], {}]);
  }
});

test('a link at the end of a sentence opens too', async () => {
  const { fern } = await two({ fern: small() });
  for (const link of [fern.now().privateLink, fern.now().links.truck1]) {
    for (const end of ['.', ').', ',', ' ']) assert.equal((await browser().openRide(link + end)).ok, true, end);
  }
});

test('links that are cut short, foreign or gone', async () => {
  const visitor = browser();
  for (const link of ['', 'nonsense', '#ride=12&as=plum&key=1', `#ride=${'a'.repeat(32)}&as=plum&key=${'b'.repeat(32)}`, `#ride=${'a'.repeat(32)}&as=__proto__&key=${'b'.repeat(32)}&lock=${'c'.repeat(32)}`]) {
    const refused = await visitor.openRide(link);
    assert.deepEqual([refused.ok, refused.field], [false, 'link'], link);
  }
  const gone = await visitor.openRide(`#ride=${'a'.repeat(32)}&as=plum&key=${'b'.repeat(32)}&lock=${'c'.repeat(32)}`);
  assert.equal(gone.reason, 'This ride is no longer there. The dock deletes rides some time after they end.');
  assert.deepEqual(visitor.rides(), []);
  await visitor.startRide({ kind: 'sample' });
  const { id, lock } = visitor.now().record;
  assert.equal((await visitor.openRide(`#ride=${id}&as=nobody&key=${'b'.repeat(32)}&lock=${lock}`)).reason, 'This link does not belong to a shop in this ride.');
});

test('no deal, then try again: a new ride with my own last numbers', async () => {
  const visitor = browser();
  await visitor.startRide({ kind: 'sample', as: 'plum' });
  assert.equal((await seal(visitor, small({ maxCostCents: '0.10' }))).status, 'none');
  const state = visitor.rideState();
  assert.deepEqual(state.inTheWay, { why: 'limits', own: true, need: 'any', kinds: ['cost'] });
  const { id } = visitor.now().record;
  assert.equal((await visitor.tryAgain()).status, 'open');
  assert.notEqual(visitor.now().record.id, id);
  assert.equal(visitor.now().typed.maxCostCents, '0.10');
  assert.equal(visitor.rides().length, 2);
});

test('trying a real ride again keeps its facts and gives new links', async () => {
  const { fern, mill } = await two({ fern: small({ maxMiles: '3' }), mill: truck() });
  assert.equal(mill.rideState().status, 'none');
  await mill.tryAgain();
  assert.equal(mill.now().me.id, 'truck1');
  assert.deepEqual(Object.keys(mill.now().links), ['small1']);
  assert.equal(mill.now().ride.facts.miles.small1.truck1, 12);
  assert.ok(fern);
});

test('a real ride with something missing is refused before the server is asked', async () => {
  const visitor = browser();
  const start = (change) => { const asked = structuredClone(pair); change(asked); return visitor.startRide(asked); };
  const cases = [
    ['small1.name', (r) => { r.shops[1].name = ' '; }], ['truck1.name', (r) => { r.shops[0].name = '<b>'; }], ['small1.town', (r) => { delete r.shops[1].town; }],
    ['truck1.truckDays', (r) => { r.shops[0].truckDays = []; }], ['truck1.truckDays', (r) => { r.shops[0].truckDays = ['mon', 'tue', 'wed', 'thu']; }],
    ['small1.miles.truck1', (r) => { r.miles = {}; }], ['small1.miles.truck1', (r) => { r.miles.small1.truck1 = -1; }],
    ['me', (r) => { r.me = 'nobody'; }], ['shops', (r) => { r.shops.pop(); }], ['shops', (r) => { r.shops = undefined; }],
  ];
  for (const [field, change] of cases) {
    const refused = await start(change);
    assert.deepEqual([refused.ok, refused.field], [false, field]);
  }
  assert.equal((await visitor.startRide({ kind: 'sample', as: 'nobody' })).field, 'as');
  assert.equal((await visitor.startRide()).field, 'kind');
  assert.deepEqual(visitor.line.calls, []);
});

test('everything that is missing is named at once', async () => {
  const refused = await browser().startRide({ kind: 'real', me: 'small1', shops: [{ id: 'truck1', name: '', town: '', truckDays: [] }, { id: 'small1', name: 'Fern', town: '' }], miles: {} });
  assert.equal(refused.field, 'truck1.name');
  assert.deepEqual(Object.keys(refused.errors), ['truck1.name', 'truck1.town', 'truck1.truckDays', 'small1.town', 'small1.miles.truck1']);
});

test('two shops with one name are refused here, by the server\'s own rule', async () => {
  const visitor = browser();
  for (const [one, other, isSame] of [['Corner Store', ' corner  STORE', true], ['Caf\u00e9', 'Cafe\u0301', true], ['Corner Store', 'Corner Store 2', false]]) {
    const asked = structuredClone(pair);
    [asked.shops[0].name, asked.shops[1].name] = [one, other];
    const [hosts, riders] = [[asked.shops[0]], [asked.shops[1]]];
    assert.equal(checkFacts({ hosts, riders, miles: asked.miles }).field, isSame ? 'name' : undefined, `the server, ${other}`);
    const started = await visitor.startRide(asked);
    assert.equal(started.ok, !isSame, other);
    if (isSame) assert.deepEqual([started.field, started.reason], ['small1.name', 'Another shop in this ride has this name. Make them different.']);
  }
});

test('a browser that keeps nothing still finishes a ride, and says that it keeps nothing', async () => {
  const visitor = browser({ long: storage(true), tab: storage(true) });
  await visitor.startRide({ kind: 'sample', as: 'plum' });
  assert.equal(visitor.now().kept, false);
  assert.equal((await visitor.sealTyped()).status, 'deal');
  assert.equal((await sayYes(visitor)).status, 'agreed');
});

test('a list that does not match the fingerprint is caught', async () => {
  const visitor = browser();
  await visitor.startRide({ kind: 'sample', as: 'plum' });
  await visitor.sealTyped();
  const rides = JSON.parse(visitor.long.kept.get('rides'));
  Object.values(rides)[0].list = 'f'.repeat(64);
  visitor.long.setItem('rides', JSON.stringify(rides));
  const again = browser(visitor);
  await again.openRide(again.rides()[0].id);
  assert.equal(again.now().draw.matches, false);
});

test('approve refuses terms that are not on the page, and nothing works without an open ride', async () => {
  const visitor = browser();
  for (const reply of [visitor.rideState(), visitor.checkTyped(), await visitor.sealTyped(), await visitor.approve({}), await visitor.cancel({ reason: 'other' })]) {
    assert.deepEqual(reply, { ok: false, field: 'ride', reason: 'No ride is open on this page.' });
  }
  await visitor.startRide({ kind: 'sample', as: 'plum' });
  await visitor.sealTyped();
  const { dealHash } = visitor.now().deal;
  for (const asked of [{ termsId: 'x' }, { termsId: dealHash }, { dealHash }, undefined]) assert.equal((await visitor.approve(asked)).field, 'termsId');
  assert.equal((await visitor.cancel({ reason: 'bored' })).field, 'reason');
});

// ---- See this ride as

const looksLike = (visitor) => JSON.stringify([visitor.now().record, visitor.now().typed, visitor.now().privateLink, [...visitor.long.kept], visitor.tab.kept.get('typed').replace(/,"side":"\w+"/, '')]);

test('one visitor sees a sample ride from all four sides, and only looks', async () => {
  const visitor = browser();
  await visitor.startRide({ kind: 'sample', as: 'plum' });
  visitor.type({ ...visitor.now().typed, cases: '15' });
  const before = looksLike(visitor);
  for (const as of ['bell', 'tansy', 'cottonwood']) {
    const looked = await visitor.lookAs(as);
    assert.deepEqual([looked.ok, looked.status, looked.lookOnly], [true, 'sealed', true]);
    assert.equal(looksLike(visitor), before, as);
  }
  assert.equal((await visitor.lookAs('plum')).status, 'open');
  assert.equal(visitor.now().side, null);
  assert.equal((await visitor.sealTyped()).status, 'deal');
  assert.equal(visitor.now().deal.terms.cases, 15);

  // Until the small shops have said yes, the shop where the truck stops sees their names and nothing else.
  const host = visitor.now().deal.terms.host.id;
  const [other] = ['bell', 'cottonwood'].filter((id) => id !== host);
  let looked = await visitor.lookAs(host);
  assert.equal(looked.you, visitor.now().side.me.name);
  assert.deepEqual([looked.deal.terms, looked.deal.termsId], [null, null]);
  assert.ok(looked.deal.waitingFor.includes('Plum Hollow Grocery'));
  assert.equal(visitor.now().side.limits, null);
  looked = await visitor.lookAs(other);
  assert.ok(['none', 'agreed', 'deal'].includes(looked.status), looked.status);
  await visitor.lookAs('plum');
  await sayYes(visitor);
  await visitor.lookAs(host);
  assert.equal(visitor.now().side.status, 'agreed');
  assert.equal(visitor.now().side.deal.terms.riders.find(({ id }) => id === 'plum').cases, 15);
  assert.deepEqual(visitor.rides().map(({ shop }) => shop), ['Plum Hollow Grocery']);
});

test('what an agent reads while another side is shown says so, and holds no key and no count', async () => {
  const visitor = browser();
  await visitor.startRide({ kind: 'sample', as: 'plum' });
  assert.equal(visitor.rideState().lookOnly, undefined);
  await visitor.sealTyped();
  await visitor.lookAs('tansy');
  const state = visitor.rideState();
  assert.equal(state.you, 'Tansy Corner Store');
  assert.match(state.note, /^This is the ride as Tansy Corner Store sees it\. The dock plays that shop, so it can only be looked at\. The visitor plays Plum Hollow Grocery\. Sealed limits are not in this/);
  assert.doesNotMatch(JSON.stringify(state), /"(cases|orderCents|weeklyFeeCents|key|made|lock|views|dealHash)"/);
  for (const key of Object.values(visitor.now().record.views)) assert.ok(!JSON.stringify(state).includes(key));
});

test('while another side is shown, nothing can be changed, not even by an agent', async () => {
  const visitor = browser();
  await visitor.startRide({ kind: 'sample', as: 'plum' });
  await visitor.lookAs('bell');
  const refused = (reply) => assert.deepEqual([reply.ok, reply.field, reply.reason], [false, 'side', 'The page shows this ride as Bell & Daughters Market, which the dock plays. Go back to Plum Hollow Grocery first.']);
  visitor.line.calls.length = 0;
  for (const reply of [await visitor.sealTyped(), visitor.checkTyped(), await visitor.tryAgain(), await visitor.cancel({ reason: 'other' })]) refused(reply);
  await visitor.lookAs('plum');
  await visitor.sealTyped();
  const { termsId } = visitor.rideState().deal;
  await visitor.lookAs('bell');
  refused(await visitor.approve({ termsId }));
  await visitor.lookAs('plum');
  assert.equal((await visitor.approve({ termsId })).status, 'agreed', 'the terms of the own side keep their mark');
});

test('the side that is shown survives a reload of this tab, and nothing else', async () => {
  const visitor = browser();
  await visitor.startRide({ kind: 'sample', as: 'plum' });
  await visitor.sealTyped();
  await visitor.lookAs('tansy');
  const again = browser(visitor);
  assert.equal((await again.openRide(again.lastOpen())).you, 'Tansy Corner Store');
  assert.equal(again.now().me.id, 'plum');
  again.leave();
  assert.equal((await again.openRide(again.rides()[0].id)).you, 'Plum Hollow Grocery', 'opened again from the list, it starts with the own shop');
  await again.lookAs('tansy');
  await again.startRide({ kind: 'sample', as: 'bell' });
  assert.equal(again.rideState().you, 'Bell & Daughters Market');
  const otherTab = browser({ long: visitor.long });
  assert.equal((await otherTab.openRide(visitor.rides().at(-1).id)).you, 'Plum Hollow Grocery');
});

test('a side that does not load leaves the page as it was', async () => {
  const visitor = browser();
  await visitor.startRide({ kind: 'sample', as: 'plum' });
  visitor.line.lose = 'reply';
  assert.equal((await visitor.lookAs('bell')).field, 'dock');
  assert.equal(visitor.rideState().you, 'Plum Hollow Grocery');
  visitor.line.lose = null;
  await visitor.lookAs('tansy');
  visitor.line.lose = 'request';
  assert.equal((await visitor.lookAs('bell')).field, 'dock');
  assert.equal(visitor.rideState().you, 'Tansy Corner Store');
  assert.equal((await visitor.lookAs('plum')).status, 'open', 'the way back needs no connection');
});

test('two quick presses: the last one counts', async () => {
  const visitor = browser();
  await visitor.startRide({ kind: 'sample', as: 'plum' });
  let release;
  visitor.line.hold = new Promise((open) => { release = open; });
  const [first, second] = [visitor.lookAs('bell'), visitor.lookAs('plum')];
  release();
  await Promise.all([first, second]);
  assert.equal(visitor.rideState().you, 'Plum Hollow Grocery');
});

test('a ride without look-only keys has no other side', async () => {
  const visitor = browser();
  await visitor.startRide({ kind: 'sample', as: 'plum' });
  const rides = JSON.parse(visitor.long.kept.get('rides'));
  for (const record of Object.values(rides)) delete record.views;
  visitor.long.setItem('rides', JSON.stringify(rides));
  const old = browser(visitor);
  await old.openRide(old.lastOpen());
  assert.equal((await old.lookAs('bell')).field, 'side');
  assert.equal(old.rideState().you, 'Plum Hollow Grocery');
  const { fern } = await two();
  assert.equal((await fern.lookAs('truck1')).field, 'side');
});

test('looking again asks for the deal only when something happened', async () => {
  const { fern } = await two({ fern: small() });
  await fern.refresh();
  fern.line.calls.length = 0;
  await fern.refresh();
  assert.equal(fern.line.calls.length, 1);
});
