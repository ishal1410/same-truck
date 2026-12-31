// What the stand-ins cannot show: the assistant in the real page, in a headless Chrome, against the real local server.
// It uses the helpers of page-tests/. node --test sites/dock/agent-tests/in-browser.test.mjs
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { errors, person, start, stop } from '../page-tests/people.mjs';

before(start);
const timeout = 45_000;
after(stop);

// Runs an action the way the runtime does when an agent calls it, dialog included. -> its receipt
const TOOLS = `
  window.act = async (name, args = {}) => {
    const { engine } = window.__nsweb;
    const { ref, effect } = engine.actions.catalog({ base: engine.top.base, network: engine.top.network.name }).find((entry) => entry.name === name);
    try {
      const receipts = await engine.actions.execute(engine.actions.prepare({ kind: 'action', action: ref, arguments: args }), effect === 'read' ? async () => true : engine.onActionConfirm, crypto.randomUUID());
      return receipts ? receipts[0] : 'declined';
    } catch (error) { return 'refused: ' + error.message; }
  };
  window.dialog = async () => { for (let i = 0; i < 40; i++) { const open = document.querySelector('dialog.assistant-review[open]'); if (open) return open; await new Promise((r) => setTimeout(r, 25)); } throw new Error('no dialog'); };
  window.press = (open, words) => [...open.querySelectorAll('button')].find((button) => button.textContent === words).click();
  // The whole page but these parts: what it says, what is typed, what is hidden.
  window.page = (...but) => {
    const copy = document.querySelector('main').cloneNode(true);
    const typed = [...document.querySelectorAll('main input, main select, main textarea')].filter((field) => !but.some((part) => field.closest(part))).map((field) => [field.name, field.value, field.checked]);
    for (const part of ['#assistant', ...but]) copy.querySelector(part)?.remove();
    return JSON.stringify([copy.innerHTML, typed]);
  };`;

async function withAssistant(width) {
  const visitor = await person();
  await visitor.visit('', width);
  await visitor.until("$('#assistant-status').textContent === 'Assistant connected to this page.'");
  await visitor.run(TOOLS);
  await visitor.run("$('#ns-input').focus({ preventScroll: true }); $('#ns-input').scrollIntoView({ block: 'center' });");
  return visitor;
}
const act = (visitor, name, args) => visitor.run(`return await act('${name}', ${JSON.stringify(args ?? {})})`);
// Calls an action and answers its dialog with this button. -> {says: the dialog's text, receipt}
const answer = (visitor, name, args, words) => visitor.run(`const running = act('${name}', ${JSON.stringify(args ?? {})}); const open = await dialog(); const says = open.innerText;
  press(open, ${JSON.stringify(words)}); return { says, receipt: await running }`);
const inTheChat = async (visitor) => assert.equal(await visitor.run('return document.activeElement.id'), 'ns-input');

test('the assistant greets, and its reads show in part 2 only, without taking the focus', { timeout }, async () => {
  const visitor = await withAssistant();
  assert.match(await visitor.text('#ns-msgs'), /ask a sample shop's own site what no form asks/);
  await visitor.press('Play this shop');
  await visitor.until("$('#ride form.limits')");
  await visitor.type('cases', '17');
  await visitor.run("$('#ns-input').focus({ preventScroll: true })");
  const parts = "'#neighbors', '#pay'";
  const rest = await visitor.run(`return page(${parts})`);
  const { result: found } = await act(visitor, 'find_neighbors', { town: 'Selden', state: 'Kansas' });
  assert.equal(found.suggestion, 'Jamboree Foods in Hoxie, KS, 14.4 miles');
  const { result: cost } = await act(visitor, 'work_out_cost', { cases: 14, orderDollars: 420, miles: 21, feeDollars: 1.25 });
  assert.match(cost.onTopOfTheGoods, /^\$49\.63 a week/);
  assert.match(await visitor.text('#neighbors-heading'), /Selden, Kansas/);
  assert.match(await visitor.text('#sum-slip'), /\$49\.63/);
  const all = await visitor.run('return page()');
  for (const name of ['get_ride', 'get_letter']) assert.equal((await act(visitor, name)).status, 'succeeded');
  assert.equal(await visitor.run('return page()'), all, 'reading the ride or the letter changed the page');
  assert.equal(await visitor.run(`return page(${parts})`), rest, 'a read changed more than part 2');
  await inTheChat(visitor);
  await visitor.close();
});

test('the ready-made question about the cost works as the first thing on a fresh page', { timeout }, async () => {
  const visitor = await withAssistant();
  const { result: cost } = await act(visitor, 'work_out_cost', { cases: 14, orderDollars: 420, miles: 21, feeDollars: 1.25 });
  assert.match(cost.onTopOfTheGoods ?? JSON.stringify(cost), /^\$49\.63 a week/);
  assert.match(await visitor.text('#sum-slip'), /\$49\.63/);
  await visitor.close();
});

test('from start to calling off: every no leaves the page as it was, every yes shows on it', { timeout }, async () => {
  const visitor = await withAssistant(390);
  // An old complaint must not stay beside the new ride.
  await visitor.run("location.hash = '#ride=broken'");
  await visitor.until("$('#ride-notice .notice')");
  await visitor.run("$('#ns-input').focus({ preventScroll: true })");
  const steps = [
    ['start_ride', () => ({ kind: 'sample' }), 'Do not start', 'Start the ride', /You play\s+Plum Hollow Grocery/, "$('#ride form.limits') && !$('#ride-notice .notice')"],
    ['seal_limits', () => ({}), 'Not yet', 'Seal my limits', /Cases a week\s+17 cases/, "$('#ride .slip')"],
    ['approve_deal', async () => ({ termsId: await visitor.run("return (await act('get_ride')).result.ride.deal.termsId") }), 'Not yet', 'Say yes', /On top of your goods\s+\$/, "$('#ride .slip__stamp')"],
    ['cancel_ride', () => ({ reason: 'road' }), 'Keep it', 'Call it off', /The road is shut/, "$('#route [role=status]').textContent.startsWith('You called it off')"],
  ];
  for (const [name, args, decline, confirm, says, shown] of steps) {
    if (name === 'seal_limits') { await visitor.type('cases', '17'); await visitor.run("$('#ns-input').focus({ preventScroll: true })"); }
    const given = await args();
    const before = await visitor.run('return page()');
    const kept = await answer(visitor, name, given, decline);
    assert.equal(kept.receipt, 'declined');
    assert.match(kept.says, says);
    assert.equal(await visitor.run('return page()'), before, `${name}: a no changed the page`);
    await inTheChat(visitor);
    const { receipt } = await answer(visitor, name, given, confirm);
    assert.equal(receipt.status, 'succeeded', receipt.error);
    assert.equal(receipt.result.ok, true, receipt.result.reason);
    await visitor.until(shown);
    await inTheChat(visitor);
    assert.doesNotMatch(JSON.stringify(receipt), /17 cases|\$420/);
    const again = await visitor.run('return page()');
    assert.match(await act(visitor, name === 'start_ride' ? 'approve_deal' : name, name === 'start_ride' ? { termsId: 'x' } : given), /^refused: /);
    assert.equal(await visitor.run("return document.querySelectorAll('dialog[open]').length"), 0);
    assert.equal(await visitor.run('return page()'), again, `${name}: a refusal changed the page`);
  }
  await visitor.close();
});

test('the page works without the assistant: runtime missing, or site.js missing', { timeout }, async () => {
  for (const [missing, status] of [['*/runtime/index.js', 'The assistant could not load. You can still use the page directly.'], ['*/site.js', 'The assistant is not connected. Everything else on this page works without it.']]) {
    const visitor = await person();
    await visitor.send('Network.setBlockedURLs', { urls: [missing] });
    await visitor.visit('', 1280, `$('#assistant-status')?.textContent === ${JSON.stringify(status)}`);
    await visitor.run("$('#town').value = 'Selden, Kansas'; $('#search .button').click()");
    await visitor.until("!$('#neighbors').hidden");
    await visitor.press('Play this shop');
    await visitor.until("$('#ride form.limits')");
    await visitor.press('Seal my limits');
    await visitor.until("$('#ride .slip')");
    await visitor.press('Say yes');
    await visitor.until("$('#ride .slip__stamp')");
    await visitor.close();
  }
});

test('no script failed but the ones that were taken away', () => {
  assert.deepEqual(errors.filter((text) => !/Assistant startup failed/.test(text)), []);
});
