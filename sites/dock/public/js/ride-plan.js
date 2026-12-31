// The form for a ride with real shops: who is in it, their truck days and the road miles between them.
import { MOST } from '../engine/deal.mjs';
import { el } from './dom.js';
import { DAYS } from './words.js';

const KINDS = {
  truck: { heading: 'Where the truck stops', add: 'Add a truck stop', most: MOST.hosts },
  small: { heading: 'Small shops', add: 'Add a small shop', most: MOST.riders },
};
const kindOf = ({ truckDays }) => (truckDays ? 'truck' : 'small');

/** start(plan) is called when the form is sent. -> {open(shops, miles), close(), refused({field, reason, errors})} */
export function createPlan(form, start) {
  let shops = [];
  let miles = {};
  let me = 'small1';
  const answer = el('div', { class: 'plan__answer' });
  const box = (name, label, value, onInput, { after, ...more } = {}) => {
    const id = `plan-${name.replaceAll('.', '-')}`;
    return el('div', { class: 'field' }, el('label', { for: id }, label),
      el('div', { class: 'field__box' }, el('input', { id, name, value, autocomplete: 'off', 'aria-describedby': `${id}-e`, oninput: (event) => { onInput(event.target.value); mend(name); }, ...more }), after ? el('span', {}, after) : null),
      el('p', { class: 'field__error', id: `${id}-e`, hidden: true }));
  };
  const sign = (type, name, label, checked, onchange, described) => el('label', {}, el('input', { type, name, checked, onchange, 'aria-describedby': described }), el('span', {}, label));
  const milesLabel = (truck) => `Road miles to ${truck.name.trim() || 'the truck stop'}, one way`;

  function block(shop) {
    const kind = kindOf(shop);
    const alone = shops.filter((other) => kindOf(other) === kind).length === 1;
    const trucks = shops.filter(({ truckDays }) => truckDays);
    return el('div', { class: 'plan__shop', 'data-truck': shop.truckDays ? '' : null },
      box(`${shop.id}.name`, 'Name of the shop', shop.name, (value) => {
        shop.name = value;
        for (const label of form.querySelectorAll(`[data-to="${shop.id}"] label`)) label.textContent = milesLabel(shop);
      }, { maxlength: 60 }),
      box(`${shop.id}.town`, 'Its town', shop.town, (value) => { shop.town = value; }, { maxlength: 60 }),
      shop.truckDays
        ? el('fieldset', { class: 'picks' }, el('legend', {}, 'Truck days'), el('p', { class: 'field__hint' }, 'Ask the shop first. Nobody can change them later in this ride.'),
          el('div', {}, ...Object.entries(DAYS).map(([day, name]) => sign('checkbox', `${shop.id}.truckDays`, name.slice(0, 3), shop.truckDays.includes(day), (event) => {
            shop.truckDays = event.target.checked ? [...shop.truckDays, day] : shop.truckDays.filter((other) => other !== day);
            mend(`${shop.id}.truckDays`);
          }, `plan-${shop.id}-truckDays-e`))),
          el('p', { class: 'field__error', id: `plan-${shop.id}-truckDays-e`, hidden: true }))
        : null,
      ...(shop.truckDays ? [] : trucks.map((truck) => {
        const field = box(`${shop.id}.miles.${truck.id}`, milesLabel(truck), miles[shop.id]?.[truck.id] ?? '', (value) => { (miles[shop.id] ??= {})[truck.id] = value; }, { after: 'miles', inputmode: 'decimal' });
        field.dataset.to = truck.id;
        return field;
      })),
      el('div', { class: 'plan__foot picks' },
        sign('radio', 'me', 'This is my shop', me === shop.id, () => { me = shop.id; }),
        alone ? null : el('button', {
          type: 'button', class: 'button button--plain', 'aria-label': `Remove ${shop.name || 'this shop'}`,
          onclick: () => {
            shops = shops.filter((other) => other !== shop);
            if (me === shop.id) me = shops.find((other) => !other.truckDays).id;
            draw();
            form.querySelector(`[data-add=${kind}]`).focus();
          },
        }, 'Remove')));
  }

  function add(kind) {
    const id = Array.from({ length: KINDS[kind].most }, (_, i) => `${kind}${i + 1}`).find((free) => !shops.some((shop) => shop.id === free));
    shops.push({ id, name: '', town: '', ...(kind === 'truck' && { truckDays: [] }) });
    draw();
    form.elements[`${id}.name`].focus();
  }

  function draw() {
    answer.replaceChildren();
    form.replaceChildren(
      el('h3', { tabindex: -1 }, 'Who shares this order?'),
      el('p', {}, 'This site keeps what you type here for at most 74 days. Everyone with a link to this ride can read it.'),
      ...Object.entries(KINDS).map(([kind, { heading, add: more, most }]) => {
        const own = shops.filter((shop) => kindOf(shop) === kind);
        return el('fieldset', { class: 'plan__side' }, el('legend', {}, heading), el('div', { class: 'plan__shops' }, ...own.map(block)),
          own.length < most ? el('button', { type: 'button', class: 'button button--plain', 'data-add': kind, onclick: () => add(kind) }, more) : null);
      }),
      answer, el('div', { class: 'plan__acts' }, el('button', { class: 'button' }, 'Start the ride'), el('button', { type: 'reset', class: 'button button--plain' }, 'Not now')),
    );
  }

  // The form takes the place of what leads to it.
  function show(open) {
    form.hidden = !open;
    form.previousElementSibling.hidden = open;
  }

  function mend(name) {
    const error = form.querySelector(`#plan-${name.replaceAll('.', '-')}-e`);
    error.hidden = true;
    for (const input of form.querySelectorAll(`[name="${name}"]`)) input.removeAttribute('aria-invalid');
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    for (const shown of form.querySelectorAll('[aria-invalid]')) mend(shown.name);
    const inMiles = (typed) => { const number = String(typed ?? '').replace(/\s*(?:miles?|mi\.?)\s*$/i, '').trim(); return number ? Number(number) : NaN; };
    const trucks = shops.filter(({ truckDays }) => truckDays);
    start({
      kind: 'real', me, shops,
      miles: Object.fromEntries(shops.filter(({ truckDays }) => !truckDays).map(({ id }) => [id, Object.fromEntries(trucks.map((truck) => [truck.id, inMiles(miles[id]?.[truck.id])]))])),
    });
  });

  return {
    answer,
    button: () => form.querySelector('.plan__acts .button'),
    open(given, givenMiles) {
      shops = given;
      miles = givenMiles;
      me = 'small1';
      show(true);
      draw();
      form.elements['small1.name'].focus({ preventScroll: true });
      form.scrollIntoView();
    },
    close: () => show(false),
    refused({ errors = {} }) {
      const inputs = Object.entries(errors).map(([field, reason]) => {
        const error = form.querySelector(`#plan-${field.replaceAll('.', '-')}-e`);
        error.textContent = reason;
        error.hidden = false;
        const input = form.elements[field];
        const first = input[0] ?? input;
        first.setAttribute('aria-invalid', 'true');
        return first;
      });
      inputs[0]?.focus();
      return inputs.length > 0;
    },
  };
}
