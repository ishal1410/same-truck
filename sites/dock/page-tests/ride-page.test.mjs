// Part 3 on the page with the sample shops: all four roles, wrong numbers, bad links, keyboard. Leaves pictures in shots/.
// node --test sites/dock/page-tests/ride-page.test.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { audit, tabStops } from './audit.mjs';
import { DOCK } from './dock.mjs';
import { errors, outside, person, start, stop } from './people.mjs';

before(start);
after(stop);

test('the sample street is the way in; the red stripe leads to it', async () => {
  const visitor = await person();
  await visitor.visit();
  assert.match(await visitor.text('#ride-shops'), /Plum Hollow Grocery[\s\S]*Does not stop here[\s\S]*Bell & Daughters Market[\s\S]*Tuesday/);
  assert.equal(await visitor.run("return $('#known').hidden && $('#ride-app').hidden && $('#leave').hidden"), true);
  await visitor.shot('ride-choose');
  await visitor.close();
});

const NAMES = { plum: 'Plum Hollow Grocery', tansy: 'Tansy Corner Store', bell: 'Bell & Daughters Market', cottonwood: 'Cottonwood Foods' };
for (const [as, name] of Object.entries(NAMES)) {
  test(`a sample ride as ${name}, from start to agreed`, async () => {
    const visitor = await person();
    await visitor.visit();
    await visitor.run(`$('[aria-label="Play this shop: ${name}"]').click()`);
    await visitor.until("$('#work form')");
    await visitor.status('3 of 4 shops have sealed their limits.');
    assert.equal(await visitor.run('return document.activeElement.textContent'), 'Your limits');
    assert.match(await visitor.text('#sample'), new RegExp(`You play ${name}\\. The dock plays the other three`));
    if (as === 'plum' || as === 'bell') await visitor.shot(`ride-form-${as}`);
    if (as === 'plum') assert.match(await visitor.text('#work'), /Your drive to Bell Crossing is \$27\.54 a week, \$1\.97 a case at 14 cases\./);
    assert.match(await visitor.text('#work'), new RegExp(`^Your limits\\s+Sample\\s+You play ${name}\\. The shop and its numbers are made up`));
    assert.match(await visitor.text('#work'), as === 'plum' || as === 'tansy'
      ? /You seal last, so the dock's program reads your limits once and works out the deals\. It keeps only your cases and order value, on the deal's slip\./
      : /You seal last, so the dock's program reads your limits once and works out the deals\. It keeps none of them\./);
    assert.doesNotMatch(await visitor.text('#ride'), /before you/, 'the sample numbers are fixed, not sealed');
    await visitor.press('Seal my limits');
    await visitor.until("$('#work .slip')");
    await visitor.status('There is a deal. Everyone in it must say yes.');
    assert.equal(await visitor.run('return document.activeElement.textContent'), 'Your deal');
    // Bell's own numbers allow midday only. A visitor who plays Bell starts with the afternoon too.
    if (as === 'plum' || as === 'tansy') assert.match(await visitor.text('#work .slip__when'), /Tuesday midday/, 'the pick-up at which nobody at Bell helps');
    assert.match(await visitor.text('#envelope'), /Read once to work out the deals\. Only what your slip shows is kept\./);
    assert.match(await visitor.text('#draw'), /It fits the fingerprint, so the order was fixed before you sealed\. Your deal is number \d+ of 342\./);
    assert.match(await visitor.text('#work'), as === 'plum' || as === 'tansy' ? /costs you .* your top cost/ : /You get .* your lowest fee of \$1\.00 a case/);
    for (const words of ['Your deal', 'Say yes']) assert.ok(await visitor.run(`return [...document.querySelectorAll('#work h3, #work button')].some((e) => e.textContent === '${words}' && e.getBoundingClientRect().top >= 0 && e.getBoundingClientRect().bottom <= innerHeight)`), `${words} is in sight`);
    if (as === 'plum' || as === 'bell') await visitor.shot(`ride-deal-${as}`);
    await visitor.press('Say yes');
    await visitor.status('Everyone said yes. The ride is on.');
    assert.match(await visitor.text('#work'), /Agreed/);
    if (as === 'plum' || as === 'bell') await visitor.shot(`ride-agreed-${as}`);
    assert.match(await visitor.text('#work'), /Next: get the wholesaler's written permission\./);
    await visitor.run("window.print = () => { window.sheet = [...document.querySelectorAll('.prints')].map((e) => e.className).join() + $('.slip details').open; }");
    await visitor.run("$('.slip details').open = false");
    await visitor.press('Print this slip');
    assert.equal(await visitor.run('return window.sheet'), 'slip printstrue');
    if (as === 'plum') {
      const { data } = await visitor.send('Page.printToPDF', { paperWidth: 8.5, paperHeight: 11 });
      const pdf = Buffer.from(data, 'base64');
      writeFileSync(new URL('shots/slip.pdf', import.meta.url), pdf);
      assert.equal(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g).length, 1, 'one page');
      await visitor.run("dispatchEvent(new Event('afterprint'))");
      const deal = await visitor.text('#work .slip');
      await visitor.press('Write to the wholesaler');
      assert.equal(await visitor.run('return document.activeElement.id'), 'letter-heading');
      const [, truckStop] = deal.match(/at (.+ in .+)/);
      const letter = await visitor.text('#letter-paper');
      assert.match(letter, /From: Plum Hollow Grocery, Plum Hollow\s/);
      assert.match(letter, /about 14 cases a week, about \$420 at wholesale/);
      assert.ok(letter.includes(`The one I have in mind is ${truckStop}. We have agreed on terms, if you allow it.`), letter);
      assert.match(await visitor.text('#letter'), /^Letter to the wholesaler\s+Sample/);
      assert.match(letter, /^Sample\. The shops, their towns and the numbers in this letter are invented\./);
      assert.equal(await visitor.run("return $('#letter-shop').checkVisibility()"), false, 'the shop of the deal writes it');
      await visitor.press('Back to your deal', '#letter');
      assert.equal(await visitor.run('return document.activeElement.textContent'), 'Your deal');
      await visitor.press('Print this slip');
      assert.equal(await visitor.run('return window.sheet'), 'slip printstrue', 'only the slip, also with the letter open');
      await visitor.run("dispatchEvent(new Event('afterprint'))");
      assert.equal(await visitor.run("return $('.prints').id"), 'letter-paper');
    }
    await visitor.press('Play another shop');
    assert.equal(await visitor.run("return $('#letter').hidden"), true, 'the letter goes with its deal');
    assert.equal(await visitor.run("return [...document.querySelectorAll('#ride-shops button')].filter((e) => e.textContent === 'Play this shop').length"), 4);
    const { top } = await visitor.place('#ride-heading');
    assert.ok(top >= 0 && top < 100, `${top}`);
    await visitor.close();
  });
}

test('calling off, opening a ride and opening a private link all show how it stands, at every width', async () => {
  for (const width of [1280, 720, 360]) {
    const visitor = await person();
    const inSight = async (what) => {
      const { top } = await visitor.place('#ride-now');
      const { bottom } = await visitor.place('#route [role=status]');
      assert.ok(top > -2 && bottom < 800, `${what} at ${width}: ${top} to ${bottom}`);
    };
    await visitor.visit('', width);
    await visitor.press('Play this shop');
    await visitor.until("$('#work form')");
    await visitor.press('Seal my limits');
    await visitor.until("$('#work .slip')");
    const link = await visitor.link('#own-link-text');
    await visitor.press('All rides');
    await visitor.press('Open');
    await visitor.until("$('#work .slip')");
    await inSight('Open');
    const back = await person();
    await back.visit(link.slice(link.indexOf('#')), width);
    await back.until("$('#work .slip')");
    const { top } = await back.place('#ride-now');
    assert.ok(top > -2 && top < 100, `private link at ${width}: ${top}`);
    await back.close();
    await visitor.press('Call it off');
    await visitor.press('Call it off');
    await visitor.status('You called it off.');
    await inSight('Call it off');
    await visitor.close();
  }
});

test('the private link opened in the same tab: "Say yes" still counts', async () => {
  const visitor = await person();
  await visitor.visit();
  await visitor.press('Play this shop');
  await visitor.until("$('#ride form.limits')");
  await visitor.press('Seal my limits');
  await visitor.until("$('#ride .slip')");
  const link = await visitor.link('#own-link-text');
  // Only the part after # changes, so the page does not load again.
  await visitor.run(`location.hash = ${JSON.stringify(new URL(link).hash)}; await new Promise((r) => setTimeout(r, 500))`);
  await visitor.press('Say yes');
  await visitor.until("$('#ride .slip__stamp') || $('#work .notice')");
  assert.equal(await visitor.text('#work .notice'), null);
  await visitor.close();
});

test('the red stripe always leads to shops that can be played', async () => {
  const visitor = await person();
  await visitor.visit();
  await visitor.press('Play this shop');
  await visitor.until("$('#work form')");
  await visitor.run("$('.stripe').click()");
  assert.equal(await visitor.run("return document.querySelectorAll('#ride-shops button').length"), 4);
  assert.ok((await visitor.place('#ride-heading')).top >= 0);
  await visitor.press('Open');
  await visitor.until("$('#work form')");
  await visitor.close();
});

test('an agreed deal that reached its closing date is not called unanswered', async () => {
  const visitor = await person();
  await visitor.patch({});
  await visitor.visit();
  await visitor.press('Play this shop');
  await visitor.until("$('#work form')");
  await visitor.press('Seal my limits');
  await visitor.until("$('#work .slip')");
  await visitor.press('Say yes');
  await visitor.status('Everyone said yes. The ride is on.');
  await visitor.run(`window.changes = { '"status":"settled"': '"status":"expired"', '"status":"agreed","terms":[^]*': ${JSON.stringify('"status":"expired","terms":null,"position":null,"lasts":null,"dealHash":null,"approvals":[],"waitingFor":[],"without":null,"reason":null,"closesAt":null}')} }`);
  await visitor.press('All rides');
  await visitor.press('Open');
  await visitor.status('Everyone said yes. The dock kept the deal for 30 days and has now deleted it.');
  assert.match(await visitor.text('#work'), /Your weekly order can go on without the dock\./);
  assert.doesNotMatch(await visitor.text('#ride'), /Nothing was ordered|before everyone answered/);
  await visitor.shot('ride-agreed-closed');
  await visitor.close();
});

test('a private link that was copied wrong says so and can be removed', async () => {
  const visitor = await person();
  await visitor.visit();
  await visitor.press('Play this shop');
  await visitor.until("$('#work form')");
  await visitor.press('Seal my limits');
  await visitor.until("$('#work .slip')");
  const link = await visitor.link('#own-link-text');
  const other = await person();
  await other.visit(link.slice(link.indexOf('#')).replace(/key=..../, 'key=0000'));
  await other.until("$('#work h3')");
  assert.match(await other.text('#work'), /This private link does not open the shop[\s\S]*It may have been copied wrong/);
  assert.doesNotMatch(await other.text('#work'), /Someone has already sealed/);
  await other.shot('ride-link-wrong');
  await other.press('Remove it from this browser');
  assert.equal(await other.run("return $('#known').hidden && !!$('#ride-shops button')"), true);
  await other.close();
  await visitor.close();
});

test('the longest names fit on a phone, and the cards stay in line', async () => {
  const visitor = await person();
  await visitor.visit();
  await visitor.press('Play this shop');
  await visitor.until("$('#work form')");
  const [mine, , , tansy] = await visitor.run("return [...document.querySelectorAll('#ride-shops .facts')].map((e) => e.getBoundingClientRect().top)");
  assert.equal(mine, tansy);
  const long = 'Chickasawhatchee'.repeat(4).slice(0, 60);
  await visitor.run(`const { App: { page } } = await import('/js/app.js');
    await page.startRide({ kind: 'real', me: 'small1', shops: [{ id: 'truck1', name: 'M${long.slice(1)}', town: '${long}', truckDays: ['tue'] }, { id: 'small1', name: 'F${long.slice(1)}', town: '${long}' }], miles: { small1: { truck1: 12 } } });`);
  await visitor.until("$('#pass input')");
  await visitor.shot('ride-long-names');
  for (const width of [1280, 720, 360]) {
    await visitor.size(width, 800);
    assert.equal(await visitor.run('return document.documentElement.scrollWidth'), width);
  }
  await visitor.close();
});

test('wrong numbers are named, a hopeless limit is warned about, and try again keeps them', async () => {
  const visitor = await person();
  await visitor.visit();
  await visitor.press('Play this shop');
  await visitor.until("$('#work form')");
  await visitor.type('cases', 'a few');
  await visitor.type('maxMiles', '');
  await visitor.pick('windows', []);
  await visitor.press('Seal my limits');
  assert.match(await visitor.text('#work'), /Enter a whole number of cases, 1 to 400\.[\s\S]*Enter whole miles, like 30\.[\s\S]*Pick at least one time\./);
  assert.equal(await visitor.run('return document.activeElement.name'), 'cases');
  await visitor.shot('ride-form-wrong');
  await visitor.type('cases', '14');
  assert.equal(await visitor.run("return $('#limit-cases-e').hidden"), true);
  await visitor.type('maxMiles', '30');
  await visitor.pick('windows', ['midday']);
  await visitor.type('maxCostCents', '2.00');
  await visitor.until("$('#work .limits [role=status]').textContent.includes('No deal on the list can ever fit these limits.')");
  await visitor.shot('ride-form-warning');
  await visitor.press('Seal my limits');
  await visitor.status('Your own limits rule out every deal here. Change this: cost.');
  assert.doesNotMatch(await visitor.text('#ride'), /Your private link/, 'there is nothing to come back to');
  await visitor.shot('ride-none');
  await visitor.press('Try again');
  await visitor.until("$('#work form')");
  assert.equal(await visitor.run(`return $('[name=maxCostCents]').value`), '2.00');
  await visitor.press('All rides');
  await visitor.until("!$('#known').hidden");
  assert.equal(await visitor.run("return document.querySelectorAll('#known-rides li').length"), 2);
  await visitor.shot('ride-known');
  await visitor.press('Open');
  await visitor.until("$('#work form')");
  await visitor.close();
});

test('the free requests of the day are used up: rides rest, the rest of the page works', async () => {
  const visitor = await person();
  await visitor.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/*' }] });
  visitor.on(({ method, params }) => { if (method === 'Fetch.requestPaused') visitor.send('Fetch.fulfillRequest', { requestId: params.requestId, responseCode: 429, body: Buffer.from('error code: 1027').toString('base64') }).catch(() => {}); });
  await visitor.visit();
  await visitor.press('Play this shop');
  await visitor.until("$('#ride-notice .notice')");
  assert.match(await visitor.text('#ride-notice'), /Rides open again at midnight UTC\.\s*Today's free requests are used up\. Nothing is lost, and the rest of the dock's page still works\./);
  await visitor.shot('ride-used-up');
  await visitor.run("$('#town').value = 'Selden, Kansas'; $('#search .button').click()");
  await visitor.until("!$('#neighbors').hidden");
  await visitor.close();
});

test('cut and foreign links say so; an open ride can be called off', async () => {
  const visitor = await person();
  await visitor.visit('#ride=12345&as=plum');
  await visitor.until("$('#ride-notice .notice')");
  assert.match(await visitor.text('#ride-notice'), /This link is not complete\.\s*Copy all of it, down to the last letter\./);
  await visitor.shot('ride-bad-link');
  await visitor.visit(`#ride=${'a'.repeat(32)}&as=plum&key=${'b'.repeat(32)}&lock=${'c'.repeat(32)}`);
  await visitor.until("$('#ride-notice .notice')");
  assert.match(await visitor.text('#ride-notice'), /This ride is no longer there\./);
  await visitor.close();
});

test('a bad link opened over a running ride says so and leaves the ride alone', async () => {
  const visitor = await person();
  await visitor.visit();
  await visitor.press('Play this shop');
  await visitor.until("$('#work form')");
  await visitor.type('cases', '17');
  await visitor.run("location.hash = '#ride=123'");
  await visitor.until("$('#ride-notice .notice')");
  assert.match(await visitor.text('#ride-notice'), /This link is not complete\./);
  assert.equal(await visitor.run("return $('#work [name=cases]').value"), '17');
  await visitor.close();
});

test('with motion on, the envelope closes before the deal shows', async () => {
  const visitor = await person();
  await visitor.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await visitor.visit();
  await visitor.press('Play this shop');
  await visitor.until("$('#work form')");
  await visitor.press('Seal my limits');
  await visitor.until("$('.envelope').dataset.state === 'sealed'");
  assert.equal(await visitor.run("return !!$('#work form') && $('#work form .button').textContent"), 'Sealed');
  await visitor.until("$('#work .slip')");
  assert.equal(await visitor.run("return $('.envelope').dataset.state"), 'gone');
  await visitor.close();
});

test('every sample card leads to that shop\'s own site', async () => {
  const visitor = await person();
  await visitor.visit();
  await visitor.press('Play this shop');
  await visitor.until("$('#work form')");
  assert.deepEqual(await visitor.run("return [...document.querySelectorAll('#ride-shops a')].map((a) => a.origin)"), [8801, 8803, 8804, 8802].map((port) => `http://localhost:${port}`));
  await visitor.close();
});

test('a refusal is in sight on a phone, whichever button was pressed', async () => {
  const visitor = await person();
  await visitor.visit('', 390);
  await visitor.offline(true);
  await visitor.run("const b = [...document.querySelectorAll('#ride-shops button')].at(-1); b.scrollIntoView({ block: 'center' }); b.click()");
  await visitor.until("$('#ride-notice .notice')");
  await visitor.sleep(100);
  const { top, bottom } = await visitor.run("const r = $('#ride-notice .notice').getBoundingClientRect(); return { top: r.top, bottom: r.bottom }");
  assert.ok(top >= 0 && bottom <= 844, `from ${top} to ${bottom}`);
  await visitor.close();
});

test('on a slow line a second press does nothing', async () => {
  const visitor = await person();
  await visitor.visit();
  await visitor.offline(false, 700);
  await visitor.run("const b = $('#ride-shops button'); b.click(); b.click()");
  assert.equal(await visitor.run("return $('#ride-shops button').textContent"), 'Starting');
  await visitor.until("$('#work form')");
  await visitor.run("const f = $('#work form'); f.requestSubmit(); f.requestSubmit()");
  assert.equal(await visitor.run("return $('#work form [aria-busy]').textContent"), 'Sealing');
  await visitor.until("$('#work .slip')");
  await visitor.press('All rides');
  assert.equal(await visitor.run("return document.querySelectorAll('#known-rides li').length"), 1);
  await visitor.close();
});

test('outcomes that are rare: each has its words', async () => {
  const seen = async (name, changes, sentence) => {
    const visitor = await person();
    await visitor.patch(changes);
    await visitor.visit();
    await visitor.press('Play this shop');
    await visitor.until("$('#work form')");
    await visitor.press('Seal my limits');
    await visitor.until("!$('#work form')");
    if (sentence) await visitor.status(sentence);
    await visitor.shot(name);
    return visitor;
  };
  const shaky = await seen('ride-may-not-last', { '"lasts":true': '"lasts":false' });
  assert.match(await shaky.text('#work'), /This deal may not last\.\s*Some shops could all do better with another deal on the list\./);
  await shaky.close();
  const deal = '"status":"deal","terms":[^]*';
  const none = (without) => ({ [deal]: `"status":"none","terms":null,"position":null,"lasts":null,"dealHash":null,"approvals":[],"waitingFor":[],"without":${JSON.stringify(without)},"reason":null,"closesAt":1799000000000}` });
  await (await seen('ride-other-deal', none({ why: 'other-deal' }), 'More cases or a higher top cost can change that.')).close();
  await (await seen('ride-none-all', none({ why: 'limits', own: false, need: 'all', kinds: ['cost', 'time'] }), 'All of these are in the way: cost and time.')).close();
  await (await seen('ride-expired', { [deal]: '"status":"expired","terms":null,"position":null,"lasts":null,"dealHash":null,"approvals":[],"waitingFor":[],"without":null,"reason":null,"closesAt":null}' }, 'This ride closed before everyone answered.')).close();
  const wrong = await seen('ride-wrong-list', { '"seed":"[0-9a-f]{8}': '"seed":"00000000' });
  assert.match(await wrong.text('#draw'), /The list does not fit the fingerprint\./);
  assert.match(await wrong.text('#work .slip'), /The list does not fit the fingerprint\./, 'also where the visitor decides');
  await wrong.close();
});

test('a browser that keeps nothing says so, and the ride still works', async () => {
  const visitor = await person();
  await visitor.send('Page.addScriptToEvaluateOnNewDocument', { source: "Storage.prototype.setItem = () => { throw new Error('full') }" });
  await visitor.visit();
  await visitor.press('Play this shop');
  await visitor.until("$('#work form')");
  assert.match(await visitor.text('#ride-notice'), /This browser keeps nothing\./);
  await visitor.press('Seal my limits');
  await visitor.until("$('#work .slip')");
  await visitor.shot('ride-keeps-nothing');
  await visitor.close();
});

test('a ride that the dock has deleted: the page goes back to the shops and says why', async () => {
  const visitor = await person();
  await visitor.visit();
  await visitor.press('Play this shop');
  await visitor.until("$('#work form')");
  await visitor.patch({ '^[^]*"seed"[^]*$': '{"ok":false,"reason":"gone"}' });
  await visitor.send('Page.addScriptToEvaluateOnNewDocument', { source: "{ const before = fetch; window.fetch = async (...a) => { const r = await before(...a); return String(a[0]).startsWith('/api/') ? new Response(await r.text(), { status: 404 }) : r; }; }" });
  await visitor.go(await visitor.run('return location.href'));
  await visitor.until("$('#ride-notice .notice')");
  assert.match(await visitor.text('#ride-notice'), /This ride is no longer there\./);
  assert.equal(await visitor.run("return $('#known').hidden && !!$('#ride-shops button')"), true);
  await visitor.close();
});

test('every module is asked for at once, so a slow line waits for one round and not for five', async () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const asked = [...html.matchAll(/rel="modulepreload" href="([^"]+)"/g)].map(([, href]) => href).sort();
  const own = readdirSync(new URL('../public/js/', import.meta.url)).map((name) => `js/${name}`);
  assert.deepEqual(asked, [...own, 'data/finder.mjs', 'engine/deal.mjs'].filter((name) => name !== 'js/app.js').sort());
});

test('every stop of the Tab key shows a ring, and 360 px still fits', async () => {
  const visitor = await person();
  await visitor.visit();
  await visitor.press('Play this shop');
  await visitor.until("$('#work form')");
  for (const width of [1280, 768, 360]) {
    await visitor.size(width, 800);
    await visitor.run('scrollTo(0, 0)');
    await visitor.sleep(80);
    assert.deepEqual(await visitor.eval(`(${audit})()`), [], `form at ${width}`);
  }
  assert.deepEqual((await tabStops(visitor)).noRing, []);
  await visitor.press('Seal my limits');
  await visitor.until("$('#work .slip')");
  for (const width of [768, 360]) {
    await visitor.size(width, 800);
    await visitor.run('scrollTo(0, 0)');
    await visitor.sleep(80);
    assert.deepEqual(await visitor.eval(`(${audit})()`), [], `slip at ${width}`);
  }
  assert.deepEqual((await tabStops(visitor)).noRing, []);
  await visitor.close();
});

test('the page object: what agents read holds no key and no limit', async () => {
  const visitor = await person();
  await visitor.visit();
  const said = await visitor.run(`
    const { App: { page } } = await import('/js/app.js');
    const names = ['findNeighbors', 'workOutCost', 'letter', 'startRide', 'openRide', 'rideState', 'checkTyped', 'sealTyped', 'approve', 'cancel'].filter((name) => typeof page[name] !== 'function');
    const started = await page.startRide({ kind: 'sample', as: 'plum' });
    const sealed = await page.sealTyped();
    const state = page.rideState();
    const agreed = await page.approve({ termsId: state.deal.termsId });
    return { names, sealed, agreed, all: JSON.stringify([started, state, page.rideState()]) };`);
  assert.deepEqual([said.names, said.sealed, said.agreed], [[], { ok: true, status: 'deal' }, { ok: true, status: 'agreed' }]);
  assert.doesNotMatch(said.all, /"(cases|orderCents|weeklyFeeCents|key|made|lock|dealHash)"|ride=/);
  await visitor.status('Everyone said yes. The ride is on.');
  await visitor.close();
});

test('nothing was asked of another site, and no script failed', () => {
  assert.deepEqual(outside, []);
  assert.deepEqual(errors, []);
});
