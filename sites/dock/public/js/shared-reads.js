// The two reads that the dock's own agents and the agents of every other site get. site-actions.js gives them the page's
// methods, bridge/bridge-actions.js those of a store of its own. Nothing here needs a page.
import { cases, cents, count, dollars, miles as inMiles, people } from './words.js';

const refusal = ({ reason, field }) => ({ ok: false, reason, field });
const inTown = ({ name, town, state, miles }) => `${name} in ${town}, ${state}, ${inMiles(miles)}`;

function foundInWords(found) {
  if (!found.ok) {
    if (!found.towns) return refusal(found);
    const towns = found.towns.map((town) => `${town.name}, ${town.state}, ${people(town.people)}`);
    const places = new Set(found.towns.map(({ name, state }) => `${name}, ${state}`));
    return {
      ...refusal(found), towns, ...(found.more && { more: `And ${count(found.more)} more.` }),
      ...(places.size < towns.length && { note: "Some of these share name and state. Only the search box on the dock's page can tell them apart." }),
    };
  }
  const { town, miles, total, stores, suggestion, note } = found;
  return {
    ok: true, town: `${town.name}, ${town.state}`, within: inMiles(miles), howMany: total, nearest: stores.map(inTown),
    suggestion: suggestion ? inTown(suggestion) : 'None.', note,
  };
}

function costInWords(cost) {
  // The page counts the fee in cents. The agents give dollars.
  if (!cost.ok) return refusal({ ...cost, field: cost.field === 'feeCents' ? 'feeDollars' : cost.field });
  const each = cents(cost.perCaseCents);
  return {
    ok: true, order: cost.orderDollars ? `${cases(cost.cases)}, ${dollars(cost.orderDollars)} a week` : `${cases(cost.cases)} a week`,
    fee: `${cents(cost.feeCents)} a case, ${cents(cost.weeklyFeeCents)} a week`,
    drive: `${inMiles(cost.miles * 2)} there and back, ${cents(cost.weeklyDriveCents)} a week at ${cost.driveCentsPerMile} cents a mile, the IRS business rate for 2027`,
    onTopOfTheGoods: `${cents(cost.onTopCents)} a week, ${each} a case${cost.orderDollars ? `, ${cost.shareOfOrderPercent}% of the order` : ''}`,
    meaning: `It pays if the same goods cost you at least ${each} a case more today, with your own driving counted.`,
  };
}

/** findNeighbors and workOutCost are the methods of js/neighbors.js. */
export const sharedReads = ({ findNeighbors, workOutCost }) => [
  {
    name: 'find_neighbors',
    description: 'Find real grocery stores near a US town, with straight-line miles. When result.towns lists several towns, ask which one. None of the stores has joined or agreed to anything: say so.',
    effect: 'read',
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['town'],
      properties: {
        town: { type: 'string', maxLength: 100, description: 'The town, with its state when the visitor said it, like "Selden, Kansas".' },
        state: { type: 'string', maxLength: 40, description: 'Not needed when the state is in "town".' },
      },
    },
    // The free AI's tool parser can turn an empty value into the word "null": https://github.com/cloudflare/ai/issues/695
    execute: async ({ town, state }) => foundInWords(await findNeighbors({ town, state: state === 'null' ? undefined : state })),
  },
  {
    name: 'work_out_cost',
    description: "Work out what adding an order to a neighbor's costs a small shop each week: the fee and its own drive. Use only numbers the visitor gave, and ask for the missing ones.",
    effect: 'read',
    inputSchema: {
      type: 'object', additionalProperties: false, required: ['cases', 'miles', 'feeDollars'],
      properties: {
        cases: { type: 'number', description: 'Cases a week.' },
        orderDollars: { type: 'number', description: 'What the goods cost a week. Leave it out when the visitor did not say it.' },
        miles: { type: 'number', description: 'Road miles to the neighbor, one way.' },
        feeDollars: { type: 'number', description: 'The fee for each case, like 1.25.' },
      },
    },
    // 1.1 x 100 is not quite 110 for a computer. Half a cent must still be refused.
    execute: ({ feeDollars, ...rest }) => costInWords(workOutCost({ ...rest, feeCents: Math.round(feeDollars * 100_000) / 1000 })),
  },
];
