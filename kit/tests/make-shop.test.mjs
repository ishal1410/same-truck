// The kit itself: a stranger's own shop, answers that are wrong, and the sealed numbers that must appear nowhere.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test, { after } from 'node:test';
import { readSettings } from '../make-shop.mjs';

const root = join(import.meta.dirname, '../..');
const temp = mkdtempSync(join(tmpdir(), 'same-truck-kit-'));
after(() => rmSync(temp, { recursive: true, force: true }));

// The example of kit/README.md, so the README stays true.
const EXAMPLE = JSON.parse(readFileSync(join(import.meta.dirname, '../README.md'), 'utf8').match(/```json\n([\s\S]*?)```/)[1]);

function make(name, settings, repository = root) {
  const out = join(temp, name);
  writeFileSync(`${out}.json`, JSON.stringify(settings));
  const said = execFileSync(process.execPath, [join(repository, 'kit/make-shop.mjs'), `${out}.json`, out], { encoding: 'utf8', stdio: 'pipe' });
  const file = (path) => readFileSync(join(out, path), 'utf8');
  return { out, said, file, manifest: JSON.parse(file('agent-manifest.json')) };
}

test('one command makes a finished site for a real shop, with its own address and partners and no sample label', () => {
  const { out, said, file, manifest } = make('real', EXAMPLE);
  const name = manifest.networks[0].name;
  assert.match(said, new RegExp(`https://millers\\.example/${name}`));
  for (const path of ['index.html', 'look/tokens.css', 'look/fonts/karla.woff2', 'runtime/index.js', `${name}.network.json`, 'bridge/action-bridge.html', '_headers', '.well-known/nsdeploy.json']) {
    assert.ok(existsSync(join(out, path)), path);
  }
  const own = readdirSync(out, { recursive: true }).map(String).filter((path) => !/^(runtime|look)\b/.test(path) && /\.(html|js|json|hocon)$/.test(path));
  for (const path of own) assert.doesNotMatch(file(path), /localhost|127\.0\.0\.1|%[A-Z]+%|\{\{|prairie-shops(?!\.workers\.dev)|Hoxie|Plum Hollow/, path);
  assert.doesNotMatch(file('index.html'), /sample|invented/i);
  assert.match(file('js/shop.js'), /"sample": false/);
  assert.ok(file('index.html').includes('<link rel="canonical" href="https://millers.example/">'));

  assert.deepEqual(manifest.allowed_peers, ['https://dry-creek-market.example', 'https://same-truck.prairie-shops.workers.dev']);
  assert.deepEqual(manifest.llm_router, { base_url: 'https://api.otari.ai/api/v1', mock: false, byok_router: 'https://api.otari.ai/api/v1' });
  assert.match(file('_headers'), /frame-src 'self' https:\/\/dry-creek-market\.example https:\/\/same-truck\.prairie-shops\.workers\.dev;/);
  // A visitor may bring any AI provider, also one on their own computer. Only the shop's own scripts run.
  assert.match(file('_headers'), /connect-src 'self' https: http:\/\/localhost:\* http:\/\/127\.0\.0\.1:\*;/);
  assert.match(file('_headers'), /script-src 'self'; worker-src 'self';/);
  // A page in a frame of another site could be clicked on without the visitor knowing. Only the bridge is made for frames.
  assert.match(file('_headers'), /^\/\*\n  Content-Security-Policy: .*frame-ancestors 'none'$/m);
  assert.match(file('_headers'), /^\/bridge\/\*\n  ! Content-Security-Policy\n  Content-Security-Policy: (?!.*frame-ancestors).*script-src 'self';.*$/m);

  const { tools } = JSON.parse(file(`${name}.network.json`));
  // Without a ride window in the chat there is no ride ticket to pass on.
  assert.ok(tools.every(({ allow }) => !allow));
  assert.deepEqual(tools.find((agent) => agent.name === 'neighbor_reader').tools, ['website_get_shop_facts', 'https://dry-creek-market.example/dry_creek_market_counter']);
  assert.ok(!tools.some(({ instructions = '' }) => instructions.includes('ride window for shop')));
});

test('the first screen names the shop\'s AI agent, with one link that leads to it', () => {
  const page = make('front', EXAMPLE).file('index.html');
  const [front] = page.match(/<header class="shop">[\s\S]*?<\/header>/);
  // In the strip at the very top: below the picture it would be off the first screen of a low or a wide window.
  assert.match(front, /<p class="shop__top">\s*<a class="button button--plain" href="#assistant">Ask our AI agent<\/a>\s*<\/p>/);
  assert.equal(front.match(/<a /g).length, 1);
  assert.match(page, /<section id="assistant"/);
  assert.match(make('front of a sample', { ...EXAMPLE, sample: true }).file('index.html'), /<p class="shop__top">\s*<span class="tag">Sample shop<\/span>\s*<a /);
});

test('a shop whose neighbors have no agent yet gets one agent, which asks only the dock', () => {
  const { file, manifest } = make('alone', { ...EXAMPLE, neighbors: EXAMPLE.neighbors.map(({ network, ...neighbor }) => neighbor) });
  const { tools } = JSON.parse(file(`${manifest.networks[0].name}.network.json`));
  assert.ok(!tools.some(({ name }) => name === 'neighbor_reader'));
  assert.deepEqual(tools[0].tools.at(-1), 'https://same-truck.prairie-shops.workers.dev/same_truck');
  assert.doesNotMatch(file('index.html'), /neighbor shops and the dock/);
});

test('house rules reach the page as text, never as markup', () => {
  const { file } = make('marks', { ...EXAMPLE, houseRules: ['<img src=x onerror=alert(1)> & "quotes"', '$& {{NAME}}'] });
  assert.ok(file('index.html').includes('&#60;img src=x onerror=alert(1)&#62; &#38; &#34;quotes&#34;'));
  assert.ok(!file('index.html').includes('<img'));
  assert.ok(file('index.html').includes('<li>$&#38; {{NAME}}</li>'));
});

test('a missing or wrong answer stops with a sentence that names it', () => {
  const wrong = {
    name: '', town: 'A{b}', about: ' ', houseRules: [], address: 'millers', truckDays: ['sunday'], look: 'castle',
    neighbors: [{ name: 'X', town: 'Y', network: 'not an address' }], forecast: { place: 'Winona, Kansas' },
  };
  for (const [field, value] of Object.entries(wrong)) {
    assert.throws(() => readSettings({ ...EXAMPLE, [field]: value }), /^Error: settings: .*("|every)/, field);
  }
  assert.equal(readSettings(EXAMPLE).id, 'millers_corner');
});

test('the page says nothing about a shop that its owner did not write', async () => {
  const { file } = make('silent', EXAMPLE);
  const page = file('index.html');
  // The example gives no truck days for Lone Elm Foods.
  assert.match(page, /<b>Lone Elm Foods<\/b> in Lone Elm, 14 miles away\.<\/li>/);
  assert.doesNotMatch(page, /Shares a truck through/);
  assert.match(page, /Weather for the next pick-up day<\/h2>/);
  assert.throws(() => readSettings({ ...EXAMPLE, truckDays: undefined }), /"truckDays"/);

  const unknown = make('unknown', { ...EXAMPLE, neighbors: EXAMPLE.neighbors.map(({ truckDays, ...neighbor }) => neighbor) });
  assert.match(unknown.file('index.html'), /Weather for the next three days<\/h2>/);
  assert.doesNotMatch(unknown.file('agent-manifest.json') + unknown.file('js/shop.js'), /pick-up day/);
  const { READS, getShopFacts } = await import(pathToFileURL(join(unknown.out, 'js/facts.js')).href);
  assert.doesNotMatch(READS[1].description, /pick-up day/);
  assert.match(getShopFacts().neighbors[0].truck, /not known/i);
});

test('the command works through a link to the repository', () => {
  const link = join(temp, 'link');
  symlinkSync(root, link, 'junction');
  assert.match(make('linked', EXAMPLE, link).said, /Your agent's address/);
});

test('a shop with a new name replaces the old one in the same folder', () => {
  for (const [first, second] of [['Aunt May Store', 'Zed Market'], ['Zed Market', 'Aunt May Store']]) {
    const folder = `renamed ${first}`;
    make(folder, { ...EXAMPLE, name: first });
    const { out, said } = make(folder, { ...EXAMPLE, name: second });
    const id = second.toLowerCase().replaceAll(' ', '_');
    assert.match(said, new RegExp(`${id}_counter`));
    assert.deepEqual(readdirSync(out).filter((name) => name.includes('_counter')), [`${id}_counter.hocon`, `${id}_counter.network.json`]);
  }
});

test('ordinary shop names work', () => {
  const ids = {
    '4 Corners Grocery': 'shop_4_corners_grocery', 'Yahoo! Market': 'yahoo_market', "Joe's: Food & Gas": 'joes_food_gas', 'Joe "Red" Miller': 'joe_red_miller', 'Café Müller': 'cafe_muller',
  };
  for (const [name, id] of Object.entries(ids)) assert.equal(readSettings({ ...EXAMPLE, name }).id, id);
  const { file } = make('marks in a name', { ...EXAMPLE, name: 'Joe "Red" Miller!', neighbors: [{ ...EXAMPLE.neighbors[0], name: '7 Mile "Best" Store: Food' }] });
  const { tools, link_labels: labels, commondefs } = JSON.parse(file('joe_red_miller_counter.network.json'));
  assert.equal(commondefs.replacement_strings.shop_name, 'Joe "Red" Miller!');
  assert.ok(tools.find(({ name }) => name === 'neighbor_reader').instructions.includes('is 7 Mile "Best" Store: Food in Dry Creek.'));
  assert.equal(labels[EXAMPLE.neighbors[0].network], '7 Mile "Best" Store: Food');
});

test('the command stops with one sentence, and no list of program lines, when an answer cannot work', () => {
  const [near] = EXAMPLE.neighbors;
  const wrong = [
    [/"address".*https/, { address: 'http://millers.example' }], [/"network".*Dry Creek/, { neighbors: [{ ...near, network: near.network.replace('https', 'http') }] }],
    [/"network".*Dry Creek/, { neighbors: [{ ...near, network: 'https://dry-creek-market.example/' }] }], [/"network".*Dry Creek/, { neighbors: [{ ...near, network: `${near.network}/` }] }],
    [/dry_creek_market_counter/, { neighbors: [near, { ...near, name: 'Other', network: 'https://other.example/dry_creek_market_counter' }] }],
    [/"miles"/, { neighbors: [{ ...near, miles: '22' }] }], [/"ai"/, { ai: { address: 'https://proxy.example/v1' } }], [/"dock"/, { dock: 'same-truck.example' }],
    [/"timeZone"/, { forecast: { ...EXAMPLE.forecast, timeZone: 'Central' } }], [/minus sign/, { forecast: { ...EXAMPLE.forecast, longitude: 101.2446 } }],
    [/"latitude"/, { forecast: { ...EXAMPLE.forecast, latitude: 390 } }],
  ];
  const run = (text) => {
    writeFileSync(join(temp, 'wrong.json'), text);
    return spawnSync(process.execPath, [join(root, 'kit/make-shop.mjs'), join(temp, 'wrong.json'), join(temp, 'wrong')], { encoding: 'utf8' });
  };
  for (const [sentence, change] of wrong) {
    const text = JSON.stringify({ ...EXAMPLE, ...change });
    assert.throws(() => readSettings(JSON.parse(text)), sentence, text);
  }
  for (const text of [JSON.stringify({ ...EXAMPLE, ...wrong[0][1] }), '{ "name": ']) {
    const { status, stderr } = run(text);
    assert.equal(status, 1);
    assert.match(stderr, /^settings: .*\n$/);
  }
  assert.equal(run(`\uFEFF${JSON.stringify(EXAMPLE)}`).status, 0);
});

// The dock keeps these numbers in a file that git ignores. Without that file there is nothing to compare with.
const sealed = join(root, 'sites/dock/sample-limits.local.json');
test('no sealed number of any shop is in a settings file, a page or a network', { skip: !existsSync(sealed) }, () => {
  const spellings = (field, value) => (field.endsWith('Cents')
    ? [String(value), (value / 100).toFixed(2), String(value / 100), (value / 100).toLocaleString('en-US')] : [String(value)]);
  for (const [shop, limits] of Object.entries(JSON.parse(readFileSync(sealed, 'utf8')))) {
    const numbers = new Set(Object.entries(limits).filter(([, value]) => typeof value === 'number').flatMap(([field, value]) => spellings(field, value)));
    const built = join(root, 'dist/local', shop);
    const files = [join(root, 'kit/shops', `${shop}.json`), ...['index.html', 'js/shop.js', 'agent-manifest.json', `${shop}_counter.hocon`, `${shop}_counter.network.json`].map((file) => join(built, file))];
    for (const file of files) {
      // Drawings, addresses, colors and entities hold numbers that say nothing about a shop.
      const words = readFileSync(file, 'utf8').replace(/<svg[\s\S]*?<\/svg>|<link[^>]*>|&#\d+;|#[0-9a-f]{6}\b|https?:[^"\s]+/g, ' ');
      const found = (words.match(/\d[\d,.]*\d|\d/g) ?? []).filter((number) => numbers.has(number));
      // Not the numbers themselves: a test's output can end up in a log.
      assert.equal(found.length, 0, `${file} holds ${found.length} number(s) that ${shop} has sealed`);
    }
  }
});
