// The page audit of design/work/check.mjs, which runs its own checks as soon as it is imported, so it is copied here.
// Runs in the page. Contrast is measured against the worst color of the nearest painted background.
export const audit = () => {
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
    if (r.height < 43.5 && !e.closest('p, figcaption')) out.push(`target ${Math.round(r.width)}x${Math.round(r.height)} ${name(e)} "${(e.textContent || e.id).trim().slice(0, 24)}"`)
  }
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) for (const a of document.getAnimations()) out.push(`moves with reduced motion: ${name(a.effect.target)}`)
  return out
}

// Presses Tab through the page: every stop must show a ring.
export async function tabStops(b, max = 200) {
  const key = (type) => b.send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  const noRing = [];
  let stops = 0;
  // Start from the top, wherever the focus was.
  await b.eval("document.body.tabIndex = -1; document.body.focus(); document.body.removeAttribute('tabindex'); 1");
  for (; stops < max; stops++) {
    await key('rawKeyDown');
    await key('keyUp');
    const at = await b.eval(`(() => { const e = document.activeElement; if (!e || e === document.body) return null;
      const ring = (x) => x && getComputedStyle(x).outlineStyle !== 'none' && parseFloat(getComputedStyle(x).outlineWidth) >= 2;
      return { what: e.id || e.textContent.trim().slice(0, 30), ring: !!(ring(e) || ring(e.nextElementSibling) || ring(e.closest('.field__box'))) } })()`);
    if (!at) break;
    if (!at.ring) noRing.push(at.what);
  }
  return { stops, noRing };
}
