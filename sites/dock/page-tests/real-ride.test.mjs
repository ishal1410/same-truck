// A ride with real shops, every one in a browser of its own, from the neighbor search to agreed; and a bad connection.
// node --test sites/dock/page-tests/real-ride.test.mjs
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { DOCK } from './dock.mjs';
import { errors, outside, person, start, stop } from './people.mjs';

before(start);
after(stop);

const small = { cases: '14', orderCents: '420', maxCostCents: '5', maxMiles: '40' };
const truck = { roomCases: '100', minFeeCents: '0.50', maxBillCents: '5000' };
async function sealWith(visitor, typed, days) {
  await visitor.until("$('#work form')");
  for (const [name, value] of Object.entries(typed)) await visitor.type(name, value);
  if (days) await visitor.pick('days', days);
  await visitor.pick('windows', ['midday', 'afternoon']);
  await visitor.press('Seal my limits');
  await visitor.until("!$('#work form')");
}

test('a real ride: two trucks, four small shops, six browsers, from the neighbor search to agreed', async () => {
  const people = { small1: await person() };
  const starter = people.small1;
  await starter.visit();
  await starter.run("$('#town').value = 'Selden, Kansas'; $('#search .button').click()");
  await starter.until("!$('#pay').hidden");
  await starter.run("const type = (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event('input', { bubbles: true })); }; type('#sum-cases', '14'); type('#sum-order', '420'); type('#sum-miles', '21'); $('#start-ride').click()");
  assert.equal(await starter.run('return document.activeElement.name'), 'small1.name');
  assert.equal(await starter.run(`return ['truck1.name', 'truck1.town', 'small1.town', 'small1.miles.truck1'].map((n) => $('[name="' + n + '"]').value).join()`), 'Jamboree Foods,Hoxie,Selden,21');
  await starter.press('Start the ride');
  assert.equal(await starter.run('return document.activeElement.name'), 'truck1.truckDays');
  assert.match(await starter.text('#plan'), /Pick 1 to 3 truck days\.[\s\S]*Type the name of the shop\./);
  await starter.shot('plan-wrong', '#ride-more');
  const days = (id, day) => starter.run(`[...document.querySelectorAll('[name="${id}.truckDays"]')].find((i) => i.nextSibling.textContent === '${day}').click()`);
  await days('truck1', 'Tue');
  await starter.type('small1.name', 'Selden <i>Grocery</i>');
  await starter.press('Start the ride');
  assert.match(await starter.text('#plan-small1-name-e'), /Use up to 60 letters/);
  await starter.type('small1.name', 'jamboree foods');
  await starter.press('Start the ride');
  assert.equal(await starter.text('#plan-small1-name-e'), 'Another shop in this ride has this name. Make them different.');
  assert.equal(await starter.run('return document.activeElement.name'), 'small1.name');
  await starter.type('small1.name', "Fern's Grocery");
  await starter.press('Add a truck stop');
  await starter.type('truck2.name', 'Pine Foods');
  await starter.type('truck2.town', 'Esker');
  await days('truck2', 'Fri');
  for (const id of ['small2', 'small3', 'small4']) {
    await starter.press('Add a small shop');
    await starter.type(`${id}.name`, `Corner Store ${id.at(-1)}`);
    await starter.type(`${id}.town`, 'Dover');
  }
  assert.equal(await starter.run("return $('[name=\"small4.miles.truck2\"]').labels[0].textContent"), 'Road miles to Pine Foods, one way');
  for (const [id, near, far] of [['small1', '21', '90'], ['small2', '9.5', '90'], ['small3', '90', '7'], ['small4', '90', '11']]) {
    await starter.type(`${id}.miles.truck1`, near);
    await starter.type(`${id}.miles.truck2`, far);
  }
  await starter.shot('plan', '#ride-more');
  await starter.press('Start the ride');
  await starter.status('0 of 6 shops have sealed their limits.');
  assert.equal(await starter.run(`return $('#work [name=cases]').value + ' ' + $('#work [name=orderCents]').value`), '14 420', 'part 2 already knew these');
  await starter.shot('ride-real-start');

  assert.match(await starter.text('#work'), /Then they are deleted, but a locked copy can stay in Cloudflare's backup for 30 days\. Your cases and order value stay on the deal's slip\. If you seal last, nothing else is stored\.\s+Seal my limits/, 'said before sealing');
  const links = await starter.run("return Object.fromEntries([...document.querySelectorAll('#pass input')].map((i) => [i.id.slice(5), i.value]))");
  const words = "Fern's Grocery in Selden would like to add its weekly order to your truck. This page works out whether that pays. Nothing is agreed until everyone in the deal says yes.";
  assert.ok((await starter.text('#pass')).includes(words), 'the visitor sees what goes along with the link');
  await starter.run("Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => { window.copied = text; } } }); [...$('#pass-truck1').closest('.keep').querySelectorAll('button')].find((e) => e.textContent === 'Copy').click()");
  await starter.until('window.copied');
  assert.equal(await starter.run('return window.copied'), `${words}\n${links.truck1}`);
  assert.deepEqual(Object.keys(links).sort(), ['small2', 'small3', 'small4', 'truck1', 'truck2']);
  for (const [id, link] of Object.entries(links)) {
    people[id] = await person();
    await people[id].visit(link.slice(link.indexOf('#')), id === 'truck1' ? 390 : 1280);
    await people[id].until("$('#work form')");
    if (id === 'truck1') {
      const { top } = await people[id].place('#work .notice');
      assert.ok(top > 0 && top < 700, `the warning on a phone: ${top}`);
      await people[id].size(1280, 800);
    }
    assert.equal(await people[id].run('return location.href'), `${DOCK}/`, 'the key does not stay in the address bar');
    assert.match(await people[id].text('#work .notice'), id.startsWith('truck')
      ? /^Fern's Grocery in Selden, Corner Store 2 in Dover, Corner Store 3 in Dover, and Corner Store 4 in Dover would like to add their weekly orders to your truck or that of (Pine Foods in Esker|Jamboree Foods in Hoxie)\./
      : /^Jamboree Foods in Hoxie or Pine Foods in Esker could take in your weekly order with its own\./);
    assert.match(await people[id].text('#work .notice'), /A shop too small for the grocery truck adds its order to a neighbor's\. This page works out whether that pays, and nothing is agreed until everyone says yes\. Whoever sent you this link can answer for every other shop here\. Seal only if you know them\.$/);
  }
  await people.truck1.shot('ride-invited');
  assert.equal(await starter.run("return $('#ride-shops .shop-card__sign').textContent"), "Fern's Grocery");

  await sealWith(starter, small, ['tue', 'fri']);
  await starter.status('1 of 6 shops have sealed their limits.');
  assert.match(await starter.text('#work'), /Still to seal: Jamboree Foods, Pine Foods/);
  assert.match(await starter.text('#work'), /Nobody gets a text or an email, so look in again\. You can close this page and come back with your private link\./);
  assert.match(await starter.text('#own-link'), /Send it to nobody/);
  await starter.shot('ride-sealed');
  const own = await starter.link('#own-link-text');
  for (const id of ['small2', 'small3', 'small4']) await sealWith(people[id], small, ['tue', 'fri']);
  await sealWith(people.truck1, truck);
  await people.truck1.look();
  await people.truck1.status('5 of 6 shops have sealed their limits.');
  await sealWith(people.truck2, truck);

  await people.truck1.look();
  await people.truck1.status('There is a deal. The small shops answer first.');
  assert.match(await people.truck1.text('#work'), /You answer last/);
  assert.doesNotMatch(await people.truck1.text('#work'), /cases|\$/);
  await people.truck1.shot('ride-truck-waits');

  // The one who started comes back the next day in another browser, with only the private link.
  await starter.close();
  people.small1 = await person();
  await people.small1.visit(own.slice(own.indexOf('#')));
  await people.small1.status('There is a deal.');
  assert.match(await people.small1.text('#draw'), /It fits the fingerprint/);
  assert.equal(await people.small1.link('#own-link-text'), own);
  await people.small1.shot('ride-next-day');

  for (const id of ['small1', 'small2', 'small3', 'small4']) {
    await people[id].look();
    await people[id].until("$('#work .slip')");
    await people[id].press('Say yes');
    await people[id].until("$('#work').innerText.includes('You said yes. Still to answer')");
  }
  await people.small1.shot('ride-said-yes');
  for (const id of ['truck1', 'truck2']) {
    await people[id].look();
    await people[id].until("$('#work').innerText.includes('One order, 28 cases')");
    if (id === 'truck1') await people[id].shot('ride-truck-decides');
    await people[id].press('Say yes');
    await people[id].status('Everyone said yes. The ride is on.');
  }
  for (const id of ['small1', 'small4']) {
    await people[id].look();
    await people[id].status('Everyone said yes. The ride is on.');
  }
  await people.small1.shot('ride-real-agreed');

  await people.small1.press('Call it off');
  await people.small1.run("$('#why-off').value = 'cooler'");
  await people.small1.shot('ride-why-off');
  await people.small1.press('Call it off');
  await people.small1.status('You called it off. The cooler broke.');
  await people.small1.shot('ride-canceled');
  await people.truck1.look();
  await people.truck1.status('A shop called it off. The cooler broke.');

  // A link that was used already.
  const late = await person();
  await late.visit(links.truck1.slice(links.truck1.indexOf('#')));
  await late.until("$('#work').innerText.includes('This link no longer opens the shop')");
  assert.doesNotMatch(await late.text('#ride'), /before you sealed/, 'this browser kept no fingerprint from before');
  await late.shot('ride-locked');
  for (const visitor of [...Object.values(people), late]) await visitor.close();
});

test('without a connection nothing is lost, and the page looks again by itself', async () => {
  const fern = await person();
  await fern.visit();
  await fern.press('Start a real ride');
  await fern.press('Start the ride');
  assert.equal(await fern.run("return document.querySelectorAll('#plan .field__error:not([hidden])').length"), 6);
  for (const [name, value] of Object.entries({ 'truck1.name': 'Mill Market', 'truck1.town': 'Ansel', 'small1.name': 'Fern Grocery', 'small1.town': 'Corin', 'small1.miles.truck1': '12' })) await fern.type(name, value);
  await fern.run("$('[name=\"truck1.truckDays\"]').click()");
  await fern.offline(true);
  await fern.press('Start the ride');
  await fern.until("$('.plan__answer .notice')");
  assert.equal(await fern.run("return $('[name=\"small1.name\"]').value"), 'Fern Grocery');
  await fern.offline(false);
  await fern.press('Start the ride');
  await fern.until("$('#work form')");
  const invite = await fern.link('#pass-truck1');

  for (const [name, value] of Object.entries(small)) await fern.type(name, value);
  await fern.pick('days', ['mon']);
  await fern.pick('windows', ['midday']);
  await fern.offline(true);
  await fern.press('Seal my limits');
  await fern.until("$('#work .notice--stop')");
  assert.match(await fern.text('#work .notice--stop'), /The dock did not answer\.\s*Your numbers are still in the form\. Seal them again: sealing twice counts once\./);
  await fern.shot('ride-no-answer');
  await fern.offline(false);
  await fern.press('Seal my limits');
  await fern.status('1 of 2 shops have sealed their limits.');

  // The same tab loads the page again.
  await fern.go(`${DOCK}/`);
  await fern.status('1 of 2 shops have sealed their limits.');
  await fern.offline(true);
  await fern.look();
  await fern.until("$('#ride-notice .notice--stop')");
  assert.match(await fern.text('#ride-notice'), /This is how it stood/);
  await fern.shot('ride-look-failed');
  await fern.offline(false);
  await fern.until("!$('#ride-notice .notice')");

  // The link is opened without a connection to the dock: it is kept, and opens once the dock answers.
  const mill = await person();
  await mill.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/*' }] });
  mill.on(({ method, params }) => { if (method === 'Fetch.requestPaused') mill.send('Fetch.failRequest', { requestId: params.requestId, errorReason: 'Failed' }).catch(() => {}); });
  await mill.visit(invite.slice(invite.indexOf('#')));
  await mill.until("$('#ride-notice .notice--stop')");
  assert.match(await mill.text('#ride-notice'), /Your link is kept in this browser/);
  await mill.shot('ride-opening-failed');
  await mill.send('Fetch.disable');
  await mill.press('Look again');
  await sealWith(mill, truck);
  await mill.status('There is a deal. The small shops answer first.');
  // Nobody presses anything here.
  const started = Date.now();
  while (Date.now() - started < 25_000 && !await fern.run("return !!$('#work .slip')")) await fern.sleep(500);
  assert.ok(await fern.run("return !!$('#work .slip')"), 'the deal shows by itself');
  await fern.close();
  await mill.close();
});

test('nothing was asked of another site, and no script failed', () => {
  assert.deepEqual(outside, []);
  assert.deepEqual(errors, []);
});
