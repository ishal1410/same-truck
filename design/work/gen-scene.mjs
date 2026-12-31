// Draws design/scene.svg and the small pictures in design/art. Units are CSS px at desktop size. Viewbox 2400 x 900.
// node gen-scene.mjs ../scene.svg ../art/   then node page.mjs puts the scene into first-screen.html
import { writeFileSync } from 'node:fs'
let seed = 11
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const between = (a, b) => a + rnd() * (b - a)
const n = v => +(+v).toFixed(1)
const poly = (pts, attrs = '') => `<path d="M${pts.map(p => p.map(n).join(' ')).join('L')}Z" ${attrs}/>`
const rect = (x, y, w, h, fill, extra = '') => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${fill}"${extra ? ' ' + extra : ''}/>`
const g = (attrs, ...kids) => `<g ${attrs}>${kids.flat(9).join('')}</g>`
const at = (x, y, s = 1) => `transform="translate(${n(x)} ${n(y)})${s === 1 ? '' : ` scale(${s})`}"`

const C = {
  ink: '#2a1230', night: '#261b45', plum: '#3a2a55', plum2: '#2b1d43', wall: '#4d3969', wall2: '#5d477c', trim: '#7a6296',
  dusk: '#5b4a7d', snow: '#fbf4f8', snowS: '#cdbbdf', snowD: '#a991c4', red: '#c9243a', redD: '#9c1a30', redX: '#6f1230',
  lamp: '#ffe58a', lampD: '#f7b955', cream: '#ffeed8', brick: '#8f4663', brickD: '#6a3155', brickL: '#ab5a6c',
}

// ---------------------------------------------------------------- sky
const SUN = [1316, 350]
const rings = [
  [2100, 520, '#2e2250'], [1680, 430, '#3a2b5e'], [1340, 352, '#4b376e'], [1060, 284, '#61427c'], [820, 226, '#7f518b'],
  [620, 176, '#a66293'], [446, 132, '#cc7392'], [306, 94, '#ec9190'], [194, 62, '#ffb795'], [108, 38, '#ffd6a0'],
]
const sky = () => [
  rect(-1200, -900, 4800, 1300, C.night),
  ...rings.map(([rx, ry, c]) => `<ellipse cx="${SUN[0]}" cy="${SUN[1] + 6}" rx="${rx}" ry="${ry}" fill="${c}"/>`),
  `<circle cx="${SUN[0]}" cy="${SUN[1] - 4}" r="34" fill="#fff0cf"/>`,
]
const stars = () => {
  let d = ''
  for (let i = 0; i < 90; i++) { const x = between(0, 2400), y = between(-420, 210); if (Math.hypot((x - SUN[0]) / 900, (y - SUN[1]) / 300) > .95) d += `M${n(x)} ${n(y)}h0` }
  let e = ''
  for (let i = 0; i < 16; i++) { const x = between(0, 2400), y = between(-420, 130); if (Math.hypot((x - SUN[0]) / 900, (y - SUN[1]) / 300) > 1.05) e += `M${n(x)} ${n(y)}h0` }
  return [`<path d="${d}" stroke="#e9dcf4" stroke-width="1.8" stroke-linecap="round" opacity=".75"/>`, `<path d="${e}" stroke="#fff3d0" stroke-width="3.2" stroke-linecap="round"/>`]
}
// a cloud is a long flat-bottomed streak with a torn upper edge
const streak = (x, y, w, h, fill, o = 1) => {
  const top = []
  const k = 7
  for (let i = 1; i < k; i++) top.push([x + w * i / k + between(-8, 8), y - h * Math.sin(Math.PI * i / k) * between(.55, 1.1)])
  let d = `M${n(x)} ${n(y)}`
  let px = x, py = y
  for (const [a, b] of [...top, [x + w, y]]) { d += `Q${n(px + (a - px) * .35)} ${n(b - 1)} ${n(a)} ${n(b)}`; px = a; py = b }
  d += `Q${n(x + w * .6)} ${n(y + h * .55)} ${n(x)} ${n(y)}Z`
  return `<path d="${d}" fill="${fill}"${o < 1 ? ` opacity="${o}"` : ''}/>`
}
const clouds = () => [
  streak(520, 196, 420, 13, '#6b4a86'), streak(640, 208, 300, 8, '#b5688f'),
  streak(1010, 150, 380, 12, '#5a3f78'), streak(1120, 160, 260, 7, '#9a5c90'),
  streak(1520, 214, 460, 15, '#6a4785'), streak(1600, 228, 300, 8, '#c7708f'),
  streak(1180, 250, 210, 8, '#b2648f'), streak(960, 262, 200, 7, '#8b558d'),
  streak(100, 170, 380, 13, '#4a366d'), streak(1980, 150, 380, 13, '#4f3a71'),
  streak(150, 60, 520, 12, '#352858'), streak(1650, 40, 560, 13, '#3a2b5e'),
]
const geese = () => {
  let d = ''
  const bird = (x, y, s) => { d += `M${n(x - 7 * s)} ${n(y - 3 * s)}q${n(4 * s)} ${n(-1 * s)} ${n(7 * s)} ${n(3 * s)}q${n(3 * s)} ${n(-5 * s)} ${n(8 * s)} ${n(-4 * s)}` }
  for (let i = 0; i < 6; i++) bird(1128 - i * 17, 168 - i * 7.5 + between(-1.5, 1.5), .95 - i * .04)
  for (let i = 1; i < 4; i++) bird(1128 - i * 20, 168 + i * 6 + between(-1.5, 1.5), .92 - i * .04)
  return `<path d="${d}" fill="none" stroke="${C.plum2}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
}

// ---------------------------------------------------------------- land
const land = (y0, amp, fill, phase = 0, dy = 0) => {
  let d = `M-1200 ${n(y0)}H-400`
  for (let x = -400; x < 2800; x += 400) d += `C${x + 140} ${n(y0 + amp * Math.sin((x + phase) / 290))} ${x + 260} ${n(y0 + amp * Math.sin((x + 200 + phase) / 260))} ${x + 400} ${n(y0 + dy * (x + 400) / 2400)}`
  return `<path d="${d}H3600V2400H-1200Z" fill="${fill}"/>`
}
const treeline = (x0, x1, y, h, color) => {
  let d = ''
  for (let x = x0; x < x1; x += between(2.6, 5)) { const e = Math.min(1, (x - x0) / 40, (x1 - x) / 40); d += `M${n(x)} ${n(y)}l${n(between(-2, 2))} ${n(-h * e * between(.55, 1.05))}` }
  return `<path d="${d}" stroke="${color}" stroke-width="2" stroke-linecap="round"/>`
}
const stubble = () => {
  // rows of cut wheat poking through the snow, all running to one vanishing point
  let d = ''
  for (let i = -26; i <= 26; i++) {
    if (Math.abs(i) < 2) continue
    const bx = SUN[0] + i * 95, by = 560
    const p = t => [SUN[0] + (bx - SUN[0]) * t, 356 + (by - 356) * t]
    const [a, b] = p(.13), [c, e] = p(.62)
    d += `M${n(a)} ${n(b)}L${n(c)} ${n(e)}`
  }
  return `<path d="${d}" stroke="#7c5f9c" stroke-width="1.4" stroke-dasharray="3 5 9 6 2 8" opacity=".55" class="stubble"/>`
}
const fence = (x0, y0, x1, y1, k, h0, h1) => {
  let posts = '', wire = ['', '']
  for (let i = 0; i <= k; i++) {
    const t = i / k, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, h = h0 + (h1 - h0) * t
    posts += `M${n(x)} ${n(y)}l${n(between(-.8, .8))} ${n(-h)}`
    wire = wire.map((w, j) => w + `${i ? 'L' : 'M'}${n(x)} ${n(y - h * (j ? .85 : .45))}`)
  }
  return `<path d="${posts}" stroke="#4a3663" stroke-width="${n(1.4 + h0 / 16)}" stroke-linecap="round"/><path d="${wire.join('')}" fill="none" stroke="#4a3663" stroke-width=".7" opacity=".8"/>`
}
// a bare winter tree, drawn as strokes that thin out with every fork
const tree = (x, y, len, depth, color, spread = .5, lean = 0, w0 = 7) => {
  const by = {}
  ;(function grow(x, y, a, l, d) {
    const x2 = x + Math.cos(a) * l, y2 = y + Math.sin(a) * l
    const mx = (x + x2) / 2 + between(-.09, .09) * l, my = (y + y2) / 2
    by[d] = (by[d] || '') + `M${n(x)} ${n(y)}Q${n(mx)} ${n(my)} ${n(x2)} ${n(y2)}`
    if (!d) return
    const k = rnd() < .3 ? 3 : 2
    for (let i = 0; i < k; i++) grow(x2, y2, a + (i - (k - 1) / 2) * spread * between(.8, 1.5) + between(-.13, .13), l * between(.66, .84), d - 1)
  })(x, y, -Math.PI / 2 + lean, len, depth)
  return Object.entries(by).reverse().map(([d, p]) => `<path d="${p}" fill="none" stroke="${color}" stroke-width="${n(Math.max(.8, w0 * Math.pow(.62, depth - d)))}" stroke-linecap="round"/>`).join('')
}

const drift = (x, y, w, h, light = '#dccfea', dark = null) => (dark ? `<path d="M${n(x)} ${n(y)}q${n(w * .4)} ${n(-h * 1.6)} ${n(w)} 0q${n(-w * .5)} ${n(h * .9)} ${n(-w)} 0z" fill="${dark}"/>` : '') + `<path d="M${n(x)} ${n(y)}q${n(w * .4)} ${n(-h * 2)} ${n(w)} 0q${n(-w * .45)} ${n(-h * .7)} ${n(-w)} 0z" fill="${light}"/>`
const bale = (x, y, s = 1) => g(at(x, y, s), `<path d="M-16 0H22L30 5H-22Z" fill="#8468a5"/><circle cx="0" cy="-13" r="13" fill="#7c5470"/><circle cx="0" cy="-13" r="8.5" fill="none" stroke="#a4747f" stroke-width="1.8"/><circle cx="0" cy="-13" r="3.6" fill="none" stroke="#a4747f" stroke-width="1.8"/><path d="M-12 -18Q-9 -28 2 -27Q12 -26 13 -15Q8 -21 2 -20Q-6 -18 -12 -18Z" fill="${C.snow}"/>`)
const tufts = list => { let d = ''; for (const [x, y, s] of list) for (let i = 0; i < 7; i++) { const t = (i - 3) * 2.2 * s; d += `M${n(x + t)} ${n(y)}q${n(t * .3)} ${n(-7 * s)} ${n(t * 1.3 + between(-2, 2))} ${n(-between(9, 17) * s)}` } return `<path d="${d}" fill="none" stroke="#7b5a7e" stroke-width="1.5" stroke-linecap="round"/>` }
const windmill = (x, y) => g('id="windmill" ' + at(x, y),
  `<path d="M-13 0L-3 -104M13 0L3 -104M-10 -32H10M-8 -58H8M-10 -32L8 -58M10 -32L-8 -58M-12 -6L10 -32M12 -6L-10 -32" fill="none" stroke="#3f2c5b" stroke-width="2"/><path d="M4 -106h26l8 -9v18l-8 -9" fill="#3f2c5b"/>`,
  `<circle cy="-106" r="21" fill="none" stroke="#3f2c5b" stroke-width="1.4"/><path d="${Array.from({ length: 12 }, (_, i) => { const a = i * Math.PI / 6, c = Math.cos, si = Math.sin; return `M${n(5 * c(a))} ${n(-106 + 5 * si(a))}L${n(20 * c(a - .1))} ${n(-106 + 20 * si(a - .1))}L${n(20 * c(a + .17))} ${n(-106 + 20 * si(a + .17))}Z` }).join('')}" fill="#4f3a6e"/><circle cy="-106" r="3.4" fill="#2b1d43"/>`)
const farm = (x, y) => g('id="farm" ' + at(x, y),
  poly([[0, 0], [0, -34], [12, -52], [34, -60], [56, -52], [68, -34], [68, 0]], 'fill="#6a3355"'), poly([[-4, -32], [10, -54], [34, -64], [58, -54], [72, -32], [66, -36], [55, -49], [34, -57], [13, -49], [2, -36]], `fill="${C.snow}"`), rect(23, -26, 22, 26, '#4a2145'), `<path d="M23 -26l22 26M45 -26l-22 26" stroke="#8f5a78" stroke-width="1.6"/>`, rect(29, -46, 10, 9, '#ffe08a'),
  poly([[68, 0], [68, -34], [112, -26], [112, 0]], 'fill="#4a2145"'), poly([[66, -38], [112, -29], [116, -23], [70, -31]], `fill="${C.snow}"`),
  rect(-30, -58, 20, 58, '#5e4176'), rect(-30, -58, 6, 58, '#7a5488'), '<path d="M-31 -58q11 -15 22 0z" fill="#ecdcec"/>')

const elevator = () => {
  const silo = (x, w, top, i) => rect(x, top, w, -top, '#5e4176') + rect(x + w * .66, top, w * .34, -top, '#513669') + (i ? '' : rect(x, top, 3, -top, '#d98b93'))
  return g('id="elevator" ' + at(1362, 374, .9),
    // steel bins
    [[104, 24, 34], [130, 20, 27]].map(([x, w, h]) => rect(x, -h, w, h, '#5e4176') + rect(x, -h, w * .25, h, '#7a5488') + poly([[x - 1, -h], [x + w / 2, -h - 11], [x + w + 1, -h]], 'fill="#e6d3e6"')),
    `<path d="M72 -148L118 -44M74 -140L142 -34" stroke="#4f3569" stroke-width="2.4"/>`,
    // concrete house
    [28, 46, 64, 82].map((x, i) => silo(x, 18, -112, i)),
    rect(26, -118, 76, 7, '#4f3569'), rect(26, -120, 76, 3, '#ecd9ea'),
    rect(44, -156, 38, 38, '#5b3f73'), rect(44, -156, 3, 38, '#d98b93'), rect(42, -160, 42, 4, '#ecd9ea'),
    [-148, -134].map(y => [58, 70].map(x => rect(x, y, 5, 7, '#33234f'))),
    // the old wooden one
    poly([[0, 0], [0, -84], [15, -98], [30, -84], [30, 0]], 'fill="#573b70"'), poly([[0, 0], [0, -84], [3, -87], [3, 0]], 'fill="#c57e90"'),
    poly([[7, -92], [7, -112], [15, -119], [23, -112], [23, -92]], 'fill="#4c3366"'), poly([[-2, -83], [15, -100], [32, -83], [32, -80], [15, -96], [-2, -80]], 'fill="#ecd9ea"'), poly([[5, -111], [15, -121], [25, -111], [25, -108], [15, -117], [5, -108]], 'fill="#ecd9ea"'),
    poly([[-20, 0], [-20, -26], [0, -38], [0, 0]], 'fill="#6d4c80"'), poly([[-23, -25], [0, -40], [0, -36], [-23, -22]], 'fill="#ecd9ea"'),
    `<circle cx="63" cy="-165" r="2.6" fill="#ff6f6a"/><circle cx="63" cy="-165" r="9" fill="#ff6f6a" opacity=".25"/>`,
  )
}
const waterTower = (x, y, s) => g(at(x, y, s),
  `<path d="M-22 0L-13 -86M22 0L13 -86M-6 0L-4 -86M6 0L4 -86M-20 -20L14 -60M20 -20L-14 -60M-18 -40H18" fill="none" stroke="#4a3464" stroke-width="2.6"/>`,
  `<path d="M-24 -90Q-24 -76 0 -72Q24 -76 24 -90V-116H-24Z" fill="#654a80"/><path d="M-24 -90Q-24 -80 -12 -76V-116H-24Z" fill="#8a6197"/>`,
  poly([[-27, -116], [0, -136], [27, -116]], 'fill="#ecdcec"'), rect(-27, -96, 54, 3, '#4a3464'))

// ---------------------------------------------------------------- small shops
const snowCap = (x, y, w, h, under = C.snowS) => {
  // a slab of snow with a soft, uneven lip
  let d = `M${n(x - 2)} ${n(y)}q0 ${n(-h)} ${n(h)} ${n(-h)}H${n(x + w - h)}q${n(h)} 0 ${n(h + 2)} ${n(h)}`
  const k = Math.max(3, Math.round(w / 17)); const step = (w + 4) / k
  let lip = ''
  for (let i = 0; i < k; i++) { const drop = between(1, h * .55); lip += `q${n(-step / 2)} ${n(drop * 2)} ${n(-step)} 0` }
  return `<path d="${d}${lip}Z" fill="${C.snow}"/><path d="M${n(x - 2)} ${n(y)}h${n(w + 4)}${lip}Z" fill="${under}"/>`
}
const pane = (x, y, w, h, lit, bars = 1) => {
  // a small shop's window: dark, because no truck stops there. Lit only in the picture of an agreed ride
  let m = ''
  for (let i = 1; i <= bars; i++) m += `M${n(x + w * i / (bars + 1))} ${n(y)}v${n(h)}`
  return rect(x, y, w, h, C.plum2) + `<path d="M${n(x + w * .15)} ${n(y + h)}L${n(x + w * .5)} ${n(y)}h${n(w * .2)}L${n(x + w * .35)} ${n(y + h)}Z" fill="#7a5c95" opacity=".45"/>`
    + (lit ? rect(x, y, w, h, 'url(#lampFill)') : '')
    + `<path d="${m}M${n(x)} ${n(y + h * .4)}h${n(w)}" stroke="${C.plum}" stroke-width="1.6"/>` + `<path d="M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}z" fill="none" stroke="${C.trim}" stroke-width="1.8"/>`
}
const doorPane = (x, w, h, lit) => rect(x, -33, w, h, lit ? 'url(#lampFill)' : '#6d5688')
const smoke = (x, y) => `<path class="smoke" d="M${x} ${y}q-7 -9 1 -17t0 -18q-6 -9 3 -18" fill="none" stroke="#cbb6dc" stroke-width="4.5" stroke-linecap="round" opacity=".5"/>`
const roofSign = (cx, y, text, w = 104) => g('class="count"',
  `<path d="M${cx - w * .32} ${y}v-12M${cx + w * .32} ${y}v-12" stroke="${C.plum2}" stroke-width="3"/>`,
  rect(cx - w / 2 - 3, y - 45, w + 6, 36, C.plum2, 'rx="4"'),
  rect(cx - w / 2, y - 42, w, 30, '#5f4a80', 'rx="2"'),
  rect(cx - w / 2, y - 42, w, 30, C.snow, 'rx="2" class="glow"'),
  `<text class="count-text" x="${cx}" y="${y - 20}" text-anchor="middle">${text}</text>`,
  snowCap(cx - w / 2 - 3, y - 44, w + 6, 4),
)
const spill = (x0, x1, h, dx = 0) => `<path class="glow" d="M${x0} 0H${x1}L${x1 + 18 + dx} ${h}H${x0 - 14 + dx}Z" fill="url(#spillFill)"/>`

const shopA = (lit, sign = '14 cases') => [
  `<path d="M-14 0H132L150 13H-30Z" fill="#8d74ac"/>`,
  lit ? spill(6, 88, 30) : '',
  poly([[92, 0], [92, -60], [128, -50], [128, 0]], `fill="${C.plum}"`),
  poly([[88, -72], [122, -60], [131, -49], [94, -60]], `fill="${C.snow}"`), poly([[94, -60], [131, -49], [131, -46], [94, -56]], `fill="${C.snowS}"`),
  rect(106, -84, 9, 24, C.plum2), rect(104, -87, 13, 5, C.snow), smoke(110, -90),
  poly([[0, 0], [0, -76], [12, -76], [12, -86], [80, -86], [80, -76], [92, -76], [92, 0]], `fill="${C.wall}"`),
  `<path d="${Array.from({ length: 8 }, (_, i) => `M0 ${-72 + i * 9}h92`).join('')}" stroke="${C.wall2}" stroke-width="1"/>`,
  rect(-3, -79, 15, 4, C.trim), rect(80, -79, 15, 4, C.trim), rect(9, -90, 74, 5, C.trim), snowCap(9, -89, 74, 5),
  pane(8, -34, 27, 22, lit), pane(57, -34, 27, 22, lit), rect(39, -36, 14, 36, C.plum2), doorPane(41, 10, 14, lit),
  poly([[-4, -46], [96, -46], [101, -38], [-9, -38]], `fill="${C.trim}"`), snowCap(-7, -44, 106, 6),
  rect(-6, -38, 3, 38, C.trim), rect(95, -38, 3, 38, C.trim),
  rect(8, -9, 28, 9, '#3f2d5b'), rect(57, -9, 27, 9, '#3f2d5b'),
  `<path d="M-10 0q20 -7 34 0zM60 0q22 -6 52 0z" fill="${C.snow}"/>`,
  sign ? roofSign(46, -88, sign, 100) : '',
]
const shopC = () => [
  `<path d="M-52 0H94L112 13H-70Z" fill="#8d74ac"/>`,
  // the canopy of an old filling station, with one plain pump
  rect(-46, -44, 4, 44, C.trim), rect(-14, -44, 4, 44, C.trim),
  rect(-34, -26, 12, 26, C.wall2), `<circle cx="-28" cy="-31" r="6" fill="${C.trim}"/>`, rect(-32, -21, 8, 7, C.plum2), rect(-37, -3, 18, 3, C.plum),
  poly([[-56, -46], [4, -46], [4, -38], [-56, -38]], `fill="${C.wall2}"`), rect(-56, -46, 60, 2, C.trim), snowCap(-56, -45, 60, 7),
  poly([[0, 0], [0, -46], [82, -46], [82, 0]], `fill="${C.wall}"`),
  `<path d="${Array.from({ length: 5 }, (_, i) => `M0 ${-40 + i * 9}h82`).join('')}" stroke="${C.wall2}" stroke-width="1"/>`,
  rect(58, -82, 10, 24, C.plum2), rect(56, -85, 14, 5, C.snow), smoke(63, -88),
  poly([[-7, -44], [12, -72], [70, -72], [89, -44]], `fill="${C.snow}"`), poly([[-7, -44], [89, -44], [89, -40], [-7, -40]], `fill="${C.snowS}"`), poly([[41, -72], [70, -72], [89, -44], [52, -44]], `fill="#e2d4ec"`),
  pane(7, -32, 25, 20), pane(51, -32, 25, 20), rect(35, -34, 13, 34, C.plum2), rect(37, -31, 9, 13, '#6d5688'),
  `<path d="M-4 0q12 -6 24 0zM56 0q20 -6 36 0z" fill="${C.snow}"/>`,
  roofSign(41, -70, '24 cases', 100),
]

// ---------------------------------------------------------------- the shop where the truck stops
const goods = (x, y, w, rows) => {
  const tones = ['#c9243a', '#8a5787', '#f6c5b4', '#5b4a7d', '#e07a5f', '#fff4dc', '#a8415c']
  let out = ''
  for (let r = 0; r < rows; r++) {
    const base = y + r * 19
    for (let i = x + 2; i < x + w - 7;) { const bw = between(5, 9), bh = between(8, 14); out += rect(i, base - bh, bw, bh, tones[Math.floor(rnd() * tones.length)], rnd() < .4 ? `rx="${n(bw / 3)}"` : ''); i += bw + between(1, 2.4) }
    out += rect(x, base, w, 2.4, '#b9702f')
  }
  return out
}
// far: the same shop seen from a distance, with a truck on its roof sign instead of words
const store = far => {
  const W = 316
  const brick = []
  for (let r = 0; r < 24; r++) for (let c = 0; c < 12; c++) if (rnd() < .33) brick.push(`M${n(6 + c * 26 + (r % 2) * 13)} ${n(-206 + r * 8.6)}h11`)
  const win = (x, w) => g('',
    rect(x, -112, w, 78, C.plum2),
    g('class="glow"', rect(x, -112, w, 78, 'url(#shopLight)'), goods(x + 4, -62, w - 8, 2),
      `<path d="M${x + w * .3} -112v12M${x + w * .7} -112v12" stroke="#8a4a2c" stroke-width="1.6"/><path d="M${x + w * .3 - 8} -96q8 -9 16 0zM${x + w * .7 - 8} -96q8 -9 16 0z" fill="#8a4a2c"/><circle cx="${x + w * .3}" cy="-94" r="4" fill="#fffbe6"/><circle cx="${x + w * .7}" cy="-94" r="4" fill="#fffbe6"/>`),
    `<path d="M${x + w / 3} -112v78M${x + w * 2 / 3} -112v78" stroke="#4a1f35" stroke-width="2.6"/>`,
    `<path d="M${x} -112h${w}v78h${-w}z" fill="none" stroke="#e9c9c4" stroke-width="4"/>`,
    // painted panels under the glass
    rect(x - 2, -32, w + 4, 28, C.redX), rect(x + 5, -27, w / 2 - 9, 18, C.redD), rect(x + w / 2 + 4, -27, w / 2 - 9, 18, C.redD),
  )
  const stripes = []
  const sw = (W - 24) / 14
  for (let i = 0; i < 14; i++) {
    const x0 = 14 + i * (W - 28) / 14, x1 = 14 + (i + 1) * (W - 28) / 14, b0 = 2 + i * (W - 4) / 14, b1 = 2 + (i + 1) * (W - 4) / 14
    stripes.push(`<path d="M${n(x0)} -148H${n(x1)}L${n(b1)} -122q${n(-(b1 - b0) / 2)} 11 ${n(-(b1 - b0))} 0Z" fill="${i % 2 ? '#fff1e4' : C.red}"/>`)
  }
  const goose = x => `<path d="M${x} -232v-14q0 -9 9 -9t9 9v5" fill="none" stroke="#2f1637" stroke-width="2.6"/><path d="M${x + 9} -234q9 -12 18 0z" fill="#2f1637"/><g class="glow"><path d="M${x + 10} -234h16l22 44h-60z" fill="url(#lampCone)"/><circle cx="${x + 18}" cy="-233" r="3.6" fill="#fffbe0"/></g>`
  return [
    // light on the snow, in front of everything the shop throws it from
    `<path d="M-16 0H${W + 52}L${W + 84} 18H-46Z" fill="#9d86bd"/>`,
    g('class="glow"',
      `<path d="M20 2H130L118 128H-76Z" fill="url(#yardLight)"/><path d="M186 2H296L404 128H198Z" fill="url(#yardLight)"/><path d="M138 2H178L200 150H112Z" fill="url(#yardLight)"/>`,
      `<ellipse cx="158" cy="-70" rx="330" ry="190" fill="url(#shopHalo)"/>`),
    // side wall and roof
    poly([[W, 0], [W, -214], [W + 48, -196], [W + 48, 0]], `fill="${C.brickD}"`), rect(W + 14, -96, 20, 34, C.plum2), rect(W + 14, -96, 20, 34, 'url(#lampFill)', 'class="glow"'), `<path d="M${W + 24} -96v34M${W + 14} -80h20" stroke="#4a1f35" stroke-width="2"/>`,
    poly([[W - 4, -222], [W + 48, -202], [W + 52, -194], [W, -212]], `fill="${C.snow}"`),
    rect(262, -262, 22, 40, C.brickD), rect(259, -266, 28, 6, C.snow), smoke(273, -270),
    // front
    poly([[0, 0], [0, -214], [64, -214], [64, -232], [252, -232], [252, -214], [W, -214], [W, 0]], `fill="${C.brick}"`),
    `<path d="${brick.join('')}" stroke="${C.brickL}" stroke-width="3" opacity=".7"/>`,
    g('class="glow"', `<path d="M0 0V-118H${W}V0Z" fill="url(#wallWarm)"/>`),
    rect(-3, -218, 70, 6, '#e3c3cb'), rect(249, -218, 70, 6, '#e3c3cb'), rect(61, -237, 194, 7, '#e3c3cb'),
    snowCap(-3, -217, 68, 8), snowCap(251, -217, 68, 8), snowCap(61, -236, 194, 9),
    // sign
    rect(20, -204, W - 40, 48, '#e9c9c4'), rect(24, -200, W - 48, 40, C.red), `<path d="M27.500 -196.500h${W - 55}v33h${-(W - 55)}z" fill="none" stroke="${C.lamp}" stroke-width="1.6"/>`,
    far ? '' : `<text class="fascia" x="${W / 2 + 2.4}" y="-168.400" text-anchor="middle" fill="${C.redX}">Grocery</text><text class="fascia" x="${W / 2}" y="-170.600" text-anchor="middle" fill="#fff6ec">Grocery</text>`,
    [48, 140, 232].map(goose),
    win(18, 112), win(186, 112),
    // door
    rect(138, -114, 40, 114, C.redX), rect(143, -108, 30, 62, C.plum2), rect(143, -108, 30, 62, 'url(#shopLight)', 'class="glow"'), rect(143, -40, 30, 32, C.redD), `<circle cx="170" cy="-50" r="2.4" fill="${C.lamp}"/>`,
    rect(147, -92, 22, 14, '#fff7ea', 'rx="1"'), `<path d="M151 -85h14" stroke="${C.red}" stroke-width="3.4" stroke-linecap="round"/><path d="M158 -92v-9" stroke="#4a1f35" stroke-width="1"/>`,
    // paper signs taped to the glass
    `<g transform="rotate(-3 40 -58)">${rect(24, -72, 30, 24, '#fff7ea')}<path d="M29 -65h20M29 -58h13" stroke="${C.red}" stroke-width="3.4" stroke-linecap="round"/></g><g transform="rotate(2 280 -60)">${rect(262, -74, 30, 24, '#fff7ea')}<path d="M267 -67h20M267 -60h14" stroke="${C.dusk}" stroke-width="3.4" stroke-linecap="round"/></g>`,
    // awning with snow
    stripes, `<path d="M14 -148H${W - 14}L${W - 12} -143H12Z" fill="${C.redX}" opacity=".5"/>`, snowCap(12, -146, W - 24, 7),
    `<path d="M-4 -4h${W + 8}v6h${-(W + 8)}z" fill="#b99ec8"/>`,
    // what waits by the door
    g(at(-2, 0), [[0, 0], [23, 0], [11, -20]].map(([x, y]) => rect(x, y - 19, 22, 19, '#d99a5f') + rect(x, y - 19, 6, 19, '#b87643') + rect(x + 9, y - 19, 4, 19, '#f3cf96'))),
    `<path d="M300 0v-22q12 -5 24 0v22q-12 5 -24 0z" fill="#8b4a4a"/><path d="M300 -15q12 5 24 0M300 -7q12 5 24 0" fill="none" stroke="#5b2a3d" stroke-width="2"/><path d="M299 -22q13 -9 26 0q-13 5 -26 0z" fill="${C.snow}"/>`,
    // roof sign: the only words the lit shop needs
    far ? g('', `<path d="M100 -236v-20M216 -236v-20" stroke="${C.plum2}" stroke-width="8"/>`, rect(68, -346, 180, 96, C.plum2, 'rx="12"'), rect(78, -336, 160, 76, C.lamp, 'rx="6" class="glow"'), `<g transform="translate(158 -298) scale(4.2) translate(-111.5 -129.500)" fill="${C.ink}"><path d="M98 121h15v11H98zM115 124h6l4 5v3h-10z"/><circle cx="103" cy="134" r="3"/><circle cx="118" cy="134" r="3"/></g>`, snowCap(68, -344, 180, 12)) : g('id="stops-here"',
      `<path d="M66 -240v-14M248 -240v-14M112 -240l8 -14M202 -240l-8 -14" stroke="${C.plum2}" stroke-width="4"/>`,
      rect(28, -301, 262, 50, C.plum2, 'rx="6"'), rect(33, -296, 252, 40, '#6b5488', 'rx="3"'), rect(33, -296, 252, 40, C.lamp, 'rx="3" class="glow"'),
      `<text class="stops-text" x="159" y="-268" text-anchor="middle">The truck stops here</text>`, snowCap(28, -300, 262, 6)),
  ]
}

// ---------------------------------------------------------------- poles and wires
const POLES = [[140, 452, 196], [366, 452, 196], [596, 452, 198], [820, 448, 198], [1070, 446, 198], [1290, 478, 236]]
const arm = i => { const [x, y, h] = POLES[i]; return [x, y - h + 10] }
const pole = ([x, y, h]) => {
  const s = h / 190
  const bar = (dy, w) => `M${n(x - w * s)} ${n(y - h + dy * s)}h${n(2 * w * s)}`
  return g('', `<path d="M${x} ${y}V${y - h}" stroke="#33234c" stroke-width="${n(5.4 * s)}" stroke-linecap="round"/>`,
    `<path d="${bar(14, 19)}${bar(26, 14)}" stroke="#33234c" stroke-width="${n(3.8 * s)}" stroke-linecap="round"/>`,
    `<path d="${bar(11.6, 18)}" stroke="${C.snow}" stroke-width="${n(2 * s)}" stroke-linecap="round"/>`,
    `<path d="${[-17, -9, 9, 17].map(k => `M${n(x + k * s)} ${n(y - h + 10 * s)}v${n(-5 * s)}`).join('')}" stroke="#a58fc0" stroke-width="${n(3 * s)}" stroke-linecap="round"/>`,
    `<path d="M${n(x - 13)} ${y + 1}q13 -8 27 0z" fill="${C.snow}"/>`)
}
const span = (a, b, sag) => `Q${n((a[0] + b[0]) / 2)} ${n((a[1] + b[1]) / 2 + sag * 2)} ${n(b[0])} ${n(b[1])}`
const run = (from, poles, drop, end) => {
  let p = from, d = `M${n(from[0])} ${n(from[1])}`
  poles.forEach((i, k) => { const [x, y] = arm(i); const q = [x, y + drop]; d += span(p, q, k ? 10 : 9); p = q })
  return d + span(p, end, 11)
}
const lines = [
  ['a', run([716, 312], [3, 4, 5], -3, [1519, 268])],
  ['c', run([1226, 324], [5], 13, [1519, 292])],
]
const near = [[868, 452, 246], [1236, 462, 262]]
const nearRun = (from, first, drop, end) => { const top = i => [near[i][0], near[i][1] - near[i][2] + 12 + drop]; let p = from, d = `M${from.join(' ')}`; for (const i of first ? [0, 1] : [1]) { d += span(p, top(i), first && i ? 17 : 6); p = top(i) } return d + span(p, end, 4) }
const nearLines = [['a', nearRun([914, 292], true, -3, [1262, 217])], ['c', nearRun([1180, 326], false, 13, [1262, 239])]]
const plainWire = () => { let d = ''; for (const o of [-3, 5]) { const p = [0, 1, 2, 3].map(arm).map(([x, y]) => [x, y + o]); d += `M-1200 ${n(p[0][1])}H-90${span([-90, p[0][1]], p[0], 10)}`; for (let i = 1; i < 4; i++) d += span(p[i - 1], p[i], 10) } return `<path d="${d}" fill="none" stroke="#33234c" stroke-width="1.3"/>` }
const wires = (set, tag) => set.map(([k, d]) => g(`class="line" data-line="${k}"`,
  `<path d="${d}" fill="none" stroke="#33234c" stroke-width="1.6"/>`,
  g(`class="glow" mask="url(#run-${k}${tag})"`, `<path class="halo" d="${d}"/><path class="halo inner" d="${d}"/><path class="bulbs" d="${d}"/>`)))
const masks = () => [[lines, ''], [nearLines, '-near']].flatMap(([set, tag]) => set.map(([k, d]) => `<mask id="run-${k}${tag}" maskUnits="userSpaceOnUse" x="600" y="160" width="960" height="220"><path class="reveal" d="${d}" pathLength="1"/></mask>`)).join('')

const keeper = (x, y, s = 1) => g('id="keeper" ' + at(x, y, s),
  `<path d="M-12 1H50L96 62H22Z" fill="#8f77ad" opacity=".55"/>`,
  // hand truck and three cases
  [0, 1, 2].map(i => rect(34, -20 - i * 17.5, 23, 16.5, '#d99a5f') + rect(34, -20 - i * 17.5, 6, 16.5, '#b87643') + rect(44, -20 - i * 17.5, 4, 16.5, '#f3cf96')),
  `<path d="M29 -3h27M30 -4L25 -66q0 -5 -6 -5" fill="none" stroke="${C.ink}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="30" cy="-5" r="6" fill="${C.ink}"/><circle cx="30" cy="-5" r="2.2" fill="#d9c6da"/>`,
  // boots, legs, coat
  `<path d="M-14 0q-1 -7 5 -9l5 1v8zM2 0v-9h8q3 3 2 9z" fill="${C.ink}"/><path d="M-10 -8L-10 -40H-1L-3 -8zM3 -8L1 -40H11L10 -8z" fill="#46345f"/>`,
  `<path d="M9 -78Q22 -72 21 -64" fill="none" stroke="#2f2147" stroke-width="9" stroke-linecap="round"/><circle cx="20" cy="-62" r="5" fill="${C.red}"/>`,
  `<path d="M-15 -34Q-17 -62 -11 -81Q0 -89 11 -81Q18 -60 17 -32Q0 -26 -15 -34Z" fill="#3a2a55"/><path d="M11 -81Q18 -60 17 -32L13 -31Q14 -58 7 -83Z" fill="#ffc97a"/>`,
  `<path d="M-15.5 -36Q-16 -56 -11 -71H2Q4 -50 2 -29Q-7 -30 -15.5 -36Z" fill="${C.cream}"/><path d="M-9 -71L-6 -84M0 -71L2 -84" stroke="${C.cream}" stroke-width="2.4"/>`,
  // waving arm
  `<path d="M-8 -78Q-22 -82 -26 -101" fill="none" stroke="#3a2a55" stroke-width="9" stroke-linecap="round"/><g class="wave"><circle cx="-27" cy="-106" r="5.6" fill="${C.red}"/><path d="M-23 -108l4 -4" stroke="${C.red}" stroke-width="3.6" stroke-linecap="round"/></g>`,
  // scarf, head, hat
  `<circle cx="-1" cy="-95" r="9.6" fill="#b9795c"/><path d="M4 -103Q13 -101 11 -87L4 -88Z" fill="#40233a"/><circle cx="-7" cy="-95" r="1.3" fill="${C.ink}"/><path d="M-9 -90q3 2.4 6 .6" fill="none" stroke="${C.ink}" stroke-width="1.2" stroke-linecap="round"/>`,
  `<path d="M-10 -84Q0 -79 11 -85L10 -90Q0 -84 -9 -89Z" fill="${C.red}"/><path d="M8 -87q11 5 20 -1l1 7q-11 6 -21 1Z" fill="${C.red}"/>`,
  `<path d="M-11.5 -98Q-12 -111 0 -111Q11 -111 10.5 -98Z" fill="${C.red}"/><rect x="-13" y="-102" width="25" height="6.4" rx="3" fill="${C.cream}"/><circle cx="0" cy="-113" r="4.4" fill="${C.cream}"/>`)
const roadShape = `<path d="M-400 660Q700 636 1300 652T2800 640V788Q1900 776 1200 790T-400 782Z" fill="#6d5688"/><path d="M-400 660Q700 636 1300 652T2800 640V646Q1900 654 1300 659T-400 668Z" fill="#e3d6ee"/><path d="M-400 690Q700 668 1300 684T2800 672M-400 752Q700 738 1300 752T2800 742" fill="none" stroke="#8d76a8" stroke-width="5" opacity=".7"/><path d="M-400 720Q700 702 1300 716T2800 704" fill="none" stroke="#f0e2f2" stroke-width="5" stroke-dasharray="46 34"/><path d="M-400 776Q300 760 900 778T2000 772T2800 780V1200H-400Z" fill="#cdbbdf"/><path d="M-400 790Q300 768 900 786T2000 779T2800 790V1200H-400Z" fill="${C.snow}"/>`
// ---------------------------------------------------------------- truck parts (shared with the page's big truck)
const wheel = () => [
  `<circle r="43" fill="#1f0d25"/><circle r="36" fill="none" stroke="#43305a" stroke-width="3"/><circle r="25" fill="#e8dbee"/><circle r="25" fill="none" stroke="#b79fc9" stroke-width="3"/>`,
  Array.from({ length: 6 }, (_, i) => `<circle cx="${n(15.5 * Math.cos(i * Math.PI / 3))}" cy="${n(15.5 * Math.sin(i * Math.PI / 3))}" r="4" fill="#5b4a7d"/>`).join(''),
  `<circle r="8.5" fill="${C.red}"/><circle r="3" fill="${C.lamp}"/>`,
]
const cab = () => [
  // everything is measured up from the road at y=0; the nose points right
  `<path d="M-14 -58H6V-46H-14Z" fill="${C.ink}"/>`,
  rect(8, -56, 86, 11, C.ink), `<rect x="14" y="-46" width="70" height="28" rx="13" fill="#b7a4c9"/><rect x="14" y="-46" width="70" height="10" rx="5" fill="#dccfe6"/><path d="M30 -46v28M67 -46v28" stroke="#7a6296" stroke-width="3"/>`,
  // inside of the wheel arch
  `<path d="M93 -52A57 57 0 0 1 207 -52V-46H93Z" fill="#1f0d25"/>`,
  // body
  `<path d="M4 -54V-238Q4 -266 32 -267L98 -268Q121 -268 128 -247L149 -176L196 -170Q226 -165 230 -132L233 -72V-54H206A57 57 0 0 0 94 -54Z" fill="${C.red}"/>`,
  // shade under the belt line, and the round fender
  `<path d="M4 -54V-128H232L233 -72V-54H206A57 57 0 0 0 94 -54Z" fill="${C.redD}"/>`,
  `<path d="M82 -54Q84 -120 150 -122Q206 -122 226 -84L233 -72V-54H206A57 57 0 0 0 94 -54Z" fill="${C.red}"/><path d="M82 -54Q84 -120 150 -122Q206 -122 226 -84" fill="none" stroke="#e8566a" stroke-width="2.5"/>`,
  `<path d="M4 -132H231" stroke="${C.lamp}" stroke-width="3"/>`,
  // glass, with the evening in it and somebody driving
  `<path d="M24 -178V-236Q24 -248 36 -248H92Q106 -248 110 -236L126 -178Z" fill="#8f7fc0"/><path d="M24 -178V-236Q24 -248 36 -248H60L40 -178Z" fill="#a99ad2"/>`,
  `<path d="M52 -178q1 -21 15 -24q-6 -6 -5 -15q1 -13 14 -13q11 0 13 10l5 2l-5 3q1 13 -9 15q13 3 16 22z" fill="${C.ink}"/><path d="M60 -221q2 -13 15 -13q12 0 14 11l9 3q-19 3 -38 -1z" fill="${C.redX}"/>`,
  `<path d="M24 -178V-236Q24 -248 36 -248H92Q106 -248 110 -236L126 -178Z" fill="none" stroke="${C.redX}" stroke-width="4"/>`,
  `<path d="M121 -248L141 -178" stroke="#cbbfe6" stroke-width="5" stroke-linecap="round"/>`,
  // door, handle, mirror
  `<path d="M16 -60V-170M16 -172H132L136 -128" fill="none" stroke="${C.redX}" stroke-width="2.4" opacity=".7"/>`, rect(24, -158, 20, 5, '#e8dbee', 'rx="2.5"'),
  `<path d="M128 -214h16" stroke="${C.ink}" stroke-width="3"/><rect x="141" y="-230" width="12" height="38" rx="4" fill="${C.ink}"/>`,
  // hood vents, lamp, bumper
  `<path d="M160 -156h34M160 -148h38M160 -140h40" stroke="${C.redX}" stroke-width="3" stroke-linecap="round"/>`,
  `<ellipse cx="222" cy="-108" rx="9" ry="14" fill="#e8dbee"/><ellipse cx="225" cy="-108" rx="7" ry="11" fill="${C.lamp}"/>`,
  `<rect x="206" y="-70" width="36" height="17" rx="6" fill="#dccfe6"/><rect x="206" y="-61" width="36" height="8" rx="4" fill="#a890bd"/>`,
  // roof lamps and snow
  [40, 66, 92].map(x => rect(x, -274, 9, 6, '#f7b955', 'rx="2"')), `<path d="M2 -258Q6 -276 32 -275L60 -276Q92 -280 112 -272Q124 -268 127 -252Q116 -262 98 -261Q60 -256 34 -260Q10 -262 2 -246Z" fill="${C.snow}"/>`,
]
const truck = () => g('class="scene-truck"',
  g('class="truck-body"',
    `<path d="M-300 -4H262L300 8H-330Z" fill="#4a3866" opacity=".55"/>`,
    rect(-300, -62, 316, 12, C.ink), rect(-296, -272, 292, 214, '#f4e9f5'), rect(-296, -272, 60, 214, '#ddcde6'), rect(-296, -108, 292, 50, C.red), rect(-296, -272, 292, 10, '#c9b6dc'), rect(-10, -272, 6, 214, '#c9b6dc'),
    `<text class="truck-name" x="-150" y="-166" text-anchor="middle">Same Truck</text>`,
    snowCap(-300, -270, 300, 9), `<use href="#cab"/>`),
  g('class="beam glow"', `<use href="#beam-shape"/>`),
  `<g transform="translate(-222 -43)"><g class="wheel"><use href="#wheel"/></g></g><g transform="translate(-128 -43)"><g class="wheel"><use href="#wheel"/></g></g><g transform="translate(150 -43)"><g class="wheel"><use href="#wheel"/></g></g>`,
)

// ---------------------------------------------------------------- put it together
const defs = `<defs>
<linearGradient id="lampFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffeb9e"/><stop offset="1" stop-color="#f7b955"/></linearGradient>
<linearGradient id="shopLight" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffbe0"/><stop offset=".55" stop-color="#ffe58a"/><stop offset="1" stop-color="#f9bd5c"/></linearGradient>
<linearGradient id="spillFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd87c" stop-opacity=".85"/><stop offset="1" stop-color="#ffd87c" stop-opacity="0"/></linearGradient>
<linearGradient id="yardLight" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe9a4" stop-opacity=".95"/><stop offset="1" stop-color="#ffcf8a" stop-opacity="0"/></linearGradient>
<linearGradient id="lampCone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3b8" stop-opacity=".75"/><stop offset="1" stop-color="#fff3b8" stop-opacity="0"/></linearGradient>
<linearGradient id="wallWarm" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ffb45e" stop-opacity=".42"/><stop offset="1" stop-color="#ffb45e" stop-opacity="0"/></linearGradient>
<radialGradient id="shopHalo"><stop offset="0" stop-color="#ffcf7d" stop-opacity=".5"/><stop offset="1" stop-color="#ffcf7d" stop-opacity="0"/></radialGradient>
<linearGradient id="beam"><stop offset="0" stop-color="#fff0b0" stop-opacity=".85"/><stop offset=".95" stop-color="#fff0b0" stop-opacity="0"/></linearGradient>
<radialGradient id="pool"><stop offset="0" stop-color="#fff0b0" stop-opacity=".6"/><stop offset="1" stop-color="#fff0b0" stop-opacity="0"/></radialGradient>
<g id="beam-shape"><path d="M229 -117L590 -96V-2L229 -99Z" fill="url(#beam)"/><ellipse cx="400" cy="-16" rx="170" ry="17" fill="url(#pool)"/></g>
${masks()}
<g id="wheel">${wheel().join('')}</g>
<g id="cab">${cab().flat(9).join('')}</g>
<g id="road">${roadShape}</g>
</defs>`
const style = `<style>
.scene{overflow:visible}
.scene text{font-family:"Lilita One","Arial Black",sans-serif}
.scene .count-text{font-size:20px;fill:#2a1230}
.scene .fascia{font-size:30px;letter-spacing:.6px}
.scene .stops-text{font-size:25px;fill:#2a1230}
.scene .truck-name{font-size:50px;fill:#c9243a}
.scene :is(.halo,.bulbs,.reveal){fill:none;stroke-linecap:round;stroke-dasharray:0 14}
.scene .halo{stroke:#ffe08f;stroke-width:17;opacity:.16}
.scene .inner{stroke-width:10;opacity:.32}
.scene .bulbs{stroke:#fff3bd;stroke-width:5.4}
.scene .reveal{stroke:#fff;stroke-width:24;stroke-dasharray:1 2}
/* Lights are on by default. data-off on a shop, a line or the store turns that one off. */
.scene .glow{transition:opacity .4s}
.scene [data-off] .glow{opacity:0}
.scene [data-off] :is(.count-text,.stops-text){fill:#fbf4f8}
/* Narrow screens: the shops stand closer together. */
.scene .near{display:none}
@media (max-width:1079px){
.scene .near{display:inline}
.scene :is(.wide,.stubble){display:none}
.scene #sky{transform:translate(-190px)}
.scene #elevator{transform:translate(1094px,374px) scale(.95)}
.scene [data-shop=a]{transform:translate(892px,462px) scale(1.12)}
.scene [data-shop=a] .count{transform:translate(-1px,28px) scale(1.33)}
.scene [data-shop=b]{transform:translate(1026px,398px) scale(.3)}
.scene [data-shop=c]{transform:translate(1112px,464px) scale(1.06)}
.scene [data-shop=c] .count{transform:translate(-22px,24px) scale(1.4)}
.scene #store{transform:translate(1256px,464px) scale(.82)}
.scene #stops-here{transform:translate(-91px,98px) scale(1.425)}
.scene .fascia{font-size:36px}
.scene #keeper{transform:translate(1440px,474px) scale(.84)}
}
/* The opening: class "arrive" on the svg or anything around it. Plays once, 3.4 s. */
@media (prefers-reduced-motion:no-preference){
.arrive .glow{animation:light-on .45s var(--at,0s) both}
.arrive :is(.count-text,.stops-text){animation:sign-on .1s var(--at,0s) both}
.arrive .reveal{animation:run-along var(--for) var(--at) cubic-bezier(.45,.1,.4,1) both}
.arrive [data-shop=a]{--at:.35s}.arrive [data-shop=b]{--at:.65s}.arrive [data-shop=c]{--at:.95s}
.arrive [id^=run-a]{--at:.6s;--for:1.5s}.arrive [id^=run-c]{--at:1.2s;--for:.9s}
.arrive #store{--at:2.15s}.arrive #stops-here{--at:2s}
.arrive .wave{animation:wave .34s 2.3s 3 alternate both;transform-origin:-24px -96px}
.arrive .scene-truck{animation:roll-in 1.6s cubic-bezier(.16,.84,.3,1) both}
.arrive .wheel{animation:wheel-in 1.6s cubic-bezier(.16,.84,.3,1) both}
}
@keyframes light-on{0%,18%{opacity:0}24%{opacity:.7}34%{opacity:.15}60%,100%{opacity:1}}
@keyframes sign-on{from{fill:#fbf4f8}}
@keyframes run-along{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes wave{from{transform:rotate(-14deg)}to{transform:rotate(16deg)}}
@keyframes roll-in{from{transform:translate(-1700px)}}
@keyframes wheel-in{from{transform:rotate(-1400deg)}}
</style>`

// ---------------------------------------------------------------- one small picture for every outcome of a ride
const grad = defs.slice(0, defs.indexOf('<mask')) + defs.slice(defs.indexOf('<g id="wheel"'), defs.indexOf('<g id="road"')) + '</defs>'
const WIRE = [[116, 62], [236, 42], [372, 42], [462, 34]]
const wireTo = (k, sag = 9) => WIRE.slice(1, k + 1).reduce((d, p, i) => d + span(WIRE[i], p, sag), `M${WIRE[0].join(' ')}`)
const bulbs = d => `<path d="${d}" fill="none" stroke="#ffe08f" stroke-width="11" stroke-linecap="round" stroke-dasharray="0 12" opacity=".35"/><path d="${d}" fill="none" stroke="#fff3bd" stroke-width="4.6" stroke-linecap="round" stroke-dasharray="0 12"/>`
const smallTruck = x => g(at(x, 178, .3), truck().replace(/<text.*?<\/text>/, ''))
const ride = ({ lit = 0, home, cut, truckAt, people, snow }) => {
  seed = 29
  const wire = cut ? `M116 62Q176 70 236 42M372 42Q417 54 462 34M236 42Q262 74 258 122M372 42Q356 66 350 88` : wireTo(3)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 196">${grad}${[
    rect(0, 0, 640, 196, '#3a2b5e'), [[430, 190, '#4b376e'], [330, 148, '#61427c'], [240, 108, '#7f518b'], [160, 74, '#a66293'], [92, 44, '#cc7392']].map(([a, b, c]) => `<ellipse cx="304" cy="124" rx="${a}" ry="${b}" fill="${c}"/>`),
    `<path d="M0 118Q160 108 320 116T640 112V196H0Z" fill="#a189bf"/><path d="M0 142Q200 130 400 142T640 138V196H0Z" fill="#cbbade"/>`,
    g(at(58, 150, .95), shopA(home, null)), g(at(446, 152, .42), store(true)),
    home ? [[154, 0], [170, 0], [161, -14]].map(([x, y]) => rect(x, 137 + y, 15, 13.5, '#d99a5f') + rect(x, 137 + y, 4, 13.5, '#b87643')) : '',
    [[236, 148], [372, 148]].map(([x, y]) => `<path d="M${x} ${y}V32M${x - 13} 42h26" stroke="#33234c" stroke-width="4" stroke-linecap="round"/><path d="M${x - 12} 39.500h24" stroke="${C.snow}" stroke-width="2" stroke-linecap="round"/>`),
    `<path d="${wire}" fill="none" stroke="#33234c" stroke-width="1.8"/>`, lit ? bulbs(wireTo(lit)) : '',
    `<path d="M0 163Q320 157 640 162V186H0Z" fill="#6d5688"/><path d="M0 175Q320 169 640 174" fill="none" stroke="#f0e2f2" stroke-width="2.6" stroke-dasharray="20 15"/><path d="M0 186Q320 180 640 185V196H0Z" fill="${C.snow}"/>`,
    truckAt ? smallTruck(truckAt) : '', people ? g(at(588, 176, .62), keeper(0, 0)) : '',
    snow ? `<path d="${Array.from({ length: 70 }, () => `M${n(between(0, 640))} ${n(between(0, 180))}h0`).join('')}" stroke="${C.snow}" stroke-width="3.6" stroke-linecap="round"/>` : '',
  ].flat(9).join('')}</svg>`
}
const ART = {
  open: ride({ lit: 1 }),
  deal: ride({ lit: 3, truckAt: 250 }),
  agreed: ride({ lit: 3, home: true, truckAt: 420, people: true }),
  none: ride({ truckAt: 606 }),
  off: ride({ cut: true, snow: true }),
}

const svg = `<svg class="scene" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2400 900" role="img" aria-label="Winter dusk on the plains. Two small dark shops need 14 and 24 cases. Lights run along the telephone wires from both of them to a lit grocery, where the truck stops. A second lit grocery stands farther off.">
${style}${defs}
${g('id="sky"', sky(), stars(), clouds(), geese())}
${g('id="far"', land(356, 3, '#7a5a93'), treeline(690, 880, 360, 15, '#5d4379'), treeline(1500, 1700, 360, 13, '#5d4379'), treeline(240, 470, 360, 17, '#5d4379'), treeline(1980, 2260, 360, 16, '#5d4379'), waterTower(1006, 372, .82), elevator(), land(370, 4, '#8a6da7', 300), stubble())}
${g('id="mid"', land(398, 6, '#a189bf', 700), g('class="wide"', farm(420, 424), windmill(560, 426)), land(432, 8, '#b8a3d2', 120), fence(300, 470, 1240, 404, 34, 20, 7), drift(770, 446, 150, 7, '#cdbce0'), drift(1010, 452, 130, 6, '#cdbce0'), drift(1310, 462, 170, 9, '#cdbce0'), drift(420, 462, 170, 8, '#cdbce0'), bale(1330, 452, 1.1), bale(1362, 456, 1.15), bale(836, 462, 1.05), tufts([[600, 462, 1], [806, 458, .9], [1046, 456, .9], [1410, 470, 1.1], [1296, 482, 1.1]]))}
${g('id="shops"', g('class="shop" data-shop="b" ' + at(892, 416, .36), store(true)), g('class="shop" data-shop="a" ' + at(646, 446), shopA()), g('class="shop" data-shop="c" ' + at(1165, 440), shopC()))}
${g('id="yard"', land(520, 10, '#cbbade', 400), `<path d="M900 800Q1180 640 1480 590T1900 566T2400 560H3600V2400H900Z" fill="#d9cbe8"/>`)}
${(seed = 1573233225, '')}${tree(1934, 548, 76, 6, '#3a2850', .54, .05, 17)}<path d="M1900 552q34 -20 72 0q-36 9 -72 0z" fill="${C.snow}"/>
${g('class="wide"', plainWire(), POLES.map(pole), wires(lines, ''))}
${g('class="near"', near.map(pole), wires(nearLines, '-near'))}
${g('id="store" ' + at(1492, 556), store())}
${drift(640, 560, 330, 12, '#d9cbe8')}${drift(1010, 604, 380, 12, '#e3d6ee')}${drift(1330, 640, 260, 9, '#e6dbf0')}${drift(1880, 640, 300, 12, '#e6dbf0')}${tufts([[1888, 612, 1.3], [1432, 604, 1.1], [980, 590, 1.2]])}
${keeper(1742, 628, 1.04)}
<use class="scene-road" href="#road"/>
${g(at(1172, 744, .84), truck())}
</svg>`
writeFileSync(process.argv[2], svg)
if (process.argv[3]) for (const [name, art] of Object.entries(ART)) writeFileSync(`${process.argv[3]}ride-${name}.svg`, art)
console.log('bytes', svg.length)
