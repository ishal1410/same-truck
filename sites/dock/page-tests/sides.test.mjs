// One sample ride seen from all four sides, and the ways from the page into the chat. Leaves pictures in shots/.
// node --test sites/dock/page-tests/sides.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { DOCK } from './dock.mjs';
import { errors, outside, person, start, stop } from './people.mjs';

before(start);
after(stop);

const WIDTHS = [1280, 720, 360];
const SITES = JSON.parse(readFileSync(new URL('../../../sites.config.json', import.meta.url), 'utf8')).local;
const LOOK_ONLY = /The dock plays this shop, so you can only look\./;
const seeAs = async (visitor, name) => {
  await visitor.run(`const i = [...document.querySelectorAll('#sides label')].find((e) => e.textContent.startsWith(${JSON.stringify(name)})).querySelector('input'); i.focus(); i.click()`);
  await visitor.until("!$('#sides [aria-busy]')");
};
const buttons = (visitor, within = '#ride-now') => visitor.run(`return Object.fromEntries([...document.querySelectorAll('${within} button')].filter((e) => e.checkVisibility()).map((e) => [e.textContent, !e.disabled]))`);
async function play(name = 'Plum Hollow Grocery', width = 1280, visitor) {
  visitor ??= await person();
  await visitor.visit('', width);
  await visitor.run(`$('[aria-label="Play this shop: ${name}"]').click()`);
  await visitor.until("$('#work form')");
  return visitor;
}
async function playToDeal(name, width, who) {
  const visitor = await play(name, width, who);
  await visitor.press('Seal my limits');
  await visitor.until("$('#work .slip')");
  return visitor;
}
// Stands in for the runtime, with the names that its chat gives the box and the button, and as high as css/dock.css makes it.
const chatUp = (visitor) => visitor.run(`window.sent = [];
  $('[data-ns-slot=chat]').innerHTML = '<div style="height: calc(min(700px, 100svh - 9rem) - 30px)"></div><input id="ns-input" aria-label="Your message"><button id="ns-send">Send</button>';
  $('#ns-send').onclick = () => { window.sent.push($('#ns-input').value); $('#ns-input').value = ''; };`);

test('one press shows the ride as another shop, beside the slip, and changes nothing of mine', async () => {
  const visitor = await play();
  assert.equal(await visitor.run("return $('#sides legend').textContent"), 'See this ride as');
  assert.deepEqual(await visitor.run("return [...document.querySelectorAll('#sides label')].map((e) => e.innerText.replace(/\\s+/g, ' ') + (e.control.checked ? ' *' : ''))"),
    ['Plum Hollow Grocery, you *', 'Bell & Daughters Market', 'Cottonwood Foods', 'Tansy Corner Store']);
  await visitor.type('cases', '15');
  await visitor.shot('sides-form', '#ride', WIDTHS);
  await seeAs(visitor, 'Tansy');
  assert.match(await visitor.text('#work'), /Sealed\. Now the others\.[\s\S]*Still to seal: Plum Hollow Grocery\./);
  assert.match(await visitor.text('#work'), LOOK_ONLY);
  assert.doesNotMatch(await visitor.text('#ride-now'), /private link|envelope/i);
  assert.deepEqual(await buttons(visitor), { 'Call off this ride': false });
  await visitor.shot('sides-before-sealing', '#ride', WIDTHS);
  await seeAs(visitor, 'Plum');
  assert.equal(await visitor.run("return $('#work [name=cases]').value"), '15', 'what was typed is still there');
  await visitor.press('Seal my limits');
  await visitor.until("$('#work .slip')");
  const link = await visitor.link('#own-link-text');
  const words = await visitor.text('#work');
  const placeOf = () => visitor.run("return [scrollY, $('#sides').getBoundingClientRect().top, $('#work').getBoundingClientRect().top]");
  const place = await placeOf();
  assert.equal(await visitor.run("return [...document.querySelectorAll('#sides label, #work .slip__when')].every((e) => e.getBoundingClientRect().top >= 0 && e.getBoundingClientRect().bottom <= innerHeight)"), true, 'the switch and the slip are in sight together');

  const truck = words.match(/at (Bell & Daughters Market|Cottonwood Foods) in/)[1];
  await seeAs(visitor, truck);
  assert.match(await visitor.text('#work'), /You answer last[\s\S]*Plum Hollow Grocery\s+Not yet/);
  assert.doesNotMatch(await visitor.text('#work'), /cases|\$|top cost/);
  assert.match(await visitor.text('#work'), LOOK_ONLY);
  assert.deepEqual(await buttons(visitor), { 'Say yes': false, 'Call it off': false });
  assert.deepEqual(await placeOf(), place, 'nothing moved');
  assert.equal(await visitor.run('return document.activeElement.value'), truck.startsWith('Bell') ? 'bell' : 'cottonwood', 'the focus stays on the switch');
  await visitor.shot('sides-truck-waits', '#ride', WIDTHS);

  await visitor.go(`${DOCK}/`);
  await visitor.until("$('#work .slip')");
  assert.match(await visitor.text('#work'), /You answer last/, 'a reload keeps the side');
  await visitor.press('All rides');
  assert.equal(await visitor.run("return document.querySelectorAll('#known-rides li').length + $('#known-rides').innerText"), `1${await visitor.text('#known-rides')}`);
  assert.match(await visitor.text('#known-rides'), /^Plum Hollow Grocery\s+Sample ride/);
  await visitor.press('Open');
  await visitor.until("$('#own-link-text')?.checkVisibility()");
  assert.equal(await visitor.text('#work'), words);
  assert.equal(await visitor.link('#own-link-text'), link);

  await visitor.press('Say yes');
  await visitor.status('Everyone said yes. The ride is on.');
  await seeAs(visitor, truck);
  assert.match(await visitor.text('#work'), /Plum Hollow Grocery\s+15 cases, \$420/);
  assert.match(await visitor.text('#work'), LOOK_ONLY);
  assert.equal((await buttons(visitor, '.slip__answer'))['Call it off'], false);
  await visitor.shot('sides-truck-agreed', '#ride', WIDTHS);
  await visitor.close();
});

test('a shop that was left out: its reason, and "Try again" is off', async () => {
  const visitor = await play();
  await visitor.type('cases', '14');
  await visitor.type('maxCostCents', '2.00');
  await visitor.press('Seal my limits');
  await visitor.status('Your own limits rule out every deal here.');
  for (const name of ['Cottonwood', 'Bell', 'Tansy']) {
    await seeAs(visitor, name);
    if (await visitor.run("return !!$('#route button')")) break;
  }
  assert.deepEqual(await buttons(visitor, '#route'), { 'Try again': false });
  assert.match(await visitor.text('#route'), LOOK_ONLY);
  await visitor.shot('sides-left-out', '#ride', WIDTHS);
  await visitor.close();
});

test('a side that does not load says so beside the switch, and the page stays on the side it had', async () => {
  const visitor = await playToDeal();
  const words = await visitor.text('#work');
  await visitor.offline(true);
  await seeAs(visitor, 'Tansy');
  await visitor.until("$('#sides .notice')");
  assert.match(await visitor.text('#sides'), /The dock did not answer\./);
  assert.equal(await visitor.run("return $('#sides :checked').value"), 'plum');
  assert.equal(await visitor.text('#work'), words);
  await visitor.offline(false);
  await seeAs(visitor, 'Tansy');
  assert.equal(await visitor.run("return !$('#sides .notice') && $('#sides :checked').value"), 'tansy');
  await visitor.close();
});

test('a ride from before today has no look-only keys, and no switch; neither has a real one', async () => {
  const visitor = await play();
  await visitor.run("const rides = JSON.parse(localStorage['same-truck.rides']); for (const ride of Object.values(rides)) delete ride.views; localStorage['same-truck.rides'] = JSON.stringify(rides)");
  await visitor.go(`${DOCK}/`);
  await visitor.until("$('#work form')");
  assert.equal(await visitor.text('#sides'), '');
  await visitor.run(`const { App: { page } } = await import('/js/app.js');
    await page.startRide({ kind: 'real', me: 'small1', shops: [{ id: 'truck1', name: 'Mill Market', town: 'Ansel', truckDays: ['tue'] }, { id: 'small1', name: 'Fern', town: 'Corin' }], miles: { small1: { truck1: 12 } } })`);
  await visitor.until("$('#pass input')");
  assert.equal(await visitor.text('#sides'), '');
  await visitor.close();
});

const asker = (visitor) => visitor.run("return [...document.querySelectorAll('.slip__ask button')].find((e) => e.checkVisibility())?.textContent ?? null");
const lit = (visitor) => visitor.run("return [...document.querySelectorAll('.slip button')].filter((e) => e.checkVisibility() && !e.className.includes('button--')).map((e) => e.textContent)");

test('the slip has the AI agent ask the other shop, by name; that button is the lit one until it was pressed', async () => {
  const visitor = await person();
  await visitor.withoutAssistant();
  await playToDeal(undefined, undefined, visitor);
  const ask = await asker(visitor);
  const isShared = (await visitor.text('#work .slip')).includes('Also on this truck');
  assert.match(ask, isShared ? /^Have the AI agent ask the other two shops$/ : /^Have the AI agent ask (Bell & Daughters Market|Cottonwood Foods)$/);
  assert.match(await visitor.text('.slip__ask'), /^No form asked about house rules\./);
  assert.deepEqual(await lit(visitor), [ask]);
  assert.ok(await visitor.run("return $('.slip__ask button').compareDocumentPosition([...document.querySelectorAll('.slip button')].find((e) => e.textContent === 'Say yes')) & Node.DOCUMENT_POSITION_FOLLOWING"), 'it stands before the yes');
  await visitor.shot('ask-ready', '#ride', WIDTHS);
  await visitor.press(ask);
  assert.match(await visitor.text('#work .slip [role=status]'), /^The assistant is not running\. Read the house rules on the shops' own sites, linked above\.$/);
  assert.deepEqual(await lit(visitor), ['Say yes']);
  await visitor.shot('ask-nobody', '#work', WIDTHS);

  for (const width of WIDTHS) {
    await visitor.size(width, 800);
    await chatUp(visitor);
    await visitor.press(ask);
    await visitor.sleep(100);
    const [sent] = await visitor.run('return window.sent');
    assert.match(sent, /^In this ride, Plum Hollow Grocery would pick up its order at (Bell & Daughters Market|Cottonwood Foods) on (Tuesday|Thursday) (at midday|in the afternoon)(, and Tansy Corner Store picks up there too)?\. Compare my house rules on this page with those on the other shops' own sites\. What would clash(, and who could help)?\?$/);
    assert.equal(await visitor.text('#work .slip [role=status]'), '');
    const { top, bottom } = await visitor.place('#ns-input');
    assert.ok(top > 0 && bottom <= 800, `the box at ${width}: ${top} to ${bottom}`);
    assert.equal(await visitor.run('return document.activeElement.id'), 'ns-input');
  }
  await seeAs(visitor, 'Tansy');
  assert.equal(await asker(visitor), null);
  await seeAs(visitor, 'Plum');
  assert.deepEqual(await lit(visitor), ['Say yes'], 'asked once is enough');
  await visitor.press('Say yes');
  await visitor.status('Everyone said yes.');
  assert.equal(await asker(visitor), null, 'only before the yes');
  await visitor.close();
});

test('while the agents are on another question, the slip says so and nothing counts as asked', async () => {
  const visitor = await person();
  await visitor.withoutAssistant();
  await playToDeal(undefined, undefined, visitor);
  await chatUp(visitor);
  await visitor.run("$('#ns-send').classList.add('ns-send-steering')");
  const ask = await asker(visitor);
  await visitor.press(ask);
  assert.deepEqual(await visitor.run('return window.sent'), []);
  assert.match(await visitor.text('.slip__ask [role=status]'), /^The agents are still on your last question\. Look at the chat, then press this again\.$/);
  assert.deepEqual(await lit(visitor), [ask], 'still the lit one');
  await visitor.run("$('#ns-send').classList.remove('ns-send-steering')");
  await visitor.press(ask);
  assert.equal((await visitor.run('return window.sent')).length, 1);
  assert.deepEqual(await lit(visitor), ['Say yes']);
  await visitor.close();
});

// The agents read the house rules of the open ride, unless told otherwise, and answer.
const hear = (visitor, question, points, { reads = true } = {}) => visitor.run(`const [{ hear }, { App }] = await Promise.all([import('/js/ask.js'), import('/js/app.js')]); ${reads ? 'App.page.houseRules();' : ''} hear(${JSON.stringify(question)}, ${JSON.stringify(points)})`);
const lines = async (visitor, place) => (await visitor.text(place)).replace(/\n+/g, '\n');
const FOUND = {
  settle: [
    { about: 'Lifting', why: 'There is help only at times.', quotes: [{ shop: 'Plum Hollow Grocery', words: 'Somebody has to help me lift.' }, { shop: 'Bell & Daughters Market', words: 'You carry them out yourself.' }] },
    { about: 'Boxes and vehicle', why: 'The driver brings no boxes, and the other shop gives none.', quotes: [{ shop: 'Bell & Daughters Market', words: 'We burn <img src=x onerror="window.sent=0"> ours.' }] },
  ],
  fits: ['Door', 'Late'], wayOut: { shop: 'Tansy Corner Store', words: 'I lift yours if you ask.' }, bring: [{ shop: 'Bell & Daughters Market', words: 'Bring a coat.' }], isWhole: true,
};
const SOURCE = "The AI agent found these words in the shops' house rules. It can miss something, so read its whole answer in the chat.";

test('what the agents found stands on the slip, marked as the work of an AI, and the page leads back to it', async () => {
  const visitor = await person();
  await visitor.withoutAssistant();
  await playToDeal(undefined, undefined, visitor);
  await chatUp(visitor);
  const other = (await asker(visitor)).slice('Have the AI agent ask '.length);
  await visitor.press(await asker(visitor));
  const [question] = await visitor.run('return window.sent');
  assert.equal(await visitor.text('#back-to-ride'), 'Back to your deal');
  await hear(visitor, 'Another question', FOUND);
  assert.equal(await visitor.run("return Boolean($('.slip__found'))"), false, 'an answer to something else');
  await hear(visitor, question, FOUND);
  assert.equal(await lines(visitor, '.slip__found'), [
    `Settle first with ${other}`,
    'Lifting. There is help only at times.', 'Plum Hollow Grocery: "Somebody has to help me lift."', 'Bell & Daughters Market: "You carry them out yourself."',
    'Boxes and vehicle. The driver brings no boxes, and the other shop gives none.', 'Bell & Daughters Market: "We burn <img src=x onerror="window.sent=0"> ours."',
    'A way out. Tansy Corner Store: "I lift yours if you ask."', 'Before you drive. Bell & Daughters Market: "Bring a coat."', 'It fits: door and late.',
    `Copy this for ${other}`, ...(await visitor.run('return !!navigator.share') ? ['Share'] : []), SOURCE,
  ].join('\n'));
  assert.equal(await asker(visitor), null);
  // What can settle it is the lit button, until it was used. Then the yes is.
  assert.deepEqual(await lit(visitor), [`Copy this for ${other}`]);
  await visitor.run("Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { window.copied = text; } } })");
  await visitor.press(`Copy this for ${other}`);
  assert.match(await visitor.run('return window.copied'), /^About picking up at .+: before I say yes, can we settle this\?\n- Lifting: There is help only at times\. Plum Hollow Grocery: "Somebody[^\n]+\n- Boxes and vehicle: [^\n]+\nPlum Hollow Grocery$/);
  assert.deepEqual(await lit(visitor), ['Say yes']);
  assert.equal(await lines(visitor, '#back-to-ride'), 'What they found is on your slip now.\nBack to your deal');
  for (const width of WIDTHS) {
    await visitor.size(width, 800);
    await visitor.run("const { askAssistant } = await import('/js/ask.js'); askAssistant('Again?')");
    await visitor.sleep(100);
    for (const box of ['#back-to-ride', '#ns-input']) {
      const { top, bottom } = await visitor.place(box);
      assert.ok(top > -1 && bottom <= 800, `${box} is in sight at ${width}: ${top} to ${bottom}`);
    }
    await visitor.run("$('#back-to-ride a').click()");
    await visitor.sleep(100);
    const { top, bottom } = await visitor.place('.slip__found');
    assert.ok(top >= 0 && bottom <= 800, `the note is in sight at ${width}: ${top} to ${bottom}`);
    assert.equal(await visitor.run('return document.activeElement.textContent'), `Settle first with ${other}`);
  }
  await visitor.run("$('[data-ns-slot=chat]').replaceChildren()");
  await visitor.shot('found', '#ride', WIDTHS);
  await seeAs(visitor, 'Tansy');
  assert.equal(await visitor.run("return Boolean($('.slip__found'))"), false, 'it is not on the slip of another shop');
  assert.equal(await lines(visitor, '#back-to-ride'), 'Back to your deal', 'and the row does not say so');
  await seeAs(visitor, 'Plum');
  assert.match(await lines(visitor, '#back-to-ride'), /^What they found/);
  await visitor.press('Say yes');
  await visitor.status('Everyone said yes.');
  assert.match(await visitor.text('.slip__found'), /^Settle first with/, 'it still has to be settled');
  await visitor.go(`${DOCK}/`);
  await visitor.until("$('.slip__found')");
  assert.match(await visitor.text('.slip__found'), /^Settle first with/, 'a reload keeps it');
  await visitor.run("Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { window.copied = text; } } })");
  await visitor.press(`Copy this for ${other}`);
  assert.match(await visitor.run('return window.copied'), /: can we settle this before the first pick-up\?\n/, 'after the yes');
  await visitor.press('Call it off');
  await visitor.run("$('#why-off').focus()");
  await visitor.press('Play another shop');
  assert.equal(await visitor.run("return $('#back-to-ride').checkVisibility()"), false);
  await visitor.close();
});

test('the note arrives without touching what the visitor is doing on the slip, and goes with the deal', async () => {
  const visitor = await person();
  await visitor.withoutAssistant();
  await playToDeal(undefined, undefined, visitor);
  await chatUp(visitor);
  await visitor.press(await asker(visitor));
  await visitor.press('Call it off');
  await visitor.run("$('#why-off').value = 'road'; $('#why-off').focus()");
  await hear(visitor, (await visitor.run('return window.sent'))[0], FOUND);
  assert.match(await lines(visitor, '.slip__found'), /^Settle first with/);
  assert.deepEqual(await visitor.run("return [$('#why-off').value, document.activeElement.id]"), ['road', 'why-off']);
  await visitor.run("$('.call-off__why .button--stop').click()");
  await visitor.until("!$('#work .slip')");
  assert.equal(await lines(visitor, '#back-to-ride'), 'Back to your ride');
  await visitor.close();
});

test('when nothing has to be settled, the slip says that', async () => {
  const visitor = await person();
  await visitor.withoutAssistant();
  await playToDeal(undefined, undefined, visitor);
  await chatUp(visitor);
  await visitor.press(await asker(visitor));
  const [question] = await visitor.run('return window.sent');
  const first = await asker(visitor);
  const NOTHING = { settle: [], fits: ['Lifting', 'Door'], wayOut: null, bring: [], isWhole: true };
  await hear(visitor, question, NOTHING, { reads: false });
  assert.equal(await visitor.run("return Boolean($('.slip__found'))"), false, 'an answer for which nobody read the rules of this ride');
  // What the page could not read is never "nothing to settle".
  await hear(visitor, question, { ...NOTHING, isWhole: false });
  assert.equal(await lines(visitor, '.slip__found'), 'The AI agent has answered\nRead its answer in the chat. The page could not sort all of it.');
  assert.equal(await asker(visitor), first, 'the button stays, to ask again');
  await hear(visitor, question, NOTHING);
  assert.equal(await lines(visitor, '.slip__found').then((text) => text.replace(/with .*/, 'with them')), `The AI agent found nothing to settle with them\nIt fits: lifting and door.\n${SOURCE}`);
  assert.deepEqual([await asker(visitor), await lit(visitor)], [null, ['Say yes']]);
  await hear(visitor, question, { ...FOUND, isWhole: false });
  assert.match(await lines(visitor, '.slip__found'), /^Settle first with[^]*\nThis may not be all: read its answer in the chat\.\n/, 'a later answer replaces it at once');
  await visitor.close();
});

test('what the agents found in one ride never lands on the slip of another', async () => {
  const visitor = await person();
  await visitor.withoutAssistant();
  await playToDeal(undefined, undefined, visitor);
  await chatUp(visitor);
  await visitor.press(await asker(visitor));
  const [question] = await visitor.run('return window.sent');
  // Before the agents read anything, the visitor starts another ride. They read that one.
  await visitor.run("const { App: { page } } = await import('/js/app.js'); await page.startRide({ kind: 'sample', as: 'plum' }); await page.sealTyped()");
  await visitor.until("$('#work .slip')");
  await hear(visitor, question, FOUND);
  assert.equal(await visitor.run("return Boolean($('.slip__found'))"), false, 'not on the open slip');
  assert.equal(await visitor.run("return sessionStorage.getItem('same-truck.points')"), null, 'and nothing is kept for the other one');
  await visitor.close();
});

test('the shop where the truck stops has the small shops asked', async () => {
  const visitor = await playToDeal('Bell & Daughters Market');
  const inDeal = await visitor.run("return ['Plum Hollow Grocery', 'Tansy Corner Store'].filter((name) => $('#work .slip').innerText.includes(name))");
  assert.equal(await asker(visitor), `Have the AI agent ask ${inDeal.length === 2 ? 'the other two shops' : inDeal[0]}`);
  await visitor.close();
});

test('the switch by keyboard: the arrow keys go through the shops', async () => {
  const visitor = await playToDeal();
  await visitor.run("$('#sides :checked').focus()");
  for (const type of ['rawKeyDown', 'keyUp']) await visitor.send('Input.dispatchKeyEvent', { type, key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
  await visitor.until("$('#work').innerText.includes('The dock plays this shop') || $('#route').innerText.includes('The dock plays this shop')");
  assert.equal(await visitor.run('return document.activeElement.value + $("#sides :checked").value'), 'bellbell');
  await visitor.close();
});

test('a press on a ready-made question sends it and brings the chat into sight', async () => {
  const visitor = await person();
  await visitor.withoutAssistant();
  await visitor.visit();
  assert.match(await visitor.text('#assistant'), /^Ask the dock's AI agent\s+What the forms cannot do: ask each shop's own site, read the house rules in the owner's own words, and point out a clash that no field covers\./);
  assert.equal(await visitor.text('#assistant-status'), 'The assistant could not load. You can still use the page directly.');
  assert.deepEqual(await visitor.run("const list = $('#questions'); return [list.hidden, list.tagName, list.getAttribute('aria-label'), [...list.querySelectorAll('li > button[type=button]')].map((e) => e.textContent + (e.className === 'button' ? ' *' : ''))]"), [true, 'UL', 'Questions to start with', [
    'What would clash if Plum Hollow Grocery picked up its order at Bell & Daughters Market? *', 'Who lifts the cases at Bell & Daughters Market, and who at Cottonwood Foods?',
    'Which stores near Selden, Kansas could take in my order?', 'Start a sample ride as Plum Hollow Grocery.', 'Was any peanut butter recalled lately?',
  ]]);
  for (const width of WIDTHS) {
    await visitor.size(width, 800);
    await chatUp(visitor);
    await visitor.run("$('#questions').hidden = false; $('#ns-input').value = 'half a thought'; $('#assistant-heading').scrollIntoView(); $('#questions button').click()");
    await visitor.sleep(100);
    assert.deepEqual(await visitor.run('return window.sent'), ['What would clash if Plum Hollow Grocery picked up its order at Bell & Daughters Market?']);
    const { top, bottom } = await visitor.place('#ns-input');
    assert.ok(top > 0 && bottom <= 800, `the box at ${width}: ${top} to ${bottom}`);
  }
  await visitor.run("$('[data-ns-slot=chat]').replaceChildren()");
  await visitor.shot('questions', '#assistant', WIDTHS);
  await visitor.close();
});

test('the question about stores names the town that was searched', async () => {
  const visitor = await person();
  await visitor.visit();
  await visitor.run("$('#town').value = 'Palco, Kansas'; $('#search .button').click()");
  await visitor.until("!$('#neighbors').hidden");
  assert.match(await visitor.run("return $('#questions').textContent"), /Which stores near Palco, Kansas could take in my order\?/);
  await visitor.close();
});

test('the chat stands right under the ride, names every site it can ask and whose it is, and leads back to an open ride', async () => {
  const visitor = await person();
  await visitor.visit();
  assert.deepEqual(await visitor.run("return [...document.querySelectorAll('main > section')].map((e) => e.id || e.getAttribute('aria-labelledby') || e.classList[0])"),
    ['first', 'neighbors', 'pay', 'letter', 'why', 'ride', 'assistant', 'safe-heading', 'weeks-heading', 'not-heading']);
  assert.match(await visitor.text('#assistant'), /It can ask the sites of the four sample shops, each with an agent of its own: Plum Hollow Grocery, Tansy Corner Store, Bell & Daughters Market and Cottonwood Foods\./);
  assert.deepEqual(await visitor.run("return [...document.querySelectorAll('#assistant p a[href^=http]')].map((a) => a.href)"), [...['plum', 'tansy', 'bell', 'cottonwood'].map((shop) => `${SITES[shop]}/`), 'https://ashurahen123.github.io/allergylens-desk/']);
  assert.match(await visitor.text('#assistant'), /For food recalls it asks a site that another team built, AllergyLens Desk, which searches the FDA's list\.[^]*A new recall can still be missing from that list, so ask that shop too\./);
  assert.equal(await visitor.text('.ns-llmbadge'), 'No question asked yet');
  assert.equal(await visitor.run("return $('#back-to-ride').checkVisibility()"), false);
  await play(undefined, undefined, visitor);
  for (const width of WIDTHS) {
    await visitor.size(width, 800);
    await visitor.run("$('#back-to-ride').scrollIntoView(); $('#back-to-ride a').click()");
    await visitor.sleep(100);
    const { top } = await visitor.place('#ride-now');
    assert.ok(top > -2 && top < 200, `${top} at ${width}`);
  }
  assert.equal(await visitor.text('#back-to-ride'), 'Back to your ride');
  assert.ok(await visitor.run("return $('#back-to-ride').getBoundingClientRect().bottom <= $('#agent-app').getBoundingClientRect().top"), 'it covers nothing');
  await visitor.press('All rides');
  assert.equal(await visitor.run("return $('#back-to-ride').checkVisibility()"), false);
  await visitor.close();
});

test('nothing was asked of another site, and no script failed', () => {
  assert.deepEqual(outside, []);
  assert.deepEqual(errors.filter((error) => !/ERR_INTERNET_DISCONNECTED|Assistant startup failed/.test(error)), []);
});
