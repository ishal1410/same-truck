// A sample ride for the chat of another site: how it stands, and the dock's own window, where the shop's owner seals and answers.
// The window is the ride part of the dock's page by itself, run by js/ride.js and js/ride-view.js, so the form and the slip exist once.
import { $, el, notice } from '../js/dom.js';
import { createKeep, createRide } from '../js/ride.js';
import { eventLines, standing } from '../js/ride-words.js';
import { SAMPLE_SHOPS } from '../js/sample.js';
import { cents, DAYS, dayAndTime } from '../js/words.js';

const DOCK = new URL('../', import.meta.url).href;
// The kit ends the call after 180 seconds. They start before the visitor presses "Open", and nothing here can see when.
const STAY_MS = 150_000;
const SOON_MS = 30_000;
const BULBS = 10;
// How much longer the window waits for a step that is on its way to the dock, and for its own last look.
const GRACE_MS = 10_000;
const LAST_LOOK_MS = 5000;
const TICKET = /^([0-9a-f]{32})\.([a-z0-9-]{1,32})$/;
const UNKNOWN = 'The dock does not know this ride: it deletes rides some time after they end.';

const refuse = (reason) => ({ ok: false, reason });
const ticketOf = ({ id, as }) => `${id}.${as}`;
const ask = (...asked) => fetch(...asked);
const inMemory = () => createKeep(() => null);
// What js/ride.js refuses, in words that are as true in a chat as in the window.
const whyNot = ({ field, reason }) => (field === 'ride' || field === 'link' ? UNKNOWN : reason);

// The ride of a ticket as everyone may see it: opened without a key. -> {ok:true, state, now} or {ok:false, field, reason}
async function look(ticket) {
  const [, id, as] = TICKET.exec(ticket) ?? [];
  if (!id) return { ok: false, field: 'ride' };
  const keep = inMemory();
  keep.set(ticket, { id, as });
  const { methods, now } = createRide({ fetch: ask, keep, drafts: inMemory(), address: DOCK, cost: () => null });
  const state = await methods.openRide(ticket);
  return state.ok ? { ok: true, state, now: now() } : state;
}

// ---- What the chat gets. rideState() holds no limit; its mark for the terms is of use to the dock's own agents only.

async function readMyRide(args, { slyData }) {
  if (!slyData.ride_ticket) return refuse('There is no ride in this chat yet. Open the ride window to start one.');
  const seen = await look(slyData.ride_ticket);
  if (!seen.ok) return refuse(whyNot(seen));
  const { state: { you, shops }, now: { ride, me } } = seen;
  const names = (some) => shops.filter(some).map(({ name }) => name);
  return {
    ok: true, shop: you, sealed: names(({ sealed }) => sealed), notSealedYet: names(({ sealed }) => !sealed), saidYes: names(({ saidYes }) => saidYes),
    whatHappened: [
      ...eventLines(ride, me.id).map(({ at, words }) => `${dayAndTime(at)}: ${words}`),
      ...(ride.status === 'settled' && !me.approved ? ['You have not said yes to a deal. The dock sends no messages, so look in the ride window.'] : []),
    ],
    whereToSee: "The deal, or what was in the way, shows only in the dock's own window. Open the ride window to see it.",
  };
}

const termsInWords = ({ truckStopsAt, town, day, window: time, feeCents, weeklyDriveCents, otherSmallShops }, isTruckStop) => ({
  pickUp: `${DAYS[day]} ${time} at ${truckStopsAt} in ${town}`, fee: `${cents(feeCents)} a case`,
  ...(weeklyDriveCents !== undefined && { drive: `${cents(weeklyDriveCents)} a week` }),
  [isTruckStop ? 'smallShops' : 'otherSmallShops']: otherSmallShops,
});

/** how: a sentence on how the window ended, or null. isSure: whether the dock has answered since the last step. */
function outcome({ methods, now }, how, isSure) {
  const { status, you, deal } = methods.rideState();
  const terms = deal?.terms && termsInWords(deal.terms, now().me.role === 'host');
  const isMyTurn = status === 'deal' && !deal.waitingFor.length && !deal.saidYes.includes(you);
  const { sentence, more } = standing(now());
  return {
    ok: true, status, shop: you, sampleRide: true,
    whatHappened: [
      how, isSure ? null : 'The last step may or may not have arrived. Before it:', sentence, more,
      terms ? `The deal: ${terms.pickUp}, ${terms.fee}.` : null,
      isMyTurn ? 'Your own yes is still missing. To say yes or to call it off, open the ride window again. Sealed limits cannot be changed in this ride.' : null,
      status === 'open' ? `Nothing is sealed for ${you} yet. What was typed there is not kept.` : null,
    ].filter(Boolean).join(' '),
    ...(terms && { terms, saidYes: deal.saidYes }),
    sly_data: { ride_ticket: ticketOf(now().record) },
  };
}

// ---- The window

// Puts the main part of the dock's page into the window. The styles hide all of it but the ride, and js/ride-view.js finds everything it
// looks for. Addresses in it count from that page, so the window takes its address. -> what js/ride-view.js exports
async function loadPage() {
  const reply = await fetch(new URL('index.html', DOCK));
  if (!reply.ok) throw new Error(`index.html: ${reply.status}`);
  const page = new DOMParser().parseFromString(await reply.text(), 'text/html');
  history.replaceState(null, '', DOCK);
  const styles = [...page.querySelectorAll('link[rel=stylesheet]'), el('link', { rel: 'stylesheet', href: 'css/ride-window.css' })];
  const loaded = styles.map((link) => new Promise((done) => { link.onload = done; link.onerror = done; }));
  document.head.append(...page.querySelectorAll('meta[name=viewport], link[rel=icon]'), ...styles);
  await Promise.all(loaded);
  $('#ride', page).hidden = true;
  $('main', page).classList.add('window');
  document.body.append($('main', page));
  // Only now: the view and what it imports may look for parts of the page at once, and the hidden frame of a read has none.
  return import('../js/ride-view.js');
}

const button = (words, onclick, kind = '') => el('button', { type: 'button', class: `button ${kind}`, onclick }, words);

async function openWindow(args, { callerOrigin, slyData }) {
  // Each shop's site speaks for its own shop. An agent can name the wrong one, so what it says in "shop" does not count.
  const { id: shop } = SAMPLE_SHOPS.find(({ site }) => site === callerOrigin);
  const end = Date.now() + STAY_MS;
  let view;
  try {
    view = await loadPage();
  } catch {
    return refuse("The dock's window did not load. Check your connection, then open it again.");
  }
  return new Promise((resolve) => { runWindow({ ...view, end, shop, callerOrigin, ticket: slyData.ride_ticket, resolve }); });
}

function runWindow({ showRide, end, shop, callerOrigin, ticket: fromChat, resolve }) {
  const section = $('#ride');
  const nameOf = (wanted) => SAMPLE_SHOPS.find(({ id }) => id === wanted)?.name;
  const caller = SAMPLE_SHOPS.find(({ site }) => site === callerOrigin).name;
  const place = `${callerOrigin} ${shop}`;
  // The names are those of js/app.js: the window and the page know the same rides.
  const keep = createKeep(() => localStorage, 'same-truck.rides');
  // Rides sealed in a window whose answer may never have reached the chat, because the kit ended the call first.
  const unheard = createKeep(() => localStorage, 'same-truck.unheard');
  const ticket = fromChat ?? unheard.get(place);
  let noted = null;
  const forget = (heard) => { if (unheard.get(place) === heard) unheard.set(place, undefined); };
  // Why no ride shows, in the words the chat gets too.
  let refused = null;
  let render = () => {};

  const time = el('b', { role: 'timer' });
  const bulbs = el('span', { class: 'window__bulbs', 'aria-hidden': 'true' });
  const soon = el('p', { class: 'window__soon', role: 'status' });
  const toPage = el('a', { class: 'window__on', target: '_blank', rel: 'noopener', hidden: true }, "Open this ride on the dock's page");
  const back = button('Back to the chat', () => finish(null), 'button--plain');
  const says = el('div', { class: 'band window__says' });
  document.title = `Same Truck: a sample ride for ${nameOf(shop)}`;
  document.body.prepend(
    el('header', { class: 'window__who' }, el('h1', {}, 'Same Truck'), el('span', { class: 'tag' }, 'Sample ride'),
      el('p', {}, `${caller} asked for this window, from ${new URL(callerOrigin).host}. `, el('b', {}, 'Your limits stay with the dock.'), ' That chat gets only what comes out.')),
    el('div', { class: 'window__bar' }, el('p', {}, bulbs, el('span', {}, 'Closes by itself in ', time, ' at most')), back, soon),
  );
  section.before(says);
  section.after(toPage);
  // What is typed and not sealed lives in this window only.
  const ride = createRide({
    fetch: ask, keep, drafts: inMemory(), address: DOCK, cost: () => null,
    changed(now) {
      if (now.me?.sealed && noted !== ticketOf(now.record)) {
        noted = ticketOf(now.record);
        unheard.set(place, noted);
      }
      toPage.hidden = !now.privateLink;
      if (now.privateLink) toPage.href = now.privateLink;
      render(now);
    },
  });
  // The letter and the assistant are on the dock's page only.
  const view = showRide(ride, { known: () => ({}), openLetter: () => open(toPage.href, '_blank', 'noopener'), canAsk: false });

  // ---- What shows: a ride, or a sentence in its place

  function say(...parts) {
    render = () => {};
    section.hidden = true;
    says.hidden = false;
    says.replaceChildren(...parts);
  }

  function stop(reason, ...parts) {
    refused = reason;
    const [what, ...rest] = reason.split(/(?<=\.) /);
    say(notice('stop', what, rest.join(' '), ...parts));
  }

  const newRide = (kind) => button('Start a new sample ride', () => show(() => ride.methods.startRide({ kind: 'sample', as: shop })), kind);

  async function show(opening, problem) {
    refused = null;
    say(el('p', { role: 'status' }, 'Opening your ride.'));
    const opened = await opening();
    if (!opened.ok) {
      const isGone = whyNot(opened) === UNKNOWN;
      if (isGone) forget(ticket);
      stop(whyNot(opened), isGone ? newRide() : null, isGone || opened.field === 'later' ? null : button('Try again', () => show(opening, problem)));
    } else if (!opened.sample) {
      stop("This chat's ride has real shops, and this window shows sample rides only.", newRide());
    } else if (opened.status === 'locked') {
      askForLink(opened, problem);
    } else {
      says.hidden = true;
      section.hidden = false;
      render = (now) => (now.record ? view.render(now) : stop(UNKNOWN, newRide()));
      render(ride.now());
      $('#work h3').focus({ preventScroll: true });
    }
  }

  function askForLink({ you, shops }, problem) {
    if (!shops.find(({ name }) => name === you).sealed) {
      stop(`This browser does not hold the key to this ride, and ${you} has sealed nothing in it.`, newRide());
      return;
    }
    refused = 'This browser does not hold the key to this ride.';
    const input = el('input', { id: 'link', name: 'link', autocomplete: 'off', 'aria-describedby': 'link-h link-e' });
    const wrong = el('p', { class: 'field__error', id: 'link-e', role: 'alert', hidden: !problem }, problem);
    const openLink = (event) => {
      event.preventDefault();
      const [id, as] = ticket.split('.');
      if (!input.value.includes(`#ride=${id}&as=${as}&key=`)) {
        wrong.textContent = 'This is not the private link of this ride.';
        wrong.hidden = false;
        input.focus();
        return;
      }
      show(async () => {
        const kept = keep.get(ticket);
        const opened = await ride.methods.openRide(input.value.trim());
        if (opened.status === 'locked') keep.set(ticket, kept);
        return opened;
      }, 'This link does not open this ride.');
    };
    say(el('form', { class: 'window__link', noValidate: true, onsubmit: openLink },
      el('h2', {}, refused),
      el('div', { class: 'field' }, el('label', { for: 'link' }, 'Your private link'), el('p', { class: 'field__hint', id: 'link-h' }, 'You got it after sealing.'),
        el('div', { class: 'field__box' }, input), wrong),
      el('div', { class: 'slip__acts' }, el('button', { class: 'button' }, 'Open my ride'), newRide('button--plain'))));
    input.focus();
  }

  // ---- How it ends: the visitor goes back, the time is up, or the window is closed

  function answer(how, isSure) {
    if (refused) resolve(refuse(refused));
    else resolve(ride.now().ride ? outcome(ride, how, isSure) : refuse("No ride was open yet when the dock's window closed."));
  }

  async function finish(how) {
    clearInterval(timer);
    section.inert = true;
    back.disabled = true;
    // A reply can be lost, so look once more before saying how the ride stands.
    const looked = !refused && await Promise.race([ride.page.refresh(), new Promise((done) => { setTimeout(done, LAST_LOOK_MS); })]);
    answer(how, looked?.ok);
    // Another window may have sealed a ride of its own meanwhile.
    if (!refused && ride.now().record) forget(ticketOf(ride.now().record));
    // The kit closes the window now. It stays only when the page that asked is gone. A link shown before stays too.
    say(notice('empty', 'This window is done.', 'You can close it.'));
  }

  addEventListener('pagehide', () => answer("The dock's window was closed.", !$('[aria-busy], .notice--stop', section)));

  function tick() {
    const left = end - Date.now();
    const seconds = Math.max(0, Math.ceil(left / 1000));
    time.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    bulbs.style.setProperty('--lit', Math.max(0, Math.ceil(BULBS * left / STAY_MS)));
    if (left <= SOON_MS && !soon.textContent) soon.textContent = 'Less than 30 seconds left. What is not sealed by then is not kept.';
    if (left <= 0 && (!$('[aria-busy]', section) || left <= -GRACE_MS)) finish("The dock's window closed by itself, because its time was up.");
  }
  const timer = setInterval(tick, 500);
  tick();

  const [, , party] = TICKET.exec(ticket) ?? [];
  if (!ticket) show(() => ride.methods.startRide({ kind: 'sample', as: shop }));
  else if (party !== shop && nameOf(party)) stop(`This chat's ride is for ${nameOf(party)}, not for ${nameOf(shop)}.`, newRide());
  else if (keep.get(ticket)) show(() => ride.methods.openRide(ticket));
  else show(async () => { const seen = await look(ticket); return seen.ok ? seen.state : seen; });
}

export const MY_RIDE = {
  name: 'get_my_ride',
  description: "Read how this chat's sample ride stands: which shops have sealed, which said yes, and what happened. It holds no limits, no case counts and no terms: the visitor sees the deal in the dock's own window. Changes nothing.",
  effect: 'read',
  slyData: { reads: ['ride_ticket'] },
  inputSchema: { type: 'object', additionalProperties: false, properties: {} },
  execute: readMyRide,
};

export const RIDE_WINDOW = {
  name: 'open_ride_window',
  description: "Open the dock's own window for one of the four sample shops. With no ride in this chat it starts a new sample ride and shows the limits form; otherwise it shows this chat's ride where it stands. There the shop's owner seals limits, says yes or calls the deal off, so never ask for limits in the chat. It returns once the visitor is done or the time is up, at most three minutes. Returns the status, what happened, and the terms of the deal or what was in the way; or ok false with the reason. Never returns limits.",
  effect: 'irreversible',
  // The visitor seals, says yes or calls off in the window itself, so the kit's own dialog is not needed.
  confirmsInWindow: true,
  slyData: { reads: ['ride_ticket'], writes: ['ride_ticket'] },
  inputSchema: {
    type: 'object', additionalProperties: false, required: ['shop'],
    properties: { shop: { type: 'string', enum: SAMPLE_SHOPS.map(({ id }) => id), description: 'The shop whose site asked. The window is always for that one.' } },
  },
  execute: openWindow,
};
