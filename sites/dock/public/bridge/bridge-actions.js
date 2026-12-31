// What the dock shares with other sites (docs/PAGES.md, section 4). The kit's bridge loads this in a hidden frame or in a window of
// its own, where there is no page.
import { createNeighbors } from '../js/neighbors.js';
import { SAMPLE_SHOPS } from '../js/sample.js';
import { sharedReads } from '../js/shared-reads.js';
import { MY_RIDE, RIDE_WINDOW } from './ride-window.js';

const load = async (path) => {
  const reply = await fetch(new URL(`../data/${path}`, import.meta.url));
  if (!reply.ok) throw new Error(`${path}: ${reply.status}`);
  return reply.json();
};

export function registerActions(actions) {
  const share = (action, callerOrigins) => actions.register({ ...action, availability: 'bridge', callerOrigins });
  for (const read of sharedReads(createNeighbors({ load }))) share(read, ['*']);
  for (const action of [MY_RIDE, RIDE_WINDOW]) share(action, SAMPLE_SHOPS.map(({ site }) => site));
}
