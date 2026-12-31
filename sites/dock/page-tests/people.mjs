// The dock in a real Chrome, with a browser of its own for every shop: starting, stopping, and what one person can do.
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { audit } from './audit.mjs';
import { openChrome } from './browsers.mjs';
import { DOCK, startDock } from './dock.mjs';

const shots = fileURLToPath(new URL('shots/', import.meta.url));
// What was asked of other sites, and every script error
export const outside = [];
export const errors = [];
let stopDock;
let chrome;
let visitors = 0;

export async function start() {
  mkdirSync(shots, { recursive: true });
  stopDock = await startDock();
  chrome = await openChrome();
}

export async function stop() {
  await chrome?.close();
  await stopDock?.();
}

export async function person() {
  visitors += 1;
  const b = await chrome.visitor(`198.51.100.${visitors}`);
  b.on(({ method, params }) => {
    if (method === 'Network.requestWillBeSent' && !/^(data|blob|about):/.test(params.request.url) && !params.request.url.startsWith(DOCK)) outside.push(params.request.url);
    if (method === 'Runtime.exceptionThrown') errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    if (method === 'Runtime.consoleAPICalled' && params.type === 'error') errors.push(JSON.stringify(params.args));
    if (method === 'Log.entryAdded' && params.entry.source === 'security') errors.push(params.entry.text);
  });
  const run = (code) => b.eval(`(async () => { const $ = (s) => document.querySelector(s); ${code} })()`);
  const until = async (condition) => {
    for (let i = 0; i < 100; i++) { if (await run(`return !!(${condition})`)) return; await b.sleep(50); }
    assert.fail(`never came true: ${condition}\n${await run("return $('#ride').innerText")}`);
  };
  // Waits for the assistant too: a page that is left while it starts reports a failure that is none.
  const go = async (url, isUp = "/^Assistant |could not load/.test($('#assistant-status')?.textContent)") => { await b.go(url); await until(isUp); };
  const me = {
    ...b, run, until, go,
    // For a page on which the assistant does not start
    withoutAssistant: () => b.send('Network.setBlockedURLs', { urls: ['*/runtime/*'] }),
    // Changes what the server's replies say, for states that a test cannot bring about: {find: replacement}
    patch: (changes) => b.send('Page.addScriptToEvaluateOnNewDocument', { source: `{ const real = fetch; window.changes = ${JSON.stringify(changes)};
      window.fetch = async (...asked) => { const reply = await real(...asked); if (!String(asked[0]).startsWith('/api/')) return reply;
        let text = await reply.text(); for (const [find, put] of Object.entries(window.changes)) text = text.replace(new RegExp(find), put); return new Response(text, { status: reply.status }); }; }` }),
    // How far below the top of the window a part starts and ends
    place: (selector) => run(`await new Promise((r) => setTimeout(r, 100)); const { top, bottom } = $(${JSON.stringify(selector)}).getBoundingClientRect(); return { top, bottom }`),
    text: (selector) => run(`return $(${JSON.stringify(selector)})?.innerText ?? null`),
    visit: async (hash = '', width = 1280, isUp = undefined) => { await b.size(width, width < 500 ? 844 : 800); await go(`${DOCK}/${hash}`, isUp); await until("$('#ride-shops .shop-card') || $('#ride-notice .notice')"); },
    // Presses the button with these words, as a visitor would find it.
    press: async (words, within = '#ride') => {
      const found = await run(`const hit = [...document.querySelectorAll('${within} button')].find((e) => e.checkVisibility() && !e.disabled && e.textContent.trim() === ${JSON.stringify(words)}); hit?.click(); return !!hit`);
      assert.ok(found, `no button "${words}"\n${await run("return $('#ride').innerText")}`);
    },
    type: (name, value) => run(`const i = document.querySelector('#ride [name="${name}"]'); i.focus(); i.value = ${JSON.stringify(value)}; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true }));`),
    pick: (name, values) => run(`for (const i of document.querySelectorAll('#ride [name="${name}"]')) if (i.checked !== ${JSON.stringify(values)}.includes(i.value) && i.value !== 'on') i.click();`),
    status: (words) => until(`$('#route [role=status]')?.textContent.includes(${JSON.stringify(words)})`),
    look: () => run("$('#look-again').click(); await new Promise((r) => setTimeout(r, 300))"),
    link: (id) => run(`return $('${id}').value`),
    // The same state in both widths: nothing cut off, readable, big enough to tap; and a picture of it.
    async shot(name, selector = '#ride', widths = [1280, 390]) {
      for (const width of widths) {
        await b.size(width, width < 500 ? 844 : 800);
        await b.sleep(80);
        const at = await run('const was = document.activeElement; was.blur(); const y = scrollY; scrollTo(0, 0); return y');
        assert.deepEqual(await b.eval(`(${audit})()`), [], `${name} at ${width}`);
        assert.doesNotMatch(await run("return $('#ride').innerText"), /\b(null|undefined|NaN)\b|\[object|%[A-Z]+%/, name);
        const clip = await run(`const r = $('${selector}').getBoundingClientRect(); return { x: 0, y: r.top + scrollY, width: innerWidth, height: r.height }`);
        writeFileSync(`${shots}${name}-${width}.png`, await b.shot(clip));
        await run(`scrollTo(0, ${at})`);
      }
      await b.size(1280, 800);
    },
  };
  return me;
}
