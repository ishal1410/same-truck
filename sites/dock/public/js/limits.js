// The limits form without the page: its fields, what is typed in them, and what public facts say about it.
// "Typed" is the form as words: {cases: '14', orderCents: '420', days: ['tue'], ...}, dollars where the limit is in cents.
import { checkLimits, driveCents, FEE_STEPS, ownLimits } from '../engine/deal.mjs';
import { whatHelps } from './ride-words.js';
import { all, cases, cents, DAYS, dollars, either, miles } from './words.js';

const ANY_TIME = 'Pick at least one time.';
export const FIELDS = {
  rider: [
    { name: 'cases', label: 'Cases a week', hint: 'Shelf goods only, in a slow week, in one trip.', after: 'cases', wrong: 'Enter a whole number of cases, 1 to 400.' },
    { name: 'orderCents', label: 'What your order costs', hint: 'Goods only, at wholesale.', before: '$', after: 'a week', wrong: 'Enter dollars, like 420.' },
    { name: 'maxCostCents', label: 'Your top cost', hint: 'The fee plus your own drive, for each case.', before: '$', after: 'a case', wrong: 'Enter dollars and cents, like 4.00.' },
    { name: 'maxMiles', label: 'Farthest you will drive', hint: 'One way.', after: 'miles', wrong: 'Enter whole miles, like 30.' },
    { name: 'days', label: 'Days that work', wrong: 'Pick at least one day.' },
    { name: 'windows', label: 'Pick-up time', wrong: ANY_TIME },
  ],
  host: [
    { name: 'roomCases', label: 'Room for other shops', hint: 'In one week.', after: 'cases', wrong: 'Enter a whole number of cases, like 100.' },
    { name: 'minFeeCents', label: 'Your lowest fee', hint: 'What you want for taking in each case.', before: '$', after: 'a case', wrong: 'Enter dollars and cents, like 1.00.' },
    { name: 'maxBillCents', label: 'Largest bill you will carry', hint: 'The wholesaler bills you for the shared order.', before: '$', after: 'a week', wrong: 'Enter dollars, like 4000.' },
    { name: 'days', label: 'Your truck day', wrong: 'Pick at least one day.' },
    { name: 'windows', label: 'Pick-up time', wrong: ANY_TIME },
  ],
};
const isPicked = ({ name }) => name === 'days' || name === 'windows';

function read({ name, before }, typed) {
  const text = String(typed ?? '').replace(/[$,\s]/g, '');
  if (!before) return /^\d+$/.test(text) ? Number(text) : NaN;
  return /^\d+(\.\d{0,2})?$/.test(text) ? Math.round(Number(text) * 100) : NaN;
}

// The dock takes no more either: sites/dock/facts.mjs.
const areTooLong = (rules = '') => {
  const lines = rules.split('\n').map((line) => line.trim()).filter(Boolean);
  return lines.length > 10 || lines.join('\n').length > 500;
};

// -> {ok:true, limits} or {ok:false, field, reason, errors:{every wrong field: reason}}
export function readTyped(role, typed = {}) {
  const limits = Object.fromEntries(FIELDS[role].map((field) => [field.name, isPicked(field) ? typed[field.name] ?? [] : read(field, typed[field.name])]));
  const errors = {};
  // The rules name one wrong field at a time. Mend that one and ask again, to hear about them all.
  for (let checked = checkLimits(role, limits); !checked.ok; checked = checkLimits(role, limits)) {
    errors[checked.field] = FIELDS[role].find(({ name }) => name === checked.field).wrong;
    limits[checked.field] = { days: ['mon'], windows: ['midday'] }[checked.field] ?? 1;
  }
  if (areTooLong(typed.houseRules)) errors.houseRules = 'House rules: at most ten lines and 500 letters.';
  const [field] = [...FIELDS[role].map(({ name }) => name), 'houseRules'].filter((name) => errors[name]);
  return field ? { ok: false, field, reason: errors[field], errors } : { ok: true, limits: checkLimits(role, limits).limits };
}

/** What public facts already say about the numbers in the form, one sentence each. */
export function knownFacts(facts, id, typed = {}) {
  const far = facts.miles[id];
  if (!far) return [`The fees on the dock's list run from ${cents(FEE_STEPS[0])} to ${cents(FEE_STEPS.at(-1))} a case.`];
  const order = read({ name: 'cases' }, typed.cases);
  return facts.hosts.map((host) => {
    const drive = driveCents(far[host.id]);
    const each = order >= 1 && order <= 400 ? `, ${cents(drive / order)} a case at ${cases(order)}` : '';
    return `Your drive to ${host.town} is ${cents(drive)} a week${each}.`;
  });
}

/** What to say when no deal on the list can ever fit these limits, or null. */
export function warningFor(facts, id, limits) {
  const reason = ownLimits(facts, id, limits);
  if (!reason) return null;
  const { kinds, need } = reason;
  const helps = whatHelps(facts.miles[id] ? 'rider' : 'host', reason);
  if (kinds.length === 1) return `In the way: ${kinds[0]}. What can help: ${helps}.`;
  return need === 'any'
    ? `In the way: ${either(kinds)}. One of these is enough: ${helps}.`
    : `In the way: ${all(kinds)}. All of these are needed: ${helps}.`;
}

const UNITS = { cases, miles };

/** The form as pairs of label and words. */
export function typedWords(role, typed) {
  const { limits } = readTyped(role, typed);
  return limits ? FIELDS[role].map(({ name, label, after }) => {
    const value = limits[name];
    if (name === 'days') return [label, all(value.map((day) => DAYS[day]))];
    if (name === 'windows') return [label, all(value)];
    if (UNITS[after]) return [label, UNITS[after](value)];
    return [label, `${after === 'a week' ? dollars(value / 100) : cents(value)} ${after}`];
  }) : [];
}
