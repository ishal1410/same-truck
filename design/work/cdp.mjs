// Starts a private headless Chrome, returns a tiny DevTools client, and stops only that process.
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const sleep = ms => new Promise(r => setTimeout(r, ms))
export async function open() {
  const dir = mkdtempSync(join(tmpdir(), 'same-truck-chrome-'))
  const proc = spawn(CHROME, ['--headless=new', `--user-data-dir=${dir}`, '--remote-debugging-port=0', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--disable-component-update', '--disable-sync', '--force-color-profile=srgb', 'about:blank'], { stdio: 'ignore', windowsHide: true })
  const portFile = join(dir, 'DevToolsActivePort')
  for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(100)
  await sleep(100)
  const [port] = readFileSync(portFile, 'utf8').split('\n')
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
  const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl)
  await new Promise(r => ws.addEventListener('open', r))
  let id = 0; const waiting = new Map(), handlers = []
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data)
    if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.no(new Error(m.error.message)) : w.yes(m.result) }
    else handlers.forEach(h => h(m))
  })
  const send = (method, params = {}) => new Promise((yes, no) => { waiting.set(++id, { yes, no }); ws.send(JSON.stringify({ id, method, params })) })
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable')
  return {
    send, on: h => handlers.push(h), sleep,
    async size(width, height, deviceScaleFactor = 1, mobile = false) { await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile }) },
    async media(features) { await send('Emulation.setEmulatedMedia', { features }) },
    async go(url) { const done = new Promise(r => { const h = m => { if (m.method === 'Page.loadEventFired') { handlers.splice(handlers.indexOf(h), 1); r() } }; handlers.push(h) }); await send('Page.navigate', { url }); await done; await this.eval('document.fonts.ready.then(()=>1)') },
    async eval(expression) { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value },
    async shot(clip, full) { const r = await send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { scale: 1, ...clip } } : {}), captureBeyondViewport: !!full }); return Buffer.from(r.data, 'base64') },
    // Chrome can leave a crash helper behind that locks the profile, so stop whatever still runs on this profile, and nothing else.
    async close() {
      await Promise.race([send('Browser.close').catch(() => {}), sleep(1000)])
      for (let i = 0; i < 30 && proc.exitCode === null; i++) await sleep(100)
      ws.close()
      spawnSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*${basename(dir)}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`], { stdio: 'ignore', windowsHide: true, timeout: 30000 })
      await sleep(300)
      // Windows can hold the files for minutes. Then the small profile stays in the temp folder.
      await Promise.race([rm(dir, { recursive: true, force: true }).catch(() => {}), sleep(5000)])
    },
  }
}
