// What the limits form reads, says and warns about. node --test sites/dock/page-tests/limits.test.mjs
import './from-source.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { findDeals } from '../../../engine/deal.mjs';
import { SAMPLE_FACTS } from '../facts.mjs';

const { knownFacts, readTyped, typedWords, warningFor } = await import('../public/js/limits.js');
const { SAMPLE_SHOPS } = await import('../public/js/sample.js');

const plum = { cases: '14', orderCents: '420', maxCostCents: '4.00', maxMiles: '30', days: ['tue', 'thu'], windows: ['midday', 'afternoon'] };
const bell = { roomCases: '100', minFeeCents: '1.00', maxBillCents: '4,000', days: ['tue'], windows: ['midday'] };

test('typed words become limits in cents', () => {
  assert.deepEqual(readTyped('rider', plum), { ok: true, limits: { cases: 14, orderCents: 42000, maxCostCents: 400, maxMiles: 30, days: ['tue', 'thu'], windows: ['midday', 'afternoon'] } });
  assert.deepEqual(readTyped('host', bell).limits, { roomCases: 100, minFeeCents: 100, maxBillCents: 400000, days: ['tue'], windows: ['midday'] });
  assert.equal(readTyped('rider', { ...plum, orderCents: ' $1,050.5 ' }).limits.orderCents, 105050);
  assert.equal(readTyped('rider', { ...plum, maxCostCents: '2.3' }).limits.maxCostCents, 230);
});

test('every wrong field is named at once, with what to type', () => {
  const read = readTyped('rider', { cases: '14.5', orderCents: '', maxCostCents: '4.005', maxMiles: '-3', days: [] });
  assert.equal(read.ok, false);
  assert.equal(read.field, 'cases');
  assert.equal(read.reason, 'Enter a whole number of cases, 1 to 400.');
  assert.deepEqual(Object.keys(read.errors).sort(), ['cases', 'days', 'maxCostCents', 'maxMiles', 'orderCents', 'windows']);
  for (const cases of ['0', '401', 'ten', '1e2', '0x10']) assert.equal(readTyped('rider', { ...plum, cases }).field, 'cases', cases);
  assert.deepEqual(readTyped('rider', undefined).ok, false);
});

test('while typing, public facts give the drive to every truck stop', () => {
  assert.deepEqual(knownFacts(SAMPLE_FACTS, 'plum', plum), [
    'Your drive to Bell Crossing is $27.54 a week, $1.97 a case at 14 cases.',
    'Your drive to Cotton Draw is $33.66 a week, $2.40 a case at 14 cases.',
  ]);
  assert.equal(knownFacts(SAMPLE_FACTS, 'plum', { cases: 'x' })[0], 'Your drive to Bell Crossing is $27.54 a week.');
  assert.deepEqual(knownFacts(SAMPLE_FACTS, 'bell', bell), ["The fees on the dock's list run from $0.50 to $5.00 a case."]);
});

test('a warning before sealing when no deal on the list can ever fit', () => {
  const warn = (id, role, typed) => warningFor(SAMPLE_FACTS, id, readTyped(role, typed).limits);
  assert.equal(warn('plum', 'rider', plum), null);
  assert.equal(warn('bell', 'host', bell), null);
  assert.equal(warn('plum', 'rider', { ...plum, maxCostCents: '2.00' }), 'In the way: cost. What can help: more cases or a higher top cost.');
  assert.equal(warn('plum', 'rider', { ...plum, maxMiles: '19', days: ['thu'] }), 'In the way: time or distance. One of these is enough: more days and times or a longer drive.');
  assert.equal(warn('plum', 'rider', { ...plum, maxMiles: '5', maxCostCents: '1' }), 'In the way: cost and distance. All of these are needed: a higher top cost and a longer drive.');
  assert.equal(warn('bell', 'host', { ...bell, minFeeCents: '6' }), 'In the way: cost. What can help: a lower fee.');
});

test('the seal dialog can list what is typed', () => {
  assert.deepEqual(typedWords('rider', plum), [
    ['Cases a week', '14 cases'], ['What your order costs', '$420 a week'], ['Your top cost', '$4.00 a case'], ['Farthest you will drive', '30 miles'],
    ['Days that work', 'Tuesday and Thursday'], ['Pick-up time', 'midday and afternoon'],
  ]);
  assert.deepEqual(typedWords('host', bell)[1], ['Your lowest fee', '$1.00 a case']);
  assert.deepEqual(typedWords('rider', { ...plum, cases: '1', maxMiles: '1' }).filter((_, i) => i === 0 || i === 3).map(([, words]) => words), ['1 case', '1 mile']);
});

test('the sample shops on the page are the ones the server knows', () => {
  const facts = { hosts: [], riders: [] };
  for (const { id, name, town, truckDays } of SAMPLE_SHOPS) facts[truckDays ? 'hosts' : 'riders'].push(truckDays ? { id, name, town, truckDays } : { id, name, town });
  assert.deepEqual(facts, { hosts: SAMPLE_FACTS.hosts, riders: SAMPLE_FACTS.riders });
});

test('with the filled-in numbers every sample shop gets a deal, whatever the draw', () => {
  const secret = JSON.parse(readFileSync(new URL('../sample-limits.local.json', import.meta.url), 'utf8'));
  for (const { id, truckDays, typed } of SAMPLE_SHOPS) {
    const { limits } = readTyped(truckDays ? 'host' : 'rider', typed);
    for (let i = 0; i < 40; i++) {
      const seed = (i * 7919 + 1).toString(16).padStart(32, 'a');
      const { deals } = findDeals({ ...SAMPLE_FACTS, seed }, { ...secret, [id]: limits });
      assert.ok(deals.some(({ offer }) => offer.host === id || offer.riders.includes(id)), `${id} ${seed}`);
    }
  }
});
