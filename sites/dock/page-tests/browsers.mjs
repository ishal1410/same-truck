// One headless Chrome in which every visitor has a browser of their own: own storage, own address, own connection.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';

const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

export async function openChrome() {
  const dir = mkdtempSync(join(tmpdir(), 'same-truck-chrome-'));
  const proc = spawn(CHROME, ['--headless=new', `--user-data-dir=${dir}`, '--remote-debugging-port=0', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--disable-background-networking', '--disable-component-update', '--disable-sync', '--force-color-profile=srgb', 'about:blank'], { stdio: 'ignore', windowsHide: true });
  const portFile = join(dir, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !(existsSync(portFile) && readFileSync(portFile, 'utf8').includes('\n')); i++) await pause(100);
  const [port, path] = readFileSync(portFile, 'utf8').split('\n');
  const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`);
  await new Promise((done) => { socket.addEventListener('open', done); });
  let last = 0;
  const waiting = new Map();
  const listeners = new Map();
  socket.addEventListener('message', ({ data }) => {
    const said = JSON.parse(data);
    if (!said.id) { for (const heard of listeners.get(said.sessionId) ?? []) heard(said); return; }
    const { yes, no } = waiting.get(said.id);
    waiting.delete(said.id);
    if (said.error) no(new Error(said.error.message)); else yes(said.result);
  });
  const send = (method, params = {}, sessionId) => new Promise((yes, no) => {
    last += 1;
    waiting.set(last, { yes, no });
    socket.send(JSON.stringify({ id: last, method, params, sessionId }));
  });

  /** A new visitor with an empty browser. address: what the dock's server takes for their internet address. */
  async function visitor(address) {
    const { browserContextId } = await send('Target.createBrowserContext');
    const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId, width: 1280, height: 800 });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const heard = [];
    listeners.set(sessionId, heard);
    const tell = (method, params) => send(method, params, sessionId);
    for (const domain of ['Page', 'Runtime', 'Network', 'Log']) await tell(`${domain}.enable`);
    await tell('Network.setExtraHTTPHeaders', { headers: { 'CF-Connecting-IP': address } });
    await tell('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    return {
      send: tell, on: (listener) => heard.push(listener), sleep: pause,
      size: (width, height) => tell('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }),
      offline: (offline, latency = 0) => tell('Network.emulateNetworkConditions', { offline, latency, downloadThroughput: -1, uploadThroughput: -1 }),
      // A new page even when only the part after # differs.
      async go(url) {
        await tell('Page.navigate', { url: 'about:blank' });
        const loaded = new Promise((done) => { heard.push(function once({ method }) { if (method === 'Page.loadEventFired') { heard.splice(heard.indexOf(once), 1); done(); } }); });
        await tell('Page.navigate', { url });
        await loaded;
      },
      async eval(expression) {
        const { result, exceptionDetails } = await tell('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
        if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
        return result.value;
      },
      shot: async (clip) => Buffer.from((await tell('Page.captureScreenshot', { format: 'png', clip: { scale: 1, ...clip }, captureBeyondViewport: true })).data, 'base64'),
      close: () => send('Target.disposeBrowserContext', { browserContextId }),
    };
  }

  async function close() {
    await Promise.race([send('Browser.close').catch(() => {}), pause(1000)]);
    for (let i = 0; i < 30 && proc.exitCode === null; i++) await pause(100);
    socket.close();
    // A crash helper can stay behind and lock the profile. Stop what still runs on this profile, and nothing else.
    spawnSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*${basename(dir)}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`], { stdio: 'ignore', windowsHide: true, timeout: 30000 });
    await Promise.race([rm(dir, { recursive: true, force: true }).catch(() => {}), pause(3000)]);
  }
  return { visitor, close };
}
