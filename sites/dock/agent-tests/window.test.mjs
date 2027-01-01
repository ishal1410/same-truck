// What the dock shares with other sites, in a real Chrome against the real server. A small page on each shop's address
// calls the dock with the kit's own code, as a shop's page does.
// node --test sites/dock/agent-tests/window.test.mjs
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { after, before, test } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { audit } from '../page-tests/audit.mjs';
import { DOCK, startDock } from '../page-tests/dock.mjs';

const at = (path) => fileURLToPath(new URL(path, import.meta.url));
const { plum: PLUM, bell: BELL } = JSON.parse(readFileSync(at('../../../sites.config.json'), 'utf8')).local;
// The same server under another name is another site to the browser, and none of the four shops.
const STRANGER = PLUM.replace('localhost', '127.0.0.1');
const TICKET = /^[0-9a-f]{32}\.plum$/;
// Typed in the form, and never to be seen outside the dock
const TYPED = { cases: '17', orderCents: '523', maxCostCents: '4.11', maxMiles: '37' };
const SECRET = /\b17 cases|523|4\.11|\b411\b|\b37 miles|[Hh]ash|key=|termsId|undefined|null|NaN|[0-9a-f]{32}/;

// ---- The calling pages

const CALLER = `<!doctype html><title>A shop</title><script type="module">
import { ActionRegistry } from '/runtime/actions.js';
import { registerRemoteActions } from '/runtime/action-transport.js';
const registry = new ActionRegistry();
await registerRemoteActions(registry, { base: '${DOCK}', network: 'same_truck' }, { brand: 'Same Truck', actions: { version: 1, bridge: './bridge/action-bridge.html' } });
window.shared = [...registry.entries.values()];
window.call = async (name, args, slyData) => {
  const entry = shared.find((each) => each.name === name);
  [window.receipt] = await registry.execute([{ entry, args, slyData }], async () => true, crypto.randomUUID());
  return receipt;
};
</script>`;
const callers = [PLUM, BELL].map((address) => createServer((asked, reply) => {
  const isCode = asked.url.startsWith('/runtime/');
  reply.setHeader('Content-Type', isCode ? 'text/javascript' : 'text/html');
  reply.end(isCode ? readFileSync(at(`../../../vendor/agentify-website${asked.url}`)) : CALLER);
}).listen(new URL(address).port));

// ---- One Chrome. Every person has a browser of their own, and windows that a page opens can be used like pages.

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const errors = [];
let send;
let people = 0;
let stopDock;
let stopChrome;
const pages = new Map();

async function openChrome() {
  const dir = mkdtempSync(join(tmpdir(), 'same-truck-window-'));
  const chrome = spawn(CHROME, ['--headless=new', `--user-data-dir=${dir}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--disable-background-networking', '--disable-component-update', '--disable-sync', '--force-color-profile=srgb', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore', windowsHide: true });
  const file = join(dir, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !(existsSync(file) && readFileSync(file, 'utf8').includes('\n')); i++) await pause(100);
  const [port, path] = readFileSync(file, 'utf8').split('\n');
  const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((done) => { socket.addEventListener('open', done); });
  const waiting = new Map();
  let last = 0;
  send = (method, params = {}, sessionId) => new Promise((yes, no) => {
    last += 1;
    waiting.set(last, { yes, no });
    socket.send(JSON.stringify({ id: last, method, params, sessionId }));
  });
  socket.addEventListener('message', ({ data }) => {
    const { id, result, error, method, params, sessionId } = JSON.parse(data);
    if (id) {
      const { yes, no } = waiting.get(id);
      waiting.delete(id);
      if (error) no(new Error(error.message)); else yes(result);
    } else if (method === 'Target.attachedToTarget') {
      if (params.targetInfo.type === 'page') pages.set(params.targetInfo.targetId, pageOf(params));
      else send('Runtime.runIfWaitingForDebugger', {}, params.sessionId).catch(() => {});
    } else if (method === 'Target.detachedFromTarget') {
      const gone = [...pages.values()].find((page) => page.sessionId === params.sessionId);
      if (gone) gone.closed = true;
    } else if (method === 'Fetch.requestPaused') {
      [...pages.values()].find((page) => page.sessionId === sessionId).onRequest(params);
    } else if (method === 'Runtime.exceptionThrown') {
      errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    } else if (method === 'Log.entryAdded' && params.entry.source === 'security') {
      errors.push(params.entry.text);
    }
  });
  await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  return async () => {
    await Promise.race([send('Browser.close').catch(() => {}), pause(1000)]);
    socket.close();
    // A crash helper can stay behind and lock the profile. Stop what still runs on this profile, and nothing else.
    spawnSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*${basename(dir)}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`], { windowsHide: true, timeout: 30000 });
    chrome.kill();
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* Windows can hold the files for minutes. */ }
  };
}

function pageOf({ sessionId, targetInfo }) {
  const tell = (method, params) => send(method, params, sessionId);
  const evaluate = async (expression) => {
    const { result, exceptionDetails } = await tell('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const page = {
    sessionId, context: targetInfo.browserContextId, closed: false, tell,
    run: (code) => evaluate(`(async () => { const $ = (s) => document.querySelector(s); ${code} })()`),
    async until(condition, times = 200) {
      for (let i = 0; i < times; i++) { if (await page.run(`return !!(${condition})`).catch(() => false)) return; await pause(50); }
      assert.fail(`never came true: ${condition}\n${await page.words()}`);
    },
    words: () => page.run('return document.body.innerText'),
    // The words on the page, wherever its lines break
    says: (words) => page.until(`document.body.innerText.replace(/\\s+/g, ' ').includes(${JSON.stringify(words)})`),
    async press(words) {
      const find = `[...document.querySelectorAll('button')].find((e) => e.checkVisibility() && !e.disabled && e.textContent.trim() === ${JSON.stringify(words)})`;
      await page.until(find);
      await page.run(`${find}.click()`);
    },
    type: (typed) => page.run(`for (const [name, value] of Object.entries(${JSON.stringify(typed)})) { const i = [...document.getElementsByName(name)].find((e) => e.checkVisibility()); i.value = value; i.dispatchEvent(new Event('input', { bubbles: true })); }`),
    // Answers requests to the dock's server that match: with a status and a text, or, for null, not at all.
    async answer(match, status, text = '') {
      await tell('Fetch.enable', { patterns: [{ urlPattern: `${DOCK}/api/${match}` }] });
      page.onRequest = ({ requestId }) => (status
        ? tell('Fetch.fulfillRequest', { requestId, responseCode: status, body: Buffer.from(text).toString('base64') })
        : tell('Fetch.failRequest', { requestId, errorReason: 'ConnectionFailed' }));
    },
    // The same state at the size of the kit's window and of a phone: readable, nothing cut off, big enough to tap; and a picture.
    async shot(name) {
      for (const [width, height] of [[700, 650], [360, 740]]) {
        await tell('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
        await pause(100);
        assert.deepEqual(await evaluate(`(${audit})()`), [], `${name} at ${width}`);
        assert.doesNotMatch(await page.words(), /\b(null|undefined|NaN)\b|\[object|%[A-Z]+%/, name);
        await page.run('scrollTo(0, 0)');
        const clip = { x: 0, y: 0, width, height: await page.run('return document.documentElement.scrollHeight'), scale: 1 };
        const { data } = await tell('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip });
        writeFileSync(at(`shots/${name}-${width}.png`), Buffer.from(data, 'base64'));
      }
      await tell('Emulation.clearDeviceMetricsOverride');
    },
  };
  // All at once: a new window stands still until the last of these, and may answer none of them before it.
  page.ready = Promise.all([
    ...['Page', 'Runtime', 'Log', 'Network'].map((domain) => tell(`${domain}.enable`)),
    tell('Network.setExtraHTTPHeaders', { headers: { 'CF-Connecting-IP': `198.51.100.${people}` } }),
    tell('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }),
    tell('Runtime.runIfWaitingForDebugger'),
  ]);
  page.ready.catch(() => {});
  return page;
}

/** A person with a browser of their own, on the page at this address. */
async function person(address = PLUM) {
  people += 1;
  const { browserContextId } = await send('Target.createBrowserContext');
  const visit = async (url) => {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
    const page = pages.get(targetId);
    await page.ready;
    await page.tell('Page.navigate', { url });
    return page;
  };
  const chat = await visit(address);
  // The first page of a cold browser can take longer than ten seconds when the computer is short of memory.
  await chat.until('window.call', 800);
  const windows = () => [...pages.values()].filter((page) => page.context === browserContextId && page !== chat && !page.closed && !page.visited);
  const me = {
    chat,
    visit: async (url) => { const page = await visit(url); page.visited = true; return page; },
    read: (name, args = {}, ticket) => chat.run(`return call('${name}', ${JSON.stringify(args)}, ${JSON.stringify(ticket ? { ride_ticket: ticket } : {})})`),
    // The agent calls, the visitor presses the kit's button, and the dock's window is there.
    ask: (ticket, shop = 'plum') => chat.run(`window.receipt = null; call('open_ride_window', { shop: '${shop}' }, ${JSON.stringify(ticket ? { ride_ticket: ticket } : {})})`),
    async open(ticket, shop, change = () => {}) {
      me.ask(ticket, shop);
      await chat.press('Open action site');
      for (let i = 0; i < 100 && !windows().length; i++) await pause(50);
      const [dock] = windows();
      await dock.ready;
      await change(dock);
      return dock;
    },
    // The next page that opens beside this one
    async next(from) {
      for (let i = 0; i < 100 && windows().length < 2; i++) await pause(50);
      const page = windows().find((each) => each !== from);
      await page.ready;
      return page;
    },
    // What the chat gets once the window is done
    async receipt() {
      await chat.until('window.receipt');
      return chat.run('return receipt');
    },
    close: () => send('Target.disposeBrowserContext', { browserContextId }),
  };
  return me;
}

before(async () => {
  mkdirSync(at('shots'), { recursive: true });
  stopDock = await startDock();
  stopChrome = await openChrome();
});
after(async () => {
  for (const caller of callers) caller.close();
  await stopChrome?.();
  await stopDock?.();
});

const seal = async (dock) => {
  await dock.until("$('#work form')");
  await dock.type(TYPED);
  await dock.press('Seal my limits');
  await dock.says('Your deal');
};
const answered = async (someone) => {
  const { status, result, slyData } = await someone.receipt();
  assert.equal(status, 'succeeded');
  assert.doesNotMatch(JSON.stringify(result), SECRET);
  return { ...result, ticket: slyData?.ride_ticket };
};

// ---- The tests

test('any site gets the two reads about stores and cost; only the four shops get the ride', async () => {
  const stranger = await person(STRANGER);
  assert.deepEqual(await stranger.chat.run('return shared.map(({ name, effect }) => [name, effect])'), [['find_neighbors', 'read'], ['work_out_cost', 'read']]);
  const { result: found } = await stranger.read('find_neighbors', { town: 'Selden', state: 'Kansas' });
  assert.equal(found.ok, true);
  assert.equal(found.town, 'Selden, KS');
  const { result: cost } = await stranger.read('work_out_cost', { cases: 14, orderDollars: 420, miles: 18, feeDollars: 1.25 });
  assert.match(cost.onTopOfTheGoods, /^\$45\.04 a week, /);
  await stranger.close();
  const bell = await person(BELL);
  assert.deepEqual(await bell.chat.run('return shared.map(({ name, effect }) => [name, effect])'), [
    ['find_neighbors', 'read'], ['work_out_cost', 'read'], ['get_my_ride', 'read'], ['open_ride_window', 'irreversible'],
  ]);
  await bell.close();
});

test('from the form to everyone\'s yes in the window; the chat gets what came out and a ticket', async () => {
  const plum = await person();
  const dock = await plum.open();
  await dock.until("$('#work form')");
  const words = await dock.words();
  assert.match(words, new RegExp(`Plum Hollow Grocery asked for this window, from ${new URL(PLUM).host}\\.`));
  assert.match(words, /Your limits stay with the dock\./);
  assert.match(words, /Closes by itself in 2:[0-3]\d at most/);
  assert.match(words, /Sample ride[\s\S]*You play Plum Hollow Grocery/);
  assert.equal(await dock.run('return document.activeElement.textContent'), 'Your limits');
  assert.equal(await dock.run("return ['.street', '#leave', '#ride-more', '#ride-record'].some((part) => $('#ride ' + part)?.checkVisibility() ?? $(part).checkVisibility())"), false);
  await dock.shot('window-form');
  // On a phone too, the way back stands beside the clock.
  await dock.tell('Emulation.setDeviceMetricsOverride', { width: 360, height: 740, deviceScaleFactor: 1, mobile: false });
  assert.ok(await dock.run("return $('.window__bar .button').offsetTop < $('.window__bar [role=timer]').offsetTop"));
  await dock.tell('Emulation.clearDeviceMetricsOverride');
  await seal(dock);
  await dock.says('17 cases, $523');
  await dock.shot('window-deal');
  assert.equal(await dock.run("return [...document.querySelectorAll('.slip button')].find((e) => e.textContent === 'Say yes').className"), 'button', 'the lit one: this window has no agent to ask');
  await dock.press('Say yes');
  await dock.says('Everyone said yes. The ride is on.');
  await dock.until("[...document.images].every((image) => image.naturalWidth > 0)");
  await dock.shot('window-agreed');
  // Every button leads somewhere: the letter is on the dock's page, and other shops and the assistant are not in this window.
  assert.deepEqual(await dock.run("return ['Play another shop', 'Have the AI agent ask', 'All rides'].filter((words) => [...document.querySelectorAll('button')].some((e) => e.checkVisibility() && e.textContent.startsWith(words)))"), []);
  await dock.press('Write to the wholesaler');
  const onPage = await plum.next(dock);
  await onPage.says('Everyone said yes. The ride is on.');
  onPage.visited = true;
  await dock.press('Back to the chat');
  const answer = await answered(plum);
  assert.equal(answer.ok, true);
  assert.equal(answer.status, 'agreed');
  assert.equal(answer.whatHappened, `Everyone said yes. The ride is on. The deal: ${answer.terms.pickUp}, ${answer.terms.fee}.`);
  assert.match(answer.terms.pickUp, /^(Tuesday|Thursday) (midday|afternoon) at (Bell & Daughters Market in Bell Crossing|Cottonwood Foods in Cotton Draw)$/);
  assert.match(answer.terms.fee, /^\$\d\.\d\d a case$/);
  assert.match(answer.terms.drive, /^\$(27\.54|33\.66) a week$/);
  assert.match(answer.ticket, TICKET);
  await pause(300);
  assert.equal(dock.closed, true);

  // The next call goes on with the same ride, and the key is still in the dock's own storage.
  const again = await plum.open(answer.ticket);
  await again.says('Everyone said yes. The ride is on.');
  await again.press('Call it off');
  await again.press('Call it off');
  await again.says('You called it off.');
  await again.shot('window-canceled');
  await again.press('Back to the chat');
  const off = await answered(plum);
  assert.deepEqual([off.status, off.whatHappened, off.terms, off.ticket], ['canceled', 'You called it off.', undefined, answer.ticket]);

  // A ride that is over leads to a new one, with a new ticket.
  const third = await plum.open(answer.ticket);
  await third.press('Try again');
  await third.until("$('#work form')");
  await third.press('Back to the chat');
  const fresh = await answered(plum);
  assert.equal(fresh.status, 'open');
  assert.match(fresh.whatHappened, /Nothing is sealed for Plum Hollow Grocery yet\./);
  assert.match(fresh.ticket, TICKET);
  assert.notEqual(fresh.ticket, answer.ticket);
  await plum.close();
});

test("the window is always for the shop whose site asked, also when its agent names another", async () => {
  const plum = await person();
  const dock = await plum.open(undefined, 'bell');
  await dock.says('You play Plum Hollow Grocery');
  await dock.press('Back to the chat');
  assert.match((await answered(plum)).ticket, TICKET);
  await plum.close();
});

test('the shop where the truck stops gets its own form and a deal without case counts in the chat', async () => {
  const bell = await person(BELL);
  const dock = await bell.open(undefined, 'bell');
  await dock.says('Your lowest fee');
  assert.match(await dock.words(), /Bell & Daughters Market asked for this window/);
  await dock.press('Seal my limits');
  await dock.says('Your deal');
  await dock.press('Back to the chat');
  const { result } = await bell.receipt();
  assert.equal(result.status, 'deal');
  assert.match(result.terms.pickUp, /^Tuesday (midday|afternoon) at Bell & Daughters Market in Bell Crossing$/);
  assert.deepEqual(result.terms.smallShops.length > 0, true);
  assert.doesNotMatch(JSON.stringify(result), /cases|\$\d{3}|[Hh]ash|undefined|null/);
  await bell.close();
});

test('what was in the way, in words, and the ride as the public sees it', async () => {
  const plum = await person();
  const none = await plum.read('get_my_ride');
  assert.deepEqual(none.result, { ok: false, reason: 'There is no ride in this chat yet. Open the ride window to start one.' });
  const dock = await plum.open();
  await dock.until("$('#work form')");
  await dock.type({ maxCostCents: '2.00' });
  await dock.press('Seal my limits');
  await dock.says('Your own limits rule out every deal here.');
  await dock.shot('window-none');
  await dock.press('Back to the chat');
  const answer = await answered(plum);
  assert.equal(answer.status, 'none');
  assert.match(answer.whatHappened, /^Your own limits rule out every deal here\. Change this: cost\. What can help: .*a higher top cost\.$/);
  const { result, slyData } = await plum.read('get_my_ride', {}, answer.ticket);
  assert.equal(slyData, undefined);
  assert.equal(result.ok, true);
  assert.equal(result.shop, 'Plum Hollow Grocery');
  assert.deepEqual(result.sealed.toSorted(), ['Bell & Daughters Market', 'Cottonwood Foods', 'Plum Hollow Grocery', 'Tansy Corner Store']);
  assert.deepEqual(result.notSealedYet, []);
  assert.match(result.whatHappened.join(' '), /The ride was started\..*You sealed your limits\..*The dock worked out the deals\./);
  assert.match(result.whereToSee, /Open the ride window/);
  assert.doesNotMatch(JSON.stringify(result), SECRET);
  for (const ticket of ['nonsense', `${'0'.repeat(32)}.plum`]) {
    const unknown = await plum.read('get_my_ride', {}, ticket);
    assert.deepEqual(unknown.result, { ok: false, reason: "The dock does not know this ride: it deletes rides some time after they end." });
  }
  await plum.close();
});

test('a window closed halfway tells the chat how the ride stood, and the next one goes on from there', async () => {
  const plum = await person();
  const dock = await plum.open();
  await dock.until("$('#work form')");
  dock.tell('Page.close').catch(() => {});
  const answer = await answered(plum);
  assert.equal(answer.status, 'open');
  assert.match(answer.whatHappened, /^The dock's window was closed\. .*Nothing is sealed for Plum Hollow Grocery yet\./);
  const again = await plum.open(answer.ticket);
  await seal(again);
  again.tell('Page.close').catch(() => {});
  const sealed = await answered(plum);
  assert.deepEqual([sealed.status, sealed.ticket], ['deal', answer.ticket]);
  // The chat has to say whose turn it is: nobody else tells the owner.
  const yours = /Your own yes is still missing\. To say yes or to call it off, open the ride window again\. Sealed limits cannot be changed in this ride\./;
  assert.match(sealed.whatHappened, yours);
  const { result: seen } = await plum.read('get_my_ride', {}, sealed.ticket);
  assert.match(seen.whatHappened.join(' '), /You have not said yes to a deal\. The dock sends no messages, so look in the ride window\.$/);
  assert.match(sealed.whatHappened, /^The dock's window was closed\. There is a deal\./);
  // Closed while the yes is on its way: nobody can say whether it arrived.
  const third = await plum.open(sealed.ticket);
  await third.says('Say yes');
  await third.tell('Fetch.enable', { patterns: [{ urlPattern: '*/approve' }] });
  third.onRequest = () => {};
  await third.press('Say yes');
  third.tell('Page.close').catch(() => {});
  assert.match((await answered(plum)).whatHappened, /^The dock's window was closed\. The last step may or may not have arrived\. Before it: There is a deal\./);
  await plum.close();
});

test('a slow typist is warned, and the window answers by itself before the kit ends the call', async () => {
  const plum = await person();
  const dock = await plum.open();
  await dock.until("$('#work form')");
  await dock.run('const real = Date.now; Date.now = () => real() + 121000');
  await dock.until("$('.window__soon')?.textContent === 'Less than 30 seconds left. What is not sealed by then is not kept.'");
  await dock.shot('window-soon');
  await dock.run('const real = Date.now; Date.now = () => real() + 30000');
  const answer = await answered(plum);
  assert.equal(answer.status, 'open');
  assert.match(answer.whatHappened, /^The dock's window closed by itself, because its time was up\. .*Nothing is sealed for Plum Hollow Grocery yet\. What was typed there is not kept\.$/);
  assert.match(answer.ticket, TICKET);
  await plum.close();
});

test('when the kit ends the call first, the next call goes on with what was sealed', async () => {
  const plum = await person();
  // As when the visitor took long to press "Open": the kit's time is over while the window still counts down.
  const patience = (ms) => plum.chat.run(`shared.find(({ name }) => name === 'open_ride_window').timeoutMs = ${ms}`);
  await patience(6000);
  await seal(await plum.open());
  assert.match((await plum.receipt()).error, /^Action timed out/);
  await patience(180_000);
  const next = await plum.open();
  await next.says('Your deal');
  await next.press('Back to the chat');
  const answer = await answered(plum);
  assert.equal(answer.status, 'deal');
  assert.match(answer.ticket, TICKET);
  // Now the chat knows. A call without a ticket is a new chat, and gets a new ride.
  const fresh = await plum.open();
  await fresh.until("$('#work form')");
  await plum.close();
});

test('two windows for one shop: the one that ends first leaves the note about the other', async () => {
  const plum = await person();
  const first = await plum.open();
  plum.ask();
  await plum.chat.press('Open action site');
  const second = await plum.next(first);
  await seal(first);
  await seal(second);
  const note = () => second.run("return Object.values(JSON.parse(localStorage.getItem('same-truck.unheard') ?? '{}'))");
  const [mine] = await note();
  await first.press('Back to the chat');
  await pause(500);
  assert.deepEqual(await note(), [mine]);
  await plum.chat.run('window.receipt = null');
  await second.press('Back to the chat');
  assert.equal((await answered(plum)).ticket, mine);
  await plum.close();
});

test('a blocked window: the kit says so, and nothing starts', async () => {
  const plum = await person();
  // A headless Chrome blocks nothing. A browser that does gives the page no window.
  await plum.chat.run('window.open = () => null');
  plum.ask();
  await plum.chat.press('Open action site');
  await plum.chat.says('Allow popups for this page, then try again.');
  await plum.chat.press('Cancel');
  const { status, error } = await plum.receipt();
  assert.deepEqual([status, error], ['unknown', 'Action window cancelled; action not started.']);
  await plum.close();
});

test('a used-up day ends in one true sentence, in the window and in the chat', async () => {
  const plum = await person();
  for (const [text, says] of [
    ['<html>Error 1027</html>', "Rides open again at midnight UTC. Today's free requests are used up. Nothing is lost, and the rest of the dock's page still works."],
    ['{"ok":false,"reason":"the dock has started all the sample rides it can today: new ones open at midnight UTC"}', 'The dock has started all the sample rides it can today: new ones open at midnight UTC.'],
  ]) {
    const dock = await plum.open(undefined, 'plum', (page) => page.answer('rides', 429, text));
    await dock.says(says);
    await dock.shot('window-used-up');
    await dock.press('Back to the chat');
    const { ticket, ...answer } = await answered(plum);
    assert.deepEqual([answer, ticket], [{ ok: false, reason: says }, undefined]);
  }
  await plum.close();
});

test('no answer from the dock: say so, and try again from the window', async () => {
  const plum = await person();
  const dock = await plum.open(undefined, 'plum', (page) => page.answer('rides', null));
  await dock.says('The dock did not answer.');
  await dock.tell('Fetch.disable');
  await dock.press('Try again');
  await dock.until("$('#work form')");
  // A last look that fails: the chat hears how it stood before.
  await dock.answer('rides/*', null);
  await dock.press('Back to the chat');
  assert.match((await answered(plum)).whatHappened, /^The last step may or may not have arrived\. Before it: 3 of 4 shops have sealed their limits\./);
  await plum.close();
});

test('a ticket of no ride, of another shop, or of real shops ends in one plain sentence, and a new sample ride is one press away', async () => {
  const plum = await person();
  const post = (body) => fetch(`${DOCK}/api/rides`, { method: 'POST', headers: { Origin: DOCK, 'CF-Connecting-IP': '203.0.113.9' }, body: JSON.stringify(body) }).then((reply) => reply.json());
  const { id: bells } = await post({ sample: true, as: 'bell' });
  const { id: real } = await post({ hosts: [{ id: 'truck1', name: 'Mill', town: 'Ansel', truckDays: ['tue'] }], riders: [{ id: 'plum', name: 'Fern', town: 'Corin' }], miles: { plum: { truck1: 12 } } });
  const unknown = "The dock does not know this ride: it deletes rides some time after they end.";
  for (const [ticket, says] of [
    ['nonsense', unknown], [`${'0'.repeat(32)}.plum`, unknown], [`${bells}.other`, unknown],
    [`${bells}.bell`, "This chat's ride is for Bell & Daughters Market, not for Plum Hollow Grocery."],
    [`${real}.plum`, "This chat's ride has real shops, and this window shows sample rides only."],
  ]) {
    const dock = await plum.open(ticket);
    await dock.says(says);
    await dock.press('Back to the chat');
    const { ticket: given, ...answer } = await answered(plum);
    assert.deepEqual([answer, given], [{ ok: false, reason: says }, undefined], ticket);
  }
  const dock = await plum.open('nonsense');
  await dock.says(unknown);
  await dock.shot('window-unknown');
  await dock.press('Start a new sample ride');
  await dock.until("$('#work form')");
  await dock.press('Back to the chat');
  assert.match((await answered(plum)).ticket, TICKET);
  await plum.close();
});

test('without the key in this browser the window asks for the private link', async () => {
  const plum = await person();
  const dock = await plum.open();
  await seal(dock);
  const link = await dock.run("return $('#own-link-text').value");
  assert.ok(link.startsWith(`${DOCK}/#ride=`));
  // The way on after the time is up: the dock's own page, in a tab of its own
  assert.equal(await dock.run("return [...document.links].find((a) => a.textContent === \"Open this ride on the dock's page\").href"), link);
  await dock.press('Back to the chat');
  const { ticket } = await answered(plum);

  const other = await person();
  const asks = await other.open(ticket);
  await asks.says('This browser does not hold the key to this ride.');
  assert.equal(await asks.run("return $('#link-e').checkVisibility()"), false);
  await asks.shot('window-link');
  const paste = async (text) => { await asks.type({ link: text }); await asks.press('Open my ride'); };
  await paste('https://example.com/');
  await asks.says('This is not the private link of this ride.');
  await paste(link.replace(/key=..../, 'key=0000'));
  await asks.says('This link does not open this ride.');
  await paste(link);
  await asks.says('Your deal');
  await asks.press('Back to the chat');
  const answer = await answered(other);
  assert.deepEqual([answer.status, answer.ticket], ['deal', ticket]);

  // Nothing was sealed, so there is no private link to ask for.
  const early = await plum.open();
  await early.until("$('#work form')?.checkVisibility()");
  await early.press('Back to the chat');
  const lost = await other.open((await answered(plum)).ticket);
  await lost.says('This browser does not hold the key to this ride, and Plum Hollow Grocery has sealed nothing in it.');
  await lost.press('Start a new sample ride');
  await lost.until("$('#work form')?.checkVisibility()");
  await plum.close();
  await other.close();
});

test('no script error and no blocked file in any window', () => {
  assert.deepEqual(errors, []);
});
