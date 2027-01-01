// Part 3 on the page: the street, the status line, the form, the envelope, the slip, the links and the draw.
import { askAssistant } from './ask.js';
import { $, busy, el, handOn, notice, printOnly } from './dom.js';
import { FIELDS } from './limits.js';
import { createPlan } from './ride-plan.js';
import { CANCEL_REASONS, clashQuestion, closedHow, eventLines, invitation, quoted, settleNote, slipOf, standing, toAsk, whyInvited } from './ride-words.js';
import { asName } from './names.js';
import { SAMPLE_SHOPS } from './sample.js';
import { all, count, dayAndTime, DAYS, miles as inMiles, WINDOWS } from './words.js';

// How often the page looks by itself for what the other shops did: soon at first, then less and less.
const FIRST_LOOK_MS = 10_000;
const LAST_LOOK_MS = 300_000;
const ENVELOPE_MS = 1200;
const OVER = ['none', 'canceled', 'expired'];
const FOUND = 'same-truck.points';
const SEALED_BEFORE = ['Your shop had already sealed.', 'Those numbers count, not the ones you typed after that.'];

// Like replaceChildren, but leaves out what is not there.
const fill = (place, ...parts) => place.replaceChildren(...parts.filter(Boolean));
const button = (words, onclick, kind = 'button--plain') => el('button', { type: 'button', class: `button ${kind}`, onclick }, words);
const heading = (words) => el('h3', { tabindex: -1 }, words);
const sampleTag = () => el('span', { class: 'tag' }, 'Sample');
const lookOnly = () => el('p', { class: 'look-only' }, 'The dock plays this shop, so you can only look.');
const facts = (lines) => el('dl', { class: 'facts' }, ...lines.map(([label, value, isSum]) => el('div', { class: isSum ? 'slip__sum' : null }, el('dt', {}, label), el('dd', {}, value))));

/** openLetter(deal) shows the letter about a deal. canAsk: whether there is an assistant on this page. -> {render(now), arrive(), planWithNeighbor()} */
export function showRide(ride, { known, openLetter, canAsk = true }) {
  const { methods, page } = ride;
  const app = $('#ride-app');
  const pick = $('#sample').textContent;
  // The rides whose shops the visitor had the agent ask, or tried to.
  const asked = new Set();
  // Whether the agents' answer about a deal could be sorted, at least in part. If not, the visitor may want to ask again.
  const isSorted = (points) => Boolean(points && (points.isWhole || points.settle.length));
  // What the agents found about the deal of a ride: conclude() in look/chat-care.js. This tab keeps it, so that a reload does not lose it.
  const found = new Map((() => { try { return JSON.parse(sessionStorage.getItem(FOUND)) ?? []; } catch { return []; } })());
  const keep = (key, points) => { found.set(key, points); try { sessionStorage.setItem(FOUND, JSON.stringify([...found])); } catch { /* It lasts as long as the page. */ } };
  let shown = {};
  let drawn = {};
  let held = false;
  let timer;
  let wait = FIRST_LOOK_MS;

  // Redraws a part only when what it shows has changed, so that looking again never takes away focus or typing.
  function part(name, shows, draw) {
    const key = JSON.stringify(shows);
    if (drawn[name] === key) return;
    drawn[name] = key;
    draw();
  }

  // One notice for whatever a refused method says. `again` is the button that does it again.
  function refusal({ field, reason }, then, again) {
    if (field === 'dock') return notice('stop', 'The dock did not answer.', then ?? 'Check your connection, then try again. If that is fine, the free requests of the day may be used up: rides open again at midnight UTC.', again);
    const [what, ...rest] = reason.split(/(?<=\.) /);
    return field === 'later' ? el('div', { class: 'notice', role: 'alert' }, el('p', {}, el('b', {}, what), rest.join(' ')), again) : notice('stop', what, rest.join(' '), again);
  }
  const say = (...what) => $('#ride-notice').replaceChildren(...what);
  // After a press, wherever on the page that was.
  function complain(refused) {
    if (refused.field === 'busy') return;
    say(refusal(refused));
    $('#ride-notice').scrollIntoView({ block: 'nearest' });
  }

  function reach(target) {
    target.focus({ preventScroll: true });
    (target.closest('.ride') ?? target.closest('section')).scrollIntoView();
  }

  // Where an open ride stands: its status line, and beside or below it what came out.
  const reachRide = () => reach(ride.now().ride ? $('h3', $('#work')) : $('#ride-heading'));
  const toShops = () => { page.leave(); reach($('#ride-heading')); };
  const another = () => button('Play another shop', toShops, '');

  // Runs one step from one button: shows it working, and never twice at once.
  async function step(pressed, word, work) {
    if (pressed.getAttribute('aria-busy')) return { ok: false, field: 'busy' };
    return busy(pressed, word, work);
  }

  // ---- The switch: the same ride as each sample shop sees it. What stands beside and below it is the shown shop's.

  function drawSides({ record: { views }, me, ride: { parties } }) {
    const answer = el('div');
    const look = async (as) => {
      signs.setAttribute('aria-busy', 'true');
      const looked = await page.lookAs(as);
      signs.removeAttribute('aria-busy');
      answer.replaceChildren(...(looked.ok ? [] : [refusal(looked)]));
      render(ride.now());
    };
    const sign = ({ id, name }) => el('label', {}, el('input', { type: 'radio', name: 'side', value: id, onchange: () => look(id) }), el('span', {}, id === me.id ? `${name}, you` : name));
    const signs = el('fieldset', { class: 'picks' }, el('legend', {}, 'See this ride as'), el('p', { class: 'field__hint' }, 'What each shop gets to see of it, and what it does not.'), el('div', {}, ...[me, ...parties.filter(({ id }) => id !== me.id)].map(sign)));
    $('#sides').replaceChildren(...(views ? [signs, answer] : []));
  }

  // ---- The street: a card for every shop

  function shopCard({ name, town, truckDays, isSample, isMine, lines, action }) {
    return el('article', { class: 'shop-card', 'data-truck': truckDays ? '' : null },
      el('h3', { class: 'shop-card__sign' }, name), el('div', { class: 'shop-card__awning' }),
      el('div', { class: 'shop-card__front' },
        el('p', { class: 'shop-card__tags' }, isSample ? sampleTag() : null, isMine ? el('b', {}, 'Your shop') : null),
        facts([truckDays ? ['The truck stops here', all(truckDays.map((day) => DAYS[day]))] : ['The truck', 'Does not stop here'], ['Town', town], ...lines]),
        action));
  }

  function drawChoice() {
    const [bell, cottonwood, plum, tansy] = SAMPLE_SHOPS;
    $('#ride-shops').replaceChildren(...[plum, tansy, bell, cottonwood].map((shop) => {
      const play = el('button', { type: 'button', class: `button ${shop === plum ? '' : 'button--plain'}`, 'aria-label': `Play this shop: ${shop.name}`, onclick: () => playSample(shop.id, play) }, 'Play this shop');
      return shopCard({ ...shop, isSample: true, lines: [], action: play });
    }));
  }

  async function playSample(as, pressed) {
    say();
    const started = await step(pressed, 'Starting', () => methods.startRide({ kind: 'sample', as }));
    if (started.ok) reach($('h3', $('#work')));
    else complain(started);
  }

  function drawStreet({ ride: { parties, facts: { hosts, riders, miles }, sample }, me }) {
    const shops = parties.map((shop) => ({ ...shop, ...[...hosts, ...riders].find(({ id }) => id === shop.id) }));
    const far = (from, to) => inMiles(miles[from][to]);
    $('#ride-shops').replaceChildren(...[...shops.filter(({ id }) => id === me.id), ...shops.filter(({ id }) => id !== me.id)].map((shop) => {
      const lines = [];
      if (shop.role === 'host' && me.role === 'rider') lines.push(['From you, one way', far(me.id, shop.id)]);
      if (shop.role === 'rider' && me.role === 'host') lines.push(['To you, one way', far(shop.id, me.id)]);
      if (shop.role === 'rider' && me.role === 'rider' && shop.id !== me.id) lines.push(['Nearest truck stop', inMiles(Math.min(...Object.values(miles[shop.id])))]);
      const site = sample && SAMPLE_SHOPS.find(({ id }) => id === shop.id).site;
      return shopCard({
        ...shop, isSample: sample, isMine: shop.id === me.id, lines: [...lines, ['Limits', shop.sealed ? 'Sealed' : 'Not sealed yet']],
        action: site ? el('a', { class: 'button button--plain', href: site, target: '_blank', rel: 'noopener', 'aria-label': `See its site: ${shop.name} (opens a new tab)` }, 'See its site') : null,
      });
    }));
  }

  // ---- The status line

  function untilWhen(now) {
    const { status, ride: { closesAt }, deal } = now;
    const at = deal?.closesAt ?? closesAt;
    if (!at) return null;
    if (status === 'agreed') return `The dock deletes this deal on ${dayAndTime(at)}. Print the slip, or write down what you need.`;
    if (status === 'deal') return deal.terms && !slipOf(now).mine ? `Read the slip and answer at its end, by ${dayAndTime(at)}.` : `Everyone must answer by ${dayAndTime(at)}.`;
    return status === 'open' || status === 'sealed' ? `Everyone must seal by ${dayAndTime(at)}.` : null;
  }

  function drawRoute(now) {
    const { picture, lamps, sentence, more } = standing(now);
    const until = untilWhen(now);
    const again = OVER.includes(now.status) ? el('button', { type: 'button', class: 'button', disabled: Boolean(now.side), onclick: () => tryAgain(again) }, 'Try again') : null;
    $('#route').replaceChildren(
      el('img', { src: `look/art/ride-${picture}.svg`, alt: '', width: 640, height: 196 }),
      el('ol', {}, ...lamps.map(({ label, on, stop, now: isNow }) => el('li', { 'data-on': on ? '' : null, 'data-stop': stop ? '' : null, 'aria-current': isNow ? 'step' : null }, el('span', {}, label)))),
      el('p', { role: 'status' }, sentence), ...[more, until].filter(Boolean).map((words) => el('p', { class: 'route__more' }, words)),
      ...(again ? [again, now.side ? lookOnly() : el('p', { class: 'route__more' }, now.ride.sample
        ? 'This starts a new ride with your last numbers from this tab.'
        : 'This starts a new ride with your last numbers from this tab. Every shop needs a new link and seals again.')] : []),
    );
  }

  async function tryAgain(pressed) {
    say();
    const started = await step(pressed, 'Starting', page.tryAgain);
    if (started.ok) reach($('h3', $('#work')));
    else complain(started);
  }

  // ---- My limits

  function typedField({ name, label, hint, before, after }, value) {
    const id = `limit-${name}`;
    return el('div', { class: 'field' }, el('label', { for: id }, label), el('p', { class: 'field__hint', id: `${id}-h` }, hint),
      el('div', { class: 'field__box' }, before ? el('span', {}, before) : null,
        el('input', { id, name, value: value ?? '', inputmode: before ? 'decimal' : 'numeric', autocomplete: 'off', maxlength: 12, 'aria-describedby': `${id}-h ${id}-e` }),
        el('span', {}, after)),
      el('p', { class: 'field__error', id: `${id}-e`, hidden: true }));
  }
  const signs = ({ name, label }, choices, picked) => el('fieldset', { class: 'picks' }, el('legend', {}, label),
    el('div', {}, ...choices.map(([value, words]) => el('label', {}, el('input', { type: 'checkbox', name, value, checked: picked.includes(value), 'aria-describedby': `limit-${name}-e` }), el('span', {}, words)))),
    el('p', { class: 'field__error', id: `limit-${name}-e`, hidden: true }));

  // Words for the other shops, so they stand apart from the limits and are not sealed. The dock's own window has no agent that would read a sample shop's.
  const rulesField = ({ name }, sample, typed) => el('div', { class: 'field limits__all limits__rules' },
    el('label', { for: 'house-rules' }, sample ? 'House rules' : 'House rules, if you like'),
    el('p', { class: 'field__hint', id: 'house-rules-h' }, ...(sample ? [`Not sealed. These are the ones on ${name}'s own site. Change them, and the AI agent compares yours.`]
      : ['Not sealed. The shops in your deal read them, and an AI when one of you asks it to. Kept at most 74 days.', el('br'), 'Who lifts the cases? When does a door close? What if someone is late? Whose boxes?'])),
    el('div', { class: 'field__box' }, el('textarea', { id: 'house-rules', name: 'houseRules', rows: 4, maxlength: 500, 'aria-describedby': 'house-rules-h limit-houseRules-e' }, typed ?? '')),
    el('p', { class: 'field__error', id: 'limit-houseRules-e', hidden: true }));

  function drawForm({ me, typed, invited, ride: { facts: publicFacts, parties, sample } }) {
    const { hosts } = publicFacts;
    const days = me.role === 'host' ? hosts.find(({ id }) => id === me.id).truckDays : Object.keys(DAYS);
    const choices = { days: days.map((day) => [day, DAYS[day].slice(0, 3)]), windows: WINDOWS.map((time) => [time, `${time[0].toUpperCase()}${time.slice(1)}`]) };
    const facts = el('div', { class: 'limits__all limits__known' });
    const warning = el('div', { class: 'limits__all', role: 'status' });
    const acts = el('div', { class: 'limits__all limits__acts' });
    const seal = el('button', { class: 'button' }, 'Seal my limits');
    acts.append(seal);
    const form = el('form', { class: 'limits', noValidate: true },
      ...FIELDS[me.role].map((field) => (choices[field.name] ? signs(field, choices[field.name], typed[field.name] ?? []) : typedField(field, typed[field.name]))),
      facts, warning, ...(sample && !canAsk ? [] : [rulesField(me, sample, typed.houseRules)]),
      el('p', { class: 'limits__all' }, parties.every(({ id, sealed }) => sealed || id === me.id)
        ? `You seal last, so the dock's program reads your limits once and works out the deals. It keeps ${me.role === 'rider' ? "only your cases and order value, on the deal's slip" : 'none of them'}.`
        : "The dock's program reads your limits when you seal them and when the deal is worked out. In between they are locked, and only the shops' links hold the key. Then they are deleted, but a locked copy can stay in Cloudflare's backup for 30 days. " + (me.role === 'rider' ? "Your cases and order value stay on the deal's slip. If you seal last, nothing else is stored." : 'If you seal last, nothing is stored.')),
      acts);
    const readForm = () => {
      const data = new FormData(form);
      const rules = $('#house-rules', form);
      return { ...Object.fromEntries(FIELDS[me.role].map(({ name }) => [name, choices[name] ? data.getAll(name) : data.get(name)])), ...(rules && { houseRules: rules.value }) };
    };
    const names = [...FIELDS[me.role].map(({ name }) => name), ...($('#house-rules', form) ? ['houseRules'] : [])];
    const wrong = (name, reason) => {
      const error = $(`#limit-${name}-e`, form);
      error.textContent = reason ?? '';
      error.hidden = !reason;
      for (const input of form.querySelectorAll(`[name="${name}"]`)) { if (reason) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid'); }
    };
    // While someone types, only take a complaint away. Complain when they leave the field.
    const look = (event) => {
      page.type(readForm());
      const { known: lines, warning: cannotFit, errors = {} } = methods.checkTyped();
      for (const name of names) {
        if (!errors[name]) wrong(name);
        else if (event?.type === 'change' && event.target.name === name) wrong(name, errors[name]);
      }
      facts.replaceChildren(...lines.map((line) => el('p', {}, line)));
      const key = cannotFit ?? '';
      if (warning.dataset.says !== key) {
        warning.dataset.says = key;
        warning.replaceChildren(...(key ? [el('div', { class: 'notice' }, el('p', {}, el('b', {}, 'No deal on the list can ever fit these limits.'), key))] : []));
      }
    };
    form.addEventListener('input', look);
    form.addEventListener('change', look);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      look();
      const { errors = {} } = methods.checkTyped();
      const [first] = names.filter((name) => errors[name]);
      for (const [name, reason] of Object.entries(errors)) wrong(name, reason);
      if (first) { $(`[name="${first}"]`, form).focus(); return; }
      held = true;
      const sealed = await step(seal, 'Sealing', methods.sealTyped);
      if (sealed.field === 'busy') return;
      if (sealed.ok) await closeEnvelope(seal);
      held = false;
      render(ride.now());
      if (sealed.ok) { reach($('h3', $('#work'))); return; }
      if (!form.isConnected) { complain(sealed); return; }
      acts.replaceChildren(refusal(sealed, 'Your numbers are still in the form. Seal them again: sealing twice counts once.', seal));
      seal.focus();
    });
    fill($('#work'), heading('Your limits'),
      sample ? el('p', {}, sampleTag(), ` You play ${me.name}. The shop and its numbers are made up and already filled in. Change any you like.`) : null,
      invited ? el('div', { class: 'notice' }, el('p', {}, el('b', {}, whyInvited(publicFacts, me.id)),
        "A shop too small for the grocery truck adds its order to a neighbor's. This page works out whether that pays, and nothing is agreed until everyone says yes. Whoever sent you this link can answer for every other shop here. Seal only if you know them.")) : null, form,
      sample ? null : callOff('ride'));
    look();
  }

  async function closeEnvelope(seal) {
    seal.textContent = 'Sealed';
    seal.disabled = true;
    const envelope = $('#envelope .envelope');
    envelope.dataset.state = 'sealed';
    $('span', envelope).textContent = 'Sealed.';
    envelope.scrollIntoView({ block: 'nearest' });
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) await new Promise((done) => { setTimeout(done, ENVELOPE_MS); });
  }

  // ---- The envelope

  function envelopeOf({ status, me, side, ride: { events } }) {
    if (side) return null; // The dock's shops have no envelope: their numbers are set beforehand.
    if (status === 'open') return ['open', 'Writing limits'];
    if (status === 'sealed') return ['sealed', "Sealed and locked. The dock's program opens it to work out the deal."];
    if (!me.sealed || status === 'locked') return null;
    const isLast = events.findLast(({ what }) => what === 'sealed').party === me.id && events.some(({ what }) => what === 'settled');
    return ['gone', isLast ? 'Read once to work out the deals. Only what your slip shows is kept.' : "Opened, then deleted. A locked copy can stay in Cloudflare's backup for 30 days."];
  }
  function drawEnvelope([state, words]) {
    let envelope = $('#envelope .envelope');
    if (!envelope) {
      envelope = el('figure', { class: 'envelope' }, $('#envelope-drawing').content.cloneNode(true), el('figcaption', {}, el('b', {}, 'Your envelope'), el('span')));
      $('#envelope').replaceChildren(envelope);
    }
    envelope.dataset.state = state;
    $('span', envelope).textContent = words;
  }

  // ---- What came out: the slip, and calling it off

  // What the letter to the wholesaler needs to know of a small shop's deal.
  const forLetter = ({ deal: { terms }, me, limits, ride: { id, sample, facts: { riders } } }) => ({
    ride: id, sample, shop: me.name, town: riders.find(({ id }) => id === me.id).town, cases: terms.cases, orderCents: limits?.cases === terms.cases ? limits.orderCents : null, host: terms.host, others: terms.others,
  });

  // Everyone else in the deal
  const namesIn = ({ riders, others = [], host }) => (riders ? riders.map(({ name }) => name) : [host.name, ...others]);
  const othersIn = (terms) => { const names = namesIn(terms); return names.length === 1 ? names[0] : `the other ${names.length === 2 ? 'two' : 'three'} shops`; };
  // The yes of the open slip. It is the plain button while something else should come first.
  let yesButton = null;
  const copied = new Set();

  // Has the assistant ask the other shops of the deal what no form asks. Until it was pressed once, it is the lit button in place of "Say yes".
  function askShops({ deal: { terms }, me, record, ride: { sample } }, yes) {
    const key = `${record.id}.${record.as}`;
    const nobody = el('p', { role: 'status' });
    const light = () => {
      ask.classList.toggle('button--plain', asked.has(key));
      yes.classList.toggle('button--plain', !asked.has(key));
    };
    const ask = button(sample ? `Have the AI agent ask ${othersIn(terms)}` : 'Have the AI agent compare them', () => {
      // The visitor can open another ride before the agents read. Then their answer is about that one.
      const unsent = askAssistant(clashQuestion(terms, me, sample), (points) => { if (page.rulesReadFor() === key) { keep(key, points); render(ride.now()); } });
      const yourself = sample ? "Read the house rules on the shops' own sites, linked above." : 'Compare the house rules on this slip yourself.';
      nobody.textContent = !unsent ? '' : unsent.isBusy ? unsent.reason : `${unsent.reason} ${yourself}`;
      if (unsent?.isBusy) return;
      page.rulesReadFor(); // The agents read later. What was read for an earlier question does not count.
      asked.add(key);
      light();
    }, '');
    light();
    return el('div', { class: 'slip__ask' }, el('p', {}, sample
      ? 'No form asked about house rules.'
      : 'The AI agent can compare them. It can change nothing.'), ask, nobody);
  }

  // Real shops: what they wrote for each other, in their own words. Two of them are needed to compare.
  function rulesPart({ deal, me }, ask, isOpen) {
    const { houseRules } = deal;
    const missing = isOpen ? toAsk(deal) : null;
    return el('div', { class: 'slip__rules' }, el('h4', {}, 'House rules'),
      houseRules.length ? el('dl', {}, ...houseRules.map(({ id, name, rules }) => el('div', {}, el('dt', {}, id === me.id ? `${name}, you` : name), ...rules.map((rule) => el('dd', {}, rule))))) : null,
      missing ? el('p', {}, missing) : null, ask);
  }

  // An AI picked these points, maybe after reading a planted order. So nothing here is in its words: the reasons are ours, and the rest are quotations that were
  // looked up. It stands apart from the deal's own terms and says who found it.
  function foundNote({ settle, fits, wayOut, bring, isWhole }, { deal: { terms }, me }, key) {
    const others = othersIn(terms);
    const title = (words) => el('h4', { tabindex: -1 }, words);
    const inTheChat = () => el('a', { href: '#back-to-ride' }, 'in the chat');
    if (!isSorted({ settle, isWhole })) return el('div', { class: 'slip__found' }, title('The AI agent has answered'), el('p', {}, 'Read its answer ', inTheChat(), '. The page could not sort all of it.'));
    // "Settle first" needs a way to do it: words to send, which the owner can read before.
    const message = settle.length ? handOn(() => settleNote(terms, me, settle), {
      label: `Copy this for ${others}`, kind: copied.has(key) ? 'button--plain' : '', failed: () => 'Not copied. Tell them on the phone.',
    }) : null;
    $('button', message ?? document.createElement('i'))?.addEventListener('click', ({ target }) => { copied.add(key); target.classList.add('button--plain'); yesButton?.classList.remove('button--plain'); });
    return el('div', { class: 'slip__found' }, title(settle.length ? `Settle first with ${others}` : `The AI agent found nothing to settle with ${others}`),
      settle.length ? el('ul', {}, ...settle.map(({ about, why, quotes }) => el('li', {}, el('b', {}, `${about}.`), ` ${why}`, ...quotes.map((one) => el('p', {}, quoted(one)))))) : null,
      wayOut ? el('p', {}, el('b', {}, 'A way out.'), ` ${quoted(wayOut)}`) : null,
      ...bring.map((one) => el('p', {}, el('b', {}, 'Before you drive.'), ` ${quoted(one)}`)),
      fits.length ? el('p', {}, `It fits: ${all(fits.map((about) => about.toLowerCase()))}.`) : null,
      isWhole ? null : el('p', {}, 'This may not be all: read its answer ', inTheChat(), '.'),
      message,
      el('p', { class: 'slip__source' }, "The AI agent found these words in the shops' house rules. It can miss something, so read its whole answer ", inTheChat(), '.'));
  }

  // A part of its own: when it arrives, whatever the visitor is doing on the slip stays.
  function drawFound(now) {
    const { side, deal, status } = now;
    const place = $('#found');
    const points = side || !['deal', 'agreed'].includes(status) ? null : found.get(shown.name);
    place?.replaceChildren(...(points && deal.terms ? [foundNote(points, now, shown.name)] : []));
    if (!points) return;
    if (isSorted(points)) $('.slip__ask')?.remove();
    if (yesButton) yesButton.classList.toggle('button--plain', points.settle.length > 0 && !copied.has(shown.name));
  }

  function drawSlip(now) {
    const { status, deal, termsId, me, draw, side, firstTryCounted, record, ride: { sample } } = now;
    const slip = slipOf(now);
    const terms = slip.terms && el('dl', { class: 'slip__terms' }, ...slip.terms.map(([label, words]) => el('div', {}, el('dt', {}, label), el('dd', {}, words))));
    const acts = el('div', { class: 'slip__answer' });
    const agreed = status === 'agreed';
    const yes = el('button', { type: 'button', class: 'button', disabled: !slip.terms || Boolean(side), onclick: async () => {
      const said = await step(yes, 'Saying yes', () => methods.approve({ termsId }));
      if (said.ok) reach($('h3', $('#work')));
      else if (said.field !== 'busy' && acts.isConnected) acts.replaceChildren(refusal(said, 'Say yes again: saying it twice counts once.', yes), off);
      else complain(said);
    } }, 'Say yes');
    yesButton = yes;
    const off = callOff('deal', agreed, side);
    acts.replaceChildren(...(slip.mine || agreed ? [] : [yes]), off);
    // Folded where the slip is narrow. Until everyone has said yes, the terms are never folded.
    const details = el('details', { open: matchMedia('(min-width: 860px)').matches }, el('summary', {}, 'What this deal says'), terms);
    if (agreed) {
      // The same letter as in part 2, with this deal in it.
      if (me.role === 'rider' && !side) acts.prepend(button('Write to the wholesaler', () => openLetter(forLetter(now)), ''));
      off.before(button('Print this slip', () => { details.open = true; printOnly($('#work .slip')); }));
    }
    const isOpen = Boolean(slip.terms) && !slip.mine && !agreed;
    const ask = canAsk && isOpen && (sample || deal.houseRules.length > 1) && !isSorted(found.get(`${record.id}.${record.as}`)) ? askShops(now, yes) : null;
    const stillTo = slip.lamps.filter(([, , isYes]) => !isYes).map(([name]) => name);
    $('#work').replaceChildren(el('article', { class: 'slip' }, el('div', { class: 'slip__paper' },
      el('header', { class: 'slip__head' }, heading('Your deal'), sample ? sampleTag() : null),
      draw && !draw.matches ? wrongList() : null,
      firstTryCounted ? el('p', { class: 'slip__note' }, SEALED_BEFORE.join(' ')) : null,
      el('div', { class: slip.terms ? 'slip__sides' : null },
        el('div', {},
          el('p', { class: 'slip__when' }, slip.when, el('span', {}, slip.where)),
          slip.lines ? facts(slip.lines) : null,
          slip.note ? el('p', { class: 'slip__note' }, slip.note) : null,
          el('ul', { class: 'lamps' }, ...slip.lamps.map(([name, word, isYes]) => el('li', { 'data-yes': isYes ? '' : null }, el('span', {}, name), el('b', {}, word)))),
          agreed ? el('p', { class: 'slip__stamp' }, 'Agreed') : null,
        ),
        el('div', {},
          deal.lasts === false && !agreed ? el('div', { class: 'notice' }, el('p', {}, el('b', {}, 'This deal may not last.'), 'Some shops could all do better with another deal on the list.')) : null,
          agreed ? el('p', { class: 'slip__again' }, el('b', {}, 'Next:'), " get the wholesaler's written permission.") : null,
          agreed ? details : terms),
      ),
      sample || !slip.terms || (agreed && !deal.houseRules.length) ? ask : rulesPart(now, ask, isOpen),
      el('div', { id: 'found' }),
      slip.again && !agreed ? el('p', { class: 'slip__again' }, el('b', {}, slip.again[0]), ` ${slip.again[1]}`) : null,
      slip.mine && !agreed ? el('p', { class: 'slip__wait' }, `You said yes. Still to answer: ${all(stillTo)}.`) : null,
      acts, side ? lookOnly() : null)));
  }

  // The button, and behind it the question why. `what` is "deal", or "ride" while nothing is worked out yet.
  function callOff(what, agreed, side) {
    const place = el('div', { class: 'call-off' });
    const first = button(what === 'deal' ? 'Call it off' : 'Call off this ride', () => { place.replaceChildren(ask); $('select', ask).focus(); }, agreed ? 'button--stop' : 'button--plain');
    first.disabled = Boolean(side);
    const really = button(what === 'deal' ? 'Call it off' : 'Call off this ride', async () => {
      const said = await step(really, 'Calling off', () => methods.cancel({ reason: $('select', ask).value }));
      if (said.ok) reachRide();
      else if (said.field !== 'busy' && place.isConnected) answer.replaceChildren(refusal(said, 'Call it off again: doing it twice counts once.'));
      else complain(said);
    }, 'button--stop');
    const answer = el('div');
    const ask = el('div', { class: 'call-off__why' },
      el('div', { class: 'field' }, el('label', { for: 'why-off' }, 'Why call it off?'),
        el('div', { class: 'field__box' }, el('select', { id: 'why-off' }, ...Object.entries(CANCEL_REASONS).map(([value, words]) => el('option', { value, selected: value === 'other' }, words))))),
      el('p', { class: 'field__hint' }, `The other shops see the reason.${what === 'deal' ? ' Anyone may call it off before the order goes in.' : ''}`),
      answer, el('div', { class: 'slip__acts' }, really, button(what === 'deal' ? 'Keep the deal' : 'Keep the ride', () => { place.replaceChildren(first); first.focus(); })));
    place.append(first);
    return place;
  }

  function drawWaiting(now) {
    const { ride: { parties }, me, side, links, firstTryCounted } = now;
    const left = parties.filter(({ sealed }) => !sealed).map(({ name }) => name);
    fill($('#work'), heading('Sealed. Now the others.'),
      firstTryCounted ? el('div', { class: 'notice' }, el('p', {}, el('b', {}, SEALED_BEFORE[0]), SEALED_BEFORE[1])) : null,
      el('p', {}, `Still to seal: ${all(left)}.${links && me ? ' Pass on their links below.' : ''}`),
      el('p', {}, `The deal shows here once everyone has sealed.${side ? '' : ' Nobody gets a text or an email, so look in again. You can close this page and come back with your private link.'}`),
      // Here, so that they come before the private link, which nobody else should get.
      links && !side ? el('div', { class: 'pass' }, ...passOn(now)) : null,
      callOff('ride', false, side), side ? lookOnly() : null);
  }

  function drawLocked({ record: { link } }) {
    const remove = button('Remove it from this browser', () => { page.forget(); reach($('#ride-heading')); });
    $('#work').replaceChildren(...(link
      ? [heading('This private link does not open the shop'), el('p', {}, 'It may have been copied wrong. Compare it with the one you kept, down to the last letter, and open it again.')]
      : [heading('This link no longer opens the shop'),
        el('p', {}, 'Someone has already sealed for this shop with it. If that was you, open the private link that you got after sealing.'),
        el('p', {}, 'If it was not you, tell the other shops, and do not count on this ride.')]), remove);
  }

  function drawWork(now) {
    const { status } = now;
    if (status === 'open') drawForm(now);
    else if (status === 'sealed') drawWaiting(now);
    else if (status === 'locked') drawLocked(now);
    else if (status === 'deal' || status === 'agreed') drawSlip(now);
    else fill($('#work'), heading(status === 'none' ? 'No deal this time' : 'This ride is over'), el('p', {}, {
      canceled: 'The dock itself orders nothing. If an order has already gone in, each shop pays for what it ordered.',
      agreed: 'Your weekly order can go on without the dock. To change the deal, start a new ride.',
      unsure: 'The dock has deleted that deal. If your shop was in it, your weekly order can go on without the dock. If not, nobody has to do anything.',
      none: 'Your shop ordered nothing and has nothing to do.',
    }[status === 'expired' ? closedHow(now) : status] ?? 'Nothing was ordered, and nobody has to do anything.'));
    if (now.ride.sample && (OVER.includes(status) || status === 'agreed')) $('#work').append(another());
  }

  // ---- Links

  // words: what goes along with the link, for whoever gets it.
  function linkTag(id, title, hint, link, words) {
    const input = el('input', { id, readonly: '', 'aria-label': title, 'aria-describedby': `${id}-h`, value: link, onfocus: () => input.select() });
    const acts = handOn(() => (words ? `${words}\n${link}` : link), {
      shared: words ? () => ({ text: words, url: link }) : null, failed: () => { input.focus(); return 'Not copied. The link is marked: copy it by hand.'; },
    });
    return el('div', { class: 'keep' }, el('h3', {}, title), el('p', { id: `${id}-h` }, hint, words ? el('q', {}, words) : null),
      el('div', { class: 'field' }, el('div', { class: 'field__box' }, input)), acts);
  }

  function passOn({ ride: { parties, facts: publicFacts }, me, links }) {
    const entries = Object.entries(links ?? {});
    return entries.length ? [
      el('h3', {}, entries.length === 1 ? 'A link to pass on' : 'Links to pass on'),
      el('p', {}, 'Send each shop its own link. Whoever seals with it answers for that shop. Only this browser has the links, and each works until that shop has sealed.'),
      el('div', { class: 'pass__links' }, ...entries.map(([id, link]) => linkTag(`pass-${id}`, `Link for ${parties.find((shop) => shop.id === id).name}`, 'This goes along with it: ', link, invitation(publicFacts, me.id, id)))),
    ] : [];
  }

  // ---- What happened, and the draw

  const wrongList = () => notice('stop', 'The list does not fit the fingerprint.', 'Load the page again. If it still does not fit, do not count on this deal: call it off.');

  function drawDraw({ ride: { offers }, record: { list }, me, draw }) {
    const long = (label, value) => el('div', {}, el('dt', {}, label), el('dd', {}, value));
    const position = draw?.position ? ` Your deal is number ${count(draw.position)} of ${count(offers)}.` : '';
    $('#draw').replaceChildren(...(draw && !draw.matches
      ? [wrongList()]
      : [el('p', {}, draw
        ? `This browser wrote the list again from the draw. It fits the fingerprint, so the order was fixed before you sealed.${position}`
        : `The ${count(offers)} possible deals are already in a drawn order. This browser keeps the fingerprint of that list. The draw shows here once every shop has sealed, and this browser checks it.`)]),
    el('dl', {}, long(me.sealed ? 'Fingerprint, kept from before you sealed' : 'Fingerprint', list), draw ? long('The draw', draw.seed) : null));
  }

  function drawKnown() {
    const list = page.rides();
    $('#known').hidden = !list.length;
    $('#known-rides').replaceChildren(...list.map(({ id, shop, sample, started }) => {
      const open = button('Open', () => openRide(id, open));
      open.setAttribute('aria-label', `Open the ride of ${shop ?? 'a shop'}, ${dayAndTime(started)}`);
      return el('li', {}, el('span', {}, el('b', {}, shop ?? 'A ride that has not loaded yet'), el('small', {}, `${sample ? 'Sample ride' : 'Real ride'}, ${dayAndTime(started)}`)), open);
    }));
  }

  function drawTrouble({ trouble, ride: looked, lookedAt, kept }) {
    if (trouble) {
      const again = button('Look again', () => step(again, 'Looking', lookAtRide), looked ? 'button--plain' : '');
      say(refusal(trouble, looked ? `This is how it stood ${dayAndTime(lookedAt)}. Nothing is lost.` : 'Your link is kept in this browser. Check your connection, then look again.', again));
    } else if (looked && kept === false) {
      say(el('div', { class: 'notice' }, el('p', {}, el('b', {}, 'This browser keeps nothing.'), 'Keep your links yourself: when you close this page, it forgets them.')));
    } else {
      say();
    }
  }

  // ---- Everything together

  function render(now) {
    if (held) return;
    const { record, ride: looked, status, me } = now;
    const isOpen = Boolean(record);
    const name = isOpen ? `${record.id}.${record.as}` : null;
    if (name !== shown.name) { drawn = {}; wait = FIRST_LOOK_MS; say(); $('#envelope').replaceChildren(); }
    if (isOpen !== shown.isOpen) plan.close();
    $('#leave').hidden = !isOpen;
    $('#ride-more').hidden = isOpen;
    app.hidden = !looked;
    $('#back-to-ride').hidden = !looked;
    // Without a key this browser has no fingerprint from before sealing, so it has nothing to check.
    $('#ride-record').hidden = !looked || status === 'locked';
    $('#ride .street').hidden = isOpen && !looked;
    shown = { name, isOpen };
    if (!isOpen) {
      $('#sample').textContent = pick;
      part('shops', 'choice', drawChoice);
      drawKnown();
      return;
    }
    part('trouble', [now.trouble, now.kept, Boolean(looked)], () => drawTrouble(now));
    if (!looked) { $('#sample').textContent = 'Opening your ride.'; return; }

    const seen = { ...now, ...now.side };
    const isSlip = ['deal', 'agreed'].includes(seen.status);
    const news = isSlip && !now.side && found.has(name);
    $('#back-to-ride span').textContent = news ? 'What they found is on your slip now.' : '';
    $('#back-to-ride a').textContent = isSlip ? 'Back to your deal' : 'Back to your ride';
    $('#back-to-ride a').classList.toggle('button--plain', !news);
    const others = looked.parties.length - 1;
    $('#sample').textContent = looked.sample
      ? `You play ${me.name}. The dock plays the other three. Their numbers are made up and set beforehand, and they say yes to any deal inside them.`
      : `You answer for ${me.name}. ${others === 1 ? 'One other shop is in this ride, and it answers for itself.' : `${count(others)} other shops are in this ride, and each answers for itself.`}`;
    app.dataset.stage = { open: 'form', locked: 'locked', sealed: 'wait', deal: 'deal', agreed: 'deal' }[seen.status] ?? 'over';
    app.toggleAttribute('data-sides', Boolean(record.views) && status !== 'locked');
    part('sides', app.hasAttribute('data-sides'), () => drawSides(now));
    for (const sign of $('#sides').querySelectorAll('input')) sign.checked = sign.value === seen.me.id;
    part('shops', [name, looked.parties.map(({ sealed }) => sealed)], () => drawStreet(now));
    part('route', [seen.me.id, seen.status, standing(seen), looked.closesAt, seen.deal?.closesAt], () => drawRoute(seen));
    part('work', [seen.me.id, seen.status, seen.deal, seen.termsId, seen.draw?.matches, seen.firstTryCounted, seen.status === 'sealed' && [looked.parties, !now.links]], () => { drawWork(seen); delete drawn.found; });
    part('found', [seen.me.id, seen.status, found.get(name)], () => drawFound(seen));
    const envelope = envelopeOf(seen);
    if (envelope) drawEnvelope(envelope); else $('#envelope').replaceChildren();
    part('own', [seen.privateLink, status, now.kept], () => $('#own-link').replaceChildren(...(seen.privateLink && !OVER.includes(status)
      ? [linkTag('own-link-text', 'Your private link', `Keep it: it is the only way back in${now.kept ? ' from another browser' : ''}. Send it to nobody.`, now.privateLink)] : [])));
    // While the shop waits, its links stand in the part above.
    part('pass', [now.links, status], () => $('#pass').replaceChildren(...(status === 'sealed' ? [] : passOn(now))));
    part('events', [seen.me.id, looked.events], () => $('#events').replaceChildren(...eventLines(looked, seen.me.id).map(({ at, words }) => el('li', {}, words, ' ', el('small', {}, dayAndTime(at))))));
    // The fingerprint is this browser's own, whichever side is shown.
    part('draw', [seen.me.id, seen.draw, record.list, me.sealed], () => drawDraw({ ...seen, me }));
    $('#look').hidden = looked.sample || OVER.includes(status);
    $('#looked').textContent = `Last look: ${dayAndTime(now.lookedAt)}.`;
    lookLater();
  }

  // ---- Looking for news

  // A ride can be gone. Then the page is back at the shops, and must say why.
  const sayIfGone = (looked) => { if (!looked.ok && !ride.now().record) say(refusal(looked)); };
  const lookAtRide = async () => sayIfGone(await page.refresh());

  const waitsForOthers = ({ ride: looked, status }) => (looked ? !looked.sample && ['open', 'sealed', 'deal'].includes(status) : false);
  function lookLater() {
    clearTimeout(timer);
    if (document.hidden || !waitsForOthers(ride.now())) return;
    timer = setTimeout(async () => {
      const { seen } = ride.now();
      wait = Math.min(wait * 1.5, LAST_LOOK_MS);
      await lookAtRide();
      if (ride.now().seen !== seen) wait = FIRST_LOOK_MS;
      lookLater();
    }, wait);
  }
  function lookNow() {
    const now = ride.now();
    if (document.hidden || !now.record || !(waitsForOthers(now) || now.trouble || now.status === 'agreed')) return;
    wait = FIRST_LOOK_MS;
    lookAtRide();
  }
  document.addEventListener('visibilitychange', lookNow);
  window.addEventListener('online', lookNow);
  $('#look-again').addEventListener('click', (event) => { wait = FIRST_LOOK_MS; step(event.target, 'Looking', lookAtRide); });

  // ---- Ways in and out

  async function openRide(link, pressed) {
    say();
    const opening = () => methods.openRide(link);
    const opened = await (pressed ? step(pressed, 'Opening', opening) : opening());
    if (opened.field === 'busy') return;
    if (opened.field === 'link') { say(refusal(opened)); reach($('#ride-heading')); return; }
    sayIfGone(opened);
    reachRide();
  }

  $('#leave').addEventListener('click', toShops);
  $('#back-to-ride a').addEventListener('click', (event) => {
    const note = $('.slip__found');
    if (!note) return;
    event.preventDefault();
    $('h4', note).focus({ preventScroll: true });
    note.scrollIntoView({ block: 'center' });
  });
  // It promises shops to try, so it closes an open ride. The ride stays in the list of this browser.
  $('.stripe').addEventListener('click', () => { if (ride.now().record) page.leave(); });

  const plan = createPlan($('#plan'), async (asked) => {
    plan.answer.replaceChildren();
    const started = await step(plan.button(), 'Starting', () => methods.startRide(asked));
    if (started.ok) { reach($('h3', $('#work'))); return; }
    if (started.field === 'busy' || plan.refused(started)) return;
    plan.answer.replaceChildren(refusal(started, 'Everything you typed is still here. Start the ride again.'));
  });
  const newPlan = (truck = {}, small = {}, miles = '') => plan.open(
    [{ id: 'truck1', name: '', town: '', truckDays: [], ...truck }, { id: 'small1', name: '', town: '', ...small }], { small1: { truck1: miles } },
  );
  $('#open-plan').addEventListener('click', () => newPlan());
  $('#plan').addEventListener('reset', () => { plan.close(); $('#open-plan').focus(); });

  const fits = asName;

  // A link in the address is kept in this browser and cleared from the address bar, before anything else happens.
  function openAddress() {
    if (!location.hash.startsWith('#ride=')) return false;
    openRide(location.hash);
    if (ride.now().record && ride.now().kept) history.replaceState(null, '', location.pathname + location.search);
    return true;
  }
  window.addEventListener('hashchange', openAddress);

  return {
    render,
    arrive() {
      render(ride.now());
      if (openAddress()) return;
      const last = page.lastOpen();
      if (last) methods.openRide(last).then(sayIfGone);
    },
    planWithNeighbor() {
      const { town, picked } = known();
      if (ride.now().record) page.leave();
      newPlan({ name: fits(picked.name), town: fits(picked.town) }, { town: fits(town.name) }, $('#sum-miles').value);
    },
  };
}
