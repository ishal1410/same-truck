// The five sites together: built, served on this computer and used in a real Chrome, with a scripted model where the AI would be.
// node --test tests/links.test.mjs
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createPort } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { after, before, test } from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { serve, SITES } from './serve.mjs';

const root = join(import.meta.dirname, '..');
const DOCK = SITES.dock;
const temp = (name) => mkdtempSync(join(tmpdir(), `same-truck-${name}-`));
const SHOPS = Object.fromEntries(['plum', 'tansy', 'bell', 'cottonwood'].map((id) => [id, JSON.parse(readFileSync(join(root, 'kit/shops', `${id}.json`), 'utf8'))]));
const idOf = (name) => Object.keys(SHOPS).find((id) => SHOPS[id].name === name);
const timeout = 60_000;

// Limits that turn up nowhere else, so that a plain search finds any that gets out.
const TYPED = { cases: '67', orderCents: '1387', maxCostCents: '4.13', maxMiles: '71' };
const SAMPLE_LIMITS = {
  plum: { cases: 63, orderCents: 48900, maxCostCents: 391, days: ['thu'], windows: ['morning', 'midday', 'afternoon'], maxMiles: 74 },
  tansy: { cases: 61, orderCents: 105300, maxCostCents: 263, days: ['tue', 'wed', 'thu'], windows: ['morning', 'midday', 'afternoon'], maxMiles: 73 },
  bell: { roomCases: 167, minFeeCents: 81, maxBillCents: 443700, days: ['tue'], windows: ['midday', 'afternoon'] },
  cottonwood: { roomCases: 163, minFeeCents: 133, maxBillCents: 271900, days: ['thu'], windows: ['afternoon'] },
};
const LIMITS = /\b(67|71|63|74|61|73|167|163|413|391|263|133|4\.13|3\.91|2\.63|0?\.81|1\.33|1,?387|138700|489|48900|1,?053|105300|4,?437|443700|2,?719|271900)\b/;

// ---- What each part was asked, and every secret the dock and its pages exchanged

const asked = { plum: [], tansy: [], bell: [], cottonwood: [] };
const modelAsked = [];
const chats = [];
const errors = [];
const secrets = new Map();
let dockLog = '';

function noteSecrets(value) {
  if (!value || typeof value !== 'object') return;
  for (const [name, inside] of Object.entries(value)) {
    // Its first name stays: a key comes as an invite key and is sent back later.
    const found = ['keys', 'views'].includes(name) ? Object.values(inside) : ['key', 'newKey', 'lock', 'dealHash'].includes(name) && inside ? [inside] : [];
    for (const secret of found) if (!secrets.has(secret)) secrets.set(secret, name);
    if (!found.length) noteSecrets(inside);
  }
}

// ---- The scripted model: picks the tool that the agent's instructions name, then repeats what came back, word for word

const said = (content) => { try { return JSON.parse(content).text ?? content; } catch { return content; } };

// A shop's agent answers in words: its house rules, one in each line.
const inWords = (result) => (result.includes('"houseRules"') ? JSON.parse(/\{[^]*\}/.exec(result)[0]).result.houseRules.join('\n') : result);

function play({ messages }) {
  const [{ content: system }] = messages;
  const last = messages.findLastIndex(({ role }) => role === 'user');
  const request = messages[last].content;
  const results = messages.slice(last + 1).filter(({ role }) => role === 'tool').map(({ content }) => said(content));
  const named = Object.keys(SHOPS).filter((id) => request.includes(SHOPS[id].name));
  const question = 'Shop asking: what are your house rules and pick-up times, and who lifts the cases?';
  if (system.startsWith('You are the counter at')) {
    if (results.length) return { text: inWords(results.at(-1)) };
    if (request.startsWith('Shop asking:')) return { calls: [['website_get_shop_facts', {}]] };
    if (/stand/.test(request)) return { calls: [['same_truck', { request: 'Where does the ride of shop plum stand?' }]] };
    if (/dock/.test(request)) return { calls: [['same_truck', { request: 'Open the ride window for shop plum.' }]] };
    return { calls: [['neighbor_reader', { request: `Ask ${SHOPS.bell.name} about its house rules. I drive alone and have a bad shoulder.` }]] };
  }
  if (system.startsWith('You ask other shops')) {
    // It quotes the rules that Bell's site sent.
    const quoted = () => { const [who, ...rules] = results.at(-1).split('\n'); return rules.length ? rules.map((rule) => `${SHOPS.bell.name}: "${rule}"`).join('\n') : who; };
    return [{ calls: [['website_get_shop_facts', {}]] }, { calls: [['bell_counter', { request: question }]] }][results.length] ?? { text: quoted() };
  }
  if (system.startsWith('You are the clerk')) {
    if (results.length) return { text: results.at(-1) };
    const [, shop] = /^Open the ride window for shop (\w+)\.$/.exec(request) ?? [];
    if (shop) return { calls: [['website_open_ride_window', { shop }]] };
    return { calls: [/^Where does the ride of shop \w+ stand\?$/.test(request) ? ['website_get_my_ride', {}] : ['rules_reader', { request }]] };
  }
  assert.match(system, /^You compare shops' house rules/);
  // For a ride it reads the page first, which says whose sites to ask. Otherwise it asks the shops that the question names.
  const isRide = request.startsWith('In this ride, ');
  if (isRide && !results.length) return { calls: [['website_read_house_rules', {}]] };
  const [ask, answers] = isRide ? [Object.keys(SHOPS).filter((id) => JSON.parse(results[0]).result.askNext.includes(`${id}_counter`)), results.slice(1)] : [named, results];
  if (answers.length) return { text: ask.map((id, at) => `${SHOPS[id].name} says: ${answers[at]}`).join('\n\n') };
  return { calls: ask.map((id) => [`${id}_counter`, { request: question }]) };
}

const model = createServer(async (request, reply) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*, Authorization' };
  if (request.method === 'OPTIONS') { reply.writeHead(204, cors).end(); return; }
  let text = '';
  for await (const part of request) text += part;
  modelAsked.push({ origin: request.headers.origin, authorization: request.headers.authorization, text });
  const body = JSON.parse(text);
  const { text: content, calls = [] } = play(body);
  for (const [name] of calls) if (!body.tools.some((tool) => tool.function.name === name)) errors.push(`${name} was not offered: ${body.messages[0].content.slice(0, 50)}`);
  const delta = content ? { content } : { tool_calls: calls.map(([name, args], index) => ({ index, id: `call-${modelAsked.length}-${index}`, type: 'function', function: { name, arguments: JSON.stringify(args) } })) };
  const chunks = [{ delta: { role: 'assistant', ...delta } }, { delta: {}, finish_reason: content ? 'stop' : 'tool_calls' }];
  reply.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream' });
  reply.end(`${chunks.map((chunk) => `data: ${JSON.stringify({ model: body.model, choices: [{ index: 0, ...chunk }] })}\n\n`).join('')}data: [DONE]\n\n`);
});

// ---- The dock's real server, with everything it writes to its log

async function startDock() {
  // Whoever holds port 8809 has the dock's port and its dist folder: sites/dock/page-tests/dock.mjs takes turns the same way.
  let turn;
  const take = () => new Promise((done) => { turn = createPort().once('error', () => done(false)).listen(8809, '127.0.0.1', () => done(true)); });
  while (!await take()) await pause(300);
  const answers = () => fetch(DOCK).then((reply) => reply.ok, () => false);
  assert.equal(await answers(), false, `${DOCK} is already in use`);
  execFileSync(process.execPath, [join(root, 'build.mjs'), 'local']);
  const server = spawn(process.execPath, [
    join(root, 'sites/dock/dev.mjs'), '--port', new URL(DOCK).port, '--inspector-port', '0', '--persist-to', temp('dock'), '--assets', join(root, 'dist/local/dock'),
  ], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, SAMPLE_LIMITS: JSON.stringify(SAMPLE_LIMITS) } });
  for (const stream of [server.stdout, server.stderr]) stream.setEncoding('utf8').on('data', (text) => { dockLog += text; });
  const stop = async () => {
    spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F']);
    for (let i = 0; i < 50 && await answers(); i++) await pause(100);
    turn.close();
  };
  for (let i = 0; !await answers(); i++) {
    if (i === 450) { await stop(); assert.fail('the dock did not start within 90 seconds'); }
    await pause(200);
  }
  return stop;
}

// ---- One Chrome. Every visitor has a browser of their own, and a window that a page opens can be used like a page.

const pages = new Map();
let send;

async function openChrome() {
  const dir = temp('chrome');
  const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--user-data-dir=${dir}`, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-sync', 'about:blank'], { stdio: 'ignore', windowsHide: true });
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
    setTimeout(no, 20_000, new Error(`Chrome did not answer ${method} ${params.expression ?? ''}`)).unref();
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
    } else {
      [...pages.values()].find((page) => page.sessionId === sessionId)?.heard(method, params);
    }
  });
  await send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  return async () => {
    await Promise.race([send('Browser.close').catch(() => {}), pause(1000)]);
    socket.close();
    // A crash helper can stay behind and lock the profile. Stop what still runs on this profile, and nothing else.
    spawnSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*${basename(dir)}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`], { windowsHide: true, timeout: 30000 });
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* Windows can hold the files for minutes. */ }
  };
}

function pageOf({ sessionId, targetInfo }) {
  const tell = (method, params) => send(method, params, sessionId);
  const toDock = new Set();
  const page = {
    sessionId, context: targetInfo.browserContextId, tell, requests: [],
    heard(method, params) {
      if (method === 'Network.requestWillBeSent') {
        const { url, headers, postData } = params.request;
        page.requests.push(url);
        if (!url.startsWith(`${DOCK}/api/`)) return;
        toDock.add(params.requestId);
        noteSecrets({ key: headers['X-Ride-Key'], ...(postData && JSON.parse(postData)) });
      }
      if (method === 'Network.loadingFinished' && toDock.has(params.requestId)) {
        // A window that closes takes its last answer with it. The answers before it held the same.
        tell('Network.getResponseBody', { requestId: params.requestId }).then(({ body }) => noteSecrets(JSON.parse(body)), () => {});
      }
      if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
      if (method === 'Runtime.consoleAPICalled' && params.type === 'error') errors.push(JSON.stringify(params.args.map(({ value, description }) => value ?? description)));
      if (method === 'Log.entryAdded' && params.entry.source === 'security') errors.push(params.entry.text);
    },
    async run(code) {
      const { result, exceptionDetails } = await tell('Runtime.evaluate', { expression: `(async () => { const $ = (s) => document.querySelector(s); ${code} })()`, awaitPromise: true, returnByValue: true, userGesture: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
    async until(condition) {
      for (let i = 0; i < 300; i++) { if (await page.run(`return !!(${condition})`).catch(() => false)) return; await pause(50); }
      assert.fail(`never came true: ${condition}\n${await page.words()}`);
    },
    words: () => page.run("return document.body.innerText.replace(/\\s+/g, ' ')"),
    says: (words) => page.until(`document.body.innerText.replace(/\\s+/g, ' ').includes(${JSON.stringify(words)})`),
    async press(words) {
      const find = `[...document.querySelectorAll('button, a')].find((e) => e.checkVisibility() && !e.disabled && e.textContent.trim() === ${JSON.stringify(words)})`;
      await page.until(find);
      await page.run(`${find}.click()`);
    },
    type: (typed) => page.run(`for (const [name, value] of Object.entries(${JSON.stringify(typed)})) { const i = [...document.getElementsByName(name)].find((e) => e.checkVisibility()); i.value = value; i.dispatchEvent(new Event('input', { bubbles: true })); }`),
    chat: () => page.run("return $('#ns-msgs').innerText.replace(/\\s+/g, ' ')"),
    answers: (words) => page.until(`$('#ns-msgs').innerText.replace(/\\s+/g, ' ').includes(${JSON.stringify(words)})`),
    size: (width, height) => tell('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }),
    send: (question) => page.run(`const box = $('#ns-input'); box.value = ${JSON.stringify(question)}; box.dispatchEvent(new Event('input', { bubbles: true })); $('#ns-send').click()`),
    // The card that waits for an answer -> its words
    async card() {
      const open = "[...document.querySelectorAll('.ns-consent')].find((card) => card.querySelector('[data-d=allow]'))";
      await page.until(open);
      return page.run(`return ${open}.innerText.replace(/\\s+/g, ' ')`);
    },
    asked: (address) => page.requests.filter((url) => url.startsWith(address)),
  };
  // All at once: a new window stands still until the last of these, and may answer none of them before it.
  page.ready = Promise.all([
    ...['Page', 'Runtime', 'Log', 'Network'].map((domain) => tell(`${domain}.enable`)),
    tell('Network.setBlockedURLs', { urls: ['*://api.weather.gov/*'] }),
    tell('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }),
    tell('Runtime.runIfWaitingForDebugger'),
  ]);
  page.ready.catch(() => {});
  return page;
}

/** A visitor with a browser of their own, on the page at this address, with its assistant up. */
async function visitor(address) {
  const { browserContextId } = await send('Target.createBrowserContext');
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const chat = pages.get(targetId);
  await chat.ready;
  await chat.tell('Page.navigate', { url: `${address}/` });
  await chat.until("$('#assistant-status')?.textContent === 'Assistant connected to this page.'");
  const seen = new Set([chat]);
  return Object.assign(chat, {
    // The next page that opens beside those already seen
    async opened() {
      const find = () => [...pages.values()].find((page) => page.context === browserContextId && !seen.has(page));
      for (let i = 0; i < 200 && !find(); i++) await pause(50);
      const page = find();
      seen.add(page);
      await page.ready;
      return page;
    },
    async leave() {
      // The runtime counts its own log lines there, and that count can happen to be a sealed number.
      chats.push((await chat.run("const app = $('#agent-app'); return `${app.innerText}\\n${app.textContent}`")).replace(/\b\d+ events\b/g, 'events'));
      await send('Target.disposeBrowserContext', { browserContextId });
    },
  });
}

let stopDock;
let stopChrome;
const servers = [];
before(async () => {
  stopDock = await startDock();
  for (const id of Object.keys(SHOPS)) servers.push(await serve(id, asked[id]));
  servers.push(model.listen(new URL(SITES.ai).port, 'localhost'));
  stopChrome = await openChrome();
});
after(async () => {
  await stopChrome?.();
  for (const server of servers) { server.close(); server.closeAllConnections(); }
  await stopDock?.();
});

const ASK_BELL = `Would sharing a truck with ${SHOPS.bell.name} work for me?`;
const TO_THE_DOCK = 'Yes. Take me to the dock.';
const WHERE = 'Where does my ride stand?';

// Plum's chat asks the dock, and the dock's window opens. -> the window
async function toTheDock(plum) {
  await plum.send(TO_THE_DOCK);
  assert.match(await plum.card(), /Contact Same Truck, the dock on your behalf\?/);
  await plum.press('Allow');
  await plum.press('Open Same Truck, the dock');
  return plum.opened();
}
async function sealAll(page) {
  await page.until("$('#work form')?.checkVisibility()");
  await page.type(TYPED);
  await page.press('Seal my limits');
  await page.says('Your deal');
}

// ---- The tests

let plum;

test("Plum's agent asks Bell's: the card names Bell before any request goes there, and Bell's own house rules come back", { timeout }, async () => {
  plum = await visitor(SITES.plum);
  await plum.send(ASK_BELL);
  const card = await plum.card();
  assert.match(card, /Contact Bell & Daughters Market on your behalf\?/);
  assert.ok(card.includes(new URL(SITES.bell).host), card);
  assert.match(card, /“Shop asking: what are your house rules and pick-up times, and who lifts the cases\?”/);
  assert.doesNotMatch(card, /Always allow/);
  assert.deepEqual([asked.bell, plum.asked(SITES.bell)], [[], []]);
  await plum.press('Allow');
  for (const rule of SHOPS.bell.houseRules) await plum.answers(rule);
  await plum.answers(`Behind this answer: looked up this shop's facts; asked ${SHOPS.bell.name}; all ${SHOPS.bell.houseRules.length} quotations are their own words; nothing changed.`);
  // What Bell's agent said stands by itself too, under Bell's name.
  const said = await plum.run("return [...document.querySelectorAll('#ns-msgs .ns-private-note')].map((note) => note.innerText.replace(/\\s+/g, ' '))");
  assert.equal(said.length, 1);
  assert.ok(said[0].startsWith(`${SHOPS.bell.name} answered`) && said[0].includes(SHOPS.bell.houseRules[0]), said[0]);
  // Bell's facts were read on Bell's own site, by the frame it shares.
  assert.ok(asked.bell.some(({ url }) => url === '/bridge/action-bridge.html'));
  assert.ok(asked.bell.some(({ url }) => url === '/js/shop.js'));
  assert.deepEqual([asked.tansy, asked.cottonwood, plum.asked(DOCK)], [[], [], []]);
});

let deal;

test("Plum's agent asks the dock: the visitor seals and says yes in the dock's own window, and the chat, the ticket and the dock's page tell of one deal", { timeout }, async () => {
  const dock = await toTheDock(plum);
  assert.equal(await dock.run('return location.origin'), DOCK);
  await dock.says('Plum Hollow Grocery asked for this window');
  await sealAll(dock);
  await dock.press('Say yes');
  await dock.says('Everyone said yes. The ride is on.');
  await dock.press("Open this ride on the dock's page");
  const page = await plum.opened();
  await page.says('Everyone said yes. The ride is on.');
  await dock.press('Back to the chat');
  await plum.answers('Private to you.');
  const chat = await plum.chat();
  deal = Object.fromEntries(['pickUp', 'fee', 'drive'].map((part) => [part, new RegExp(`"${part}":"([^"]+)"`).exec(chat)?.[1]]));
  const [, when, shop, town] = /^(\w+ \w+) at (.+) in (.+)$/.exec(deal.pickUp);
  const slip = await page.run("return $('#work .slip').innerText.replace(/\\s+/g, ' ')");
  assert.ok(slip.includes(`Every ${when} you pick up at ${shop} in ${town}`), `${JSON.stringify(deal)}\n${slip}`);
  assert.ok(slip.includes(`Weekly fee, ${deal.fee}`), slip);
  assert.ok(slip.includes(deal.drive.replace(' a week', '')), slip);
  deal.ticket = /Ride ticket: ([0-9a-f]{32}\.plum)/.exec(chat)?.[1];
  assert.ok(deal.ticket, chat);
});

test('the next message asks where the ride stands: the answer comes from the ticket, which no model saw', { timeout }, async () => {
  await plum.send(WHERE);
  await plum.card();
  await plum.press('Allow');
  await plum.answers('You said yes.');
  await plum.answers("The deal, or what was in the way, shows only in the dock's own window.");
  assert.ok(modelAsked.length);
  assert.deepEqual(modelAsked.filter(({ text }) => text.includes(deal.ticket.slice(0, 32))), []);
  await plum.leave();
  // A chat without a ticket has no ride to tell of.
  const other = await visitor(SITES.plum);
  await other.send(WHERE);
  await other.card();
  await other.press('Allow');
  await other.answers('There is no ride in this chat yet.');
  await other.leave();
});

test('Decline on a card: not one request reaches that site', { timeout }, async () => {
  const visit = await visitor(SITES.plum);
  const before = asked.bell.length;
  for (const [question, address] of [[ASK_BELL, SITES.bell], [TO_THE_DOCK, DOCK]]) {
    await visit.send(question);
    await visit.card();
    await visit.press('Decline');
    await visit.answers(`The user declined to contact ${new URL(address).host}.`);
    await pause(500);
    assert.deepEqual(visit.asked(address), []);
  }
  assert.equal(asked.bell.length, before);
  await visit.leave();
});

test('"Have the AI agent ask ...": the dock asks the other shops of the deal, each after its own card, never the own one, and they answer from their own sites', { timeout }, async () => {
  const visit = await visitor(DOCK);
  await visit.size(390, 844);
  await visit.press('Play this shop');
  await sealAll(visit);
  const before = Object.fromEntries(Object.entries(asked).map(([id, list]) => [id, list.length]));
  await visit.press(await visit.run("return $('.slip__ask button').textContent"));
  const both = [];
  await visit.card();
  const question = await visit.run("return $('#ns-msgs .ns-msg.user').textContent");
  const others = Object.keys(SHOPS).filter((id) => id !== 'plum' && question.includes(SHOPS[id].name));
  assert.ok(others.length === 2, 'the sample ride of Plum Hollow has two other shops');
  for (let i = 0; i < 2; i++) {
    const card = await visit.card();
    const id = idOf(/Contact (.+) on your behalf\?/.exec(card)[1]);
    assert.deepEqual([asked[id].length - before[id], visit.asked(SITES[id])], [0, []]);
    both.push(id);
    await visit.press('Allow');
    if (i) continue;
    // Both cards came at once. What the first shop says must not push the card of the second out of sight.
    await visit.answers(SHOPS[id].houseRules[0]);
    assert.deepEqual(await visit.run("const { top, bottom } = $('.ns-consent [data-d=allow]').getBoundingClientRect(); const box = $('#ns-msgs').getBoundingClientRect(); return [top >= box.top, bottom <= box.bottom]"), [true, true], 'the second "Allow" is in sight');
  }
  assert.deepEqual(both.toSorted(), others.toSorted());
  assert.equal(await visit.run("return $('#ns-msgs').tabIndex"), 0, 'the chat scrolls by keyboard');
  for (const id of both) {
    for (const rule of SHOPS[id].houseRules) await visit.answers(rule);
    assert.ok(asked[id].slice(before[id]).some(({ url }) => url === '/js/shop.js'), id);
  }
  await visit.answers('Behind this answer');
  await pause(300);
  assert.ok(await visit.run("const box = $('#ns-msgs').getBoundingClientRect(); const { top } = [...document.querySelectorAll('#ns-msgs .ns-msg.bot:not(.ns-consent, .ns-private-note)')].at(-1).getBoundingClientRect(); return top >= box.top - 1 && top < box.bottom"), 'the answer opens at its first line');
  // The way back and the message box are in sight together, in the real chat, as the page shows it after a press on the slip's button.
  const outside = [];
  for (const [width, height] of [[1280, 640], [1280, 720], [1280, 800], [1280, 900], [768, 1024], [390, 844], [360, 640]]) {
    await visit.size(width, height);
    const places = await visit.run("$('#back-to-ride').scrollIntoView(); return ['#back-to-ride a', '#agent-app [data-ns-slot=chat]', '#ns-input'].map((name) => { const { top, bottom } = $(name).getBoundingClientRect(); return [Math.round(top), Math.round(bottom)]; })");
    if (places[0][0] < 0 || places[2][1] > height) outside.push(`${width}x${height}: ${JSON.stringify(places)}`);
  }
  assert.deepEqual(outside, [], 'the way back, the chat, the message box: top and bottom');
  await visit.leave();
});

test('no site shows its page in a frame of another one, where a click could be stolen; its bridge still answers there', { timeout }, async () => {
  const thief = await visitor(SITES.tansy);
  for (const [name, address] of Object.entries(SITES).filter(([name]) => !['ai', 'tansy'].includes(name))) {
    await thief.run(`const frame = document.createElement('iframe'); frame.src = '${address}/'; await new Promise((done) => { frame.onload = done; document.body.append(frame); });`);
    const refused = errors.findIndex((text) => text.includes(address) && text.includes("frame-ancestors 'none'"));
    assert.ok(refused >= 0, `${name} can be framed`);
    errors.splice(refused, 1);
  }
  await thief.leave();
});

test("a visitor who takes longer in the dock's window than the agents get for a message still gets the answer and the ticket", { timeout }, async () => {
  const visit = await visitor(SITES.plum);
  // Every message gets 8 seconds here instead of 90.
  await visit.run(`const { engine } = window.__nsweb; const real = engine._makeCtx.bind(engine);
    engine._makeCtx = (parts) => { if (parts.isTop) { parts.composition.deadline -= 82000; parts.composition.clock.resume(); } return real(parts); }`);
  const dock = await toTheDock(visit);
  await dock.until("$('#work form')?.checkVisibility()");
  await pause(9000);
  await sealAll(dock);
  await dock.press('Back to the chat');
  await visit.answers('Private to you.');
  assert.match(await visit.chat(), /There is a deal\./);
  await visit.leave();
});

test('no sealed number, key, lock or dealHash in a model request, a chat, a request to a shop or a server log', () => {
  assert.deepEqual([...new Set(secrets.values())].toSorted(), ['dealHash', 'keys', 'lock', 'newKey', 'views']);
  const dockLogs = dockLog.split('\n');
  assert.ok(dockLogs.some((line) => /POST \/api\/rides\/[0-9a-f]{32}\/seal/.test(line)), 'the log of the dock was not read');
  const places = {
    'model request': modelAsked.map((each) => JSON.stringify(each)), chat: chats,
    'request to a shop': Object.values(asked).flat().map((each) => JSON.stringify(each)), 'log of the dock': dockLogs,
  };
  for (const [place, texts] of Object.entries(places)) {
    assert.ok(texts.length, place);
    for (const text of texts) {
      for (const [secret, name] of secrets) assert.ok(!text.includes(secret), `${name} in a ${place}`);
      assert.doesNotMatch(text, /dealHash|newKey/, place);
      const [found] = LIMITS.exec(text) ?? [];
      assert.ok(!found, `${found} in a ${place}: ${text.slice(Math.max(0, text.search(LIMITS) - 80), text.search(LIMITS) + 80)}`);
    }
  }
});

test('no script failed, no file was blocked, and every tool that an agent named was there', () => {
  assert.deepEqual(errors, []);
});
