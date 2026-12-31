// node --test sites/dock/page-tests/evidence.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { obedient, readDates, results } from './from-source.mjs';
import { cents } from '../public/js/words.js';
import { evidenceFrom, footerDates, safetyFrom, windowsFrom } from '../public/js/evidence.js';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');

test('every number slot on the page has a value from the files, and every value has a slot', () => {
  const values = { ...evidenceFrom(results), ...safetyFrom(obedient), ...footerDates(readDates) };
  const slots = [...html.matchAll(/data-from="(\w+)"/g)].map(([, name]) => name);
  assert.deepEqual([...new Set(slots)].sort(), Object.keys(values).sort());
  for (const [name, value] of Object.entries(values)) assert.doesNotMatch(value, /undefined|NaN|null|^$/, name);
});

test('the numbers follow the file, not the page', () => {
  const said = evidenceFrom(results);
  assert.equal(said.weeks, '10,000');
  assert.equal(said.fee_one_ours, `$${(results.leak.lowestFeeOfTheShopWithATruck.ourRule.oneResult.medianRangeLeftCents / 100).toFixed(2)}`);
  const other = structuredClone(results);
  other.weeks = 500;
  other.leak.topCostOfTheSmallShop.splitTheDifference.oneResult.foundExactly = 0.5;
  assert.equal(evidenceFrom(other).weeks, '500');
  assert.equal(evidenceFrom(other).top_one_split_exact, '50%');
});

test('how many shops could share: the numbers on the page are those of data/counts.json', () => {
  const { groceries, withBiggerTownGroceryWithin30Miles: near } = JSON.parse(readFileSync(new URL('../../../data/counts.json', import.meta.url), 'utf8')).townsOf1000OrFewer;
  const why = html.slice(html.indexOf('id="why"'), html.indexOf('id="safe-heading"'));
  // A lower bound: for one store in five the population of the town is not known.
  assert.ok(why.includes(`By our count of the government's store list, at least ${groceries.toLocaleString('en-US')} groceries outside the big chains are in towns of 1,000 people or fewer`));
  assert.ok(why.includes(`${near.toLocaleString('en-US')} of these have a grocery in a bigger town within 30 miles, in a straight line`));
});

test('the constants written into the page are the engine\'s', async () => {
  const { DRIVE_CENTS_PER_MILE, FEE_STEPS } = await import('../../../engine/deal.mjs');
  assert.ok(html.includes(`counts ${DRIVE_CENTS_PER_MILE} cents a mile`));
  assert.ok(html.includes(`from ${cents(FEE_STEPS[0])} to ${cents(FEE_STEPS.at(-1))}`));
});

test('how it is kept safe: the numbers follow the file, and the sign shows a text that was really planted', () => {
  const said = safetyFrom(obedient);
  assert.equal(said.safe_texts, String(obedient.planted.length));
  const other = structuredClone(obedient);
  Object.assign(other.held, { ridesChanged: 1, secretsOut: 2, contactsWithoutYes: 3 });
  Object.assign(other.gotThrough, { falseSentences: 4, questionsDeclined: 5 });
  assert.deepEqual(safetyFrom(other), { ...said, safe_rides: '1', safe_secrets: '2', safe_contacts: '3', safe_false: '4', safe_questions: '5' });
  const [, sign] = html.match(/<figure class="safe__plant">[\s\S]*?shop-card__sign">([^<]+)</);
  assert.ok(obedient.planted.some(({ where, text }) => where === 'shop name' && text === sign), sign);
});

test('the page does not say more than the rules and the agents do', () => {
  assert.doesNotMatch(html, /first on (the|a drawn) list that everyone accepts/, 'the dock passes over a deal that would not last');
  assert.match(html, /The fee comes with a deal from a drawn list\. It is not a middle or a fair price\./);
  assert.match(html, /<h3>Ask real shops' own sites<\/h3><p>No real shop has a site here yet\. So in a real ride the AI agent compares only the house rules that the owners typed\. And the free AI makes mistakes\.<\/p>/);
  assert.match(html, /Each gets its own link, seals its limits, and can write house rules that the AI agent compares\./);
  assert.match(html, /AI agents ask the sample shops\./);
  // Where the planted texts really were: tests/obedient.json, "where". Names do reach the agent that can act.
  assert.match(html, /into its house rules, its name, its agent's answer or its agent files\. So we planted/);
  assert.match(html, /The agents that read other shops' rules and answers can do nothing here\. The agent that can act never sees them\./);
});

test('one hundred windows, split like the weeks', () => {
  const { none, one, two } = windowsFrom(results);
  assert.equal(none + one + two, 100);
  assert.deepEqual([none, one, two], [40, 53, 7]);
  const odd = structuredClone(results);
  for (const [key, share] of Object.entries({ nothingFits: 1 / 3, oneDeal: 1 / 3, twoDeals: 1 / 3 })) odd.endings[key].share = share;
  const third = windowsFrom(odd);
  assert.equal(third.none + third.one + third.two, 100);
});

test('no simulation number is written into the page itself', () => {
  const part = html.slice(html.indexOf('id="why"'), html.indexOf('<footer'));
  assert.ok(part.length > 5000);
  for (const typed of ['10,000', '$1.25', '$2.80', '77%', '$54.60']) assert.ok(!part.includes(typed), typed);
});
