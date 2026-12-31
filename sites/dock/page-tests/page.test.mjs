// Builds the dock, runs its real server on port 8800 and walks through the page in a headless Chrome. Leaves pictures in shots/.
// node --test sites/dock/page-tests/page.test.mjs
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { open } from '../../../design/work/cdp.mjs';
import { audit, tabStops } from './audit.mjs';
import { DOCK, startDock } from './dock.mjs';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const outside = [];
const errors = [];
let stop;
let b;

before(async () => {
  mkdirSync(at('shots'), { recursive: true });
  stop = await startDock();
  b = await open();
  b.on((m) => {
    if (m.method === 'Network.requestWillBeSent' && !/^(data|blob|about):/.test(m.params.request.url) && !m.params.request.url.startsWith(DOCK)) outside.push(m.params.request.url);
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(JSON.stringify(m.params.args));
    if (m.method === 'Log.entryAdded' && m.params.entry.source === 'security') errors.push(m.params.entry.text);
  });
  await b.send('Log.enable');
  await b.media([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
});
after(async () => {
  await b?.close();
  await stop?.();
});

const run = (code) => b.eval(`(async () => { const $ = (s) => document.querySelector(s); ${code} })()`);
const until = async (condition) => {
  for (let i = 0; i < 80; i++) { if (await run(`return !!(${condition})`)) return; await b.sleep(50); }
  assert.fail(`never came true: ${condition}`);
};
const visit = async (width = 1280, height = 800) => {
  await b.size(width, height);
  // Every visit is a new visitor's: the page remembers a search for as long as its tab is open.
  await b.eval("location.protocol === 'http:' && sessionStorage.clear()");
  await b.go(`${DOCK}/`);
  await until("$('[data-from=weeks]').textContent");
};
const search = (town) => run(`$('#town').value = ${JSON.stringify(town)}; $('#search .button').click();`);
const type = (id, value) => run(`const i = $('#${id}'); i.focus(); i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true }));`);
const text = (selector) => run(`return $('${selector}').innerText`);
const shot = async (name, selector) => {
  const box = await run(`const r = $('${selector}').getBoundingClientRect(); return { x: 0, y: r.top + scrollY, width: innerWidth, height: r.height }`);
  writeFileSync(at(`shots/${name}.png`), await b.shot(box, true));
};

test('selden, all the way to the letter', async () => {
  await visit();
  assert.equal(await run("return $('#neighbors').hidden && $('#pay').hidden && $('#letter').hidden"), true);
  await search('Selden, Kansas');
  await until("!$('#neighbors').hidden");
  assert.match(await text('#neighbors-heading'), /Near Selden, Kansas/);
  assert.match(await text('#stores'), /Jamboree Foods\s+14\.4 mi\s+Hoxie, KS\s+Suggestion/);
  assert.equal(await run("return document.activeElement.id"), 'neighbors-heading');
  assert.equal(await run("return $('#sum-miles').value"), '20');
  assert.match(await text('#pay'), /What you type here stays in this browser unless you start a ride\./);
  assert.match(await text('#pay'), /Type your cases\. The sum shows here\./);
  await type('sum-cases', '14');
  assert.match(await text('#sum-slip'), /On top of your goods\s+\$48\.10\s+For each case\s+\$3\.44/, 'the cases are enough');
  assert.doesNotMatch(await text('#sum-slip'), /Share of your order|NaN|undefined/);
  await type('sum-order', '$1,420');
  assert.match(await text('#sum-slip'), /Share of your order\s+3\.4%/);
  await type('sum-miles', '21');
  assert.match(await text('#sum-slip'), /On top of your goods\s+\$49\.63/);
  await type('sum-cases', '0');
  assert.match(await text('#sum'), /Enter a whole number of cases, 1 to 400/);
  assert.equal(await run("return $('#sum-slip').hidden"), true);
  await type('sum-cases', '14');
  assert.equal(await run("return $('#sum-cases-e').hidden"), true);
  await run("$('#open-letter').click()");
  await type('letter-shop', '<img src=x onerror=alert(1)>');
  assert.match(await text('#letter-paper'), /From: <img src=x onerror=alert\(1\)>, Selden, Kansas/);
  assert.match(await text('#letter-paper'), /14 cases a week, about \$1,420 at wholesale/);
});

test('numbers taken back leave the sum, the letter and the next ride; every wrong one is named', async () => {
  await type('sum-cases', '0');
  await type('sum-order', 'abc');
  await type('sum-miles', '-4');
  assert.match(await text('#sum'), /Enter a whole number of cases, 1 to 400\.[\s\S]*Enter dollars, like 420\.[\s\S]*Enter road miles one way, like 21\./);
  assert.match(await text('#letter-paper'), /about ____ cases a week, about ____ at wholesale/);
  await type('sum-cases', '14');
  await type('sum-order', '$1,420');
  await type('sum-miles', '21');
  assert.equal(await run("return !!$('#sum .field__error:not([hidden])')"), false);
  assert.match(await text('#letter-paper'), /about 14 cases a week, about \$1,420 at wholesale/);
});

test('Enter in the letter form does not print a half-filled letter; the button prints', async () => {
  await run("window.printed = 0; window.print = () => { window.printed += 1; }; $('#letter-shop').focus()");
  for (const type of ['keyDown', 'keyUp']) await b.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', text: type === 'keyDown' ? '\r' : undefined, windowsVirtualKeyCode: 13 });
  assert.equal(await run('return window.printed'), 0);
  await run("$('#letter-form .button').click()");
  assert.equal(await run('return window.printed'), 1);
});

test('the letter can be copied whole, for a phone without a printer', async () => {
  await run("Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (words) => { window.copied = words; } } }); [...document.querySelectorAll('#letter button')].find((e) => e.textContent === 'Copy').click()");
  await until('window.copied');
  const copied = await run('return window.copied');
  assert.match(copied, /^\w+ \d+, \d{4}\n\nTo: _+\nFrom: .+, Selden, Kansas\n\nMay two stores share one order\?\n\n[\s\S]+Source: North Dakota State University/);
  await until("$('#letter [role=status]').textContent === 'Copied'");
  assert.equal(await run("return [...document.querySelectorAll('#letter button')].some((e) => e.checkVisibility() && e.textContent === 'Back to your deal')"), false, 'no deal led here');
});

test('the letter prints on one page, and nothing else prints', async () => {
  await type('letter-shop', 'A shop with a very long name, eighty letters long, to see if one page still holds');
  await type('letter-owner', 'Somebody with a long name');
  for (const [name, paperWidth, paperHeight] of [['letter', 8.5, 11], ['a4', 8.27, 11.69]]) {
    const { data } = await b.send('Page.printToPDF', { paperWidth, paperHeight, preferCSSPageSize: false });
    const pdf = Buffer.from(data, 'base64');
    if (name === 'letter') writeFileSync(at('shots/letter.pdf'), pdf);
    assert.equal(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g).length, 1, name);
  }
});

test('loading the page again keeps the search, the added store, the sum and the letter', async () => {
  await run("$('#add').open = true");
  await type('add-name', 'Far Foods');
  await type('add-town', 'Goodland, Kansas');
  await run("$('#add-button').click()");
  await until("$('#stores').innerText.includes('Far Foods')");
  await run("$('#stores input[value=\"2\"]').click()");
  await type('sum-miles', '33');
  const all = "return JSON.stringify([$('#neighbors-heading').textContent, $('#near-count').textContent, $('#stores').innerText, $('#stores :checked').value, $('#sum-lines').innerText, $('#letter-paper').innerText, $('#letter-shop').value])";
  const before = await run(all);
  assert.match(before, /Far Foods/);
  assert.match(before, /in a straight line\. You added 1 of these\. The rest are from a public list of real stores\. None has joined Same Truck\./);
  await b.go(`${DOCK}/`);
  await until("!$('#letter').hidden");
  assert.equal(await run(all), before);
  assert.equal(await run('return scrollY'), 0, 'the page does not jump');
  for (const width of [1280, 720, 360]) {
    await b.size(width, 800);
    await b.sleep(80);
    assert.deepEqual(await b.eval(`(${audit})()`), [], `with an added store at ${width}`);
    await shot(`added-store-${width}`, '#neighbors');
  }
  await run("[...document.querySelectorAll('#stores button')].find((e) => e.textContent === 'Take it off').click()");
  await until("!$('#stores').innerText.includes('Far Foods')");
  assert.match(await text('#near-count'), /These are real stores from a public list\. None has joined/);
  assert.equal(await run("return document.activeElement === $('#stores :checked')"), true);
});

test('a search sent before the scripts have arrived is answered once they have', async () => {
  await visit();
  await b.go(`${DOCK}/?town=Selden%2C+Kansas`);
  await until("!$('#neighbors').hidden");
  assert.match(await text('#neighbors-heading'), /Near Selden, Kansas/);
  assert.equal(await run("return $('#town').value + location.search"), 'Selden, Kansas');
  assert.equal(await run("return document.activeElement.id"), 'neighbors-heading');
});

test('the first screen leads to the assistant and to the ride, each with its heading in sight', async () => {
  for (const width of [1280, 720, 360]) {
    for (const [link, heading] of [['.how a', '#assistant-heading'], ['.stripe', '#ride-heading']]) {
      await visit(width);
      await run(`$('${link}').click()`);
      await b.sleep(100);
      const top = await run(`return $('${heading}').getBoundingClientRect().top`);
      assert.ok(top >= 0 && top < 200, `${heading} at ${width}: ${top}`);
    }
  }
});

test('the long table is folded, and one sentence says what it shows', async () => {
  await visit();
  assert.equal(await run("return $('.leak table').checkVisibility()"), false);
  assert.match(await text('.leak'), /^What one result gives away\s+After one result, a shop that already knows every other limit finds your lowest fee in \d+% of the weeks\. If the fee were halfway between the two limits, it would find it in \d+%\. So seal only if you know the other shops\.\s+See the whole table/);
  await run("$('.leak summary').click()");
  assert.equal(await run("return $('.leak table').checkVisibility()"), true);
});

test('the page says who runs it', async () => {
  assert.match(await text('footer'), /Same Truck is one person's entry in the Open Agentic Web Challenge, not a company and not a wholesaler\./);
  assert.match(await text('#sample'), /This site, the dock, looks for a deal that everyone in it accepts/);
});

test('a town that is not found', async () => {
  await visit();
  await search('Seldn');
  await until("$('#search .field__error')");
  assert.equal(await text('#search .field__error'), 'No town called Seldn. Check the spelling, or add the state.');
  assert.equal(await run("return document.activeElement.id + $('#town').getAttribute('aria-invalid')"), 'towntrue');
});

test('several towns with one name', async () => {
  await visit();
  await search('Selden');
  await until("$('#search .choices')");
  assert.match(await text('#search .choices'), /Which Selden\?\s+Selden, Kansas\s+185 people\s+Selden, New York\s+No count/);
  await run("$('#search .choices button').click()");
  await until("!$('#neighbors').hidden");
  assert.equal(await run("return $('#town').value + !!$('.choices')"), 'Selden, Kansasfalse');
});

test('a town with no store near it: look farther, or add one', async () => {
  await visit();
  await search('Tonopah, Nevada');
  await until("$('#none .notice')");
  assert.match(await text('#none'), /The list has no grocery in another town within 40 miles\./);
  assert.equal(await run("return $('#map').hidden && $('#list').hidden && $('#start-ride').hidden"), true);
  assert.match(await text('#sum-wait'), /^Type your cases and the road miles\. The sum shows here\.$/);
  await run("$('#none .button--plain').click()");
  assert.equal(await run("return document.activeElement.id"), 'add-name');
  await type('add-name', 'Desert <b>Store</b>');
  await type('add-town', 'Goldfield, Nevada');
  await run("$('#add-button').click()");
  await until("$('#stores .store')");
  assert.match(await text('#stores'), /Desert <b>Store<\/b>/);
  await visit();
  await search('Tonopah, Nevada');
  await until("$('#none .notice')");
  await run("$('#none .button').click()");
  await until("$('#stores .store')");
});

test('data files that do not load each get a plain answer and a way to try again', async () => {
  await b.send('Fetch.enable', { patterns: [{ urlPattern: '*/data/stores/*' }, { urlPattern: '*/data/results.json' }, { urlPattern: '*/data/obedient.json' }] });
  const block = (m) => { if (m.method === 'Fetch.requestPaused') b.send('Fetch.failRequest', { requestId: m.params.requestId, errorReason: 'Failed' }).catch(() => {}); };
  b.on(block);
  await b.size(1280, 800);
  await b.go(`${DOCK}/`);
  await until("$('#no-results .notice')");
  assert.match(await text('#no-results'), /The test results did not load\./);
  assert.equal(await run("return [...document.querySelectorAll('[data-needs=results]')].every((e) => e.hidden)"), true);
  await search('Selden, Kansas');
  await until("$('#search .notice--stop')");
  assert.match(await text('#search .notice'), /The store list did not load\.\s*Check your connection, then look again\./);
  await run('scrollTo(0, 0)');
  assert.deepEqual(await b.eval(`(${audit})()`), []);
  await shot('failed-1280', '.first');
  await b.send('Fetch.disable');
  await run("$('#search .notice .button').click()");
  await until("!$('#neighbors').hidden");
  await run("$('#no-results .button').click()");
  await until("!$('.weeks').hidden");
  assert.match(await text('[aria-labelledby=safe-heading]'), /How it is kept safe[\s\S]*obeys every one[\s\S]*\b0\b[\s\S]*What it cannot stop/);
});

test('an agent and the buttons share one page object', async () => {
  await visit();
  const { App, fine } = await run(`
    const { App } = await import('/js/app.js');
    const found = await App.page.findNeighbors({ town: 'Hoople, North Dakota' });
    App.page.workOutCost({ cases: 24, orderDollars: 840, miles: 15.5, feeCents: 150 });
    return { App: Object.keys(App.page), fine: found.ok };`);
  assert.equal(fine, true);
  for (const method of ['findNeighbors', 'workOutCost', 'letter', 'startRide']) assert.ok(App.includes(method), method);
  assert.ok(!App.includes('known'));
  assert.match(await text('#neighbors-heading'), /Hoople/);
  assert.equal(await run("return $('#sum-cases').value + ' ' + $('#sum-miles').value + ' ' + $('#sum-fee').value"), '24 15.5 1.50');
  assert.match(await text('#sum-slip'), /\$59\.7[12]/);
  await run("const { App } = await import('/js/app.js'); App.page.workOutCost({ cases: 24, miles: 15.5, feeCents: 200 });");
  assert.equal(await run("return $('#sum-order').value + ' ' + $('#sum-fee').value"), '840 2.00', 'a sum without the order value leaves the typed one alone');
});

test('every width: readable, reachable by keyboard, nothing cut off; pictures', async () => {
  for (const width of [1280, 390, 360, 768]) {
    await visit(width, width < 500 ? 844 : 800);
    await search('Hoople, North Dakota');
    await until("!$('#neighbors').hidden");
    await type('sum-cases', '14');
    await type('sum-order', '420');
    await run("$('#open-letter').click(); document.activeElement.blur(); scrollTo(0, 0)");
    assert.deepEqual(await b.eval(`(${audit})()`), [], `at ${width}`);
    if (width === 1280 || width === 390) {
      for (const [name, selector] of Object.entries({ first: '.first', neighbors: '#neighbors', pay: '#pay', letter: '#letter', why: '#why', safe: '[aria-labelledby=safe-heading]', weeks: '[aria-labelledby=weeks-heading]', not: '[aria-labelledby=not-heading]', assistant: '#assistant', footer: 'footer' })) await shot(`${name}-${width}`, selector);
      const { stops, noRing } = await tabStops(b);
      assert.ok(stops > 25, `${stops} stops`);
      assert.deepEqual(noRing, []);
    }
  }
});

test('pictures of every plain answer', async () => {
  const sites = [['not-found', 'Seldn', '#search .field__error', '.first'], ['which-town', 'Washington', '#search .choices', '.first'], ['no-store', 'Tonopah, Nevada', '#none .notice', '#neighbors'], ['city', 'Chicago, Illinois', '#stores .store', '#neighbors']];
  for (const width of [1280, 390]) {
    for (const [name, town, sign, part] of sites) {
      await visit(width, width < 500 ? 844 : 800);
      await search(town);
      await until(`$('${sign}')`);
      if (name === 'city') assert.match(await text('#near-count'), /^\d+ groceries in other towns within 40 miles/);
      await run(`$('#add').open = ${name === 'no-store'}; scrollTo(0, 0)`);
      assert.deepEqual(await b.eval(`(${audit})()`), [], `${name} at ${width}`);
      await shot(`${name}-${width}`, part);
    }
  }
});

test('nothing was asked of another site, and no script failed', () => {
  assert.deepEqual(outside, []);
  assert.deepEqual(errors.filter((e) => !/ERR_FAILED/.test(e)), []);
});
