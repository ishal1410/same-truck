// contact sheet of the opening: node film.mjs page out.png w h t1,t2,...
import { open } from './cdp.mjs'
import { writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
const [src, out, w, h, times] = process.argv.slice(2)
const b = await open()
try {
  await b.size(+w, +h); await b.media([{ name: 'prefers-reduced-motion', value: 'no-preference' }])
  await b.go(pathToFileURL(src).href)
  const files = []
  for (const t of times.split(',').map(Number)) {
    await b.eval(`document.getAnimations({subtree:true}).forEach(a=>{a.pause();a.currentTime=${t}})`)
    await b.sleep(60)
    const f = out.replace('.png', `-${t}.png`); writeFileSync(f, await b.shot()); files.push(f)
  }
  console.log(files.join('\n'))
} finally { await b.close() }
