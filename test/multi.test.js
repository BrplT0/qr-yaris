'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { CAR, createCar, collideCars } = require('../game/physics');
const { OVAL, project } = require('../game/tracks');
const { gridSlot } = require('../game/race');
const { PALETTE, pickColor } = require('../game/colors');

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

test('renkler benzersiz; 16 üstünde yeni renk üretilir', () => {
  const used = new Set();
  for (let i = 0; i < 40; i++) {
    const color = pickColor(used);
    assert.ok(!used.has(color));
    assert.strictEqual(i < PALETTE.length, PALETTE.includes(color));
    used.add(color);
  }
});
