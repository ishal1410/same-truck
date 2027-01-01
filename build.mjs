// Builds the sites into dist/<local|live>/<site>.
// Usage: node build.mjs [local|live] [dock|plum|tansy|bell|cottonwood ...]
// A site's own files may use %DOCK%, %PLUM%, %TANSY%, %BELL%, %COTTONWOOD% and %AI% for addresses, and %MODEL%.
// %RECALLS% is a site of another team that the dock's agent asks about food recalls, %RECALLHOST% the same without its folder.
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fillIn, finishSite } from './kit/finish.mjs';
import { makeShop } from './kit/make-shop.mjs';

const root = import.meta.dirname;
const at = (...parts) => join(root, ...parts);
const SHOPS = ['plum', 'tansy', 'bell', 'cottonwood'];

const [where = 'local', ...only] = process.argv.slice(2);
const config = JSON.parse(readFileSync(at('sites.config.json'), 'utf8'));
const addresses = config[where];
if (!addresses || typeof addresses !== 'object') throw new Error(`no addresses for "${where}" in sites.config.json`);

const values = { ...addresses, model: config.model, recalls: config.recalls, recallhost: new URL(config.recalls).origin };

for (const site of only.length ? only : ['dock', ...SHOPS]) {
  if (site !== 'dock' && !SHOPS.includes(site)) throw new Error(`there is no site called "${site}"`);
  const out = at('dist', where, site);
  rmSync(out, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  mkdirSync(out, { recursive: true });
  if (site === 'dock') {
    cpSync(at('sites/dock/public'), out, { recursive: true });
    cpSync(at('engine/deal.mjs'), join(out, 'engine/deal.mjs'));
    cpSync(at('sim/results.json'), join(out, 'data/results.json'));
    cpSync(at('tests/obedient.json'), join(out, 'data/obedient.json'));
  } else {
    makeShop(JSON.parse(fillIn(readFileSync(at('kit/shops', `${site}.json`), 'utf8'), values)), out);
  }
  const partners = ['dock', ...SHOPS].filter((name) => name !== site).map((name) => addresses[name]);
  if (site === 'dock') partners.push(values.recallhost);
  finishSite(out, { values, partners, live: where === 'live' });
}
