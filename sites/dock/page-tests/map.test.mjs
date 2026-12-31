// node --test sites/dock/page-tests/map.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawMap } from '../public/js/map.js';

const town = { name: 'Middle', lat: 40, lon: -100 };
const store = (name, lat, lon, miles) => ({ name, town: name, lat, lon, miles });
const north = store('North', 40.29, -100, 20);
const east = store('East', 40, -99.812, 10);

test('direction and distance are true', () => {
  const { center, dots, rings } = drawMap({ town, stores: [east, north], size: 500 });
  const [e, n] = dots;
  assert.ok(e.x > center && Math.abs(e.y - center) < 1, 'east is right');
  assert.ok(n.y < center && Math.abs(n.x - center) < 1, 'north is up');
  assert.ok(Math.abs((center - n.y) / (e.x - center) - 2) < 0.02, 'twice as far is twice as long');
  const ring = rings.find((r) => r.miles === 10);
  assert.ok(Math.abs(ring.r - (e.x - center)) < 0.5, 'a store 10 miles away lies on the 10 mile ring');
});

test('everything stays on the map, with two to four rings, at any scale', () => {
  for (const miles of [0.3, 1, 4.9, 14.4, 39, 40, 97, 150]) {
    const { dots, rings, center } = drawMap({ town, stores: [store('Far', 41, -99, miles)], size: 340 });
    assert.ok(rings.length >= 2 && rings.length <= 4, `${rings.length} rings at ${miles}`);
    assert.ok(rings.at(-1).miles >= miles && rings.at(-1).r <= center);
    assert.ok(dots[0].x > 0 && dots[0].x < 340 && dots[0].y > 0 && dots[0].y < 340);
  }
});

test('names never lie on each other, one name per town, the picked town first', () => {
  const crowd = Array.from({ length: 40 }, (_, i) => store(`Town number ${i % 30}`, 40.1 + (i % 7) / 100, -100.1 + (i % 5) / 100, 8 + (i % 7)));
  const { labels } = drawMap({ town, stores: crowd, picked: crowd[25], size: 340 });
  const boxes = labels.map((l) => l.box);
  assert.ok(labels.some((l) => l.text === 'Middle'));
  assert.ok(labels.some((l) => l.text === 'Town number 25'));
  assert.equal(new Set(labels.map((l) => l.text)).size, labels.length);
  for (const [i, a] of boxes.entries()) {
    assert.ok(a.left >= 0 && a.right <= 340 && a.top >= 0 && a.bottom <= 340);
    for (const b of boxes.slice(i + 1)) assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
  }
});

test('a store at the very center does not break it', () => {
  const { dots } = drawMap({ town, stores: [{ ...store('Here', 40, -100, 0) }], size: 340 });
  assert.ok(Number.isFinite(dots[0].x) && Number.isFinite(dots[0].y));
});
