// Takes the final pictures and checks every page: sideways scroll, contrast, target size, keyboard, outside requests.
// node design/work/check.mjs [folder for every picture]   (one headless browser, closed at the end)
import { open } from './cdp.mjs'
import { serve } from './chat-server.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const PORT = 8790, SITE = `http://127.0.0.1:${PORT}/`
const SHOTS = fileURLToPath(new URL('../shots/', import.meta.url))
mkdirSync(SHOTS, { recursive: true })
const ALL = process.argv[2] && process.argv[2].replace(/[\\/]?$/, '/')
const KEEP = /^(first-screen-(1366|1280|720|390|360)|components-(1280|720|360)-\d|chat-choices-(1280|720|360)|chat-(consent|dialog)-1280)\.png$/
let bad = 0
const say = (where, found) => { if (found.length) { bad += found.length; console.log(`FAIL ${where}`); [...new Set(found)].forEach(f => console.log('   ' + f)) } else console.log(`ok   ${where}`) }

// Runs in the page. Contrast is measured against the worst color of the nearest painted background.
const audit = () => {
  const out = [], cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
  const rgb = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data] }
  const lum = c => { const [r, g, b] = c.map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b }
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05) }
  const over = (f, b) => f.slice(0, 3).map((v, i) => v * f[3] / 255 + b[i] * (1 - f[3] / 255))
  const behind = el => {
    for (let e = el; e; e = e.parentElement) {
      const s = getComputedStyle(e), found = []
      // Drawn textures (dots, planks, awnings) are not a text background; only whole-surface gradients count.
      if (/^linear-gradient/.test(s.backgroundImage) && !/repeating/.test(s.backgroundImage) && s.backgroundRepeat === 'repeat') found.push(...(s.backgroundImage.match(/rgba?\([^)]+\)/g) || []).map(rgb).filter(c => c[3] === 255))
      const own = rgb(s.backgroundColor); if (own[3] === 255) found.push(own)
      if (found.length) return found
    }
    return [[255, 255, 255, 255]]
  }
  const name = e => `${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : ''}`
  const seen = e => { const r = e.getBoundingClientRect(); return e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && r.width > 0 && r.height > 0 }
  if (document.documentElement.scrollWidth > innerWidth) out.push(`sideways scroll: ${document.documentElement.scrollWidth} in ${innerWidth}`)
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walk.nextNode()) {
    const e = walk.currentNode.parentElement, text = walk.currentNode.data.trim()
    if (!text || !seen(e) || e.closest('svg, script, style, option, datalist') || e.closest(':disabled')) continue
    const s = getComputedStyle(e), size = parseFloat(s.fontSize), big = size >= 24 || (size >= 18.66 && +s.fontWeight >= 700)
    const worst = Math.min(...behind(e).map(b => ratio(over(rgb(s.color), b), b)))
    if (worst < (big ? 3 : 4.5)) out.push(`contrast ${worst.toFixed(2)} ${name(e)} "${text.slice(0, 30)}"`)
    if (size < 15) out.push(`text ${size}px ${name(e)} "${text.slice(0, 30)}"`)
    const r = document.createRange(); r.selectNodeContents(walk.currentNode); const box = r.getBoundingClientRect()
    const clip = e.closest('.ns-msgs, dialog, .ns-modal-card, .ns-action-status, .ns-table-scroll'), edge = clip ? clip.getBoundingClientRect().right : innerWidth
    if (box.right > edge + 1) out.push(`cut off ${name(e)} "${text.slice(0, 30)}"`)
  }
  // Words painted in the drawing: big enough as drawn, and no sign cut by the edge of the window.
  for (const e of document.querySelectorAll('.scene text')) {
    if (!seen(e)) continue
    const size = parseFloat(getComputedStyle(e).fontSize) * e.getScreenCTM().a, least = innerWidth < 360 ? 14 : innerHeight < 480 ? 13.5 : 16
    if (size < least) out.push(`painted text ${size.toFixed(1)}px "${e.textContent}"`)
    for (const r of [e.parentElement.matches('.count, #stops-here') ? e.parentElement : e].map(x => x.getBoundingClientRect())) if (r.left < 0 || r.top < 0 || r.right > innerWidth) out.push(`sign cut "${e.textContent}" ${[r.left, r.top, r.right].map(Math.round)}`)
  }
  for (const e of document.querySelectorAll('input, select, textarea')) {
    if (!seen(e)) continue
    if (!e.labels?.length && !e.getAttribute('aria-label')) out.push(`no label ${name(e)}#${e.id}`)
    if (e.placeholder) { const s = getComputedStyle(e, '::placeholder'), w = Math.min(...behind(e).map(b => ratio(over(rgb(s.color), b), b))); if (w < 4.5) out.push(`placeholder ${w.toFixed(2)} #${e.id}`) }
  }
  for (const e of document.querySelectorAll('a, button, input, select, textarea, summary')) {
    if (!seen(e)) continue
    const r = (e.closest('label') || e).getBoundingClientRect()
    if (r.height < 43.5 && !e.closest('p')) out.push(`target ${Math.round(r.width)}x${Math.round(r.height)} ${name(e)} "${(e.textContent || e.id).trim().slice(0, 24)}"`)
  }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) for (const a of document.getAnimations()) out.push(`moves with reduced motion: ${name(a.effect.target)}`)
  return out
}
// Presses Tab through the page: every stop must show a ring, and focus must come back round.
async function tabs(b, max = 200) {
  const key = type => b.send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await b.eval('document.activeElement.blur(); 1')
  const list = [], out = []
  for (let i = 0; i < max; i++) {
    await key('rawKeyDown'); await key('keyUp')
    const at = await b.eval(`(() => { const e = document.activeElement; if (!e || e === document.body) return null
      const ring = x => x && getComputedStyle(x).outlineStyle !== 'none' && parseFloat(getComputedStyle(x).outlineWidth) >= 2
      return { what: (e.id ? '#' + e.id + ' ' : '') + (e.getAttribute('aria-label') || e.textContent || e.name || e.tagName).trim().slice(0, 30), ring: !!(ring(e) || ring(e.nextElementSibling) || ring(e.closest('.field__box'))) } })()`)
    if (!at) break
    list.push(at.what); if (!at.ring) out.push(`no focus ring: ${at.what}`)
  }
  return { list, out }
}

const server = await serve(PORT), b = await open(), outside = [], errors = []
b.on(m => {
  if (m.method === 'Network.requestWillBeSent' && !/^(data:|blob:|about:)/.test(m.params.request.url) && !m.params.request.url.startsWith(SITE)) outside.push(m.params.request.url)
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description?.slice(0, 200) || m.params.exceptionDetails.text)
})
const still = v => b.media([{ name: 'prefers-reduced-motion', value: v ? 'reduce' : 'no-preference' }])
const save = async (file, clip, full) => { if (!ALL && !KEEP.test(file)) return; const png = await b.shot(clip, full); if (ALL) writeFileSync(ALL + file, png); if (KEEP.test(file)) writeFileSync(SHOTS + file, png) }
const press = async key => { for (const type of ['rawKeyDown', 'keyUp']) await b.send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: { Enter: 13, Escape: 27 }[key] }); await b.sleep(60) }
const run = f => b.eval(`(${f})()`)
const page = async name => { const height = await b.eval('document.documentElement.scrollHeight'), width = await b.eval('innerWidth'); await save(name, { x: 0, y: 0, width, height }, true) }
// The sheet is longer than one picture may be, so it is cut between sections.
const parts = async (name, most) => {
  const width = await b.eval('innerWidth'), ends = await b.eval("[...document.querySelectorAll('.sheet > section')].map(s => Math.round(s.getBoundingClientRect().bottom + scrollY))")
  for (let y = 0, i = 1; y < ends.at(-1); i++) { const end = ends.filter(e => e > y && e - y <= most).at(-1) || ends.find(e => e > y); await save(`${name}-${i}.png`, { x: 0, y, width, height: end - y }, true); y = end }
}
try {
  await still(true)
  // First prove that the audit can fail.
  await b.size(360, 740); await b.go(SITE + 'components.html')
  await run(() => { document.querySelector('h1').style.cssText = 'color:#ddd;width:900px'; document.querySelector('.field__hint').style.color = '#aaa'; document.querySelectorAll('.button').forEach(e => { e.style.cssText = 'min-height:0;padding:0' }) })
  const caught = (await run(audit)).join(); say('the audit catches planted faults', ['sideways', 'contrast', 'field__hint', 'target'].filter(x => !caught.includes(x)))
  await b.size(1280, 720); await b.go(SITE + 'first-screen.html')
  await run(() => { document.querySelector('.count-text').style.fontSize = '8px'; document.querySelector('.scene').style.bottom = '0' })
  const cut = (await run(audit)).join(); say('the audit catches a small and a cut sign', ['painted text', 'sign cut'].filter(x => !cut.includes(x)))
  const heights = { 320: 640, 360: 740, 390: 844, 720: 860, 860: 700, 1024: 768, 1080: 720, 1280: 720, 1920: 1080 }
  for (const [w, h] of [...Object.entries(heights), [1366, 657], [1280, 600], [1100, 700], [1133, 744], [844, 390], [2560, 1300]]) {
    await b.size(+w, h); await b.go(SITE + 'first-screen.html'); say(`first screen ${w}x${h}`, await run(audit))
    if (h < 480) say('town box above the fold, phone on its side', await b.eval("document.querySelector('#town').getBoundingClientRect().bottom <= innerHeight") ? [] : ['below'])
    if (`${w}x${h}` !== '1280x600') await save(`first-screen-${w}.png`)
  }
  await still(false); await b.size(1280, 720); await b.go(SITE + 'first-screen.html')
  const running = () => b.eval("document.getAnimations().filter(a => a.playState === 'running').length"), start = await running(); await b.sleep(4500)
  say(`the opening plays once (${start} animations, then none)`, start > 0 && await running() === 0 ? [] : ['it does not stop']); await still(true)
  for (const w of [360, 720, 1280]) {
    await b.size(w, 900); await b.go(SITE + 'components.html'); say(`component sheet ${w}`, await run(audit)); await parts(`components-${w}`, w === 360 ? 5000 : 3600)
  }
  for (const p of ['first-screen.html', 'components.html']) { await b.go(SITE + p); const t = await tabs(b); say(`keyboard ${p}: ${t.list.length} stops`, t.out) }

  for (const [w, h] of [[1280, 900], [720, 1000], [360, 740]]) {
    await b.size(w, h); await run(() => localStorage.clear()); await b.go(SITE + 'chat.html')
    for (let i = 0; i < 60 && !await b.eval('!!window.__nsweb && !/Connecting/.test(document.querySelector("#assistant-status").textContent)'); i++) await b.sleep(100)
    const view = async name => { await run(() => { document.querySelector('#agent-app').scrollIntoView(); scrollBy(0, -28) }); await b.sleep(80); say(`chat ${name} ${w}`, await run(audit)); await save(`chat-${name}-${w}.png`) }
    if (w === 1280) { const t = await tabs(b); say(`keyboard chat: ${t.list.join(' | ')}`, t.out) }
    await run(() => { const i = document.querySelector('#ns-input'); i.value = 'Who has a truck near Plum Hollow?'; document.querySelector('#ns-send').click() })
    await b.sleep(900); await view('working')
    await b.sleep(1800); await view('answer')
    await run(async () => {
      const { renderPresentation } = await import('/runtime/ui.js'), box = document.querySelector('#ns-msgs')
      renderPresentation(box, { version: 1, components: [
        { kind: 'choice', id: 'c', title: 'Which shop should I ask?', options: [{ title: 'Bell & Daughters Market', subtitle: 'Sample. Truck on Tuesday', meta: '18 miles' }, { title: 'Cottonwood Foods', subtitle: 'Sample. Truck on Thursday', meta: '22 miles' }] },
        { kind: 'form', id: 'f', title: 'Start a ride', schema: { required: ['shop'], properties: { shop: { type: 'string', title: 'Name of your shop' }, state: { enum: ['Kansas', 'North Dakota'], title: 'State' }, day: { enum: ['Tuesday', 'Thursday'], title: 'Truck day', 'x-ui': { widget: 'radio' } }, sample: { type: 'boolean', title: 'Use the sample shops' } } }, submitLabel: 'Start the ride' },
        { kind: 'info', id: 'i', title: 'Bell & Daughters Market', fields: { Town: 'Bell Crossing', 'Truck day': 'Tuesday', 'From you': '18 miles' } } ] }, async () => true, 't')
      box.scrollTop += box.querySelector('.ns-widget').getBoundingClientRect().bottom - box.getBoundingClientRect().bottom + 12
    })
    await view('choices')
    await run(() => { const box = document.querySelector('#ns-msgs'); box.scrollTop = [...box.querySelectorAll('.ns-widget')][1].offsetTop - box.offsetTop - 40; box.querySelector('input[type=radio]').click() })
    await view('form')
    await b.eval(`void window.__nsweb.engine.onConsent({ kind: 'network', peerLabel: 'Bell & Daughters Market', peerOrigin: 'bell-and-daughters.example', requestText: 'Do you have room for a small shop on your Tuesday truck?', est: { totalTokens: 200, costText: null } }); 1`)
    await view('consent')
    if (w === 1280) { await run(() => { const n = document.querySelector('.ns-anode'); n.classList.add('active') }); await view('active') }
    await run(() => { document.querySelector('.ns-consent-actions [data-d=decline]').click() })
    await b.eval(`void window.__nsweb.engine.onActionConfirm([{ action: 'seal_limits', description: '', origin: location.origin, effect: 'irreversible', arguments: {} }]).then(v => window.answered = v); 1`)
    await b.sleep(80); await view('dialog')
    if (w === 1280) say('Escape closes the dialog and declines', await (async () => { await press('Escape'); return await b.eval('window.answered === false && !document.querySelector("dialog")') ? [] : ['still open'] })())
    else await run(() => { document.querySelector('dialog .assistant-decline').click() })
    await b.eval(`void window.__nsweb.engine.onActionConfirm([{ action: 'other_action', description: 'Another site asks.', origin: 'https://bell.example', effect: 'irreversible', arguments: { day: 'tue' } }]); 1`)
    await b.sleep(80); await view('kit-dialog'); await run(() => { document.querySelector('dialog').querySelectorAll('button')[1].click() })
    await b.eval("document.querySelector('.ns-anode').focus(); 1"); await press('Enter'); await view('agent-card')
    const inside = await b.eval("document.activeElement.className"); await press('Escape')
    say(`agent card by keyboard ${w}`, inside === 'ns-modal-close' && await b.eval("document.querySelector('#ns-modal').hidden && document.activeElement.className.includes('ns-anode')") ? [] : ['focus or Escape failed'])
    await run(() => { document.querySelectorAll('.ns-settings, .ns-settings-advanced').forEach(d => d.open = true); document.querySelector('.ns-key-help').hidden = false })
    say(`chat settings ${w}`, await run(audit)); await page(`chat-page-${w}.png`)
    await run(() => { document.querySelector('#ns-devtoggle').click() }); await view('developer')
  }
  say('outside requests', outside); say('page errors', errors)
} finally { await b.close(); server.close(); server.closeAllConnections() }
console.log(bad ? `${bad} problems` : 'All checks pass')
process.exit(bad ? 1 : 0)
