'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { WORLD, CAR, createCar, stepCar } = require('../game/physics');

function run(car, input, seconds) {
  for (let i = 0; i < seconds * 60; i++) car = stepCar(car, input, 1 / 60);
  return car;
}

test('gaz arabayı burnu yönünde hızlandırır, en yüksek hızı aşmaz', () => {
  const car = run(createCar(640, 700, -Math.PI / 2), { gas: true }, 1.5);
  assert.ok(car.y < 500);
  assert.ok(Math.abs(car.x - 640) < 1e-6);
  assert.ok(Math.hypot(car.vx, car.vy) <= CAR.maxSpeed + 1e-6);
});

test('gaz bırakılınca yavaşlar, dururken dönmez', () => {
  const moving = run(createCar(), { gas: true }, 0.5);
  const coasting = run(moving, {}, 1);
  assert.ok(Math.hypot(coasting.vx, coasting.vy) < Math.hypot(moving.vx, moving.vy) / 2);
  assert.strictEqual(run(createCar(), { left: true }, 1).angle, createCar().angle);
});

test('sağ ve sol ters yönlere döndürür', () => {
  const start = createCar();
  assert.ok(run(start, { gas: true, right: true }, 0.3).angle > start.angle);
  assert.ok(run(start, { gas: true, left: true }, 0.3).angle < start.angle);
});

test('duvar arabayı içeride tutar, paralel hızı korur', () => {
  const car = stepCar({ x: WORLD.width - CAR.radius, y: 300, angle: -Math.PI / 4, vx: 200, vy: -200 }, { gas: true }, 1 / 60);
  assert.strictEqual(car.x, WORLD.width - CAR.radius);
  assert.strictEqual(car.vx, 0);
  assert.ok(car.vy < -100);
});

test('büyük dt sıçraması sınırlanır', () => {
  const car = stepCar({ ...createCar(), vy: -300 }, {}, 10);
  assert.ok(createCar().y - car.y < 20);
});
