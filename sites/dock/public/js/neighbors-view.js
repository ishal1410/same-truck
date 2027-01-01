// Part 2 on the page: the search, the map, the list, the sum and the letter.
import { MAX_MILES } from '../data/finder.mjs';
import { $, busy, el, handOn, notice, svg } from './dom.js';
import { drawMap } from './map.js';
import { amountIn, QUESTION, sumUp, whereFrom } from './neighbors.js';
import { all, cases, cents, count, dollars, miles as inMiles, people } from './words.js';

const FIRST_ROWS = 7;
const MOST_ROWS = 60;
// The fields of the sum, as the slip names the ones that it still waits for.
const SUM_FIELDS = { cases: 'your cases', orderDollars: 'what your order costs', miles: 'the road miles', feeCents: 'the fee', todayDollars: 'what you pay today' };

/** tab: keeps the search until this tab is closed. -> {render(known), arrive(), openLetter(deal), closeLetter()} */
export function showNeighbors(neighbors, { startRide, tab }) {
  let shown = { picked: null };
  let rows = FIRST_ROWS;
  const place = (town) => `${town.name}, ${neighbors.known().stateNames[town.state]}`;

  // ---- Asking for a town: the search on the truck, and the form for a missing store

  // Under a form: what is wrong, which town of several, or a list that did not load.
  function answer(form, refused, retry) {
    const box = $('.answer', form);
    const input = $('[name=town]', form);
    box.replaceChildren();
    for (const field of form.querySelectorAll('[aria-invalid]')) field.removeAttribute('aria-invalid');
    if (refused.ok) return;
    if (refused.towns) {
      box.append(el('fieldset', { class: 'choices' }, el('legend', { tabindex: -1 }, refused.reason),
        ...refused.towns.map((town) => el('button', {
          type: 'button', class: 'button button--plain', onclick: () => { input.value = place(town); retry({ town: town.name, state: town.state, id: town.id }); },
        }, place(town), el('small', {}, people(town.people)))),
        refused.more ? el('p', {}, `And ${refused.more} more. Add the state.`) : null));
      $('legend', box).focus();
    } else if (refused.field === 'data') {
      const [what, ...then] = refused.reason.split(/(?<=\.) /);
      box.append(notice('stop', what, then.join(' '), el('button', { class: 'button' }, 'Look again')));
    } else {
      const field = form.elements[refused.field] ?? input;
      field.setAttribute('aria-invalid', 'true');
      field.setAttribute('aria-describedby', box.id);
      box.append(el('p', { class: 'field__error', role: 'alert' }, refused.reason));
      field.focus();
    }
  }

  const search = $('#search');
  let looks = 0;
  async function look(asked) {
    looks += 1;
    const turn = looks;
    const button = $('.search__row .button', search);
    const work = () => neighbors.findNeighbors(asked);
    const found = await (button.hasAttribute('aria-busy') ? work() : busy(button, 'Looking', work));
    // Someone has looked again in the meantime.
    if (turn !== looks) return;
    answer(search, found, look);
    if (found.ok) reach($('#neighbors-heading'));
  }
  search.addEventListener('submit', (event) => { event.preventDefault(); look({ town: search.elements.town.value }); });

  const adding = $('#add-form');
  async function add(asked) {
    const added = await busy($('#add-button'), 'Adding', () => neighbors.addStore({ name: adding.elements.name.value, ...asked }));
    answer(adding, added, add);
    if (!added.ok) return;
    adding.reset();
    $('#add').open = false;
    $('#stores :checked').focus();
  }
  adding.addEventListener('submit', (event) => { event.preventDefault(); add({ town: adding.elements.town.value }); });

  function reach(heading) {
    heading.focus({ preventScroll: true });
    heading.closest('section').scrollIntoView();
  }

  // ---- The map and the list

  function drawPlaces({ town, stores, picked }) {
    const board = $('#map');
    const size = Math.round(board.clientWidth);
    if (!size) return;
    const { center, rings, dots, labels } = drawMap({ town, stores: stores.slice(0, MOST_ROWS), picked, size });
    const to = dots.find(({ store }) => store === picked);
    const wire = to && `M${center} ${center}Q${(center + to.x) / 2} ${(center + to.y) / 2 + 16} ${to.x} ${to.y}`;
    board.replaceChildren(svg('svg', {
      viewBox: `0 0 ${size} ${size}`, role: 'img',
      'aria-label': `Map with ${town.name} in the middle and north at the top. The stores are in the list beside it.`,
    },
    ...rings.map(({ r }) => svg('circle', { class: 'map__ring', cx: center, cy: center, r })),
    svg('path', { class: 'map__road', d: `M${center} 0V${size}M0 ${center}H${size}` }),
    ...rings.map(({ miles, y }) => svg('text', { class: 'map__miles', x: center, y }, `${miles} mi`)),
    ...(wire ? [svg('path', { class: 'map__halo', d: wire }), svg('path', { class: 'map__bulbs', d: wire })] : []),
    ...dots.map(({ store, x, y }) => svg('circle', {
      class: store === picked ? 'map__store map__store--picked' : 'map__store', cx: x, cy: y, r: store === picked ? 11 : 7,
      onclick: () => neighbors.pickStore(store),
    }, svg('title', {}, `${store.name}, ${store.town}, ${store.miles} miles`))),
    svg('rect', { class: 'map__home', x: center - 9, y: center - 9, width: 18, height: 18, rx: 3 }),
    ...labels.map(({ text, x, y, picked: isPicked }) => svg('text', { class: isPicked ? 'map__name map__name--picked' : 'map__name', x, y }, text))));
  }

  function listStores({ town, miles, stores, suggestion, picked }) {
    $('#neighbors-heading').textContent = `Near ${place(town)}`;
    $('#ask-stores').textContent = `Which stores near ${place(town)} could take in my order?`;
    $('#near-count').textContent = stores.length
      ? `${count(stores.length)} ${stores.length === 1 ? 'grocery' : 'groceries'} in other towns within ${miles} miles, in a straight line. ${whereFrom(stores, 'You')} None has joined Same Truck.`
      : '';
    $('#map').hidden = $('#list').hidden = !stores.length;
    $('#none').replaceChildren(...(stores.length ? [] : [notice('empty', `The list has no grocery in another town within ${miles} miles.`, 'Some small shops are not on it.',
      miles < MAX_MILES
        ? el('button', { class: 'button', onclick: () => look({ town: town.name, state: town.state, id: town.id, miles: MAX_MILES }) }, `Look within ${MAX_MILES} miles`)
        : null,
      el('button', { class: 'button button--plain', onclick: () => { $('#add').open = true; adding.elements.name.focus(); } }, 'Add a store'))]));
    const listed = stores.slice(0, Math.min(rows, MOST_ROWS));
    for (const store of [suggestion, picked]) if (store && !listed.includes(store)) listed.push(store);
    const takeOff = (store) => el('button', { type: 'button', class: 'button button--plain', 'aria-label': `Take it off: ${store.name}`, onclick: async () => {
      await neighbors.removeStore(store);
      ($('#stores :checked') ?? $('#neighbors-heading')).focus();
    } }, 'Take it off');
    $('#stores').replaceChildren(...listed.map((store) => el('div', {}, el('label', { class: 'store' },
      el('input', { type: 'radio', name: 'store', value: store.number, checked: store === picked, onchange: () => neighbors.pickStore(store) }),
      el('span', { class: 'store__sign' },
        el('b', {}, store.name), el('span', { class: 'store__miles' }, `${store.miles} mi`),
        el('span', { class: 'store__town' }, `${store.town}, ${store.state}`, store.added ? ', added by you' : ''),
        store === suggestion ? el('span', { class: 'store__why' }, el('span', { class: 'tag' }, 'Suggestion'), ' nearest in a bigger town. We do not know if a truck stops there.') : null)), store.added ? takeOff(store) : null)));
    const left = Math.min(stores.length, MOST_ROWS) - rows;
    $('#more').hidden = left <= 0;
    $('#more').textContent = `Show ${left} more`;
    $('#cut').hidden = stores.length <= MOST_ROWS || left > 0;
    $('#cut').textContent = `These are the ${MOST_ROWS} nearest. If yours is not here, add it.`;
  }
  $('#more').addEventListener('click', () => {
    const next = rows;
    rows = MOST_ROWS;
    listStores(neighbors.known());
    $('#stores').children[next].querySelector('input').focus();
  });

  // ---- Would it pay?

  const sum = $('#sum');
  const isTyped = (field) => sum.elements[field].value.trim() !== '';
  const typed = (field) => amountIn(field, sum.elements[field].value);
  const ifTyped = (field) => (isTyped(field) ? typed(field) : undefined);
  const readSum = () => ({
    cases: typed('cases'), orderDollars: ifTyped('orderDollars'), miles: typed('miles'), feeCents: Math.round(typed('feeCents') * 100), todayDollars: ifTyped('todayDollars'),
  });
  const wrong = (field, reason) => {
    const input = sum.elements[field];
    input.toggleAttribute('aria-invalid', false);
    if (reason) input.setAttribute('aria-invalid', 'true');
    $(`#${input.id}-e`).textContent = reason ?? '';
    $(`#${input.id}-e`).hidden = !reason;
  };
  function workOut(event) {
    const worked = neighbors.workOutCost(readSum());
    for (const field of Object.keys(SUM_FIELDS)) {
      // While someone types, only take a complaint away. Complain when they leave the field.
      if (!worked.errors?.[field]) wrong(field);
      else if (event?.type === 'change' && event.target.name === field && isTyped(field)) wrong(field, worked.errors[field]);
    }
    if (!worked.ok) { neighbors.clearCost(); sayWhatIsMissing(); }
    remember();
  }
  sum.addEventListener('input', workOut);
  sum.addEventListener('change', workOut);
  sum.addEventListener('submit', (event) => event.preventDefault());

  // In place of the sum: what it still waits for. While nothing is typed, what the grey example in the fields comes to. It stays an example:
  // the numbers in the form go on into the letter and the ride.
  function sayWhatIsMissing() {
    const { picked } = neighbors.known();
    const asked = readSum();
    const grey = (field) => Number(sum.elements[field].placeholder);
    const example = picked && !['cases', 'orderDollars', 'todayDollars'].some(isTyped) && sumUp({ ...asked, cases: grey('cases'), orderDollars: grey('orderDollars') });
    $('#sum-wait').textContent = example?.ok
      ? `An example: ${cases(example.cases)} for ${dollars(example.orderDollars)} a week. With ${picked.name} that comes to ${cents(example.onTopCents)} a week on top of the goods, ${cents(example.perCaseCents)} a case. Type your own numbers to see yours.`
      : `Type ${all(Object.keys(sumUp(asked).errors ?? {}).map((field) => SUM_FIELDS[field]))}. The sum shows here.`;
  }

  // Yes or no, once it is known what the same goods cost today.
  function verdict({ perCaseCents, orderDollars, onTopCents, todayDollars, saveCents }) {
    const pays = `It pays if the same goods cost you at least ${cents(perCaseCents)} a case more today, with your own driving counted.`;
    if (!todayDollars) return [pays];
    if (saveCents === undefined) return [`${pays} For a yes or no, also type what your order costs.`];
    let answer = 'You would pay the same.';
    if (saveCents > 0) answer = `Yes. You would save ${cents(saveCents)} a week.`;
    if (saveCents < 0) answer = `No. You would lose ${cents(-saveCents)} a week.`;
    return [el('b', {}, answer), ` With the goods it comes to ${cents(orderDollars * 100 + onTopCents)}, and today you pay ${cents(todayDollars * 100)}.`];
  }

  function showSlip(cost) {
    $('#sum-wait').hidden = Boolean(cost);
    $('#sum-slip').hidden = !cost;
    if (!cost) return;
    const line = (label, value, isSum) => el('div', isSum ? { class: 'slip__sum' } : {}, el('dt', {}, label), el('dd', {}, value));
    $('#sum-lines').replaceChildren(
      line(`Fee, ${cases(cost.cases)} at ${cents(cost.feeCents)}`, cents(cost.weeklyFeeCents)),
      line(`Drive, ${inMiles(cost.miles * 2)} there and back`, cents(cost.weeklyDriveCents)),
      line('On top of your goods', cents(cost.onTopCents), true),
      line('For each case', cents(cost.perCaseCents)),
      ...(cost.orderDollars ? [line('Share of your order', `${cost.shareOfOrderPercent}%`)] : []),
    );
    $('#sum-pays').replaceChildren(...verdict(cost));
  }

  // Numbers that an agent worked out also appear in the form, unless someone is typing in it.
  function fillSum(cost) {
    if (sum.contains(document.activeElement)) return;
    const { cases, orderDollars, miles, feeCents, todayDollars } = cost;
    // An agent may leave out what the order costs, now and today. What was typed stays, unless it was typed for another number of cases.
    const isSameOrder = typed('cases') === cases;
    for (const [field, value] of Object.entries({ cases, orderDollars, miles, feeCents: (feeCents / 100).toFixed(2), todayDollars })) {
      if (value === undefined && isSameOrder) continue;
      sum.elements[field].value = value ?? '';
      wrong(field);
    }
  }

  // ---- What to do next

  $('#start-ride').addEventListener('click', () => {
    // The form of the ride takes over the miles as they stand here, and it knows no units.
    const miles = typed('miles');
    if (!Number.isNaN(miles)) sum.elements.miles.value = miles;
    startRide();
  });
  const letterForm = $('#letter-form');
  let written = '';
  function writeLetter(...asked) {
    const { text } = neighbors.letter(...asked);
    if (text === written) return;
    written = text;
    $('#letter-paper').replaceChildren(...text.split('\n\n').map((part) => el('p', { class: part === QUESTION ? 'paper__question' : null }, part)));
    // "Copied" was about another letter.
    $('#letter-pass [role=status]').textContent = '';
  }
  letterForm.addEventListener('input', () => { writeLetter(Object.fromEntries(new FormData(letterForm))); remember(); });
  $('.button', letterForm).addEventListener('click', () => window.print());
  $('#letter-pass').append(handOn(() => neighbors.letter().text, { kind: 'button--plain', failed: () => 'Not copied. Mark the letter and copy it by hand.' }));
  // deal: the one of the slip that leads here, or null for a letter about the search.
  function openLetter(deal) {
    $('#letter').hidden = false;
    $('#letter-paper').classList.add('prints');
    $('#letter-sample').hidden = !deal?.sample;
    $('#letter-back').hidden = !deal;
    letterForm.elements.shop.closest('.field').hidden = Boolean(deal);
    writeLetter(Object.fromEntries(new FormData(letterForm)), deal);
    remember();
  }
  // A letter about a deal goes when that deal does.
  function closeLetter() {
    neighbors.letter({}, null);
    $('#letter').hidden = true;
    $('#letter-paper').classList.remove('prints');
    remember();
  }
  const goToLetter = (deal) => { openLetter(deal); reach($('#letter-heading')); };
  $('#open-letter').addEventListener('click', () => goToLetter(null));
  $('#letter-back').addEventListener('click', () => { const slip = $('#work h3'); slip.focus({ preventScroll: true }); slip.closest('.ride').scrollIntoView(); });

  // ---- What this tab remembers, so that loading the page again loses nothing

  function remember() {
    const { town, miles, added, picked, deal } = neighbors.known();
    const brief = ({ name, state, id }) => ({ town: name, state, id });
    tab.set('search', {
      town: town && { ...brief(town), miles }, added: added.map(({ name, town: its }) => ({ name, ...brief(its) })), picked: picked?.number,
      sum: Object.fromEntries(new FormData(sum)), letter: Object.fromEntries(new FormData(letterForm)), isLetterOpen: !$('#letter').hidden && !deal,
    });
  }
  const refill = (form, values) => { for (const [name, value] of Object.entries(values)) form.elements[name].value = value; };

  async function arrive() {
    const was = tab.get('search');
    const asked = new URLSearchParams(location.search).get('town');
    if (was?.letter) refill(letterForm, was.letter);
    // The form was sent before this script had arrived, so the browser loaded the page again with the town in the address.
    if (asked) {
      history.replaceState(null, '', location.pathname + location.hash);
      search.elements.town.value = asked;
      look({ town: asked });
    } else if (was?.town) {
      const found = await neighbors.findNeighbors(was.town);
      // Someone may have looked for another town in the meantime.
      if (!found.ok || neighbors.known().town.id !== was.town.id) return;
      search.elements.town.value = place(neighbors.known().town);
      for (const store of was.added) await neighbors.addStore(store);
      if (was.picked) neighbors.pickStore({ number: was.picked });
      refill(sum, was.sum);
      workOut();
      if (was.isLetterOpen) openLetter(null);
    }
  }

  // ---- After every change, from the page or from an agent

  function render(known) {
    const { town, stores, picked, roadMilesGuess, cost } = known;
    $('#neighbors').hidden = !town;
    $('#pay').hidden = !town && !cost;
    if (cost !== shown.cost) { if (cost) fillSum(cost); showSlip(cost); }
    if (stores !== shown.stores) {
      rows = FIRST_ROWS;
      if (town) listStores(known);
    }
    const isNewPick = picked !== shown.picked;
    if (town && (isNewPick || stores !== shown.stores)) drawPlaces(known);
    shown = { stores, picked, cost };
    if (isNewPick) {
      if (picked) {
        if (!$(`#stores [value="${picked.number}"]`)) listStores(known);
        $(`#stores [value="${picked.number}"]`).checked = true;
      }
      $('#pay-with').textContent = picked ? `If ${picked.name} in ${picked.town} took in your order.` : '';
      $('#step-call').textContent = picked ? `Call ${picked.name} in ${picked.town}.` : 'Call a neighbor.';
      $('#step-ride').hidden = !picked;
      sum.elements.miles.value = picked ? roadMilesGuess : '';
      workOut();
    } else if (!cost) sayWhatIsMissing();
    if (!$('#letter').hidden) writeLetter();
    if (town) remember();
  }
  new ResizeObserver(() => { if (shown.stores?.length) drawPlaces(neighbors.known()); }).observe($('#map'));
  return { render, arrive, openLetter: goToLetter, closeLetter };
}
