// Puts the forecast on the page, and the sample questions into the chat. The rest of the page needs no script.
import { getForecast } from './facts.js';

const status = document.querySelector('#forecast-status');
const list = document.querySelector('#forecast-days');
const failed = document.querySelector('#forecast-failed');
const again = document.querySelector('#forecast-again');

function dayCard({ day, truckStopsAt, forecast, high, wind, chanceOfRainOrSnow }) {
  const card = document.createElement('li');
  const add = (tag, className, text) => { const part = document.createElement(tag); part.className = className; part.textContent = text; card.append(part); };
  add('h3', 'day__name', day);
  if (truckStopsAt.length) add('p', 'day__truck', `Truck at ${truckStopsAt.join(' and ')}`);
  add('p', 'day__sky', `${forecast}, high ${high}`);
  add('p', 'day__more', `Wind ${wind}. Chance of rain or snow: ${chanceOfRainOrSnow}.`);
  return card;
}

async function showForecast() {
  status.textContent = 'Asking the National Weather Service.';
  const forecast = await getForecast();
  list.replaceChildren(...(forecast.days ?? []).map(dayCard));
  status.textContent = forecast.ok ? `Updated ${forecast.updated}. A forecast only: it does not say whether a road is safe.` : '';
  failed.hidden = forecast.ok;
}

// The button stays while it works, so a visitor with a keyboard does not lose their place.
again.addEventListener('click', async () => {
  if (again.getAttribute('aria-busy')) return;
  again.setAttribute('aria-busy', 'true');
  again.textContent = 'Asking';
  await showForecast();
  again.removeAttribute('aria-busy');
  again.textContent = 'Ask again';
  if (failed.hidden) status.focus();
});
showForecast();

// A pressed question is sent. site.js shows the questions once the chat is there. While the agents still work on another one, it waits in the box.
document.querySelector('#questions').addEventListener('click', ({ target }) => {
  const question = target.closest('button');
  if (!question) return;
  const box = document.querySelector('#ns-input');
  box.value = question.textContent;
  box.dispatchEvent(new Event('input', { bubbles: true }));
  box.focus();
  if (!document.querySelector('.ns-send-steering')) document.querySelector('#ns-send').click();
});
