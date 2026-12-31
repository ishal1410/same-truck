// Where everything goes on the neighbor map: true direction, true distance. Pure numbers; neighbors-view.js draws them.
const STEPS = [0.5, 1, 2, 5, 10, 20, 50];
const EDGE = 30;
const LINE = 22;
const LETTER = 8.6; // a little over Karla's middle width at 16px

const overlaps = (a, b) => a.right > b.left && b.right > a.left && a.bottom > b.top && b.bottom > a.top;

export function drawMap({ town, stores, picked = null, size }) {
  const center = size / 2;
  const farthest = Math.max(...stores.map(({ miles }) => miles), 0.5);
  const step = STEPS.find((each) => farthest <= each * 4);
  const outer = Math.max(2, Math.ceil(farthest / step));
  const scale = (center - EDGE) / (outer * step);
  const rings = Array.from({ length: outer }, (_, i) => ({ miles: step * (i + 1), r: step * (i + 1) * scale }));

  const dots = stores.map((store) => {
    const { dx, dy } = heading(town, store);
    return { store, x: center + dx * store.miles * scale, y: center - dy * store.miles * scale };
  });

  const taken = [boxAt(center - 12, center - 12, 24, 24)];
  const labels = [];
  // The name goes where it covers no other name and no ring's number. A name with no free place is left to the list.
  const write = (text, x, y, isPicked) => {
    const width = text.length * LETTER;
    const middle = Math.min(Math.max(x - width / 2, 0), size - width);
    const places = [[x + 14, y - LINE / 2], [x - 14 - width, y - LINE / 2], [middle, y + 12], [middle, y - 12 - LINE]];
    for (const [left, top] of places) {
      const box = boxAt(left, top, width, LINE);
      if (left < 0 || top < 0 || box.right > size || box.bottom > size || taken.some((other) => overlaps(box, other))) continue;
      taken.push(box);
      labels.push({ text, x: left + width / 2, y: top + LINE / 2, box, picked: isPicked });
      return;
    }
  };
  const named = new Set();
  const nameTown = ({ store, x, y }) => {
    if (!named.has(store.town)) write(store.town, x, y, store === picked);
    named.add(store.town);
  };
  dots.filter(({ store }) => store === picked).forEach(nameTown);
  taken.push(...dots.map(({ x, y }) => boxAt(x - 8, y - 8, 16, 16)));
  // A ring's number stands at its top, or at its bottom when a store or the picked town's name is in the way.
  for (const ring of rings) {
    const [box] = [-1, 1].map((side) => boxAt(center - 34, center + side * ring.r - 12, 68, 24)).filter((each) => !taken.some((other) => overlaps(each, other)));
    ring.y = (box ?? boxAt(0, center - ring.r - 12, 0, 24)).top + 12;
    if (box) taken.push(box);
  }
  write(town.name, center, center, false);
  dots.forEach(nameTown);
  return { center, rings, dots, labels };
}

const boxAt = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height });

// The compass direction from one place to another, as steps east and north that add up to 1.
function heading(from, to) {
  const rad = Math.PI / 180;
  const turn = (to.lon - from.lon) * rad;
  const east = Math.sin(turn) * Math.cos(to.lat * rad);
  const north = Math.cos(from.lat * rad) * Math.sin(to.lat * rad) - Math.sin(from.lat * rad) * Math.cos(to.lat * rad) * Math.cos(turn);
  const length = Math.hypot(east, north) || 1;
  return { dx: east / length, dy: north / length };
}
