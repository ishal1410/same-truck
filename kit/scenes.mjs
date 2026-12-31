// Draws template/scenes/*.svg: four views of the evening that design/scene.svg shows, with parts taken from it.
// Only needed when the drawing changes: node kit/scenes.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const scene = readFileSync(join(import.meta.dirname, '../design/scene.svg'), 'utf8');

// The inside of the first group whose opening tag holds this text.
function part(mark, from = scene) {
  const start = from.lastIndexOf('<g', from.indexOf(mark));
  let depth = 0;
  for (const tag of from.slice(start).matchAll(/<g[ >]|<\/g>/g)) {
    depth += tag[0] === '</g>' ? -1 : 1;
    if (!depth) return from.slice(from.indexOf('>', start) + 1, start + tag.index);
  }
  throw new Error(`design/scene.svg has no ${mark}`);
}
// The small shops without the sign on the roof that says how many cases they need.
const plain = (shop) => shop.replace(part('class="count"', shop), '');
const put = (inner, x, y, size = 1) => `<g transform="translate(${x} ${y}) scale(${size})">${inner}</g>`;
const lights = scene.slice(scene.indexOf('<defs>') + 6, scene.indexOf('<mask')) + `<g id="wheel">${part('id="wheel"')}</g><g id="cab">${part('id="cab"')}</g>`;

const sky = ([x, y], base, rings) => `<path fill="${base}" d="M-400-1600H2000V800H-400z"/>` + rings.map(([rx, ry, color]) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${color}"/>`).join('');
const hill = (y, rise, color, bottom = 700) => `<path fill="${color}" d="M-400 ${y}Q100 ${y - rise} 700 ${y}T2000 ${y - rise / 2}V${bottom}H-400z"/>`;
let seed = 5;
const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const stars = (count, height) => `<path stroke="#fbf4f8" stroke-width="3" stroke-linecap="round" opacity=".75" d="${Array.from({ length: count }, () => `M${Math.round(chance() * 1600)} ${Math.round(chance() * height)}h0`).join('')}"/>`;
const wire = (d) => `<path d="${d}" fill="none" stroke="#33234c" stroke-width="2"/>`;
const bulbs = (d) => wire(d) + `<path d="${d}" fill="none" stroke="#ffe08f" stroke-width="15" stroke-linecap="round" stroke-dasharray="0 17" opacity=".35"/><path d="${d}" fill="none" stroke="#fff3bd" stroke-width="6" stroke-linecap="round" stroke-dasharray="0 17"/>`;

// A bare tree: every branch forks and thins out.
function tree(x, y, length, depth, color, spread = 0.5) {
  const lines = {};
  (function grow(x0, y0, angle, size, level) {
    const x1 = x0 + Math.cos(angle) * size, y1 = y0 + Math.sin(angle) * size;
    (lines[level] ??= []).push(`M${x0.toFixed(1)} ${y0.toFixed(1)}L${x1.toFixed(1)} ${y1.toFixed(1)}`);
    if (level > 1) for (const side of level % 2 ? [-1, 1] : [-1, 0.15, 1]) grow(x1, y1, angle + side * spread * (0.65 + chance() * 0.6), size * (0.66 + chance() * 0.16), level - 1);
  })(x, y, -Math.PI / 2, length, depth);
  return Object.entries(lines).map(([level, d]) => `<path d="${d.join('')}" fill="none" stroke="${color}" stroke-width="${(level ** 1.75 * length / 90).toFixed(1)}" stroke-linecap="round"/>`).join('');
}
const pole = (x, y, height) => `<path stroke="#33234c" stroke-linecap="round" stroke-width="8" d="M${x} ${y}V${y - height}"/><path stroke="#33234c" stroke-linecap="round" stroke-width="5" d="M${x - 30} ${y - height + 18}h60"/><path stroke="#fbf4f8" stroke-linecap="round" stroke-width="3" d="M${x - 28} ${y - height + 15}h56"/>`;
const cartons = (x, y, size, rows) => rows.flatMap((count, row) => Array.from({ length: count }, (_, i) => {
  const left = x + (i + row / 2) * (size + 3), top = y - (row + 1) * size;
  return `<path fill="#d99a5f" d="M${left} ${top}h${size}v${size}h-${size}z"/><path fill="#b87643" d="M${left} ${top}h${size * 0.24}v${size}h-${size * 0.24}z"/><path fill="#f3cf96" d="M${left + size * 0.45} ${top}h${size * 0.16}v${size}h-${size * 0.16}z"/>`;
})).join('');

const porch = plain(part('data-shop="a"'));
const pumps = plain(part('data-shop="c"'));

const SCENES = {
  // Plum Hollow: the light has nearly gone. One dark shop between bare plum trees.
  porch: ['Late winter dusk. A small wooden shop with dark windows stands in the snow between bare plum trees.',
    sky([560, 500], '#261b45', [[1250, 420, '#2e2250'], [950, 320, '#3a2b5e'], [700, 230, '#4b376e'], [480, 150, '#61427c'], [300, 84, '#7f518b']]),
    stars(60, 330), '<circle cx="850" cy="112" r="36" fill="#fbf4f8"/><circle cx="866" cy="103" r="34" fill="#2f2352"/>',
    hill(470, 14, '#4b376e'), hill(505, 24, '#7a63a0'),
    tree(735, 560, 70, 5, '#2b1d43', 0.55), tree(1455, 585, 92, 6, '#2b1d43', 0.5), hill(560, 20, '#a991c4'),
    put(porch, 935, 592, 3.5), hill(612, -14, '#cdbbdf'), hill(648, 16, '#fbf4f8')],
  // Juniper Bend: sundown at the bend in the highway.
  pumps: ['Sundown on the highway. A low store with one old gas pump under a canopy, its windows dark.',
    sky([1080, 430], '#61427c', [[1150, 390, '#7f518b'], [900, 300, '#a66293'], [690, 226, '#cc7392'], [500, 164, '#ec9190'], [330, 112, '#ffb795'], [190, 70, '#ffd6a0']]),
    '<circle cx="1080" cy="400" r="54" fill="#fff0cf"/>', hill(432, 8, '#8a5b8f'), put(part('id="elevator"'), 1330, 440, 0.8), hill(458, 14, '#a189bf'),
    pole(90, 470, 200), pole(760, 466, 170), pole(1240, 462, 140), pole(1560, 460, 120),
    wire('M-60 288Q10 312 90 286Q420 346 760 312Q1010 356 1240 336Q1410 366 1560 352'),
    hill(500, 10, '#cbbade'), put(pumps, 330, 566, 3.7),
    '<path fill="#6d5688" d="M-400 600Q700 560 2000 612V760H-400z"/><path fill="none" stroke="#f0e2f2" stroke-width="7" stroke-dasharray="62 46" d="M-400 652Q700 616 2000 664"/><path fill="none" stroke="#e3d6ee" stroke-width="8" d="M-400 602Q700 562 2000 614"/>'],
  // Bell Crossing: over the roofs of Main Street, with the lights strung across it.
  brick: ['Evening over the roofs of a small main street, with strings of lights from chimney to chimney.',
    sky([800, 330], '#3a2b5e', [[1300, 330, '#4b376e'], [980, 250, '#61427c'], [700, 180, '#7f518b'], [460, 120, '#a66293'], [260, 70, '#cc7392']]), stars(34, 150),
    [[0, 170, 210], [210, 130, 150], [360, 190, 250], [1010, 176, 170], [1180, 120, 210], [1390, 200, 230]].map(([x, top, width]) => `<path fill="#4a2f5c" d="M${x} 340V${top + 60}h${width}V340z"/><path fill="#fbf4f8" d="M${x - 4} ${top + 62}q6-12 18-12h${width - 28}q12 0 18 12z"/>${[0.18, 0.42, 0.66].map((at, i) => `<path fill="${i === 1 ? '#5f4a80' : '#f7c766'}" d="M${x + width * at} ${top + 90}h24v34h-24z"/>`).join('')}`).join(''),
    bulbs('M-20 150Q190 236 420 172Q610 262 800 168Q1000 262 1190 166Q1400 240 1620 146')],
  // Cotton Draw: the dock of the old seed barn on truck day, under the tree the shop is named for.
  barn: ['The loading dock of a big barn at sundown. The big door is open and lit, cartons wait, and a grocery truck stands in the yard under a great bare cottonwood tree.',
    sky([330, 400], '#7f518b', [[1300, 420, '#a66293'], [980, 320, '#cc7392'], [700, 230, '#ec9190'], [430, 150, '#ffb795'], [230, 84, '#ffd6a0']]),
    hill(420, 10, '#a86f97'), put(part('id="elevator"'), 520, 428, 0.62), hill(446, 12, '#b8a3d2'), tree(300, 566, 150, 7, '#3a2850', 0.46), hill(520, 12, '#d9cbe8'),
    // The barn's end wall, its open door and the dock in front of it
    '<path fill="#6f1230" d="M880 600V150H1700V600z"/><path fill="#9c1a30" d="M880 600V150H1660V600z"/><path stroke="#7d1329" stroke-width="3" d="M940 150V600M1000 150V600M1060 150V600M1120 150V600M1180 150V600M1240 150V600M1300 150V600M1360 150V600M1420 150V600M1480 150V600M1540 150V600M1600 150V600"/>',
    '<path fill="#fbf4f8" d="M850 150q4-30 40-30H1800v42H1640q-60 16-120 0t-130 2t-150 0t-140-2t-130 4t-120-10z"/>',
    '<path fill="url(#shopLight)" d="M1010 300h330v240h-330z"/><path fill="none" stroke="#fff1e4" stroke-width="12" d="M1004 540V294h342v246"/>',
    cartons(1040, 540, 44, [5, 3, 1]), '<path fill="#2b1d43" d="M1262 540v-120h10v104h46v16z"/><path fill="#c9243a" d="M1280 540v-64h54v64z"/><circle cx="1290" cy="542" r="11" fill="#1f0d25"/><circle cx="1326" cy="542" r="11" fill="#1f0d25"/>',
    // The awning says that a truck stops here.
    `<path fill="#2a1230" opacity=".28" d="M1010 300h330v44h-330z"/>${Array.from({ length: 11 }, (_, i) => `<path fill="${i % 2 ? '#fff1e4' : '#c9243a'}" d="M${983 + i * 35} 286h35v42q-17.5 18-35 0z"/>`).join('')}`,
    '<path fill="#5b4a7d" d="M930 540h490v14H930z"/><path fill="#43305a" d="M940 554h470v52H940z"/>', hill(606, 8, '#cdbbdf'),
    '<path fill="url(#yardLight)" d="M1010 606h330l110 94H900z"/>', `<g class="scene-truck">${put(part('class="scene-truck"').replace(/<text.*?<\/text>/, '').replace(/<g class="beam glow">.*?<\/g>/, ''), 700, 668, 0.82)}</g>`, hill(676, 6, '#fbf4f8')],
};
for (const [name, [label, ...parts]] of Object.entries(SCENES)) {
  const height = name === 'brick' ? 320 : 700;
  const drawing = parts.flat().join('');
  // Only the gradients and shapes that this drawing uses.
  const defs = drawing.includes('url(#') || drawing.includes('href="#') ? `<defs>${lights}</defs>` : '';
  const svg = `<svg viewBox="0 0 1600 ${height}" preserveAspectRatio="xMidYMax slice" role="img" aria-label="${label}">${defs}${drawing}</svg>\n`;
  writeFileSync(join(import.meta.dirname, 'template/scenes', `${name}.svg`), svg);
  console.log(name, svg.length);
}
