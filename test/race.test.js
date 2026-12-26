'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { CAR, createCar, stepCar } = require('../game/physics');
const { OVAL, project, pointAt } = require('../game/tracks');
const { FINISH_WINDOW_MS, createRace, updateRacer, tickRace, standings } = require('../game/race');

const L = OVAL.length;
const at = (s) => {
  const p = pointAt(OVAL, s);
  return createCar(p.x, p.y, p.angle);
};

function started(cars = [['a', at(-50)]]) {
  const race = createRace(OVAL, cars, { countdownMs: 0 });
  tickRace(race, 1);
  return race;
}

// Arabayı merkez çizgisi boyunca küçük adımlarla taşır (eksi mesafe: geri).
function slide(race, from, distance, id = 'a') {
  const step = Math.sign(distance) * 20;
  for (let d = 0; Math.abs(d) <= Math.abs(distance); d += step) updateRacer(OVAL, race, id, at(from + d));
  return race.racers.get(id);
}

test('pist ekrana sığar', () => {
  const margin = OVAL.halfWidth + OVAL.shoulder;
  for (const [x, y] of OVAL.points) {
    assert.ok(x - margin >= 0 && x + margin <= 1280);
    assert.ok(y - margin >= 0 && y + margin <= 720);
  }
});

test('tam tur sayılır, ilk çizgi geçişi sayılmaz', () => {
  const race = started();
  assert.strictEqual(slide(race, -50, 100).laps, 0);
  assert.strictEqual(slide(race, 50, L).laps, 1);
});

test('checkpoint atlayınca, geri gidince ve çizgide ileri geri yapınca tur sayılmaz', () => {
  const race = started();
  // Kestirme: pistin yarısına yakınını atla, kalanı sür.
  slide(race, -50, 0.1 * L);
  assert.strictEqual(slide(race, 0.55 * L, 0.55 * L).laps, 0);
  const back = started();
  assert.strictEqual(slide(back, -50, -2 * L).laps, 0);
  for (let i = 0; i < 5; i++) {
    slide(back, -40, 80);
    slide(back, 40, -80);
  }
  assert.strictEqual(back.racers.get('a').laps, 0);
});

test('ilk bitirenden 20 sn sonra yarış biter, sıralama doğru', () => {
  const race = started([['a', at(-50)], ['b', at(-90)]]);
  slide(race, -90, 0.5 * L, 'b');
  slide(race, -50, 3 * L + 100, 'a');
  tickRace(race, 1000);
  assert.strictEqual(race.phase, 'racing');
  assert.deepStrictEqual(standings(OVAL, race).map((r) => r.id), ['a', 'b']);
  tickRace(race, FINISH_WINDOW_MS);
  assert.strictEqual(race.phase, 'finished');
});

test('gerçek fizikle 3 tur sürülüp yarış bitirilir', () => {
  let car = at(-50);
  const race = started([['a', car]]);
  for (let i = 0; i < 60 * 120 && race.phase === 'racing'; i++) {
    const near = project(OVAL, car.x, car.y);
    const goal = pointAt(OVAL, near.s + 120);
    const diff = Math.atan2(goal.y - car.y, goal.x - car.x) - car.angle;
    const turn = Math.atan2(Math.sin(diff), Math.cos(diff));
    car = stepCar(car, { gas: true, left: turn < -0.05, right: turn > 0.05 }, 1 / 60, OVAL);
    updateRacer(OVAL, race, 'a', car);
    tickRace(race, 1000 / 60);
  }
  assert.strictEqual(race.phase, 'finished');
  assert.strictEqual(race.racers.get('a').laps, 3);
});

test('duvara dik giren araba saplanmaz ve pistten çıkamaz', () => {
  const max = OVAL.halfWidth + OVAL.shoulder - CAR.radius;
  for (const heading of [Math.PI / 2, -Math.PI / 2]) {
    let car = { ...at(0), angle: heading };
    const start = project(OVAL, car.x, car.y).s;
    for (let i = 0; i < 120; i++) {
      car = stepCar(car, { gas: true }, 1 / 60, OVAL);
      assert.ok(project(OVAL, car.x, car.y).dist <= max + 0.5);
    }
    assert.ok(Math.hypot(car.vx, car.vy) > 100, 'hız korunmalı');
    assert.ok(Math.abs(project(OVAL, car.x, car.y).s - start) > 100, 'ilerlemeli');
  }
});

test('çim şeridinde en yüksek hız yarıya iner', () => {
  const start = at(0);
  let car = { ...start, y: start.y + OVAL.halfWidth + 10, vx: CAR.maxSpeed };
  for (let i = 0; i < 30; i++) car = stepCar(car, { gas: true }, 1 / 60, OVAL);
  assert.ok(Math.abs(Math.hypot(car.vx, car.vy) - CAR.maxSpeed * CAR.offRoad) < 1);
});
