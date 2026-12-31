// Lets Node load the page's modules straight from public/, before any build. Import this first, then the module.
// The build puts engine/ inside the site; here the engine is still three folders up.
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

const engine = new URL('../../../engine/deal.mjs', import.meta.url).href;
registerHooks({
  resolve: (specifier, context, next) => (specifier === '../engine/deal.mjs' ? { url: engine, shortCircuit: true } : next(specifier, context)),
});

const file = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
export const load = async (path) => file(`../public/data/${path}`);
export const results = file('../../../sim/results.json');
export const obedient = file('../../../tests/obedient.json');
export const readDates = file('../public/data/index.json').read;
