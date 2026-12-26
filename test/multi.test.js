'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { CAR, createCar, collideCars } = require('../game/physics');
const { OVAL, project } = require('../game/tracks');
const { gridSlot } = require('../game/race');
const { PRIMARY, pickColor, distance } = require('../game/colors');

test('çarpışan arabalar ayrılır, seker ve yavaşlar', () => {
  const a = { ...createCar(100, 100, 0), vx: 200 };
  const b = createCar(130, 100, 0);
  const { cars: [x, y], hits } = collideCars([a, b]);
  assert.ok(y.x - x.x >= CAR.radius * 2 - 1e-6);
  assert.ok(y.vx > x.vx);
  assert.ok(x.slow > 0 && y.slow > 0);
  assert.strictEqual(hits.length, 1);
  assert.strictEqual(a.vx, 200);
});

test('16 araçlık grid asfaltta ve üst üste binmeden', () => {
  const slots = Array.from({ length: 16 }, (_, i) => gridSlot(OVAL, i));
  for (const [i, a] of slots.entries()) {
    assert.ok(project(OVAL, a.x, a.y).dist + CAR.radius <= OVAL.halfWidth);
    for (const b of slots.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= CAR.radius * 2);
  }
});

test('ilk 8 oyuncu ana renkleri alır; sonrakiler belirgin farklı ve benzersiz', () => {
  const used = [];
  for (let i = 0; i < 40; i++) {
    const color = pickColor(new Set(used));
    assert.ok(!used.includes(color));
    used.push(color);
  }
  assert.deepStrictEqual(used.slice(0, 8).sort(), [...PRIMARY].sort());
  const closest = (list) => Math.min(...list.flatMap((a, i) => list.slice(i + 1).map((b) => distance(a, b))));
  assert.ok(closest(used.slice(0, 8)) > 0.15, `ana renkler: ${closest(used.slice(0, 8))}`);
  assert.ok(closest(used.slice(0, 16)) > 0.1, `ilk 16: ${closest(used.slice(0, 16))}`);
});
