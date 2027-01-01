// What part 3 says about a ride. A state is {status, me, ride, deal, limits}: js/ride.js makes it.
import { all, cases, cents, DAYS, dollars, either, miles } from './words.js';

export const CANCEL_REASONS = { cooler: 'The cooler broke', order: 'The order changed', rules: 'Our house rules clash', road: 'The road is shut', closed: 'We are closed', other: 'Something else' };

const CHANGES = {
  rider: { cost: 'a higher top cost', time: 'more days and times', room: 'fewer cases', bill: 'a smaller order', distance: 'a longer drive' },
  host: { cost: 'a lower fee', time: 'more pick-up times', room: 'more room', bill: 'a larger bill', distance: 'shops that are nearer' },
};

/** What to change, in words. `kinds` are in the way; one of them is enough, or all are needed. */
export function whatHelps(role, { need, kinds }) {
  const changes = kinds.map((kind) => CHANGES[role][kind]);
  if (need === 'all') return all(changes);
  // More cases share the same drive, but they do not help where the order is already too big.
  const canGrow = role === 'rider' && kinds.includes('cost') && !kinds.includes('room') && !kinds.includes('bill');
  return either([...(canGrow ? ['more cases'] : []), ...changes]);
}

const TIMES = { morning: 'in the morning', midday: 'at midday', afternoon: 'in the afternoon' };

/** What the button on a slip has the assistant ask. The message goes to an AI as the visitor's own words, so it holds no number, and no name that a stranger typed.
    isSample: the other shops have their house rules on their own sites. Real shops have all of them on this page, and the reader learns there who drives where. */
export function clashQuestion({ host, riders, others = [], day, window }, me, isSample) {
  const clash = `What would clash${others.length ? ', and who could help' : ''}?`;
  if (!isSample) return `Compare the house rules that the owners in this ride wrote on this page. ${clash}`;
  const drivers = riders ?? [me];
  const too = others.length ? `, and ${all(others)} ${others.length === 1 ? 'picks' : 'pick'} up there too` : '';
  return `In this ride, ${all(drivers.map(({ name }) => name))} would pick up ${drivers.length === 1 ? 'its order' : 'their orders'} at ${host.name} on ${DAYS[day]} ${TIMES[window]}${too}. `
    + `Compare my house rules on this page with those on the other shops' own sites. ${clash}`;
}

/** What a shop wrote, under its name. */
export const quoted = ({ shop, words }) => `${shop}: "${words}"`;

/** What an owner can send the others about the points that the agent wants settled. The owner reads it before. */
export function settleNote({ host, day, window }, { name, approved }, settle) {
  const points = settle.map(({ about, why, quotes }) => `- ${about}: ${[why, ...quotes.map(quoted)].join(' ')}`);
  return `About picking up at ${host.name} on ${DAYS[day]} ${TIMES[window]}: ${approved ? 'can we settle this before the first pick-up?' : 'before I say yes, can we settle this?'}\n${points.join('\n')}\n${name}`;
}

/** Which real shops of a deal wrote no house rules, and what to ask them instead. -> null when all did */
export function toAsk({ approvals, houseRules }) {
  const none = approvals.filter(({ id }) => !houseRules.some((shop) => shop.id === id)).map(({ name }) => name);
  if (!none.length) return null;
  return `${houseRules.length ? `${all(none)} wrote none.` : 'Nobody wrote any.'} Before you say yes, ask on the phone: who lifts the cases, when does the door close, what if someone is late, and whose boxes?`;
}

const inTown = ({ name, town }) => `${name} in ${town}`;
const ADDS = 'would like to add its weekly order to your truck.';
const TAKES = 'could take in your weekly order with its own.';

/** What goes along with a link: who asks the shop `to`, for what, and that nothing is agreed yet. */
export function invitation({ hosts, riders }, from, to) {
  const shops = [...hosts, ...riders];
  const hasTruck = (id) => hosts.some((shop) => shop.id === id);
  // A deal holds one truck stop, so two of them share no truck.
  let asks = hasTruck(to) ? 'would like to find out with you whose truck suits the small shops nearby.' : 'would like to share a grocery truck with you.';
  if (hasTruck(to) !== hasTruck(from)) asks = hasTruck(to) ? ADDS : TAKES;
  return `${inTown(shops.find(({ id }) => id === from))} ${asks} This page works out whether that pays. Nothing is agreed until everyone in the deal says yes.`;
}

/** The same for the page behind the link. It cannot know who sent it, only who else is in the ride. */
export function whyInvited({ hosts, riders }, me) {
  if (riders.some(({ id }) => id === me)) return `${either(hosts.map(inTown))} ${TAKES}`;
  const others = hosts.filter(({ id }) => id !== me);
  if (riders.length === 1 && !others.length) return `${inTown(riders[0])} ${ADDS}`;
  return `${all(riders.map(inTown))} would like to add ${riders.length === 1 ? 'its weekly order' : 'their weekly orders'} to your truck${others.length ? ` or that of ${inTown(others[0])}` : ''}.`;
}

const happened = ({ events }, what) => events.some((event) => event.what === what);

function noDeal(role, without) {
  if (without.why === 'other-deal') {
    return { sentence: role === 'rider'
      ? 'A deal with your shop fits, but the truck went with another one. More cases or a higher top cost can change that.'
      : 'A deal with your shop fits, but the small shops went with the other truck. A lower fee can change that.' };
  }
  const { own, need, kinds } = without;
  let change = `All of these are in the way: ${all(kinds)}.`;
  if (need === 'any') change = kinds.length === 1 ? `Change this: ${kinds[0]}.` : `Change one of these: ${either(kinds)}.`;
  return {
    sentence: `${own ? 'Your own limits rule out every deal here.' : 'No deal for your shop this time.'} ${change}`,
    more: `What can help: ${whatHelps(role, without)}.`,
  };
}

function calledOff({ me, ride, deal }) {
  if (deal?.reason === 'update') return 'The dock canceled this ride, because an update changed its list or its rules. Everything sealed is deleted.';
  const mine = ride.events.some(({ what, party }) => what === 'canceled' && party === me.id);
  const why = { other: mine ? '' : ' No reason was given.' }[deal?.reason] ?? (deal?.reason ? ` ${CANCEL_REASONS[deal.reason]}.` : '');
  return `${mine ? 'You' : 'A shop'} called it off.${why}`;
}

// The dock deletes a deal when it closes, so only the ride's events tell how it ended. The shop where the truck stops answers last:
// its yes makes the deal. When two trucks were in the ride, that deal may have been another shop's.
export function closedHow({ me, ride }) {
  const trucks = ride.parties.filter(({ role }) => role === 'host');
  const agreed = trucks.filter(({ approved }) => approved).length;
  if (!agreed) return 'unanswered';
  const isMine = me.role === 'host' || ride.sample || agreed === trucks.length;
  return me.approved && isMine && !happened(ride, 'canceled') ? 'agreed' : 'unsure';
}
const CLOSED = {
  unanswered: 'This ride closed before everyone answered.',
  agreed: 'Everyone said yes. The dock kept the deal for 30 days and has now deleted it.',
  unsure: 'This ride is closed. A deal in it was agreed.',
};

/** The status line: which picture, four lamps, one sentence, and sometimes one more. */
export function standing(state) {
  const { status, me, ride, deal } = state;
  const lit = (...labels) => labels.map((label) => ({ label, on: true }));
  const end = (label) => (happened(ride, 'settled')
    ? [...lit('Open', 'Sealed', 'Deal'), { label, stop: true, now: true }]
    : [...lit('Open'), { label, stop: true, now: true }, { label: 'Deal' }, { label: 'Agreed' }]);
  switch (status) {
    case 'deal': {
      const saidYes = (deal.approvals ?? []).some(({ id, approved }) => id === me.id && approved);
      return {
        picture: 'deal', lamps: [...lit('Open', 'Sealed'), { label: 'Deal', on: true, now: true }, { label: 'Agreed' }],
        sentence: saidYes ? 'You said yes. Now the others answer.' : deal.waitingFor.length ? 'There is a deal. The small shops answer first.' : 'There is a deal. Everyone in it must say yes.',
      };
    }
    case 'agreed':
      return { picture: 'agreed', lamps: [...lit('Open', 'Sealed', 'Deal'), { label: 'Agreed', on: true, now: true }], sentence: 'Everyone said yes. The ride is on.' };
    case 'none':
      return { picture: 'none', lamps: [...lit('Open', 'Sealed'), { label: 'No deal', stop: true, now: true }, { label: 'Agreed' }], ...noDeal(me.role, deal.without) };
    case 'canceled':
      return { picture: 'off', lamps: end('Canceled'), sentence: calledOff(state) };
    case 'expired':
      return { picture: 'off', lamps: end('Closed'), sentence: CLOSED[closedHow(state)] };
    default: {
      const sealed = ride.parties.filter((shop) => shop.sealed).length;
      return {
        picture: 'open', lamps: [...lit('Open'), { label: 'Sealing', now: true }, { label: 'Deal' }, { label: 'Agreed' }],
        sentence: `${sealed} of ${ride.parties.length} shops have sealed their limits.`,
      };
    }
  }
}

// Every deal says these five things. `through` is the shop where the truck stops, or "you" when it reads its own slip.
const dealSays = (through, small) => [
  ['First', "Get the wholesaler's written permission. Ask your state whether the store that holds the food needs a license."],
  // A recall goes from customer to customer: each one that gets the notice should pass it on (21 CFR 7.49). Here the wholesaler has one customer, the shop that it bills.
  ['Goods', `Shelf goods only. ${small ? `Claim broken or missing ones through ${through}. It passes recall notices on.` : 'Each shop claims broken or missing ones through you. Pass recall notices on.'}`],
  ['Money', `${small ? 'You pay for your cases' : 'Each small shop pays for its cases'} before the order goes in. The wholesaler bills ${through}. If the bill is higher, each shop pays for its own cases.`],
  ['Fee', 'Drawn by lot: a middle price would give sealed limits away. It is not a fair price.'],
  ['Calling off', 'Anyone may, before the order goes in. After that, each shop pays for what it ordered.'],
];

// How the deal compares with the numbers typed in this browser. Null when those are not the numbers in the deal.
function noteFor(terms, limits) {
  if (!limits) return null;
  if (terms.role === 'host') {
    const better = (terms.feeCents - limits.minFeeCents) * terms.cases;
    const lowest = `your lowest fee of ${cents(limits.minFeeCents)} a case`;
    return better ? `You get ${cents(better)} a week more than at ${lowest}.` : `You get exactly ${lowest}.`;
  }
  if (limits.cases !== terms.cases) return null;
  const leftPerCase = limits.maxCostCents - terms.feeCents;
  const better = leftPerCase * terms.cases - terms.weeklyDriveCents;
  const top = `your top cost of ${cents(limits.maxCostCents)} a case`;
  const least = Math.ceil(terms.weeklyDriveCents / leftPerCase);
  return `This costs you ${better ? `${cents(better)} a week less than` : 'exactly'} ${top}.${least > 1 ? ` Below ${least} cases a week, it costs more.` : ''}`;
}

/** My deal as words: {when, where, lines:[[label, value, isSum]], lamps:[[shop, word, isYes]], note, terms, again, mine}. */
export function slipOf({ status, me, ride, deal, limits }) {
  const { terms, approvals, waitingFor } = deal;
  if (!terms) {
    return {
      when: 'You answer last', where: 'The day, the orders and your fee show here once the small shops have said yes.',
      lines: null, lamps: [...waitingFor.map((name) => [name, 'Not yet', false]), ['You', 'Last', false]], note: null, terms: null, again: null, mine: false,
    };
  }
  const lamp = ({ id, name, approved }) => {
    const isHost = id === terms.host.id;
    const notYet = isHost && id !== me.id ? 'Last' : 'Not yet';
    return [id === me.id ? (status === 'agreed' ? `${name}, you` : 'You') : name, approved ? 'Yes' : notYet, approved];
  };
  const answers = {
    lamps: [...approvals.filter(({ id }) => id !== terms.host.id), ...approvals.filter(({ id }) => id === terms.host.id)].map(lamp),
    mine: approvals.some(({ id, approved }) => id === me.id && approved),
    note: noteFor(terms, limits),
  };
  const day = `Every ${DAYS[terms.day]} ${terms.window}`;
  if (terms.role === 'host') {
    return {
      when: day, where: 'They pick up at your shop', ...answers, terms: dealSays('you', false), again: [`${cents(terms.weeklyFeeCents)} a week`, 'paid to you for one shared order'],
      lines: [
        ...terms.riders.map((shop) => [shop.name, `${cases(shop.cases)}, ${dollars(shop.orderCents / 100)}`]),
        [`One order, ${cases(terms.cases)}`, dollars(terms.orderCents / 100)],
        ['Your fee', `${cents(terms.feeCents)} a case`],
        ['Paid to you weekly', cents(terms.weeklyFeeCents), true],
      ],
    };
  }
  const onTop = cents(terms.weeklyFeeCents + terms.weeklyDriveCents);
  const order = limits?.cases === terms.cases ? `, ${dollars(limits.orderCents / 100)}` : '';
  return {
    when: day, where: `you pick up at ${terms.host.name} in ${terms.host.town}`, ...answers, terms: dealSays(terms.host.name, true), again: [`${onTop} a week`, 'on top of goods'],
    lines: [
      ['Your order', `${cases(terms.cases)}${order}`],
      [`Weekly fee, ${cents(terms.feeCents)} a case`, cents(terms.weeklyFeeCents)],
      [`Drive, ${miles(ride.facts.miles[me.id][terms.host.id] * 2)} round trip`, cents(terms.weeklyDriveCents)],
      ['On top of your goods', onTop, true],
      ...(terms.others.length ? [['Also on this truck', all(terms.others)]] : []),
    ],
  };
}

export function eventLines({ events, parties }, me) {
  return events.map(({ at, what, party }) => {
    const mine = party === me;
    const who = mine ? 'You' : parties.find(({ id }) => id === party)?.name;
    const words = {
      started: 'The ride was started.', settled: 'The dock worked out the deals.', sealed: `${who} sealed ${mine ? 'your' : 'its'} limits.`,
      approved: `${who} said yes.`, canceled: party ? `${who} called it off.` : 'The dock canceled the ride.',
    };
    return { at, words: words[what] };
  });
}
