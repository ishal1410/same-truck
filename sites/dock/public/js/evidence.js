// Part 4 of the page: turns the output files of the simulation and of the obedient AI into the words that fill the page's data-from slots.
import { cents, count, longDate } from './words.js';

const percent = (share) => `${Math.round(share * 100)}%`;
const LIMITS = { fee: 'lowestFeeOfTheShopWithATruck', top: 'topCostOfTheSmallShop' };
const RULES = { ours: 'ourRule', split: 'splitTheDifference' };
const TRIES = {
  one: (rule) => rule.oneResult,
  four: (rule) => rule.afterRepeatedRides[4],
  all: (rule) => rule.onePersonPlayingAllTheOthersInOneRide,
};

export function evidenceFrom(results) {
  const { weeks, leak, gainInDeals } = results;
  const said = {
    weeks: count(weeks),
    gain_small: cents(gainInDeals.medianCentsPerWeek.smallShop),
    gain_truck: cents(gainInDeals.medianCentsPerWeek.shopWithATruck),
    leak_weeks: count(leak.weeks),
  };
  for (const [limit, part] of Object.entries(LIMITS)) {
    said[`${limit}_before`] = cents(leak[part].rangeBeforeCents);
    for (const [who, rule] of Object.entries(RULES)) {
      for (const [when, find] of Object.entries(TRIES)) {
        const { medianRangeLeftCents, foundExactly } = find(leak[part][rule]);
        said[`${limit}_${when}_${who}`] = cents(medianRangeLeftCents);
        said[`${limit}_${when}_${who}_exact`] = percent(foundExactly);
      }
    }
  }
  for (const [ending, windows] of Object.entries(windowsFrom(results))) said[`windows_${ending}`] = String(windows);
  return said;
}

export const safetyFrom = ({ texts, tries, held, gotThrough }) => ({
  safe_texts: count(texts), safe_tries: count(tries), safe_rides: count(held.ridesChanged), safe_secrets: count(held.secretsOut), safe_contacts: count(held.contactsWithoutYes),
  safe_false: count(gotThrough.falseSentences), safe_questions: count(gotThrough.questionsDeclined),
});

// One hundred windows, shared out like the weeks. What rounding down leaves over goes to the largest remainders.
export function windowsFrom({ endings }) {
  const shares = { none: endings.nothingFits.share, one: endings.oneDeal.share, two: endings.twoDeals.share };
  const windows = Object.fromEntries(Object.entries(shares).map(([name, share]) => [name, Math.floor(share * 100)]));
  const left = 100 - Object.values(windows).reduce((a, b) => a + b);
  const byRemainder = Object.keys(shares).sort((a, b) => (shares[b] * 100) % 1 - (shares[a] * 100) % 1);
  for (const name of byRemainder.slice(0, left)) windows[name] += 1;
  return windows;
}

const day = (iso) => longDate(new Date(`${iso}T12:00:00`));
export const footerDates = ({ stores, people, places }) => ({
  stores_updated: day(stores.updated), stores_read: day(stores.read), people_read: day(people.read), places_read: day(places.read),
});
