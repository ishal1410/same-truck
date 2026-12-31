// node shot.mjs <file or url> <out.png> <w> <h> [dpr] [waitMs] [reduce|move] [x,y,w,h]
import { open } from './cdp.mjs'
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const [src, out, w, h, dpr = 1, wait = 200, motion = 'reduce', clip] = process.argv.slice(2)
const b = await open()
try {
  await b.size(+w, +h, +dpr)
  await b.media([{ name: 'prefers-reduced-motion', value: motion === 'reduce' ? 'reduce' : 'no-preference' }])
  await b.go(/^https?:/.test(src) ? src : pathToFileURL(src).href)
  await b.sleep(+wait)
  const c = clip && clip !== 'full' ? (([x, y, width, height]) => ({ x, y, width, height }))(clip.split(',').map(Number)) : null
  let full = null
  if (clip === 'full') { const H = await b.eval('document.documentElement.scrollHeight'); full = { x: 0, y: 0, width: +w, height: H } }
  writeFileSync(out, await b.shot(c || full, !!full))
} finally { await b.close() }
