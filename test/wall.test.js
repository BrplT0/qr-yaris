'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { CAR, stepCar, createCar } = require('../game/physics');
const { OVAL, project, pointAt } = require('../game/tracks');

const max = OVAL.halfWidth + OVAL.shoulder - CAR.radius;
// Alt düzlükte, +y alt duvardır.
const at = (angle, extra) => ({ ...createCar(640, pointAt(OVAL, 0).y, angle), ...extra });

function drive(car, input, frames) {
  const log = [];
  for (let i = 0; i < frames; i++) {
    car = stepCar(car, input, 1 / 60, OVAL);
    log.push({ ...car, dist: project(OVAL, car.x, car.y).dist });
  }
  return log;
}

test('duvara çarpınca az geri seker, paralel hız korunur', () => {
  const car = at(0.6, { y: pointAt(OVAL, 0).y + max - 2, vx: 250, vy: 170 });
  const [hit] = drive(car, {}, 1);
  assert.strictEqual(hit.wallHit, true);
  assert.ok(hit.vy <= -CAR.wallBounceMin + 1 && hit.vy >= -CAR.wallBounceMax, `vy ${hit.vy}`);
  assert.ok(hit.vx > 200);
});

test('her açıdan yaslanınca bir kez seker; titremez, takılmaz', () => {
  for (const angle of [Math.PI / 2, 1, 0.5, 0.15, Math.PI - 0.5]) {
    const log = drive(at(angle), { gas: true }, 150);
    const hits = log.filter((c) => c.wallHit).length;
    assert.ok(hits <= 1, `${angle}: ${hits} sekme`);
    const settled = log.slice(90);
    for (const [i, c] of settled.entries()) {
      assert.ok(Math.hypot(c.vx, c.vy) > 100, `${angle}: takıldı`);
      if (i) assert.ok(Math.abs(c.dist - settled[i - 1].dist) < 3, `${angle}: titreme`);
    }
  }
});

test('duvardan ayrılıp yeniden çarpınca yine seker', () => {
  const car = at(0.6, { y: pointAt(OVAL, 0).y + max - 2, vx: 250, vy: 170, touch: 0 });
  assert.strictEqual(drive(car, {}, 1)[0].wallHit, true);
  assert.strictEqual(drive({ ...car, touch: 0.3 }, {}, 1)[0].wallHit, false);
});
