'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { CAR, createCar, stepCar, isDrifting } = require('../game/physics');
const { TRACKS, OVAL, ICE, project, pointAt } = require('../game/tracks');
const { WRONG_WAY_MS, isWrongWay, resetRacer, gridSlot, createRace, updateRacer, tickRace } = require('../game/race');

const at = (track, s) => {
  const p = pointAt(track, s);
  return createCar(p.x, p.y, p.angle);
};

for (const track of Object.values(TRACKS)) {
  const margin = track.halfWidth + track.shoulder;

  test(`${track.id}: ekrana sığar, kendine değmez, grid çakışmaz`, () => {
    const samples = [];
    for (let s = 0; s < track.length; s += 10) samples.push({ s, ...pointAt(track, s) });
    for (const a of samples) {
      assert.ok(a.x - margin >= 0 && a.x + margin <= 1280 && a.y - margin >= 0 && a.y + margin <= 720, `taşma ${a.x},${a.y}`);
      for (const b of samples) {
        const along = Math.min(Math.abs(a.s - b.s), track.length - Math.abs(a.s - b.s));
        if (along > margin * 3) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= margin * 2, `yakın: ${a.s} / ${b.s}`);
      }
    }
    const slots = Array.from({ length: 16 }, (_, i) => gridSlot(track, i));
    for (const [i, a] of slots.entries()) {
      assert.ok(project(track, a.x, a.y).dist + CAR.radius <= track.halfWidth + 0.5);
      for (const b of slots.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= CAR.radius * 2);
    }
  });

  test(`${track.id}: gerçek fizikle 3 tur sürülebilir`, () => {
    let car = at(track, -50);
    const race = createRace(track, [['a', car]], { countdownMs: 0 });
    tickRace(race, 1);
    for (let i = 0; i < 60 * 150 && race.phase === 'racing'; i++) {
      const goal = pointAt(track, project(track, car.x, car.y).s + 90);
      const diff = Math.atan2(goal.y - car.y, goal.x - car.x) - car.angle;
      const turn = Math.atan2(Math.sin(diff), Math.cos(diff));
      car = stepCar(car, { gas: true, left: turn < -0.05, right: turn > 0.05 }, 1 / 60, track);
      updateRacer(track, race, 'a', car, 1000 / 60);
      tickRace(race, 1000 / 60);
    }
    assert.strictEqual(race.racers.get('a').laps, 3);
  });
}

test('1.5 sn ters giden araç uyarılır, düzelince uyarı kalkar', () => {
  const race = createRace(OVAL, [['a', at(OVAL, 300)]], { countdownMs: 0 });
  tickRace(race, 1);
  const car = at(OVAL, 300);
  const back = { ...car, vx: -200 };
  updateRacer(OVAL, race, 'a', back, WRONG_WAY_MS - 100);
  assert.strictEqual(isWrongWay(race.racers.get('a')), false);
  updateRacer(OVAL, race, 'a', back, 100);
  assert.strictEqual(isWrongWay(race.racers.get('a')), true);
  updateRacer(OVAL, race, 'a', { ...car, vx: 200 }, 16);
  assert.strictEqual(isWrongWay(race.racers.get('a')), false);
});

test('↺ son checkpoint konumunu verir', () => {
  const race = createRace(OVAL, [['a', at(OVAL, -50)]], { countdownMs: 0 });
  tickRace(race, 1);
  for (let s = -50; s < OVAL.length * 0.5; s += 20) updateRacer(OVAL, race, 'a', at(OVAL, s));
  const point = resetRacer(OVAL, race, 'a');
  assert.ok(Math.abs(project(OVAL, point.x, point.y).s - OVAL.length * 0.4) < 1);
  assert.strictEqual(race.racers.get('a').gate, 2);
});

test('nitro hızlandırır; buzda viraj drift yaptırır', () => {
  const run = (track, input, start = at(track, 0), frames = 30) => {
    let car = start;
    for (let i = 0; i < frames; i++) car = stepCar(car, input, 1 / 60, track);
    return car;
  };
  const fast = run(OVAL, { gas: true }, at(OVAL, 0), 60);
  const boosted = run(OVAL, { gas: true, boost: true }, fast, 30);
  assert.ok(Math.hypot(boosted.vx, boosted.vy) > CAR.maxSpeed * 1.2);
  const sliding = run(ICE, { gas: true, right: true }, run(ICE, { gas: true }, at(ICE, -100), 50), 20);
  assert.ok(isDrifting(sliding));
  assert.ok(Math.hypot(sliding.vx, sliding.vy) <= CAR.maxSpeed * 1.1 + 1);
});
