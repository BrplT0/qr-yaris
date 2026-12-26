'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { CAR, createCar, stepCar, driveCar } = require('../game/physics');
const { OVAL, MONACO, ICE, project, pointAt } = require('../game/tracks');

// Aynı geometri, yalnız yüzey farklı: duvar ve çim sonucu etkilemesin.
const icy = { ...OVAL, grip: ICE.grip, drag: ICE.drag, traction: ICE.traction };
const speed = (car) => Math.hypot(car.vx, car.vy);
// Burnun baktığı yön ile gidilen yön arasındaki açı (derece).
const slip = (car) => Math.abs(Math.atan2(
  car.vy * Math.cos(car.angle) - car.vx * Math.sin(car.angle),
  car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle),
)) * (180 / Math.PI);

function run(track, car, input, seconds) {
  for (let i = 0; i < Math.round(seconds * 60); i++) car = stepCar(car, input, 1 / 60, track);
  return car;
}

const cruising = () => {
  const p = pointAt(OVAL, -200);
  return { ...createCar(p.x, p.y, p.angle), vx: CAR.maxSpeed };
};

test('aynı girdiyle buzda yanal kayma asfalttan belirgin fazla', () => {
  const input = { gas: true, left: true };
  const road = run(OVAL, cruising(), input, 0.35);
  const ice = run(icy, cruising(), input, 0.35);
  assert.ok(slip(ice) > slip(road) * 2, `buz ${slip(ice)}° asfalt ${slip(road)}°`);
  assert.ok(slip(ice) > 40);
});

test('buzda direksiyon bırakılınca kayma toparlanır', () => {
  const turned = run(icy, cruising(), { gas: true, left: true }, 0.35);
  const after = run(icy, turned, { gas: true }, 1.5);
  assert.ok(slip(after) < 15, `${slip(after)}°`);
});

test('buzda gazsız yavaşlama çok daha uzun', () => {
  const road = run(OVAL, cruising(), {}, 1);
  const ice = run(icy, cruising(), {}, 1);
  assert.ok(speed(ice) > speed(road) * 2);
});

test('Otomatik Gaz açıkken nitro hızı yaklaşık %40 artırır ve depoyu boşaltır', () => {
  const p = pointAt(OVAL, -250);
  const drive = (nitroPressed, seconds) => {
    let state = { car: createCar(p.x, p.y, p.angle), nitro: 1 };
    // Telefon gaz göndermiyor: gazı yalnız otomatik gaz veriyor.
    for (let i = 0; i < 60; i++) state = driveCar(state.car, { input: {}, nitro: state.nitro, autoGas: true }, 1 / 60, OVAL);
    for (let i = 0; i < seconds * 60; i++) {
      state = driveCar(state.car, { input: { nitro: nitroPressed }, nitro: state.nitro, autoGas: true }, 1 / 60, OVAL);
    }
    return state;
  };
  const normal = drive(false, 0.4);
  const boosted = drive(true, 0.4);
  assert.strictEqual(boosted.boost, true);
  assert.ok(boosted.nitro < 0.85);
  const ratio = speed(boosted.car) / speed(normal.car);
  assert.ok(ratio > 1.35 && ratio < 1.45, `oran ${ratio}`);
  const empty = driveCar(boosted.car, { input: { nitro: true }, nitro: 0, autoGas: true }, 1 / 60, OVAL);
  assert.strictEqual(empty.boost, false);
});

test('Monaco süslemeleri yolu kapatmaz', () => {
  const { stands, flags, banner } = MONACO.scenery;
  const rects = [...stands, banner, ...flags.map(([x, y]) => [x - 2, y - 53, 37, 53])];
  const clear = MONACO.halfWidth + MONACO.shoulder + 5;
  for (const [x, y, w, h] of rects) {
    assert.ok(x >= 0 && y >= 0 && x + w <= 1280 && y + h <= 720);
    for (let px = x; px <= x + w; px += 4) {
      for (let py = y; py <= y + h; py += 4) {
        assert.ok(project(MONACO, px, py).dist >= clear, `yola giriyor: ${[x, y, w, h]} (${px},${py})`);
      }
    }
  }
});
