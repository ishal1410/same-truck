// Starts the page. App.page is the one page object: buttons and agents call the same methods (docs/PAGES.md, section 2).
import { $, el, notice } from './dom.js';
import { evidenceFrom, footerDates, safetyFrom, windowsFrom } from './evidence.js';
import { createNeighbors } from './neighbors.js';
import { showNeighbors } from './neighbors-view.js';
import { createKeep, createRide } from './ride.js';
import { showRide } from './ride-view.js';

const load = async (path) => {
  const reply = await fetch(new URL(`../data/${path}`, import.meta.url));
  if (!reply.ok) throw new Error(`${path}: ${reply.status}`);
  return reply.json();
};

const fillSlots = (values) => {
  for (const [name, value] of Object.entries(values)) {
    for (const slot of document.querySelectorAll(`[data-from="${name}"]`)) slot.textContent = value;
  }
};

async function showEvidence() {
  const missing = $('#no-results');
  try {
    const [results, obedient] = await Promise.all(['results.json', 'obedient.json'].map(load));
    fillSlots({ ...evidenceFrom(results), ...safetyFrom(obedient) });
    $('#windows').replaceChildren(...Object.entries(windowsFrom(results)).flatMap(([ending, many]) => Array.from({ length: many }, () => el('i', { class: `pane pane--${ending}` }))));
    for (const part of document.querySelectorAll('[data-needs=results]')) part.hidden = false;
    missing.replaceChildren();
  } catch {
    missing.replaceChildren(notice('stop', 'The test results did not load.', 'Check your connection, then load them again.',
      el('button', { class: 'button', onclick: showEvidence }, 'Load them again')));
  }
}

async function showDates() {
  try {
    fillSlots(footerDates((await load('index.json')).read));
    for (const part of document.querySelectorAll('[data-needs=dates]')) part.hidden = false;
  } catch { /* The sources stand without their dates. */ }
}

export class App {
  static page;

  static start() {
    let render = () => {};
    const { known, clearCost, ...neighborMethods } = createNeighbors({ load, changed: (now) => render(now) });
    let renderRide = () => {};
    const ride = createRide({
      fetch: (...asked) => fetch(...asked),
      keep: createKeep(() => localStorage, 'same-truck.rides'),
      drafts: createKeep(() => sessionStorage, 'same-truck.typed'),
      address: location.origin + location.pathname,
      cost: () => known().cost,
      changed(now) {
        renderRide(now);
        const { deal } = known();
        if (deal && !(now.status === 'agreed' && now.record.id === deal.ride)) neighborsView.closeLetter();
      },
    });
    const rideView = showRide(ride, { known, openLetter: (deal) => neighborsView.openLetter(deal) });
    renderRide = rideView.render;
    const neighborsView = showNeighbors({ known, clearCost, ...neighborMethods }, { startRide: rideView.planWithNeighbor, tab: createKeep(() => sessionStorage, 'same-truck.search') });
    render = neighborsView.render;
    App.page = { ...neighborMethods, ...ride.methods };
    rideView.arrive();
    neighborsView.arrive();
    showEvidence();
    showDates();
  }
}

App.start();
